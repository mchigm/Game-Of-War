import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, type Identity } from './identity.ts';
import { createEvent, eventHash, type SignedEvent } from './events.ts';
import { retentionWindow, shouldReplicate } from './retention.ts';
import type { Bytes } from './hash.ts';

async function buildChain(id: Identity, n: number, startTs: number, stepMs: number): Promise<SignedEvent[]> {
  const events: SignedEvent[] = [];
  let prevHash = 'GENESIS';
  for (let i = 0; i < n; i++) {
    const event = await createEvent({
      seq: i,
      prevHash,
      ts: startTs + i * stepMs,
      type: 'p:test',
      payload: { i },
      sign: (data: Bytes) => signPayload(id.privateKey, data),
    });
    events.push(event);
    prevHash = await eventHash(event);
  }
  return events;
}

describe('retention', () => {
  it('gates replication by connection and charging', () => {
    expect(shouldReplicate({ connection: 'wifi', charging: false, battery: 0.9 })).toBe(true);
    expect(shouldReplicate({ connection: 'wifi', charging: false, battery: 0.05 })).toBe(false);
    expect(shouldReplicate({ connection: 'wifi', charging: true, battery: 0.05 })).toBe(true);
    expect(shouldReplicate({ connection: 'cellular', charging: false, battery: 0.9 })).toBe(false);
    expect(shouldReplicate({ connection: 'cellular', charging: true, battery: 0.9 })).toBe(true);
  });

  it('keeps only recent entries by age and cap', async () => {
    const id = await createIdentity();
    const now = 1_000_000;
    const events = await buildChain(id, 6, now - 5000, 1000); // ts: -5000 .. 0
    const byAge = retentionWindow(events, { maxAgeMs: 2500 }, now);
    expect(byAge).toHaveLength(3);

    const byCap = retentionWindow(events, { maxEntries: 2 });
    expect(byCap).toHaveLength(2);
    expect(byCap[1]!.seq).toBe(5);
  });
});
