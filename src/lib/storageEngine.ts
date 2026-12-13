import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  categorizeFile,
  detectDeviceOrigin,
  generateSafeId,
} from './format';
import { deleteLocalBlock, getLocalBlock, putLocalBlock } from './localBlockStore';
import {
  PETABYTE_QUOTA_BYTES,
  SCHEMA_LIMITS,
  type CloudFile,
  type CloudFolder,
  type CompressionCodec,
  type FolderColor,
  type RetentionPolicy,
  type StorageTier,
  type UploadTaskProgress,
  type UserWorkspace,
} from '../types/cloud';

// --- Binary & Crypto Helpers ---

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function compressBytes(
  rawBytes: Uint8Array
): Promise<{ payload: Uint8Array; codec: CompressionCodec }> {
  if (rawBytes.byteLength < 64 || typeof CompressionStream === 'undefined') {
    return { payload: rawBytes, codec: 'none' };
  }
  try {
    const stream = new Blob([rawBytes.slice()]).stream().pipeThrough(new CompressionStream('gzip'));
    const compressedBuffer = await new Response(stream).arrayBuffer();
    const compressed = new Uint8Array(compressedBuffer);
    if (compressed.byteLength < rawBytes.byteLength) {
      return { payload: compressed, codec: 'gzip' };
    }
    return { payload: rawBytes, codec: 'none' };
  } catch {
    return { payload: rawBytes, codec: 'none' };
  }
}

export async function decompressBytes(
  payload: Uint8Array,
  codec: CompressionCodec
): Promise<Uint8Array> {
  if (codec === 'none' || payload.byteLength === 0) {
    return payload;
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support Gzip decompression streams.');
  }
  const stream = new Blob([payload.slice()]).stream().pipeThrough(new DecompressionStream('gzip'));
  const rawBuffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(rawBuffer);
}

function uint8ToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function sanitizeString(input: string, maxLength: number, fallback: string): string {
  const trimmed = input.trim().slice(0, maxLength);
  return trimmed.length > 0 ? trimmed : fallback;
}

// --- Workspace Operations ---

