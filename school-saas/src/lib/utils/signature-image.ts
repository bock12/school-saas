'use client';

import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';

const ALLOWED_SIGNATURE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB raw file ceiling
const TRIM_CACHE = new Map<string, string>();

export interface NormalizedSignatureImageResult {
  dataUrl: string | null;
  error?: string;
}

export interface InkBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes the tight bounding box around visible signature ink inside an RGBA pixel buffer.
 * Supports both transparent backgrounds (drawn/typed PNGs) and light/white scanned paper.
 */
export function computeInkBoundingBox(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { alphaThreshold?: number; whiteThreshold?: number },
): InkBoundingBox | null {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) return null;

  const alphaThreshold = options?.alphaThreshold ?? 12;
  const whiteThreshold = options?.whiteThreshold ?? 238;

  // Inspect corners to distinguish transparent canvases from opaque white scans
  const sampleCoords = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let transparentCorners = 0;
  let lightCorners = 0;
  for (const [cx, cy] of sampleCoords) {
    const idx = (cy * width + cx) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    if (a < 240) transparentCorners += 1;
    else if (r >= whiteThreshold && g >= whiteThreshold && b >= whiteThreshold) lightCorners += 1;
  }

  const trimWhite = transparentCorners === 0 && lightCorners >= 3;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const idx = rowOffset + x * 4;
      const a = data[idx + 3];
      if (a <= alphaThreshold) continue;

      if (trimWhite) {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        if (r >= whiteThreshold && g >= whiteThreshold && b >= whiteThreshold) continue;
      }

      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

/**
 * Crops excess transparent/white margins off a signature canvas so the saved PNG
 * fills the exact card signature box cleanly at the same scale as the default signature.
 */
export function trimSignatureCanvasToCanvas(
  source: HTMLCanvasElement,
  padding = 4,
): HTMLCanvasElement {
  const ctx = source.getContext('2d');
  if (!ctx || source.width <= 0 || source.height <= 0) return source;

  let box: InkBoundingBox | null = null;
  try {
    const imgData = ctx.getImageData(0, 0, source.width, source.height);
    box = computeInkBoundingBox(imgData.data, source.width, source.height);
  } catch {
    return source;
  }

  if (!box) return source;

  const pad = Math.max(0, Math.round(padding));
  const sx = Math.max(0, box.x - pad);
  const sy = Math.max(0, box.y - pad);
  const sw = Math.min(source.width - sx, box.width + pad * 2);
  const sh = Math.min(source.height - sy, box.height + pad * 2);

  if (sw <= 0 || sh <= 0) return source;
  // Already tight — avoid pointless re-encode
  if (sw >= source.width - 2 && sh >= source.height - 2) return source;

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const outCtx = out.getContext('2d');
  if (!outCtx) return source;

  outCtx.clearRect(0, 0, sw, sh);
  outCtx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

/**
 * Trims transparent/white padding from a signature canvas and returns a sanitized PNG data URL.
 */
export function trimSignatureCanvas(source: HTMLCanvasElement, padding = 4): string | null {
  const trimmed = trimSignatureCanvasToCanvas(source, padding);
  return sanitizeSignatureDataUrl(trimmed.toDataURL('image/png'));
}

/**
 * Computes the trimmed drawable source for an already-loaded HTMLImageElement.
 * Used during high-DPI ID card PNG/PDF export so even legacy un-cropped signatures render full-size.
 */
export function trimSignatureImageSource(
  img: HTMLImageElement,
  padding = 4,
): HTMLCanvasElement | HTMLImageElement {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) return img;

  const temp = document.createElement('canvas');
  temp.width = w;
  temp.height = h;
  const ctx = temp.getContext('2d');
  if (!ctx) return img;

  try {
    ctx.drawImage(img, 0, 0, w, h);
    return trimSignatureCanvasToCanvas(temp, padding);
  } catch {
    return img;
  }
}

