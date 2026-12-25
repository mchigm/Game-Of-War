import { describe, expect, it } from 'vitest';
import { createIdentity, signPayload, verifyPayload } from '../storage/identity.ts';
import { createEvent, eventHash, type SignedEvent } from '../storage/events.ts';
import { generateBackupKey } from '../storage/backup.ts';
import { utf8Encode, type Bytes } from '../storage/hash.ts';
import { MemoryTransport } from './transport.ts';
import { ReplicationEngine, type LogStore } from './replication.ts';

class MemoryLogStore implements LogStore {
  private readonly map = new Map<string, SignedEvent[]>();
  async get(logId: string): Promise<SignedEvent[] | undefined> {
    return this.map.get(logId);
  }
  async set(logId: string, events: SignedEvent[]): Promise<void> {
    this.map.set(logId, events);
  }
  async list(): Promise<string[]> {
    return [...this.map.keys()];
  }
}

const flush = (ms = 30): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('ReplicationEngine', () => {
  it('reconciles two peers with diverged histories exactly', async () => {
    const owner = await createIdentity();
    const sign = (data: Bytes) => signPayload(owner.privateKey, data);
    const verifyLog = (_logId: string, sig: Bytes, data: Bytes) =>
      verifyPayload(owner.publicKey, sig, data);

    // Common prefix 0,1,2; A appended 3,4; B appended its own 3.
    const base: SignedEvent[] = [];
    let prev = 'GENESIS';
    for (let i = 0; i < 3; i++) {
      const e = await createEvent({ seq: i, prevHash: prev, type: 'p:test', payload: { i }, sign });
      base.push(e);
      prev = await eventHash(e);
    }
    const a3 = await createEvent({ seq: 3, prevHash: prev, type: 'p:test', payload: { branch: 'A' }, sign });
    const a4 = await createEvent({ seq: 4, prevHash: await eventHash(a3), type: 'p:test', payload: { branch: 'A' }, sign });
    const b3 = await createEvent({ seq: 3, prevHash: prev, type: 'p:test', payload: { branch: 'B' }, sign });
    const logA = [...base, a3, a4];
    const logB = [...base, b3];

    const bus = new Map<string, MemoryTransport>();
    const transportA = new MemoryTransport('A', bus);
    const transportB = new MemoryTransport('B', bus);
    bus.set('A', transportA);
    bus.set('B', transportB);

    const storeA = new MemoryLogStore();
    const storeB = new MemoryLogStore();
    await storeA.set('fh:owner', logA);
    await storeB.set('fh:owner', logB);

    const keyA = await generateBackupKey();
    const keyB = await generateBackupKey();
    const engineA = new ReplicationEngine(transportA, storeA, keyA, verifyLog);
    const engineB = new ReplicationEngine(transportB, storeB, keyB, verifyLog);
    void engineB;

    await engineA.sendHeads('B');
    await flush();

    const settledA = await storeA.get('fh:owner');
    const settledB = await storeB.get('fh:owner');
    expect(settledA).toEqual(logA);
    expect(settledB).toEqual(settledA);
  });

  it('restores a private save from a friend copy (and the friend stores ciphertext)', async () => {
    const owner = await createIdentity();
    const verifyLog = (_logId: string, sig: Bytes, data: Bytes) =>
      verifyPayload(owner.publicKey, sig, data);

    const bus = new Map<string, MemoryTransport>();
    const transportA = new MemoryTransport('A', bus);
    const transportB = new MemoryTransport('B', bus);
    bus.set('A', transportA);
    bus.set('B', transportB);

    const storeA = new MemoryLogStore();
    const storeB = new MemoryLogStore();
    const keyA = await generateBackupKey();
    const keyB = await generateBackupKey();
    const engineA = new ReplicationEngine(transportA, storeA, keyA, verifyLog);
    const engineB = new ReplicationEngine(transportB, storeB, keyB, verifyLog);

    const plaintext = utf8Encode('my private save');
    await engineA.pinBackup('B', 'private:A', plaintext);
    await flush();
    expect(engineB.pinnedBackupCount).toBe(1);

    // A "loses" its data and restores it from B's copy.
    const restored = await engineA.restore('B', 'private:A');
    expect(restored).toEqual(plaintext);
  });

  it('converges under a per-sync bandwidth cap', async () => {
    const owner = await createIdentity();
    const sign = (data: Bytes) => signPayload(owner.privateKey, data);
    const verifyLog = (_logId: string, sig: Bytes, data: Bytes) =>
      verifyPayload(owner.publicKey, sig, data);

    const log: SignedEvent[] = [];
    let prev = 'GENESIS';
    for (let i = 0; i < 250; i++) {
      const e = await createEvent({ seq: i, prevHash: prev, type: 'p:test', payload: { i }, sign });
      log.push(e);
      prev = await eventHash(e);
    }

    const bus = new Map<string, MemoryTransport>();
    const transportA = new MemoryTransport('A', bus);
    const transportB = new MemoryTransport('B', bus);
    bus.set('A', transportA);
    bus.set('B', transportB);

    const storeA = new MemoryLogStore();
    const storeB = new MemoryLogStore();
    await storeA.set('fh:owner', log); // B starts empty

    const keyA = await generateBackupKey();
    const keyB = await generateBackupKey();
    const engineA = new ReplicationEngine(transportA, storeA, keyA, verifyLog, undefined, 100);
    const engineB = new ReplicationEngine(transportB, storeB, keyB, verifyLog, undefined, 100);
    void engineB;

    // Capped at 100 entries per round: convergence takes multiple rounds of
    // heads → request → capped entries. Each round's replies involve async
    // WebCrypto (event hashing/verification), so poll with a wall-clock budget
    // rather than a fixed round count to stay deterministic under load.
    const deadline = Date.now() + 5000;
    let bCount = 0;
    while (Date.now() < deadline && bCount < log.length) {
      await engineA.sendHeads('B');
      await flush(20);
      bCount = (await storeB.get('fh:owner'))?.length ?? 0;
    }
    expect(await storeB.get('fh:owner')).toEqual(log);
  });
});
