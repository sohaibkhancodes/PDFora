import React, { useState } from 'react';
import { Lock, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { protectPdf } from '../../lib/pdfTools';
import { stripExtension } from '../../lib/utils';

export const ProtectPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [allowPrint, setAllowPrint] = useState(true);
  const [allowCopy, setAllowCopy] = useState(true);
  const [allowModify, setAllowModify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleProtect = async () => {
    if (!files[0]) return;
    if (!password) {
      error('Password required', 'Enter a password to encrypt this PDF.');
      return;
    }
    if (password !== confirmPassword) {
      error('Passwords do not match', 'Please confirm the exact same password.');
      return;
    }
    setBusy(true);
    try {
      const res = await protectPdf(files[0], password, password, {
        printing: allowPrint,
        copying: allowCopy,
        modifying: allowModify,
        annotating: allowModify,
      });
      setResult(res);
      // Immediately clear passwords from memory state
      setPassword('');
      setConfirmPassword('');
      success('PDF encrypted with AES-256', 'Your password was never stored or sent anywhere.');
    } catch (err) {
      error('Encryption failed', (err as Error)?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Protect PDF"
        description="Lock your PDF with real AES-256 password encryption right inside your browser."
        icon="Lock"
        gradient="from-indigo-600 to-purple-700"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_protected.pdf`}
            source="Protect PDF"
            pageCount={result.pageCount}
            extraInfo="AES-256 Encrypted"
            summary="Remember your password — PDFora never stores passwords."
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
              title="Drop a PDF to encrypt with a password"
            />
            {files[0] && (
              <div className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">Set Password</label>
                    <div className="relative">
                      <input
                        type={showPwd ? 'text' : 'password'}
                        className="input pr-10"
                        placeholder="Enter strong password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">Confirm Password</label>
                    <input
                      type={showPwd ? 'text' : 'password'}
                      className="input"
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1 text-xs font-medium text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={allowPrint} onChange={(e) => setAllowPrint(e.target.checked)} className="rounded accent-indigo-600" />
                    Allow Printing
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={allowCopy} onChange={(e) => setAllowCopy(e.target.checked)} className="rounded accent-indigo-600" />
                    Allow Copying Text
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={allowModify} onChange={(e) => setAllowModify(e.target.checked)} className="rounded accent-indigo-600" />
                    Allow Editing &amp; Annotations
                  </label>
                </div>

                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                  <ShieldCheck className="h-4 w-4" />
                  Passwords are cleared from memory immediately after encryption and are never saved.
                </p>

                <div className="flex justify-end">
                  <button onClick={handleProtect} className="btn-primary px-8">
                    <Lock className="h-4 w-4" /> Protect PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy} title="Encrypting PDF with AES-256..." />
    </div>
  );
};
