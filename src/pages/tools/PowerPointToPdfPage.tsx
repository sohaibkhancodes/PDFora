import React, { useState } from 'react';
import { Presentation } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { pptxToPdf } from '../../lib/pdfTools';
import { stripExtension } from '../../lib/utils';

export const PowerPointToPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{ blob: Blob; pageCount: number; slideCount: number } | null>(null);

  const handleConvert = async () => {
    if (!files[0]) return;
    setBusy({ open: true, status: 'Reading PowerPoint slides...', progress: 15 });
    try {
      const res = await pptxToPdf(files[0], (status, progress) => setBusy({ open: true, status, progress }));
      setResult(res);
      success('Converted to PDF', `Converted ${res.slideCount} slide(s) into a PDF.`);
    } catch (err) {
      error('Conversion failed', (err as Error)?.message || 'Make sure this is a valid .pptx file.');
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="PowerPoint to PDF"
        description="Convert PowerPoint (.pptx) presentations into clean PDF documents preserving slide text, titles, dimensions & embedded images."
        icon="Presentation"
        gradient="from-indigo-600 to-purple-500"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'presentation')}.pdf`}
            source="PowerPoint to PDF"
            pageCount={result.pageCount}
            extraInfo={`${result.slideCount} slide(s)`}
            onReset={() => {
              setResult(null);
              setFiles([]);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            <FileDropzone
              accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              files={files}
              onFilesSelected={setFiles}
              onRemoveFile={() => setFiles([])}
              title="Drop a PowerPoint (.pptx) file"
              subtitle="Slides, text & embedded images converted privately in your browser"
            />
            {files[0] && (
              <div className="flex justify-end">
                <button onClick={handleConvert} className="btn-primary px-8">
                  <Presentation className="h-4 w-4" /> Convert to PDF
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Converting PowerPoint to PDF..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
