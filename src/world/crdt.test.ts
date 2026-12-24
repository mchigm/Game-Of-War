import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, verifyPayload, type Identity } from '../storage/identity.ts';
import type { Bytes } from '../storage/hash.ts';
import { applyOps, createOp, emptyState, statesEqual, verifyOp } from './crdt.ts';

function signer(id: Identity) {
  return (d: Bytes) => signPayload(id.privateKey, d);
}
function verifier(id: Identity) {
  return (s: Bytes, d: Bytes) => verifyPayload(id.publicKey, s, d);
}

describe('crdt', () => {
  it('signs and verifies ops, and rejects tampering', async () => {
    const id = await createIdentity();
    const op = await createOp({ kind: 'set', key: 'color', value: 'red', owner: id.fingerprint, seq: 1, lamport: 1 }, signer(id));
    expect(await verifyOp(op, verifier(id))).toBe(true);

    const tampered = { ...op, value: 'blue' };
    expect(await verifyOp(tampered, verifier(id))).toBe(false);

    const wrongKey = await createIdentity();
    expect(await verifyOp(op, verifier(wrongKey))).toBe(false);
  });

  it('resolves LWW registers by (lamport, owner)', async () => {
    const id = await createIdentity();
    const a = await createOp({ kind: 'set', key: 'color', value: 'red', owner: id.fingerprint, seq: 1, lamport: 1 }, signer(id));
    const b = await createOp({ kind: 'set', key: 'color', value: 'blue', owner: id.fingerprint, seq: 2, lamport: 2 }, signer(id));
    const state = emptyState();
    applyOps(state, [b, a]); // reversed arrival order
    expect(state.lww.get('color')?.value).toBe('blue');
  });

  it('sums a G-counter across owners', async () => {
    const x = await createIdentity();
    const y = await createIdentity();
    const a = await createOp({ kind: 'inc', key: 'score', delta: 1, owner: x.fingerprint, seq: 1, lamport: 1 }, signer(x));
    const b = await createOp({ kind: 'inc', key: 'score', delta: 2, owner: y.fingerprint, seq: 1, lamport: 1 }, signer(y));
    const state = emptyState();
    applyOps(state, [a, b]);
    expect(state.counter.get('score')).toBe(3);
  });

  it('implements observe-remove sets', async () => {
    const id = await createIdentity();
    const add = await createOp({ kind: 'add', key: 'items', value: 'x', owner: id.fingerprint, seq: 1, lamport: 1 }, signer(id));
    const remove = await createOp({ kind: 'remove', key: 'items', tags: [add.id], owner: id.fingerprint, seq: 2, lamport: 2 }, signer(id));
    const state = emptyState();
    applyOps(state, [add, remove]);
    expect(state.set.get('items')?.size).toBe(0);
  });

  it('converges regardless of op arrival order', async () => {
    const id = await createIdentity();
    const ops = [];
    for (let i = 0; i < 5; i++) {
      ops.push(await createOp({ kind: 'inc', key: 'n', delta: 1, owner: id.fingerprint, seq: i + 1, lamport: i + 1 }, signer(id)));
    }
    const s1 = applyOps(emptyState(), ops);
    const s2 = applyOps(emptyState(), [...ops].reverse());
    expect(statesEqual(s1, s2)).toBe(true);
    expect(s1.counter.get('n')).toBe(5);
  });
});
