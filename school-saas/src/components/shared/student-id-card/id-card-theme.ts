import type {
  StudentIdCardConfig,
  StudentIdCardSchoolInfo,
  StudentIdCardThemeMode,
} from '@/lib/types/student-id-card';

export interface IdCardThemePreset {
  id: string;
  label: string;
  primary: string;
  accent: string;
}

export const DEFAULT_ID_CARD_PRIMARY = '#0D2C68';
export const DEFAULT_ID_CARD_ACCENT = '#F4C129';

export const ID_CARD_THEME_PRESETS: readonly IdCardThemePreset[] = [
  { id: 'royal-navy-gold', label: 'Royal Navy & Gold', primary: '#0D2C68', accent: '#F4C129' },
  { id: 'forest-gold', label: 'Forest & Gold', primary: '#0F4C3A', accent: '#EAB308' },
  { id: 'crimson-cream', label: 'Crimson & Gold', primary: '#7F1D1D', accent: '#F5C451' },
  { id: 'maroon-silver', label: 'Maroon & Silver', primary: '#5B1932', accent: '#D6DBE2' },
  { id: 'emerald-amber', label: 'Emerald & Amber', primary: '#065F46', accent: '#F59E0B' },
  { id: 'sapphire-sky', label: 'Sapphire & Amber', primary: '#1E3A8A', accent: '#FBBF24' },
  { id: 'purple-gold', label: 'Royal Purple & Gold', primary: '#4C1D95', accent: '#F4C129' },
  { id: 'slate-sky', label: 'Charcoal & Sky', primary: '#1E293B', accent: '#38BDF8' },
] as const;

export interface ResolvedIdCardTheme {
  mode: StudentIdCardThemeMode;
  primary: string;
  primaryLight: string;
  primaryDark: string;
  accent: string;
  accentMid: string;
  accentEdge: string;
  headerTitleColor: string;
  headerSubtitleColor: string;
  headerTitleAutoWhite: boolean;
  pillTextColor: string;
  footerTextColor: string;
  labelColor: string;
  dividerColor: string;
  watermarkPrimary: string;
  watermarkAccent: string;
  crestPageFill: string;
  guillocheAccent: string;
  shadowRgba: string;
}

export interface ExtractedImageColors {
  primary: string;
  accent: string;
  swatches: string[];
}

