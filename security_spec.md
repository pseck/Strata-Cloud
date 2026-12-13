# Strata Cloud — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every workspace (`/users/{userId}`), folder (`/users/{userId}/folders/{folderId}`), file (`/users/{userId}/files/{fileId}`), and binary chunk (`/users/{userId}/files/{fileId}/chunks/{chunkId}`) belongs strictly to `userId == request.auth.uid` with a verified email (`request.auth.token.email_verified == true`). No cross-user reads, writes, or list queries are ever permitted.
2. **Master Gate Relational Sync**: Folders and files cannot be created unless the parent `/users/{userId}` workspace exists. Chunks cannot be created or deleted unless the parent `/users/{userId}/files/{fileId}` exists and is owned by `request.auth.uid`.
3. **Retention Lock Enforcement**: A file with `retentionPolicy == 'hold'` cannot be trashed (`isTrashed: true`), overwritten (`ReplaceContent`), or permanently deleted until the owner explicitly updates `retentionPolicy` away from `'hold'`.
4. **Immutability & Temporal Integrity**: `ownerId`, `fileId`, `quotaBytes`, and `createdAt` are immutable after creation. All `createdAt` and `updatedAt` timestamps must match `request.time` (server timestamps).
5. **Path & Payload Volumetric Bounds**: All document IDs must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars. All strings enforce strict `.size()` bounds; chunks are immutable on update and capped at 700,000 characters.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Adversarial Payload / Operation | Expected Result |
|---|---------------|-------------|---------------------------------|-----------------|
| 1 | Unauthenticated Read | `/users/u1/files/f1` | `get` without auth | `PERMISSION_DENIED` |
| 2 | Unverified Email Write | `/users/u1` | `create` with `email_verified: false` | `PERMISSION_DENIED` |
| 3 | Cross-User Identity Spoofing | `/users/u2/files/f1` | Signed in as `u1`, `create` with `ownerId: 'u1'` under `/users/u2` | `PERMISSION_DENIED` |
| 4 | Owner Field Hijack | `/users/u1/files/f1` | Signed in as `u1`, `create` with `ownerId: 'u2'` | `PERMISSION_DENIED` |
| 5 | Shadow / Ghost Field Injection | `/users/u1/files/f1` | `create` or `update` adding extra key `isAdmin: true` | `PERMISSION_DENIED` |
| 6 | ID Poisoning | `/users/u1/files/../../../evil` or 200-char ID | `create` with invalid `fileId` | `PERMISSION_DENIED` |
| 7 | Client Timestamp Forgery | `/users/u1/folders/dir1` | `create` with backdated `createdAt` (`!= request.time`) | `PERMISSION_DENIED` |
| 8 | Immutable Field Mutation | `/users/u1` | `update` attempting to change `quotaBytes` or `createdAt` | `PERMISSION_DENIED` |
| 9 | Legal Hold Bypass (Trash) | `/users/u1/files/holdFile` | `update` setting `isTrashed: true` while `retentionPolicy == 'hold'` | `PERMISSION_DENIED` |
| 10 | Legal Hold Bypass (Delete) | `/users/u1/files/holdFile` | `delete` while `retentionPolicy == 'hold'` | `PERMISSION_DENIED` |
| 11 | Value Poisoning (SHA-256 / Size) | `/users/u1/files/f1` | `create` with `sha256: 'not-a-hash'` or `name` > 200 chars | `PERMISSION_DENIED` |
| 12 | Immutable Chunk Tampering | `/users/u1/files/f1/chunks/c_0` | `update` attempting to mutate persisted chunk payload | `PERMISSION_DENIED` |
