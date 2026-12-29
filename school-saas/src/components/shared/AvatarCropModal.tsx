'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  Check,
  Move,
  Download,
  CreditCard,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  MIN_ZOOM,
  MAX_ZOOM,
  PASSPORT_HEIGHT_MM,
  PASSPORT_WIDTH_MM,
  clampCropOffset,
  clampZoom,
  computeCoverBaseScale,
  computeCropSourceRect,
  computePassportCropSourceRect,
  createRotatedCanvas,
  loadImageElement,
  normalizeRotation,
  renderAvatarAndPassportDataUrls,
  type CropPoint,
  type DualCropOutput,
} from '@/lib/utils/avatar-crop';

export interface AvatarCropModalProps {
  isOpen: boolean;
  imageSrc: string | null;
  onCancel: () => void;
  onApply: (result: DualCropOutput) => void;
  title?: string;
  description?: string;
}

const CROP_VIEWPORT_SIZE = 280;
const PASSPORT_PREVIEW_W = 140;
const PASSPORT_PREVIEW_H = Math.round(PASSPORT_PREVIEW_W * (PASSPORT_HEIGHT_MM / PASSPORT_WIDTH_MM)); // 180

export default function AvatarCropModal({
  isOpen,
  imageSrc,
  onCancel,
  onApply,
  title = 'Crop Profile Photo',
  description = 'Drag to reposition and zoom for the profile avatar. A 35×45mm passport photo for the ID card is generated automatically from the same image.',
}: AvatarCropModalProps) {
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<CropPoint>({ x: 0, y: 0 });
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartRef = useRef<{ pointerX: number; pointerY: number; originX: number; originY: number } | null>(null);
  const avatarCanvasRef = useRef<HTMLCanvasElement>(null);
  const passportCanvasRef = useRef<HTMLCanvasElement>(null);
  const rotatedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotatedMetaRef = useRef<{ img: HTMLImageElement | null; rotation: number }>({ img: null, rotation: 0 });

  const isLoading = isOpen && Boolean(imageSrc) && loadedSrc !== imageSrc && !loadError;

  // Load the selected source image asynchronously whenever the modal opens with a new source.
  useEffect(() => {
    if (!isOpen || !imageSrc) return;
    let active = true;

    void loadImageElement(imageSrc)
      .then((img) => {
        if (!active) return;
        setLoadedImg(img);
        setLoadedSrc(imageSrc);
        setLoadError(null);
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        setRotation(0);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadedImg(null);
        setLoadedSrc(imageSrc);
        setLoadError(err instanceof Error ? err.message : 'Unable to load image.');
      });

    return () => {
      active = false;
    };
  }, [isOpen, imageSrc]);

  // Escape key closes cleanly.
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  // Redraw both the interactive 1:1 avatar canvas and the live 35×45mm passport preview canvas.
  useEffect(() => {
    if (!isOpen || !loadedImg || loadedSrc !== imageSrc) return;

    if (
      rotatedMetaRef.current.img !== loadedImg ||
      rotatedMetaRef.current.rotation !== rotation ||
      !rotatedCanvasRef.current
    ) {
      rotatedCanvasRef.current = createRotatedCanvas(loadedImg, rotation);
      rotatedMetaRef.current = { img: loadedImg, rotation };
    }

    const rotated = rotatedCanvasRef.current;
    const avatarRect = computeCropSourceRect(
      rotated.width,
      rotated.height,
      CROP_VIEWPORT_SIZE,
      zoom,
      offset,
    );
    const passportRect = computePassportCropSourceRect(
      rotated.width,
      rotated.height,
      avatarRect,
    );

    const aCanvas = avatarCanvasRef.current;
    if (aCanvas) {
      const ctx = aCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, CROP_VIEWPORT_SIZE, CROP_VIEWPORT_SIZE);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, CROP_VIEWPORT_SIZE, CROP_VIEWPORT_SIZE);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(
          rotated,
          avatarRect.sx,
          avatarRect.sy,
          avatarRect.sw,
          avatarRect.sh,
          0,
          0,
          CROP_VIEWPORT_SIZE,
          CROP_VIEWPORT_SIZE,
        );
      }
    }

    const pCanvas = passportCanvasRef.current;
    if (pCanvas) {
      const ctx = pCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, PASSPORT_PREVIEW_W, PASSPORT_PREVIEW_H);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, PASSPORT_PREVIEW_W, PASSPORT_PREVIEW_H);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(
          rotated,
          passportRect.sx,
          passportRect.sy,
          passportRect.sw,
          passportRect.sh,
          0,
          0,
          PASSPORT_PREVIEW_W,
          PASSPORT_PREVIEW_H,
        );
      }
    }
  }, [isOpen, loadedImg, loadedSrc, imageSrc, zoom, offset, rotation]);

  if (!isOpen || !imageSrc) return null;

  const getActiveRotatedDims = () => {
    if (!loadedImg) return { width: CROP_VIEWPORT_SIZE, height: CROP_VIEWPORT_SIZE };
    const natW = loadedImg.naturalWidth || loadedImg.width;
    const natH = loadedImg.naturalHeight || loadedImg.height;
    return rotation === 90 || rotation === 270
      ? { width: natH, height: natW }
      : { width: natW, height: natH };
  };

  const applyClampedState = (nextZoom: number, nextOffset: CropPoint, nextRotation: 0 | 90 | 180 | 270) => {
    const safeZoom = clampZoom(nextZoom);
    const dims = (() => {
      if (!loadedImg) return { width: CROP_VIEWPORT_SIZE, height: CROP_VIEWPORT_SIZE };
      const natW = loadedImg.naturalWidth || loadedImg.width;
      const natH = loadedImg.naturalHeight || loadedImg.height;
      return nextRotation === 90 || nextRotation === 270
        ? { width: natH, height: natW }
        : { width: natW, height: natH };
    })();
    setZoom(safeZoom);
    setRotation(nextRotation);
    setOffset(clampCropOffset(nextOffset, dims.width, dims.height, CROP_VIEWPORT_SIZE, safeZoom));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loadedImg) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !loadedImg) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;
    const dims = getActiveRotatedDims();
    setOffset(
      clampCropOffset(
        { x: dragStartRef.current.originX + dx, y: dragStartRef.current.originY + dy },
        dims.width,
        dims.height,
        CROP_VIEWPORT_SIZE,
        zoom,
      ),
    );
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture already released
      }
      dragStartRef.current = null;
      setIsDragging(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!loadedImg) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    applyClampedState(zoom + delta, offset, rotation);
  };

  const handleRotate = () => {
    const nextRot = normalizeRotation(rotation + 90);
    applyClampedState(zoom, { x: 0, y: 0 }, nextRot);
  };

  const handleReset = () => {
    applyClampedState(1, { x: 0, y: 0 }, 0);
  };

  const handleApply = () => {
    if (!loadedImg) return;
    try {
      const result = renderAvatarAndPassportDataUrls(
        loadedImg,
        CROP_VIEWPORT_SIZE,
        zoom,
        offset,
        rotation,
      );
      onApply(result);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Could not save crop: ${err.message}`
          : 'Could not export the cropped image. Please upload the file directly.',
      );
    }
  };

  const handleDownloadPassport = () => {
    if (!loadedImg) return;
    try {
      const { passportDataUrl } = renderAvatarAndPassportDataUrls(
        loadedImg,
        CROP_VIEWPORT_SIZE,
        zoom,
        offset,
        rotation,
      );
      const link = document.createElement('a');
      link.href = passportDataUrl;
      link.download = 'passport-id-photo-35x45mm.jpg';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Could not export passport photo: ${err.message}`
          : 'Could not export the passport photo. Please upload the file directly.',
      );
    }
  };

  const dims = getActiveRotatedDims();
  const baseScale = loadedImg ? computeCoverBaseScale(dims.width, dims.height, CROP_VIEWPORT_SIZE) : 1;
  const effectiveScalePercent = Math.round(zoom * 100);
  const canPan =
    loadedImg != null &&
    (dims.width * baseScale * zoom > CROP_VIEWPORT_SIZE + 1 ||
      dims.height * baseScale * zoom > CROP_VIEWPORT_SIZE + 1);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[hsl(var(--border))]">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">{title}</h3>
            <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5 leading-relaxed">
              {description}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close crop dialog"
            className="shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1">
          {loadError ? (
            <div className="flex items-center gap-2.5 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 items-start">
              {/* Left: Interactive 1:1 Profile Avatar Cropper */}
              <div className="flex flex-col items-center gap-3">
                <div className="w-full flex items-center justify-between text-[11px] font-semibold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                  <span>Profile Avatar (1:1)</span>
                  <span className="inline-flex items-center gap-1 normal-case tracking-normal font-medium text-[hsl(var(--text-tertiary))]">
                    <Move className="w-3 h-3" /> {canPan ? 'Drag to adjust' : 'Zoom to pan'}
                  </span>
                </div>

                <div
                  className={`relative rounded-xl overflow-hidden border border-[hsl(var(--border))] bg-slate-950 select-none touch-none shadow-inner ${
                    isDragging ? 'cursor-grabbing' : canPan ? 'cursor-grab' : 'cursor-default'
                  }`}
                  style={{ width: CROP_VIEWPORT_SIZE, height: CROP_VIEWPORT_SIZE }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerEnd}
                  onPointerCancel={handlePointerEnd}
                  onWheel={handleWheel}
                >
                  <canvas
                    ref={avatarCanvasRef}
                    width={CROP_VIEWPORT_SIZE}
                    height={CROP_VIEWPORT_SIZE}
                    className="block w-full h-full pointer-events-none"
                  />

                  {/* Subtle circular mask showing avatar crop */}
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.45)',
                      background:
                        'radial-gradient(circle at center, transparent 49.2%, rgba(15, 23, 42, 0.56) 49.7%)',
                    }}
                  />

                  {/* Dashed 35×45 passport guide inside the avatar frame */}
                  <div
                    className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border border-dashed border-white/75 rounded-sm"
                    style={{
                      width: `${Math.round((PASSPORT_WIDTH_MM / PASSPORT_HEIGHT_MM) * 96)}%`,
                      height: '96%',
                    }}
                  />

                  {isLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75 text-white">
                      <Loader2 className="w-6 h-6 animate-spin" />
                    </div>
                  )}
                </div>

                {/* Zoom + Rotate Controls */}
                <div className="w-full space-y-2.5" style={{ maxWidth: CROP_VIEWPORT_SIZE }}>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => applyClampedState(zoom - 0.15, offset, rotation)}
                      disabled={zoom <= MIN_ZOOM || !loadedImg}
                      aria-label="Zoom out"
                      className="w-8 h-8 rounded-lg flex items-center justify-center border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] disabled:opacity-40 transition-colors"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={MIN_ZOOM}
                      max={MAX_ZOOM}
                      step={0.01}
                      value={zoom}
                      onChange={(e) => applyClampedState(parseFloat(e.target.value), offset, rotation)}
                      disabled={!loadedImg}
                      aria-label="Zoom level"
                      className="flex-1 accent-[hsl(var(--accent))] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => applyClampedState(zoom + 0.15, offset, rotation)}
                      disabled={zoom >= MAX_ZOOM || !loadedImg}
                      aria-label="Zoom in"
                      className="w-8 h-8 rounded-lg flex items-center justify-center border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] disabled:opacity-40 transition-colors"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-10 text-right text-[11px] font-semibold tabular-nums text-[hsl(var(--text-secondary))]">
                      {effectiveScalePercent}%
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleRotate}
                      disabled={!loadedImg}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent)/0.5)] disabled:opacity-40 transition-colors"
                    >
                      <RotateCw className="w-3.5 h-3.5" /> Rotate 90°
                    </button>
                    <button
                      type="button"
                      onClick={handleReset}
                      disabled={!loadedImg}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] disabled:opacity-40 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Auto-generated Passport ID Card Preview */}
              <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.6)] p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-[hsl(var(--accent))]" />
                    <span className="text-xs font-bold text-[hsl(var(--text-primary))]">
                      Auto ID Card Passport Photo
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]">
                    35 × 45 mm
                  </span>
                </div>

                <div className="flex justify-center py-2">
                  <div className="p-1.5 rounded-lg bg-white border border-slate-200 shadow-md">
                    <canvas
                      ref={passportCanvasRef}
                      width={PASSPORT_PREVIEW_W}
                      height={PASSPORT_PREVIEW_H}
                      className="block rounded-[4px] bg-white"
                      style={{ width: PASSPORT_PREVIEW_W, height: PASSPORT_PREVIEW_H }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[hsl(var(--text-secondary))] leading-relaxed text-center">
                  Automatically framed from the same uploaded image with balanced headroom for student and staff ID cards.
                </p>

                <button
                  type="button"
                  onClick={handleDownloadPassport}
                  disabled={!loadedImg}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent)/0.5)] disabled:opacity-40 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> Download Passport (35×45mm)
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!loadedImg || Boolean(loadError)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity"
          >
            <Check className="w-3.5 h-3.5" /> Apply Photo &amp; Passport Crop
          </button>
        </div>
      </div>
    </div>
  );
}
