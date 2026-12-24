import { bytesToBase64Url, sha256Hex, type Bytes } from './hash.ts';

export interface Identity {
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicJwk: JsonWebKey;
  /** Hex SHA-256 of the canonical public key. Stable identifier for this device identity. */
  fingerprint: string;
}

/** ECDSA P-256 identity. The private key is non-extractable (exportKey throws). */
export async function createIdentity(): Promise<Identity> {
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const fingerprint = await fingerprintOf(publicJwk);
  return { privateKey: keyPair.privateKey, publicKey: keyPair.publicKey, publicJwk, fingerprint };
}

export async function importPublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
}

export async function signPayload(privateKey: CryptoKey, data: Bytes): Promise<Bytes> {
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, data);
  return new Uint8Array(sig);
}

export async function verifyPayload(publicKey: CryptoKey, signature: Bytes, data: Bytes): Promise<boolean> {
  return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, signature, data);
}

export async function fingerprintOf(publicJwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({ kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x ?? '', y: publicJwk.y ?? '' });
  return sha256Hex(canonical);
}

export function fingerprintShort(fingerprint: string): string {
  return fingerprint.slice(0, 12);
}

export function signatureToBase64Url(sig: Bytes): string {
  return bytesToBase64Url(sig);
}
