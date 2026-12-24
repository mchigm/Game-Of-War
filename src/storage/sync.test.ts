import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, verifyPayload, type Identity } from './identity.ts';
import { createEvent, eventHash, type SignedEvent } from './events.ts';
import { applyRemoteEntries, headOf, planSync } from './sync.ts';
import type { Bytes } from './hash.ts';

function signer(id: Identity) {
  return (data: Bytes) => signPayload(id.privateKey, data);
}
function verifier(id: Identity) {
  return (sig: Bytes, data: Bytes) => verifyPayload(id.publicKey, sig, data);
}

async function buildChain(id: Identity, n: number, branch = ''): Promise<SignedEvent[]> {
  const events: SignedEvent[] = [];
  let prevHash = 'GENESIS';
  for (let i = 0; i < n; i++) {
    const event = await createEvent({
      seq: i,
      prevHash,
      type: 'p:test',
      payload: { i, branch },
      sign: signer(id),
    });
    events.push(event);
    prevHash = await eventHash(event);
  }
  return events;
}

describe('sync (anti-entropy)', () => {
  it('detects in-sync', async () => {
    const id = await createIdentity();
    const log = await buildChain(id, 4);
    expect(await planSync(await headOf(log), log)).toEqual({ kind: 'in-sync' });
  });

  it('sends only the missing tail for a strict prefix', async () => {
    const id = await createIdentity();
    const long = await buildChain(id, 5);
    const short = long.slice(0, 3);
    const plan = await planSync(await headOf(short), long);
    expect(plan.kind).toBe('send');
    if (plan.kind === 'send') {
      expect(plan.from).toBe(3);
      expect(plan.entries).toHaveLength(2);
    }
  });

  it('requests when the remote is ahead', async () => {
    const id = await createIdentity();
    const long = await buildChain(id, 5);
    const short = long.slice(0, 3);
    const plan = await planSync(await headOf(long), short);
    expect(plan.kind).toBe('request');
    if (plan.kind === 'request') {
      expect(plan.from).toBe(3);
      expect(plan.head).toBe(await eventHash(short[2]!));
    }
  });

  it('resolves divergence deterministically (longer chain wins)', async () => {
    const id = await createIdentity();
    const base = await buildChain(id, 3);
    const head2 = await eventHash(base[2]!);
    const a3 = await createEvent({ seq: 3, prevHash: head2, type: 'p:test', payload: { branch: 'A' }, sign: signer(id) });
    const a4 = await createEvent({ seq: 4, prevHash: await eventHash(a3), type: 'p:test', payload: { branch: 'A' }, sign: signer(id) });
    const b3 = await createEvent({ seq: 3, prevHash: head2, type: 'p:test', payload: { branch: 'B' }, sign: signer(id) });
    const logA = [...base, a3, a4];
    const logB = [...base, b3];

    // From B's perspective, A (count 5) is ahead → request.
    expect((await planSync(await headOf(logA), logB)).kind).toBe('request');
    // From A's perspective, B (count 4) diverged and is shorter → send full.
    const planA = await planSync(await headOf(logB), logA);
    expect(planA.kind).toBe('send');
    if (planA.kind === 'send') expect(planA.from).toBe(0);
  });

  it('applies a prefix append and rejects a tampered chain', async () => {
    const id = await createIdentity();
    const long = await buildChain(id, 5);
    const short = long.slice(0, 3);
    const merged = await applyRemoteEntries(short, long.slice(3), 3, verifier(id));
    expect(merged).toEqual(long);

    const tampered = [{ ...long[3]!, payload: { hacked: true } }];
    expect(await applyRemoteEntries(short, tampered, 3, verifier(id))).toBeNull();
  });
});
