import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Crop,
  Sparkles,
  RotateCw,
  Trash2,
  Download,
  FilePlus,
  BookOpen,
  CreditCard,
  Receipt,
  FileText,
  BookMarked,
  SwitchCamera,
  X,
  Check,
  Maximize2,
  SlidersHorizontal,
  ArrowLeft,
  ArrowRight,
  FolderPlus,
  Smartphone,
  Copy,
  ShieldAlert,
  Zap,
  ZapOff,
  Share2,
  RefreshCw,
} from 'lucide-react';
import { ToolPageHeader } from '../components/ToolPageHeader';
import { ProcessingModal } from '../components/ProcessingModal';
import { useToast } from '../context/ToastContext';
import { useDashboard } from '../context/DashboardContext';
import type { Point, ResizePreset, ScanFilter, ScanMode, ScannedPage } from '../types';
import {
  applyPerspectiveCrop,
  combineIdCardSides,
  defaultQuad,
  detectDocumentEdgesDetailed,
  processScanImage,
  splitBookSpread,
} from '../lib/imageProcessing';
import { imagesToPdf } from '../lib/pdfTools';
import { isMobilePhone, isSecureCameraContext } from '../lib/device';
import { downloadBlob, readFileAsDataUrl, shareDocument, uid } from '../lib/utils';

const SCAN_MODES: { id: ScanMode; label: string; icon: React.ComponentType<{ className?: string }>; hint: string }[] = [
  { id: 'document', label: 'Document', icon: FileText, hint: 'A4/Letter papers, notes & contracts' },
  { id: 'id-card', label: 'ID Card', icon: CreditCard, hint: 'Scan front & back, combine on 1 page' },
  { id: 'passport', label: 'Passport', icon: BookMarked, hint: 'Enhanced photo & MRZ readability' },
  { id: 'receipt', label: 'Receipt', icon: Receipt, hint: 'High-contrast thermal receipt mode' },
  { id: 'book', label: 'Book', icon: BookOpen, hint: 'Split two-page spreads cleanly' },
];

const FILTERS: { id: ScanFilter; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'magic', label: 'Magic Color' },
  { id: 'grayscale', label: 'Grayscale' },
  { id: 'bw', label: 'B&W' },
  { id: 'high-contrast', label: 'High Contrast' },
];

