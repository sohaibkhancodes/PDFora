import React, { useCallback, useRef, useState } from 'react';
import { UploadCloud, FileText, X, Plus, ShieldCheck } from 'lucide-react';
import { formatBytes } from '../lib/utils';

interface FileDropzoneProps {
  accept?: string;
  multiple?: boolean;
  files: File[];
  onFilesSelected: (files: File[]) => void;
  onRemoveFile?: (index: number) => void;
  title?: string;
  subtitle?: string;
  maxSizeMb?: number;
  compact?: boolean;
}

export const FileDropzone: React.FC<FileDropzoneProps> = ({
  accept = '.pdf,application/pdf',
  multiple = false,
  files,
  onFilesSelected,
  onRemoveFile,
  title = 'Drop your file here',
  subtitle = 'or click to browse from your computer',
  maxSizeMb = 100,
  compact = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const validateAndEmit = useCallback(
    (incoming: FileList | File[]) => {
      setErrorMsg(null);
      const arr = Array.from(incoming);
      const maxBytes = maxSizeMb * 1024 * 1024;
      const valid = arr.filter((f) => {
        if (f.size === 0) {
          setErrorMsg(`"${f.name}" is empty (0 bytes).`);
          return false;
        }
        if (f.size > maxBytes) {
          setErrorMsg(`"${f.name}" exceeds the ${maxSizeMb} MB local processing limit.`);
          return false;
        }
        return true;
      });
      if (valid.length === 0) return;
      if (multiple) {
        onFilesSelected([...files, ...valid]);
      } else {
        onFilesSelected([valid[0]]);
      }
    },
    [files, maxSizeMb, multiple, onFilesSelected]
  );

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndEmit(e.dataTransfer.files);
    }
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`group relative cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed transition-all duration-200 ${
          isDragging
            ? 'border-indigo-500 bg-indigo-50/80 scale-[1.01] shadow-glow'
            : 'border-indigo-200 bg-gradient-to-br from-blue-50/40 via-white to-purple-50/40 hover:border-indigo-400 hover:bg-indigo-50/30'
        } ${compact ? 'px-6 py-7' : 'px-6 py-12 sm:py-16'}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) validateAndEmit(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="relative z-10 flex flex-col items-center text-center">
          <div
            className={`mb-4 flex items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-soft transition-transform duration-200 group-hover:scale-105 ${
              compact ? 'h-12 w-12' : 'h-16 w-16'
            }`}
          >
            <UploadCloud className={compact ? 'h-6 w-6' : 'h-8 w-8'} />
          </div>
          <p className={`font-display font-bold text-slate-900 ${compact ? 'text-base' : 'text-xl'}`}>{title}</p>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <span className="btn-primary px-5 py-2 text-xs sm:text-sm pointer-events-none">
              <Plus className="h-4 w-4" />
              Select {multiple ? 'Files' : 'File'}
            </span>
          </div>
          <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 rounded-full px-3 py-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            Processed 100% locally in your browser — never uploaded
          </p>
        </div>
      </div>

      {errorMsg && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {errorMsg}
        </p>
      )}

      {files.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Selected {files.length === 1 ? 'File' : `Files (${files.length})`}
          </p>
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {files.map((file, idx) => (
              <div
                key={`${file.name}-${file.size}-${idx}`}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{file.name}</p>
                    <p className="text-xs text-slate-400">{formatBytes(file.size)}</p>
                  </div>
                </div>
                {onRemoveFile && (
                  <button
                    type="button"
                    onClick={() => onRemoveFile(idx)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
