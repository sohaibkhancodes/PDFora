import React, { useState } from 'react';
import { FileText, ScanText } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { pdfToWord } from '../../lib/pdfTools';
import type { PdfToWordResult } from '../../lib/pdfToWordEngine';
import { OCR_LANGUAGES } from '../../lib/ocr';
import { stripExtension } from '../../lib/utils';

export const PdfToWordPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [enableOcr, setEnableOcr] = useState(true);
  const [ocrLanguage, setOcrLanguage] = useState('eng');
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<PdfToWordResult | null>(null);

  const handleConvert = async () => {
    if (!files[0]) return;
    setBusy({ open: true, status: 'Analyzing PDF layout, fonts, columns & tables...', progress: 10 });
    try {
      const res = await pdfToWord(
        files[0],
        (status, progress) => setBusy({ open: true, status, progress }),
        { enableOcrFallback: enableOcr, ocrLanguage }
      );
      setResult(res);
      success(
        'Converted to Word (.docx)',
        `Processed ${res.pageCount} page(s), ${res.tablesDetected} table(s), ${res.multiColumnPages} multi-column page(s).`
      );
    } catch (err) {
      error('Conversion failed', (err as Error)?.message);
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="PDF to Word"
        description="Layout-aware PDF to editable Word (.docx) conversion preserving tables, multi-column layouts, fonts, headings, alignment & OCR for scanned pages."
        icon="FileText"
        gradient="from-blue-600 to-sky-500"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}.docx`}
            source="PDF to Word"
            pageCount={result.pageCount}
            extraInfo={`${result.tablesDetected} tables • ${result.multiColumnPages} multi-col`}
            summary={`Fonts mapped: ${result.fontsDetected.join(', ') || 'Calibri'}${
              result.ocrPages > 0 ? ` • OCR applied to ${result.ocrPages} scanned page(s)` : ''
            }.`}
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
              title="Drop a PDF to convert to Word (.docx)"
            />
            {files[0] && (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableOcr}
                      onChange={(e) => setEnableOcr(e.target.checked)}
                      className="rounded accent-indigo-600"
                    />
                    <ScanText className="h-4 w-4 text-indigo-600" />
                    Auto-run OCR on scanned / image-based pages
                  </label>
                  {enableOcr && (
                    <select
                      className="input w-48 py-1.5 text-xs"
                      value={ocrLanguage}
                      onChange={(e) => setOcrLanguage(e.target.value)}
                    >
                      {OCR_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex justify-end">
                  <button onClick={handleConvert} className="btn-primary px-8">
                    <FileText className="h-4 w-4" /> Convert to Word
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Reconstructing Word document..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
