/**
 * Deterministic host election: the lexicographically smallest peer id wins.
 * Every peer computes the same winner from the same id set, so re-election on
 * host leave is automatic and agrees across all peers.
 */
export function electHost(selfId: string, peerIds: readonly string[]): string {
  let host = selfId;
  for (const id of peerIds) {
    if (id < host) host = id;
  }
  return host;
}
