import React, { useMemo, useState } from 'react';
import {
  Folder,
  FolderPlus,
  Search,
  Upload,
  Download,
  Share2,
  Trash2,
  Pencil,
  FileText,
  Clock,
  ScanLine,
  ShieldCheck,
  FolderInput,
  X,
  HardDrive,
} from 'lucide-react';
import { ToolPageHeader } from '../components/ToolPageHeader';
import { useDashboard } from '../context/DashboardContext';
import { useToast } from '../context/ToastContext';
import { downloadBlob, formatBytes, formatDate, shareDocument } from '../lib/utils';

type Tab = 'all' | 'recent' | 'scans';

export const DashboardPage: React.FC = () => {
  const {
    documents,
    folders,
    loading,
    saveToLibrary,
    renameDocument,
    moveDocumentToFolder,
    removeDocument,
    createFolder,
    renameFolder,
    removeFolder,
  } = useDashboard();
  const { success, info } = useToast();

  const [tab, setTab] = useState<Tab>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [showFolderInput, setShowFolderInput] = useState(false);

  const totalBytes = useMemo(() => documents.reduce((s, d) => s + (d.size || 0), 0), [documents]);

  const filteredDocs = useMemo(() => {
    let list = [...documents];
    if (tab === 'scans') list = list.filter((d) => d.category === 'scan');
    if (tab === 'recent') list = list.slice(0, 12);
    if (selectedFolderId !== null) list = list.filter((d) => d.folderId === selectedFolderId);
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((d) => d.name.toLowerCase().includes(q) || d.source.toLowerCase().includes(q));
    }
    return list;
  }, [documents, tab, selectedFolderId, search]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files) {
      await saveToLibrary({
        name: file.name,
        blob: file,
        source: 'Uploaded',
        category: 'document',
        folderId: selectedFolderId,
      });
    }
    if (files.length > 0) success('Uploaded locally', `Added ${files.length} file(s) to My Documents.`);
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    await createFolder(newFolderName.trim());
    setNewFolderName('');
    setShowFolderInput(false);
    success('Folder created');
  };

  const handleRename = async (id: string, currentName: string) => {
    const next = prompt('Rename document:', currentName);
    if (next && next.trim() && next.trim() !== currentName) {
      await renameDocument(id, next.trim());
      success('Document renamed');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Delete "${name}" from your local library?`)) {
      await removeDocument(id);
      success('Document deleted');
    }
  };

  const handleShare = async (blob: Blob, name: string) => {
    const res = await shareDocument(blob, name);
    if (res === 'copied') info('Copied info', 'Web Share is unavailable on this browser; file info copied.');
    else if (res === 'unsupported') info('Download to share', 'Click Download to save and share this file.');
  };

  return (
    <div>
      <ToolPageHeader
        title="My Documents"
        description="Your private local document workspace — organize folders, review scan history, search, rename, download, and share."
        icon="FolderOpen"
        gradient="from-blue-600 to-purple-600"
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {/* Summary Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Documents', value: documents.length, icon: FileText, color: 'text-indigo-600 bg-indigo-50' },
            {
              label: 'Scan History',
              value: documents.filter((d) => d.category === 'scan').length,
              icon: ScanLine,
              color: 'text-blue-600 bg-blue-50',
            },
            { label: 'Folders', value: folders.length, icon: Folder, color: 'text-purple-600 bg-purple-50' },
            {
              label: 'Local Storage Used',
              value: formatBytes(totalBytes, 1),
              icon: HardDrive,
              color: 'text-emerald-600 bg-emerald-50',
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="card p-4 flex items-center gap-3.5">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${stat.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-display text-xl font-extrabold text-slate-900">{stat.value}</p>
                  <p className="text-xs text-slate-500">{stat.label}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Sidebar: Views & Folders */}
          <aside className="lg:col-span-3 space-y-4">
            <div className="card p-3 space-y-1">
              {[
                { id: 'all' as Tab, label: 'My Documents', icon: FileText },
                { id: 'recent' as Tab, label: 'Recent Files', icon: Clock },
                { id: 'scans' as Tab, label: 'Scan History', icon: ScanLine },
              ].map((item) => {
                const Icon = item.icon;
                const active = tab === item.id && selectedFolderId === null;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setTab(item.id);
                      setSelectedFolderId(null);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                      active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Folders</p>
                <button
                  onClick={() => setShowFolderInput((v) => !v)}
                  className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50"
                  title="New folder"
                >
                  <FolderPlus className="h-4 w-4" />
                </button>
              </div>

              {showFolderInput && (
                <div className="flex gap-1.5">
                  <input
                    className="input py-1.5 text-xs"
                    placeholder="Folder name"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleCreateFolder()}
                    autoFocus
                  />
                  <button onClick={handleCreateFolder} className="btn-primary py-1.5 px-3 text-xs">
                    Add
                  </button>
                </div>
              )}

              <div className="space-y-1">
                {folders.length === 0 && (
                  <p className="text-xs text-slate-400 py-1">No folders yet. Click + to create one.</p>
                )}
                {folders.map((folder) => {
                  const active = selectedFolderId === folder.id;
                  const count = documents.filter((d) => d.folderId === folder.id).length;
                  return (
                    <div
                      key={folder.id}
                      onClick={() => {
                        setTab('all');
                        setSelectedFolderId(active ? null : folder.id);
                      }}
                      className={`group flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                        active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Folder className="h-4 w-4 shrink-0" style={{ color: folder.color }} />
                        <span className="truncate">{folder.name}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-slate-400 mr-0.5">{count}</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const next = prompt('Rename folder:', folder.name);
                            if (next && next.trim() && next.trim() !== folder.name) {
                              renameFolder(folder.id, next.trim());
                              success('Folder renamed');
                            }
                          }}
                          className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 text-slate-400 hover:text-indigo-600 transition-opacity"
                          title="Rename folder"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Delete folder "${folder.name}"? Files inside stay in My Documents.`)) {
                              removeFolder(folder.id);
                              if (selectedFolderId === folder.id) setSelectedFolderId(null);
                            }
                          }}
                          className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 text-slate-400 hover:text-rose-600 transition-opacity"
                          title="Delete folder"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4 text-xs text-emerald-800 space-y-1">
              <p className="inline-flex items-center gap-1.5 font-bold">
                <ShieldCheck className="h-4 w-4" /> Local IndexedDB Storage
              </p>
              <p className="text-[11px] leading-relaxed text-emerald-700">
                Documents you save stay strictly inside your browser on this computer. No cloud uploads, no passwords
                or card details are ever stored.
              </p>
            </div>
          </aside>

          {/* Document List */}
          <div className="lg:col-span-9 space-y-4">
            <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  className="input pl-10 py-2 text-sm"
                  placeholder="Search documents or tools..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <label className="btn-primary cursor-pointer py-2 px-4 text-xs">
                <Upload className="h-4 w-4" /> Upload File
                <input type="file" multiple className="hidden" onChange={handleUpload} />
              </label>
            </div>

            {loading ? (
              <div className="card p-12 text-center text-sm text-slate-500">Loading your documents...</div>
            ) : filteredDocs.length === 0 ? (
              <div className="card border-2 border-dashed border-slate-200 p-12 text-center space-y-3">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500">
                  <Folder className="h-7 w-7" />
                </div>
                <p className="font-display text-lg font-bold text-slate-800">No documents here yet</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Scan a page, process a PDF with any tool and click <b>Save to My Documents</b>, or upload a file
                  directly.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredDocs.map((doc) => (
                  <div key={doc.id} className="card p-4 flex flex-col justify-between gap-3 hover:border-indigo-200 transition-colors">
                    <div className="flex items-start gap-3">
                      {doc.thumbnailDataUrl ? (
                        <img
                          src={doc.thumbnailDataUrl}
                          alt={doc.name}
                          className="h-14 w-12 shrink-0 rounded-lg object-cover border border-slate-200 bg-white"
                        />
                      ) : (
                        <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-50 to-purple-50 border border-indigo-100 text-indigo-600">
                          <FileText className="h-6 w-6" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900" title={doc.name}>
                          {doc.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700">
                            {doc.source}
                          </span>
                          <span>{formatBytes(doc.size)}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {formatDate(doc.updatedAt)}
                          {doc.pageCount ? ` • ${doc.pageCount}p` : ''}
                        </p>
                      </div>
                    </div>

                    {folders.length > 0 && (
                      <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                        <FolderInput className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <select
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 focus:outline-none focus:border-indigo-400"
                          value={doc.folderId || ''}
                          onChange={(e) => moveDocumentToFolder(doc.id, e.target.value || null)}
                        >
                          <option value="">No Folder</option>
                          {folders.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <button
                        onClick={() => downloadBlob(doc.blob, doc.name)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button
                          onClick={() => handleShare(doc.blob, doc.name)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                          title="Share"
                        >
                          <Share2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleRename(doc.id, doc.name)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                          title="Rename"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(doc.id, doc.name)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
