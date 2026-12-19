import React, { useState } from 'react';
import { CheckCircle2, Download, FolderPlus, Share2, RotateCcw } from 'lucide-react';
import { downloadBlob, formatBytes, shareDocument } from '../lib/utils';
import { useDashboard } from '../context/DashboardContext';
import { useToast } from '../context/ToastContext';

interface ResultCardProps {
  blob: Blob;
  filename: string;
  source: string;
  category?: 'document' | 'scan' | 'ocr' | 'edited';
  pageCount?: number;
  summary?: string;
  extraInfo?: string;
  onReset?: () => void;
  thumbnailDataUrl?: string;
}

export const ResultCard: React.FC<ResultCardProps> = ({
  blob,
  filename,
  source,
  category = 'document',
  pageCount,
  summary,
  extraInfo,
  onReset,
  thumbnailDataUrl,
}) => {
  const { saveToLibrary } = useDashboard();
  const { success, info } = useToast();
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    await saveToLibrary({
      name: filename,
      blob,
      source,
      category,
      pageCount,
      thumbnailDataUrl,
    });
    setSaved(true);
    success('Saved to My Documents', `"${filename}" is stored privately in your browser.`);
  };

  const handleShare = async () => {
    const res = await shareDocument(blob, filename);
    if (res === 'copied') info('Copied details', 'Web Share is unavailable here; file info copied to clipboard.');
    else if (res === 'unsupported') info('Download ready', 'Please download the file to share it.');
  };

  return (
    <div className="rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-indigo-50/40 p-6 sm:p-8 shadow-card animate-slide-up">
      <div className="flex flex-col items-center text-center sm:flex-row sm:items-start sm:text-left gap-5">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-soft">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-display text-xl font-bold text-slate-900">Your file is ready!</h3>
          <p className="mt-1 truncate text-sm font-semibold text-indigo-700">{filename}</p>
          <div className="mt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-slate-600">
            <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 font-medium">
              {formatBytes(blob.size)}
            </span>
            {typeof pageCount === 'number' && (
              <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 font-medium">
                {pageCount} {pageCount === 1 ? 'page' : 'pages'}
              </span>
            )}
            {extraInfo && (
              <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-semibold">
                {extraInfo}
              </span>
            )}
          </div>
          {summary && <p className="mt-2 text-xs text-slate-500">{summary}</p>}

          <div className="mt-5 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
            <button onClick={() => downloadBlob(blob, filename)} className="btn-primary">
              <Download className="h-4 w-4" />
              Download File
            </button>
            <button onClick={handleSave} disabled={saved} className="btn-secondary">
              <FolderPlus className="h-4 w-4" />
              {saved ? 'Saved to Dashboard' : 'Save to My Documents'}
            </button>
            <button onClick={handleShare} className="btn-secondary">
              <Share2 className="h-4 w-4" />
              Share
            </button>
            {onReset && (
              <button onClick={onReset} className="btn-ghost text-slate-500">
                <RotateCcw className="h-4 w-4" />
                Start Over
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
