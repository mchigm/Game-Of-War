import { ReplicationEngine, type LogStore } from './replication.ts';
import type { ReplicationTransport } from './transport.ts';
import { GossipPeer, type GossipTransport, type WorldGossip } from '../world/gossip.ts';
import { verifyOp, type SignedOp } from '../world/crdt.ts';
import { verifyPayload } from '../storage/identity.ts';
import type { Bytes } from '../storage/hash.ts';

export type { SnapshotSeed } from '../world/anchor.ts';

export interface PeerBindingsOptions {
  /** P3 replication transport (e.g. `session.replicationTransport()`). */
  replication: ReplicationTransport;
  /** P4 gossip transport (e.g. `session.gossipTransport()`). */
  gossip: GossipTransport;
  /** Friend-history log store (e.g. `storage.friendLogs()`). */
  store: LogStore;
  /** Our AES-GCM backup key (e.g. `storage.backupKey`). */
  backupKey: CryptoKey;
  /** Resolves an owner fingerprint (from hello messages) to a public key. */
  resolveKey: (ownerFingerprint: string) => CryptoKey | null;
  /** Our local CRDT world. */
  world: WorldGossip;
  /** Gates replication (battery/Wi-Fi/save-data policy). Defaults to always-on. */
  guard?: () => boolean;
}

export interface PeerBindings {
  /** Exchanges log heads + world summary with a peer, and pins our backup on it. */
  announce(peerId: string): Promise<void>;
  pinBackup(peerId: string, logId: string, data: Bytes): Promise<void>;
  restoreBackup(peerId: string, logId: string): Promise<Bytes | null>;
}

/**
 * Binds P3 replication and P4 gossip over their transports. Friend logs are
 * verified against the log owner's key (logId = owner fingerprint); CRDT ops
 * are verified against their `op.owner` fingerprint — both resolved via
 * `resolveKey`, which is fed by the session's hello exchange.
 */
export function createPeerBindings(options: PeerBindingsOptions): PeerBindings {
  const guard = options.guard ?? (() => true);
  const engine = new ReplicationEngine(
    options.replication,
    options.store,
    options.backupKey,
    (logId, sig, data) => {
      const key = options.resolveKey(logId);
      return key ? verifyPayload(key, sig, data) : Promise.resolve(false);
    },
    guard,
  );

  const gossip = new GossipPeer(options.gossip, options.world, async (op: SignedOp) => {
    const key = options.resolveKey(op.owner);
    return key ? verifyOp(op, (sig, data) => verifyPayload(key, sig, data)) : false;
  });

  return {
    async announce(peerId) {
      if (!guard()) return;
      await engine.sendHeads(peerId);
      await gossip.announce(peerId);
    },
    pinBackup: (peerId, logId, data) => engine.pinBackup(peerId, logId, data),
    restoreBackup: (peerId, logId) => engine.restore(peerId, logId),
  };
}
