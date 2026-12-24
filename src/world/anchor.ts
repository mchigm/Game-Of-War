import { WorldGossip, worldFromBytes, worldToBytes } from './gossip.ts';
import type { Bytes } from '../storage/hash.ts';

/**
 * Dumb snapshot store for the global world. The production implementation is
 * the free-tier Cloudflare Durable Object (see `infra/seed-worker.ts`); it has
 * no game logic and no authority — quota exhaustion must degrade to "no seed".
 */
export interface SnapshotSeed {
  put(key: string, bytes: Bytes): Promise<void>;
  get(key: string): Promise<Bytes | null>;
}

export class MemorySnapshotSeed implements SnapshotSeed {
  private readonly map = new Map<string, Uint8Array>();
  async put(key: string, bytes: Bytes): Promise<void> {
    this.map.set(key, bytes.slice());
  }
  async get(key: string): Promise<Bytes | null> {
    const b = this.map.get(key);
    return b ? b.slice() : null;
  }
}

/**
 * An always-on volunteer node (any peer running this code headless). It holds
 * a world in memory and periodically snapshots it to a `SnapshotSeed`, so the
 * world survives even when zero player tabs are open. On startup it can
 * restore from the seed. 2+ anchors = redundancy.
 */
export class Anchor {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly world: WorldGossip,
    private readonly seed: SnapshotSeed | null,
    private readonly intervalMs = 5000,
  ) {}

  /** Begins periodic snapshotting to the seed. */
  start(): void {
    if (this.seed && !this.timer) {
      this.timer = setInterval(() => void this.persist(), this.intervalMs);
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async persist(): Promise<void> {
    if (!this.seed) return;
    await this.seed.put('world', worldToBytes(this.world));
  }

  /** Pulls the last snapshot from the seed and merges it into the world. */
  async restoreFromSeed(): Promise<boolean> {
    if (!this.seed) return false;
    const bytes = await this.seed.get('world');
    if (!bytes) return false;
    this.world.mergeWorld(worldFromBytes(bytes));
    return true;
  }
}
