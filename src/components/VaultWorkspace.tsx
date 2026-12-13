import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Archive,
  ChevronRight,
  Clock,
  Cloud,
  Download,
  File as FileIcon,
  FileCode,
  FileImage,
  FilePlus,
  FileText,
  Film,
  Folder,
  FolderPlus,
  Grid,
  HardDrive,
  List,
  Lock,
  LogOut,
  Menu,
  Music,
  RotateCcw,
  Search,
  Settings,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatAvailableGb,
  formatBytes,
  formatTimestamp,
  retentionLabel,
} from '../lib/format';
import {
  createCloudFolder,
  createTextDocumentInVault,
  deleteFilePermanently,
  deleteFolderPermanently,
  ensureUserWorkspace,
  renameOrMoveFile,
  retrieveFileBytes,
  setFileTrashed,
  setFolderTrashed,
  toggleFileStar,
  triggerBrowserDownload,
  updateFileRetention,
  updateWorkspaceSettings,
  uploadFileToVault,
} from '../lib/storageEngine';
import {
  PETABYTE_QUOTA_BYTES,
  type CloudFile,
  type CloudFolder,
  type FileCategory,
  type FolderColor,
  type RetentionPolicy,
  type UploadTaskProgress,
  type UserWorkspace,
  type VaultNavSection,
} from '../types/cloud';
import { FileInspectorDrawer } from './FileInspectorDrawer';
import {
  CreateDocumentModal,
  CreateFolderModal,
  VaultSettingsModal,
} from './VaultModals';

interface VaultWorkspaceProps {
  user: User;
  onSignOut: () => Promise<void>;
}

const FOLDER_TINT: Record<FolderColor, string> = {
  slate: 'text-slate-600',
  blue: 'text-blue-600',
  emerald: 'text-emerald-600',
  amber: 'text-amber-600',
  rose: 'text-rose-600',
};

function CategoryIcon({ category, className = 'w-4 h-4' }: { category: FileCategory; className?: string }) {
  switch (category) {
    case 'image':
      return <FileImage className={`${className} text-blue-600`} />;
    case 'video':
      return <Film className={`${className} text-indigo-600`} />;
    case 'audio':
      return <Music className={`${className} text-emerald-600`} />;
    case 'code':
      return <FileCode className={`${className} text-slate-700`} />;
    case 'archive':
      return <Archive className={`${className} text-amber-600`} />;
    case 'document':
      return <FileText className={`${className} text-slate-700`} />;
    default:
      return <FileIcon className={`${className} text-slate-500`} />;
  }
}

