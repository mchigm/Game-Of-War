import { base64UrlToBytes, bytesToBase64Url, sha256Hex, utf8Encode, type Bytes } from './hash.ts';

export type SignFn = (data: Bytes) => Promise<Bytes>;
export type VerifyFn = (signature: Bytes, data: Bytes) => Promise<boolean>;

/** A single signed event in an append-only, hash-chained log. */
export interface SignedEvent {
  seq: number;
  /** Hex SHA-256 of the previous event's canonical bytes, or 'GENESIS' for the first. */
  prevHash: string;
  ts: number;
  type: string;
  payload: unknown;
  /** base64url ECDSA signature over `canonicalBytes`. */
  sig: string;
}

/** Deterministic byte representation of an event (everything except the signature). */
export function canonicalBytes(event: Omit<SignedEvent, 'sig'>): Bytes {
  return utf8Encode(
    JSON.stringify({
      seq: event.seq,
      prevHash: event.prevHash,
      ts: event.ts,
      type: event.type,
      payload: event.payload ?? null,
    }),
  );
}

export async function eventHash(event: SignedEvent): Promise<string> {
  return sha256Hex(canonicalBytes(event));
}

export interface CreateEventOptions {
  seq: number;
  prevHash: string;
  type: string;
  payload: unknown;
  ts?: number;
  sign: SignFn;
}

export async function createEvent(options: CreateEventOptions): Promise<SignedEvent> {
  const body = { seq: options.seq, prevHash: options.prevHash, ts: options.ts ?? Date.now(), type: options.type, payload: options.payload ?? null };
  const sig = await options.sign(canonicalBytes(body));
  return { ...body, sig: bytesToBase64Url(sig) };
}

export async function verifyEvent(event: SignedEvent, verify: VerifyFn): Promise<boolean> {
  try {
    return await verify(base64UrlToBytes(event.sig), canonicalBytes(event));
  } catch {
    return false;
  }
}

/**
 * Verifies an entire chain: each signature must be valid, `seq` must be a
 * contiguous 0..n-1, and each event's `prevHash` must match the previous
 * event's hash (or 'GENESIS' for the first). Any tampering breaks the chain.
 */
export async function verifyChain(events: SignedEvent[], verify: VerifyFn): Promise<boolean> {
  let prevHash = 'GENESIS';
  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    if (!event || event.seq !== i) return false;
    if (event.prevHash !== prevHash) return false;
    if (!(await verifyEvent(event, verify))) return false;
    prevHash = await eventHash(event);
  }
  return true;
}
