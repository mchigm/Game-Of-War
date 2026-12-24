/**
 * Network settings. STUN is free and unlimited; TURN is strictly a last
 * resort for CGNAT peers and must stay within free quotas (Cloudflare
 * Realtime TURN: 1,000 GB/month free). When TURN is unavailable or the quota
 * is exhausted, peers that cannot hole-punch simply fail to connect and keep
 * playing single-player/local-snapshot — they never generate a cost.
 */
export interface TurnServerConfig {
  urls: string;
  username?: string;
  credential?: string;
}

export interface NetConfig {
  stunUrls: string[];
  turnServers: TurnServerConfig[];
}

export const NET_CONFIG: NetConfig = {
  stunUrls: ['stun:stun.cloudflare.com'],
  // Populate only when a free-quota TURN deployment is configured.
  turnServers: [],
};

export interface TrysteroNetConfig {
  rtcConfig: RTCConfiguration;
  turnConfig?: TurnServerConfig[];
}

/**
 * Pure config builder (unit-testable): free STUN is always present; TURN is
 * attached only when configured. Without TURN, CGNAT peers that cannot
 * hole-punch simply never connect and keep playing single-player/local —
 * graceful degrade at zero cost.
 */
export function buildTrysteroConfig(config: NetConfig): TrysteroNetConfig {
  return {
    rtcConfig: { iceServers: config.stunUrls.map((urls) => ({ urls })) },
    turnConfig: config.turnServers.length > 0 ? config.turnServers : undefined,
  };
}
