import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, type Identity } from '../storage/identity.ts';
import { createEvent, eventHash, type SignedEvent } from '../storage/events.ts';
import { generateBackupKey } from '../storage/backup.ts';
import { utf8Encode, type Bytes } from '../storage/hash.ts';
import { MemoryTransport } from './transport.ts';
import type { LogStore } from './replication.ts';
import { MemoryGossipTransport, WorldGossip } from '../world/gossip.ts';
import { createOp, statesEqual } from '../world/crdt.ts';
import { createPeerBindings } from './bindings.ts';

class MemoryLogStore implements LogStore {
  private readonly map = new Map<string, SignedEvent[]>();
  async get(logId: string): Promise<SignedEvent[] | undefined> {
    return this.map.get(logId);
  }
  async set(logId: string, events: SignedEvent[]): Promise<void> {
    this.map.set(logId, events);
  }
  async list(): Promise<string[]> {
    return [...this.map.keys()];
  }
}

const flush = (ms = 60): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function signer(id: Identity) {
  return (d: Bytes) => signPayload(id.privateKey, d);
}

async function buildChain(id: Identity, n: number): Promise<SignedEvent[]> {
  const events: SignedEvent[] = [];
  let prev = 'GENESIS';
  for (let i = 0; i < n; i++) {
    const e = await createEvent({ seq: i, prevHash: prev, type: 'p:test', payload: { i }, sign: signer(id) });
    events.push(e);
    prev = await eventHash(e);
  }
  return events;
}

describe('createPeerBindings', () => {
  it('binds replication + gossip so two peers converge logs, world, and backups', async () => {
    const ownerX = await createIdentity(); // signs the friend log
    const peerA = await createIdentity();
    const peerB = await createIdentity();

    const keys = new Map<string, CryptoKey>([
      [ownerX.fingerprint, ownerX.publicKey],
      [peerA.fingerprint, peerA.publicKey],
      [peerB.fingerprint, peerB.publicKey],
    ]);
    const resolveKey = (owner: string): CryptoKey | null => keys.get(owner) ?? null;

    // Friend log: A holds it fully, B holds a prefix (logId = owner fingerprint).
    const log = await buildChain(ownerX, 3);
    const replBus = new Map<string, MemoryTransport>();
    const replA = new MemoryTransport('A', replBus);
    const replB = new MemoryTransport('B', replBus);
    replBus.set('A', replA);
    replBus.set('B', replB);
    const storeA = new MemoryLogStore();
    const storeB = new MemoryLogStore();
    await storeA.set(ownerX.fingerprint, log);
    await storeB.set(ownerX.fingerprint, log.slice(0, 2));

    // Divergent CRDT worlds (global pickups counter).
    const worldA = new WorldGossip();
    const worldB = new WorldGossip();
    worldA.applyOp(
      '0:0',
      await createOp({ kind: 'inc', key: 'pickups', delta: 1, owner: peerA.fingerprint, seq: 1, lamport: 1 }, signer(peerA)),
    );
    worldB.applyOp(
      '0:0',
      await createOp({ kind: 'inc', key: 'pickups', delta: 2, owner: peerB.fingerprint, seq: 1, lamport: 2 }, signer(peerB)),
    );

    const gossBus = new Map<string, MemoryGossipTransport>();
    const gossA = new MemoryGossipTransport('A', gossBus);
    const gossB = new MemoryGossipTransport('B', gossBus);
    gossBus.set('A', gossA);
    gossBus.set('B', gossB);

    const keyA = await generateBackupKey();
    const keyB = await generateBackupKey();

    const bindingsA = createPeerBindings({
      replication: replA,
      gossip: gossA,
      store: storeA,
      backupKey: keyA,
      resolveKey,
      world: worldA,
    });
    const bindingsB = createPeerBindings({
      replication: replB,
      gossip: gossB,
      store: storeB,
      backupKey: keyB,
      resolveKey,
      world: worldB,
    });

    await bindingsA.announce('B');
    await bindingsB.announce('A');
    await flush();

    // Friend log converged on both sides.
    expect(await storeA.get(ownerX.fingerprint)).toEqual(log);
    expect(await storeB.get(ownerX.fingerprint)).toEqual(log);

    // Global world converged: pickups = 1 + 2 = 3.
    expect(statesEqual(worldA.state('0:0'), worldB.state('0:0'))).toBe(true);
    expect(worldA.state('0:0').counter.get('pickups')).toBe(3);

    // Encrypted backup: A pins on B, then restores from B.
    const plaintext = utf8Encode('save-A');
    await bindingsA.pinBackup('B', 'private:A', plaintext);
    await flush();
    expect(await bindingsA.restoreBackup('B', 'private:A')).toEqual(plaintext);
  });
});
