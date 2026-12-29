/**
 * Pure geometry and canvas rendering helpers for interactive profile avatar
 * cropping (1:1 square/circle) paired with automatic passport-size photo
 * generation (35mm x 45mm, 7:9 aspect ratio) for student and staff ID cards.
 *
 * Kept DOM-free for its math helpers so Node unit tests can import and verify
 * bounds clamping, rotation swaps, zoom math, and passport aspect ratio.
 */

export const PASSPORT_WIDTH_MM = 35;
export const PASSPORT_HEIGHT_MM = 45;
export const PASSPORT_ASPECT_RATIO = PASSPORT_WIDTH_MM / PASSPORT_HEIGHT_MM; // 7 / 9 ≈ 0.7778

export const AVATAR_OUTPUT_SIZE = 400;
export const PASSPORT_OUTPUT_WIDTH = 350;
export const PASSPORT_OUTPUT_HEIGHT = 450;

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const MAX_PROFILE_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB raw upload before cropping

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export interface CropPoint {
  x: number;
  y: number;
}

export interface CropDimensions {
  width: number;
  height: number;
}

export interface SourceRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface CropValidationResult {
  ok: boolean;
  error?: string;
}

export interface DualCropOutput {
  avatarDataUrl: string;
  passportDataUrl: string;
}

export function normalizeRotation(degrees: number): 0 | 90 | 180 | 270 {
  const normalized = ((Math.round(degrees / 90) * 90) % 360 + 360) % 360;
  if (normalized === 90 || normalized === 180 || normalized === 270) {
    return normalized;
  }
  return 0;
}

export function getRotatedDimensions(
  naturalWidth: number,
  naturalHeight: number,
  rotation: number,
): CropDimensions {
  const rot = normalizeRotation(rotation);
  if (rot === 90 || rot === 270) {
    return { width: naturalHeight, height: naturalWidth };
  }
  return { width: naturalWidth, height: naturalHeight };
}

export function validateProfileImageFile(
  file: Pick<File, 'type' | 'size' | 'name'>,
): CropValidationResult {
  const mime = (file.type || '').toLowerCase().trim();
  const lowerName = (file.name || '').toLowerCase().trim();

  if (mime === 'image/svg+xml' || lowerName.endsWith('.svg')) {
    return {
      ok: false,
      error: 'SVG files are not allowed for profile photos. Please upload a PNG, JPEG, WebP, or GIF image.',
    };
  }

  if (mime && !ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      error: 'Unsupported image format. Please choose a PNG, JPEG, WebP, or GIF photo.',
    };
  }

  if (!mime && !/\.(png|jpe?g|webp|gif)$/.test(lowerName)) {
    return {
      ok: false,
      error: 'Unsupported image format. Please choose a PNG, JPEG, WebP, or GIF photo.',
    };
  }

  if (file.size <= 0) {
    return { ok: false, error: 'The selected image file is empty.' };
  }

  if (file.size > MAX_PROFILE_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Image file is too large. Please select a photo under 8 MB.',
    };
  }

  return { ok: true };
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_ZOOM;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/**
 * Scale factor that makes the image completely cover a square crop viewport
 * of size `viewportSize × viewportSize` at zoom = 1.
 */
export function computeCoverBaseScale(
  imageWidth: number,
  imageHeight: number,
  viewportSize: number,
): number {
  const safeW = Math.max(1, imageWidth);
  const safeH = Math.max(1, imageHeight);
  const safeVp = Math.max(1, viewportSize);
  return Math.max(safeVp / safeW, safeVp / safeH);
}

/**
 * Clamp the user's pan offset (in viewport CSS pixels) so the image always
 * covers the entire crop viewport with no empty gaps around the edges.
 */
export function clampCropOffset(
  offset: CropPoint,
  imageWidth: number,
  imageHeight: number,
  viewportSize: number,
  zoom: number,
): CropPoint {
  const baseScale = computeCoverBaseScale(imageWidth, imageHeight, viewportSize);
  const totalScale = baseScale * clampZoom(zoom);
  const renderedW = Math.max(viewportSize, imageWidth * totalScale);
  const renderedH = Math.max(viewportSize, imageHeight * totalScale);
  const maxX = Math.max(0, (renderedW - viewportSize) / 2);
  const maxY = Math.max(0, (renderedH - viewportSize) / 2);

  return {
    x: Math.min(maxX, Math.max(-maxX, Number.isFinite(offset.x) ? offset.x : 0)) || 0,
    y: Math.min(maxY, Math.max(-maxY, Number.isFinite(offset.y) ? offset.y : 0)) || 0,
  };
}

