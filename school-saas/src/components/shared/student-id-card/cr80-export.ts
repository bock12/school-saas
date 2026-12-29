'use client';

import {
  CR80_DIMENSIONS,
  type StudentIdCardConfig,
  type StudentIdCardData,
  type StudentIdCardOrientation,
  type StudentIdCardSchoolInfo,
} from '@/lib/types/student-id-card';
import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';
import { trimSignatureImageSource } from '@/lib/utils/signature-image';
import { buildQrMatrix, buildStudentVerifyUrl, encodeCode39Bars } from './id-card-codes';
import { hexToRgba, resolveIdCardTheme, type ResolvedIdCardTheme } from './id-card-theme';

/** 300 DPI pixel sizes for CR80 (ISO/IEC 7810 ID-1) */
const CANVAS_DIMS = {
  portrait: { width: 638, height: 1011 }, // 53.98mm × 85.6mm @ 300 DPI
  landscape: { width: 1011, height: 638 }, // 85.6mm × 53.98mm @ 300 DPI
} as const;

const MM_TO_PT = 72 / 25.4;

function loadImageSafe(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const done = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = window.setTimeout(() => done(null), 4000);
    img.onload = () => {
      window.clearTimeout(timer);
      done(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    img.src = src;
  });
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const imgRatio = img.width / (img.height || 1);
  const boxRatio = w / (h || 1);
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = Math.min((img.height - sh) * 0.15, img.height - sh); // bias toward head/top
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4,
): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) return lines;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function drawSchoolCrest(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  watermark = false,
  theme?: ResolvedIdCardTheme,
): void {
  const s = size / 120;
  const gold = watermark
    ? hexToRgba(theme?.watermarkAccent || '#C6A34A', 0.16)
    : theme?.accent || '#F4C129';
  const navy = watermark
    ? hexToRgba(theme?.watermarkPrimary || '#0D2C68', 0.13)
    : theme?.primaryDark || '#0B2457';
  const page = watermark ? 'rgba(226,232,240,0.22)' : theme?.crestPageFill || '#FFF7D6';
  ctx.save();
  ctx.translate(cx - 60 * s, cy - 62 * s);
  ctx.scale(s, s);

  // Laurels
  ctx.strokeStyle = gold;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(27, 92);
  ctx.bezierCurveTo(10, 73, 8, 40, 24, 18);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(93, 92);
  ctx.bezierCurveTo(110, 73, 112, 40, 96, 18);
  ctx.stroke();

  // Outer shield
  ctx.fillStyle = navy;
  ctx.strokeStyle = gold;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(32, 16);
  ctx.quadraticCurveTo(60, 10, 88, 16);
  ctx.lineTo(88, 58);
  ctx.bezierCurveTo(88, 80, 60, 96, 60, 96);
  ctx.bezierCurveTo(60, 96, 32, 80, 32, 58);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Flame
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(60, 23);
  ctx.bezierCurveTo(66, 30, 68, 36, 60, 42);
  ctx.bezierCurveTo(52, 36, 54, 30, 60, 23);
  ctx.fill();

  // Open book
  ctx.fillStyle = page;
  ctx.strokeStyle = gold;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(42, 50);
  ctx.quadraticCurveTo(51, 46, 60, 51);
  ctx.quadraticCurveTo(69, 46, 78, 50);
  ctx.lineTo(78, 66);
  ctx.quadraticCurveTo(69, 62, 60, 67);
  ctx.quadraticCurveTo(51, 62, 42, 66);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ribbon
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(17, 92);
  ctx.quadraticCurveTo(60, 111, 103, 92);
  ctx.lineTo(97, 104);
  ctx.quadraticCurveTo(60, 122, 23, 104);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/** Delicate guilloche security wave mesh matching GuillocheMeshSvg in id-card-codes.tsx. */
function drawGuillocheWaves(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  placement: 'portrait-front' | 'portrait-back' | 'landscape-front' | 'landscape-back',
  accentColor: string,
): void {
  const bands = 10;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';

  const strokeWave = (
    sx: number,
    sy: number,
    c1x: number,
    c1y: number,
    c2x: number,
    c2y: number,
    ex: number,
    ey: number,
    color: string,
    alpha: number,
    lw = 0.55,
  ) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, ex, ey);
    ctx.stroke();
  };

  if (placement === 'portrait-front') {
    ctx.scale(w / 300, h / 320);
    for (let i = 0; i < bands; i++) {
      strokeWave(-12, 18 + i * 7, 48, 35 + i * 10, 26, 125 - i * 6, -10, 175 + i * 3, accentColor, 0.34);
      strokeWave(312, 10 + i * 8, 242, 26 + i * 11, 230, 120 - i * 4, 312, 170 + i * 4, accentColor, 0.36);
      strokeWave(
        -10,
        248 + i * 3.5,
        70,
        215 + i * 7,
        170,
        288 - i * 3,
        310,
        242 + i * 4,
        i % 2 === 0 ? accentColor : '#94A3B8',
        0.32,
      );
    }
  } else if (placement === 'portrait-back') {
    ctx.scale(w / 300, h / 360);
    for (let i = 0; i < bands; i++) {
      strokeWave(
        135,
        -8,
        195,
        48 + i * 7,
        230,
        12 + i * 12,
        312,
        95 + i * 5,
        i % 2 === 0 ? accentColor : '#94A3B8',
        0.35,
      );
      strokeWave(
        -10,
        330 - i * 3,
        90,
        285 + i * 6,
        210,
        355 - i * 5,
        310,
        288 + i * 4,
        i % 2 === 0 ? accentColor : '#94A3B8',
        0.32,
      );
    }
  } else if (placement === 'landscape-front') {
    ctx.scale(w / 420, h / 200);
    for (let i = 0; i < bands; i++) {
      strokeWave(250, -8, 300, 40 + i * 8, 335, 18 + i * 12, 425, 88 + i * 6, accentColor, 0.34);
      strokeWave(
        140,
        206,
        210,
        145 + i * 6,
        310,
        196 - i * 5,
        425,
        140 + i * 5,
        i % 2 === 0 ? accentColor : '#94A3B8',
        0.32,
      );
    }
  } else {
    ctx.scale(w / 420, h / 200);
    for (let i = 0; i < bands; i++) {
      strokeWave(
        300,
        -8,
        340,
        55 + i * 8,
        360,
        18 + i * 10,
        428,
        105 + i * 6,
        i % 2 === 0 ? accentColor : '#94A3B8',
        0.32,
      );
      strokeWave(
        -10,
        162 + i * 4,
        110,
        125 + i * 6,
        260,
        196 - i * 4,
        428,
        155 + i * 3,
        i % 2 === 0 ? accentColor : '#94A3B8',
        0.28,
      );
    }
  }

  ctx.restore();
}

