import React, { useEffect, useRef, useState } from 'react';
import { X, Eraser, Check, PenLine, Type, Upload } from 'lucide-react';

interface SignaturePadModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
}

const PEN_COLORS = ['#0f172a', '#1d4ed8', '#4f46e5', '#7e22ce', '#dc2626'];

export const SignaturePadModal: React.FC<SignaturePadModalProps> = ({ open, onClose, onSave }) => {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [color, setColor] = useState('#0f172a');
  const [typedText, setTypedText] = useState('');
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (open && tab === 'draw' && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        setHasDrawn(false);
      }
    }
  }, [open, tab]);

  if (!open) return null;

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setIsDrawing(true);
    setHasDrawn(true);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleUp = () => setIsDrawing(false);

  const clearCanvas = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      setHasDrawn(false);
    }
  };

  const handleSave = () => {
    if (tab === 'draw' && canvasRef.current) {
      if (!hasDrawn) return;
      onSave(canvasRef.current.toDataURL('image/png'));
      onClose();
    } else if (tab === 'type' && typedText.trim()) {
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 180;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.font = 'italic 68px "Brush Script MT", "Segoe Script", Georgia, cursive';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(typedText.trim(), 300, 95);
      onSave(c.toDataURL('image/png'));
      onClose();
    }
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onSave(reader.result as string);
      onClose();
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4 animate-fade-in">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white shadow-glow overflow-hidden animate-slide-up">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="font-display text-lg font-bold text-slate-900">Create Digital Signature</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => setTab('draw')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                tab === 'draw' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              <PenLine className="h-4 w-4" /> Draw
            </button>
            <button
              onClick={() => setTab('type')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                tab === 'type' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Type className="h-4 w-4" /> Type
            </button>
            <button
              onClick={() => setTab('upload')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                tab === 'upload' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Upload className="h-4 w-4" /> Upload
            </button>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {tab !== 'upload' && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Ink:</span>
                {PEN_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setColor(c)}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      color === c ? 'border-indigo-500 scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
              {tab === 'draw' && (
                <button onClick={clearCanvas} className="btn-ghost text-xs">
                  <Eraser className="h-3.5 w-3.5" /> Clear
                </button>
              )}
            </div>
          )}

          {tab === 'draw' && (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 overflow-hidden">
              <canvas
                ref={canvasRef}
                width={600}
                height={220}
                onPointerDown={handleDown}
                onPointerMove={handleMove}
                onPointerUp={handleUp}
                onPointerLeave={handleUp}
                className="w-full h-48 touch-none cursor-crosshair bg-white"
              />
            </div>
          )}

          {tab === 'type' && (
            <div className="space-y-3">
              <input
                type="text"
                className="input"
                placeholder="Type your full name..."
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
              />
              <div className="flex h-32 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-4">
                <span
                  style={{
                    color,
                    fontFamily: '"Brush Script MT", "Segoe Script", Georgia, cursive',
                    fontStyle: 'italic',
                  }}
                  className="text-4xl truncate"
                >
                  {typedText || 'Your Signature'}
                </span>
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 p-10 text-center hover:border-indigo-400 transition-colors">
              <Upload className="h-8 w-8 text-indigo-500 mb-2" />
              <p className="text-sm font-semibold text-slate-800">Upload signature image</p>
              <p className="text-xs text-slate-500 mt-1">PNG or JPG (transparent background recommended)</p>
              <input type="file" accept="image/*" className="hidden" onChange={handleUpload} />
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
          <button onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          {tab !== 'upload' && (
            <button onClick={handleSave} className="btn-primary">
              <Check className="h-4 w-4" />
              Use Signature
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