/**
 * Compute the exact source rectangle inside the (already rotated) image that
 * corresponds to the square 1:1 profile avatar crop viewport.
 */
export function computeCropSourceRect(
  imageWidth: number,
  imageHeight: number,
  viewportSize: number,
  zoom: number,
  offset: CropPoint,
): SourceRect {
  const safeW = Math.max(1, imageWidth);
  const safeH = Math.max(1, imageHeight);
  const safeVp = Math.max(1, viewportSize);
  const safeZoom = clampZoom(zoom);
  const clamped = clampCropOffset(offset, safeW, safeH, safeVp, safeZoom);
  const totalScale = computeCoverBaseScale(safeW, safeH, safeVp) * safeZoom;

  const sw = Math.min(safeW, safeVp / totalScale);
  const sh = Math.min(safeH, safeVp / totalScale);

  const centerX = safeW / 2 - clamped.x / totalScale;
  const centerY = safeH / 2 - clamped.y / totalScale;

  const sx = Math.min(Math.max(0, centerX - sw / 2), Math.max(0, safeW - sw));
  const sy = Math.min(Math.max(0, centerY - sh / 2), Math.max(0, safeH - sh));

  return { sx, sy, sw, sh };
}

/**
 * Automatically compute a 35mm × 45mm (7:9) passport photo crop rectangle from
 * the exact same uploaded/rotated image, anchored on the user's chosen avatar
 * focal point with gentle vertical headroom preservation so the head is not clipped.
 *
 * Strategy:
 * - Prefer expanding slightly vertically around the avatar crop (keeps the user's
 *   exact horizontal framing and adds natural head/shoulder room when available).
 * - If the rotated image is too wide/short to expand vertically without clipping,
 *   fit tightly to the available height and center horizontally on the user's focal point.
 * - Clamp strictly inside `[0, imageWidth] × [0, imageHeight]`.
 */
export function computePassportCropSourceRect(
  imageWidth: number,
  imageHeight: number,
  avatarRect: SourceRect,
  targetAspect: number = PASSPORT_ASPECT_RATIO,
): SourceRect {
  const safeW = Math.max(1, imageWidth);
  const safeH = Math.max(1, imageHeight);
  const safeAspect = targetAspect > 0 ? targetAspect : PASSPORT_ASPECT_RATIO;

  const focalX = avatarRect.sx + avatarRect.sw / 2;
  const focalY = avatarRect.sy + avatarRect.sh / 2;

  // Try matching the avatar width and expanding height to the passport aspect ratio
  let sw = Math.min(safeW, avatarRect.sw);
  let sh = sw / safeAspect;

  if (sh > safeH) {
    sh = safeH;
    sw = Math.min(safeW, sh * safeAspect);
  }

  // Slight upward bias (46% of height above focal point instead of 50%) so
  // head/hair breathing room is preserved when taller source space is available.
  const headroomBias = 0.46;
  const rawSx = focalX - sw / 2;
  const rawSy = focalY - sh * headroomBias;

  const sx = Math.min(Math.max(0, rawSx), Math.max(0, safeW - sw));
  const sy = Math.min(Math.max(0, rawSy), Math.max(0, safeH - sh));

  return { sx, sy, sw, sh };
}

/**
 * Clamp cover-mode vertical crop position cleanly for canvas ID card exports.
 */
export function computeCoverSourceRect(
  imgWidth: number,
  imgHeight: number,
  boxWidth: number,
  boxHeight: number,
  verticalAlign: number = 0.15,
): SourceRect {
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const imgRatio = safeW / safeH;
  const boxRatio = Math.max(1, boxWidth) / Math.max(1, boxHeight);
  const clampedAlign = Math.min(1, Math.max(0, verticalAlign));

  if (imgRatio > boxRatio) {
    const sw = Math.min(safeW, safeH * boxRatio);
    const sx = Math.max(0, (safeW - sw) / 2);
    return { sx, sy: 0, sw, sh: safeH };
  }

  const sh = Math.min(safeH, safeW / boxRatio);
  const sy = Math.min(Math.max(0, (safeH - sh) * clampedAlign), Math.max(0, safeH - sh));
  return { sx: 0, sy, sw: safeW, sh };
}

/**
 * Validate and sanitize a persisted avatar URL: allows relative paths,
 * http(s) URLs, and bounded raster data URLs (PNG/JPEG/WebP/GIF).
 * Explicitly blocks SVG, javascript:, and oversized payloads.
 */