/**
 * Asynchronously trims excess margins from a signature data URL (cached in memory).
 * Ensures previously saved drawn signatures immediately appear at full default scale on ID cards.
 */
export async function trimSignatureDataUrl(rawUrl: string, padding = 4): Promise<string> {
  const clean = sanitizeSignatureDataUrl(rawUrl);
  if (!clean) return rawUrl;

  const cached = TRIM_CACHE.get(clean);
  if (cached) return cached;

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = clean;
  });

  if (!img) return clean;

  const cropped = trimSignatureImageSource(img, padding);
  if (cropped instanceof HTMLCanvasElement) {
    const outUrl = sanitizeSignatureDataUrl(cropped.toDataURL('image/png')) || clean;
    TRIM_CACHE.set(clean, outUrl);
    return outUrl;
  }

  TRIM_CACHE.set(clean, clean);
  return clean;
}

/**
 * Normalizes an uploaded raster signature image (PNG/JPEG/WebP only; SVG blocked)
 * onto a clean tightly cropped PNG canvas (bounded to 500x180) for crisp card & document printing.
 */
export async function normalizeUploadedSignatureFile(
  file: File,
  options?: { maxWidth?: number; maxHeight?: number },
): Promise<NormalizedSignatureImageResult> {
  if (!file) {
    return { dataUrl: null, error: 'Please select a signature image file.' };
  }

  const mime = (file.type || '').toLowerCase().trim();
  const nameLower = (file.name || '').toLowerCase();
  if (mime === 'image/svg+xml' || nameLower.endsWith('.svg')) {
    return {
      dataUrl: null,
      error: 'SVG files are blocked for security. Please upload a PNG, JPEG, or WebP scan.',
    };
  }

  const hasValidMime = ALLOWED_SIGNATURE_MIME_TYPES.has(mime);
  const hasValidExt = /\.(png|jpe?g|webp)$/i.test(nameLower);
  if (!hasValidMime && !hasValidExt) {
    return {
      dataUrl: null,
      error: 'Unsupported file format. Please upload a PNG, JPEG, or WebP image.',
    };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      dataUrl: null,
      error: 'Signature image exceeds 2 MB. Please choose a smaller scan.',
    };
  }

  const rawDataUrl = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });

  if (!rawDataUrl) {
    return { dataUrl: null, error: 'Failed to read uploaded image file.' };
  }

  const targetW = options?.maxWidth ?? 500;
  const targetH = options?.maxHeight ?? 180;

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = rawDataUrl;
  });

  if (!img || !img.width || !img.height) {
    return { dataUrl: null, error: 'Invalid or corrupted image file.' };
  }

  // First trim excess margins from the uploaded scan itself so it fills the target box cleanly
  const trimmedSource = trimSignatureImageSource(img, 6);
  const srcW = trimmedSource instanceof HTMLCanvasElement ? trimmedSource.width : trimmedSource.naturalWidth || img.width;
  const srcH = trimmedSource instanceof HTMLCanvasElement ? trimmedSource.height : trimmedSource.naturalHeight || img.height;

  const scale = Math.min(targetW / Math.max(1, srcW), targetH / Math.max(1, srcH), 1);
  const drawW = Math.max(8, Math.round(srcW * scale));
  const drawH = Math.max(8, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = drawW;
  canvas.height = drawH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: null, error: 'Canvas rendering is unavailable in this browser.' };
  }

  ctx.clearRect(0, 0, drawW, drawH);
  ctx.drawImage(trimmedSource, 0, 0, srcW, srcH, 0, 0, drawW, drawH);

  const normalized = sanitizeSignatureDataUrl(canvas.toDataURL('image/png'));
  if (!normalized) {
    return {
      dataUrl: null,
      error: 'Normalized signature exceeds allowed size limit. Please upload a simpler image.',
    };
  }

  return { dataUrl: normalized };
}
