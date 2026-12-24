import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, type Identity } from './identity.ts';
import { createEvent, eventHash, type SignedEvent } from './events.ts';
import { buildPrivateSaveExport, parseAndVerifyPrivateSave } from './save.ts';

async function buildChain(id: Identity, n: number): Promise<SignedEvent[]> {
  const events: SignedEvent[] = [];
  let prevHash = 'GENESIS';
  for (let i = 0; i < n; i++) {
    const event = await createEvent({
      seq: i,
      prevHash,
      type: 'p:test',
      payload: { i },
      sign: (data) => signPayload(id.privateKey, data),
    });
    events.push(event);
    prevHash = await eventHash(event);
  }
  return events;
}

describe('save export/import', () => {
  it('round-trips a private save (clean profile: verify via embedded public key)', async () => {
    const id = await createIdentity();
    const events = await buildChain(id, 4);
    const blobs = { abc123: 'AAEC' };
    const json = buildPrivateSaveExport(id.fingerprint, id.publicJwk, events, blobs);

    const parsed = await parseAndVerifyPrivateSave(json);
    expect(parsed).not.toBeNull();
    expect(parsed!.fingerprint).toBe(id.fingerprint);
    expect(parsed!.events).toHaveLength(4);
    expect(parsed!.blobs).toEqual(blobs);
  });

  it('rejects a tampered export', async () => {
    const id = await createIdentity();
    const events = await buildChain(id, 4);
    const json = buildPrivateSaveExport(id.fingerprint, id.publicJwk, events, {});
    const tampered = json.replace('"i":1', '"i":9999');
    expect(await parseAndVerifyPrivateSave(tampered)).toBeNull();
  });

  it('rejects invalid JSON and wrong version', async () => {
    expect(await parseAndVerifyPrivateSave('not json')).toBeNull();
    expect(await parseAndVerifyPrivateSave('{"version":2}')).toBeNull();
  });
});
