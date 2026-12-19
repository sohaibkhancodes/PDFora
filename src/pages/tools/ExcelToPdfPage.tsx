import React, { useState } from 'react';
import { Table } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { excelToPdf } from '../../lib/pdfTools';
import { stripExtension } from '../../lib/utils';

export const ExcelToPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [busy, setBusy] = useState<{ open: boolean; status: string; progress: number }>({
    open: false,
    status: '',
    progress: 0,
  });
  const [result, setResult] = useState<{ blob: Blob; pageCount: number; sheetCount: number } | null>(null);

  const handleConvert = async () => {
    if (!files[0]) return;
    setBusy({ open: true, status: 'Parsing spreadsheet...', progress: 15 });
    try {
      const res = await excelToPdf(files[0], orientation, (status, progress) =>
        setBusy({ open: true, status, progress })
      );
      setResult(res);
      success('Excel converted to PDF', `Converted ${res.sheetCount} sheet(s) into ${res.pageCount} page(s).`);
    } catch (err) {
      error('Conversion failed', (err as Error)?.message);
    } finally {
      setBusy({ open: false, status: '', progress: 0 });
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Excel to PDF"
        description="Convert .xlsx, .xls, and .csv spreadsheets into cleanly formatted, paginated PDF tables."
        icon="Table"
        gradient="from-blue-500 to-indigo-600"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'spreadsheet')}.pdf`}
            source="Excel to PDF"
            pageCount={result.pageCount}
            extraInfo={`${result.sheetCount} sheet(s)`}
            onReset={() => {
              setResult(null);
              setFiles([]);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            <FileDropzone
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              files={files}
              onFilesSelected={setFiles}
              onRemoveFile={() => setFiles([])}
              title="Drop an Excel or CSV file"
              subtitle="Supports .xlsx, .xls, and .csv spreadsheets"
            />
            {files[0] && (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  <button
                    onClick={() => setOrientation('landscape')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                      orientation === 'landscape' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Landscape (Recommended)
                  </button>
                  <button
                    onClick={() => setOrientation('portrait')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                      orientation === 'portrait' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Portrait
                  </button>
                </div>
                <button onClick={handleConvert} className="btn-primary px-8">
                  <Table className="h-4 w-4" /> Convert to PDF
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy.open} title="Converting Excel to PDF..." status={busy.status} progress={busy.progress} />
    </div>
  );
};
