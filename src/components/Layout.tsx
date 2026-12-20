import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, Menu, X, ShieldCheck, FolderOpen, ScanLine, ScanText, PenTool } from 'lucide-react';
import { Logo } from './Logo';
import { ToolIcon } from './ToolIcon';
import { TOOLS } from '../config/tools';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setToolsOpen(false);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  const groupedTools = [
    { label: 'Organize & Compress', items: TOOLS.filter((t) => t.category === 'organize') },
    { label: 'Convert', items: TOOLS.filter((t) => t.category === 'convert') },
    { label: 'Edit, Sign & Secure', items: TOOLS.filter((t) => ['edit', 'security'].includes(t.category)) },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="shrink-0">
            <Logo showTagline />
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden lg:flex items-center gap-1">
            <Link
              to="/scanner"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                isActive('/scanner')
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <ScanLine className="h-4 w-4" />
              Scanner
            </Link>

            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setToolsOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                  toolsOpen || location.pathname.startsWith('/tools')
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                PDF Tools
                <ChevronDown className={`h-4 w-4 transition-transform ${toolsOpen ? 'rotate-180' : ''}`} />
              </button>

              {toolsOpen && (
                <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-[720px] rounded-3xl border border-slate-200 bg-white p-6 shadow-glow animate-slide-up">
                  <div className="grid grid-cols-3 gap-6">
                    {groupedTools.map((group) => (
                      <div key={group.label}>
                        <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          {group.label}
                        </p>
                        <div className="space-y-1">
                          {group.items.map((tool) => (
                            <Link
                              key={tool.id}
                              to={tool.path}
                              className="group flex items-center gap-2.5 rounded-xl p-2 hover:bg-indigo-50/70 transition-colors"
                            >
                              <div
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${tool.gradient} text-white shadow-sm`}
                              >
                                <ToolIcon name={tool.icon} className="h-4 w-4" />
                              </div>
                              <span className="text-xs font-semibold text-slate-700 group-hover:text-indigo-700">
                                {tool.name}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/ocr"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                isActive('/ocr')
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <ScanText className="h-4 w-4" />
              OCR
            </Link>

            <Link
              to="/editor"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                isActive('/editor')
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <PenTool className="h-4 w-4" />
              Editor
            </Link>

            <Link
              to="/dashboard"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                isActive('/dashboard')
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <FolderOpen className="h-4 w-4" />
              My Documents
            </Link>
          </nav>

          {/* Right CTA */}
          <div className="hidden lg:flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200/70 px-3 py-1 text-[11px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Local Privacy
            </span>
            <Link to="/scanner" className="btn-primary py-2 px-4 text-xs">
              <ScanLine className="h-3.5 w-3.5" />
              Scan Now
            </Link>
          </div>

          {/* Mobile Hamburger */}
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 pb-6 pt-3 max-h-[80vh] overflow-y-auto animate-fade-in">
            <div className="grid grid-cols-2 gap-2 mb-4">
              <Link to="/scanner" className="btn-secondary justify-start text-xs">
                <ScanLine className="h-4 w-4 text-indigo-600" /> Scanner
              </Link>
              <Link to="/ocr" className="btn-secondary justify-start text-xs">
                <ScanText className="h-4 w-4 text-blue-600" /> OCR
              </Link>
              <Link to="/editor" className="btn-secondary justify-start text-xs">
                <PenTool className="h-4 w-4 text-purple-600" /> Editor
              </Link>
              <Link to="/dashboard" className="btn-secondary justify-start text-xs">
                <FolderOpen className="h-4 w-4 text-indigo-600" /> Dashboard
              </Link>
            </div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">All PDF Tools</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {TOOLS.filter((t) => !['scanner', 'ocr', 'editor'].includes(t.id)).map((tool) => (
                <Link
                  key={tool.id}
                  to={tool.path}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-indigo-50"
                >
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${tool.gradient} text-white`}
                  >
                    <ToolIcon name={tool.icon} className="h-3.5 w-3.5" />
                  </div>
                  {tool.name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
            <div className="space-y-3">
              <Logo showTagline />
              <p className="text-xs leading-relaxed text-slate-500 max-w-xs">
                All-in-one PDF processing, document scanning, OCR, and editing platform — engineered for speed,
                privacy, and local browser execution.
              </p>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Zero server uploads • IndexedDB local library
              </div>
            </div>

            <div>
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Core Modules</h4>
              <ul className="space-y-2 text-sm text-slate-600">
                <li><Link to="/scanner" className="hover:text-indigo-600 transition-colors">Document Scanner</Link></li>
                <li><Link to="/ocr" className="hover:text-indigo-600 transition-colors">OCR &amp; Searchable PDF</Link></li>
                <li><Link to="/editor" className="hover:text-indigo-600 transition-colors">Document Editor</Link></li>
                <li><Link to="/dashboard" className="hover:text-indigo-600 transition-colors">My Documents Dashboard</Link></li>
              </ul>
            </div>

            <div>
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Popular PDF Tools</h4>
              <ul className="space-y-2 text-sm text-slate-600">
                <li><Link to="/tools/merge-pdf" className="hover:text-indigo-600 transition-colors">Merge PDF</Link></li>
                <li><Link to="/tools/split-pdf" className="hover:text-indigo-600 transition-colors">Split PDF</Link></li>
                <li><Link to="/tools/compress-pdf" className="hover:text-indigo-600 transition-colors">Compress PDF</Link></li>
                <li><Link to="/tools/pdf-to-word" className="hover:text-indigo-600 transition-colors">PDF to Word</Link></li>
                <li><Link to="/tools/jpg-to-pdf" className="hover:text-indigo-600 transition-colors">JPG to PDF</Link></li>
              </ul>
            </div>

            <div>
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Security &amp; Privacy</h4>
              <ul className="space-y-2 text-sm text-slate-600">
                <li><Link to="/tools/protect-pdf" className="hover:text-indigo-600 transition-colors">Protect PDF</Link></li>
                <li><Link to="/tools/unlock-pdf" className="hover:text-indigo-600 transition-colors">Unlock PDF</Link></li>
                <li><Link to="/tools/repair-pdf" className="hover:text-indigo-600 transition-colors">Repair PDF</Link></li>
                <li className="text-xs text-slate-400 pt-1">
                  Passwords &amp; sensitive files are never stored or transmitted.
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 pt-6 text-xs text-slate-400">
            <p>© {new Date().getFullYear()} PDFora. All processing runs privately on your device.</p>
            <p>Built with React, pdf-lib, PDF.js, Tesseract.js &amp; Canvas Vision</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
