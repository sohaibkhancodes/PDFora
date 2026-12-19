import React, { useState } from 'react';
import { ArrowUp, ArrowDown, Layers } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { mergePdfs } from '../../lib/pdfTools';
import { formatBytes } from '../../lib/utils';

export const MergePdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const move = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= files.length) return;
    setFiles((prev) => {
      const copy = [...prev];
      [copy[idx], copy[next]] = [copy[next], copy[idx]];
      return copy;
    });
  };

  const handleMerge = async () => {
    if (files.length < 2) {
      error('Select at least 2 PDFs', 'Upload two or more PDF files to merge them together.');
      return;
    }
    setBusy({ open: true, status: 'Preparing PDFs...', progress: 5 });
    try {
      const res = await mergePdfs(files, (status, progress) => setBusy({ open: true, status, progress }));
      setResult(res);
      success('PDFs merged successfully', `Combined ${files.length} files into ${res.pageCount} pages.`);
    } catch (err) {
      error('Merge failed', (err as Error)?.message || 'Could not merge PDF files.');
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Merge PDF"
        description="Combine multiple PDF files into one neatly ordered document directly in your browser."
        icon="Layers"
        gradient="from-indigo-500 to-purple-600"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename="PDFora_Merged.pdf"
            source="Merge PDF"
            pageCount={result.pageCount}
            summary={`Merged ${files.length} PDF files seamlessly.`}
            onReset={() => {
              setResult(null);
              setFiles([]);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            <FileDropzone
              multiple
              files={files}
              onFilesSelected={setFiles}
              onRemoveFile={(i) => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
              title="Drop multiple PDF files to merge"
              subtitle="Drag & drop or click to select 2 or more PDFs"
            />

            {files.length >= 2 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Arrange Merge Order
                </p>
                <div className="space-y-1.5">
                  {files.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-xs font-bold text-indigo-700">
                          {idx + 1}
                        </span>
                        <span className="truncate text-sm font-medium text-slate-800">{f.name}</span>
                        <span className="text-xs text-slate-400 shrink-0">{formatBytes(f.size)}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => move(idx, -1)}
                          disabled={idx === 0}
                          className="rounded-lg p-1 text-slate-500 hover:bg-white disabled:opacity-30"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => move(idx, 1)}
                          disabled={idx === files.length - 1}
                          className="rounded-lg p-1 text-slate-500 hover:bg-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button onClick={handleMerge} disabled={files.length < 2} className="btn-primary px-8">
                <Layers className="h-4 w-4" />
                Merge {files.length > 0 ? `${files.length} ` : ''}PDFs
              </button>
            </div>
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Merging PDFs..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
