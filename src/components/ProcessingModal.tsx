import React from 'react';
import { Loader2, Sparkles } from 'lucide-react';

interface ProcessingModalProps {
  open: boolean;
  title?: string;
  status?: string;
  progress?: number; // 0..100 optional
}

export const ProcessingModal: React.FC<ProcessingModalProps> = ({
  open,
  title = 'Processing your document...',
  status = 'Working securely inside your browser',
  progress,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-fade-in">
      <div className="w-full max-w-sm rounded-3xl border border-indigo-100 bg-white p-7 text-center shadow-glow animate-slide-up">
        <div className="relative mx-auto mb-5 flex h-16 w-16 items-center justify-center">
          <div className="absolute inset-0 rounded-2xl bg-brand-gradient opacity-20 blur-md animate-pulse-soft" />
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-soft">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        </div>
        <h3 className="font-display text-lg font-bold text-slate-900">{title}</h3>
        <p className="mt-1.5 text-sm text-slate-500">{status}</p>

        {typeof progress === 'number' && (
          <div className="mt-5">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-brand-gradient transition-all duration-300"
                style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-semibold text-indigo-600">{Math.round(progress)}%</p>
          </div>
        )}

        <div className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-medium text-indigo-700">
          <Sparkles className="h-3.5 w-3.5" />
          100% private local processing
        </div>
      </div>
    </div>
  );
};
