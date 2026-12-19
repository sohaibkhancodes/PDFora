import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ShieldCheck } from 'lucide-react';
import { ToolIcon } from './ToolIcon';

interface ToolPageHeaderProps {
  title: string;
  description: string;
  icon: string;
  gradient?: string;
  badge?: string;
}

export const ToolPageHeader: React.FC<ToolPageHeaderProps> = ({
  title,
  description,
  icon,
  gradient = 'from-blue-600 to-purple-600',
  badge,
}) => {
  return (
    <div className="border-b border-slate-200/80 bg-gradient-to-b from-white via-indigo-50/30 to-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-indigo-600 transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          Back to All Tools
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${gradient} text-white shadow-soft`}
            >
              <ToolIcon name={icon} className="h-7 w-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                  {title}
                </h1>
                {badge && (
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                    {badge}
                  </span>
                )}
              </div>
              <p className="mt-1 max-w-2xl text-sm text-slate-600 sm:text-base">{description}</p>
            </div>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 sm:self-center shrink-0">
            <ShieldCheck className="h-4 w-4" />
            Local &amp; Private
          </div>
        </div>
      </div>
    </div>
  );
};
