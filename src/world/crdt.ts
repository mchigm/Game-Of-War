import { base64UrlToBytes, bytesToBase64Url, sha256Hex, utf8Encode, type Bytes } from '../storage/hash.ts';

export type OpKind = 'set' | 'inc' | 'add' | 'remove';

export interface OpBody {
  kind: OpKind;
  key: string;
  /** 'set' (LWW value) or 'add' (OR-set element). */
  value?: unknown;
  /** 'inc' delta (default 1). */
  delta?: number;
  /** 'remove' observed element tags. */
  tags?: string[];
  owner: string;
  /** Per-owner sequence number (used by gossip to know what to pull). */
  seq: number;
  /** Lamport clock (orders LWW registers deterministically). */
  lamport: number;
}

export interface SignedOp extends OpBody {
  /** Hex SHA-256 of the canonical op body. */
  id: string;
  /** base64url ECDSA signature over the canonical op body. */
  sig: string;
}

export interface LwwEntry {
  value: unknown;
  lamport: number;
  owner: string;
}

export interface CrdtState {
  /** key → LWW register. */
  lww: Map<string, LwwEntry>;
  /** key → summed G-counter value. */
  counter: Map<string, number>;
  /** key → owner → per-owner count (for correct G-counter merge). */
  counterByOwner: Map<string, Map<string, number>>;
  /** set name → tag (op id) → element. */
  set: Map<string, Map<string, string>>;
  /** set name → removed tags (observe-remove tombstones). */
  tombstones: Map<string, Map<string, string>>;
}

export function emptyState(): CrdtState {
  return { lww: new Map(), counter: new Map(), counterByOwner: new Map(), set: new Map(), tombstones: new Map() };
}

function canonicalOpBody(b: OpBody): Bytes {
  return utf8Encode(
    JSON.stringify({
      kind: b.kind,
      key: b.key,
      value: b.value ?? null,
      delta: b.delta ?? null,
      tags: b.tags ?? null,
      owner: b.owner,
      seq: b.seq,
      lamport: b.lamport,
    }),
  );
}

export async function createOp(input: OpBody, sign: (data: Bytes) => Promise<Bytes>): Promise<SignedOp> {
  const id = await sha256Hex(canonicalOpBody(input));
  const sig = bytesToBase64Url(await sign(canonicalOpBody(input)));
  return { ...input, id, sig };
}

export async function verifyOp(op: SignedOp, verify: (sig: Bytes, data: Bytes) => Promise<boolean>): Promise<boolean> {
  const expectedId = await sha256Hex(canonicalOpBody(op));
  if (op.id !== expectedId) return false;
  return verify(base64UrlToBytes(op.sig), canonicalOpBody(op));
}

/** Applies a single (already-verified) op to the state. */
export function applyOp(state: CrdtState, op: SignedOp): void {
  switch (op.kind) {
    case 'set': {
      const cur = state.lww.get(op.key);
      if (!cur || op.lamport > cur.lamport || (op.lamport === cur.lamport && op.owner > cur.owner)) {
        state.lww.set(op.key, { value: op.value, lamport: op.lamport, owner: op.owner });
      }
      break;
    }
    case 'inc': {
      let owners = state.counterByOwner.get(op.key);
      if (!owners) {
        owners = new Map();
        state.counterByOwner.set(op.key, owners);
      }
      owners.set(op.owner, (owners.get(op.owner) ?? 0) + (op.delta ?? 1));
      let sum = 0;
      for (const v of owners.values()) sum += v;
      state.counter.set(op.key, sum);
      break;
    }
    case 'add': {
      let s = state.set.get(op.key);
      if (!s) {
        s = new Map();
        state.set.set(op.key, s);
      }
      s.set(op.id, String(op.value ?? op.id));
      break;
    }
    case 'remove': {
      let s = state.set.get(op.key);
      if (!s) {
        s = new Map();
        state.set.set(op.key, s);
      }
      let tombs = state.tombstones.get(op.key);
      if (!tombs) {
        tombs = new Map();
        state.tombstones.set(op.key, tombs);
      }
      for (const tag of op.tags ?? []) {
        const el = s.get(tag);
        if (el !== undefined) {
          s.delete(tag);
          tombs.set(tag, el);
        }
      }
      break;
    }
  }
}

/**
 * Applies a set of ops deterministically: dedups by id and sorts by
 * (lamport, owner, seq, id), so the result is identical regardless of arrival
 * order and is idempotent.
 */
export function applyOps(state: CrdtState, ops: SignedOp[]): CrdtState {
  const seen = new Set<string>();
  const sorted = ops
    .filter((o) => (seen.has(o.id) ? false : (seen.add(o.id), true)))
    .sort(
      (a, b) =>
        a.lamport - b.lamport ||
        (a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0) ||
        a.seq - b.seq ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  for (const op of sorted) applyOp(state, op);
  return state;
}

export function statesEqual(a: CrdtState, b: CrdtState): boolean {
  return JSON.stringify(stateToPlain(a)) === JSON.stringify(stateToPlain(b));
}

function stateToPlain(state: CrdtState): Record<string, unknown> {
  const lww: Record<string, unknown> = {};
  for (const [k, v] of [...state.lww].sort((x, y) => (x[0] < y[0] ? -1 : 1))) lww[k] = v;
  const counter: Record<string, number> = {};
  for (const [k, v] of [...state.counter].sort((x, y) => (x[0] < y[0] ? -1 : 1))) counter[k] = v;
  const set: Record<string, string[]> = {};
  for (const [k, m] of [...state.set].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    set[k] = [...m.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([tag, el]) => `${tag}:${el}`);
  }
  return { lww, counter, set };
}
