import { applyOp, emptyState, type CrdtState, type SignedOp } from './crdt.ts';
import { utf8Decode, utf8Encode, type Bytes } from '../storage/hash.ts';

export interface GossipSummary {
  /** sector id → owner → highest applied op seq. */
  sectors: Record<string, Record<string, number>>;
}

interface SectorShard {
  state: CrdtState;
  ownerSeq: Map<string, number>;
  ops: Map<string, SignedOp>;
}

/**
 * Holds the local CRDT world (sharded by sector) and knows which ops it has
 * from each owner, so it can summarize for gossip and answer pulls.
 */
export class WorldGossip {
  private readonly sectors = new Map<string, SectorShard>();

  applyOp(sectorId: string, op: SignedOp): boolean {
    const shard = this.shard(sectorId);
    if (shard.ops.has(op.id)) return false;
    shard.ops.set(op.id, op);
    applyOp(shard.state, op);
    shard.ownerSeq.set(op.owner, Math.max(shard.ownerSeq.get(op.owner) ?? 0, op.seq));
    return true;
  }

  state(sectorId: string): CrdtState {
    return this.shard(sectorId).state;
  }

  hasSector(sectorId: string): boolean {
    return this.sectors.has(sectorId);
  }

  sectorIds(): string[] {
    return [...this.sectors.keys()];
  }

  allOps(sectorId: string): SignedOp[] {
    return [...(this.sectors.get(sectorId)?.ops.values() ?? [])];
  }

  /** Merges all ops from another world (dedup by op id). */
  mergeWorld(other: WorldGossip): void {
    for (const sectorId of other.sectorIds()) {
      for (const op of other.allOps(sectorId)) this.applyOp(sectorId, op);
    }
  }

  summary(): GossipSummary {
    const sectors: Record<string, Record<string, number>> = {};
    for (const [sid, shard] of this.sectors) {
      sectors[sid] = Object.fromEntries(shard.ownerSeq);
    }
    return { sectors };
  }

  /** Ops from `owner` in this sector with seq > `fromSeq`, in seq order. */
  opsFor(sectorId: string, owner: string, fromSeq: number): SignedOp[] {
    const shard = this.sectors.get(sectorId);
    if (!shard) return [];
    return [...shard.ops.values()]
      .filter((o) => o.owner === owner && o.seq > fromSeq)
      .sort((a, b) => a.seq - b.seq);
  }

  private shard(sectorId: string): SectorShard {
    let shard = this.sectors.get(sectorId);
    if (!shard) {
      shard = { state: emptyState(), ownerSeq: new Map(), ops: new Map() };
      this.sectors.set(sectorId, shard);
    }
    return shard;
  }
}

export interface SyncDelta {
  send: Array<{ sector: string; owner: string; fromSeq: number }>;
  request: Array<{ sector: string; owner: string; fromSeq: number }>;
}

/**
 * Compares two summaries and decides what each side should pull: for each
 * (sector, owner), the peer with fewer ops requests them; the peer with more
 * sends them. Deterministic and symmetric, so both sides agree.
 */
export function diffSummaries(local: GossipSummary, remote: GossipSummary): SyncDelta {
  const send: SyncDelta['send'] = [];
  const request: SyncDelta['request'] = [];
  const sectors = new Set([...Object.keys(local.sectors), ...Object.keys(remote.sectors)]);
  for (const sector of sectors) {
    const l = local.sectors[sector] ?? {};
    const r = remote.sectors[sector] ?? {};
    const owners = new Set([...Object.keys(l), ...Object.keys(r)]);
    for (const owner of owners) {
      const lv = l[owner] ?? 0;
      const rv = r[owner] ?? 0;
      if (rv > lv) request.push({ sector, owner, fromSeq: lv });
      else if (lv > rv) send.push({ sector, owner, fromSeq: rv });
    }
  }
  return { send, request };
}

export type GossipMessage =
  | { type: 'summary'; summary: GossipSummary }
  | { type: 'pull'; sector: string; owner: string; fromSeq: number }
  | { type: 'ops'; sector: string; ops: SignedOp[] };

/** Serializes a world (all sector op-logs) for snapshot seeds/backups. */
export function worldToBytes(world: WorldGossip): Bytes {
  const sectors = world.sectorIds().map((sector) => ({ sector, ops: world.allOps(sector) }));
  return utf8Encode(JSON.stringify(sectors));
}

/** Rebuilds a world from a snapshot. Ops are applied without verification (trusted storage). */
export function worldFromBytes(bytes: Bytes): WorldGossip {
  const world = new WorldGossip();
  const sectors = JSON.parse(utf8Decode(bytes)) as Array<{ sector: string; ops: SignedOp[] }>;
  for (const s of sectors) {
    for (const op of s.ops) world.applyOp(s.sector, op);
  }
  return world;
}

export interface GossipTransport {
  send(peerId: string, message: GossipMessage): Promise<void>;
  onMessage(handler: (peerId: string, message: GossipMessage) => void): void;
}

/** In-memory gossip transport for tests. */
export class MemoryGossipTransport implements GossipTransport {
  readonly peerId: string;
  private readonly bus: Map<string, MemoryGossipTransport>;
  private readonly handlers: Array<(peerId: string, message: GossipMessage) => void> = [];

  constructor(peerId: string, bus: Map<string, MemoryGossipTransport>) {
    this.peerId = peerId;
    this.bus = bus;
  }

  async send(targetId: string, message: GossipMessage): Promise<void> {
    const target = this.bus.get(targetId);
    if (!target) throw new Error(`MemoryGossipTransport: unknown peer "${targetId}"`);
    for (const handler of target.handlers) handler(this.peerId, message);
  }

  onMessage(handler: (peerId: string, message: GossipMessage) => void): void {
    this.handlers.push(handler);
  }
}

/**
 * Drives gossip for one peer: announces its summary on demand, answers pulls,
 * and applies incoming ops (verified first when a `verify` fn is provided).
 */
export class GossipPeer {
  constructor(
    private readonly transport: GossipTransport,
    private readonly world: WorldGossip,
    private readonly verify?: (op: SignedOp) => Promise<boolean>,
  ) {
    transport.onMessage((peerId, message) => void this.handle(peerId, message));
  }

  async announce(peerId: string): Promise<void> {
    await this.transport.send(peerId, { type: 'summary', summary: this.world.summary() });
  }

  private async handle(peerId: string, message: GossipMessage): Promise<void> {
    if (message.type === 'summary') {
      const delta = diffSummaries(this.world.summary(), message.summary);
      for (const r of delta.request) {
        await this.transport.send(peerId, { type: 'pull', sector: r.sector, owner: r.owner, fromSeq: r.fromSeq });
      }
      for (const s of delta.send) {
        await this.transport.send(peerId, { type: 'ops', sector: s.sector, ops: this.world.opsFor(s.sector, s.owner, s.fromSeq) });
      }
    } else if (message.type === 'pull') {
      await this.transport.send(peerId, {
        type: 'ops',
        sector: message.sector,
        ops: this.world.opsFor(message.sector, message.owner, message.fromSeq),
      });
    } else if (message.type === 'ops') {
      for (const op of message.ops) {
        if (!this.verify || (await this.verify(op))) this.world.applyOp(message.sector, op);
      }
    }
  }
}
