import React, { useState } from 'react';
import { FileText, ScanText, Eye, Edit3, AlertTriangle } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { pdfToWord } from '../../lib/pdfTools';
import type { PdfToWordMode, PdfToWordResult } from '../../lib/pdfToWordEngine';
import { OCR_LANGUAGES } from '../../lib/ocr';
import { stripExtension } from '../../lib/utils';

export const PdfToWordPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [mode, setMode] = useState<PdfToWordMode>('editable');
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
    setBusy({
      open: true,
      status:
        mode === 'editable'
          ? 'Reconstructing editable text, tables, columns & embedded images...'
          : 'Rendering high-resolution pages for visual fidelity...',
      progress: 10,
    });
    try {
      const res = await pdfToWord(
        files[0],
        (status, progress) => setBusy({ open: true, status, progress }),
        { mode, enableOcrFallback: enableOcr, ocrLanguage }
      );
      setResult(res);
      success(
        'Converted to Word (.docx)',
        mode === 'editable'
          ? `${res.pageCount} page(s) • ${res.tablesDetected} table(s) • ${res.imagesExtracted} image(s) extracted.`
          : `${res.pageCount} page(s) preserved visually at high resolution.`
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
        description="Convert PDF files to Word (.docx) using Editable Mode (text, tables, columns, images & OCR) or Visual Fidelity Mode."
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
            extraInfo={
              result.mode === 'visual-fidelity'
                ? `Visual Fidelity • ${result.imagesExtracted} page(s)`
                : `${result.tablesDetected} tables • ${result.imagesExtracted} images • ${result.multiColumnPages} multi-col`
            }
            summary={
              result.mode === 'visual-fidelity'
                ? 'Exact page appearance preserved as high-resolution images inside Word. Content is not directly editable as text.'
                : `Fonts mapped: ${result.fontsDetected.join(', ') || 'Calibri'}${
                    result.ocrPages > 0 ? ` • OCR applied to ${result.ocrPages} scanned page(s)` : ''
                  }.`
            }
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
              <div className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <div>
                  <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    Choose Conversion Mode
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setMode('editable')}
                      className={`rounded-2xl border p-4 text-left transition-all ${
                        mode === 'editable'
                          ? 'border-indigo-500 bg-white shadow-soft'
                          : 'border-slate-200 bg-white/60 hover:border-indigo-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <Edit3 className={`h-4 w-4 ${mode === 'editable' ? 'text-indigo-600' : 'text-slate-400'}`} />
                        Editable Mode
                        <span className="ml-auto rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          Recommended
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                        Reconstructs editable text, headings, fonts, tables, 2-column layouts &amp; embedded images.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMode('visual-fidelity')}
                      className={`rounded-2xl border p-4 text-left transition-all ${
                        mode === 'visual-fidelity'
                          ? 'border-purple-500 bg-white shadow-soft'
                          : 'border-slate-200 bg-white/60 hover:border-purple-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <Eye className={`h-4 w-4 ${mode === 'visual-fidelity' ? 'text-purple-600' : 'text-slate-400'}`} />
                        Visual Fidelity Mode
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                        Preserves exact original layout using high-resolution page images embedded in Word.
                      </p>
                    </button>
                  </div>
                </div>

                {mode === 'visual-fidelity' ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>
                      <b>Notice:</b> Visual Fidelity Mode keeps every pixel, font, graphic, and table identical to the
                      PDF, but page text is embedded as an image and is <b>not directly editable</b> in Word.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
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
                )}

                <div className="flex justify-end">
                  <button onClick={handleConvert} className="btn-primary px-8">
                    <FileText className="h-4 w-4" />
                    Convert to Word ({mode === 'editable' ? 'Editable' : 'Visual'})
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Converting PDF to Word..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
