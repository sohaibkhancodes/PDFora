import React, { useRef, useState } from 'react';
import {
  MousePointer2,
  Type,
  Image as ImageIcon,
  PenLine,
  Highlighter,
  Pencil,
  Square,
  Circle,
  Minus,
  MoveUpRight,
  StickyNote,
  Stamp,
  Trash2,
  Download,
  ArrowUp,
  ArrowDown,
  FolderPlus,
  FilePlus,
} from 'lucide-react';
import { PDFDocument } from '@cantoo/pdf-lib';
import { ToolPageHeader } from '../components/ToolPageHeader';
import { FileDropzone } from '../components/FileDropzone';
import { ProcessingModal } from '../components/ProcessingModal';
import { SignaturePadModal } from '../components/SignaturePadModal';
import { useToast } from '../context/ToastContext';
import { useDashboard } from '../context/DashboardContext';
import type { EditorElement, EditorTool, Point } from '../types';
import { renderAllPdfThumbnails, renderPdfPageToDataUrl } from '../lib/pdfWorker';
import { exportEditedPdf } from '../lib/pdfTools';
import { downloadBlob, readFileAsArrayBuffer, readFileAsDataUrl, stripExtension, uid } from '../lib/utils';

const TOOL_BUTTONS: { id: EditorTool; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'highlight', label: 'Highlight', icon: Highlighter },
  { id: 'draw', label: 'Draw', icon: Pencil },
  { id: 'rect', label: 'Rect', icon: Square },
  { id: 'circle', label: 'Circle', icon: Circle },
  { id: 'line', label: 'Line', icon: Minus },
  { id: 'arrow', label: 'Arrow', icon: MoveUpRight },
  { id: 'note', label: 'Note', icon: StickyNote },
  { id: 'signature', label: 'Sign', icon: PenLine },
  { id: 'image', label: 'Image', icon: ImageIcon },
  { id: 'watermark', label: 'Watermark', icon: Stamp },
];

