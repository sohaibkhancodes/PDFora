import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { DocumentFolder, StoredDocument } from '../types';
import {
  deleteDocument as idbDeleteDoc,
  deleteFolder as idbDeleteFolder,
  getAllDocuments,
  getAllFolders,
  saveDocument as idbSaveDoc,
  saveFolder as idbSaveFolder,
} from '../lib/storage';
import { uid } from '../lib/utils';

interface SaveDocumentInput {
  name: string;
  blob: Blob;
  source: string;
  category?: StoredDocument['category'];
  pageCount?: number;
  folderId?: string | null;
  thumbnailDataUrl?: string;
}

interface DashboardContextValue {
  documents: StoredDocument[];
  folders: DocumentFolder[];
  loading: boolean;
  saveToLibrary: (input: SaveDocumentInput) => Promise<StoredDocument>;
  renameDocument: (id: string, newName: string) => Promise<void>;
  moveDocumentToFolder: (id: string, folderId: string | null) => Promise<void>;
  removeDocument: (id: string) => Promise<void>;
  createFolder: (name: string, color?: string) => Promise<DocumentFolder>;
  renameFolder: (id: string, newName: string) => Promise<void>;
  removeFolder: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

const FOLDER_COLORS = ['#4f46e5', '#2563eb', '#9333ea', '#0ea5e9', '#7c3aed', '#ec4899'];

export const DashboardProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [folders, setFolders] = useState<DocumentFolder[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [docs, fls] = await Promise.all([getAllDocuments(), getAllFolders()]);
      setDocuments(docs);
      setFolders(fls);
    } catch (err) {
      console.error('Failed to load local IndexedDB:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const saveToLibrary = useCallback(async (input: SaveDocumentInput): Promise<StoredDocument> => {
    const now = Date.now();
    const doc: StoredDocument = {
      id: uid('doc'),
      name: input.name,
      mimeType: input.blob.type || 'application/pdf',
      size: input.blob.size,
      pageCount: input.pageCount,
      folderId: input.folderId ?? null,
      source: input.source,
      category: input.category ?? 'document',
      createdAt: now,
      updatedAt: now,
      blob: input.blob,
      thumbnailDataUrl: input.thumbnailDataUrl,
    };
    await idbSaveDoc(doc);
    setDocuments((prev) => [doc, ...prev]);
    return doc;
  }, []);

  const renameDocument = useCallback(
    async (id: string, newName: string) => {
      const target = documents.find((d) => d.id === id);
      if (!target) return;
      const updated = { ...target, name: newName.trim() || target.name, updatedAt: Date.now() };
      await idbSaveDoc(updated);
      setDocuments((prev) => prev.map((d) => (d.id === id ? updated : d)));
    },
    [documents]
  );

  const moveDocumentToFolder = useCallback(
    async (id: string, folderId: string | null) => {
      const target = documents.find((d) => d.id === id);
      if (!target) return;
      const updated = { ...target, folderId, updatedAt: Date.now() };
      await idbSaveDoc(updated);
      setDocuments((prev) => prev.map((d) => (d.id === id ? updated : d)));
    },
    [documents]
  );

  const removeDocument = useCallback(async (id: string) => {
    await idbDeleteDoc(id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const createFolder = useCallback(
    async (name: string, color?: string): Promise<DocumentFolder> => {
      const folder: DocumentFolder = {
        id: uid('fld'),
        name: name.trim() || 'New Folder',
        color: color || FOLDER_COLORS[folders.length % FOLDER_COLORS.length],
        createdAt: Date.now(),
      };
      await idbSaveFolder(folder);
      setFolders((prev) => [...prev, folder]);
      return folder;
    },
    [folders.length]
  );

  const renameFolder = useCallback(
    async (id: string, newName: string) => {
      const target = folders.find((f) => f.id === id);
      if (!target) return;
      const updated = { ...target, name: newName.trim() || target.name };
      await idbSaveFolder(updated);
      setFolders((prev) => prev.map((f) => (f.id === id ? updated : f)));
    },
    [folders]
  );

  const removeFolder = useCallback(async (id: string) => {
    await idbDeleteFolder(id);
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setDocuments((prev) => prev.map((d) => (d.folderId === id ? { ...d, folderId: null } : d)));
  }, []);

  return (
    <DashboardContext.Provider
      value={{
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
        refresh,
      }}
    >
      {children}
    </DashboardContext.Provider>
  );
};

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error('useDashboard must be used within DashboardProvider');
  return ctx;
}
