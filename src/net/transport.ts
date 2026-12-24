import type { SignedEvent } from '../storage/events.ts';
import type { LogHead } from '../storage/sync.ts';

export type ReplicationMessage =
  | { type: 'heads'; heads: Record<string, LogHead> }
  | { type: 'request'; logId: string; from: number; head: string }
  | { type: 'entries'; logId: string; from: number; entries: SignedEvent[] }
  | { type: 'backup'; logId: string; iv: string; ciphertext: string }
  | { type: 'restore-request'; logId: string };

/**
 * Transport abstraction for P3 replication. P2's WebRTC layer will provide a
 * real implementation; tests use `MemoryTransport`.
 */
export interface ReplicationTransport {
  send(peerId: string, message: ReplicationMessage): Promise<void>;
  onMessage(handler: (peerId: string, message: ReplicationMessage) => void): void;
}

/** In-memory transport for tests: peers share a bus keyed by id. */
export class MemoryTransport implements ReplicationTransport {
  readonly peerId: string;
  private readonly bus: Map<string, MemoryTransport>;
  private readonly handlers: Array<(peerId: string, message: ReplicationMessage) => void> = [];

  constructor(peerId: string, bus: Map<string, MemoryTransport>) {
    this.peerId = peerId;
    this.bus = bus;
  }

  async send(targetId: string, message: ReplicationMessage): Promise<void> {
    const target = this.bus.get(targetId);
    if (!target) throw new Error(`MemoryTransport: unknown peer "${targetId}"`);
    for (const handler of target.handlers) handler(this.peerId, message);
  }

  onMessage(handler: (peerId: string, message: ReplicationMessage) => void): void {
    this.handlers.push(handler);
  }
}