/** Crisp red house badge icon matching Lucide Home icon on Landscape front card. */
function drawHouseIcon(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#DC2626';
  ctx.strokeStyle = '#B91C1C';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(3, 10.5);
  ctx.lineTo(12, 3);
  ctx.lineTo(21, 10.5);
  ctx.lineTo(21, 20);
  ctx.quadraticCurveTo(21, 21, 20, 21);
  ctx.lineTo(4, 21);
  ctx.quadraticCurveTo(3, 21, 3, 20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Doorway cutout
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(9.5, 13.5, 5, 7);
  ctx.restore();
}

function drawArcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  clockwise: boolean,
): void {
  const chars = text.split('');
  if (chars.length === 0) return;
  const totalSpan = endAngle - startAngle;
  const step = totalSpan / Math.max(chars.length - 1, 1);
  for (let i = 0; i < chars.length; i++) {
    const angle = startAngle + i * step;
    ctx.save();
    ctx.translate(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle));
    ctx.rotate(angle + (clockwise ? Math.PI / 2 : -Math.PI / 2));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }
}

function drawCircularSealQr(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  schoolName: string,
  token: string,
): void {
  const r = size / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.97, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(241,245,249,0.94)';
  ctx.fill();
  ctx.strokeStyle = '#9CA3AF';
  ctx.lineWidth = Math.max(1.4, size * 0.013);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.68, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#9CA3AF';
  ctx.lineWidth = Math.max(1, size * 0.009);
  ctx.stroke();

  // Curved stamp text
  ctx.fillStyle = '#4B5563';
  ctx.font = `700 ${Math.round(size * 0.068)}px system-ui, -apple-system, sans-serif`;
  const topLabel = schoolName.toUpperCase().slice(0, 24);
  drawArcText(ctx, topLabel, cx, cy, r * 0.82, -Math.PI * 0.86, -Math.PI * 0.14, true);
  ctx.font = `700 ${Math.round(size * 0.062)}px system-ui, -apple-system, sans-serif`;
  drawArcText(ctx, '• STUDENT VERIFICATION •', cx, cy, r * 0.83, Math.PI * 0.82, Math.PI * 0.18, false);

  // Embedded scannable ISO/IEC 18004 QR code with crisp quiet zone inside inner ring
  const matrix = buildQrMatrix(token);
  const n = matrix.length;
  const qrSize = size * 0.43;
  const quietPad = size * 0.02;
  const cell = qrSize / n;
  const ox = cx - qrSize / 2;
  const oy = cy - qrSize / 2;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(ox - quietPad, oy - quietPad, qrSize + quietPad * 2, qrSize + quietPad * 2);
  ctx.fillStyle = '#111827';
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (matrix[row][col]) {
        ctx.fillRect(ox + col * cell, oy + row * cell, cell + 0.45, cell + 0.45);
      }
    }
  }
  ctx.restore();
}

