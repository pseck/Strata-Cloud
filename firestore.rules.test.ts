/**
 * Phase 0 Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 *
 * Designed to verify all 12 adversarial cases in `security_spec.md` return
 * PERMISSION_DENIED against `firestore.rules`.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  actor: { uid: string | null; emailVerified: boolean };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  existingDoc?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

const VALID_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated file read',
    actor: { uid: null, emailVerified: false },
    operation: 'get',
    path: '/users/userA/files/file_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email workspace creation',
    actor: { uid: 'userA', emailVerified: false },
    operation: 'create',
    path: '/users/userA',
    payload: {
      ownerId: 'userA',
      workspaceName: 'My Vault',
      quotaBytes: 1000000000000000,
      defaultRetention: 'indefinite',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user path write attempt',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'create',
    path: '/users/userB/files/file_1',
    payload: { ownerId: 'userA', name: 'spoof.txt' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'OwnerId spoofing inside own path',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'create',
    path: '/users/userA/files/file_1',
    payload: { ownerId: 'userB', name: 'spoof.txt' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow / ghost field injection on file update',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'update',
    path: '/users/userA/files/file_1',
    payload: { isStarred: true, isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Document ID poisoning with oversized invalid ID',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'create',
    path: `/users/userA/files/${'x'.repeat(180)}`,
    payload: { ownerId: 'userA', name: 'overflow.txt' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Backdated client timestamp forgery',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'create',
    path: '/users/userA/folders/folder_1',
    payload: {
      ownerId: 'userA',
      name: 'Backdated',
      parentId: 'root',
      color: 'slate',
      isTrashed: false,
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable quotaBytes tampering on workspace update',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'update',
    path: '/users/userA',
    payload: { quotaBytes: 9999999999999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Legal Hold bypass via trashing file',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'update',
    path: '/users/userA/files/hold_file',
    existingDoc: { ownerId: 'userA', retentionPolicy: 'hold', isTrashed: false },
    payload: { isTrashed: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Legal Hold bypass via direct permanent delete',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'delete',
    path: '/users/userA/files/hold_file',
    existingDoc: { ownerId: 'userA', retentionPolicy: 'hold', isTrashed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value poisoning with malformed SHA-256 checksum',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'create',
    path: '/users/userA/files/file_bad_hash',
    payload: {
      ownerId: 'userA',
      name: 'doc.txt',
      folderId: 'root',
      mimeType: 'text/plain',
      category: 'document',
      sizeBytes: 12,
      compressedBytes: 12,
      sha256: 'NOT_A_VALID_SHA256_HASH',
      chunkCount: 1,
      storageTier: 'cloud',
      compression: 'none',
      retentionPolicy: 'indefinite',
      isStarred: false,
      isTrashed: false,
      deviceOrigin: 'Web Browser',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Immutable chunk tampering via update',
    actor: { uid: 'userA', emailVerified: true },
    operation: 'update',
    path: '/users/userA/files/file_1/chunks/c_0',
    existingDoc: { ownerId: 'userA', fileId: 'file_1', index: 0, data: VALID_SHA },
    payload: { data: 'tampered_base64_payload' },
    expected: 'PERMISSION_DENIED',
  },
];
