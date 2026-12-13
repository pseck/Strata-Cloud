import type { Timestamp } from 'firebase/firestore';

export type RetentionPolicy = 'indefinite' | '30d' | '1y' | 'hold';
export type FolderColor = 'slate' | 'blue' | 'emerald' | 'amber' | 'rose';
export type FileCategory = 'document' | 'image' | 'video' | 'audio' | 'archive' | 'code' | 'other';
export type StorageTier = 'cloud' | 'device';
export type CompressionCodec = 'gzip' | 'none';

export const PETABYTE_QUOTA_BYTES = 1_000_000_000_000_000;

export const SCHEMA_LIMITS = {
  WORKSPACE_NAME_MAX: 80,
  FOLDER_NAME_MAX: 120,
  FILE_NAME_MAX: 200,
  MIME_TYPE_MAX: 120,
  DEVICE_ORIGIN_MAX: 80,
  ID_MAX: 128,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  SHA256_REGEX: /^[a-f0-9]{64}$/,
  MAX_CHUNK_COUNT: 40,
  MAX_CHUNK_BASE64_CHARS: 700_000,
  RAW_CHUNK_BYTES: 420_000,
  MAX_CLOUD_SYNC_COMPRESSED_BYTES: 420_000 * 30,
} as const;

export interface UserWorkspace {
  id: string;
  ownerId: string;
  workspaceName: string;
  quotaBytes: number;
  defaultRetention: RetentionPolicy;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CloudFolder {
  id: string;
  ownerId: string;
  name: string;
  parentId: string;
  color: FolderColor;
  isTrashed: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CloudFile {
  id: string;
  ownerId: string;
  name: string;
  folderId: string;
  mimeType: string;
  category: FileCategory;
  sizeBytes: number;
  compressedBytes: number;
  sha256: string;
  chunkCount: number;
  storageTier: StorageTier;
  compression: CompressionCodec;
  retentionPolicy: RetentionPolicy;
  isStarred: boolean;
  isTrashed: boolean;
  deviceOrigin: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FileChunk {
  id: string;
  ownerId: string;
  fileId: string;
  index: number;
  data: string;
  createdAt: Timestamp | null;
}

export interface UploadTaskProgress {
  id: string;
  fileName: string;
  stage: 'hashing' | 'compressing' | 'uploading' | 'done' | 'error';
  percent: number;
  storageTier?: StorageTier;
  deduplicated?: boolean;
  savedRatio?: number;
  error?: string;
}

export type VaultNavSection = 'all' | 'starred' | 'recent' | 'locked' | 'trash';
