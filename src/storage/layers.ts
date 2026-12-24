/**
 * Typed framing for the three save layers. The event payloads are the data;
 * the layer type lives in the event `type` field (prefix conventions below).
 *
 *  - private:          the player's own state, stored only locally.
 *  - friend-history:   a friend's append-only, hash-chained event log.
 *  - global-resource:  signed CRDT ops for the shared world (merge is P4).
 */
export type LayerId = 'private' | 'friend-history' | 'global-resource';

export const LAYER_PREFIX: Record<LayerId, string> = {
  private: 'p:',
  'friend-history': 'fh:',
  'global-resource': 'g:',
};

export function layerEventType(layer: LayerId, kind: string): string {
  return `${LAYER_PREFIX[layer]}${kind}`;
}

/** A friend we hold a replicated history log for. */
export interface FriendHistoryEntry {
  ownerFingerprint: string;
  events: unknown[]; // SignedEvent[] — typed loosely here to avoid a circular import in framing.
}

/** Global-resource op awaiting CRDT merge (P4). */
export interface GlobalResourceOp {
  op: string;
  data: unknown;
}
