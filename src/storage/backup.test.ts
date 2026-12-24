import { describe, expect, it } from 'vitest';
import { decryptBackup, encryptBackup, generateBackupKey } from './backup.ts';
import { utf8Encode } from './hash.ts';

describe('backup (AES-GCM)', () => {
  it('round-trips a plaintext', async () => {
    const key = await generateBackupKey();
    const plaintext = utf8Encode('my private save');
    const backup = await encryptBackup(key, plaintext);
    expect(await decryptBackup(key, backup)).toEqual(plaintext);
  });

  it('is unreadable with a different key', async () => {
    const aKey = await generateBackupKey();
    const bKey = await generateBackupKey();
    const backup = await encryptBackup(aKey, utf8Encode('secret'));
    expect(await decryptBackup(bKey, backup)).toBeNull();
  });

  it('rejects tampered ciphertext', async () => {
    const key = await generateBackupKey();
    const backup = await encryptBackup(key, utf8Encode('secret'));
    // Flip a middle character (the last chars may be padding bits that decode identically).
    const mid = Math.floor(backup.ciphertext.length / 2);
    const chars = backup.ciphertext.split('');
    chars[mid] = chars[mid] === 'A' ? 'B' : 'A';
    const flipped = { iv: backup.iv, ciphertext: chars.join('') };
    expect(await decryptBackup(key, flipped)).toBeNull();
  });
});
