'use client';

import { useEffect, useRef, useState } from 'react';
import {
  PenTool,
  Upload,
  Eraser,
  CheckCircle2,
  AlertCircle,
  FileSignature,
} from 'lucide-react';
import {
  SIGNATURE_ROLE_SPECS,
  sanitizeSignatureDataUrl,
  type OfficerSignatureRole,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';
import {
  normalizeUploadedSignatureFile,
  trimSignatureCanvas,
} from '@/lib/utils/signature-image';

interface OfficerSignatureCaptureProps {
  roleDesignation: OfficerSignatureRole;
  onRoleDesignationChange: (role: OfficerSignatureRole) => void;
  value: string | null;
  captureMethod: SignatureCaptureMethod;
  onChange: (dataUrl: string | null, method: SignatureCaptureMethod) => void;
  customTitle?: string;
  onCustomTitleChange?: (title: string) => void;
  requiredForRole?: boolean;
  compact?: boolean;
}

export function OfficerSignatureCapture({
  roleDesignation,
  onRoleDesignationChange,
  value,
  captureMethod,
  onChange,
  customTitle = '',
  onCustomTitleChange,
  requiredForRole = false,
  compact = false,
}: OfficerSignatureCaptureProps) {
  const [mode, setMode] = useState<'draw' | 'upload'>('draw');
  const [penColor, setPenColor] = useState('#0f172a');
  const [hasDrawn, setHasDrawn] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isDrawing = useRef(false);
  const lastPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const activeSpec =
    SIGNATURE_ROLE_SPECS.find((s) => s.role === roleDesignation) || SIGNATURE_ROLE_SPECS[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = penColor;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
  }, [penColor, mode]);

  const getCoords = (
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

  const startDraw = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    isDrawing.current = true;
    lastPos.current = getCoords(e);
  };

  const moveDraw = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
  ) => {
    if (!isDrawing.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const current = getCoords(e);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(current.x, current.y);
    ctx.stroke();

    lastPos.current = current;
    if (!hasDrawn) setHasDrawn(true);
  };

  const endDraw = () => {
    if (!isDrawing.current) return;
    isDrawing.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const clean = trimSignatureCanvas(canvas, 4);
    if (clean) {
      onChange(clean, 'drawn');
    }
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawn(false);
    setUploadError(null);
    onChange(null, mode === 'upload' ? 'uploaded' : 'drawn');
  };

  const handleUpload = async (file: File | null | undefined) => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    const res = await normalizeUploadedSignatureFile(file, { maxWidth: 500, maxHeight: 180 });
    setUploading(false);
    if (res.error || !res.dataUrl) {
      setUploadError(res.error || 'Could not process signature image.');
      return;
    }
    onChange(res.dataUrl, 'uploaded');
  };

  const sanitizedPreview = sanitizeSignatureDataUrl(value);

  return (
    <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.55)] p-3.5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
            <FileSignature className="w-3.5 h-3.5" />
          </div>
          <div>
            <p className="text-xs font-bold text-[hsl(var(--text-primary))]">
              Official Officer Signature
              {requiredForRole && (
                <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-bold">
                  Required Role
                </span>
              )}
            </p>
            <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
              Used on: {activeSpec.usedOn}
            </p>
          </div>
        </div>

        {sanitizedPreview && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
            <CheckCircle2 className="w-3 h-3" />
            Ready ({captureMethod})
          </span>
        )}
      </div>

      {/* Designation + optional custom title */}
      <div className={`grid gap-2.5 ${onCustomTitleChange ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">
            Signatory Role Designation
          </label>
          <select
            value={roleDesignation}
            onChange={(e) => onRoleDesignationChange(e.target.value as OfficerSignatureRole)}
            className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          >
            {SIGNATURE_ROLE_SPECS.map((spec) => (
              <option key={spec.role} value={spec.role}>
                {spec.label}
              </option>
            ))}
          </select>
        </div>

        {onCustomTitleChange && (
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1">
              Display Stamp Title (Optional)
            </label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => onCustomTitleChange(e.target.value)}
              placeholder="e.g. Senior Examination Officer"
              className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>
        )}
      </div>

      {/* Draw vs Upload switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex p-0.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))]">
          <button
            type="button"
            onClick={() => {
              setMode('draw');
              setUploadError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-colors ${
              mode === 'draw'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <PenTool className="w-3 h-3" />
            Draw Signature
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('upload');
              setUploadError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-colors ${
              mode === 'upload'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <Upload className="w-3 h-3" />
            Upload Image
          </button>
        </div>

        {(sanitizedPreview || hasDrawn) && (
          <button
            type="button"
            onClick={clearSignature}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[hsl(var(--border))] text-[11px] font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-secondary))]"
          >
            <Eraser className="w-3 h-3" />
            Clear
          </button>
        )}
      </div>

      {mode === 'draw' ? (
        <div className="space-y-2">
          <div className="relative rounded-xl border border-dashed border-[hsl(var(--border))] bg-white overflow-hidden">
            <canvas
              ref={canvasRef}
              width={500}
              height={160}
              className={`w-full ${compact ? 'h-28' : 'h-32'} cursor-crosshair touch-none`}
              onMouseDown={startDraw}
              onMouseMove={moveDraw}
              onMouseUp={endDraw}
              onMouseLeave={endDraw}
              onTouchStart={startDraw}
              onTouchMove={moveDraw}
              onTouchEnd={endDraw}
            />
            {!hasDrawn && !sanitizedPreview && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-400 text-[11px] font-medium italic">
                Draw staff member&apos;s official signature here
              </div>
            )}
            <div className="absolute bottom-2.5 left-4 right-4 h-px bg-slate-200 pointer-events-none" />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase">
                Ink:
              </span>
              {['#0f172a', '#1d4ed8', '#dc2626'].map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Signature ink ${color}`}
                  onClick={() => setPenColor(color)}
                  className={`w-4 h-4 rounded-full border ${
                    penColor === color ? 'border-blue-500 scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
            {sanitizedPreview && !hasDrawn && (
              <span className="text-[10px] text-emerald-500 font-semibold">
                Existing signature saved — draw above to replace
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              void handleUpload(file);
              e.target.value = '';
            }}
          />
          <div className="rounded-xl border border-dashed border-[hsl(var(--border))] bg-white p-3 flex flex-col items-center justify-center min-h-[116px] gap-2 text-center">
            {sanitizedPreview ? (
              <>
                <img
                  src={sanitizedPreview}
                  alt="Officer signature preview"
                  className="max-h-16 max-w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="px-3 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  {uploading ? 'Processing...' : 'Replace Signature Image'}
                </button>
              </>
            ) : (
              <>
                <p className="text-[11px] font-semibold text-slate-700">
                  Upload clean PNG, JPEG, or WebP signature scan (max 2 MB)
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800"
                >
                  {uploading ? 'Processing...' : 'Select Signature File'}
                </button>
              </>
            )}
          </div>

          {uploadError && (
            <div className="flex items-start gap-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 text-[11px] text-rose-500 font-medium">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{uploadError}</span>
            </div>
          )}
        </div>
      )}

      {/* Saved signature preview thumbnail when stored from DB or upload while on Draw tab */}
      {sanitizedPreview && mode === 'draw' && !hasDrawn && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-white border border-slate-200 px-3 py-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Saved Signature Preview
          </span>
          <img
            src={sanitizedPreview}
            alt="Saved officer signature"
            className="h-9 max-w-[180px] object-contain"
          />
        </div>
      )}
    </div>
  );
}

export default OfficerSignatureCapture;
