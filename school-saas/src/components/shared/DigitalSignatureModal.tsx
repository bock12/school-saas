'use client';

import { useState, useRef, useEffect } from 'react';
import { X, PenTool, Check, Type, Eraser, Upload, AlertCircle } from 'lucide-react';
import {
  sanitizeSignatureDataUrl,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';
import {
  normalizeUploadedSignatureFile,
  trimSignatureCanvas,
} from '@/lib/utils/signature-image';

interface DigitalSignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (signatureDataUrl: string, captureMethod?: SignatureCaptureMethod) => void;
  title?: string;
  description?: string;
  initialSignatureUrl?: string | null;
}

export default function DigitalSignatureModal({
  isOpen,
  onClose,
  onSave,
  title = 'Set Digital Signature',
  description = 'Draw, upload a clean PNG/JPEG/WebP scan, or type an official signature for cards and institutional documents.',
  initialSignatureUrl,
}: DigitalSignatureModalProps) {
  const [tab, setTab] = useState<'draw' | 'upload' | 'type'>('draw');
  const [typedName, setTypedName] = useState('');
  const [fontFamily] = useState('cursive');
  const [penColor, setPenColor] = useState('#0f172a');
  const [penWidth, setPenWidth] = useState(3);
  const [hasDrawn, setHasDrawn] = useState(false);

  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null | undefined>(undefined);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isDrawing = useRef(false);
  const lastPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const resolvedUploadedUrl =
    uploadedDataUrl !== undefined
      ? uploadedDataUrl
      : sanitizeSignatureDataUrl(initialSignatureUrl);

  const handleClose = () => {
    setUploadError(null);
    setUploadedDataUrl(undefined);
    setHasDrawn(false);
    onClose();
  };

  useEffect(() => {
    if (isOpen && canvasRef.current && tab === 'draw') {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = penColor;
        ctx.lineWidth = penWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
    }
    // Only clear canvas when modal opens or Draw tab is entered — keep ink changes non-destructive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, tab]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = penColor;
      ctx.lineWidth = penWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
  }, [penColor, penWidth]);

  if (!isOpen) return null;

  const getCoordinates = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const touch = 'touches' in e ? e.touches[0] ?? e.changedTouches[0] : null;
    const clientX = touch ? touch.clientX : (e as React.MouseEvent<HTMLCanvasElement>).clientX;
    const clientY = touch ? touch.clientY : (e as React.MouseEvent<HTMLCanvasElement>).clientY;
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const startDrawing = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    isDrawing.current = true;
    lastPos.current = getCoordinates(e);
  };

  const draw = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    if (!isDrawing.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const current = getCoordinates(e);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = penWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(current.x, current.y);
    ctx.stroke();

    lastPos.current = current;
    setHasDrawn(true);
  };

  const stopDrawing = () => {
    isDrawing.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawn(false);
  };

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    const result = await normalizeUploadedSignatureFile(file, {
      maxWidth: 500,
      maxHeight: 180,
    });
    setUploading(false);
    if (result.error || !result.dataUrl) {
      setUploadError(result.error || 'Could not process uploaded signature.');
      return;
    }
    setUploadedDataUrl(result.dataUrl);
  };

  const handleSave = () => {
    if (tab === 'draw') {
      const canvas = canvasRef.current;
      if (!canvas || !hasDrawn) return;
      const clean = trimSignatureCanvas(canvas, 4);
      if (!clean) return;
      onSave(clean, 'drawn');
      handleClose();
      return;
    }

    if (tab === 'upload') {
      const clean = sanitizeSignatureDataUrl(resolvedUploadedUrl);
      if (!clean) return;
      onSave(clean, 'uploaded');
      handleClose();
      return;
    }

    if (!typedName.trim()) return;
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = 500;
    tempCanvas.height = 180;
    const ctx = tempCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, tempCanvas.width, tempCanvas.height);
      ctx.fillStyle = penColor;
      ctx.font = `italic 44px ${fontFamily}, "Brush Script MT", cursive`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(typedName.trim(), tempCanvas.width / 2, tempCanvas.height / 2);
      const clean = trimSignatureCanvas(tempCanvas, 4);
      if (clean) {
        onSave(clean, 'typed');
        handleClose();
      }
    }
  };

  const canSave =
    tab === 'draw'
      ? hasDrawn
      : tab === 'upload'
        ? Boolean(resolvedUploadedUrl) && !uploading
        : Boolean(typedName.trim());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-lg glass-card p-6 shadow-2xl border border-[hsl(var(--border))] rounded-3xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[hsl(var(--border))]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
              <PenTool className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">{title}</h3>
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close signature modal"
            className="p-1.5 rounded-xl hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex gap-1.5 p-1 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
          <button
            type="button"
            onClick={() => {
              setTab('draw');
              setHasDrawn(false);
              setUploadError(null);
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === 'draw'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            Draw
          </button>
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === 'upload'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Image
          </button>
          <button
            type="button"
            onClick={() => setTab('type')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all ${
              tab === 'type'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            Type
          </button>
        </div>

        {tab === 'draw' && (
          <div className="space-y-3">
            <div className="relative border-2 border-dashed border-slate-300 rounded-2xl bg-white overflow-hidden shadow-inner">
              <canvas
                ref={canvasRef}
                width={500}
                height={180}
                className="w-full h-44 cursor-crosshair touch-none"
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
              />
              {!hasDrawn && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-400 text-xs font-medium italic">
                  Sign cleanly inside the box with mouse, stylus, or finger
                </div>
              )}
              <div className="absolute bottom-3 left-4 right-4 h-px bg-slate-300 pointer-events-none" />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2.5">
                <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase">
                  Ink:
                </span>
                {['#0f172a', '#1d4ed8', '#dc2626'].map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Ink color ${color}`}
                    onClick={() => setPenColor(color)}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      penColor === color ? 'scale-110 border-blue-500' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase ml-2">
                  Nib:
                </span>
                {[2, 3, 4].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setPenWidth(w)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      penWidth === w
                        ? 'border-[hsl(var(--accent))] text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.08)]'
                        : 'border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))]'
                    }`}
                  >
                    {w}px
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={clearCanvas}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>
        )}

        {tab === 'upload' && (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleFileSelected(file);
                e.target.value = '';
              }}
            />

            <div className="rounded-2xl border-2 border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 flex flex-col items-center justify-center min-h-[176px] gap-3 text-center">
              {resolvedUploadedUrl ? (
                <>
                  <div className="w-full max-w-[320px] h-24 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-2">
                    <img
                      src={resolvedUploadedUrl}
                      alt="Uploaded signature preview"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                      className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                    >
                      Replace File
                    </button>
                    <button
                      type="button"
                      onClick={() => setUploadedDataUrl(null)}
                      className="px-3 py-1.5 rounded-lg border border-rose-500/30 text-xs font-bold text-rose-500 hover:bg-rose-500/10"
                    >
                      Remove
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
                      {uploading
                        ? 'Normalizing signature image...'
                        : 'Upload scanned PNG, JPEG, or WebP signature'}
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                      Max 2 MB. Auto-fitted to 500×180 transparent PNG. SVG files are blocked.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent))]"
                  >
                    Choose Signature File
                  </button>
                </>
              )}
            </div>

            {uploadError && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-500 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>
        )}

        {tab === 'type' && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1.5">
                Officer Full Name
              </label>
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="e.g. Dr. Arthur Pendelton"
                className="w-full h-11 px-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>

            <div className="p-6 rounded-2xl border border-slate-300 bg-white flex items-center justify-center min-h-[120px]">
              <span
                style={{ fontFamily: `${fontFamily}, "Brush Script MT", cursive`, color: penColor }}
                className="text-3xl italic tracking-wide select-none"
              >
                {typedName || 'Signature Preview'}
              </span>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-[hsl(var(--border))]">
          <button
            type="button"
            onClick={handleClose}
            className="px-5 py-2.5 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold shadow-sm hover:opacity-90 disabled:opacity-50 transition-all"
          >
            <Check className="w-4 h-4" />
            Apply Signature
          </button>
        </div>
      </div>
    </div>
  );
}
