import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, verifyPayload, type Identity } from './identity.ts';
import { createEvent, eventHash, verifyChain, type SignedEvent } from './events.ts';
import type { Bytes } from './hash.ts';

function signer(id: Identity) {
  return (data: Bytes) => signPayload(id.privateKey, data);
}

function verifier(id: Identity) {
  return (sig: Bytes, data: Bytes) => verifyPayload(id.publicKey, sig, data);
}

async function buildChain(id: Identity, n: number): Promise<SignedEvent[]> {
  const events: SignedEvent[] = [];
  let prevHash = 'GENESIS';
  for (let i = 0; i < n; i++) {
    const event = await createEvent({ seq: i, prevHash, type: 'p:test', payload: { i }, sign: signer(id) });
    events.push(event);
    prevHash = await eventHash(event);
  }
  return events;
}

describe('events', () => {
  it('builds and verifies a valid chain', async () => {
    const id = await createIdentity();
    const chain = await buildChain(id, 5);
    expect(await verifyChain(chain, verifier(id))).toBe(true);
  });

  it('rejects a tampered payload', async () => {
    const id = await createIdentity();
    const chain = await buildChain(id, 5);
    chain[2] = { ...chain[2]!, payload: { hacked: true } };
    expect(await verifyChain(chain, verifier(id))).toBe(false);
  });

  it('rejects a broken hash link', async () => {
    const id = await createIdentity();
    const chain = await buildChain(id, 5);
    chain[3] = { ...chain[3]!, prevHash: 'deadbeef' };
    expect(await verifyChain(chain, verifier(id))).toBe(false);
  });

  it('rejects a non-contiguous sequence', async () => {
    const id = await createIdentity();
    const chain = await buildChain(id, 5);
    chain[4] = { ...chain[4]!, seq: 99 };
    expect(await verifyChain(chain, verifier(id))).toBe(false);
  });

  it('rejects events signed by a different identity', async () => {
    const a = await createIdentity();
    const b = await createIdentity();
    const chain = await buildChain(a, 3);
    expect(await verifyChain(chain, verifier(b))).toBe(false);
  });
});