export const ScannerPage: React.FC = () => {
  const { success, error, info } = useToast();
  const { saveToLibrary } = useDashboard();

  const [mode, setMode] = useState<ScanMode>('document');
  const [docName, setDocName] = useState(`PDFora_Scan_${new Date().toISOString().slice(0, 10)}`);
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [step, setStep] = useState<'enhance' | 'crop'>('crop');
  const [processing, setProcessing] = useState<{ open: boolean; title: string; status: string }>({
    open: false,
    title: '',
    status: '',
  });

  // Camera state — STRICTLY mobile rear camera only, POST-CAPTURE edge detection only (no continuous live loop)
  const isMobile = isMobilePhone();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const renderVersionRef = useRef(0);

  // Manual crop dragging
  const cropBoxRef = useRef<HTMLDivElement>(null);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);

  const activePage = pages.find((p) => p.id === activeId) || null;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
    setTorchOn(false);
    setTorchSupported(false);
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = async (facing: 'environment' | 'user' = 'environment') => {
    // Hard guard: never request laptop or desktop webcam access
    if (!isMobilePhone()) {
      info(
        'Mobile Camera Only',
        'Live document camera scanning is enabled exclusively on Android & iPhone browsers. Desktop webcams are not requested.'
      );
      return;
    }

    if (!isSecureCameraContext()) {
      error(
        'HTTPS Required for Camera',
        'Android and iPhone browsers require HTTPS to access the rear camera. You can still use the native camera button below.'
      );
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      error(
        'Camera API unavailable',
        'Your mobile browser does not support live camera streaming. Use the "Native Camera" button below.'
      );
      return;
    }

    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
        setTorchSupported(Boolean(caps.torch));
      } else {
        setTorchSupported(false);
      }
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => setCameraReady(true);
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch (err) {
      const name = (err as DOMException)?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        error(
          'Camera permission denied',
          'Please allow camera access in your Android/iPhone browser settings and try again.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        error('No rear camera found', 'No compatible mobile camera was detected on this device.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        error('Camera in use', 'Close any other app currently using your camera and try again.');
      } else {
        error('Camera unavailable', 'Could not start the mobile rear camera. Try uploading a photo instead.');
      }
      console.error(err);
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      info('Flash unavailable', 'Your device camera does not allow toggling flash in the browser.');
    }
  };

  const addRawImage = async (dataUrl: string, label?: string) => {
    setProcessing({ open: true, title: 'Analyzing captured photo...', status: 'Detecting 4 document corners & removing background' });
    try {
      const defaultFilter: ScanFilter = mode === 'receipt' ? 'bw' : 'magic';
      const defaultContrast = mode === 'receipt' ? 20 : 8;
      const detection = await detectDocumentEdgesDetailed(dataUrl);
      const cropped = await applyPerspectiveCrop(dataUrl, detection.quad, mode);
      const processed = await processScanImage(cropped, {
        filter: defaultFilter,
        brightness: 0,
        contrast: defaultContrast,
        sharpness: 18,
        rotation: 0,
        resizePreset: mode === 'id-card' ? 'id-card' : mode === 'receipt' ? 'receipt' : 'original',
      });

      const newPage: ScannedPage = {
        id: uid('scan'),
        originalDataUrl: dataUrl,
        croppedDataUrl: cropped,
        processedDataUrl: processed,
        quad: detection.quad,
        mode,
        filter: defaultFilter,
        brightness: 0,
        contrast: defaultContrast,
        sharpness: 18,
        rotation: 0,
        resizePreset: mode === 'id-card' ? 'id-card' : mode === 'receipt' ? 'receipt' : 'original',
        label,
        createdAt: Date.now(),
      };
      setPages((prev) => [...prev, newPage]);
      setActiveId(newPage.id);

      // CamScanner workflow: show adjustable 4-corner preview right after capture!
      setStep('crop');
      success(
        detection.detected
          ? `Corners detected (${Math.round(detection.confidence * 100)}%)`
          : 'Photo captured',
        'Adjust corners if needed, or click Accept & Enhance. You can also Retake.'
      );
    } catch (err) {
      error('Scan failed', (err as Error)?.message || 'Could not process image.');
    } finally {
      setProcessing({ open: false, title: '', status: '' });
    }
  };

  const captureFromCamera = useCallback(async () => {
    if (!videoRef.current) return;
    const v = videoRef.current;
    if (!v.videoWidth || !v.videoHeight) {
      info('Camera warming up', 'Wait a moment for the video preview to appear before capturing.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')!.drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    stopCamera();
    await addRawImage(dataUrl);
  }, [info, stopCamera]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files) {
      const dataUrl = await readFileAsDataUrl(file);
      await addRawImage(dataUrl, file.name);
    }
  };

  // Re-run filter/adjustment pipeline when user changes sliders/filters (race-safe)
  const updateActivePage = async (patch: Partial<ScannedPage>, reprocess = true) => {
    if (!activePage) return;
    const updated: ScannedPage = { ...activePage, ...patch };
    setPages((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (!reprocess) return;
    const version = ++renderVersionRef.current;
    const processed = await processScanImage(updated.croppedDataUrl, {
      filter: updated.filter,
      brightness: updated.brightness,
      contrast: updated.contrast,
      sharpness: updated.sharpness,
      rotation: updated.rotation,
      resizePreset: updated.resizePreset,
      customWidth: updated.customWidth,
      customHeight: updated.customHeight,
    });
    if (version !== renderVersionRef.current) return;
    setPages((prev) => prev.map((p) => (p.id === updated.id ? { ...p, processedDataUrl: processed } : p)));
  };

  const applyManualCrop = async () => {
    if (!activePage) return;
    setProcessing({ open: true, title: 'Applying perspective correction...', status: 'Warping quadrilateral to flat page' });
    try {
      const cropped = await applyPerspectiveCrop(activePage.originalDataUrl, activePage.quad, activePage.mode);
      const processed = await processScanImage(cropped, {
        filter: activePage.filter,
        brightness: activePage.brightness,
        contrast: activePage.contrast,
        sharpness: activePage.sharpness,
        rotation: activePage.rotation,
        resizePreset: activePage.resizePreset,
        customWidth: activePage.customWidth,
        customHeight: activePage.customHeight,
      });
      setPages((prev) =>
        prev.map((p) => (p.id === activePage.id ? { ...p, croppedDataUrl: cropped, processedDataUrl: processed } : p))
      );
      setStep('enhance');
      success('Perspective corrected', 'Document flattened and enhanced.');
    } finally {
      setProcessing({ open: false, title: '', status: '' });
    }
  };

  const autoDetectActive = async () => {
    if (!activePage) return;
    const res = await detectDocumentEdgesDetailed(activePage.originalDataUrl);
    setPages((prev) => prev.map((p) => (p.id === activePage.id ? { ...p, quad: res.quad } : p)));
    if (res.detected) {
      info('Corners updated', `Detected document boundaries (${Math.round(res.confidence * 100)}% confidence).`);
    } else {
      info('Low confidence', res.guidance);
    }
  };

  const resetQuadFull = () => {
    if (!activePage) return;
    const q: [Point, Point, Point, Point] = [
      { x: 0.01, y: 0.01 },
      { x: 0.99, y: 0.01 },
      { x: 0.99, y: 0.99 },
      { x: 0.01, y: 0.99 },
    ];
    setPages((prev) => prev.map((p) => (p.id === activePage.id ? { ...p, quad: q } : p)));
  };

  const handleBookSplit = async () => {
    if (!activePage) return;
    setProcessing({ open: true, title: 'Splitting book spread...', status: 'Separating left and right pages' });
    try {
      const [leftUrl, rightUrl] = await splitBookSpread(activePage.processedDataUrl);
      const leftPage: ScannedPage = {
        ...activePage,
        id: uid('scan'),
        originalDataUrl: leftUrl,
        croppedDataUrl: leftUrl,
        processedDataUrl: leftUrl,
        quad: defaultQuad(),
        label: 'Left Page',
      };
      const rightPage: ScannedPage = {
        ...activePage,
        id: uid('scan'),
        originalDataUrl: rightUrl,
        croppedDataUrl: rightUrl,
        processedDataUrl: rightUrl,
        quad: defaultQuad(),
        label: 'Right Page',
      };
      setPages((prev) => {
        const idx = prev.findIndex((p) => p.id === activePage.id);
        const copy = [...prev];
        copy.splice(idx, 1, leftPage, rightPage);
        return copy;
      });
      setActiveId(leftPage.id);
      success('Book spread split', 'Created separate Left & Right pages.');
    } finally {
      setProcessing({ open: false, title: '', status: '' });
    }
  };

  const handleCombineIdCards = async () => {
    if (pages.length < 2) {
      info('Need 2 pages', 'Scan both Front and Back sides of your ID card first.');
      return;
    }
    setProcessing({ open: true, title: 'Combining ID card sides...', status: 'Placing front & back onto one A4 sheet' });
    try {
      const combined = await combineIdCardSides(pages[0].processedDataUrl, pages[1].processedDataUrl);
      const combinedPage: ScannedPage = {
        id: uid('scan'),
        originalDataUrl: combined,
        croppedDataUrl: combined,
        processedDataUrl: combined,
        quad: defaultQuad(),
        mode: 'id-card',
        filter: 'original',
        brightness: 0,
        contrast: 0,
        sharpness: 0,
        rotation: 0,
        resizePreset: 'a4',
        label: 'ID Card (Front & Back)',
        createdAt: Date.now(),
      };
      setPages((prev) => [...prev, combinedPage]);
      setActiveId(combinedPage.id);
      success('ID card combined', 'Front and back placed neatly on one A4 page.');
    } finally {
      setProcessing({ open: false, title: '', status: '' });
    }
  };

  const movePage = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
      return copy;
    });
  };

  const deletePage = (id: string) => {
    setPages((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activeId === id) setActiveId(next[0]?.id || null);
      return next;
    });
  };

  const exportPdf = async (saveToDashboardOnly = false, doShare = false) => {
    if (pages.length === 0) return;
    setProcessing({ open: true, title: 'Generating multi-page PDF...', status: `Combining ${pages.length} scanned page(s)` });
    try {
      const { blob, pageCount } = await imagesToPdf(
        pages.map((p) => ({ dataUrl: p.processedDataUrl })),
        { pageSize: 'a4', orientation: 'auto', margin: 16 }
      );
      const safeName = (docName.trim() || `PDFora_Scan_${new Date().toISOString().slice(0, 10)}`).replace(/\.pdf$/i, '');
      const filename = `${safeName}.pdf`;
      if (doShare) {
        const res = await shareDocument(blob, filename);
        if (res === 'copied') info('Copied details', 'File info copied — download PDF to share it.');
        else if (res === 'unsupported') info('Download ready', 'Click Export PDF to download and share.');
        return;
      }
      if (!saveToDashboardOnly) downloadBlob(blob, filename);
      await saveToLibrary({
        name: filename,
        blob,
        source: 'Document Scanner',
        category: 'scan',
        pageCount,
        thumbnailDataUrl: pages[0].processedDataUrl,
      });
      success(
        saveToDashboardOnly ? 'Saved to Scan History' : 'PDF downloaded & saved',
        `"${filename}" (${pageCount} pages).`
      );
    } catch (err) {
      error('Export failed', (err as Error)?.message || 'Could not export PDF.');
    } finally {
      setProcessing({ open: false, title: '', status: '' });
    }
  };

  const downloadCurrentJpg = () => {
    if (!activePage) return;
    const link = document.createElement('a');
    link.href = activePage.processedDataUrl;
    link.download = `PDFora_Scan_Page_${pages.findIndex((p) => p.id === activePage.id) + 1}.jpg`;
    link.click();
  };

  // Drag corner handler
  const onCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingCorner === null || !cropBoxRef.current || !activePage) return;
    const rect = cropBoxRef.current.getBoundingClientRect();
    const x = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    const nextQuad = [...activePage.quad] as [Point, Point, Point, Point];
    nextQuad[draggingCorner] = { x, y };
    setPages((prev) => prev.map((p) => (p.id === activePage.id ? { ...p, quad: nextQuad } : p)));
  };

  return (
    <div>
      <ToolPageHeader
        title="Document Scanner"
        description="Camera-based scanning with auto edge detection, manual perspective crop, Magic Color enhancement, ID card/book modes & multi-page PDF export."
        icon="ScanLine"
        gradient="from-blue-600 to-indigo-600"
        badge="Popular"
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {/* Scan Modes */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {SCAN_MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-indigo-500 bg-gradient-to-br from-blue-50 to-purple-50 shadow-soft'
                    : 'border-slate-200 bg-white hover:border-indigo-200'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'text-indigo-600' : 'text-slate-400'}`} />
                <span className={`text-xs font-bold ${active ? 'text-indigo-900' : 'text-slate-800'}`}>{m.label}</span>
                <span className="text-[11px] leading-tight text-slate-500 hidden sm:block">{m.hint}</span>
              </button>
            );
          })}
        </div>

        {/* Mobile Camera Notice (shown on desktop/laptop — webcam is never requested) */}
        {!isMobile && (
          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-blue-50 via-indigo-50 to-purple-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-sm">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Live Camera Scanning is Mobile-Only</p>
                <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                  To protect your privacy and deliver crisp scans, PDFora only opens the rear camera on <b>Android</b>{' '}
                  and <b>iPhone</b> browsers and never requests your laptop or desktop webcam. You can still upload
                  photos below to crop, enhance, and convert to PDF.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  success('Link copied', 'Open this URL on your Android or iPhone to use the rear camera scanner.');
                } catch {
                  info('Scanner URL', window.location.href);
                }
              }}
              className="btn-secondary shrink-0 text-xs"
            >
              <Copy className="h-4 w-4" />
              Copy Mobile Link
            </button>
          </div>
        )}

        {/* Capture Controls Bar */}
        <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {isMobile && (
              <>
                <button onClick={() => startCamera('environment')} className="btn-primary">
                  <Camera className="h-4 w-4" />
                  Open Rear Camera
                </button>
                <label className="btn-secondary cursor-pointer">
                  <Smartphone className="h-4 w-4 text-indigo-600" />
                  Native Camera
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </label>
              </>
            )}
            <label className={`${isMobile ? 'btn-secondary' : 'btn-primary'} cursor-pointer`}>
              <Upload className="h-4 w-4" />
              Upload Photo(s)
              <input type="file" accept="image/*" multiple className="hidden" onChange={handleFileUpload} />
            </label>
            {mode === 'id-card' && pages.length >= 2 && (
              <button onClick={handleCombineIdCards} className="btn-secondary text-indigo-700 border-indigo-200">
                <CreditCard className="h-4 w-4" />
                Combine Front &amp; Back
              </button>
            )}
            {mode === 'book' && activePage && (
              <button onClick={handleBookSplit} className="btn-secondary text-purple-700 border-purple-200">
                <BookOpen className="h-4 w-4" />
                Split 2-Page Spread
              </button>
            )}
          </div>

          {pages.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                placeholder="Document name"
                className="input w-44 py-1.5 text-xs"
                aria-label="Scanned document name"
              />
              <button onClick={() => exportPdf(true)} className="btn-secondary text-xs py-2 px-3">
                <FolderPlus className="h-4 w-4" />
                Save
              </button>
              <button onClick={() => exportPdf(false, true)} className="btn-secondary text-xs py-2 px-3">
                <Share2 className="h-4 w-4" />
                Share
              </button>
              <button onClick={() => exportPdf(false)} className="btn-primary text-xs py-2 px-3.5">
                <Download className="h-4 w-4" />
                Export PDF ({pages.length})
              </button>
            </div>
          )}
        </div>

        {/* Empty State */}
        {pages.length === 0 && (
          <div className="card border-2 border-dashed border-indigo-200 bg-gradient-to-br from-blue-50/40 via-white to-purple-50/40 p-12 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-gradient text-white shadow-soft">
              <Camera className="h-8 w-8" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-900">Start scanning your documents</h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              Use your device camera for live document scanning or upload existing photos of papers, ID cards,
              passports, receipts, or book pages.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {isMobile ? (
                <button onClick={() => startCamera('environment')} className="btn-primary">
                  <Camera className="h-4 w-4" /> Start Rear Camera Scan
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-medium text-amber-800">
                  <ShieldAlert className="h-4 w-4" />
                  Desktop webcam disabled — use mobile browser or upload an image
                </div>
              )}
              <label className={`${isMobile ? 'btn-secondary' : 'btn-primary'} cursor-pointer`}>
                <Upload className="h-4 w-4" /> Upload Image
                <input type="file" accept="image/*" multiple className="hidden" onChange={handleFileUpload} />
              </label>
            </div>
          </div>
        )}

        {/* Main Workspace */}
        {activePage && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Preview / Crop Canvas */}
            <div className="lg:col-span-8 card p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  <button
                    onClick={() => setStep('enhance')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      step === 'enhance' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Enhance Preview
                  </button>
                  <button
                    onClick={() => setStep('crop')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      step === 'crop' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <Crop className="h-3.5 w-3.5" /> Crop &amp; Perspective
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {step === 'crop' ? (
                    <>
                      {isMobile && (
                        <button
                          onClick={() => {
                            deletePage(activePage.id);
                            startCamera('environment');
                          }}
                          className="btn-ghost py-1.5 px-2.5 text-xs text-rose-600 hover:bg-rose-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Retake
                        </button>
                      )}
                      <button onClick={autoDetectActive} className="btn-secondary py-1.5 px-3 text-xs">
                        Auto Detect
                      </button>
                      <button onClick={resetQuadFull} className="btn-ghost py-1.5 px-2.5 text-xs">
                        <Maximize2 className="h-3.5 w-3.5" /> Full
                      </button>
                      <button onClick={applyManualCrop} className="btn-primary py-1.5 px-3 text-xs">
                        <Check className="h-3.5 w-3.5" /> Accept &amp; Enhance
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setStep('crop')} className="btn-secondary py-1.5 px-3 text-xs">
                        <Crop className="h-3.5 w-3.5" /> Edit Corners
                      </button>
                      <button
                        onClick={() => updateActivePage({ rotation: (activePage.rotation + 90) % 360 })}
                        className="btn-secondary py-1.5 px-3 text-xs"
                      >
                        <RotateCw className="h-3.5 w-3.5" /> Rotate
                      </button>
                      <button onClick={downloadCurrentJpg} className="btn-secondary py-1.5 px-3 text-xs">
                        <Download className="h-3.5 w-3.5" /> JPG
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex min-h-[380px] items-center justify-center rounded-2xl bg-slate-900/5 p-3 sm:p-5 overflow-hidden">
                {step === 'enhance' ? (
                  <img
                    src={activePage.processedDataUrl}
                    alt="Enhanced scanned page"
                    className="max-h-[540px] w-auto rounded-lg shadow-lg border border-slate-200 bg-white"
                  />
                ) : (
                  <div
                    ref={cropBoxRef}
                    onPointerMove={onCropPointerMove}
                    onPointerUp={() => setDraggingCorner(null)}
                    onPointerLeave={() => setDraggingCorner(null)}
                    className="relative inline-block touch-none select-none"
                  >
                    <img
                      src={activePage.originalDataUrl}
                      alt="Original for cropping"
                      draggable={false}
                      className="block max-h-[520px] w-auto rounded-lg shadow-lg"
                    />
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <polygon
                        points={activePage.quad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                        fill="rgba(99,102,241,0.16)"
                        stroke="#4f46e5"
                        strokeWidth="0.7"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                    {activePage.quad.map((pt, i) => (
                      <button
                        key={i}
                        type="button"
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDraggingCorner(i);
                        }}
                        style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 h-6 w-6 rounded-full border-[3px] border-white bg-indigo-600 shadow-lg cursor-grab active:cursor-grabbing hover:scale-110 transition-transform"
                        aria-label={`Corner handle ${i + 1}`}
                      />
                    ))}
                  </div>
                )}
              </div>
              {step === 'crop' && (
                <p className="text-center text-xs text-slate-500">
                  Drag any of the 4 blue corner handles to match your document edges, then click <b>Apply Crop</b>.
                </p>
              )}
            </div>

            {/* Right Enhancement Controls */}
            <div className="lg:col-span-4 space-y-5">
              <div className="card p-5 space-y-5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                  Enhancement &amp; Filters
                </div>

                {/* Filters */}
                <div className="grid grid-cols-2 gap-2">
                  {FILTERS.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => updateActivePage({ filter: f.id })}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                        activePage.filter === f.id
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Sliders */}
                <div className="space-y-4">
                  <div>
                    <div className="mb-1.5 flex justify-between text-xs font-medium text-slate-600">
                      <span>Brightness</span>
                      <span className="font-semibold text-indigo-600">{activePage.brightness}</span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={activePage.brightness}
                      onChange={(e) => updateActivePage({ brightness: Number(e.target.value) })}
                      className="slider w-full"
                    />
                  </div>
                  <div>
                    <div className="mb-1.5 flex justify-between text-xs font-medium text-slate-600">
                      <span>Contrast</span>
                      <span className="font-semibold text-indigo-600">{activePage.contrast}</span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={activePage.contrast}
                      onChange={(e) => updateActivePage({ contrast: Number(e.target.value) })}
                      className="slider w-full"
                    />
                  </div>
                  <div>
                    <div className="mb-1.5 flex justify-between text-xs font-medium text-slate-600">
                      <span>Sharpness</span>
                      <span className="font-semibold text-indigo-600">{activePage.sharpness}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={activePage.sharpness}
                      onChange={(e) => updateActivePage({ sharpness: Number(e.target.value) })}
                      className="slider w-full"
                    />
                  </div>
                </div>

                {/* Resize Preset */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Page Resize</label>
                  <select
                    className="input text-xs py-2"
                    value={activePage.resizePreset}
                    onChange={(e) => updateActivePage({ resizePreset: e.target.value as ResizePreset })}
                  >
                    <option value="original">Original Dimensions</option>
                    <option value="a4">A4 (1240 × 1754)</option>
                    <option value="letter">US Letter (1275 × 1650)</option>
                    <option value="id-card">ID Card (1012 × 638)</option>
                    <option value="receipt">Receipt (800px width)</option>
                    <option value="custom">Custom Size</option>
                  </select>
                  {activePage.resizePreset === 'custom' && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        className="input py-1.5 text-xs"
                        placeholder="Width px"
                        value={activePage.customWidth || 1200}
                        onChange={(e) => updateActivePage({ customWidth: Number(e.target.value) })}
                      />
                      <input
                        type="number"
                        className="input py-1.5 text-xs"
                        placeholder="Height px"
                        value={activePage.customHeight || 1600}
                        onChange={(e) => updateActivePage({ customHeight: Number(e.target.value) })}
                      />
                    </div>
                  )}
                </div>

                <button
                  onClick={() =>
                    updateActivePage({
                      filter: 'magic',
                      brightness: 0,
                      contrast: 8,
                      sharpness: 18,
                      rotation: 0,
                      resizePreset: 'original',
                    })
                  }
                  className="btn-ghost w-full text-xs border border-slate-200"
                >
                  Reset Adjustments
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Multi-page Tray */}
        {pages.length > 0 && (
          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Scanned Pages ({pages.length})
              </p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800">
                <FilePlus className="h-4 w-4" /> Add Another Page
                <input type="file" accept="image/*" multiple className="hidden" onChange={handleFileUpload} />
              </label>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {pages.map((p, idx) => (
                <div
                  key={p.id}
                  onClick={() => setActiveId(p.id)}
                  className={`group relative shrink-0 w-28 cursor-pointer rounded-xl border-2 p-1.5 transition-all ${
                    activeId === p.id ? 'border-indigo-500 bg-indigo-50/50 shadow-soft' : 'border-slate-200 bg-white'
                  }`}
                >
                  <img
                    src={p.processedDataUrl}
                    alt={`Scan ${idx + 1}`}
                    className="h-32 w-full rounded-lg object-cover bg-slate-100"
                  />
                  <div className="mt-1.5 flex items-center justify-between px-0.5">
                    <span className="text-[11px] font-bold text-slate-700">#{idx + 1}</span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          movePage(idx, -1);
                        }}
                        disabled={idx === 0}
                        className="rounded p-0.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30"
                      >
                        <ArrowLeft className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          movePage(idx, 1);
                        }}
                        disabled={idx === pages.length - 1}
                        className="rounded p-0.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30"
                      >
                        <ArrowRight className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deletePage(p.id);
                        }}
                        className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Clean Post-Capture Mobile Camera Modal (NO continuous live edge detection) */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-950">
          <div className="flex items-center justify-between px-4 py-3 text-white">
            <span className="text-sm font-bold">
              Scan {SCAN_MODES.find((m) => m.id === mode)?.label}
            </span>
            <div className="flex items-center gap-2">
              {torchSupported && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  className={`rounded-xl p-2 transition-colors ${
                    torchOn ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                  aria-label={torchOn ? 'Turn flash off' : 'Turn flash on'}
                >
                  {torchOn ? <Zap className="h-5 w-5" /> : <ZapOff className="h-5 w-5" />}
                </button>
              )}
              <button
                onClick={() => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  startCamera(next);
                }}
                className="rounded-xl bg-white/10 p-2 hover:bg-white/20"
                aria-label="Switch camera"
              >
                <SwitchCamera className="h-5 w-5" />
              </button>
              <button onClick={stopCamera} className="rounded-xl bg-white/10 p-2 hover:bg-white/20" aria-label="Close camera">
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="relative flex-1 flex items-center justify-center overflow-hidden">
            <video ref={videoRef} playsInline autoPlay muted className="h-full w-full object-contain" />
            {/* Simple static framing guide — edges are detected AFTER pressing capture */}
            <div className="pointer-events-none absolute inset-7 sm:inset-14 rounded-2xl border-2 border-dashed border-white/60 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
            <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/75 px-4 py-1.5 text-xs font-medium text-white backdrop-blur-md">
              Align document inside the frame &amp; tap capture
            </div>
          </div>

          <div className="flex items-center justify-center gap-6 bg-slate-950 py-6 px-4">
            <button
              onClick={captureFromCamera}
              disabled={!cameraReady}
              className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-brand-gradient shadow-glow active:scale-95 transition-transform disabled:opacity-50"
              aria-label="Capture document photo"
            >
              <Camera className="h-8 w-8 text-white" />
            </button>
          </div>
        </div>
      )}

      <ProcessingModal open={processing.open} title={processing.title} status={processing.status} />
    </div>
  );
};
