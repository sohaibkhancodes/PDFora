import React, { useState } from 'react';
import { Download, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { useToast } from '../../context/ToastContext';
import { pdfToJpg } from '../../lib/pdfTools';
import { downloadBlob, stripExtension } from '../../lib/utils';

export const PdfToJpgPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [quality, setQuality] = useState<'standard' | 'high'>('high');
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{
    images: Array<{ name: string; dataUrl: string; blob: Blob }>;
    zipBlob: Blob;
    pageCount: number;
  } | null>(null);

  const handleConvert = async () => {
    if (!files[0]) return;
    setBusy({ open: true, status: 'Rendering PDF pages...', progress: 10 });
    try {
      const scale = quality === 'high' ? 2.2 : 1.4;
      const res = await pdfToJpg(files[0], scale, quality === 'high' ? 0.94 : 0.82, (status, progress) =>
        setBusy({ open: true, status, progress })
      );
      setResult(res);
      success('Converted to JPG', `Rendered ${res.pageCount} high-resolution image(s).`);
    } catch (err) {
      error('Conversion failed', (err as Error)?.message);
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="PDF to JPG"
        description="Turn every page of a PDF into crisp JPG images. Download individually or all together as a ZIP."
        icon="Image"
        gradient="from-purple-600 to-pink-500"
      />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <div className="card p-6 sm:p-8 space-y-6 animate-slide-up">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900">
                  {result.pageCount} JPG {result.pageCount === 1 ? 'Image' : 'Images'} Ready
                </h3>
                <p className="text-xs text-slate-500">Click any image to download individually or download all as ZIP.</p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    downloadBlob(result.zipBlob, `${stripExtension(files[0]?.name || 'pdf')}_images.zip`)
                  }
                  className="btn-primary text-xs"
                >
                  <Download className="h-4 w-4" /> Download All (ZIP)
                </button>
                <button
                  onClick={() => {
                    setResult(null);
                    setFiles([]);
                  }}
                  className="btn-secondary text-xs"
                >
                  <RotateCcw className="h-4 w-4" /> Start Over
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {result.images.map((img) => (
                <div key={img.name} className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                  <img
                    src={img.dataUrl}
                    alt={img.name}
                    className="h-44 w-full rounded-xl object-contain bg-white border border-slate-100"
                  />
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="truncate text-[11px] font-medium text-slate-600">{img.name}</span>
                    <button
                      onClick={() => downloadBlob(img.blob, img.name)}
                      className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50"
                      title="Download JPG"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-4xl card p-6 sm:p-8 space-y-6">
            <FileDropzone
              files={files}
              onFilesSelected={setFiles}
              onRemoveFile={() => setFiles([])}
              title="Drop a PDF to convert to JPG"
            />
            {files[0] && (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  <button
                    onClick={() => setQuality('standard')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                      quality === 'standard' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Standard Quality
                  </button>
                  <button
                    onClick={() => setQuality('high')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                      quality === 'high' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    High Resolution
                  </button>
                </div>
                <button onClick={handleConvert} className="btn-primary px-8">
                  <ImageIcon className="h-4 w-4" /> Convert to JPG
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Rendering JPG images..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
