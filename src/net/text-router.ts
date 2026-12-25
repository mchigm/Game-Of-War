/**
 * Pure routing for Text-window chat relayed through the host (star topology).
 *
 * The sender never picks its own `from`; the host stamps the message and uses
 * this function to decide which peers receive it. Node-testable, no Trystero.
 */

export interface ChatRouteInput {
  /** The host's own player slot (0 in the current host model). */
  hostPlayerId: number;
  /** Peer id that sent the `NetTextUp`. */
  senderPeerId: string;
  /** The sender's player slot (resolved from the host's slot map; -1 = spectator). */
  senderPlayerId: number;
  to: 'all' | number;
  /** Host's slot map as [peerId, playerId] pairs. */
  slotByPeer: ReadonlyArray<readonly [string, number]>;
  /** All peers currently in the room (includes the sender). */
  peers: ReadonlyArray<string>;
}

export interface ChatDelivery {
  /** Target peer; `null` means the caller may broadcast to everyone. */
  peerId: string | null;
  target: 'all' | number;
}

export interface ChatRouteResult {
  deliveries: ChatDelivery[];
  /** Whether the host should also show the line in its own log. */
  localDisplay: boolean;
}

export function routeChat(input: ChatRouteInput): ChatRouteResult {
  if (input.to === 'all') {
    // Everyone except the sender (the sender already echoed locally at send time).
    const deliveries: ChatDelivery[] = input.peers
      .filter((peer) => peer !== input.senderPeerId)
      .map((peerId) => ({ peerId, target: 'all' as const }));
    return { deliveries, localDisplay: true };
  }

  // Direct message to a player slot.
  if (input.to === input.hostPlayerId) {
    return { deliveries: [], localDisplay: true };
  }
  const peerId = input.slotByPeer.find(([, slot]) => slot === input.to)?.[0];
  if (!peerId) {
    return { deliveries: [], localDisplay: false }; // unknown slot — dropped
  }
  return { deliveries: [{ peerId, target: input.to }], localDisplay: false };
}
