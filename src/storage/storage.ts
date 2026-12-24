import { openDB, type DB } from './db.ts';
import { BlobRepo } from './repo.ts';
import { createIdentity, signPayload, verifyPayload, type Identity } from './identity.ts';
import { createEvent, eventHash, verifyChain, type SignedEvent, type VerifyFn } from './events.ts';
import { buildPrivateSaveExport, parseAndVerifyPrivateSave } from './save.ts';
import { generateBackupKey } from './backup.ts';
import { utf8Encode, type Bytes } from './hash.ts';

const IDENTITY_KEY = 'identity';
const BACKUP_KEY = 'backup-key';
const PRIVATE_EVENTS_KEY = 'private-events';
const FRIEND_PREFIX = 'fh:';

export interface StorageStatus {
  persisted: boolean;
  usage: number;
  quota: number;
  fingerprint: string | null;
}

/**
 * Orchestrates identity + the private save layer. Browser-only (IndexedDB +
 * OPFS); all crypto/verification logic lives in the pure modules it composes.
 */
export class StorageService {
  private db: DB | null = null;
  private repo: BlobRepo | null = null;
  private identityValue: Identity | null = null;
  private backupKeyValue: CryptoKey | null = null;
  private privateEvents: SignedEvent[] = [];
  private persistedValue = false;

  get identity(): Identity | null {
    return this.identityValue;
  }

  /** AES-GCM key for encrypting private-save backups (non-extractable). */
  get backupKey(): CryptoKey | null {
    return this.backupKeyValue;
  }

  get privateEventCount(): number {
    return this.privateEvents.length;
  }

  async init(): Promise<void> {
    this.db = await openDB('netinfantry-game');
    this.repo = await BlobRepo.open();
    try {
      this.persistedValue = await navigator.storage.persist();
    } catch {
      this.persistedValue = false;
    }

    const stored = await this.db.get<Identity>(IDENTITY_KEY);
    if (stored) {
      this.identityValue = stored;
    } else {
      const id = await createIdentity();
      await this.db.put(IDENTITY_KEY, id);
      this.identityValue = id;
    }

    const storedBackupKey = await this.db.get<CryptoKey>(BACKUP_KEY);
    if (storedBackupKey) {
      this.backupKeyValue = storedBackupKey;
    } else {
      const key = await generateBackupKey();
      await this.db.put(BACKUP_KEY, key);
      this.backupKeyValue = key;
    }

    const loaded = await this.db.get<SignedEvent[]>(PRIVATE_EVENTS_KEY);
    if (loaded) this.privateEvents = loaded;
  }

  async appendPrivate(type: string, payload: unknown): Promise<void> {
    if (!this.identityValue || !this.db) return;
    const prev = this.privateEvents[this.privateEvents.length - 1];
    const prevHash = prev ? await eventHash(prev) : 'GENESIS';
    const event = await createEvent({
      seq: this.privateEvents.length,
      prevHash,
      type,
      payload,
      sign: (data) => signPayload(this.identityValue!.privateKey, data),
    });
    this.privateEvents.push(event);
    await this.db.put(PRIVATE_EVENTS_KEY, this.privateEvents);
  }

  async verifyPrivateChain(): Promise<boolean> {
    if (!this.identityValue) return false;
    const verify: VerifyFn = (sig, data) => verifyPayload(this.identityValue!.publicKey, sig, data);
    return verifyChain(this.privateEvents, verify);
  }

  async putBlob(bytes: Bytes): Promise<string> {
    return this.repo ? this.repo.put(bytes) : '';
  }

  async getBlob(hash: string): Promise<Bytes | null> {
    return this.repo ? this.repo.get(hash) : null;
  }

  async status(): Promise<StorageStatus> {
    let usage = 0;
    let quota = 0;
    try {
      const estimate = await navigator.storage.estimate();
      usage = estimate.usage ?? 0;
      quota = estimate.quota ?? 0;
    } catch {
      // estimate() is optional; leave zeros.
    }
    return { persisted: this.persistedValue, usage, quota, fingerprint: this.identityValue?.fingerprint ?? null };
  }

  async exportPrivate(): Promise<string | null> {
    if (!this.identityValue) return null;
    const blobs = this.repo ? await this.repo.exportAll() : {};
    return buildPrivateSaveExport(this.identityValue.fingerprint, this.identityValue.publicJwk, this.privateEvents, blobs);
  }

  async importPrivate(json: string): Promise<boolean> {
    if (!this.db) return false;
    const verified = await parseAndVerifyPrivateSave(json);
    if (!verified) return false;
    this.privateEvents = verified.events;
    await this.db.put(PRIVATE_EVENTS_KEY, this.privateEvents);
    if (this.repo) await this.repo.importAll(verified.blobs);
    return true;
  }

  /** The private save as bytes (for encrypted backups pinned on peers). */
  async privateSaveBytes(): Promise<Bytes | null> {
    const json = await this.exportPrivate();
    return json ? utf8Encode(json) : null;
  }

  /**
   * Friend-history log store (keys are friend fingerprints, prefixed `fh:` in
   * IndexedDB). Structurally satisfies the replication engine's `LogStore`.
   */
  friendLogs(): {
    get(logId: string): Promise<SignedEvent[] | undefined>;
    set(logId: string, events: SignedEvent[]): Promise<void>;
    list(): Promise<string[]>;
  } {
    const db = this.db;
    return {
      async get(logId) {
        return db ? db.get<SignedEvent[]>(FRIEND_PREFIX + logId) : undefined;
      },
      async set(logId, events) {
        if (db) await db.put(FRIEND_PREFIX + logId, events);
      },
      async list() {
        if (!db) return [];
        const keys = await db.keys();
        return keys.filter((k) => k.startsWith(FRIEND_PREFIX)).map((k) => k.slice(FRIEND_PREFIX.length));
      },
    };
  }
}
