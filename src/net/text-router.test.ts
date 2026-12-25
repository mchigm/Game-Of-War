import { describe, expect, it } from 'vitest';
import { routeChat, type ChatRouteInput } from './text-router.ts';

const base: ChatRouteInput = {
  hostPlayerId: 0,
  senderPeerId: 'p1',
  senderPlayerId: 1,
  to: 'all',
  slotByPeer: [
    ['p1', 1],
    ['p2', 2],
  ],
  peers: ['p1', 'p2', 'p3'],
};

describe('routeChat (host relay)', () => {
  it('broadcasts public chat to every peer except the sender, and shows locally', () => {
    const result = routeChat(base);
    expect(result.localDisplay).toBe(true);
    expect(result.deliveries.map((d) => d.peerId).sort()).toEqual(['p2', 'p3']);
    expect(result.deliveries.every((d) => d.target === 'all')).toBe(true);
  });

  it('delivers a direct message only to the target player peer', () => {
    const result = routeChat({ ...base, to: 2 });
    expect(result).toEqual({
      deliveries: [{ peerId: 'p2', target: 2 }],
      localDisplay: false,
    });
  });

  it('shows a direct message to the host locally without network delivery', () => {
    const result = routeChat({ ...base, to: 0 });
    expect(result).toEqual({ deliveries: [], localDisplay: true });
  });

  it('drops direct messages to unknown slots', () => {
    const result = routeChat({ ...base, to: 7 });
    expect(result).toEqual({ deliveries: [], localDisplay: false });
  });

  it('a spectator (playerId -1) can still broadcast publicly', () => {
    const result = routeChat({ ...base, senderPlayerId: -1, to: 'all' });
    expect(result.localDisplay).toBe(true);
    expect(result.deliveries.map((d) => d.peerId).sort()).toEqual(['p2', 'p3']);
  });

  it('the host broadcast path excludes nobody (host sender id is not a peer)', () => {
    const result = routeChat({ ...base, senderPeerId: 'host-self', to: 'all' });
    expect(result.deliveries.map((d) => d.peerId).sort()).toEqual(['p1', 'p2', 'p3']);
  });
});
