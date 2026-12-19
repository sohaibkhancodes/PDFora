import React, { useState } from 'react';
import { FileMinus2 } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { deleteOrExtractPages } from '../../lib/pdfTools';
import { renderAllPdfThumbnails } from '../../lib/pdfWorker';
import { readFileAsArrayBuffer, stripExtension } from '../../lib/utils';

export const DeleteExtractPagesPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<'delete' | 'extract'>('delete');
  const [busy, setBusy] = useState<{ open: boolean; title: string; status: string; progress?: number }>({
    open: false,
    title: '',
    status: '',
  });
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleSelect = async (selectedFiles: File[]) => {
    setFiles(selectedFiles);
    setResult(null);
    setSelected(new Set());
    if (!selectedFiles[0]) return;
    setBusy({ open: true, title: 'Rendering thumbnails...', status: 'Reading PDF pages', progress: 10 });
    try {
      const buf = await readFileAsArrayBuffer(selectedFiles[0]);
      const list = await renderAllPdfThumbnails(buf, 0.36, (c, t) =>
        setBusy({ open: true, title: 'Rendering thumbnails...', status: `Page ${c} of ${t}`, progress: Math.round((c / t) * 100) })
      );
      setThumbs(list);
    } catch (err) {
      error('Could not read PDF', (err as Error)?.message);
    } finally {
      setBusy({ open: false, title: '', status: '' });
    }
  };

  const toggle = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleApply = async () => {
    if (!files[0] || selected.size === 0) {
      error('Select pages first', 'Click one or more page thumbnails to select them.');
      return;
    }
    setBusy({ open: true, title: 'Processing PDF...', status: mode === 'delete' ? 'Deleting pages' : 'Extracting pages' });
    try {
      const indices = Array.from(selected).sort((a, b) => a - b);
      const res = await deleteOrExtractPages(files[0], mode, indices);
      setResult(res);
      success(
        mode === 'delete' ? 'Pages deleted' : 'Pages extracted',
        `New PDF contains ${res.pageCount} page(s).`
      );
    } catch (err) {
      error('Operation failed', (err as Error)?.message);
    } finally {
      setBusy({ open: false, title: '', status: '' });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Delete & Extract Pages"
        description="Click thumbnails to remove unwanted pages or extract specific pages into a fresh PDF."
        icon="FileMinus2"
        gradient="from-indigo-600 to-blue-500"
      />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_${mode === 'delete' ? 'trimmed' : 'extracted'}.pdf`}
            source={mode === 'delete' ? 'Delete Pages' : 'Extract Pages'}
            pageCount={result.pageCount}
            onReset={() => {
              setResult(null);
              setFiles([]);
              setThumbs([]);
              setSelected(new Set());
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            {thumbs.length === 0 ? (
              <FileDropzone
                files={files}
                onFilesSelected={handleSelect}
                onRemoveFile={() => setFiles([])}
                title="Drop a PDF to delete or extract pages"
              />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex rounded-xl bg-slate-100 p-1">
                    <button
                      onClick={() => setMode('delete')}
                      className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                        mode === 'delete' ? 'bg-white text-rose-700 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Delete Selected ({selected.size})
                    </button>
                    <button
                      onClick={() => setMode('extract')}
                      className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                        mode === 'extract' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Extract Selected ({selected.size})
                    </button>
                  </div>

                  <button onClick={handleApply} disabled={selected.size === 0} className="btn-primary text-xs">
                    <FileMinus2 className="h-4 w-4" />
                    {mode === 'delete' ? 'Remove Selected Pages' : 'Extract Selected Pages'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                  {thumbs.map((t, idx) => {
                    const isSel = selected.has(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggle(idx)}
                        className={`relative rounded-xl border-2 p-2 transition-all ${
                          isSel
                            ? mode === 'delete'
                              ? 'border-rose-500 bg-rose-50'
                              : 'border-indigo-500 bg-indigo-50'
                            : 'border-slate-200 bg-white hover:border-indigo-200'
                        }`}
                      >
                        <img src={t} alt={`Page ${idx + 1}`} className="w-full h-32 object-contain rounded-lg bg-slate-50" />
                        <p className="mt-1.5 text-xs font-bold text-slate-700">Page {idx + 1}</p>
                        {isSel && (
                          <span
                            className={`absolute top-1.5 right-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${
                              mode === 'delete' ? 'bg-rose-600' : 'bg-indigo-600'
                            }`}
                          >
                            {mode === 'delete' ? 'DEL' : 'KEEP'}
                          </span>
                        )}
                      </button>
                    );
                  })}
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
