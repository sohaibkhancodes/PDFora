import React, { useState } from 'react';
import { Minimize2 } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { compressPdf } from '../../lib/pdfTools';
import { formatBytes, stripExtension } from '../../lib/utils';

export const CompressPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [level, setLevel] = useState<'low' | 'medium' | 'high'>('medium');
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{
    blob: Blob;
    pageCount: number;
    originalSize: number;
    compressedSize: number;
  } | null>(null);

  const handleCompress = async () => {
    if (!files[0]) return;
    setBusy({ open: true, status: 'Analyzing PDF...', progress: 10 });
    try {
      const res = await compressPdf(files[0], level, (status, progress) =>
        setBusy({ open: true, status, progress })
      );
      setResult(res);
      const savedPct = Math.max(0, Math.round((1 - res.compressedSize / res.originalSize) * 100));
      success('PDF compressed', `Reduced by ${savedPct}% (${formatBytes(res.compressedSize)}).`);
    } catch (err) {
      error('Compression failed', (err as Error)?.message);
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Compress PDF"
        description="Shrink PDF file sizes quickly while keeping pages sharp and readable."
        icon="Minimize2"
        gradient="from-blue-600 to-purple-600"
        badge="Fast"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_compressed.pdf`}
            source="Compress PDF"
            pageCount={result.pageCount}
            extraInfo={`${Math.max(0, Math.round((1 - result.compressedSize / result.originalSize) * 100))}% smaller`}
            summary={`Original: ${formatBytes(result.originalSize)} → Compressed: ${formatBytes(result.compressedSize)}`}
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
              title="Drop a PDF to compress"
            />

            {files[0] && (
              <div className="space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Compression Level</p>
                <div className="grid sm:grid-cols-3 gap-3">
                  {[
                    {
                      id: 'low' as const,
                      title: 'Less (Lossless)',
                      desc: 'Optimizes object streams. Keeps selectable vector text intact.',
                    },
                    {
                      id: 'medium' as const,
                      title: 'Recommended',
                      desc: 'Great balance of crisp readability and smaller file size.',
                    },
                    {
                      id: 'high' as const,
                      title: 'Extreme',
                      desc: 'Maximum compression for email or quick sharing.',
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setLevel(opt.id)}
                      className={`rounded-2xl border p-4 text-left transition-all ${
                        level === opt.id
                          ? 'border-indigo-500 bg-indigo-50/70 shadow-soft'
                          : 'border-slate-200 bg-white hover:border-indigo-200'
                      }`}
                    >
                      <p className="text-sm font-bold text-slate-900">{opt.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{opt.desc}</p>
                    </button>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button onClick={handleCompress} className="btn-primary px-8">
                    <Minimize2 className="h-4 w-4" />
                    Compress PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Compressing PDF..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
