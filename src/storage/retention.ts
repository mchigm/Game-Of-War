import type { SignedEvent } from './events.ts';

export interface ReplicationContext {
  connection: 'wifi' | 'cellular';
  charging: boolean;
  /** 0..1 */
  battery: number;
}

/** Wi-Fi + charging aware gate for replication. */
export function shouldReplicate(ctx: ReplicationContext): boolean {
  if (ctx.connection === 'wifi') return ctx.battery > 0.1 || ctx.charging;
  return ctx.charging; // cellular: only while charging
}

export interface RetentionPolicy {
  maxAgeMs?: number;
  maxEntries?: number;
}

/**
 * Returns the retained tail of a log. NOTE: trimming a hash-chained log breaks
 * `verifyChain` continuity from the front; in practice apply this to whole
 * superseded friend logs, or fold via a signed checkpoint (deferred). This
 * helper only keeps the most recent entries.
 */
export function retentionWindow(events: SignedEvent[], policy: RetentionPolicy, now = Date.now()): SignedEvent[] {
  let result = events;
  if (policy.maxAgeMs !== undefined) {
    const cutoff = now - policy.maxAgeMs;
    result = result.filter((e) => e.ts >= cutoff);
  }
  if (policy.maxEntries !== undefined && result.length > policy.maxEntries) {
    result = result.slice(result.length - policy.maxEntries);
  }
  return result;
}
