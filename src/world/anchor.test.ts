import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, verifyPayload, type Identity } from '../storage/identity.ts';
import type { Bytes } from '../storage/hash.ts';
import { createOp, statesEqual, verifyOp, type SignedOp } from './crdt.ts';
import { GossipPeer, MemoryGossipTransport, WorldGossip } from './gossip.ts';
import { Anchor, MemorySnapshotSeed } from './anchor.ts';

const flush = (ms = 60): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function signer(id: Identity) {
  return (d: Bytes) => signPayload(id.privateKey, d);
}

function makeVerifier(keys: Map<string, CryptoKey>) {
  return (op: SignedOp): Promise<boolean> => {
    const key = keys.get(op.owner);
    return key ? verifyOp(op, (sig, data) => verifyPayload(key, sig, data)) : Promise.resolve(false);
  };
}

interface Trio {
  identities: Identity[];
  keys: Map<string, CryptoKey>;
  worlds: WorldGossip[];
}

/** Three peers, each with one op from its own owner, converged into identical worlds. */
async function setupConvergedTrio(): Promise<Trio> {
  const identities = [await createIdentity(), await createIdentity(), await createIdentity()];
  const keys = new Map<string, CryptoKey>();
  for (const id of identities) keys.set(id.fingerprint, id.publicKey);
  const verify = makeVerifier(keys);

  const worlds = [new WorldGossip(), new WorldGossip(), new WorldGossip()];
  for (let i = 0; i < 3; i++) {
    worlds[i]!.applyOp(
      '0:0',
      await createOp({ kind: 'inc', key: 'n', delta: i + 1, owner: identities[i]!.fingerprint, seq: 1, lamport: i + 1 }, signer(identities[i]!)),
    );
  }

  const bus = new Map<string, MemoryGossipTransport>();
  const ids = ['A', 'B', 'C'] as const;
  const transports = ids.map((id) => new MemoryGossipTransport(id, bus));
  ids.forEach((id, i) => bus.set(id, transports[i]!));
  const peers = ids.map((_, i) => new GossipPeer(transports[i]!, worlds[i]!, verify));

  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (i !== j) await peers[i]!.announce(ids[j]!);
    }
  }
  await flush();
  return { identities, keys, worlds };
}

describe('Debug P4: multi-peer convergence, anchor/seed, offline resync', () => {
  it('converges across three peers', async () => {
    const { worlds } = await setupConvergedTrio();
    expect(statesEqual(worlds[0]!.state('0:0'), worlds[1]!.state('0:0'))).toBe(true);
    expect(statesEqual(worlds[0]!.state('0:0'), worlds[2]!.state('0:0'))).toBe(true);
    expect(worlds[0]!.state('0:0').counter.get('n')).toBe(6); // 1 + 2 + 3
  });

  it('survives with zero player tabs open (anchor + seed hold the world)', async () => {
    const { worlds } = await setupConvergedTrio();

    const seed = new MemorySnapshotSeed();
    const anchor = new Anchor(worlds[0]!, seed);
    await anchor.persist();

    // All player tabs closed: a fresh node restores purely from the seed.
    const freshWorld = new WorldGossip();
    const freshAnchor = new Anchor(freshWorld, seed);
    expect(await freshAnchor.restoreFromSeed()).toBe(true);
    expect(statesEqual(freshWorld.state('0:0'), worlds[0]!.state('0:0'))).toBe(true);
    expect(freshWorld.state('0:0').counter.get('n')).toBe(6);
  });

  it('merges offline play when anchors return (local snapshot + later resync)', async () => {
    const { identities, keys, worlds } = await setupConvergedTrio();

    const seed = new MemorySnapshotSeed();
    await new Anchor(worlds[0]!, seed).persist();

    // All anchors down. A device plays offline, starting from its snapshot.
    const offline = await createIdentity();
    keys.set(offline.fingerprint, offline.publicKey);
    const offlineWorld = new WorldGossip();
    expect(await new Anchor(offlineWorld, seed).restoreFromSeed()).toBe(true);

    // Offline play: the device records its own op (lamport far ahead).
    offlineWorld.applyOp(
      '0:0',
      await createOp({ kind: 'inc', key: 'n', delta: 10, owner: offline.fingerprint, seq: 1, lamport: 100 }, signer(offline)),
    );

    // An anchor returns: resync via gossip merges the offline ops.
    const bus = new Map<string, MemoryGossipTransport>();
    const tA = new MemoryGossipTransport('anchor', bus);
    const tD = new MemoryGossipTransport('device', bus);
    bus.set('anchor', tA);
    bus.set('device', tD);
    const verify = makeVerifier(keys);
    const peerA = new GossipPeer(tA, worlds[0]!, verify);
    const peerD = new GossipPeer(tD, offlineWorld, verify);
    await peerA.announce('device');
    await peerD.announce('anchor');
    await flush();

    expect(statesEqual(worlds[0]!.state('0:0'), offlineWorld.state('0:0'))).toBe(true);
    expect(worlds[0]!.state('0:0').counter.get('n')).toBe(16); // 6 + 10

    // The reconciled state snapshots back to the seed for the next restore.
    await new Anchor(worlds[0]!, seed).persist();
    const again = new WorldGossip();
    await new Anchor(again, seed).restoreFromSeed();
    expect(statesEqual(again.state('0:0'), worlds[0]!.state('0:0'))).toBe(true);
    void identities;
  });
});
