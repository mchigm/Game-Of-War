import { describe, expect, it } from 'vitest';
import { createIdentity, fingerprintOf, signPayload, verifyPayload } from './identity.ts';
import { utf8Encode } from './hash.ts';

describe('identity', () => {
  it('creates an identity with a stable fingerprint', async () => {
    const id = await createIdentity();
    expect(id.fingerprint).toHaveLength(64);
    expect(await fingerprintOf(id.publicJwk)).toBe(id.fingerprint);
  });

  it('signs and verifies, and rejects tampered data', async () => {
    const id = await createIdentity();
    const data = utf8Encode('hello');
    const sig = await signPayload(id.privateKey, data);
    expect(await verifyPayload(id.publicKey, sig, data)).toBe(true);
    expect(await verifyPayload(id.publicKey, sig, utf8Encode('tampered'))).toBe(false);
  });

  it('does not export the private key (non-extractable)', async () => {
    const id = await createIdentity();
    await expect(crypto.subtle.exportKey('jwk', id.privateKey)).rejects.toThrow();
  });
});