function drawCode39Barcode(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  w: number,
  h: number,
  textSize: number,
): void {
  const enc = encodeCode39Bars(value);
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  roundedRectPath(ctx, x, y, w, h, 4);
  ctx.fill();

  const padX = Math.max(8, w * 0.04);
  const padTop = Math.max(5, h * 0.08);
  const barH = h - padTop - textSize - 8;
  const scaleX = (w - padX * 2) / enc.totalWidth;

  ctx.fillStyle = '#111827';
  for (const bar of enc.bars) {
    ctx.fillRect(x + padX + bar.x * scaleX, y + padTop, Math.max(1, bar.width * scaleX), barH);
  }
  ctx.font = `600 ${textSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`*${enc.value}*`, x + w / 2, y + h - 3);
  ctx.restore();
}

function getInitials(fullName: string): string {
  return (
    fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || 'ST'
  );
}

function formatClassLabel(className: string, sectionName?: string | null): string {
  const cls = (className || '').trim();
  const sec = (sectionName || '').trim();
  if (!cls && !sec) return 'Unassigned';
  if (!sec) return cls;
  if (cls.toLowerCase().includes(sec.toLowerCase())) return cls;
  return `${cls} (${sec})`;
}

export interface Cr80ExportOptions {
  student: StudentIdCardData;
  school: StudentIdCardSchoolInfo;
  config: StudentIdCardConfig;
  orientation: StudentIdCardOrientation;
  side: 'front' | 'back';
}

export async function renderCr80SideToCanvas({
  student,
  school,
  config,
  orientation,
  side,
}: Cr80ExportOptions): Promise<HTMLCanvasElement> {
  const { width: W, height: H } = CANVAS_DIMS[orientation];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  const [avatarImg, logoImg, principalSigImg] = await Promise.all([
    loadImageSafe(student.avatarUrl),
    loadImageSafe(school.logoUrl),
    loadImageSafe(sanitizeSignatureDataUrl(config.principalSignatureUrl)),
  ]);

  const theme = resolveIdCardTheme(config, school);
  const schoolUpper = (school.name || 'Greenwood High School').toUpperCase();
  const locUpper = (config.schoolLocation || 'Freetown, Sierra Leone').toUpperCase();
  const classLabel = formatClassLabel(student.className, student.sectionName);
  const qrToken = buildStudentVerifyUrl(
    school,
    student.admissionNumber,
    student.qrToken || `${config.verifiedPrefix}:${student.admissionNumber}`,
    student.cardSerial,
  );
  const initials = getInitials(student.fullName);
  const guardianName = student.guardianName || 'School Registry';
  const guardianRel = student.guardianRelationship || 'Primary Guardian';
  const guardianPhone = student.guardianPhone || config.schoolPhone;
  const address = student.address || config.schoolLocation;

  // Fill full canvas white first so JPEG-in-PDF exports never render black corners outside the rounded clip
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Clip rounded card base
  ctx.save();
  ctx.fillStyle = '#FCFCFD';
  roundedRectPath(ctx, 0, 0, W, H, orientation === 'portrait' ? 30 : 32);
  ctx.fill();
  ctx.clip();

  if (orientation === 'portrait' && side === 'front') {
    // Primary top with sharp double-accent chevron
    const grad = ctx.createLinearGradient(0, 0, 0, 440);
    grad.addColorStop(0, theme.primaryLight);
    grad.addColorStop(1, theme.primaryDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 336);
    ctx.lineTo(W / 2, 469);
    ctx.lineTo(0, 336);
    ctx.closePath();
    ctx.fill();

    // Thick accent chevron
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.moveTo(0, 335);
    ctx.lineTo(W / 2, 467);
    ctx.lineTo(W, 335);
    ctx.lineTo(W, 380);
    ctx.lineTo(W / 2, 505);
    ctx.lineTo(0, 380);
    ctx.closePath();
    ctx.fill();

    // Thin parallel accent line above chevron
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 316);
    ctx.lineTo(W / 2, 448);
    ctx.lineTo(W, 316);
    ctx.stroke();

    // Guilloche security waves matching on-screen card
    drawGuillocheWaves(ctx, 0, H * 0.36, W, H * 0.575, 'portrait-front', theme.guillocheAccent);

    // Watermark
    drawSchoolCrest(ctx, W / 2, H * 0.735, 310, true, theme);

    // Lanyard slot
    if (config.showLanyardSlot) {
      ctx.fillStyle = '#ECEFF3';
      ctx.strokeStyle = 'rgba(15,23,42,0.28)';
      ctx.lineWidth = 2;
      roundedRectPath(ctx, W * 0.392, H * 0.025, W * 0.215, H * 0.032, 20);
      ctx.fill();
      ctx.stroke();
    }

    // Header crest + text
    if (logoImg) {
      ctx.drawImage(logoImg, 38, 92, 106, 106);
    } else {
      drawSchoolCrest(ctx, 92, 146, 110, false, theme);
    }
    ctx.fillStyle = theme.headerTitleColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '900 32px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateText(ctx, schoolUpper, W - 200), 160, 108);
    ctx.fillStyle = theme.headerSubtitleColor;
    ctx.font = '600 21px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateText(ctx, locUpper, W - 200), 160, 150);

    // Pill badge
    const pillW = 420;
    const pillH = 44;
    ctx.fillStyle = theme.accent;
    roundedRectPath(ctx, (W - pillW) / 2, 212, pillW, pillH, 22);
    ctx.fill();
    ctx.fillStyle = theme.pillTextColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 25px system-ui, -apple-system, sans-serif';
    ctx.fillText('STUDENT IDENTITY CARD', W / 2, 234);

    // Academic year
    ctx.fillStyle = theme.headerSubtitleColor;
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`ACADEMIC YEAR ${config.academicYear.toUpperCase()}`, W / 2, 280);

    // Triple-rim photo frame
    const pw = 272;
    const ph = 282;
    const px = (W - pw) / 2;
    const py = 308;
    ctx.fillStyle = theme.primaryDark;
    roundedRectPath(ctx, px, py, pw, ph, 26);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    roundedRectPath(ctx, px + 5, py + 5, pw - 10, ph - 10, 22);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    roundedRectPath(ctx, px + 11, py + 11, pw - 22, ph - 22, 18);
    ctx.fill();
    ctx.save();
    roundedRectPath(ctx, px + 16, py + 16, pw - 32, ph - 32, 14);
    ctx.clip();
    if (avatarImg) {
      drawCoverImage(ctx, avatarImg, px + 16, py + 16, pw - 32, ph - 32);
    } else {
      ctx.fillStyle = '#E8EBEF';
      ctx.fillRect(px + 16, py + 16, pw - 32, ph - 32);
      ctx.fillStyle = theme.labelColor;
      ctx.font = '900 72px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, W / 2, py + ph / 2);
    }
    ctx.restore();

    // Student name + divider
    ctx.fillStyle = theme.labelColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = '900 44px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateText(ctx, student.fullName.toUpperCase(), W - 76), W / 2, 616);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(38, 672, W - 76, 3.5);

    // Detail rows
    const rows: Array<[string, string]> = [
      ['Student ID:', student.admissionNumber || '—'],
      ['Class:', classLabel],
    ];
    if (config.showHouse) rows.push(['House:', student.houseName || '—']);
    rows.push(['Valid Thru:', config.validThruLabel]);
    if (config.showBloodGroup) rows.push(['Blood Group:', student.bloodGroup || '—']);

    let ry = 694;
    const rowStep = rows.length >= 5 ? 36 : 42;
    ctx.textAlign = 'left';
    for (const [label, val] of rows) {
      ctx.fillStyle = theme.labelColor;
      ctx.font = '800 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, 38, ry);
      ctx.fillStyle = '#111827';
      ctx.font = '600 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(truncateText(ctx, val, W - 365), 210, ry);
      ry += rowStep;
    }

    // Circular verification seal QR
    drawCircularSealQr(ctx, W - 126, H - 186, 210, school.name, qrToken);

    // Footer rule & Principal signature
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(0, H - 89, W, 3);
    ctx.fillStyle = '#1E293B';
    ctx.font = '500 15px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('Principal Signature:', 36, H - 56);
    if (principalSigImg) {
      const sigSrc = trimSignatureImageSource(principalSigImg, 4);
      const boxW = 240;
      const boxH = 40;
      const scale = Math.min(boxW / Math.max(1, sigSrc.width), boxH / Math.max(1, sigSrc.height));
      const dw = Math.round(sigSrc.width * scale);
      const dh = Math.round(sigSrc.height * scale);
      ctx.drawImage(sigSrc, 174, Math.round(H - 57 - dh / 2), dw, dh);
    } else {
      ctx.fillStyle = theme.labelColor;
      ctx.font = 'italic 600 26px "Brush Script MT", "Segoe Script", Georgia, serif';
      ctx.fillText(truncateText(ctx, config.principalName, 240), 174, H - 57);
    }
    ctx.fillStyle = '#1E293B';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${config.principalName} • ${config.principalTitle}`, 36, H - 29);

    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'right';
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    const verifiedFooterText = student.cardSerial
      ? `${student.cardSerial}${student.cardVersion ? ` · v${student.cardVersion}` : ''}`
      : `VERIFIED ID • ${config.verifiedPrefix}`;
    ctx.fillText(verifiedFooterText, W - 36, H - 29);
  } else if (orientation === 'portrait' && side === 'back') {
    // Top white margin & slot
    if (config.showLanyardSlot) {
      ctx.fillStyle = '#DCE1E7';
      ctx.strokeStyle = 'rgba(100,116,139,0.5)';
      ctx.lineWidth = 2;
      roundedRectPath(ctx, W * 0.392, H * 0.036, W * 0.215, H * 0.034, 20);
      ctx.fill();
      ctx.stroke();
    }

    // Magnetic stripe + accent trim
    let cursorY = 106;
    if (config.showMagneticStripe) {
      ctx.fillStyle = '#1C1A18';
      ctx.fillRect(0, cursorY, W, 86);
      cursorY += 86;
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, cursorY, W, 11);
      cursorY += 11;
    } else {
      ctx.fillStyle = theme.primary;
      ctx.fillRect(0, cursorY, W, 16);
      cursorY += 16;
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, cursorY, W, 9);
      cursorY += 9;
    }

    // Guilloche security waves in body section
    drawGuillocheWaves(ctx, 0, cursorY, W, H - cursorY - 64, 'portrait-back', theme.guillocheAccent);

    drawSchoolCrest(ctx, W * 0.68, H * 0.56, 290, true, theme);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let y = cursorY + 34;
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('EMERGENCY CONTACTS', 42, y);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(42, y + 29, 250, 3.5);
    y += 42;
    ctx.fillStyle = '#111827';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText('EMERGENCY CONTACT', 42, y);
    y += 24;
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 17px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, guardianName, W - 84), 42, y);
    y += 23;
    ctx.fillText(truncateText(ctx, `Relationship: ${guardianRel}`, W - 84), 42, y);
    y += 23;
    ctx.fillText(`Phone: ${guardianPhone}`, 42, y);
    y += 23;
    if (student.altContactPhone) {
      ctx.fillText(
        truncateText(
          ctx,
          `Alternative: ${student.altContactPhone}${student.altContactName ? ` (${student.altContactName})` : ''}`,
          W - 84,
        ),
        42,
        y,
      );
      y += 23;
    }

    y += 18;
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('STUDENT ADDRESS', 42, y);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(42, y + 29, 210, 3.5);
    y += 42;
    ctx.fillStyle = '#111827';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText('RESIDENTIAL ADDRESS', 42, y);
    y += 24;
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 17px system-ui, sans-serif';
    for (const line of wrapLines(ctx, address, W - 84, 2)) {
      ctx.fillText(line, 42, y);
      y += 23;
    }

    y += 16;
    ctx.fillStyle = '#111827';
    ctx.font = '800 16.5px system-ui, sans-serif';
    ctx.fillText('TERMS & CONDITIONS', 42, y);
    y += 24;
    ctx.font = '500 15.5px system-ui, sans-serif';
    ctx.fillStyle = '#1F2937';
    const terms = [
      `1. This card is the property of ${school.name} and is non-transferable.`,
      '2. Students must wear and display this ID visibly at all times while on campus.',
      '3. If found, please return to the school Registry Office.',
      '4. Report lost or stolen cards immediately. Replacement fees apply.',
    ];
    for (const t of terms) {
      for (const line of wrapLines(ctx, t, W - 84, 2)) {
        ctx.fillText(line, 42, y);
        y += 20;
      }
      y += 4;
    }

    // Campus Contact + Barcode
    ctx.textAlign = 'center';
    ctx.fillStyle = '#111827';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText('CAMPUS CONTACT & INQUIRIES', W / 2, H - 248);
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 15px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `Email: ${config.schoolEmail}`, W - 70), W / 2, H - 224);
    ctx.fillText(truncateText(ctx, `Web: ${config.schoolWebsite}`, W - 70), W / 2, H - 204);
    ctx.fillText(`Phone: ${config.schoolPhone}`, W / 2, H - 184);

    drawCode39Barcode(ctx, student.admissionNumber, 46, H - 152, W - 92, 76, 17);

    // Primary Footer
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, H - 64, W, 6);
    const fGrad = ctx.createLinearGradient(0, H - 58, 0, H);
    fGrad.addColorStop(0, theme.primaryLight);
    fGrad.addColorStop(1, theme.primaryDark);
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, H - 58, W, 58);
    ctx.fillStyle = theme.footerTextColor;
    ctx.textAlign = 'center';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `${schoolUpper} • ${locUpper}`, W - 30), W / 2, H - 46);
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, `FOUNDED ${config.foundedYear} • ${config.motto.toUpperCase()}`, W - 30),
      W / 2,
      H - 24,
    );
  } else if (orientation === 'landscape' && side === 'front') {
    // Sweeping Primary Header
    const grad = ctx.createLinearGradient(0, 0, W, 240);
    grad.addColorStop(0, theme.primaryLight);
    grad.addColorStop(1, theme.primaryDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 192);
    ctx.bezierCurveTo(W * 0.73, 140, W * 0.33, 248, 0, 194);
    ctx.closePath();
    ctx.fill();

    // Sweeping metallic accent wave
    const waveGrad = ctx.createLinearGradient(0, 0, W, 0);
    waveGrad.addColorStop(0, theme.accentEdge);
    waveGrad.addColorStop(0.5, theme.accentMid);
    waveGrad.addColorStop(1, theme.accentEdge);
    ctx.fillStyle = waveGrad;
    ctx.beginPath();
    ctx.moveTo(0, 194);
    ctx.bezierCurveTo(W * 0.33, 248, W * 0.73, 140, W, 192);
    ctx.lineTo(W, 218);
    ctx.bezierCurveTo(W * 0.73, 162, W * 0.33, 266, 0, 212);
    ctx.closePath();
    ctx.fill();

    // Guilloche security waves on right side
    drawGuillocheWaves(ctx, 0, H * 0.3, W, H * 0.7, 'landscape-front', theme.guillocheAccent);

    drawSchoolCrest(ctx, W * 0.69, H * 0.73, 250, true, theme);

    if (config.showLanyardSlot) {
      ctx.fillStyle = '#CBD2DA';
      ctx.strokeStyle = 'rgba(15,23,42,0.34)';
      ctx.lineWidth = 2;
      roundedRectPath(ctx, W * 0.432, H * 0.034, W * 0.135, H * 0.054, 18);
      ctx.fill();
      ctx.stroke();
    }

    if (logoImg) {
      ctx.drawImage(logoImg, 46, 54, 102, 102);
    } else {
      drawSchoolCrest(ctx, 97, 106, 106, false, theme);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.headerTitleColor;
    ctx.font = '900 32px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, schoolUpper, 430), 166, 66);
    ctx.fillStyle = theme.headerSubtitleColor;
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, locUpper, 430), 166, 106);
    ctx.font = '500 17px system-ui, sans-serif';
    ctx.fillText(`FOUNDED ${config.foundedYear}`, 166, 134);

    // Pill right
    const pillW = 290;
    ctx.fillStyle = theme.accent;
    roundedRectPath(ctx, W - 46 - pillW, 64, pillW, 38, 19);
    ctx.fill();
    ctx.fillStyle = theme.pillTextColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.fillText('STUDENT IDENTITY CARD', W - 46 - pillW / 2, 83);
    ctx.fillStyle = theme.headerSubtitleColor;
    ctx.textAlign = 'right';
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.fillText(`ACADEMIC YEAR ${config.academicYear.toUpperCase()}`, W - 46, 124);

    // Photo frame
    const px = 46;
    const py = 232;
    const pw = 248;
    const ph = 268;
    ctx.fillStyle = theme.primaryDark;
    roundedRectPath(ctx, px, py, pw, ph, 22);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    roundedRectPath(ctx, px + 5, py + 5, pw - 10, ph - 10, 18);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    roundedRectPath(ctx, px + 11, py + 11, pw - 22, ph - 22, 14);
    ctx.fill();
    ctx.save();
    roundedRectPath(ctx, px + 16, py + 16, pw - 32, ph - 32, 11);
    ctx.clip();
    if (avatarImg) {
      drawCoverImage(ctx, avatarImg, px + 16, py + 16, pw - 32, ph - 32);
    } else {
      ctx.fillStyle = '#E8EBEF';
      ctx.fillRect(px + 16, py + 16, pw - 32, ph - 32);
      ctx.fillStyle = theme.labelColor;
      ctx.font = '900 68px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, px + pw / 2, py + ph / 2);
    }
    ctx.restore();

    // Principal signature bottom-left
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1E293B';
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText('Principal Signature:', 46, H - 62);
    if (principalSigImg) {
      const sigSrc = trimSignatureImageSource(principalSigImg, 4);
      const boxW = 260;
      const boxH = 42;
      const scale = Math.min(boxW / Math.max(1, sigSrc.width), boxH / Math.max(1, sigSrc.height));
      const dw = Math.round(sigSrc.width * scale);
      const dh = Math.round(sigSrc.height * scale);
      ctx.drawImage(sigSrc, 210, Math.round(H - 63 - dh / 2), dw, dh);
    } else {
      ctx.fillStyle = theme.labelColor;
      ctx.font = 'italic 600 28px "Brush Script MT", "Segoe Script", Georgia, serif';
      ctx.fillText(truncateText(ctx, config.principalName, 260), 210, H - 63);
    }
    ctx.fillStyle = '#1E293B';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText(`${config.principalName} • ${config.principalTitle}`, 46, H - 30);

    // Name + rows
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, student.fullName.toUpperCase(), W - 380), 336, 246);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(336, 302, W - 382, 3.5);

    const rows: Array<[string, string]> = [
      ['STUDENT ID:', student.admissionNumber || '—'],
      ['CLASS:', classLabel],
    ];
    if (config.showHouse) rows.push(['HOUSE:', student.houseName || '—']);
    rows.push(['VALID UNTIL:', config.validThruLabel]);
    if (config.showBloodGroup) rows.push(['BLOOD GROUP:', student.bloodGroup || '—']);

    let ry = 324;
    for (const [lbl, val] of rows) {
      ctx.fillStyle = theme.labelColor;
      ctx.font = '800 23px system-ui, sans-serif';
      ctx.fillText(lbl, 336, ry);
      ctx.fillStyle = '#111827';
      ctx.font = '700 23px system-ui, sans-serif';
      const isHouseRow = lbl === 'HOUSE:' && Boolean(student.houseName);
      const maxValWidth = isHouseRow ? 236 : 265;
      const renderedVal = truncateText(ctx, val, maxValWidth);
      ctx.fillText(renderedVal, 524, ry);
      if (isHouseRow) {
        const textW = ctx.measureText(renderedVal).width;
        drawHouseIcon(ctx, 524 + textW + 8, ry - 1, 22);
      }
      ry += 38;
    }

    drawCircularSealQr(ctx, W - 140, H - 142, 214, school.name, qrToken);
  } else {
    // LANDSCAPE BACK
    if (config.showLanyardSlot) {
      ctx.fillStyle = '#DCE1E7';
      ctx.strokeStyle = 'rgba(100,116,139,0.5)';
      ctx.lineWidth = 2;
      roundedRectPath(ctx, W * 0.432, H * 0.038, W * 0.135, H * 0.056, 18);
      ctx.fill();
      ctx.stroke();
    }

    let cursorY = 86;
    if (config.showMagneticStripe) {
      ctx.fillStyle = '#1C1A18';
      ctx.fillRect(0, cursorY, W, 88);
      cursorY += 88;
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, cursorY, W, 11);
      cursorY += 11;
    } else {
      ctx.fillStyle = theme.primary;
      ctx.fillRect(0, cursorY, W, 18);
      cursorY += 18;
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, cursorY, W, 9);
      cursorY += 9;
    }

    // Guilloche security waves in body section
    drawGuillocheWaves(ctx, 0, cursorY, W, H - cursorY - 54, 'landscape-back', theme.guillocheAccent);

    drawSchoolCrest(ctx, W / 2, H * 0.56, 260, true, theme);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let ly = cursorY + 34;
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillText('EMERGENCY CONTACTS', 46, ly);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(46, ly + 29, 260, 3.5);
    ly += 42;
    ctx.fillStyle = '#111827';
    ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText('EMERGENCY CONTACT', 46, ly);
    ly += 24;
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `${guardianName} (${guardianRel})`, 460), 46, ly);
    ly += 24;
    ctx.fillText(`Phone: ${guardianPhone}`, 46, ly);
    ly += 38;

    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 21px system-ui, sans-serif';
    ctx.fillText('RESIDENTIAL ADDRESS', 46, ly);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(46, ly + 26, 230, 3.5);
    ly += 38;
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 17.5px system-ui, sans-serif';
    for (const line of wrapLines(ctx, address, 450, 2)) {
      ctx.fillText(line, 46, ly);
      ly += 23;
    }

    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillText('CAMPUS CONTACT & INQUIRIES', 46, H - 122);
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 17px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `Email: ${config.schoolEmail}`, 460), 46, H - 98);
    ctx.fillText(
      truncateText(ctx, `Web: ${config.schoolWebsite} • Tel: ${config.schoolPhone}`, 460),
      46,
      H - 76,
    );

    // Right Column
    const rx = 540;
    let ry = cursorY + 34;
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillText('TERMS & REGULATIONS', rx, ry);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(rx, ry + 29, 265, 3.5);
    ry += 42;
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 17px system-ui, sans-serif';
    const terms = [
      `1. Property of ${school.name}; non-transferable.`,
      '2. Must be visibly displayed on campus.',
      '3. If found, return to the School Registry.',
      '4. Report loss immediately; replacement fee applies.',
    ];
    for (const t of terms) {
      for (const line of wrapLines(ctx, t, W - rx - 46, 2)) {
        ctx.fillText(line, rx, ry);
        ry += 22;
      }
      ry += 5;
    }

    drawCode39Barcode(ctx, student.admissionNumber, rx, H - 150, W - rx - 46, 80, 17);

    // Bottom Primary Bar
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, H - 54, W, 6);
    const fGrad = ctx.createLinearGradient(0, H - 48, 0, H);
    fGrad.addColorStop(0, theme.primaryLight);
    fGrad.addColorStop(1, theme.primaryDark);
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, H - 48, W, 48);
    ctx.fillStyle = theme.footerTextColor;
    ctx.textAlign = 'center';
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, `${schoolUpper} • ${locUpper} • FOUNDED ${config.foundedYear}`, W - 40),
      W / 2,
      H - 31,
    );
  }

  ctx.restore();
  // Subtle edge hairline so white card areas remain clearly defined on white A4 sheets
  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
  ctx.lineWidth = 2;
  roundedRectPath(ctx, 1, 1, W - 2, H - 2, orientation === 'portrait' ? 29 : 31);
  ctx.stroke();
  ctx.restore();
  return canvas;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

