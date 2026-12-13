/**
 * Local Device Block Vault (IndexedDB)
 *
 * Retains compressed file payloads on the current device for instant offline
 * previews and large-file retention beyond Firestore's per-document chunk budget.
 */

const DB_NAME = 'strata_cloud_block_vault';
const DB_VERSION = 1;
const STORE_NAME = 'blocks';

interface StoredBlockRecord {
  key: string; // `${uid}:${fileId}`
  uid: string;
  fileId: string;
  sha256: string;
  compression: 'gzip' | 'none';
  payload: ArrayBuffer;
  savedAt: number;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local block vault.'));
  });
}

export async function putLocalBlock(
  uid: string,
  fileId: string,
  sha256: string,
  compression: 'gzip' | 'none',
  payload: Uint8Array
): Promise<void> {
  try {
    const db = await openVaultDb();
    const copy = new Uint8Array(payload.byteLength);
    copy.set(payload);
    const record: StoredBlockRecord = {
      key: `${uid}:${fileId}`,
      uid,
      fileId,
      sha256,
      compression,
      payload: copy.buffer,
      savedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write local block.'));
    });
    db.close();
  } catch (err) {
    console.warn('Local block cache write skipped:', err);
  }
}

export async function getLocalBlock(
  uid: string,
  fileId: string
): Promise<{ payload: Uint8Array; compression: 'gzip' | 'none' } | null> {
  try {
    const db = await openVaultDb();
    const record = await new Promise<StoredBlockRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(`${uid}:${fileId}`);
      req.onsuccess = () => resolve(req.result as StoredBlockRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record) return null;
    return {
      payload: new Uint8Array(record.payload),
      compression: record.compression,
    };
  } catch {
    return null;
  }
}

export async function deleteLocalBlock(uid: string, fileId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(`${uid}:${fileId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore local cache cleanup failures
  }
}
