import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, type Identity } from '../storage/identity.ts';
import type { Bytes } from '../storage/hash.ts';
import { createOp, statesEqual } from './crdt.ts';
import { diffSummaries, WorldGossip } from './gossip.ts';

function signer(id: Identity) {
  return (d: Bytes) => signPayload(id.privateKey, d);
}

describe('gossip', () => {
  it('converges two divergent nodes', async () => {
    const x = await createIdentity();
    const y = await createIdentity();

    const a = new WorldGossip();
    const b = new WorldGossip();

    // Node A: owner X set color=red (lamport 1), inc score +1 (lamport 2).
    a.applyOp('0:0', await createOp({ kind: 'set', key: 'color', value: 'red', owner: x.fingerprint, seq: 1, lamport: 1 }, signer(x)));
    a.applyOp('0:0', await createOp({ kind: 'inc', key: 'score', delta: 1, owner: x.fingerprint, seq: 2, lamport: 2 }, signer(x)));

    // Node B: owner Y set color=blue (lamport 3), inc score +2 (lamport 4).
    b.applyOp('0:0', await createOp({ kind: 'set', key: 'color', value: 'blue', owner: y.fingerprint, seq: 1, lamport: 3 }, signer(y)));
    b.applyOp('0:0', await createOp({ kind: 'inc', key: 'score', delta: 2, owner: y.fingerprint, seq: 2, lamport: 4 }, signer(y)));

    // Reconcile: B pulls X's ops from A and pushes Y's ops to A.
    const delta = diffSummaries(b.summary(), a.summary());
    for (const r of delta.request) {
      for (const op of a.opsFor(r.sector, r.owner, r.fromSeq)) b.applyOp(r.sector, op);
    }
    for (const s of delta.send) {
      for (const op of b.opsFor(s.sector, s.owner, s.fromSeq)) a.applyOp(s.sector, op);
    }

    expect(statesEqual(a.state('0:0'), b.state('0:0'))).toBe(true);
    expect(a.state('0:0').lww.get('color')?.value).toBe('blue'); // Y has the higher lamport
    expect(a.state('0:0').counter.get('score')).toBe(3); // 1 + 2
  });
});
