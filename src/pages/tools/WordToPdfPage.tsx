import React, { useState } from 'react';
import { FileOutput } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { wordToPdf } from '../../lib/pdfTools';
import { stripExtension } from '../../lib/utils';

export const WordToPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleConvert = async () => {
    if (!files[0]) return;
    setBusy({ open: true, status: 'Reading .docx file...', progress: 15 });
    try {
      const res = await wordToPdf(files[0], (status, progress) => setBusy({ open: true, status, progress }));
      setResult(res);
      success('Word converted to PDF', `Generated ${res.pageCount} PDF page(s).`);
    } catch (err) {
      error('Conversion failed', (err as Error)?.message || 'Make sure this is a valid .docx file.');
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Word to PDF"
        description="Convert Microsoft Word (.docx) documents into clean, paginated PDF files."
        icon="FileOutput"
        gradient="from-indigo-500 to-blue-600"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}.pdf`}
            source="Word to PDF"
            pageCount={result.pageCount}
            onReset={() => {
              setResult(null);
              setFiles([]);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            <FileDropzone
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              files={files}
              onFilesSelected={setFiles}
              onRemoveFile={() => setFiles([])}
              title="Drop a Word (.docx) file to convert"
              subtitle="Supports .docx files processed privately in your browser"
            />
            {files[0] && (
              <div className="flex justify-end">
                <button onClick={handleConvert} className="btn-primary px-8">
                  <FileOutput className="h-4 w-4" /> Convert to PDF
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Converting Word to PDF..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
