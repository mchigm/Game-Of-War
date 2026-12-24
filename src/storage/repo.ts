import { base64UrlToBytes, bytesToBase64Url, sha256Hex, type Bytes } from './hash.ts';

/**
 * Content-addressed blob store over the Origin Private File System (OPFS).
 * Blobs are stored as files named by their hex SHA-256, so identical content
 * deduplicates automatically across friends and layers.
 */
export class BlobRepo {
  private root: FileSystemDirectoryHandle;

  constructor(root: FileSystemDirectoryHandle) {
    this.root = root;
  }

  static async open(): Promise<BlobRepo> {
    return new BlobRepo(await navigator.storage.getDirectory());
  }

  async put(bytes: Bytes): Promise<string> {
    const hash = await sha256Hex(bytes);
    const handle = await this.root.getFileHandle(hash, { create: true });
    const writable = await handle.createWritable();
    await writable.write(bytes);
    await writable.close();
    return hash;
  }

  async get(hash: string): Promise<Bytes | null> {
    try {
      const handle = await this.root.getFileHandle(hash);
      const file = await handle.getFile();
      return new Uint8Array(await file.arrayBuffer());
    } catch {
      return null;
    }
  }

  async has(hash: string): Promise<boolean> {
    try {
      await this.root.getFileHandle(hash);
      return true;
    } catch {
      return false;
    }
  }

  /** Exports all stored blobs as a hash → base64url map (for backup/import). */
  async exportAll(): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for await (const [name, handle] of this.root.entries()) {
      if (handle.kind !== 'file') continue;
      const file = await (handle as FileSystemFileHandle).getFile();
      const bytes = new Uint8Array(await file.arrayBuffer());
      out[name] = bytesToBase64Url(bytes);
    }
    return out;
  }

  /** Imports a hash → base64url map, overwriting any existing blob with the same hash. */
  async importAll(map: Record<string, string>): Promise<void> {
    for (const [hash, b64] of Object.entries(map)) {
      await this.put(base64UrlToBytes(b64));
      void hash;
    }
  }
}
