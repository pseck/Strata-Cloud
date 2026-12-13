import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  File as FileIcon,
  Lock,
  RotateCcw,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { CloudFile, CloudFolder, RetentionPolicy } from '../types/cloud';
import {
  formatBytes,
  formatFullTimestamp,
  isPreviewableText,
  retentionLabel,
} from '../lib/format';
import {
  retrieveFileBytes,
  triggerBrowserDownload,
  updateTextFileContent,
} from '../lib/storageEngine';

interface FileInspectorDrawerProps {
  uid: string;
  file: CloudFile | null;
  folders: CloudFolder[];
  onClose: () => void;
  onToggleStar: (file: CloudFile) => Promise<void>;
  onUpdateRetention: (file: CloudFile, policy: RetentionPolicy) => Promise<void>;
  onRenameOrMove: (file: CloudFile, updates: { name?: string; folderId?: string }) => Promise<void>;
  onTrashOrRestore: (file: CloudFile, isTrashed: boolean) => Promise<void>;
  onDeletePermanently: (file: CloudFile) => Promise<void>;
}

export function FileInspectorDrawer({
  uid,
  file,
  folders,
  onClose,
  onToggleStar,
  onUpdateRetention,
  onRenameOrMove,
  onTrashOrRestore,
  onDeletePermanently,
}: FileInspectorDrawerProps) {
  const [loadingPayload, setLoadingPayload] = useState(false);
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [payloadSource, setPayloadSource] = useState<'local-cache' | 'cloud-sync' | null>(null);
  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);

  const [editingText, setEditingText] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [savingText, setSavingText] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [copiedSha, setCopiedSha] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);

  useEffect(() => {
    if (!file) return;
    setEditingText(false);
    setEditingName(false);
    setDraftName(file.name);
    setActionError(null);
    setConfirmPurge(false);

    let active = true;
    let createdUrl: string | null = null;

    const load = async () => {
      setLoadingPayload(true);
      setPayloadError(null);
      setRawBytes(null);
      setPreviewUrl(null);
      setTextContent(null);
      try {
        const { bytes, source } = await retrieveFileBytes(uid, file);
        if (!active) return;
        setRawBytes(bytes);
        setPayloadSource(source);

        if (isPreviewableText(file) && bytes.byteLength <= 1_500_000) {
          const decoded = new TextDecoder().decode(bytes);
          setTextContent(decoded);
          setDraftText(decoded);
        } else if (
          file.category === 'image' ||
          file.category === 'audio' ||
          file.category === 'video' ||
          file.mimeType === 'application/pdf'
        ) {
          const blob = new Blob([bytes.slice()], { type: file.mimeType || 'application/octet-stream' });
          createdUrl = URL.createObjectURL(blob);
          setPreviewUrl(createdUrl);
        }
      } catch (err) {
        if (!active) return;
        setPayloadError(err instanceof Error ? err.message : 'Unable to retrieve file bytes.');
      } finally {
        if (active) setLoadingPayload(false);
      }
    };

    load();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [uid, file?.id, file?.sha256]);

  if (!file) return null;

  const isLocked = file.retentionPolicy === 'hold';
  const compressionPct =
    file.sizeBytes > 0
      ? Math.max(0, Math.round((1 - file.compressedBytes / file.sizeBytes) * 100))
      : 0;

  const handleDownload = async () => {
    setActionError(null);
    try {
      if (rawBytes) {
        triggerBrowserDownload(rawBytes, file.name, file.mimeType);
        return;
      }
      setBusyAction(true);
      const { bytes } = await retrieveFileBytes(uid, file);
      triggerBrowserDownload(bytes, file.name, file.mimeType);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveText = async () => {
    setSavingText(true);
    setActionError(null);
    try {
      await updateTextFileContent(uid, file, draftText);
      setTextContent(draftText);
      setEditingText(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSavingText(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed || trimmed === file.name) {
      setEditingName(false);
      return;
    }
    setBusyAction(true);
    setActionError(null);
    try {
      await onRenameOrMove(file, { name: trimmed });
      setEditingName(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Rename failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopySha = async () => {
    try {
      await navigator.clipboard.writeText(file.sha256);
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const activeFolders = folders.filter((f) => !f.isTrashed);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/30"
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${file.name}`}
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside className="w-full max-w-xl bg-white border-l border-slate-200 h-full flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            {editingName ? (
              <form onSubmit={handleRenameSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1 text-sm font-medium border border-blue-600 rounded-md focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded-md whitespace-nowrap cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(file.name);
                    setEditingName(false);
                  }}
                  className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-semibold text-slate-900 truncate">
                  {file.name}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  aria-label="Rename file"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors cursor-pointer shrink-0"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span className="font-mono tabular-nums">{formatBytes(file.sizeBytes)}</span>
              <span aria-hidden="true">·</span>
              <span>{file.storageTier === 'cloud' ? 'Cloud synced' : 'Local block vault'}</span>
              <span aria-hidden="true">·</span>
              <span className={isLocked ? 'text-amber-700 font-medium' : ''}>
                {retentionLabel(file.retentionPolicy)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleStar(file)}
              aria-label={file.isStarred ? 'Unstar file' : 'Star file'}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                file.isStarred
                  ? 'text-amber-600 bg-amber-50 hover:bg-amber-100'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Star className={`w-4 h-4 ${file.isStarred ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspector"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Primary Action Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={busyAction || loadingPayload}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Download Original
            </button>

            {textContent !== null && !file.isTrashed && (
              <button
                type="button"
                disabled={isLocked}
                onClick={() => {
                  setDraftText(textContent);
                  setEditingText((v) => !v);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
                {editingText ? 'Cancel Edit' : 'Edit Content'}
              </button>
            )}
          </div>

          {actionError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {actionError}
            </div>
          )}

          {/* Live File Preview */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-700">Preview</h3>
              {payloadSource && (
                <span className="text-xs text-slate-500">
                  Loaded from {payloadSource === 'local-cache' ? 'device block cache' : 'cloud chunks'}
                </span>
              )}
            </div>

            {loadingPayload ? (
              <div className="h-52 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center">
                <div className="text-xs text-slate-500">Reassembling & decompressing blocks...</div>
              </div>
            ) : payloadError ? (
              <div className="p-4 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 leading-relaxed">
                {payloadError}
              </div>
            ) : file.category === 'image' && previewUrl ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-center max-h-80 overflow-hidden">
                <img
                  src={previewUrl}
                  alt={file.name}
                  className="max-h-72 w-auto object-contain rounded"
                />
              </div>
            ) : file.category === 'video' && previewUrl ? (
              <video
                src={previewUrl}
                controls
                className="w-full max-h-72 rounded-lg border border-slate-200 bg-slate-950"
              />
            ) : file.category === 'audio' && previewUrl ? (
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50">
                <audio src={previewUrl} controls className="w-full" />
              </div>
            ) : file.mimeType === 'application/pdf' && previewUrl ? (
              <iframe
                src={previewUrl}
                title={file.name}
                className="w-full h-72 rounded-lg border border-slate-200 bg-white"
              />
            ) : textContent !== null ? (
              editingText ? (
                <div className="space-y-2.5">
                  <textarea
                    rows={12}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    className="w-full p-3 text-xs font-mono leading-relaxed border border-blue-600 rounded-lg focus:outline-none resize-y"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingText(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      disabled={savingText}
                      onClick={handleSaveText}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-md cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingText ? 'Syncing Revision...' : 'Save Revision'}
                    </button>
                  </div>
                </div>
              ) : (
                <pre className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800 whitespace-pre-wrap break-words max-h-72 overflow-y-auto">
                  {textContent || '(Empty document)'}
                </pre>
              )
            ) : (
              <div className="p-6 rounded-lg border border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-center">
                <FileIcon className="w-8 h-8 text-slate-400 mb-2" />
                <p className="text-xs font-medium text-slate-700">
                  Binary file retained ({file.mimeType})
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Download to open with your local application.
                </p>
              </div>
            )}
          </section>

          {/* Retention & Folder Controls */}
          <section className="pt-5 border-t border-slate-200 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="inspector-retention"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Retention Policy
                </label>
                <select
                  id="inspector-retention"
                  value={file.retentionPolicy}
                  onChange={async (e) => {
                    setActionError(null);
                    try {
                      await onUpdateRetention(file, e.target.value as RetentionPolicy);
                    } catch (err) {
                      setActionError(err instanceof Error ? err.message : 'Update failed.');
                    }
                  }}
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="indefinite">Indefinite Retention</option>
                  <option value="30d">30-Day Archive</option>
                  <option value="1y">1-Year Archive</option>
                  <option value="hold">Legal Hold (Delete Protected)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="inspector-folder"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Location Folder
                </label>
                <select
                  id="inspector-folder"
                  value={file.folderId}
                  onChange={async (e) => {
                    setActionError(null);
                    try {
                      await onRenameOrMove(file, { folderId: e.target.value });
                    } catch (err) {
                      setActionError(err instanceof Error ? err.message : 'Move failed.');
                    }
                  }}
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="root">My Vault (Root)</option>
                  {activeFolders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isLocked && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  Legal Hold is active. Server security rules block trashing, content overwrites,
                  and deletion until you change the retention policy above.
                </span>
              </div>
            )}
          </section>

          {/* Integrity & Block Metadata */}
          <section className="pt-5 border-t border-slate-200">
            <h3 className="text-xs font-semibold text-slate-700 mb-3">
              Block & Integrity Details
            </h3>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <dt className="text-slate-500">Original Size</dt>
                <dd className="font-mono text-slate-900 tabular-nums mt-0.5">
                  {formatBytes(file.sizeBytes)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Stored Size</dt>
                <dd className="font-mono text-slate-900 tabular-nums mt-0.5">
                  {formatBytes(file.compressedBytes)}{' '}
                  {file.compression === 'gzip' && compressionPct > 0
                    ? `(${compressionPct}% saved)`
                    : `(${file.compression})`}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Cloud Blocks</dt>
                <dd className="font-mono text-slate-900 tabular-nums mt-0.5">
                  {file.storageTier === 'cloud'
                    ? `${file.chunkCount} synced chunk${file.chunkCount === 1 ? '' : 's'}`
                    : 'Local block vault'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Uploaded From</dt>
                <dd className="text-slate-900 mt-0.5">{file.deviceOrigin}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Retained On</dt>
                <dd className="font-mono text-slate-900 tabular-nums mt-0.5">
                  {formatFullTimestamp(file.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Last Updated</dt>
                <dd className="font-mono text-slate-900 tabular-nums mt-0.5">
                  {formatFullTimestamp(file.updatedAt)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 mb-1">SHA-256 Fingerprint</dt>
                <dd className="flex items-center justify-between gap-2 p-2 rounded-md bg-slate-50 border border-slate-200">
                  <code className="font-mono text-[11px] text-slate-700 break-all">
                    {file.sha256}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopySha}
                    aria-label="Copy SHA-256 hash"
                    className="p-1 text-slate-500 hover:text-slate-900 rounded shrink-0 cursor-pointer"
                  >
                    {copiedSha ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </dd>
              </div>
            </dl>
          </section>
        </div>

        {/* Footer Danger / Lifecycle Actions */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          {file.isTrashed ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  setActionError(null);
                  try {
                    await onTrashOrRestore(file, false);
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : 'Restore failed.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore to Vault
              </button>

              {confirmPurge ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(false)}
                    className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isLocked || busyAction}
                    onClick={async () => {
                      setBusyAction(true);
                      setActionError(null);
                      try {
                        await onDeletePermanently(file);
                        onClose();
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Delete failed.');
                      } finally {
                        setBusyAction(false);
                      }
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Confirm Permanent Delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => setConfirmPurge(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Permanently
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              disabled={isLocked}
              onClick={async () => {
                setActionError(null);
                try {
                  await onTrashOrRestore(file, true);
                  onClose();
                } catch (err) {
                  setActionError(err instanceof Error ? err.message : 'Failed to move to Trash.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isLocked ? 'Delete Blocked by Legal Hold' : 'Move to Trash'}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
