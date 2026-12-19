import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ShieldCheck,
  Zap,
  Sparkles,
  ScanLine,
  ScanText,
  PenTool,
  FolderOpen,
  Search,
  Lock,
  Smartphone,
} from 'lucide-react';
import { TOOLS, TOOL_CATEGORIES } from '../config/tools';
import { ToolIcon } from '../components/ToolIcon';

export const HomePage: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTools = TOOLS.filter((t) => {
    const matchesCat = selectedCategory === 'all' || t.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q || t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  return (
    <div className="bg-slate-50">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/70 bg-white">
        {/* Ambient gradient blobs */}
        <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-[480px] w-[900px] rounded-full bg-gradient-to-r from-blue-400/20 via-indigo-400/20 to-purple-400/20 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 px-4 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm">
              <Sparkles className="h-3.5 w-3.5" />
              iLovePDF + CamScanner, reimagined &amp; 100% private
            </div>

            <h1 className="font-display text-4xl font-extrabold tracking-tight text-slate-900 sm:text-6xl leading-[1.08]">
              Every PDF &amp; Scanner tool you need —{' '}
              <span className="bg-brand-gradient bg-clip-text text-transparent">in one studio.</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base text-slate-600 sm:text-lg leading-relaxed">
              Scan documents with auto edge detection, merge, split, compress, convert, protect, OCR, sign, and
              manage all your files directly in your browser. Zero uploads, zero waiting, complete privacy.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link to="/scanner" className="btn-primary px-7 py-3.5 text-sm sm:text-base">
                <ScanLine className="h-5 w-5" />
                Open Document Scanner
              </Link>
              <a href="#tools" className="btn-secondary px-7 py-3.5 text-sm sm:text-base">
                Explore All 19 Tools
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>

            {/* Trust strip */}
            <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-500" /> Files never leave your device
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="h-4 w-4 text-indigo-500" /> Instant client-side engine
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-purple-500" /> AES-256 PDF encryption
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-blue-500" /> Desktop, tablet &amp; mobile
              </span>
            </div>
          </div>

          {/* 4 Pillar Quick Access Cards */}
          <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: 'Document Scanner',
                desc: 'Camera scan, auto edge crop, perspective warp & Magic Color filters.',
                to: '/scanner',
                icon: ScanLine,
                grad: 'from-blue-600 to-indigo-600',
              },
              {
                title: 'OCR & Searchable PDF',
                desc: 'Multi-language text extraction & invisible searchable PDF layers.',
                to: '/ocr',
                icon: ScanText,
                grad: 'from-indigo-600 to-purple-600',
              },
              {
                title: 'Document Editor',
                desc: 'Add text, images, signatures, highlights, shapes & reorder pages.',
                to: '/editor',
                icon: PenTool,
                grad: 'from-purple-600 to-pink-500',
              },
              {
                title: 'My Documents',
                desc: 'Folders, search, scan history, rename, download & share locally.',
                to: '/dashboard',
                icon: FolderOpen,
                grad: 'from-sky-500 to-indigo-600',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.title}
                  to={item.to}
                  className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-indigo-200 hover:shadow-glow"
                >
                  <div
                    className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${item.grad} text-white shadow-soft transition-transform group-hover:scale-105`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.desc}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Complete Tools Grid */}
      <section id="tools" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="badge-gradient mb-3">All-in-One Toolkit</span>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-slate-900">
              All PDFora Tools
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Pick a dedicated tool below. Every button executes real client-side processing.
            </p>
          </div>
          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              className="input pl-10"
              placeholder="Search tools (e.g. merge, ocr)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Category Pills */}
        <div className="mt-6 flex flex-wrap gap-2">
          {TOOL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition-all ${
                selectedCategory === cat.id
                  ? 'bg-brand-gradient text-white shadow-soft'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:text-indigo-700'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Cards */}
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTools.map((tool) => (
            <Link
              key={tool.id}
              to={tool.path}
              className="group relative flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-1 hover:border-indigo-300 hover:shadow-glow"
            >
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br ${tool.gradient} text-white shadow-soft transition-transform duration-200 group-hover:scale-110`}
                  >
                    <ToolIcon name={tool.icon} className="h-6 w-6" />
                  </div>
                  {tool.badge && (
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700 border border-indigo-100">
                      {tool.badge}
                    </span>
                  )}
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                  {tool.name}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{tool.description}</p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 opacity-80 group-hover:opacity-100">
                Open tool
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          ))}
        </div>

        {filteredTools.length === 0 && (
          <div className="mt-12 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-sm font-semibold text-slate-700">No tools matched "{searchQuery}"</p>
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
              }}
              className="btn-secondary mt-4 text-xs"
            >
              Show All Tools
            </button>
          </div>
        )}
      </section>

      {/* Privacy & Architecture Section */}
      <section className="border-t border-slate-200/70 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-brand-gradient p-8 sm:p-12 text-white shadow-glow relative overflow-hidden">
            <div className="relative z-10 grid gap-8 lg:grid-cols-2 lg:items-center">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Privacy by Architecture
                </span>
                <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
                  Your sensitive documents stay on your device. Always.
                </h2>
                <p className="mt-3 text-sm sm:text-base text-indigo-100 leading-relaxed">
                  PDFora executes PDF manipulation, AES-256 encryption, camera edge detection, OCR, and document
                  conversion right inside your browser memory. Passwords and credentials are never stored.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { stat: '19+', label: 'Dedicated Working Tools' },
                  { stat: '16+', label: 'OCR Languages' },
                  { stat: 'AES-256', label: 'Browser PDF Encryption' },
                  { stat: '0 bytes', label: 'Sent to External Servers' },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-2xl bg-white/10 p-5 backdrop-blur-md border border-white/15"
                  >
                    <p className="font-display text-2xl sm:text-3xl font-extrabold">{s.stat}</p>
                    <p className="mt-1 text-xs text-indigo-100">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
