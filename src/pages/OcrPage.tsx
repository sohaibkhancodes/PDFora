import React, { useState } from 'react';
import { ScanText, Copy, Download, FileSearch, FolderPlus, Check } from 'lucide-react';
import { ToolPageHeader } from '../components/ToolPageHeader';
import { FileDropzone } from '../components/FileDropzone';
import { ProcessingModal } from '../components/ProcessingModal';
import { useToast } from '../context/ToastContext';
import { useDashboard } from '../context/DashboardContext';
import { OCR_LANGUAGES, buildSearchablePdf, runOcrOnImages, type OcrPageResult } from '../lib/ocr';
import { pdfjsLib, closePdfProxy } from '../lib/pdfWorker';
import { downloadBlob, downloadText, readFileAsArrayBuffer, readFileAsDataUrl, stripExtension } from '../lib/utils';

export const OcrPage: React.FC = () => {
  const { success, error } = useToast();
  const { saveToLibrary } = useDashboard();
  const [files, setFiles] = useState<File[]>([]);
  const [language, setLanguage] = useState('eng');
  const [busy, setBusy] = useState<{ open: boolean; title: string; status: string; progress: number }>({
    open: false,
    title: '',
    status: '',
    progress: 0,
  });
  const [results, setResults] = useState<OcrPageResult[] | null>(null);
  const [combinedText, setCombinedText] = useState('');
  const [copied, setCopied] = useState(false);

  const handleRunOcr = async () => {
    const file = files[0];
    if (!file) return;
    setResults(null);
    setBusy({ open: true, title: 'Preparing document for OCR...', status: 'Rendering pages', progress: 5 });

    try {
      let imageDataUrls: string[] = [];
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const buf = await readFileAsArrayBuffer(file);
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
        for (let i = 1; i <= pdf.numPages; i++) {
          setBusy({
            open: true,
            title: 'Rendering PDF pages...',
            status: `Page ${i} of ${pdf.numPages}`,
            progress: Math.round((i / pdf.numPages) * 20),
          });
          const page = await pdf.getPage(i);
          const vp = page.getViewport({ scale: 2.0 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(vp.width);
          canvas.height = Math.ceil(vp.height);
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          imageDataUrls.push(canvas.toDataURL('image/png'));
        }
        await closePdfProxy(pdf);
      } else {
        const dataUrl = await readFileAsDataUrl(file);
        imageDataUrls = [dataUrl];
      }

      const ocrPages = await runOcrOnImages(imageDataUrls, language, (status, progress) =>
        setBusy({ open: true, title: 'Running Tesseract OCR...', status, progress })
      );

      const text = ocrPages
        .map((p) => (ocrPages.length > 1 ? `--- Page ${p.pageNumber} ---\n${p.text.trim()}` : p.text.trim()))
        .join('\n\n');

      setResults(ocrPages);
      setCombinedText(text);
      success('OCR Complete', `Extracted text from ${ocrPages.length} page(s).`);
    } catch (err) {
      error('OCR failed', (err as Error)?.message || 'Could not recognize text in this file.');
    } finally {
      setBusy({ open: false, title: '', status: '', progress: 0 });
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(combinedText);
      setCopied(true);
      success('Copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      error('Copy failed', 'Select text manually and press Ctrl+C.');
    }
  };

  const handleDownloadSearchablePdf = async (saveOnly = false) => {
    if (!results) return;
    setBusy({ open: true, title: 'Building Searchable PDF...', status: 'Embedding invisible text layer', progress: 65 });
    try {
      const pdfBlob = await buildSearchablePdf(results);
      const filename = `${stripExtension(files[0]?.name || 'document')}_searchable.pdf`;
      if (!saveOnly) downloadBlob(pdfBlob, filename);
      await saveToLibrary({
        name: filename,
        blob: pdfBlob,
        source: 'OCR Searchable PDF',
        category: 'ocr',
        pageCount: results.length,
        thumbnailDataUrl: results[0]?.imageDataUrl,
      });
      success(
        saveOnly ? 'Saved to My Documents' : 'Searchable PDF ready',
        `"${filename}" contains selectable, searchable text.`
      );
    } catch (err) {
      error('Failed to build PDF', (err as Error)?.message);
    } finally {
      setBusy({ open: false, title: '', status: '', progress: 0 });
    }
  };

  const avgConfidence = results
    ? Math.round(results.reduce((s, r) => s + r.confidence, 0) / Math.max(1, results.length))
    : 0;

  return (
    <div>
      <ToolPageHeader
        title="OCR & Searchable PDF"
        description="Extract multi-language text from images or scanned PDFs with Tesseract.js, copy/download TXT, and generate real searchable PDFs."
        icon="ScanText"
        gradient="from-blue-600 via-indigo-600 to-purple-600"
        badge="AI"
      />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <div className="card p-6 sm:p-8 space-y-6">
          <FileDropzone
            accept="image/*,.pdf,application/pdf"
            files={files}
            onFilesSelected={(f) => {
              setFiles(f);
              setResults(null);
            }}
            onRemoveFile={() => {
              setFiles([]);
              setResults(null);
            }}
            title="Drop an image or scanned PDF for OCR"
            subtitle="Supports JPG, PNG, WebP, and multi-page PDF documents"
            compact={!!results}
          />

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="w-full sm:w-72">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Document Language</label>
              <select className="input py-2.5 text-sm" value={language} onChange={(e) => setLanguage(e.target.value)}>
                {OCR_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <button onClick={handleRunOcr} disabled={!files[0]} className="btn-primary px-8">
              <ScanText className="h-4 w-4" /> Extract Text &amp; Run OCR
            </button>
          </div>
        </div>

        {results && (
          <div className="card p-6 sm:p-8 space-y-5 animate-slide-up">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">Extracted Text</h3>
                <p className="text-xs text-slate-500">
                  {results.length} page(s) • Average confidence:{' '}
                  <span className="font-bold text-emerald-600">{avgConfidence}%</span> •{' '}
                  {combinedText.split(/\s+/).filter(Boolean).length} words
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={handleCopy} className="btn-secondary text-xs">
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied' : 'Copy Text'}
                </button>
                <button
                  onClick={() => downloadText(combinedText, `${stripExtension(files[0]?.name || 'ocr')}.txt`)}
                  className="btn-secondary text-xs"
                >
                  <Download className="h-4 w-4" /> Download .TXT
                </button>
                <button onClick={() => handleDownloadSearchablePdf(true)} className="btn-secondary text-xs">
                  <FolderPlus className="h-4 w-4" /> Save PDF
                </button>
                <button onClick={() => handleDownloadSearchablePdf(false)} className="btn-primary text-xs">
                  <FileSearch className="h-4 w-4" /> Export Searchable PDF
                </button>
              </div>
            </div>

            <textarea
              value={combinedText}
              onChange={(e) => setCombinedText(e.target.value)}
              rows={14}
              className="input font-mono text-sm leading-relaxed"
              placeholder="No text detected in the image."
            />
          </div>
        )}
      </div>

      <ProcessingModal open={busy.open} title={busy.title} status={busy.status} progress={busy.progress} />
    </div>
  );
};
