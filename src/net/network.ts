import { shouldReplicate, type ReplicationContext } from '../storage/retention.ts';

/**
 * Browser network/battery monitor for replication gating. Purely local:
 * nothing here is ever sent anywhere (no telemetry).
 */
export interface NetworkState {
  connection: 'wifi' | 'cellular';
  charging: boolean;
  /** 0..1 */
  battery: number;
  /** navigator.connection.saveData (user asked for reduced data). */
  saveData: boolean;
}

type NetNavigator = Navigator & {
  connection?: { type?: string; effectiveType?: string; saveData?: boolean };
  getBattery?: () => Promise<{
    charging: boolean;
    level: number;
    addEventListener(type: string, cb: () => void): void;
  }>;
};

export function createNetworkMonitor(): () => NetworkState {
  let charging = true;
  let battery = 1;
  const nav = navigator as NetNavigator;
  if (nav.getBattery) {
    void nav.getBattery().then((b) => {
      charging = b.charging;
      battery = b.level;
      b.addEventListener('levelchange', () => {
        battery = b.level;
      });
      b.addEventListener('chargingchange', () => {
        charging = b.charging;
      });
    });
  }
  return () => {
    const conn = nav.connection;
    return {
      connection: conn?.type === 'cellular' ? 'cellular' : 'wifi',
      charging,
      battery,
      saveData: conn?.saveData ?? false,
    };
  };
}

/** Gate function for replication: save-data or battery/Wi-Fi policy. */
export function createReplicationGuard(state: () => NetworkState): () => boolean {
  return () => {
    const s = state();
    if (s.saveData) return false;
    const ctx: ReplicationContext = { connection: s.connection, charging: s.charging, battery: s.battery };
    return shouldReplicate(ctx);
  };
}
