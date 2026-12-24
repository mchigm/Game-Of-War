import { base64UrlToBytes, bytesToBase64Url, type Bytes } from './hash.ts';

export interface EncryptedBackup {
  iv: string;
  ciphertext: string;
}

/** AES-256-GCM key for encrypting private-save backups. Non-extractable. */
export async function generateBackupKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptBackup(key: CryptoKey, plaintext: Bytes): Promise<EncryptedBackup> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return { iv: bytesToBase64Url(iv), ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)) };
}

/** Returns null on any failure (wrong key, tampered ciphertext, bad iv). */
export async function decryptBackup(key: CryptoKey, backup: EncryptedBackup): Promise<Bytes | null> {
  try {
    const iv = base64UrlToBytes(backup.iv);
    const ciphertext = base64UrlToBytes(backup.ciphertext);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    return new Uint8Array(plain);
  } catch {
    return null;
  }
}
