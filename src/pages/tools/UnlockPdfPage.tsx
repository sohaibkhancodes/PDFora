import React, { useState } from 'react';
import { Unlock, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { unlockPdf } from '../../lib/pdfTools';
import { stripExtension } from '../../lib/utils';

export const UnlockPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleUnlock = async () => {
    if (!files[0]) return;
    setBusy(true);
    try {
      const res = await unlockPdf(files[0], password);
      setResult(res);
      setPassword('');
      success('PDF unlocked', 'Password protection has been removed locally.');
    } catch (err) {
      error('Could not unlock PDF', (err as Error)?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Unlock PDF"
        description="Remove password protection from PDFs you are authorized to access using their password."
        icon="Unlock"
        gradient="from-blue-600 to-indigo-700"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_unlocked.pdf`}
            source="Unlock PDF"
            pageCount={result.pageCount}
            extraInfo="Unlocked"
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
              title="Drop a password-protected PDF"
            />
            {files[0] && (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Current PDF Password</label>
                  <div className="relative">
                    <input
                      type={showPwd ? 'text' : 'password'}
                      className="input pr-10"
                      placeholder="Enter the password to unlock"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                    >
                      {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                  <ShieldCheck className="h-4 w-4" />
                  Your password is used once in browser memory and never stored.
                </p>
                <div className="flex justify-end">
                  <button onClick={handleUnlock} className="btn-primary px-8">
                    <Unlock className="h-4 w-4" /> Unlock PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy} title="Unlocking PDF..." />
    </div>
  );
};
