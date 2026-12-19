import React, { useState } from 'react';
import { Hash } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { addPageNumbers } from '../../lib/pdfTools';
import { stripExtension } from '../../lib/utils';

export const PageNumbersPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [position, setPosition] = useState<'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left'>('bottom-center');
  const [format, setFormat] = useState<'page-n-of-total' | 'n-slash-total' | 'n-only'>('page-n-of-total');
  const [fontSize, setFontSize] = useState(11);
  const [startFrom, setStartFrom] = useState(1);
  const [margin, setMargin] = useState(24);
  const [color, setColor] = useState('#334155');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleApply = async () => {
    if (!files[0]) return;
    setBusy(true);
    try {
      const res = await addPageNumbers(files[0], { position, format, fontSize, startFrom, margin, color });
      setResult(res);
      success('Page numbers added', `Numbered ${res.pageCount} page(s).`);
    } catch (err) {
      error('Failed to add page numbers', (err as Error)?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Add Page Numbers"
        description="Insert clean, customizable page numbering in headers or footers across your entire PDF."
        icon="Hash"
        gradient="from-blue-500 to-purple-500"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_numbered.pdf`}
            source="Add Page Numbers"
            pageCount={result.pageCount}
            onReset={() => {
              setResult(null);
              setFiles([]);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            <FileDropzone
              files={files}
              onFilesSelected={setFiles}
              onRemoveFile={() => setFiles([])}
              title="Drop a PDF to number its pages"
            />
            {files[0] && (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Position</label>
                    <select className="input py-2 text-xs" value={position} onChange={(e) => setPosition(e.target.value as typeof position)}>
                      <option value="bottom-center">Bottom Center</option>
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="top-center">Top Center</option>
                      <option value="top-right">Top Right</option>
                      <option value="top-left">Top Left</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Format</label>
                    <select className="input py-2 text-xs" value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
                      <option value="page-n-of-total">Page 1 of N</option>
                      <option value="n-slash-total">1 / N</option>
                      <option value="n-only">1, 2, 3...</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Start Number</label>
                    <input type="number" min={1} className="input py-2 text-xs" value={startFrom} onChange={(e) => setStartFrom(Number(e.target.value) || 1)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Font Size ({fontSize}pt)</label>
                    <input type="range" min={8} max={24} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="slider w-full" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Margin ({margin}pt)</label>
                    <input type="range" min={10} max={72} value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="slider w-full" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Color</label>
                    <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-full rounded-xl border border-slate-200 p-1 bg-white cursor-pointer" />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button onClick={handleApply} className="btn-primary px-8">
                    <Hash className="h-4 w-4" /> Add Page Numbers
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy} title="Adding page numbers..." />
    </div>
  );
};
