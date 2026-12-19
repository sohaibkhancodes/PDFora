import React, { useState } from 'react';
import { Stamp } from 'lucide-react';
import { ToolPageHeader } from '../../components/ToolPageHeader';
import { FileDropzone } from '../../components/FileDropzone';
import { ProcessingModal } from '../../components/ProcessingModal';
import { ResultCard } from '../../components/ResultCard';
import { useToast } from '../../context/ToastContext';
import { watermarkPdf } from '../../lib/pdfTools';
import { readFileAsDataUrl, stripExtension } from '../../lib/utils';

export const WatermarkPdfPage: React.FC = () => {
  const { error, success } = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [type, setType] = useState<'text' | 'image'>('text');
  const [text, setText] = useState('CONFIDENTIAL');
  const [fontSize, setFontSize] = useState(48);
  const [color, setColor] = useState('#4f46e5');
  const [opacity, setOpacity] = useState(0.28);
  const [angle, setAngle] = useState(-40);
  const [position, setPosition] = useState<'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'tile'>('center');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [imageScale, setImageScale] = useState(0.35);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; pageCount: number } | null>(null);

  const handleApply = async () => {
    if (!files[0]) return;
    if (type === 'image' && !imageDataUrl) {
      error('Upload watermark image', 'Select a PNG or JPG logo image to stamp.');
      return;
    }
    setBusy(true);
    try {
      const res = await watermarkPdf(files[0], {
        type,
        text,
        fontSize,
        color,
        opacity,
        rotation: angle,
        position,
        imageDataUrl,
        imageScale,
      });
      setResult(res);
      success('Watermark applied', `Stamped across ${res.pageCount} page(s).`);
    } catch (err) {
      error('Watermark failed', (err as Error)?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <ToolPageHeader
        title="Add Watermark"
        description="Stamp text or logo image watermarks across every page with full opacity, angle, and placement control."
        icon="Stamp"
        gradient="from-indigo-500 to-violet-600"
      />
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {result ? (
          <ResultCard
            blob={result.blob}
            filename={`${stripExtension(files[0]?.name || 'document')}_watermarked.pdf`}
            source="Add Watermark"
            pageCount={result.pageCount}
            onReset={() => {
              setResult(null);
              setFiles([]);
            }}
          />
        ) : (
          <div className="card p-6 sm:p-8 space-y-6">
            <FileDropzone
              files={files}
              onFilesSelected={setFiles}
              onRemoveFile={() => setFiles([])}
              title="Drop a PDF to add a watermark"
            />
            {files[0] && (
              <div className="space-y-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200">
                  <button
                    onClick={() => setType('text')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                      type === 'text' ? 'bg-indigo-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Text Watermark
                  </button>
                  <button
                    onClick={() => setType('image')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                      type === 'image' ? 'bg-indigo-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Image / Logo
                  </button>
                </div>

                {type === 'text' ? (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Watermark Text</label>
                      <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Font Size ({fontSize}pt)</label>
                      <input type="range" min={16} max={96} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="slider w-full" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Color</label>
                      <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 w-full rounded-xl border border-slate-200 p-1 cursor-pointer bg-white" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Position</label>
                      <select
                        className="input py-2 text-xs"
                        value={position}
                        onChange={(e) => setPosition(e.target.value as typeof position)}
                      >
                        <option value="center">Center</option>
                        <option value="tile">Tiled Pattern</option>
                        <option value="top-left">Top Left</option>
                        <option value="top-right">Top Right</option>
                        <option value="bottom-left">Bottom Left</option>
                        <option value="bottom-right">Bottom Right</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) setImageDataUrl(await readFileAsDataUrl(f));
                      }}
                      className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
                    />
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Scale ({Math.round(imageScale * 100)}%)</label>
                      <input type="range" min={0.1} max={1} step={0.05} value={imageScale} onChange={(e) => setImageScale(Number(e.target.value))} className="slider w-full" />
                    </div>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Opacity ({Math.round(opacity * 100)}%)</label>
                    <input type="range" min={0.05} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="slider w-full" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Rotation ({angle}°)</label>
                    <input type="range" min={-90} max={90} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="slider w-full" />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button onClick={handleApply} className="btn-primary px-8">
                    <Stamp className="h-4 w-4" /> Apply Watermark
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ProcessingModal open={busy} title="Adding watermark..." />
    </div>
  );
};
