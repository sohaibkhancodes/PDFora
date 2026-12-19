import React from 'react';

interface LogoProps {
  className?: string;
  showTagline?: boolean;
}

export const Logo: React.FC<LogoProps> = ({ className = '', showTagline = false }) => {
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gradient shadow-soft">
        <svg viewBox="0 0 32 32" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.3">
          <path
            d="M8.5 5.5h9.5l5.5 5.5v13.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-17a2 2 0 0 1 2-2Z"
            strokeLinejoin="round"
          />
          <path d="M18 5.5V11h5.5" strokeLinejoin="round" />
          <path d="M11 16.5h10M11 21h6.5" strokeLinecap="round" />
        </svg>
        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-purple-400" />
      </div>
      <div className="flex flex-col leading-none">
        <span className="font-display text-xl font-extrabold tracking-tight text-slate-900">
          PDF<span className="bg-brand-gradient bg-clip-text text-transparent">ora</span>
        </span>
        {showTagline && <span className="mt-0.5 text-[10px] font-medium text-slate-400">Document Studio</span>}
      </div>
    </div>
  );
};