export function VaultWorkspace({ user, onSignOut }: VaultWorkspaceProps) {
  const uid = user.uid;

  const [workspace, setWorkspace] = useState<UserWorkspace | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [folders, setFolders] = useState<CloudFolder[]>([]);
  const [files, setFiles] = useState<CloudFile[]>([]);

  const [navSection, setNavSection] = useState<VaultNavSection>('all');
  const [currentFolderId, setCurrentFolderId] = useState<string>('root');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'document' | 'image' | 'code' | 'media'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'size'>('newest');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [uploadTasks, setUploadTasks] = useState<UploadTaskProgress[]>([]);
  const [bannerNotice, setBannerNotice] = useState<{ kind: 'error' | 'info'; message: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 1. Provision or fetch UserWorkspace document before attaching collection listeners
  useEffect(() => {
    let active = true;
    setWorkspaceReady(false);
    ensureUserWorkspace(uid, user.displayName)
      .then((ws) => {
        if (!active) return;
        setWorkspace(ws);
        setWorkspaceReady(true);
      })
      .catch((err) => {
        if (!active) return;
        setBannerNotice({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Unable to initialize cloud workspace.',
        });
        setLoadingData(false);
      });
    return () => {
      active = false;
    };
  }, [uid, user.displayName]);

  // 2. Subscribe to user's folders and files once workspace exists
  useEffect(() => {
    if (!uid || !workspaceReady) return;
    setLoadingData(true);

    const foldersPath = `users/${uid}/folders`;
    const filesPath = `users/${uid}/files`;

    let foldersLoaded = false;
    let filesLoaded = false;
    const markLoaded = () => {
      if (foldersLoaded && filesLoaded) {
        setLoadingData(false);
      }
    };

    const unsubFolders = onSnapshot(
      query(collection(db, 'users', uid, 'folders'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        const nextFolders: CloudFolder[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: data.ownerId,
            name: data.name,
            parentId: data.parentId,
            color: data.color,
            isTrashed: Boolean(data.isTrashed),
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        });
        setFolders(nextFolders);
        foldersLoaded = true;
        markLoaded();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, foldersPath);
      }
    );

    const unsubFiles = onSnapshot(
      query(collection(db, 'users', uid, 'files'), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        const nextFiles: CloudFile[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: data.ownerId,
            name: data.name,
            folderId: data.folderId,
            mimeType: data.mimeType,
            category: data.category,
            sizeBytes: Number(data.sizeBytes) || 0,
            compressedBytes: Number(data.compressedBytes) || 0,
            sha256: data.sha256,
            chunkCount: Number(data.chunkCount) || 0,
            storageTier: data.storageTier,
            compression: data.compression,
            retentionPolicy: data.retentionPolicy,
            isStarred: Boolean(data.isStarred),
            isTrashed: Boolean(data.isTrashed),
            deviceOrigin: data.deviceOrigin,
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        });
        setFiles(nextFiles);
        filesLoaded = true;
        markLoaded();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, filesPath);
      }
    );

    return () => {
      unsubFolders();
      unsubFiles();
    };
  }, [uid, workspaceReady]);

  // Derived metrics
  const activeFiles = useMemo(() => files.filter((f) => !f.isTrashed), [files]);
  const trashedFiles = useMemo(() => files.filter((f) => f.isTrashed), [files]);
  const starredCount = useMemo(() => activeFiles.filter((f) => f.isStarred).length, [activeFiles]);
  const lockedCount = useMemo(
    () => activeFiles.filter((f) => f.retentionPolicy === 'hold').length,
    [activeFiles]
  );

  const totalRawBytes = useMemo(
    () => activeFiles.reduce((acc, f) => acc + f.sizeBytes, 0),
    [activeFiles]
  );
  const totalCompressedBytes = useMemo(
    () => activeFiles.reduce((acc, f) => acc + f.compressedBytes, 0),
    [activeFiles]
  );
  const efficiencyPct = useMemo(() => {
    if (totalRawBytes === 0) return 0;
    return Math.max(0, Math.round((1 - totalCompressedBytes / totalRawBytes) * 100));
  }, [totalRawBytes, totalCompressedBytes]);

  const existingHashes = useMemo(() => new Set(activeFiles.map((f) => f.sha256)), [activeFiles]);

  const selectedFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) ?? null,
    [files, selectedFileId]
  );

  // Breadcrumb chain for currentFolderId
  const breadcrumbs = useMemo(() => {
    const chain: { id: string; name: string }[] = [];
    if (navSection !== 'all') {
      const titles: Record<VaultNavSection, string> = {
        all: 'My Vault',
        starred: 'Starred',
        recent: 'Recent Activity',
        locked: 'Retention Locks',
        trash: 'Trash',
      };
      return [{ id: 'root', name: titles[navSection] }];
    }
    const folderMap = new Map(folders.map((f) => [f.id, f]));
    let cursor = currentFolderId;
    const visited = new Set<string>();
    while (cursor !== 'root' && folderMap.has(cursor) && !visited.has(cursor)) {
      visited.add(cursor);
      const fld = folderMap.get(cursor)!;
      chain.unshift({ id: fld.id, name: fld.name });
      cursor = fld.parentId;
    }
    chain.unshift({ id: 'root', name: 'My Vault' });
    return chain;
  }, [folders, currentFolderId, navSection]);

  // Visible folders & files for current view
  const visibleFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (navSection === 'trash') {
      return folders
        .filter((f) => f.isTrashed && (!q || f.name.toLowerCase().includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    if (navSection !== 'all') return [];
    return folders
      .filter((f) => !f.isTrashed && (q ? f.name.toLowerCase().includes(q) : f.parentId === currentFolderId))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [folders, navSection, currentFolderId, searchQuery]);

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = files.filter((f) => {
      if (navSection === 'trash') return f.isTrashed;
      if (f.isTrashed) return false;
      if (navSection === 'starred') return f.isStarred;
      if (navSection === 'locked') return f.retentionPolicy === 'hold';
      if (navSection === 'recent') return true;
      if (q) return true; // Global search across all folders
      return f.folderId === currentFolderId;
    });

    if (categoryFilter !== 'all') {
      list = list.filter((f) => {
        if (categoryFilter === 'media') {
          return f.category === 'video' || f.category === 'audio';
        }
        return f.category === categoryFilter;
      });
    }

    if (q) {
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.mimeType.toLowerCase().includes(q) ||
          f.sha256.toLowerCase().includes(q)
      );
    }

    const sorted = [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      const tA = a.updatedAt?.toMillis?.() ?? 0;
      const tB = b.updatedAt?.toMillis?.() ?? 0;
      return tB - tA;
    });

    if (navSection === 'recent') {
      return sorted.slice(0, 25);
    }
    return sorted;
  }, [files, navSection, currentFolderId, categoryFilter, searchQuery, sortBy]);

  // Handlers
  const handleFilesSelected = async (incomingFiles: FileList | File[]) => {
    const fileArray = Array.from(incomingFiles);
    if (fileArray.length === 0) return;

    const targetFolder = navSection === 'all' ? currentFolderId : 'root';
    const retention = workspace?.defaultRetention ?? 'indefinite';
    setBannerNotice(null);

    for (const file of fileArray) {
      const tempId = `pending_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setUploadTasks((prev) => [
        { id: tempId, fileName: file.name, stage: 'hashing', percent: 8 },
        ...prev.slice(0, 5),
      ]);

      try {
        await uploadFileToVault(uid, file, targetFolder, retention, existingHashes, (prog) => {
          setUploadTasks((prev) =>
            prev.map((item) => (item.id === tempId ? { ...prog, id: tempId } : item))
          );
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        setUploadTasks((prev) =>
          prev.map((item) =>
            item.id === tempId
              ? { ...item, stage: 'error', percent: 100, error: msg }
              : item
          )
        );
      }
    }
  };

  const handleQuickDownload = async (file: CloudFile) => {
    setBannerNotice(null);
    try {
      const { bytes } = await retrieveFileBytes(uid, file);
      triggerBrowserDownload(bytes, file.name, file.mimeType);
    } catch (err) {
      setBannerNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to download file.',
      });
    }
  };

  const handleEmptyTrash = async () => {
    const deletable = trashedFiles.filter((f) => f.retentionPolicy !== 'hold');
    const trashedFlds = folders.filter((f) => f.isTrashed);
    setBannerNotice(null);
    try {
      for (const f of deletable) {
        await deleteFilePermanently(uid, f);
      }
      for (const fld of trashedFlds) {
        await deleteFolderPermanently(uid, fld.id);
      }
    } catch (err) {
      setBannerNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to empty Trash completely.',
      });
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  const quotaBytes = workspace?.quotaBytes ?? PETABYTE_QUOTA_BYTES;

  const navItems: {
    id: VaultNavSection;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    { id: 'all', label: 'My Vault', icon: <HardDrive className="w-4 h-4" />, count: activeFiles.length },
    { id: 'starred', label: 'Starred', icon: <Star className="w-4 h-4" />, count: starredCount },
    { id: 'recent', label: 'Recent', icon: <Clock className="w-4 h-4" /> },
    { id: 'locked', label: 'Retention Locks', icon: <Lock className="w-4 h-4" />, count: lockedCount },
    { id: 'trash', label: 'Trash', icon: <Trash2 className="w-4 h-4" />, count: trashedFiles.length },
  ];

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          Strata Cloud
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Upload & Quick Create Actions */}
      <div className="p-4 space-y-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            fileInputRef.current?.click();
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          Upload Files
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setDocModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" />
            New Note
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setFolderModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            New Folder
          </button>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Vault navigation">
        {navItems.map((item) => {
          const active = navSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setNavSection(item.id);
                if (item.id === 'all') setCurrentFolderId('root');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                {item.icon}
                {item.label}
              </span>
              {item.count !== undefined && (
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Petabyte Pool Allocation Summary */}
      <div className="p-4 border-t border-slate-200 space-y-3">
        <div>
          <div className="flex items-baseline justify-between text-xs mb-1.5">
            <span className="font-semibold text-slate-900">1,000,000 GB Pool</span>
            <span className="font-mono text-slate-500 tabular-nums">1.00 PB</span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full"
              style={{
                width: `${Math.min(100, Math.max(totalRawBytes > 0 ? 2 : 0, (totalRawBytes / quotaBytes) * 100))}%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {formatBytes(totalRawBytes)} retained
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {formatAvailableGb(totalRawBytes, quotaBytes)} available
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setSettingsModalOpen(true);
          }}
          className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            Vault Settings
          </span>
          <span className="text-slate-400 truncate max-w-[100px]">
            {workspace?.workspaceName ?? 'Vault'}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Hidden native multi-file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void handleFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-slate-900/40">
          {sidebarContent}
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Breadcrumbs on left, Search & Account on right */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Folder breadcrumbs" className="flex items-center gap-1 text-sm min-w-0">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={`${crumb.id}_${idx}`}>
                    {idx > 0 && <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                    <button
                      type="button"
                      disabled={isLast || navSection !== 'all'}
                      onClick={() => setCurrentFolderId(crumb.id)}
                      className={`truncate max-w-[160px] sm:max-w-[240px] whitespace-nowrap transition-colors ${
                        isLast
                          ? 'font-display font-semibold text-slate-900 cursor-default'
                          : 'text-slate-500 hover:text-slate-900 cursor-pointer'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative hidden sm:block w-56 md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search files or SHA-256..."
                aria-label="Search retained files"
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName ?? 'User avatar'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full border border-slate-200 object-cover"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center">
                  {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main Explorer Viewport */}
        <main
          className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setIsDraggingOver(false);
          }}
          onDrop={handleDrop}
        >
          {/* Mobile Search Input */}
          <div className="sm:hidden relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files or SHA-256..."
              aria-label="Search retained files"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {bannerNotice && (
            <div
              role="alert"
              className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between gap-4 ${
                bannerNotice.kind === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}
            >
              <span>{bannerNotice.message}</span>
              <button
                type="button"
                onClick={() => setBannerNotice(null)}
                aria-label="Dismiss notice"
                className="p-1 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 4-Column Flat Capacity & Retention Strip */}
          <section
            aria-label="Vault capacity summary"
            className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200"
          >
            <div className="px-5 py-4">
              <p className="text-xs text-slate-500">Provisioned Pool</p>
              <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                1,000,000 GB
              </p>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {formatAvailableGb(totalRawBytes, quotaBytes)} free
              </p>
            </div>

            <div className="px-5 py-4">
              <p className="text-xs text-slate-500">Retained Data</p>
              <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                {formatBytes(totalRawBytes)}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {activeFiles.length} {activeFiles.length === 1 ? 'file' : 'files'} ·{' '}
                {folders.filter((f) => !f.isTrashed).length} folders
              </p>
            </div>

            <div className="px-5 py-4">
              <p className="text-xs text-slate-500">Compression Savings</p>
              <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                {efficiencyPct}% reduced
              </p>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {formatBytes(totalCompressedBytes)} stored blocks
              </p>
            </div>

            <div className="px-5 py-4">
              <p className="text-xs text-slate-500">Retention Locks</p>
              <p className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                {lockedCount}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Legal Hold delete protection
              </p>
            </div>
          </section>

          {/* Active Upload Progress Tray */}
          {uploadTasks.length > 0 && (
            <section
              aria-label="Upload progress"
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-800">
                  Block Ingestion Queue
                </h2>
                <button
                  type="button"
                  onClick={() => setUploadTasks([])}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {uploadTasks.map((task) => (
                  <div key={task.id} className="py-2 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-900 truncate">{task.fileName}</p>
                      <p className="text-[11px] text-slate-500">
                        {task.stage === 'hashing' && 'Computing SHA-256 fingerprint...'}
                        {task.stage === 'compressing' && 'Compressing via Gzip stream...'}
                        {task.stage === 'uploading' && 'Writing immutable cloud blocks...'}
                        {task.stage === 'done' && (
                          <>
                            Retained ({task.storageTier === 'cloud' ? 'Cloud synced' : 'Local block vault'})
                            {task.savedRatio ? ` · ${task.savedRatio}% compressed` : ''}
                            {task.deduplicated ? ' · Matching content hash verified' : ''}
                          </>
                        )}
                        {task.stage === 'error' && (
                          <span className="text-red-600">{task.error}</span>
                        )}
                      </p>
                    </div>
                    <div className="w-full sm:w-36 h-1.5 bg-slate-100 rounded-full overflow-hidden shrink-0">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          task.stage === 'error'
                            ? 'bg-red-600'
                            : task.stage === 'done'
                              ? 'bg-emerald-600'
                              : 'bg-blue-600'
                        }`}
                        style={{ width: `${task.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Explorer Surface */}
          <section
            className={`bg-white border rounded-xl overflow-hidden transition-colors ${
              isDraggingOver ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-200'
            }`}
          >
            {/* Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              {/* Interactive Segmented Category Filter */}
              <div
                role="tablist"
                aria-label="Filter files by category"
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'document', label: 'Documents' },
                    { id: 'image', label: 'Images' },
                    { id: 'code', label: 'Code' },
                    { id: 'media', label: 'Media' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === tab.id}
                    onClick={() => setCategoryFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      categoryFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {navSection === 'trash' && (trashedFiles.length > 0 || visibleFolders.length > 0) && (
                  <button
                    type="button"
                    onClick={handleEmptyTrash}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Empty Trash
                  </button>
                )}

                <select
                  aria-label="Sort files"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'newest' | 'name' | 'size')}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value="newest">Sort: Newest</option>
                  <option value="name">Sort: Name</option>
                  <option value="size">Sort: Size</option>
                </select>

                <div className="flex items-center p-0.5 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    aria-label="List view"
                    onClick={() => setViewMode('list')}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Grid view"
                    onClick={() => setViewMode('grid')}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      viewMode === 'grid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Drag Drop Banner */}
            {isDraggingOver && (
              <div className="px-6 py-4 bg-blue-50 border-b border-blue-200 text-sm font-medium text-blue-800 flex items-center justify-center gap-2">
                <Upload className="w-4 h-4" />
                Drop files anywhere to hash, compress, and retain in Strata Cloud
              </div>
            )}

            {/* Loading Skeleton */}
            {loadingData ? (
              <div className="divide-y divide-slate-100">
                {[1, 2, 3, 4, 5].map((row) => (
                  <div key={row} className="px-5 h-12 flex items-center justify-between gap-4 animate-pulse">
                    <div className="flex items-center gap-3 flex-1">
                      <div className="w-4 h-4 rounded bg-slate-200" />
                      <div className="h-3.5 w-48 rounded bg-slate-200" />
                    </div>
                    <div className="h-3.5 w-20 rounded bg-slate-100 hidden md:block" />
                    <div className="h-3.5 w-16 rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : visibleFolders.length === 0 && visibleFiles.length === 0 ? (
              /* Empty State */
              <div className="px-6 py-16 text-center">
                <Cloud className="w-9 h-9 text-slate-300 mx-auto mb-3" />
                <h3 className="font-display text-base font-semibold text-slate-900 mb-1">
                  {searchQuery
                    ? 'No matching files found'
                    : navSection === 'trash'
                      ? 'Trash is empty'
                      : navSection === 'starred'
                        ? 'No starred files yet'
                        : navSection === 'locked'
                          ? 'No files under Legal Hold'
                          : 'This vault directory is ready for your files'}
                </h3>
                <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
                  {searchQuery
                    ? 'Try a different filename, file extension, or SHA-256 prefix.'
                    : navSection === 'trash'
                      ? 'Trashed files remain recoverable here until you permanently purge them.'
                      : 'Drag and drop any file from your device, upload via the button below, or create a retained cloud document directly.'}
                </p>
                {!searchQuery && navSection !== 'trash' && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      Upload First File
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocModalOpen(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <FilePlus className="w-4 h-4" />
                      Create Cloud Note
                    </button>
                  </div>
                )}
              </div>
            ) : viewMode === 'list' ? (
              /* High-Density Table View */
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 pl-5 pr-3">Name</th>
                      <th className="py-2.5 px-3 hidden md:table-cell">Retention & Tier</th>
                      <th className="py-2.5 px-3 text-right">Size</th>
                      <th className="py-2.5 px-3 text-right hidden sm:table-cell">Modified</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {/* Folders First */}
                    {visibleFolders.map((folder) => (
                      <tr
                        key={folder.id}
                        className="group hover:bg-slate-50/90 transition-colors"
                      >
                        <td className="py-2.5 pl-5 pr-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (!folder.isTrashed) {
                                setNavSection('all');
                                setCurrentFolderId(folder.id);
                              }
                            }}
                            className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                          >
                            <Folder className={`w-4 h-4 shrink-0 ${FOLDER_TINT[folder.color]}`} />
                            <span className="font-medium text-slate-900 truncate max-w-[220px] sm:max-w-[340px]">
                              {folder.name}
                            </span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-500 hidden md:table-cell">
                          Directory
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-400 tabular-nums">
                          —
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-500 tabular-nums hidden sm:table-cell">
                          {formatTimestamp(folder.updatedAt)}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right">
                          <div className="inline-flex items-center gap-1">
                            {folder.isTrashed ? (
                              <>
                                <button
                                  type="button"
                                  aria-label={`Restore ${folder.name}`}
                                  onClick={() => void setFolderTrashed(uid, folder.id, false)}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-md cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${folder.name} permanently`}
                                  onClick={() => void deleteFolderPermanently(uid, folder.id)}
                                  className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Move ${folder.name} to Trash`}
                                onClick={() => void setFolderTrashed(uid, folder.id, true)}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}

                    {/* Files */}
                    {visibleFiles.map((file) => {
                      const isLocked = file.retentionPolicy === 'hold';
                      return (
                        <tr
                          key={file.id}
                          onClick={() => setSelectedFileId(file.id)}
                          className="group hover:bg-slate-50/90 transition-colors cursor-pointer"
                        >
                          <td className="py-2.5 pl-5 pr-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <CategoryIcon category={file.category} className="w-4 h-4 shrink-0" />
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900 truncate max-w-[200px] sm:max-w-[340px]">
                                  {file.name}
                                </p>
                                <p className="text-xs text-slate-500 md:hidden">
                                  {retentionLabel(file.retentionPolicy)} ·{' '}
                                  {file.storageTier === 'cloud' ? 'Cloud' : 'Device'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-500 hidden md:table-cell">
                            <div className="flex items-center gap-1.5">
                              <span className={isLocked ? 'text-amber-700 font-medium' : ''}>
                                {retentionLabel(file.retentionPolicy)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {file.storageTier === 'cloud' ? 'Cloud synced' : 'Local vault'}
                              </span>
                              {file.compression === 'gzip' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Gzip</span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {formatBytes(file.sizeBytes)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap hidden sm:table-cell">
                            {formatTimestamp(file.updatedAt)}
                          </td>
                          <td
                            className="py-2.5 pl-3 pr-5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              {!file.isTrashed && (
                                <button
                                  type="button"
                                  aria-label={file.isStarred ? 'Unstar file' : 'Star file'}
                                  onClick={() => void toggleFileStar(uid, file.id, !file.isStarred)}
                                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                                    file.isStarred
                                      ? 'text-amber-600 hover:bg-amber-50'
                                      : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
                                  }`}
                                >
                                  <Star className={`w-3.5 h-3.5 ${file.isStarred ? 'fill-current' : ''}`} />
                                </button>
                              )}

                              <button
                                type="button"
                                aria-label={`Download ${file.name}`}
                                onClick={() => void handleQuickDownload(file)}
                                className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>

                              {file.isTrashed ? (
                                <button
                                  type="button"
                                  aria-label={`Restore ${file.name}`}
                                  onClick={() => void setFileTrashed(uid, file, false)}
                                  className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isLocked}
                                  title={isLocked ? 'Protected by Legal Hold' : 'Move to Trash'}
                                  aria-label={
                                    isLocked
                                      ? `${file.name} is protected by Legal Hold`
                                      : `Move ${file.name} to Trash`
                                  }
                                  onClick={async () => {
                                    try {
                                      await setFileTrashed(uid, file, true);
                                    } catch (err) {
                                      setBannerNotice({
                                        kind: 'error',
                                        message: err instanceof Error ? err.message : 'Unable to trash file.',
                                      });
                                    }
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 disabled:opacity-30 rounded-md transition-colors cursor-pointer"
                                >
                                  {isLocked ? (
                                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              /* Grid View */
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {visibleFolders.map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => {
                      if (!folder.isTrashed) {
                        setNavSection('all');
                        setCurrentFolderId(folder.id);
                      }
                    }}
                    className="p-4 text-left border border-slate-200 rounded-lg hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer flex items-center gap-3"
                  >
                    <Folder className={`w-5 h-5 shrink-0 ${FOLDER_TINT[folder.color]}`} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{folder.name}</p>
                      <p className="text-xs text-slate-500">Folder · {formatTimestamp(folder.updatedAt)}</p>
                    </div>
                  </button>
                ))}

                {visibleFiles.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setSelectedFileId(file.id)}
                    className="p-4 text-left border border-slate-200 rounded-lg hover:border-blue-300 hover:bg-slate-50/70 transition-colors cursor-pointer flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <CategoryIcon category={file.category} className="w-5 h-5 shrink-0" />
                      {file.retentionPolicy === 'hold' && (
                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{file.name}</p>
                      <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                        {formatBytes(file.sizeBytes)} · {retentionLabel(file.retentionPolicy)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* File Inspector & Live Preview Drawer */}
      <FileInspectorDrawer
        uid={uid}
        file={selectedFile}
        folders={folders}
        onClose={() => setSelectedFileId(null)}
        onToggleStar={(file) => toggleFileStar(uid, file.id, !file.isStarred)}
        onUpdateRetention={(file, policy) => updateFileRetention(uid, file.id, policy)}
        onRenameOrMove={(file, updates) => renameOrMoveFile(uid, file.id, updates)}
        onTrashOrRestore={(file, isTrashed) => setFileTrashed(uid, file, isTrashed)}
        onDeletePermanently={(file) => deleteFilePermanently(uid, file)}
      />

      {/* Modals */}
      <CreateFolderModal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        onCreate={async (name, color) => {
          const parent = navSection === 'all' ? currentFolderId : 'root';
          await createCloudFolder(uid, name, parent, color);
        }}
      />

      <CreateDocumentModal
        open={docModalOpen}
        defaultRetention={workspace?.defaultRetention ?? 'indefinite'}
        onClose={() => setDocModalOpen(false)}
        onCreate={async (name, content, retention) => {
          const folder = navSection === 'all' ? currentFolderId : 'root';
          const newId = await createTextDocumentInVault(
            uid,
            name,
            content,
            folder,
            retention,
            existingHashes
          );
          setSelectedFileId(newId);
        }}
      />

      <VaultSettingsModal
        open={settingsModalOpen}
        workspace={workspace}
        usedBytes={totalRawBytes}
        compressedBytes={totalCompressedBytes}
        fileCount={activeFiles.length}
        onClose={() => setSettingsModalOpen(false)}
        onSave={async (updates) => {
          await updateWorkspaceSettings(uid, updates);
          setWorkspace((prev) => (prev ? { ...prev, ...updates } : prev));
        }}
      />
    </div>
  );
}
