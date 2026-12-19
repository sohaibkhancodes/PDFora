import React, { useState } from 'react';
import { Wrench } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { repairPdf } from '../../lib/pdfTools';
import { stripExtension } from '../../lib/utils';

export const RepairPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{ blob: Blob; pageCount: number; method: 'structural' | 'raster-recovery' } | null>(null);

  const handleRepair = async () => {
    if (!files[0]) return;
    setBusy({ open: true, status: 'Inspecting PDF file...', progress: 15 });
    try {
      const res = await repairPdf(files[0], (status, progress) => setBusy({ open: true, status, progress }));
      setResult(res);
      success(
        'PDF repaired',
        res.method === 'structural'
          ? 'Rebuilt cross-reference table and streams.'
          : 'Recovered visual pages into a clean new PDF.'
      );
    } catch (err) {
      error('Could not repair file', (err as Error)?.message || 'This PDF may be too severely corrupted to recover locally.');
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Repair PDF"
        description="Rebuild damaged cross-reference tables and recover readable pages from corrupted or problematic PDFs."
        icon="Wrench"
        gradient="from-purple-600 to-blue-600"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_repaired.pdf`}
            source="Repair PDF"
            pageCount={result.pageCount}
            extraInfo={result.method === 'structural' ? 'Structure Rebuilt' : 'Visual Recovery'}
            summary={
              result.method === 'structural'
                ? 'Cross-reference table and object streams cleanly rebuilt.'
                : 'Deep raster recovery reconstructed every readable page.'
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
              title="Drop a damaged or problematic PDF"
            />
            {files[0] && (
              <div className="flex justify-end">
                <button onClick={handleRepair} className="btn-primary px-8">
                  <Wrench className="h-4 w-4" /> Repair PDF
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Repairing PDF..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