export const EditorPage: React.FC = () => {
  const { success, error } = useToast();
  const { saveToLibrary } = useDashboard();

  const [file, setFile] = useState<File | null>(null);
  const [pdfBuf, setPdfBuf] = useState<ArrayBuffer | null>(null);
  const [pageOrder, setPageOrder] = useState<number[]>([]);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [activePageImg, setActivePageImg] = useState<string>('');
  const [elements, setElements] = useState<EditorElement[]>([]);
  const [selectedElId, setSelectedElId] = useState<string | null>(null);

  const [tool, setTool] = useState<EditorTool>('select');
  const [color, setColor] = useState('#4f46e5');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [fontSize, setFontSize] = useState(18);
  const [watermarkText, setWatermarkText] = useState('');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.2);

  const [sigOpen, setSigOpen] = useState(false);
  const [busy, setBusy] = useState<{ open: boolean; title: string; status: string }>({
    open: false,
    title: '',
    status: '',
  });

  // Drawing / dragging state
  const stageRef = useRef<HTMLDivElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const [draftEl, setDraftEl] = useState<EditorElement | null>(null);
  const [dragInfo, setDragInfo] = useState<{ id: string; offX: number; offY: number } | null>(null);

  const loadPdfFile = async (f: File) => {
    setBusy({ open: true, title: 'Opening document in Editor...', status: 'Rendering page previews' });
    try {
      const buf = await readFileAsArrayBuffer(f);
      const renderedThumbs = await renderAllPdfThumbnails(buf, 0.3);
      const firstPage = await renderPdfPageToDataUrl(buf, 1, 1.5, 'image/png');
      setFile(f);
      setPdfBuf(buf);
      setThumbs(renderedThumbs);
      setPageOrder(renderedThumbs.map((_, i) => i));
      setActiveIdx(0);
      setActivePageImg(firstPage.dataUrl);
      setElements([]);
      setSelectedElId(null);
      success('Document loaded', `${renderedThumbs.length} page(s) ready to edit.`);
    } catch (err) {
      error('Could not open PDF', (err as Error)?.message);
    } finally {
      setBusy({ open: false, title: '', status: '' });
    }
  };

  const createBlankPdf = async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595.28, 841.89]);
    const bytes = await doc.save();
    const blankFile = new File([bytes as BlobPart], 'PDFora_Blank.pdf', { type: 'application/pdf' });
    await loadPdfFile(blankFile);
  };

  const selectPage = async (idx: number, order = pageOrder) => {
    if (!pdfBuf || order[idx] === undefined) return;
    setActiveIdx(idx);
    setSelectedElId(null);
    const rendered = await renderPdfPageToDataUrl(pdfBuf, order[idx] + 1, 1.5, 'image/png');
    setActivePageImg(rendered.dataUrl);
  };

  const movePageOrder = async (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= pageOrder.length) return;
    const newOrder = [...pageOrder];
    [newOrder[idx], newOrder[nextIdx]] = [newOrder[nextIdx], newOrder[idx]];
    setPageOrder(newOrder);
    // Remap element pageIndex accordingly
    setElements((prev) =>
      prev.map((el) => {
        if (el.pageIndex === idx) return { ...el, pageIndex: nextIdx };
        if (el.pageIndex === nextIdx) return { ...el, pageIndex: idx };
        return el;
      })
    );
    if (activeIdx === idx) setActiveIdx(nextIdx);
    else if (activeIdx === nextIdx) setActiveIdx(idx);
  };

  const removePageFromOrder = async (idx: number) => {
    if (pageOrder.length <= 1) {
      error('Cannot remove last page', 'A document must contain at least one page.');
      return;
    }
    const newOrder = pageOrder.filter((_, i) => i !== idx);
    setPageOrder(newOrder);
    setElements((prev) =>
      prev
        .filter((el) => el.pageIndex !== idx)
        .map((el) => (el.pageIndex > idx ? { ...el, pageIndex: el.pageIndex - 1 } : el))
    );
    const nextActive = Math.min(activeIdx, newOrder.length - 1);
    await selectPage(nextActive, newOrder);
  };

  const getNormPoint = (e: React.PointerEvent): Point => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleStageDown = (e: React.PointerEvent) => {
    if (!stageRef.current) return;
    const pt = getNormPoint(e);

    if (tool === 'select') {
      setSelectedElId(null);
      return;
    }

    if (tool === 'text') {
      const value = prompt('Enter text to add:', 'Edited text');
      if (value) {
        const el: EditorElement = {
          id: uid('el'),
          pageIndex: activeIdx,
          type: 'text',
          x: pt.x,
          y: pt.y,
          width: 0.25,
          height: 0.04,
          text: value,
          fontSize,
          color,
        };
        setElements((prev) => [...prev, el]);
        setSelectedElId(el.id);
      }
      setTool('select');
      return;
    }

    if (tool === 'note') {
      const value = prompt('Enter annotation note:', 'Review this section');
      if (value) {
        const el: EditorElement = {
          id: uid('el'),
          pageIndex: activeIdx,
          type: 'note',
          x: pt.x,
          y: pt.y,
          width: 0.26,
          height: 0.08,
          text: value,
          color: '#eab308',
        };
        setElements((prev) => [...prev, el]);
        setSelectedElId(el.id);
      }
      setTool('select');
      return;
    }

    if (tool === 'draw') {
      setDraftEl({
        id: uid('el'),
        pageIndex: activeIdx,
        type: 'draw',
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
        color,
        strokeWidth,
        points: [pt],
      });
      return;
    }

    if (['highlight', 'rect', 'circle', 'line', 'arrow'].includes(tool)) {
      setDraftEl({
        id: uid('el'),
        pageIndex: activeIdx,
        type: tool as EditorElement['type'],
        x: pt.x,
        y: pt.y,
        width: 0,
        height: 0,
        color: tool === 'highlight' ? '#facc15' : color,
        strokeWidth,
        opacity: tool === 'highlight' ? 0.38 : 1,
      });
    }
  };

  const handleStageMove = (e: React.PointerEvent) => {
    const pt = getNormPoint(e);
    if (dragInfo) {
      setElements((prev) =>
        prev.map((el) =>
          el.id === dragInfo.id
            ? { ...el, x: Math.max(0, Math.min(0.95, pt.x - dragInfo.offX)), y: Math.max(0, Math.min(0.95, pt.y - dragInfo.offY)) }
            : el
        )
      );
      return;
    }
    if (!draftEl) return;
    if (draftEl.type === 'draw') {
      setDraftEl({ ...draftEl, points: [...(draftEl.points || []), pt] });
    } else {
      setDraftEl({ ...draftEl, width: pt.x - draftEl.x, height: pt.y - draftEl.y });
    }
  };

  const handleStageUp = () => {
    if (dragInfo) {
      setDragInfo(null);
      return;
    }
    if (!draftEl) return;
    let normalized = draftEl;
    if (['highlight', 'rect', 'circle'].includes(draftEl.type)) {
      const x = draftEl.width < 0 ? draftEl.x + draftEl.width : draftEl.x;
      const y = draftEl.height < 0 ? draftEl.y + draftEl.height : draftEl.y;
      normalized = { ...draftEl, x, y, width: Math.abs(draftEl.width), height: Math.abs(draftEl.height) };
    }
    const meaningful =
      normalized.type === 'draw'
        ? (normalized.points?.length || 0) > 1
        : Math.hypot(normalized.width, normalized.height) > 0.01;
    if (meaningful) setElements((prev) => [...prev, normalized]);
    setDraftEl(null);
  };

  const addSignature = (dataUrl: string) => {
    const el: EditorElement = {
      id: uid('el'),
      pageIndex: activeIdx,
      type: 'signature',
      x: 0.3,
      y: 0.72,
      width: 0.28,
      height: 0.1,
      dataUrl,
    };
    setElements((prev) => [...prev, el]);
    setSelectedElId(el.id);
    setTool('select');
    success('Signature placed', 'Drag your signature to position it on the page.');
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const imgFile = e.target.files?.[0];
    e.target.value = '';
    if (!imgFile) return;
    const dataUrl = await readFileAsDataUrl(imgFile);
    const el: EditorElement = {
      id: uid('el'),
      pageIndex: activeIdx,
      type: 'image',
      x: 0.25,
      y: 0.25,
      width: 0.28,
      height: 0.2,
      dataUrl,
    };
    setElements((prev) => [...prev, el]);
    setSelectedElId(el.id);
    setTool('select');
  };

  const handleExport = async (saveOnly = false) => {
    if (!file) return;
    setBusy({ open: true, title: 'Exporting edited PDF...', status: 'Embedding annotations, signatures & page order' });
    try {
      const res = await exportEditedPdf(
        file,
        pageOrder,
        elements,
        watermarkText.trim() ? { text: watermarkText.trim(), opacity: watermarkOpacity, color } : undefined
      );
      const filename = `${stripExtension(file.name)}_edited.pdf`;
      if (!saveOnly) downloadBlob(res.blob, filename);
      await saveToLibrary({
        name: filename,
        blob: res.blob,
        source: 'Document Editor',
        category: 'edited',
        pageCount: res.pageCount,
        thumbnailDataUrl: activePageImg,
      });
      success(saveOnly ? 'Saved to My Documents' : 'Edited PDF downloaded', `"${filename}" (${res.pageCount} pages).`);
    } catch (err) {
      error('Export failed', (err as Error)?.message);
    } finally {
      setBusy({ open: false, title: '', status: '' });
    }
  };

  const pageElements = [...elements.filter((el) => el.pageIndex === activeIdx), ...(draftEl ? [draftEl] : [])];

  return (
    <div>
      <ToolPageHeader
        title="Document Editor"
        description="Add text, images, digital signatures, highlights, annotations, drawings, shapes, watermarks & reorder pages."
        icon="PenTool"
        gradient="from-purple-600 to-indigo-600"
        badge="Pro"
      />

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-4">
        {!file ? (
          <div className="mx-auto max-w-4xl card p-6 sm:p-8 space-y-5">
            <FileDropzone
              files={[]}
              onFilesSelected={(f) => f[0] && loadPdfFile(f[0])}
              title="Drop a PDF to open in the Editor"
              subtitle="Sign, annotate, highlight, draw, add images & reorder pages"
            />
            <div className="text-center">
              <button onClick={createBlankPdf} className="btn-secondary text-xs">
                <FilePlus className="h-4 w-4" /> Or start with a blank A4 PDF
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top Toolbar */}
            <div className="card p-3 flex flex-wrap items-center justify-between gap-2.5 sticky top-16 z-30">
              <div className="flex flex-wrap items-center gap-1">
                {TOOL_BUTTONS.map((tb) => {
                  const Icon = tb.icon;
                  const active = tool === tb.id;
                  return (
                    <button
                      key={tb.id}
                      onClick={() => {
                        if (tb.id === 'signature') {
                          setSigOpen(true);
                        } else if (tb.id === 'image') {
                          imgInputRef.current?.click();
                        } else {
                          setTool(tb.id);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                        active ? 'bg-brand-gradient text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                      title={tb.label}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="hidden xl:inline">{tb.label}</span>
                    </button>
                  );
                })}
                <input ref={imgInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-8 w-8 rounded-lg border border-slate-200 p-0.5 cursor-pointer bg-white"
                  title="Color"
                />
                {tool === 'text' ? (
                  <input
                    type="number"
                    min={8}
                    max={72}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value) || 16)}
                    className="input w-16 py-1 px-2 text-xs"
                    title="Font size"
                  />
                ) : (
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={strokeWidth}
                    onChange={(e) => setStrokeWidth(Number(e.target.value) || 2)}
                    className="input w-14 py-1 px-2 text-xs"
                    title="Stroke width"
                  />
                )}
                {selectedElId && (
                  <button
                    onClick={() => {
                      setElements((prev) => prev.filter((e) => e.id !== selectedElId));
                      setSelectedElId(null);
                    }}
                    className="btn-ghost text-rose-600 hover:bg-rose-50 py-1.5 px-2.5 text-xs"
                    title="Delete selected item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button onClick={() => handleExport(true)} className="btn-secondary py-2 px-3 text-xs">
                  <FolderPlus className="h-4 w-4" /> Save
                </button>
                <button onClick={() => handleExport(false)} className="btn-primary py-2 px-4 text-xs">
                  <Download className="h-4 w-4" /> Export PDF
                </button>
              </div>
            </div>

            {tool === 'watermark' && (
              <div className="card p-4 flex flex-wrap items-center gap-4 bg-indigo-50/50 border-indigo-200">
                <span className="text-xs font-bold text-indigo-900">Document Watermark:</span>
                <input
                  type="text"
                  className="input max-w-xs py-1.5 text-xs bg-white"
                  placeholder="e.g. CONFIDENTIAL, DRAFT..."
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                />
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
                  Opacity
                  <input
                    type="range"
                    min={0.05}
                    max={0.7}
                    step={0.05}
                    value={watermarkOpacity}
                    onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                    className="slider w-28"
                  />
                </label>
              </div>
            )}

            {/* Main Editor Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Page Order Sidebar */}
              <div className="lg:col-span-2 card p-3 space-y-2.5 max-h-[75vh] overflow-y-auto">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Pages ({pageOrder.length})
                </p>
                {pageOrder.map((origIdx, idx) => (
                  <div
                    key={`${origIdx}-${idx}`}
                    onClick={() => selectPage(idx)}
                    className={`group rounded-xl border-2 p-1.5 cursor-pointer transition-all ${
                      activeIdx === idx ? 'border-indigo-500 bg-indigo-50/50' : 'border-slate-200 bg-white hover:border-indigo-200'
                    }`}
                  >
                    <img src={thumbs[origIdx]} alt={`Page ${idx + 1}`} className="w-full h-24 object-contain bg-white rounded-lg" />
                    <div className="mt-1 flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-bold text-slate-600">P.{idx + 1}</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            movePageOrder(idx, -1);
                          }}
                          disabled={idx === 0}
                          className="p-0.5 text-slate-400 hover:text-indigo-600 disabled:opacity-25"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            movePageOrder(idx, 1);
                          }}
                          disabled={idx === pageOrder.length - 1}
                          className="p-0.5 text-slate-400 hover:text-indigo-600 disabled:opacity-25"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removePageFromOrder(idx);
                          }}
                          className="p-0.5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Interactive Canvas */}
              <div className="lg:col-span-10 card p-4 sm:p-6 bg-slate-100/80 flex justify-center overflow-auto max-h-[78vh]">
                <div
                  ref={stageRef}
                  onPointerDown={handleStageDown}
                  onPointerMove={handleStageMove}
                  onPointerUp={handleStageUp}
                  onPointerLeave={handleStageUp}
                  className={`relative inline-block bg-white shadow-xl select-none touch-none ${
                    tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
                  }`}
                >
                  <img
                    src={activePageImg}
                    alt="Active PDF page"
                    draggable={false}
                    className="block max-w-full w-[760px] h-auto"
                  />

                  {/* Optional live watermark preview */}
                  {watermarkText.trim() && (
                    <div
                      className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
                      style={{ opacity: watermarkOpacity }}
                    >
                      <span
                        className="font-display text-5xl font-extrabold -rotate-[35deg] whitespace-nowrap"
                        style={{ color }}
                      >
                        {watermarkText}
                      </span>
                    </div>
                  )}

                  {/* SVG shapes & freehand */}
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                    {pageElements.map((el) => {
                      if (el.type === 'highlight') {
                        return (
                          <rect
                            key={el.id}
                            x={el.x * 100}
                            y={el.y * 100}
                            width={el.width * 100}
                            height={el.height * 100}
                            fill={el.color || '#facc15'}
                            opacity={el.opacity ?? 0.35}
                          />
                        );
                      }
                      if (el.type === 'rect') {
                        return (
                          <rect
                            key={el.id}
                            x={el.x * 100}
                            y={el.y * 100}
                            width={el.width * 100}
                            height={el.height * 100}
                            fill="none"
                            stroke={el.color}
                            strokeWidth={(el.strokeWidth || 2) * 0.18}
                          />
                        );
                      }
                      if (el.type === 'circle') {
                        return (
                          <ellipse
                            key={el.id}
                            cx={(el.x + el.width / 2) * 100}
                            cy={(el.y + el.height / 2) * 100}
                            rx={Math.abs(el.width * 50)}
                            ry={Math.abs(el.height * 50)}
                            fill="none"
                            stroke={el.color}
                            strokeWidth={(el.strokeWidth || 2) * 0.18}
                          />
                        );
                      }
                      if (el.type === 'line' || el.type === 'arrow') {
                        const x1 = el.x * 100;
                        const y1 = el.y * 100;
                        const x2 = (el.x + el.width) * 100;
                        const y2 = (el.y + el.height) * 100;
                        const ang = Math.atan2(y2 - y1, x2 - x1);
                        const len = 2.2;
                        const ax1 = x2 - len * Math.cos(ang - 0.5);
                        const ay1 = y2 - len * Math.sin(ang - 0.5);
                        const ax2 = x2 - len * Math.cos(ang + 0.5);
                        const ay2 = y2 - len * Math.sin(ang + 0.5);
                        return (
                          <g key={el.id}>
                            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={el.color} strokeWidth={(el.strokeWidth || 2) * 0.18} />
                            {el.type === 'arrow' && (
                              <g>
                                <line x1={x2} y1={y2} x2={ax1} y2={ay1} stroke={el.color} strokeWidth={(el.strokeWidth || 2) * 0.18} strokeLinecap="round" />
                                <line x1={x2} y1={y2} x2={ax2} y2={ay2} stroke={el.color} strokeWidth={(el.strokeWidth || 2) * 0.18} strokeLinecap="round" />
                              </g>
                            )}
                          </g>
                        );
                      }
                      if (el.type === 'draw' && el.points) {
                        return (
                          <polyline
                            key={el.id}
                            fill="none"
                            stroke={el.color}
                            strokeWidth={(el.strokeWidth || 2) * 0.18}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={el.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                          />
                        );
                      }
                      return null;
                    })}
                  </svg>

                  {/* Draggable DOM elements (text, notes, images, signatures) */}
                  {pageElements
                    .filter((el) => ['text', 'note', 'image', 'signature'].includes(el.type))
                    .map((el) => {
                      const isSel = selectedElId === el.id;
                      return (
                        <div
                          key={el.id}
                          onPointerDown={(e) => {
                            if (tool !== 'select') return;
                            e.stopPropagation();
                            const pt = getNormPoint(e);
                            setSelectedElId(el.id);
                            setDragInfo({ id: el.id, offX: pt.x - el.x, offY: pt.y - el.y });
                          }}
                          style={{
                            left: `${el.x * 100}%`,
                            top: `${el.y * 100}%`,
                            width: el.type === 'text' ? 'auto' : `${el.width * 100}%`,
                            height: el.type === 'text' ? 'auto' : `${el.height * 100}%`,
                          }}
                          className={`absolute ${tool === 'select' ? 'cursor-move' : 'pointer-events-none'} ${
                            isSel ? 'ring-2 ring-indigo-500 ring-offset-1 rounded' : ''
                          }`}
                        >
                          {el.type === 'text' && (
                            <span
                              style={{ color: el.color, fontSize: `${Math.max(10, (el.fontSize || 16) * 0.95)}px` }}
                              className="whitespace-nowrap font-medium leading-none"
                            >
                              {el.text}
                            </span>
                          )}
                          {el.type === 'note' && (
                            <div className="h-full w-full rounded-lg border border-amber-400 bg-amber-100/95 p-2 text-[11px] text-amber-950 shadow-sm overflow-hidden">
                              {el.text}
                            </div>
                          )}
                          {(el.type === 'image' || el.type === 'signature') && el.dataUrl && (
                            <img src={el.dataUrl} alt={el.type} draggable={false} className="h-full w-full object-contain" />
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <SignaturePadModal open={sigOpen} onClose={() => setSigOpen(false)} onSave={addSignature} />
      <ProcessingModal open={busy.open} title={busy.title} status={busy.status} />
    </div>
  );
};
