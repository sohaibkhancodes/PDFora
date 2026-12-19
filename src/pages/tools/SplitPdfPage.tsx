import React, { useState } from 'react';
import { Scissors } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { splitPdf } from '../../lib/pdfTools';
import { getPdfPageCount } from '../../lib/pdfWorker';
import { parsePageRanges, readFileAsArrayBuffer } from '../../lib/utils';

export const SplitPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [mode, setMode] = useState<'range' | 'all'>('range');
  const [rangeText, setRangeText] = useState('1-2');
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{ blob: Blob; filename: string; pageCount: number; isZip: boolean } | null>(null);

  const handleSelect = async (selected: File[]) => {
    setFiles(selected);
    setResult(null);
    if (selected[0]) {
      try {
        const buf = await readFileAsArrayBuffer(selected[0]);
        const count = await getPdfPageCount(buf);
        setTotalPages(count);
        setRangeText(count > 1 ? `1-${Math.min(2, count)}` : '1');
      } catch (err) {
        error('Could not read PDF', (err as Error)?.message);
      }
    }
  };

  const handleSplit = async () => {
    if (!files[0]) return;
    let indices: number[] = [];
    if (mode === 'range') {
      try {
        indices = parsePageRanges(rangeText, totalPages);
        if (indices.length === 0) {
          error('Invalid page range', `Enter pages between 1 and ${totalPages} (e.g., 1-3, 5).`);
          return;
        }
      } catch (err) {
        error('Invalid syntax', (err as Error)?.message);
        return;
      }
    }

    setBusy({ open: true, status: 'Splitting PDF...', progress: 10 });
    try {
      const res = await splitPdf(files[0], mode, indices, (status, progress) =>
        setBusy({ open: true, status, progress })
      );
      setResult(res);
      success('PDF split complete', res.isZip ? `Packaged ${res.pageCount} separate PDFs into a ZIP.` : `Extracted ${res.pageCount} pages.`);
    } catch (err) {
      error('Split failed', (err as Error)?.message);
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Split PDF"
        description="Extract custom page ranges into a new PDF or split every single page into a ZIP archive."
        icon="Scissors"
        gradient="from-blue-500 to-cyan-600"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={result.filename}
            source="Split PDF"
            pageCount={result.isZip ? undefined : result.pageCount}
            extraInfo={result.isZip ? `${result.pageCount} PDFs in ZIP` : undefined}
            onReset={() => {
              setResult(null);
              setFiles([]);
              setTotalPages(0);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            <FileDropzone
              files={files}
              onFilesSelected={handleSelect}
              onRemoveFile={() => {
                setFiles([]);
                setTotalPages(0);
              }}
              title="Drop a PDF file to split"
            />

            {files[0] && totalPages > 0 && (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <p className="text-sm font-semibold text-slate-800">
                  Detected <span className="text-indigo-700">{totalPages}</span> {totalPages === 1 ? 'page' : 'pages'}
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <button
                    onClick={() => setMode('range')}
                    className={`rounded-xl border p-4 text-left transition-all ${
                      mode === 'range'
                        ? 'border-indigo-500 bg-white shadow-soft'
                        : 'border-slate-200 bg-white/60 hover:border-indigo-200'
                    }`}
                  >
                    <p className="text-sm font-bold text-slate-900">Extract Custom Range</p>
                    <p className="mt-0.5 text-xs text-slate-500">Save selected pages as one new PDF.</p>
                  </button>
                  <button
                    onClick={() => setMode('all')}
                    className={`rounded-xl border p-4 text-left transition-all ${
                      mode === 'all'
                        ? 'border-indigo-500 bg-white shadow-soft'
                        : 'border-slate-200 bg-white/60 hover:border-indigo-200'
                    }`}
                  >
                    <p className="text-sm font-bold text-slate-900">Split Every Page</p>
                    <p className="mt-0.5 text-xs text-slate-500">Create 1 PDF per page inside a ZIP file.</p>
                  </button>
                </div>

                {mode === 'range' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Page Range (1–{totalPages})
                    </label>
                    <input
                      type="text"
                      className="input"
                      placeholder="e.g. 1-3, 5, 7-9"
                      value={rangeText}
                      onChange={(e) => setRangeText(e.target.value)}
                    />
                  </div>
                )}

                <div className="flex justify-end">
                  <button onClick={handleSplit} className="btn-primary px-8">
                    <Scissors className="h-4 w-4" />
                    Split PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Splitting PDF..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
