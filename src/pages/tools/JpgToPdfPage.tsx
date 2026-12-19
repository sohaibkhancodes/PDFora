import React, { useState } from 'react';
import { Images } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { imagesToPdf } from '../../lib/pdfTools';

export const JpgToPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [pageSize, setPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape' | 'auto'>('auto');
  const [margin, setMargin] = useState(20);
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleConvert = async () => {
    if (files.length === 0) return;
    setBusy({ open: true, status: 'Embedding images...', progress: 10 });
    try {
      const res = await imagesToPdf(
        files.map((file) => ({ file })),
        { pageSize, orientation, margin },
        (status, progress) => setBusy({ open: true, status, progress })
      );
      setResult(res);
      success('PDF created', `Converted ${res.pageCount} image(s) into a PDF.`);
    } catch (err) {
      error('Conversion failed', (err as Error)?.message);
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="JPG to PDF"
        description="Convert JPG, PNG, and WebP images into a polished multi-page PDF with custom page sizing."
        icon="Images"
        gradient="from-violet-600 to-purple-500"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename="PDFora_Images.pdf"
            source="JPG to PDF"
            pageCount={result.pageCount}
            onReset={() => {
              setResult(null);
              setFiles([]);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            <FileDropzone
              accept="image/*"
              multiple
              files={files}
              onFilesSelected={setFiles}
              onRemoveFile={(i) => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
              title="Drop JPG, PNG, or WebP images"
              subtitle="Combine multiple photos into one PDF document"
            />
            {files.length > 0 && (
              <div className="grid sm:grid-cols-3 gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Page Size</label>
                  <select className="input py-2 text-xs" value={pageSize} onChange={(e) => setPageSize(e.target.value as 'a4' | 'letter' | 'fit')}>
                    <option value="a4">A4</option>
                    <option value="letter">US Letter</option>
                    <option value="fit">Fit to Image</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Orientation</label>
                  <select
                    className="input py-2 text-xs"
                    value={orientation}
                    onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape' | 'auto')}
                    disabled={pageSize === 'fit'}
                  >
                    <option value="auto">Auto (Match Image)</option>
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Margin ({margin}pt)</label>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    value={margin}
                    onChange={(e) => setMargin(Number(e.target.value))}
                    className="slider mt-2 w-full"
                  />
                </div>
              </div>
            )}
            {files.length > 0 && (
              <div className="flex justify-end">
                <button onClick={handleConvert} className="btn-primary px-8">
                  <Images className="h-4 w-4" /> Create PDF ({files.length})
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Creating PDF..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