export function sanitizeProfileAvatarUrl(
  value: unknown,
  maxDataUrlLength: number = 600_000,
): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:')) {
    if (/^data:image\/svg\+xml/i.test(trimmed)) return null;
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(trimmed)) return null;
    if (trimmed.length > maxDataUrlLength) return null;
    return trimmed;
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.length <= 2000 ? trimmed : null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.length <= 2000 ? trimmed : null;
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Browser helper: load an image source into an HTMLImageElement.
 * Avoids forcing CORS mode on data:/blob: URLs so local uploads always decode.
 */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error(
          /^https?:\/\//i.test(src)
            ? 'Could not load this image for cropping due to remote server restrictions. Please upload the image file directly.'
            : 'Could not decode the selected image.',
        ),
      );
    img.src = src;
  });
}

/**
 * Browser helper: create a rotated offscreen canvas matching the requested
 * right-angle rotation so all downstream crops operate in display orientation.
 */
export function createRotatedCanvas(
  img: HTMLImageElement,
  rotation: number,
): HTMLCanvasElement {
  const rot = normalizeRotation(rotation);
  const dims = getRotatedDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, rot);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(dims.width));
  canvas.height = Math.max(1, Math.round(dims.height));

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(
    img,
    -(img.naturalWidth || img.width) / 2,
    -(img.naturalHeight || img.height) / 2,
  );
  ctx.restore();

  return canvas;
}

/**
 * Browser helper: render both the user-positioned 1:1 profile avatar JPEG
 * (400×400) and the automatically cropped 35×45mm passport JPEG (350×450)
 * from the exact same source image.
 */
export function renderAvatarAndPassportDataUrls(
  img: HTMLImageElement,
  viewportSize: number,
  zoom: number,
  offset: CropPoint,
  rotation: number,
  quality: number = 0.88,
): DualCropOutput {
  const rotated = createRotatedCanvas(img, rotation);
  const avatarRect = computeCropSourceRect(
    rotated.width,
    rotated.height,
    viewportSize,
    zoom,
    offset,
  );
  const passportRect = computePassportCropSourceRect(
    rotated.width,
    rotated.height,
    avatarRect,
    PASSPORT_ASPECT_RATIO,
  );

  // 1) Square 1:1 profile avatar
  const avatarCanvas = document.createElement('canvas');
  avatarCanvas.width = AVATAR_OUTPUT_SIZE;
  avatarCanvas.height = AVATAR_OUTPUT_SIZE;
  const aCtx = avatarCanvas.getContext('2d');
  if (aCtx) {
    aCtx.fillStyle = '#FFFFFF';
    aCtx.fillRect(0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE);
    aCtx.imageSmoothingEnabled = true;
    aCtx.imageSmoothingQuality = 'high';
    aCtx.drawImage(
      rotated,
      avatarRect.sx,
      avatarRect.sy,
      avatarRect.sw,
      avatarRect.sh,
      0,
      0,
      AVATAR_OUTPUT_SIZE,
      AVATAR_OUTPUT_SIZE,
    );
  }

  // 2) Passport 35mm × 45mm ID card photo
  const passportCanvas = document.createElement('canvas');
  passportCanvas.width = PASSPORT_OUTPUT_WIDTH;
  passportCanvas.height = PASSPORT_OUTPUT_HEIGHT;
  const pCtx = passportCanvas.getContext('2d');
  if (pCtx) {
    pCtx.fillStyle = '#FFFFFF';
    pCtx.fillRect(0, 0, PASSPORT_OUTPUT_WIDTH, PASSPORT_OUTPUT_HEIGHT);
    pCtx.imageSmoothingEnabled = true;
    pCtx.imageSmoothingQuality = 'high';
    pCtx.drawImage(
      rotated,
      passportRect.sx,
      passportRect.sy,
      passportRect.sw,
      passportRect.sh,
      0,
      0,
      PASSPORT_OUTPUT_WIDTH,
      PASSPORT_OUTPUT_HEIGHT,
    );
  }

  return {
    avatarDataUrl: avatarCanvas.toDataURL('image/jpeg', quality),
    passportDataUrl: passportCanvas.toDataURL('image/jpeg', quality),
  };
}

/**
 * Convenience wrapper for file inputs: validates the file and reads it as a
 * safe data URL ready for AvatarCropModal.
 */
export function readProfileImageFileAsDataUrl(file: File): Promise<string> {
  const check = validateProfileImageFile(file);
  if (!check.ok) {
    return Promise.reject(new Error(check.error || 'Invalid image file.'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        if (reader.result.startsWith('data:image/svg+xml')) {
          reject(new Error('SVG images are not allowed for profile photos.'));
          return;
        }
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}
