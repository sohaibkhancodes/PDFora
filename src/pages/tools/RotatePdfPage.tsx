import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCw, RotateCcw } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { rotatePdf } from '../../lib/pdfTools';
import { stripExtension } from '../../lib/utils';

export const RotatePdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [angle, setAngle] = useState(90);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleRotate = async () => {
    if (!files[0]) return;
    setBusy(true);
    try {
      const res = await rotatePdf(files[0], angle);
      setResult(res);
      success('PDF rotated', `Rotated all ${res.pageCount} pages by ${angle}°.`);
    } catch (err) {
      error('Rotate failed', (err as Error)?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Rotate PDF"
        description="Permanently rotate every page in your PDF by 90°, 180°, or 270° clockwise."
        icon="RotateCw"
        gradient="from-purple-500 to-indigo-500"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_rotated.pdf`}
            source="Rotate PDF"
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
              title="Drop a PDF to rotate"
            />
            {files[0] && (
              <div className="space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Rotation Angle</p>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { val: 90, label: '90° Right', icon: RotateCw },
                    { val: 180, label: '180° Flip', icon: RotateCw },
                    { val: 270, label: '90° Left', icon: RotateCcw },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.val}
                        onClick={() => setAngle(opt.val)}
                        className={`flex flex-col items-center gap-2 rounded-2xl border p-4 transition-all ${
                          angle === opt.val
                            ? 'border-indigo-500 bg-indigo-50/70 text-indigo-700 shadow-soft'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <Icon className="h-6 w-6" />
                        <span className="text-sm font-bold">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Link to="/tools/organize-pdf" className="text-xs font-semibold text-indigo-600 hover:underline">
                    Need to rotate individual pages? Use Organize PDF →
                  </Link>
                  <button onClick={handleRotate} className="btn-primary px-8">
                    <RotateCw className="h-4 w-4" /> Rotate PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy} title="Rotating PDF..." />
    </div>
  );
};
