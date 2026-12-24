import { importPublicKey, verifyPayload } from './identity.ts';
import { verifyChain, type SignedEvent } from './events.ts';

/**
 * Self-contained private-save export/import. The export carries its own
 * public key, so it verifies on any device — including a clean profile — and
 * a tampered log is rejected. Pure (crypto + JSON only), so it is testable in
 * Node without IndexedDB or OPFS.
 */
export interface PrivateSaveExport {
  version: 1;
  fingerprint: string;
  publicJwk: JsonWebKey;
  exportedAt: number;
  events: SignedEvent[];
  blobs: Record<string, string>;
}

export function buildPrivateSaveExport(
  fingerprint: string,
  publicJwk: JsonWebKey,
  events: SignedEvent[],
  blobs: Record<string, string>,
): string {
  const doc: PrivateSaveExport = { version: 1, fingerprint, publicJwk, exportedAt: Date.now(), events, blobs };
  return JSON.stringify(doc);
}

export interface VerifiedPrivateSave {
  fingerprint: string;
  events: SignedEvent[];
  blobs: Record<string, string>;
}

/** Parses and verifies a private-save export against its embedded public key. */
export async function parseAndVerifyPrivateSave(json: string): Promise<VerifiedPrivateSave | null> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const doc = parsed as Partial<PrivateSaveExport>;
  if (!doc || doc.version !== 1 || typeof doc.fingerprint !== 'string' || !doc.publicJwk || !Array.isArray(doc.events)) {
    return null;
  }
  const publicKey = await importPublicKey(doc.publicJwk);
  const ok = await verifyChain(doc.events as SignedEvent[], (sig, data) => verifyPayload(publicKey, sig, data));
  if (!ok) return null;
  return { fingerprint: doc.fingerprint, events: doc.events as SignedEvent[], blobs: doc.blobs ?? {} };
}