export function normalizeHexColor(input: string | null | undefined, fallback: string): string {
  const raw = String(input || '').trim();
  const match3 = raw.match(/^#?([0-9a-fA-F]{3})$/);
  if (match3) {
    const [r, g, b] = match3[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const match6 = raw.match(/^#?([0-9a-fA-F]{6})$/);
  if (match6) {
    return `#${match6[1].toUpperCase()}`;
  }
  return fallback.toUpperCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHexColor(hex, DEFAULT_ID_CARD_PRIMARY).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h, s, l };
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hh < 60) [rn, gn, bn] = [c, x, 0];
  else if (hh < 120) [rn, gn, bn] = [x, c, 0];
  else if (hh < 180) [rn, gn, bn] = [0, c, x];
  else if (hh < 240) [rn, gn, bn] = [0, x, c];
  else if (hh < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return rgbToHex((rn + m) * 255, (gn + m) * 255, (bn + m) * 255);
}

function mixHex(a: string, b: string, weightB: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const t = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    ca.r + (cb.r - ca.r) * t,
    ca.g + (cb.g - ca.g) * t,
    ca.b + (cb.b - ca.b) * t,
  );
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** WCAG relative luminance (0..1) */
function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Ensures text on a white background meets strong legibility (>= 4.5:1)
 * without losing the school's brand hue.
 */
function ensurePrintReadableOnWhite(hex: string): string {
  let out = normalizeHexColor(hex, DEFAULT_ID_CARD_PRIMARY);
  let steps = 0;
  while (getContrastRatio(out, '#FFFFFF') < 4.5 && steps < 8) {
    out = mixHex(out, '#0F172A', 0.16);
    steps += 1;
  }
  return out;
}

/**
 * Resolves the exact color tokens used by all 4 CR80 views, SVG crests,
 * guilloche meshes, and 300-DPI PNG/PDF canvas exports.
 */
export function resolveIdCardTheme(
  config: Partial<StudentIdCardConfig> | null | undefined,
  school?: Partial<StudentIdCardSchoolInfo> | null,
): ResolvedIdCardTheme {
  const mode: StudentIdCardThemeMode =
    config?.themeMode === 'logo' ||
    config?.themeMode === 'preset' ||
    config?.themeMode === 'custom'
      ? config.themeMode
      : 'branding';

  let rawPrimary = DEFAULT_ID_CARD_PRIMARY;
  let rawAccent = DEFAULT_ID_CARD_ACCENT;

  if (mode === 'branding') {
    rawPrimary = normalizeHexColor(school?.primaryColor, DEFAULT_ID_CARD_PRIMARY);
    rawAccent = normalizeHexColor(school?.secondaryColor, DEFAULT_ID_CARD_ACCENT);
    // Avoid branding purple/indigo + identical blue pairing looking washed out
    if (getContrastRatio(rawPrimary, rawAccent) < 1.35) {
      rawAccent = DEFAULT_ID_CARD_ACCENT;
    }
  } else if (mode === 'preset') {
    const preset = ID_CARD_THEME_PRESETS.find((p) => p.id === config?.presetId);
    rawPrimary = normalizeHexColor(
      config?.primaryColor || preset?.primary,
      DEFAULT_ID_CARD_PRIMARY,
    );
    rawAccent = normalizeHexColor(
      config?.accentColor || preset?.accent,
      DEFAULT_ID_CARD_ACCENT,
    );
  } else {
    rawPrimary = normalizeHexColor(
      config?.primaryColor || school?.primaryColor,
      DEFAULT_ID_CARD_PRIMARY,
    );
    rawAccent = normalizeHexColor(
      config?.accentColor || school?.secondaryColor,
      DEFAULT_ID_CARD_ACCENT,
    );
  }

  const primary = rawPrimary;
  const primaryLight = mixHex(primary, '#FFFFFF', 0.08);
  const primaryDark = mixHex(primary, '#000000', 0.24);
  const accent = rawAccent;
  const accentMid = mixHex(accent, '#FFFFFF', 0.24);
  const accentEdge = mixHex(accent, '#000000', 0.08);

  // Header title prefers accent color if clearly readable; otherwise crisp white (or dark on pale headers)
  const accentContrast = getContrastRatio(accent, primary);
  const whiteContrast = getContrastRatio('#FFFFFF', primary);
  const darkContrast = getContrastRatio('#0F172A', primary);
  const headerSubtitleColor = whiteContrast >= darkContrast ? '#FFFFFF' : '#0F172A';
  let headerTitleColor = accent;
  let headerTitleAutoWhite = false;
  if (accentContrast < 3.0) {
    headerTitleColor = headerSubtitleColor;
    headerTitleAutoWhite = true;
  }

  // Pill badge text auto-contrasts against accent background
  const pillPrimaryContrast = getContrastRatio(primaryDark, accent);
  const pillDarkContrast = getContrastRatio('#0F172A', accent);
  const pillWhiteContrast = getContrastRatio('#FFFFFF', accent);
  const pillTextColor =
    pillPrimaryContrast >= 4.5
      ? primaryDark
      : pillDarkContrast >= pillWhiteContrast
        ? '#0F172A'
        : '#FFFFFF';

  const footerTextColor = whiteContrast >= darkContrast ? '#FFFFFF' : '#0F172A';
  const labelColor = ensurePrintReadableOnWhite(primary);
  const dividerColor =
    getContrastRatio(accent, '#FFFFFF') < 1.35 ? mixHex(accent, '#64748B', 0.35) : accent;

  return {
    mode,
    primary,
    primaryLight,
    primaryDark,
    accent,
    accentMid,
    accentEdge,
    headerTitleColor,
    headerSubtitleColor,
    headerTitleAutoWhite,
    pillTextColor,
    footerTextColor,
    labelColor,
    dividerColor,
    watermarkPrimary: mixHex(primary, '#FFFFFF', 0.25),
    watermarkAccent: mixHex(accent, '#FFFFFF', 0.25),
    crestPageFill: mixHex(accent, '#FFFFFF', 0.84),
    guillocheAccent: mixHex(accent, '#64748B', 0.22),
    shadowRgba: hexToRgba(primaryDark, 0.24),
  };
}

function colorDistance(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114);
}

function hueDistance(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return Math.min(d, 360 - d);
}

/**
 * Extracts a balanced Primary + Accent ID card palette and up to 6 dominant
 * swatches from an HTMLImageElement using pure client-side Canvas quantization.
 */
function extractColorsFromLoadedImage(img: HTMLImageElement): ExtractedImageColors {
  const sampleSize = 96;
  const ratio = img.width > 0 && img.height > 0 ? img.width / img.height : 1;
  const w = ratio >= 1 ? sampleSize : Math.max(16, Math.round(sampleSize * ratio));
  const h = ratio >= 1 ? Math.max(16, Math.round(sampleSize / ratio)) : sampleSize;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Color detection canvas is unavailable in this browser.');
  ctx.drawImage(img, 0, 0, w, h);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    throw new Error(
      'This image host blocks cross-origin color reading. Upload the logo file directly to extract its colors.',
    );
  }

  interface Bucket {
    rSum: number;
    gSum: number;
    bSum: number;
    count: number;
    score: number;
  }

  const buckets = new Map<string, Bucket>();
  const step = 20; // coarse quantization groups similar shades together

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 180) continue; // skip transparent background
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const { s, l } = rgbToHsl(r, g, b);

    // Ignore near-white paper backgrounds and pure black outlines with no chroma
    if (l > 0.91 && s < 0.25) continue;
    if (l < 0.06 && s < 0.25) continue;

    const qr = Math.round(r / step) * step;
    const qg = Math.round(g / step) * step;
    const qb = Math.round(b / step) * step;
    const key = `${qr},${qg},${qb}`;
    const weight = 0.65 + s * 2.2; // favor vibrant school emblem tones over dull grays

    const existing = buckets.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
      existing.score += weight;
    } else {
      buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1, score: weight });
    }
  }

  if (buckets.size === 0) {
    return {
      primary: DEFAULT_ID_CARD_PRIMARY,
      accent: DEFAULT_ID_CARD_ACCENT,
      swatches: [DEFAULT_ID_CARD_PRIMARY, DEFAULT_ID_CARD_ACCENT],
    };
  }

  const ranked = Array.from(buckets.values())
    .map((bk) => {
      const r = bk.rSum / bk.count;
      const g = bk.gSum / bk.count;
      const b = bk.bSum / bk.count;
      return {
        rgb: { r, g, b },
        hsl: rgbToHsl(r, g, b),
        hex: rgbToHex(r, g, b),
        score: bk.score,
      };
    })
    .sort((a, b) => b.score - a.score);

  // Deduplicate close neighbors into up to 6 distinct swatches
  const distinct: typeof ranked = [];
  for (const item of ranked) {
    if (distinct.every((d) => colorDistance(d.rgb, item.rgb) > 28)) {
      distinct.push(item);
      if (distinct.length >= 6) break;
    }
  }

  // Pick Primary: prefer a richer, darker dominant tone that anchors the ID header well
  const headerFriendly = distinct.find((d) => d.hsl.l >= 0.12 && d.hsl.l <= 0.56);
  const chosenPrimary = headerFriendly || distinct[0];
  let primaryHex = chosenPrimary.hex;
  if (chosenPrimary.hsl.l > 0.58) {
    primaryHex = hslToHex(chosenPrimary.hsl.h, Math.min(0.75, Math.max(0.35, chosenPrimary.hsl.s)), 0.3);
  }

  // Pick Accent: prefer a distinct dominant color with strong hue/luminance separation
  const accentCandidate = distinct.find(
    (d) =>
      d.hex !== chosenPrimary.hex &&
      (hueDistance(d.hsl.h, chosenPrimary.hsl.h) >= 35 ||
        colorDistance(d.rgb, chosenPrimary.rgb) >= 65),
  );

  let accentHex = accentCandidate?.hex;
  if (!accentHex) {
    // Monochromatic image: pair with refined gold or soft silver accent
    accentHex =
      hueDistance(chosenPrimary.hsl.h, 45) >= 35 ? DEFAULT_ID_CARD_ACCENT : '#CBD5E1';
  } else if (getContrastRatio(primaryHex, accentHex) < 2.2) {
    // Brighten accent slightly so chevron/pill pops cleanly off the dark header
    const ah = rgbToHsl(
      hexToRgb(accentHex).r,
      hexToRgb(accentHex).g,
      hexToRgb(accentHex).b,
    );
    accentHex = hslToHex(ah.h, Math.min(0.92, Math.max(0.45, ah.s)), 0.62);
  }

  const swatches = Array.from(
    new Set([primaryHex, accentHex, ...distinct.map((d) => d.hex)]),
  ).slice(0, 6);

  return {
    primary: primaryHex,
    accent: accentHex,
    swatches,
  };
}

export function extractThemeColorsFromImageUrl(url: string): Promise<ExtractedImageColors> {
  return new Promise((resolve, reject) => {
    if (!url || !url.trim()) {
      reject(new Error('No logo image is available to analyze.'));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => {
      reject(new Error('Timed out loading image. Please try uploading the image file directly.'));
    }, 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        resolve(extractColorsFromLoadedImage(img));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to extract image colors.'));
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(
        new Error(
          'Could not read colors from that image URL. Try uploading the logo image file directly.',
        ),
      );
    };
    img.src = url;
  });
}

export async function extractThemeColorsFromFile(file: File): Promise<{
  colors: ExtractedImageColors;
  previewUrl: string;
}> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a valid image file (PNG, JPG, WebP, or SVG).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be 5 MB or smaller.');
  }

  const previewUrl = URL.createObjectURL(file);
  try {
    const colors = await extractThemeColorsFromImageUrl(previewUrl);
    return { colors, previewUrl };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}
