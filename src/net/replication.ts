import { eventHash, type SignedEvent } from '../storage/events.ts';
import { headOf, planSync, applyRemoteEntries, type LogHead } from '../storage/sync.ts';
import { decryptBackup, encryptBackup, type EncryptedBackup } from '../storage/backup.ts';
import type { Bytes } from '../storage/hash.ts';
import type { ReplicationTransport, ReplicationMessage } from './transport.ts';

export interface LogStore {
  get(logId: string): Promise<SignedEvent[] | undefined>;
  set(logId: string, events: SignedEvent[]): Promise<void>;
  list(): Promise<string[]>;
}

/** Verifies a log's chain against the owner's public key, resolved by logId. */
export type LogVerifier = (logId: string, signature: Bytes, data: Bytes) => Promise<boolean>;

/**
 * Anti-entropy replication + encrypted-backup pinning, over a transport.
 * Exchange heads, send only missing entries (full log on divergence), verify
 * every incoming chain against the log owner's key, and pin/restore AES-GCM
 * encrypted backups. Transport-agnostic: P2's WebRTC binding and Node's
 * in-memory tests share this engine.
 */
export class ReplicationEngine {
  private readonly backups = new Map<string, EncryptedBackup>();
  private readonly pendingRestores = new Map<string, (b: EncryptedBackup) => void>();

  constructor(
    private readonly transport: ReplicationTransport,
    private readonly store: LogStore,
    private readonly backupKey: CryptoKey,
    private readonly verifyLog: LogVerifier,
    private readonly guard: () => boolean = () => true,
    /** Bandwidth cap: max entries sent per sync round. Convergence continues across rounds. */
    private readonly maxEntriesPerSync: number = Number.POSITIVE_INFINITY,
  ) {
    transport.onMessage((peerId, message) => void this.handle(peerId, message));
  }

  get pinnedBackupCount(): number {
    return this.backups.size;
  }

  async sendHeads(peerId: string): Promise<void> {
    if (!this.guard()) return;
    const ids = await this.store.list();
    const heads: Record<string, LogHead> = {};
    for (const id of ids) heads[id] = await headOf((await this.store.get(id)) ?? []);
    await this.transport.send(peerId, { type: 'heads', heads });
  }

  /** Encrypts `plaintext` with our backup key and pins it on the peer. */
  async pinBackup(peerId: string, logId: string, plaintext: Bytes): Promise<void> {
    const backup = await encryptBackup(this.backupKey, plaintext);
    await this.transport.send(peerId, { type: 'backup', logId, iv: backup.iv, ciphertext: backup.ciphertext });
  }

  /** Asks the peer for a pinned backup and decrypts it with our backup key. */
  async restore(peerId: string, logId: string, timeoutMs = 5000): Promise<Bytes | null> {
    const backup = await new Promise<EncryptedBackup | null>((resolve) => {
      const timer = setTimeout(() => {
        this.pendingRestores.delete(logId);
        resolve(null);
      }, timeoutMs);
      this.pendingRestores.set(logId, (b) => {
        clearTimeout(timer);
        resolve(b);
      });
      void this.transport.send(peerId, { type: 'restore-request', logId }).catch(() => {
        clearTimeout(timer);
        this.pendingRestores.delete(logId);
        resolve(null);
      });
    });
    if (!backup) return null;
    return decryptBackup(this.backupKey, backup);
  }

  private async handle(peerId: string, message: ReplicationMessage): Promise<void> {
    switch (message.type) {
      case 'heads': {
        for (const [logId, remoteHead] of Object.entries(message.heads)) {
          const local = (await this.store.get(logId)) ?? [];
          const plan = await planSync(remoteHead, local);
          if (plan.kind === 'send') {
            await this.transport.send(peerId, {
              type: 'entries',
              logId,
              from: plan.from,
              entries: plan.entries.slice(0, this.maxEntriesPerSync),
            });
          } else if (plan.kind === 'request') {
            await this.transport.send(peerId, { type: 'request', logId, from: plan.from, head: plan.head });
          }
        }
        break;
      }
      case 'request': {
        const local = (await this.store.get(message.logId)) ?? [];
        // If the requester is a strict prefix of our log, send only the tail;
        // otherwise (fork) send from 0. Both respect the bandwidth cap; the
        // requester keeps pulling across rounds until convergence.
        let from = 0;
        if (message.from > 0 && message.from <= local.length) {
          const anchor = local[message.from - 1]!;
          if ((await eventHash(anchor)) === message.head) from = message.from;
        }
        await this.transport.send(peerId, {
          type: 'entries',
          logId: message.logId,
          from,
          entries: local.slice(from, from + this.maxEntriesPerSync),
        });
        break;
      }
      case 'entries': {
        const local = (await this.store.get(message.logId)) ?? [];
        const merged = await applyRemoteEntries(local, message.entries, message.from, (sig, data) =>
          this.verifyLog(message.logId, sig, data),
        );
        if (merged) await this.store.set(message.logId, merged);
        break;
      }
      case 'backup': {
        const pending = this.pendingRestores.get(message.logId);
        if (pending) {
          this.pendingRestores.delete(message.logId);
          pending({ iv: message.iv, ciphertext: message.ciphertext });
        } else {
          this.backups.set(message.logId, { iv: message.iv, ciphertext: message.ciphertext });
        }
        break;
      }
      case 'restore-request': {
        const backup = this.backups.get(message.logId);
        if (backup) {
          await this.transport.send(peerId, {
            type: 'backup',
            logId: message.logId,
            iv: backup.iv,
            ciphertext: backup.ciphertext,
          });
        }
        break;
      }
    }
  }
}
