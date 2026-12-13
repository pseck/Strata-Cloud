import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  SCHEMA_LIMITS,
  type FolderColor,
  type RetentionPolicy,
  type UserWorkspace,
} from '../types/cloud';
import { formatAvailableGb, formatBytes } from '../lib/format';

interface CreateFolderModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, color: FolderColor) => Promise<void>;
}

const FOLDER_COLORS: { id: FolderColor; label: string; dotClass: string }[] = [
  { id: 'slate', label: 'Slate', dotClass: 'bg-slate-600' },
  { id: 'blue', label: 'Cobalt', dotClass: 'bg-blue-600' },
  { id: 'emerald', label: 'Emerald', dotClass: 'bg-emerald-600' },
  { id: 'amber', label: 'Amber', dotClass: 'bg-amber-600' },
  { id: 'rose', label: 'Rose', dotClass: 'bg-rose-600' },
];

export function CreateFolderModal({ open, onClose, onCreate }: CreateFolderModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<FolderColor>('blue');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a folder name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onCreate(trimmed.slice(0, SCHEMA_LIMITS.FOLDER_NAME_MAX), color);
      setName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create folder.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-folder-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 id="create-folder-title" className="font-display text-base font-semibold text-slate-900">
            New Folder
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="folder-name-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Folder Name
            </label>
            <input
              id="folder-name-input"
              type="text"
              autoFocus
              maxLength={SCHEMA_LIMITS.FOLDER_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Project Archives"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-2">Accent Color</span>
            <div className="flex items-center gap-2">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    color === c.id
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${c.dotClass}`} />
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {saving ? 'Creating...' : 'Create Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CreateDocumentModalProps {
  open: boolean;
  defaultRetention: RetentionPolicy;
  onClose: () => void;
  onCreate: (name: string, content: string, retention: RetentionPolicy) => Promise<void>;
}

export function CreateDocumentModal({
  open,
  defaultRetention,
  onClose,
  onCreate,
}: CreateDocumentModalProps) {
  const [name, setName] = useState('notes.md');
  const [content, setContent] = useState('');
  const [retention, setRetention] = useState<RetentionPolicy>(defaultRetention);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setRetention(defaultRetention);
      setError(null);
    }
  }, [open, defaultRetention]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter a filename.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onCreate(trimmedName.slice(0, SCHEMA_LIMITS.FILE_NAME_MAX), content, retention);
      setName('notes.md');
      setContent('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save document.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-doc-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 id="create-doc-title" className="font-display text-base font-semibold text-slate-900">
            New Cloud Document
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="doc-name-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                Filename
              </label>
              <input
                id="doc-name-input"
                type="text"
                autoFocus
                maxLength={SCHEMA_LIMITS.FILE_NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="document.md"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="doc-retention-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                Retention Policy
              </label>
              <select
                id="doc-retention-select"
                value={retention}
                onChange={(e) => setRetention(e.target.value as RetentionPolicy)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="indefinite">Indefinite</option>
                <option value="30d">30-Day Archive</option>
                <option value="1y">1-Year Archive</option>
                <option value="hold">Legal Hold</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="doc-content-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Content
            </label>
            <textarea
              id="doc-content-input"
              rows={9}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write notes, markdown, JSON, or code to retain in your cloud vault..."
              className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
            />
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {saving ? 'Retaining...' : 'Save to Cloud'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface VaultSettingsModalProps {
  open: boolean;
  workspace: UserWorkspace | null;
  usedBytes: number;
  compressedBytes: number;
  fileCount: number;
  onClose: () => void;
  onSave: (updates: { workspaceName: string; defaultRetention: RetentionPolicy }) => Promise<void>;
}

export function VaultSettingsModal({
  open,
  workspace,
  usedBytes,
  compressedBytes,
  fileCount,
  onClose,
  onSave,
}: VaultSettingsModalProps) {
  const [workspaceName, setWorkspaceName] = useState(workspace?.workspaceName ?? 'Primary Cloud Vault');
  const [defaultRetention, setDefaultRetention] = useState<RetentionPolicy>(
    workspace?.defaultRetention ?? 'indefinite'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && workspace) {
      setWorkspaceName(workspace.workspaceName);
      setDefaultRetention(workspace.defaultRetention);
      setError(null);
    }
  }, [open, workspace]);

  if (!open || !workspace) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = workspaceName.trim();
    if (!trimmed) {
      setError('Workspace name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        workspaceName: trimmed.slice(0, SCHEMA_LIMITS.WORKSPACE_NAME_MAX),
        defaultRetention,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-settings-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 id="vault-settings-title" className="font-display text-base font-semibold text-slate-900">
            Vault Configuration
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-5 pb-5 border-b border-slate-200 grid grid-cols-2 gap-4 text-xs">
          <div>
            <p className="text-slate-500 mb-0.5">Logical Pool Quota</p>
            <p className="font-mono font-semibold text-slate-900 tabular-nums">1,000,000 GB (1 PB)</p>
          </div>
          <div>
            <p className="text-slate-500 mb-0.5">Available Capacity</p>
            <p className="font-mono font-semibold text-slate-900 tabular-nums">
              {formatAvailableGb(usedBytes, workspace.quotaBytes)}
            </p>
          </div>
          <div>
            <p className="text-slate-500 mb-0.5">Retained Footprint</p>
            <p className="font-mono font-semibold text-slate-900 tabular-nums">
              {formatBytes(usedBytes)} ({fileCount} files)
            </p>
          </div>
          <div>
            <p className="text-slate-500 mb-0.5">Compressed Blocks</p>
            <p className="font-mono font-semibold text-slate-900 tabular-nums">
              {formatBytes(compressedBytes)}
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed mb-5">
          Files up to ~12 MB compressed synchronize block-by-block across all signed-in devices via
          encrypted cloud storage and cache locally for offline access. Larger files are retained in
          your device&apos;s IndexedDB block vault while keeping their SHA-256 checksum, folder
          placement, and retention policy synchronized across devices.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="workspace-name-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Vault Name
            </label>
            <input
              id="workspace-name-input"
              type="text"
              maxLength={SCHEMA_LIMITS.WORKSPACE_NAME_MAX}
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="default-retention-select" className="block text-xs font-medium text-slate-700 mb-1.5">
              Default Retention Policy for New Uploads
            </label>
            <select
              id="default-retention-select"
              value={defaultRetention}
              onChange={(e) => setDefaultRetention(e.target.value as RetentionPolicy)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="indefinite">Indefinite Retention</option>
              <option value="30d">30-Day Archive</option>
              <option value="1y">1-Year Archive</option>
              <option value="hold">Legal Hold (Delete Protected)</option>
            </select>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
