import { eventHash, verifyChain, type SignedEvent, type VerifyFn } from './events.ts';

export interface LogHead {
  count: number;
  head: string;
}

/** Head of a log: the entry count and hash of its last event ('GENESIS' if empty). */
export async function headOf(events: SignedEvent[]): Promise<LogHead> {
  if (events.length === 0) return { count: 0, head: 'GENESIS' };
  return { count: events.length, head: await eventHash(events[events.length - 1]!) };
}

export type SyncPlan =
  | { kind: 'in-sync' }
  | { kind: 'send'; from: number; entries: SignedEvent[] }
  | { kind: 'request'; from: number; head: string };

/**
 * Decides, given the remote head and our local log, whether we are in sync,
 * should send entries, or should request the remote's log. Divergence (a fork)
 * resolves deterministically: the longer chain wins, or the lexicographically
 * smaller head on equal length — so both peers converge to the same log.
 * Requests carry the requester's own head so the responder can tell whether
 * the requester is a strict prefix (send only the missing tail) or forked
 * (send the full log).
 */
export async function planSync(remote: LogHead, local: SignedEvent[]): Promise<SyncPlan> {
  const localHead = await headOf(local);
  if (remote.count === localHead.count && remote.head === localHead.head) return { kind: 'in-sync' };
  if (remote.count === 0) return { kind: 'send', from: 0, entries: local };
  if (remote.count < local.length) {
    const atRemote = local[remote.count - 1]!;
    if ((await eventHash(atRemote)) === remote.head) {
      // Remote is a strict prefix: send only the missing tail.
      return { kind: 'send', from: remote.count, entries: local.slice(remote.count) };
    }
    // Diverged and we are longer: send our full log.
    return { kind: 'send', from: 0, entries: local };
  }
  if (remote.count > local.length) {
    return { kind: 'request', from: local.length, head: localHead.head };
  }
  // Equal length, different head (fork): deterministic winner by head.
  return localHead.head < remote.head
    ? { kind: 'send', from: 0, entries: local }
    : { kind: 'request', from: local.length, head: localHead.head };
}

/**
 * Applies incoming entries to the local log. `from === 0` replaces the whole
 * log; `from > 0` appends/replaces from that index. The resulting chain is
 * verified; returns null (reject) on failure.
 */
export async function applyRemoteEntries(
  local: SignedEvent[],
  incoming: SignedEvent[],
  from: number,
  verify: VerifyFn,
): Promise<SignedEvent[] | null> {
  const candidate = from === 0 ? incoming.slice() : [...local.slice(0, from), ...incoming];
  if (candidate.length === 0) return candidate;
  return (await verifyChain(candidate, verify)) ? candidate : null;
}