interface PdfImagePlacement {
  bytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  xPt: number;
  yPt: number; // PDF origin is bottom-left
  wPt: number;
  hPt: number;
}

interface PdfPageSpec {
  widthPt: number;
  heightPt: number;
  images: PdfImagePlacement[];
  extraContent?: string;
}

/**
 * Pure, dependency-free ISO PDF 1.4 generator embedding crisp 300-DPI JPEG images
 * at exact millimetre dimensions (CR80 single-card pages or A4 cut-sheet).
 */
function buildPdfDocument(pages: PdfPageSpec[]): Blob {
  const enc = new TextEncoder();
  const objects: Array<{ id: number; data: Uint8Array }> = [];
  let nextId = 1;
  const alloc = () => nextId++;

  const catalogId = alloc();
  const pagesId = alloc();
  const fontId = alloc();
  const pageIds: number[] = [];

  for (const page of pages) {
    const imgObjIds: number[] = [];
    for (const img of page.images) {
      const id = alloc();
      imgObjIds.push(id);
      const header = enc.encode(
        `<< /Type /XObject /Subtype /Image /Width ${img.pixelWidth} /Height ${img.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`,
      );
      const footer = enc.encode('\nendstream');
      objects.push({ id, data: concatBytes([header, img.bytes, footer]) });
    }

    let content = page.extraContent ? `${page.extraContent}\n` : '';
    page.images.forEach((img, i) => {
      content += `q ${img.wPt.toFixed(2)} 0 0 ${img.hPt.toFixed(2)} ${img.xPt.toFixed(2)} ${img.yPt.toFixed(2)} cm /Im${i} Do Q\n`;
    });
    const contentBytes = enc.encode(content);
    const contentId = alloc();
    objects.push({
      id: contentId,
      data: concatBytes([
        enc.encode(`<< /Length ${contentBytes.length} >>\nstream\n`),
        contentBytes,
        enc.encode('\nendstream'),
      ]),
    });

    const xObjDict = imgObjIds.map((id, i) => `/Im${i} ${id} 0 R`).join(' ');
    const pageId = alloc();
    pageIds.push(pageId);
    objects.push({
      id: pageId,
      data: enc.encode(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.widthPt.toFixed(2)} ${page.heightPt.toFixed(2)}] /Resources << /XObject << ${xObjDict} >> /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    });
  }

  objects.push({
    id: fontId,
    data: enc.encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'),
  });
  objects.push({
    id: pagesId,
    data: enc.encode(
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
    ),
  });
  objects.push({
    id: catalogId,
    data: enc.encode(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`),
  });

  objects.sort((a, b) => a.id - b.id);

  const chunks: Uint8Array[] = [enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
  const offsets: number[] = [0];
  let cursor = chunks[0].length;

  for (const obj of objects) {
    offsets[obj.id] = cursor;
    const head = enc.encode(`${obj.id} 0 obj\n`);
    const tail = enc.encode('\nendobj\n');
    chunks.push(head, obj.data, tail);
    cursor += head.length + obj.data.length + tail.length;
  }

  const xrefOffset = cursor;
  let xref = `xref\n0 ${nextId}\n0000000000 65535 f \n`;
  for (let i = 1; i < nextId; i++) {
    xref += `${String(offsets[i] || 0).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${nextId} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  chunks.push(enc.encode(xref));

  const merged = concatBytes(chunks);
  return new Blob([merged.buffer.slice(merged.byteOffset, merged.byteOffset + merged.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
}

function pdfEscape(str: string): string {
  return String(str || '').replace(/[^\x20-\x7E]/g, '').replace(/[()\\]/g, '\\$&');
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.replace(/[^a-zA-Z0-9\-_.]/g, '-');
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadCr80Png(opts: Cr80ExportOptions): Promise<void> {
  const canvas = await renderCr80SideToCanvas(opts);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png', 1.0),
  );
  if (!blob) throw new Error('Unable to generate PNG image.');
  triggerBlobDownload(
    blob,
    `student-id-${opts.student.admissionNumber || opts.student.id}-${opts.orientation}-${opts.side}.png`,
  );
}

export async function downloadCr80Pdf(
  opts: Omit<Cr80ExportOptions, 'side'>,
  sheet: 'exact' | 'a4' = 'exact',
): Promise<void> {
  const [frontCanvas, backCanvas] = await Promise.all([
    renderCr80SideToCanvas({ ...opts, side: 'front' }),
    renderCr80SideToCanvas({ ...opts, side: 'back' }),
  ]);
  const frontBytes = dataUrlToBytes(frontCanvas.toDataURL('image/jpeg', 0.96));
  const backBytes = dataUrlToBytes(backCanvas.toDataURL('image/jpeg', 0.96));
  const dims = CR80_DIMENSIONS[opts.orientation];
  const cardW = dims.widthMm * MM_TO_PT;
  const cardH = dims.heightMm * MM_TO_PT;

  let pdf: Blob;
  if (sheet === 'exact') {
    pdf = buildPdfDocument([
      {
        widthPt: cardW,
        heightPt: cardH,
        images: [
          {
            bytes: frontBytes,
            pixelWidth: frontCanvas.width,
            pixelHeight: frontCanvas.height,
            xPt: 0,
            yPt: 0,
            wPt: cardW,
            hPt: cardH,
          },
        ],
      },
      {
        widthPt: cardW,
        heightPt: cardH,
        images: [
          {
            bytes: backBytes,
            pixelWidth: backCanvas.width,
            pixelHeight: backCanvas.height,
            xPt: 0,
            yPt: 0,
            wPt: cardW,
            hPt: cardH,
          },
        ],
      },
    ]);
  } else {
    // A4 Portrait (210 × 297 mm) with exact 100% CR80 physical cards + dashed crop guides
    const a4W = 210 * MM_TO_PT;
    const a4H = 297 * MM_TO_PT;
    const gap = 14 * MM_TO_PT;
    let fx: number;
    let fy: number;
    let bx: number;
    let by: number;

    if (opts.orientation === 'portrait') {
      const totalW = cardW * 2 + gap;
      fx = (a4W - totalW) / 2;
      bx = fx + cardW + gap;
      fy = a4H - 65 * MM_TO_PT - cardH;
      by = fy;
    } else {
      fx = (a4W - cardW) / 2;
      bx = fx;
      fy = a4H - 62 * MM_TO_PT - cardH;
      by = fy - cardH - gap - 8 * MM_TO_PT;
    }

    const pdfTheme = resolveIdCardTheme(opts.config, opts.school);
    const pr = parseInt(pdfTheme.labelColor.slice(1, 3), 16) / 255;
    const pg = parseInt(pdfTheme.labelColor.slice(3, 5), 16) / 255;
    const pb = parseInt(pdfTheme.labelColor.slice(5, 7), 16) / 255;
    const header = pdfEscape(`${opts.school.name.toUpperCase()} - CR80 STUDENT ID CARD (${opts.orientation.toUpperCase()})`);
    const sub = pdfEscape(`${opts.student.fullName} | ID: ${opts.student.admissionNumber} | Print at 100% scale (${dims.widthMm} x ${dims.heightMm} mm)`);
    const extra = [
      'q',
      `${pr.toFixed(2)} ${pg.toFixed(2)} ${pb.toFixed(2)} rg`,
      `BT /F1 13 Tf 48 ${(a4H - 42).toFixed(1)} Td (${header}) Tj ET`,
      '0.32 0.36 0.44 rg',
      `BT /F1 8.5 Tf 48 ${(a4H - 58).toFixed(1)} Td (${sub}) Tj ET`,
      '0.45 0.49 0.56 rg',
      `BT /F1 8 Tf ${fx.toFixed(1)} ${(fy + cardH + 6).toFixed(1)} Td (FRONT) Tj ET`,
      `BT /F1 8 Tf ${bx.toFixed(1)} ${(by + cardH + 6).toFixed(1)} Td (BACK) Tj ET`,
      '0.58 0.63 0.70 RG 0.6 w [3 3] 0 d',
      `${(fx - 2).toFixed(2)} ${(fy - 2).toFixed(2)} ${(cardW + 4).toFixed(2)} ${(cardH + 4).toFixed(2)} re S`,
      `${(bx - 2).toFixed(2)} ${(by - 2).toFixed(2)} ${(cardW + 4).toFixed(2)} ${(cardH + 4).toFixed(2)} re S`,
      'Q',
    ].join('\n');

    pdf = buildPdfDocument([
      {
        widthPt: a4W,
        heightPt: a4H,
        images: [
          {
            bytes: frontBytes,
            pixelWidth: frontCanvas.width,
            pixelHeight: frontCanvas.height,
            xPt: fx,
            yPt: fy,
            wPt: cardW,
            hPt: cardH,
          },
          {
            bytes: backBytes,
            pixelWidth: backCanvas.width,
            pixelHeight: backCanvas.height,
            xPt: bx,
            yPt: by,
            wPt: cardW,
            hPt: cardH,
          },
        ],
        extraContent: extra,
      },
    ]);
  }

  const suffix = sheet === 'a4' ? 'A4-sheet' : 'cr80';
  triggerBlobDownload(
    pdf,
    `student-id-${opts.student.admissionNumber || opts.student.id}-${opts.orientation}-${suffix}.pdf`,
  );
}

export type BulkCr80SheetLayout = 'a4-pairs' | 'a4-duplex' | 'exact';

export interface BulkCr80ExportOptions {
  students: StudentIdCardData[];
  school: StudentIdCardSchoolInfo;
  config: StudentIdCardConfig;
  orientation: StudentIdCardOrientation;
  layout: BulkCr80SheetLayout;
  onProgress?: (completed: number, total: number, currentName: string) => void;
}

/**
 * Generates and downloads a multi-page 300 DPI PDF for a batch of students:
 * - `a4-pairs`: Front + Back side-by-side per student (4 students per A4 sheet) with dashed crop guides.
 * - `a4-duplex`: Separate Fronts & horizontally-mirrored Backs sheets (9 Portrait / 8 Landscape per sheet) for duplex flipping.
 * - `exact`: Exact CR80 single-card pages (Front, Back per student) for direct PVC card printers.
 */
export async function downloadBulkCr80Pdf({
  students,
  school,
  config,
  orientation,
  layout,
  onProgress,
}: BulkCr80ExportOptions): Promise<void> {
  if (!students.length) {
    throw new Error('Select at least one student to generate ID cards.');
  }

  const dims = CR80_DIMENSIONS[orientation];
  const cardW = dims.widthMm * MM_TO_PT;
  const cardH = dims.heightMm * MM_TO_PT;
  const theme = resolveIdCardTheme(config, school);
  const pr = parseInt(theme.labelColor.slice(1, 3), 16) / 255;
  const pg = parseInt(theme.labelColor.slice(3, 5), 16) / 255;
  const pb = parseInt(theme.labelColor.slice(5, 7), 16) / 255;

  interface RenderedPair {
    student: StudentIdCardData;
    frontBytes: Uint8Array;
    backBytes: Uint8Array;
    width: number;
    height: number;
  }

  const rendered: RenderedPair[] = [];
  for (let i = 0; i < students.length; i++) {
    const student = students[i];
    onProgress?.(i, students.length, student.fullName);
    // Yield to browser paint loop so the progress indicator updates smoothly
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));

    const [frontCanvas, backCanvas] = await Promise.all([
      renderCr80SideToCanvas({ student, school, config, orientation, side: 'front' }),
      renderCr80SideToCanvas({ student, school, config, orientation, side: 'back' }),
    ]);

    rendered.push({
      student,
      frontBytes: dataUrlToBytes(frontCanvas.toDataURL('image/jpeg', 0.94)),
      backBytes: dataUrlToBytes(backCanvas.toDataURL('image/jpeg', 0.94)),
      width: frontCanvas.width,
      height: frontCanvas.height,
    });
    onProgress?.(i + 1, students.length, student.fullName);
  }

  const pages: PdfPageSpec[] = [];

  if (layout === 'exact') {
    for (const item of rendered) {
      pages.push({
        widthPt: cardW,
        heightPt: cardH,
        images: [
          {
            bytes: item.frontBytes,
            pixelWidth: item.width,
            pixelHeight: item.height,
            xPt: 0,
            yPt: 0,
            wPt: cardW,
            hPt: cardH,
          },
        ],
      });
      pages.push({
        widthPt: cardW,
        heightPt: cardH,
        images: [
          {
            bytes: item.backBytes,
            pixelWidth: item.width,
            pixelHeight: item.height,
            xPt: 0,
            yPt: 0,
            wPt: cardW,
            hPt: cardH,
          },
        ],
      });
    }
  } else if (layout === 'a4-pairs') {
    // 4 complete student pairs (Front + Back side-by-side) per A4 sheet at exact 100% CR80 scale
    const isPortrait = orientation === 'portrait';
    const sheetW = (isPortrait ? 297 : 210) * MM_TO_PT;
    const sheetH = (isPortrait ? 210 : 297) * MM_TO_PT;
    const cols = isPortrait ? 2 : 1;
    const rows = isPortrait ? 2 : 4;
    const perSheet = cols * rows;
    const pairGap = (isPortrait ? 4 : 8) * MM_TO_PT;
    const colGap = 14 * MM_TO_PT;
    const rowGap = (isPortrait ? 10 : 11) * MM_TO_PT;
    const pairW = cardW * 2 + pairGap;
    const gridW = cols * pairW + (cols - 1) * colGap;
    const startX = (sheetW - gridW) / 2;
    const headerReserve = (isPortrait ? 17 : 20) * MM_TO_PT;
    const totalSheets = Math.ceil(rendered.length / perSheet);

    for (let s = 0; s < totalSheets; s++) {
      const slice = rendered.slice(s * perSheet, (s + 1) * perSheet);
      const images: PdfImagePlacement[] = [];
      const header = pdfEscape(
        `${school.name.toUpperCase()} - BULK CR80 ID CARDS (${orientation.toUpperCase()})`,
      );
      const sub = pdfEscape(
        `Sheet ${s + 1} of ${totalSheets} | ${rendered.length} students | Print at 100% scale (${dims.widthMm} x ${dims.heightMm} mm)`,
      );
      const extraLines: string[] = [
        'q',
        `${pr.toFixed(2)} ${pg.toFixed(2)} ${pb.toFixed(2)} rg`,
        `BT /F1 10.5 Tf ${startX.toFixed(1)} ${(sheetH - 22).toFixed(1)} Td (${header}) Tj ET`,
        '0.35 0.39 0.46 rg',
        `BT /F1 7.5 Tf ${startX.toFixed(1)} ${(sheetH - 33).toFixed(1)} Td (${sub}) Tj ET`,
      ];

      slice.forEach((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const px = startX + col * (pairW + colGap);
        const py = sheetH - headerReserve - (row + 1) * cardH - row * rowGap;
        const fx = px;
        const bx = px + cardW + pairGap;

        images.push(
          {
            bytes: item.frontBytes,
            pixelWidth: item.width,
            pixelHeight: item.height,
            xPt: fx,
            yPt: py,
            wPt: cardW,
            hPt: cardH,
          },
          {
            bytes: item.backBytes,
            pixelWidth: item.width,
            pixelHeight: item.height,
            xPt: bx,
            yPt: py,
            wPt: cardW,
            hPt: cardH,
          },
        );

        const lbl = pdfEscape(
          `${item.student.fullName} (${item.student.admissionNumber}) - FRONT / BACK`.slice(0, 56),
        );
        extraLines.push(
          '0.42 0.47 0.54 rg',
          `BT /F1 6.5 Tf ${fx.toFixed(1)} ${(py + cardH + 3.5).toFixed(1)} Td (${lbl}) Tj ET`,
          '0.58 0.63 0.70 RG 0.55 w [3 3] 0 d',
          `${(fx - 1.5).toFixed(2)} ${(py - 1.5).toFixed(2)} ${(cardW + 3).toFixed(2)} ${(cardH + 3).toFixed(2)} re S`,
          `${(bx - 1.5).toFixed(2)} ${(py - 1.5).toFixed(2)} ${(cardW + 3).toFixed(2)} ${(cardH + 3).toFixed(2)} re S`,
        );
      });

      extraLines.push('Q');
      pages.push({
        widthPt: sheetW,
        heightPt: sheetH,
        images,
        extraContent: extraLines.join('\n'),
      });
    }
  } else {
    // a4-duplex: Separate Fronts sheet followed by horizontally-mirrored Backs sheet
    const sheetW = 210 * MM_TO_PT;
    const sheetH = 297 * MM_TO_PT;
    const isPortrait = orientation === 'portrait';
    const cols = isPortrait ? 3 : 2;
    const rows = isPortrait ? 3 : 4;
    const perSheet = cols * rows;
    const colGap = 8 * MM_TO_PT;
    const rowGap = (isPortrait ? 7 : 8) * MM_TO_PT;
    const gridW = cols * cardW + (cols - 1) * colGap;
    const startX = (sheetW - gridW) / 2;
    const headerReserve = (isPortrait ? 16 : 22) * MM_TO_PT;
    const totalPairs = Math.ceil(rendered.length / perSheet);

    for (let s = 0; s < totalPairs; s++) {
      const slice = rendered.slice(s * perSheet, (s + 1) * perSheet);

      (['front', 'back'] as const).forEach((side) => {
        const images: PdfImagePlacement[] = [];
        const header = pdfEscape(
          `${school.name.toUpperCase()} - DUPLEX ${side.toUpperCase()}S (${s + 1}/${totalPairs})`,
        );
        const sub = pdfEscape(
          side === 'front'
            ? `Print at 100% scale | Flip on long edge to print matching backs (${dims.widthMm} x ${dims.heightMm} mm)`
            : 'Mirrored column order for long-edge duplex alignment | Print at 100% scale',
        );
        const extraLines: string[] = [
          'q',
          `${pr.toFixed(2)} ${pg.toFixed(2)} ${pb.toFixed(2)} rg`,
          `BT /F1 10 Tf ${startX.toFixed(1)} ${(sheetH - 20).toFixed(1)} Td (${header}) Tj ET`,
          '0.35 0.39 0.46 rg',
          `BT /F1 7 Tf ${startX.toFixed(1)} ${(sheetH - 31).toFixed(1)} Td (${sub}) Tj ET`,
          '0.58 0.63 0.70 RG 0.5 w [3 3] 0 d',
        ];

        slice.forEach((item, idx) => {
          const rawCol = idx % cols;
          const col = side === 'back' ? cols - 1 - rawCol : rawCol;
          const row = Math.floor(idx / cols);
          const x = startX + col * (cardW + colGap);
          const y = sheetH - headerReserve - (row + 1) * cardH - row * rowGap;
          images.push({
            bytes: side === 'front' ? item.frontBytes : item.backBytes,
            pixelWidth: item.width,
            pixelHeight: item.height,
            xPt: x,
            yPt: y,
            wPt: cardW,
            hPt: cardH,
          });
          extraLines.push(
            `${(x - 1.2).toFixed(2)} ${(y - 1.2).toFixed(2)} ${(cardW + 2.4).toFixed(2)} ${(cardH + 2.4).toFixed(2)} re S`,
          );
        });

        extraLines.push('Q');
        pages.push({
          widthPt: sheetW,
          heightPt: sheetH,
          images,
          extraContent: extraLines.join('\n'),
        });
      });
    }
  }

  const pdf = buildPdfDocument(pages);
  const slugPart = (school.slug || 'school').toLowerCase();
  const datePart = new Date().toISOString().slice(0, 10);
  const suffix =
    layout === 'exact'
      ? 'cr80-deck'
      : layout === 'a4-duplex'
        ? 'A4-duplex'
        : 'A4-cut-sheet';
  triggerBlobDownload(
    pdf,
    `${slugPart}-bulk-student-ids-${students.length}-${orientation}-${suffix}-${datePart}.pdf`,
  );
}