export async function ensureUserWorkspace(
  uid: string,
  displayName?: string | null
): Promise<UserWorkspace> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: snap.id,
        ownerId: data.ownerId,
        workspaceName: data.workspaceName,
        quotaBytes: data.quotaBytes,
        defaultRetention: data.defaultRetention,
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
      };
    }
    const baseName = displayName ? `${displayName.split(' ')[0]}'s Vault` : 'Primary Cloud Vault';
    const workspaceName = sanitizeString(baseName, SCHEMA_LIMITS.WORKSPACE_NAME_MAX, 'Primary Cloud Vault');
    await setDoc(ref, {
      ownerId: uid,
      workspaceName,
      quotaBytes: PETABYTE_QUOTA_BYTES,
      defaultRetention: 'indefinite' as RetentionPolicy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const createdSnap = await getDoc(ref);
    const created = createdSnap.data()!;
    return {
      id: createdSnap.id,
      ownerId: created.ownerId,
      workspaceName: created.workspaceName,
      quotaBytes: created.quotaBytes,
      defaultRetention: created.defaultRetention,
      createdAt: created.createdAt ?? null,
      updatedAt: created.updatedAt ?? null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateWorkspaceSettings(
  uid: string,
  updates: { workspaceName?: string; defaultRetention?: RetentionPolicy }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.workspaceName !== undefined) {
      payload.workspaceName = sanitizeString(
        updates.workspaceName,
        SCHEMA_LIMITS.WORKSPACE_NAME_MAX,
        'Primary Cloud Vault'
      );
    }
    if (updates.defaultRetention !== undefined) {
      payload.defaultRetention = updates.defaultRetention;
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Folder Operations ---

export async function createCloudFolder(
  uid: string,
  name: string,
  parentId: string = 'root',
  color: FolderColor = 'slate'
): Promise<string> {
  const folderId = generateSafeId('fld');
  const path = `users/${uid}/folders/${folderId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'folders', folderId), {
      ownerId: uid,
      name: sanitizeString(name, SCHEMA_LIMITS.FOLDER_NAME_MAX, 'Untitled Folder'),
      parentId: SCHEMA_LIMITS.ID_REGEX.test(parentId) ? parentId : 'root',
      color,
      isTrashed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return folderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameCloudFolder(
  uid: string,
  folderId: string,
  name: string,
  color: FolderColor
): Promise<void> {
  const path = `users/${uid}/folders/${folderId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'folders', folderId), {
      name: sanitizeString(name, SCHEMA_LIMITS.FOLDER_NAME_MAX, 'Untitled Folder'),
      color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setFolderTrashed(
  uid: string,
  folderId: string,
  isTrashed: boolean
): Promise<void> {
  const path = `users/${uid}/folders/${folderId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'folders', folderId), {
      isTrashed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFolderPermanently(uid: string, folderId: string): Promise<void> {
  const path = `users/${uid}/folders/${folderId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'folders', folderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- File Upload, Creation, Editing & Retention ---

export async function uploadFileToVault(
  uid: string,
  file: File,
  folderId: string,
  retentionPolicy: RetentionPolicy,
  existingHashes: Set<string>,
  onProgress?: (progress: UploadTaskProgress) => void
): Promise<string> {
  const fileId = generateSafeId('fil');
  const safeName = sanitizeString(file.name, SCHEMA_LIMITS.FILE_NAME_MAX, 'untitled_file');
  const safeMime = sanitizeString(
    file.type || 'application/octet-stream',
    SCHEMA_LIMITS.MIME_TYPE_MAX,
    'application/octet-stream'
  );
  const safeFolderId = SCHEMA_LIMITS.ID_REGEX.test(folderId) ? folderId : 'root';
  const deviceOrigin = sanitizeString(
    detectDeviceOrigin(),
    SCHEMA_LIMITS.DEVICE_ORIGIN_MAX,
    'Web Device'
  );

  onProgress?.({
    id: fileId,
    fileName: safeName,
    stage: 'hashing',
    percent: 12,
  });

  const arrayBuffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(arrayBuffer);
  const sha256 = await computeSha256Hex(rawBytes);
  const deduplicated = existingHashes.has(sha256);

  onProgress?.({
    id: fileId,
    fileName: safeName,
    stage: 'compressing',
    percent: 32,
    deduplicated,
  });

  const { payload, codec } = await compressBytes(rawBytes);
  const savedRatio =
    rawBytes.byteLength > 0
      ? Math.max(0, Math.round((1 - payload.byteLength / rawBytes.byteLength) * 100))
      : 0;

  // Always retain locally in IndexedDB for instant offline recall on this device
  await putLocalBlock(uid, fileId, sha256, codec, payload);

  const canCloudSync = payload.byteLength <= SCHEMA_LIMITS.MAX_CLOUD_SYNC_COMPRESSED_BYTES;
  const storageTier: StorageTier = canCloudSync ? 'cloud' : 'device';

  const encodedChunks: string[] = [];
  if (canCloudSync && payload.byteLength > 0) {
    for (let offset = 0; offset < payload.byteLength; offset += SCHEMA_LIMITS.RAW_CHUNK_BYTES) {
      const slice = payload.subarray(
        offset,
        Math.min(offset + SCHEMA_LIMITS.RAW_CHUNK_BYTES, payload.byteLength)
      );
      encodedChunks.push(uint8ToBase64(slice));
    }
  }

  onProgress?.({
    id: fileId,
    fileName: safeName,
    stage: 'uploading',
    percent: 50,
    storageTier,
    deduplicated,
    savedRatio,
  });

  const filePath = `users/${uid}/files/${fileId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'files', fileId), {
      ownerId: uid,
      name: safeName,
      folderId: safeFolderId,
      mimeType: safeMime,
      category: categorizeFile(safeName, safeMime),
      sizeBytes: rawBytes.byteLength,
      compressedBytes: payload.byteLength,
      sha256,
      chunkCount: encodedChunks.length,
      storageTier,
      compression: codec,
      retentionPolicy,
      isStarred: false,
      isTrashed: false,
      deviceOrigin,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, filePath);
  }

  // Persist compressed chunks into Firestore for cross-device retrieval
  if (encodedChunks.length > 0) {
    for (let i = 0; i < encodedChunks.length; i++) {
      const chunkId = generateSafeId(`chk_${i}`);
      const chunkPath = `users/${uid}/files/${fileId}/chunks/${chunkId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'files', fileId, 'chunks', chunkId), {
          ownerId: uid,
          fileId,
          index: i,
          data: encodedChunks[i],
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, chunkPath);
      }
      const pct = 50 + Math.round(((i + 1) / encodedChunks.length) * 48);
      onProgress?.({
        id: fileId,
        fileName: safeName,
        stage: 'uploading',
        percent: pct,
        storageTier,
        deduplicated,
        savedRatio,
      });
    }
  }

  onProgress?.({
    id: fileId,
    fileName: safeName,
    stage: 'done',
    percent: 100,
    storageTier,
    deduplicated,
    savedRatio,
  });

  return fileId;
}

export async function createTextDocumentInVault(
  uid: string,
  name: string,
  content: string,
  folderId: string,
  retentionPolicy: RetentionPolicy,
  existingHashes: Set<string>
): Promise<string> {
  const safeName = name.includes('.') ? name : `${name}.md`;
  const mime = safeName.endsWith('.json')
    ? 'application/json'
    : safeName.endsWith('.txt')
      ? 'text/plain'
      : 'text/markdown';
  const file = new File([content], safeName, { type: mime });
  return uploadFileToVault(uid, file, folderId, retentionPolicy, existingHashes);
}

export async function retrieveFileBytes(
  uid: string,
  file: CloudFile
): Promise<{ bytes: Uint8Array; source: 'local-cache' | 'cloud-sync' }> {
  if (file.sizeBytes === 0) {
    return { bytes: new Uint8Array(0), source: 'cloud-sync' };
  }

  // 1. Check local IndexedDB cache first for instant zero-latency access
  const cached = await getLocalBlock(uid, file.id);
  if (cached) {
    const raw = await decompressBytes(cached.payload, cached.compression);
    return { bytes: raw, source: 'local-cache' };
  }

  // 2. If cloud-synced, reassemble compressed chunks from Firestore
  if (file.storageTier === 'cloud' && file.chunkCount > 0) {
    const chunksPath = `users/${uid}/files/${file.id}/chunks`;
    try {
      const q = query(
        collection(db, 'users', uid, 'files', file.id, 'chunks'),
        where('ownerId', '==', uid),
        limit(SCHEMA_LIMITS.MAX_CHUNK_COUNT)
      );
      const snapshot = await getDocs(q);
      const chunks = snapshot.docs
        .map((d) => d.data() as { index: number; data: string })
        .sort((a, b) => a.index - b.index);

      if (chunks.length === 0) {
        throw new Error('Cloud chunks for this file could not be located.');
      }

      const decodedSlices = chunks.map((c) => base64ToUint8(c.data));
      const totalLength = decodedSlices.reduce((sum, s) => sum + s.byteLength, 0);
      const combined = new Uint8Array(totalLength);
      let cursor = 0;
      for (const slice of decodedSlices) {
        combined.set(slice, cursor);
        cursor += slice.byteLength;
      }

      // Cache locally for instant subsequent opens on this device
      await putLocalBlock(uid, file.id, file.sha256, file.compression, combined);
      const raw = await decompressBytes(combined, file.compression);
      return { bytes: raw, source: 'cloud-sync' };
    } catch (error) {
      if (error instanceof Error && error.message.includes('Cloud chunks')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.LIST, chunksPath);
    }
  }

  throw new Error(
    `This large file (${file.name}) is stored in the local block vault on "${file.deviceOrigin}". Open Strata Cloud on that device to download or export its binary payload.`
  );
}

export async function updateTextFileContent(
  uid: string,
  file: CloudFile,
  newContent: string
): Promise<void> {
  if (file.retentionPolicy === 'hold') {
    throw new Error('Cannot modify file content while Legal Hold is active.');
  }

  const encoder = new TextEncoder();
  const rawBytes = encoder.encode(newContent);
  const sha256 = await computeSha256Hex(rawBytes);
  const { payload, codec } = await compressBytes(rawBytes);

  await putLocalBlock(uid, file.id, sha256, codec, payload);

  const canCloudSync = payload.byteLength <= SCHEMA_LIMITS.MAX_CLOUD_SYNC_COMPRESSED_BYTES;
  const storageTier: StorageTier = canCloudSync ? 'cloud' : 'device';

  const encodedChunks: string[] = [];
  if (canCloudSync && payload.byteLength > 0) {
    for (let offset = 0; offset < payload.byteLength; offset += SCHEMA_LIMITS.RAW_CHUNK_BYTES) {
      const slice = payload.subarray(
        offset,
        Math.min(offset + SCHEMA_LIMITS.RAW_CHUNK_BYTES, payload.byteLength)
      );
      encodedChunks.push(uint8ToBase64(slice));
    }
  }

  // Record existing chunk refs so we can clean them up after writing the new revision
  const chunksPath = `users/${uid}/files/${file.id}/chunks`;
  let existingChunkRefs: ReturnType<typeof doc>[] = [];
  try {
    const oldSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'files', file.id, 'chunks'),
        where('ownerId', '==', uid),
        limit(SCHEMA_LIMITS.MAX_CHUNK_COUNT)
      )
    );
    existingChunkRefs = oldSnap.docs.map((d) => d.ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }

  // Write new revision chunks
  for (let i = 0; i < encodedChunks.length; i++) {
    const chunkId = generateSafeId(`chk_${i}`);
    const chunkPath = `users/${uid}/files/${file.id}/chunks/${chunkId}`;
    try {
      await setDoc(doc(db, 'users', uid, 'files', file.id, 'chunks', chunkId), {
        ownerId: uid,
        fileId: file.id,
        index: i,
        data: encodedChunks[i],
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, chunkPath);
    }
  }

  // Update file metadata via ReplaceContent action
  const filePath = `users/${uid}/files/${file.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'files', file.id), {
      sizeBytes: rawBytes.byteLength,
      compressedBytes: payload.byteLength,
      sha256,
      chunkCount: encodedChunks.length,
      storageTier,
      compression: codec,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, filePath);
  }

  // Remove old revision chunks
  if (existingChunkRefs.length > 0) {
    try {
      const batch = writeBatch(db);
      for (const ref of existingChunkRefs) {
        batch.delete(ref);
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, chunksPath);
    }
  }
}

export async function renameOrMoveFile(
  uid: string,
  fileId: string,
  updates: { name?: string; folderId?: string }
): Promise<void> {
  const path = `users/${uid}/files/${fileId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.name !== undefined) {
      payload.name = sanitizeString(updates.name, SCHEMA_LIMITS.FILE_NAME_MAX, 'untitled_file');
    }
    if (updates.folderId !== undefined) {
      payload.folderId = SCHEMA_LIMITS.ID_REGEX.test(updates.folderId) ? updates.folderId : 'root';
    }
    await updateDoc(doc(db, 'users', uid, 'files', fileId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleFileStar(
  uid: string,
  fileId: string,
  isStarred: boolean
): Promise<void> {
  const path = `users/${uid}/files/${fileId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'files', fileId), {
      isStarred,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFileRetention(
  uid: string,
  fileId: string,
  retentionPolicy: RetentionPolicy
): Promise<void> {
  const path = `users/${uid}/files/${fileId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'files', fileId), {
      retentionPolicy,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setFileTrashed(
  uid: string,
  file: CloudFile,
  isTrashed: boolean
): Promise<void> {
  if (isTrashed && file.retentionPolicy === 'hold') {
    throw new Error('This file is protected by Legal Hold. Lift the hold before moving to Trash.');
  }
  const path = `users/${uid}/files/${file.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'files', file.id), {
      isTrashed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFilePermanently(uid: string, file: CloudFile): Promise<void> {
  if (file.retentionPolicy === 'hold') {
    throw new Error('Cannot permanently delete a file protected by Legal Hold.');
  }

  // Delete cloud chunks first while parent CloudFile document still exists
  const chunksPath = `users/${uid}/files/${file.id}/chunks`;
  try {
    const chunkSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'files', file.id, 'chunks'),
        where('ownerId', '==', uid),
        limit(SCHEMA_LIMITS.MAX_CHUNK_COUNT)
      )
    );
    if (!chunkSnap.empty) {
      const batch = writeBatch(db);
      chunkSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, chunksPath);
  }

  const filePath = `users/${uid}/files/${file.id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'files', file.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, filePath);
  }

  await deleteLocalBlock(uid, file.id);
}

export function triggerBrowserDownload(bytes: Uint8Array, fileName: string, mimeType: string): void {
  const blob = new Blob([bytes.slice()], { type: mimeType || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
