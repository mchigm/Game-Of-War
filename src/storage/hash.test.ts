import { describe, expect, it } from 'vitest';
import { base64UrlToBytes, bytesToBase64Url, sha256Hex, utf8Decode, utf8Encode } from './hash.ts';

describe('hash', () => {
  it('hashes the empty/known input (SHA-256)', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('round-trips base64url bytes', () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 255, 42]);
    expect(base64UrlToBytes(bytesToBase64Url(bytes))).toEqual(bytes);
  });

  it('round-trips utf8', () => {
    const s = 'héllo wörld 世界';
    expect(utf8Decode(utf8Encode(s))).toBe(s);
  });
});
