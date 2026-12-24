import { describe, expect, it } from 'vitest';
import { buildTrysteroConfig, type NetConfig } from './config.ts';

describe('net config (STUN/TURN degrade policy)', () => {
  it('includes free STUN and no TURN by default', () => {
    const cfg = buildTrysteroConfig({ stunUrls: ['stun:stun.cloudflare.com'], turnServers: [] });
    expect(cfg.rtcConfig.iceServers).toEqual([{ urls: 'stun:stun.cloudflare.com' }]);
    // No TURN: CGNAT peers that can't hole-punch degrade to offline/local.
    expect(cfg.turnConfig).toBeUndefined();
  });

  it('attaches TURN only when a free-quota deployment is configured', () => {
    const net: NetConfig = {
      stunUrls: ['stun:stun.cloudflare.com'],
      turnServers: [{ urls: 'turn:turn.example.com:3478', username: 'u', credential: 'c' }],
    };
    const cfg = buildTrysteroConfig(net);
    expect(cfg.rtcConfig.iceServers?.length).toBe(1);
    expect(cfg.turnConfig).toEqual(net.turnServers);
  });
});
