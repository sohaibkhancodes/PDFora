import React, { useState } from 'react';
import { RotateCw, Copy, Trash2, ArrowLeft, ArrowRight, LayoutGrid } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { organizePdf } from '../../lib/pdfTools';
import { renderAllPdfThumbnails } from '../../lib/pdfWorker';
import { readFileAsArrayBuffer, stripExtension, uid } from '../../lib/utils';

interface PageItem {
  id: string;
  originalIndex: number;
  rotation: number;
  thumb: string;
}

export const OrganizePdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [busy, setBusy] = useState<{ open: boolean; title: string; status: string; progress?: number }>({
    open: false,
    title: '',
    status: '',
  });
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleSelect = async (selected: File[]) => {
    setFiles(selected);
    setResult(null);
    if (!selected[0]) return;
    setBusy({ open: true, title: 'Loading page previews...', status: 'Rendering PDF thumbnails', progress: 10 });
    try {
      const buf = await readFileAsArrayBuffer(selected[0]);
      const thumbs = await renderAllPdfThumbnails(buf, 0.38, (c, t) =>
        setBusy({ open: true, title: 'Loading page previews...', status: `Page ${c} of ${t}`, progress: Math.round((c / t) * 100) })
      );
      setPages(thumbs.map((thumb, idx) => ({ id: uid('pg'), originalIndex: idx, rotation: 0, thumb })));
    } catch (err) {
      error('Could not load PDF', (err as Error)?.message);
    } finally {
      setBusy({ open: false, title: '', status: '' });
    }
  };

  const move = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      [copy[idx], copy[next]] = [copy[next], copy[idx]];
      return copy;
    });
  };

  const rotateItem = (id: string) => {
    setPages((prev) => prev.map((p) => (p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  };

  const duplicateItem = (idx: number) => {
    setPages((prev) => {
      const copy = [...prev];
      copy.splice(idx + 1, 0, { ...prev[idx], id: uid('pg') });
      return copy;
    });
  };

  const deleteItem = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSave = async () => {
    if (!files[0] || pages.length === 0) return;
    setBusy({ open: true, title: 'Rebuilding PDF...', status: 'Applying page order & rotations' });
    try {
      const res = await organizePdf(
        files[0],
        pages.map((p) => ({ originalIndex: p.originalIndex, rotation: p.rotation }))
      );
      setResult(res);
      success('PDF organized', `Saved ${res.pageCount} pages in your new order.`);
    } catch (err) {
      error('Failed to save PDF', (err as Error)?.message);
    } finally {
      setBusy({ open: false, title: '', status: '' });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Organize PDF"
        description="Reorder, rotate, duplicate, or delete individual pages visually before exporting."
        icon="LayoutGrid"
        gradient="from-violet-500 to-indigo-600"
      />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_organized.pdf`}
            source="Organize PDF"
            pageCount={result.pageCount}
            onReset={() => {
              setResult(null);
              setFiles([]);
              setPages([]);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            {pages.length === 0 ? (
              <FileDropzone
                files={files}
                onFilesSelected={handleSelect}
                onRemoveFile={() => setFiles([])}
                title="Drop a PDF to visually organize pages"
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-700">
                    {pages.length} {pages.length === 1 ? 'page' : 'pages'} ready
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setFiles([]);
                        setPages([]);
                      }}
                      className="btn-secondary text-xs"
                    >
                      Change PDF
                    </button>
                    <button onClick={handleSave} disabled={pages.length === 0} className="btn-primary text-xs">
                      <LayoutGrid className="h-4 w-4" />
                      Save Organized PDF
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {pages.map((p, idx) => (
                    <div
                      key={p.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col items-center gap-2"
                    >
                      <div className="flex h-40 w-full items-center justify-center overflow-hidden rounded-xl bg-white border border-slate-200">
                        <img
                          src={p.thumb}
                          alt={`Page ${idx + 1}`}
                          style={{ transform: `rotate(${p.rotation}deg)` }}
                          className="max-h-full max-w-full object-contain transition-transform duration-200"
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-700">
                        Page {idx + 1}{' '}
                        <span className="font-normal text-slate-400">(orig #{p.originalIndex + 1})</span>
                      </span>
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => move(idx, -1)}
                          disabled={idx === 0}
                          className="rounded-lg p-1.5 hover:bg-white text-slate-600 disabled:opacity-30"
                          title="Move left"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => move(idx, 1)}
                          disabled={idx === pages.length - 1}
                          className="rounded-lg p-1.5 hover:bg-white text-slate-600 disabled:opacity-30"
                          title="Move right"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => rotateItem(p.id)}
                          className="rounded-lg p-1.5 hover:bg-white text-indigo-600"
                          title="Rotate 90°"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => duplicateItem(idx)}
                          className="rounded-lg p-1.5 hover:bg-white text-slate-600"
                          title="Duplicate"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => deleteItem(p.id)}
                          className="rounded-lg p-1.5 hover:bg-rose-50 text-rose-600"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title={busy.title} status={busy.status} progress={busy.progress} />
    </div>
  );
};
