'use client';

import {
  CR80_DIMENSIONS,
  buildStaffVerifyUrl,
  type StaffIdCardConfig,
  type StaffIdCardData,
  type StaffIdCardOrientation,
  type StaffIdCardSchoolInfo,
} from '@/lib/types/staff-id-card';
import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';
import { trimSignatureImageSource } from '@/lib/utils/signature-image';
import { buildQrMatrix, encodeCode39Bars } from '@/components/shared/student-id-card/id-card-codes';
import {
  hexToRgba,
  resolveIdCardTheme,
  type ResolvedIdCardTheme,
} from '@/components/shared/student-id-card/id-card-theme';

/** 300 DPI pixel sizes for CR80 (ISO/IEC 7810 ID-1) */
const CANVAS_DIMS = {
  portrait: { width: 638, height: 1011 },
  landscape: { width: 1011, height: 638 },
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
    sy = Math.min((img.height - sh) * 0.15, img.height - sh);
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

  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(60, 23);
  ctx.bezierCurveTo(66, 30, 68, 36, 60, 42);
  ctx.bezierCurveTo(52, 36, 54, 30, 60, 23);
  ctx.fill();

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
  ) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 0.55;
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
      strokeWave(135, -8, 195, 48 + i * 7, 230, 12 + i * 12, 312, 95 + i * 5, i % 2 === 0 ? accentColor : '#94A3B8', 0.35);
      strokeWave(-10, 330 - i * 3, 90, 285 + i * 6, 210, 355 - i * 5, 310, 288 + i * 4, i % 2 === 0 ? accentColor : '#94A3B8', 0.32);
    }
  } else if (placement === 'landscape-front') {
    ctx.scale(w / 420, h / 200);
    for (let i = 0; i < bands; i++) {
      strokeWave(250, -8, 300, 40 + i * 8, 335, 18 + i * 12, 425, 88 + i * 6, accentColor, 0.34);
      strokeWave(140, 206, 210, 145 + i * 6, 310, 196 - i * 5, 425, 140 + i * 5, i % 2 === 0 ? accentColor : '#94A3B8', 0.32);
    }
  } else {
    ctx.scale(w / 420, h / 200);
    for (let i = 0; i < bands; i++) {
      strokeWave(300, -8, 340, 55 + i * 8, 360, 18 + i * 10, 428, 105 + i * 6, i % 2 === 0 ? accentColor : '#94A3B8', 0.32);
      strokeWave(-10, 162 + i * 4, 110, 125 + i * 6, 260, 196 - i * 4, 428, 155 + i * 3, i % 2 === 0 ? accentColor : '#94A3B8', 0.28);
    }
  }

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

function drawStaffCircularSealQr(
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

  ctx.fillStyle = '#4B5563';
  ctx.font = `700 ${Math.round(size * 0.068)}px system-ui, -apple-system, sans-serif`;
  drawArcText(ctx, schoolName.toUpperCase().slice(0, 24), cx, cy, r * 0.82, -Math.PI * 0.86, -Math.PI * 0.14, true);
  ctx.font = `700 ${Math.round(size * 0.062)}px system-ui, -apple-system, sans-serif`;
  drawArcText(ctx, '• STAFF VERIFICATION •', cx, cy, r * 0.83, Math.PI * 0.82, Math.PI * 0.18, false);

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
      .toUpperCase() || 'SF'
  );
}

function formatDateJoined(raw?: string | null): string {
  if (!raw) return 'Active Roster';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}

export interface StaffCr80ExportOptions {
  staff: StaffIdCardData;
  school: StaffIdCardSchoolInfo;
  config: StaffIdCardConfig;
  orientation: StaffIdCardOrientation;
  side: 'front' | 'back';
}

export async function renderStaffCr80SideToCanvas({
  staff,
  school,
  config,
  orientation,
  side,
}: StaffCr80ExportOptions): Promise<HTMLCanvasElement> {
  const { width: W, height: H } = CANVAS_DIMS[orientation];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  const [avatarImg, logoImg, authSigImg] = await Promise.all([
    loadImageSafe(staff.avatarUrl),
    loadImageSafe(school.logoUrl),
    loadImageSafe(sanitizeSignatureDataUrl(config.authorizedSignatureUrl)),
  ]);

  const theme = resolveIdCardTheme(config, school);
  const schoolUpper = (school.name || 'Greenwood High School').toUpperCase();
  const locUpper = (config.schoolLocation || 'Freetown, Sierra Leone').toUpperCase();
  const categoryBadge = staff.category === 'teaching' ? 'TEACHING FACULTY' : 'SUPPORT STAFF';
  const categoryBg = staff.category === 'teaching' ? '#1E3A8A' : '#0F766E';
  const positionLabel = (staff.position || (staff.category === 'teaching' ? 'Teacher' : 'Staff Member')).trim();
  const departmentLabel = (staff.department || 'General Administration').trim();
  const joinedLabel = formatDateJoined(staff.dateOfJoining);
  const qrToken = buildStaffVerifyUrl(
    school,
    staff.employeeId,
    staff.qrToken || `${config.verifiedPrefix}:${staff.employeeId}`,
    staff.cardSerial,
  );
  const initials = getInitials(staff.fullName);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.fillStyle = '#FCFCFD';
  roundedRectPath(ctx, 0, 0, W, H, orientation === 'portrait' ? 30 : 32);
  ctx.fill();
  ctx.clip();

  if (orientation === 'portrait' && side === 'front') {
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

    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 316);
    ctx.lineTo(W / 2, 448);
    ctx.lineTo(W, 316);
    ctx.stroke();

    drawGuillocheWaves(ctx, 0, H * 0.36, W, H * 0.575, 'portrait-front', theme.guillocheAccent);
    drawSchoolCrest(ctx, W / 2, H * 0.735, 310, true, theme);

    if (config.showLanyardSlot) {
      ctx.fillStyle = '#ECEFF3';
      ctx.strokeStyle = 'rgba(15,23,42,0.28)';
      ctx.lineWidth = 2;
      roundedRectPath(ctx, W * 0.392, H * 0.025, W * 0.215, H * 0.032, 20);
      ctx.fill();
      ctx.stroke();
    }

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

    const pillW = 360;
    ctx.fillStyle = theme.accent;
    roundedRectPath(ctx, (W - pillW) / 2, 212, pillW, 44, 22);
    ctx.fill();
    ctx.fillStyle = theme.pillTextColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 25px system-ui, -apple-system, sans-serif';
    ctx.fillText('STAFF ID CARD', W / 2, 234);

    ctx.fillStyle = theme.headerSubtitleColor;
    ctx.font = '700 19px system-ui, -apple-system, sans-serif';
    ctx.fillText(`ACADEMIC YEAR ${config.academicYear.toUpperCase()}`, W / 2, 278);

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

    // Category pill
    ctx.fillStyle = categoryBg;
    roundedRectPath(ctx, W / 2 - 115, 608, 230, 28, 14);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(categoryBadge, W / 2, 622);

    ctx.fillStyle = theme.labelColor;
    ctx.textBaseline = 'top';
    ctx.font = '900 40px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateText(ctx, staff.fullName.toUpperCase(), W - 76), W / 2, 646);
    ctx.fillStyle = '#334155';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncateText(ctx, positionLabel, W - 76), W / 2, 694);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(38, 728, W - 76, 3.5);

    const rows: Array<[string, string]> = [['Staff ID:', staff.employeeId || '—']];
    if (config.showDepartment) rows.push(['Dept:', departmentLabel]);
    rows.push(['Valid Thru:', config.validThruLabel]);

    let ry = 750;
    ctx.textAlign = 'left';
    for (const [label, val] of rows) {
      ctx.fillStyle = theme.labelColor;
      ctx.font = '800 23px system-ui, sans-serif';
      ctx.fillText(label, 38, ry);
      ctx.fillStyle = '#111827';
      ctx.font = '600 23px system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, val, W - 360), 192, ry);
      ry += 40;
    }

    drawStaffCircularSealQr(ctx, W - 126, H - 186, 206, school.name, qrToken);

    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(0, H - 89, W, 3);
    ctx.fillStyle = '#1E293B';
    ctx.font = '500 15px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('Authorized:', 36, H - 56);
    if (authSigImg) {
      const sigSrc = trimSignatureImageSource(authSigImg, 4);
      const boxW = 240;
      const boxH = 40;
      const scale = Math.min(boxW / Math.max(1, sigSrc.width), boxH / Math.max(1, sigSrc.height));
      const dw = Math.round(sigSrc.width * scale);
      const dh = Math.round(sigSrc.height * scale);
      ctx.drawImage(sigSrc, 130, Math.round(H - 57 - dh / 2), dw, dh);
    } else {
      ctx.fillStyle = theme.labelColor;
      ctx.font = 'italic 600 26px "Brush Script MT", "Segoe Script", Georgia, serif';
      ctx.fillText(truncateText(ctx, config.authorizedByName, 240), 130, H - 57);
    }
    ctx.fillStyle = '#1E293B';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(`${config.authorizedByName} • ${config.authorizedByTitle}`, 36, H - 29);

    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'right';
    ctx.font = '700 14px system-ui, sans-serif';
    const verifiedFooterText = staff.cardSerial
      ? `${staff.cardSerial}${staff.cardVersion ? ` · v${staff.cardVersion}` : ''}`
      : `VERIFIED • ${config.verifiedPrefix}`;
    ctx.fillText(verifiedFooterText, W - 36, H - 29);
  } else if (orientation === 'portrait' && side === 'back') {
    if (config.showLanyardSlot) {
      ctx.fillStyle = '#DCE1E7';
      ctx.strokeStyle = 'rgba(100,116,139,0.5)';
      ctx.lineWidth = 2;
      roundedRectPath(ctx, W * 0.392, H * 0.036, W * 0.215, H * 0.034, 20);
      ctx.fill();
      ctx.stroke();
    }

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

    drawGuillocheWaves(ctx, 0, cursorY, W, H - cursorY - 64, 'portrait-back', theme.guillocheAccent);
    drawSchoolCrest(ctx, W * 0.68, H * 0.56, 290, true, theme);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let y = cursorY + 34;
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('EMPLOYMENT PROFILE', 42, y);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(42, y + 29, 250, 3.5);
    y += 44;

    ctx.font = '500 17px system-ui, sans-serif';
    ctx.fillStyle = '#1F2937';
    ctx.fillText(truncateText(ctx, `Role: ${positionLabel}`, W - 84), 42, y);
    y += 24;
    ctx.fillText(truncateText(ctx, `Department: ${departmentLabel}`, W - 84), 42, y);
    y += 24;
    ctx.fillText(truncateText(ctx, `Date Joined: ${joinedLabel}`, W - 84), 42, y);
    y += 24;
    if (staff.employmentType) {
      ctx.fillText(truncateText(ctx, `Contract: ${staff.employmentType}`, W - 84), 42, y);
      y += 24;
    }
    if (staff.shift || staff.zone) {
      ctx.fillText(truncateText(ctx, `Assignment: ${[staff.zone, staff.shift].filter(Boolean).join(' • ')}`, W - 84), 42, y);
      y += 24;
    }

    if (config.showEmergencyContact) {
      y += 20;
      ctx.fillStyle = theme.labelColor;
      ctx.font = '900 21px system-ui, sans-serif';
      ctx.fillText('HR & EMERGENCY CONTACT', 42, y);
      ctx.fillStyle = theme.dividerColor;
      ctx.fillRect(42, y + 28, 280, 3.5);
      y += 42;
      ctx.fillStyle = '#1F2937';
      ctx.font = '500 17px system-ui, sans-serif';
      ctx.fillText('Human Resources Office', 42, y);
      y += 24;
      ctx.fillText(`Phone: ${config.schoolPhone}`, 42, y);
      y += 24;
      ctx.fillText(truncateText(ctx, `Email: ${config.schoolEmail}`, W - 84), 42, y);
      y += 28;
    }

    y += 14;
    ctx.fillStyle = '#111827';
    ctx.font = '800 16.5px system-ui, sans-serif';
    ctx.fillText('STAFF ID TERMS & POLICY', 42, y);
    y += 24;
    ctx.font = '500 15.5px system-ui, sans-serif';
    ctx.fillStyle = '#1F2937';
    const terms = [
      `1. This badge remains the property of ${school.name} and is non-transferable.`,
      '2. Must be worn visibly while on school premises or performing official duties.',
      '3. If found, return immediately to HR or Campus Security.',
      '4. Report lost or stolen cards immediately for access revocation.',
    ];
    for (const t of terms) {
      for (const line of wrapLines(ctx, t, W - 84, 2)) {
        ctx.fillText(line, 42, y);
        y += 20;
      }
      y += 4;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#111827';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText('OFFICIAL VERIFICATION PORTAL', W / 2, H - 208);
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 15px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `Web: ${config.schoolWebsite}`, W - 70), W / 2, H - 184);

    drawCode39Barcode(ctx, staff.employeeId, 46, H - 152, W - 92, 76, 17);

    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, H - 64, W, 6);
    const fGrad = ctx.createLinearGradient(0, H - 58, 0, H);
    fGrad.addColorStop(0, theme.primaryLight);
    fGrad.addColorStop(1, theme.primaryDark);
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, H - 58, W, 58);
    ctx.fillStyle = theme.footerTextColor;
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `${schoolUpper} • ${locUpper}`, W - 30), W / 2, H - 46);
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `FOUNDED ${config.foundedYear} • ${config.motto.toUpperCase()}`, W - 30), W / 2, H - 24);
  } else if (orientation === 'landscape' && side === 'front') {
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

    const pillW = 240;
    ctx.fillStyle = theme.accent;
    roundedRectPath(ctx, W - 46 - pillW, 64, pillW, 38, 19);
    ctx.fill();
    ctx.fillStyle = theme.pillTextColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.fillText('STAFF ID CARD', W - 46 - pillW / 2, 83);
    ctx.fillStyle = theme.headerSubtitleColor;
    ctx.textAlign = 'right';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText(`ACADEMIC YEAR ${config.academicYear.toUpperCase()}`, W - 46, 124);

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

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1E293B';
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText('Authorized Sign:', 46, H - 62);
    if (authSigImg) {
      const sigSrc = trimSignatureImageSource(authSigImg, 4);
      const boxW = 260;
      const boxH = 42;
      const scale = Math.min(boxW / Math.max(1, sigSrc.width), boxH / Math.max(1, sigSrc.height));
      const dw = Math.round(sigSrc.width * scale);
      const dh = Math.round(sigSrc.height * scale);
      ctx.drawImage(sigSrc, 186, Math.round(H - 63 - dh / 2), dw, dh);
    } else {
      ctx.fillStyle = theme.labelColor;
      ctx.font = 'italic 600 28px "Brush Script MT", "Segoe Script", Georgia, serif';
      ctx.fillText(truncateText(ctx, config.authorizedByName, 260), 186, H - 63);
    }
    ctx.fillStyle = '#1E293B';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText(`${config.authorizedByName} • ${config.authorizedByTitle}`, 46, H - 30);

    // Right column
    ctx.fillStyle = categoryBg;
    roundedRectPath(ctx, 336, 236, 200, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(categoryBadge, 436, 249);

    if (staff.cardSerial) {
      ctx.fillStyle = '#475569';
      ctx.textAlign = 'right';
      ctx.font = '700 15px ui-monospace, monospace';
      ctx.fillText(staff.cardSerial, W - 46, 249);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, staff.fullName.toUpperCase(), W - 380), 336, 272);
    ctx.fillStyle = '#334155';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, positionLabel, W - 380), 336, 318);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(336, 350, W - 382, 3.5);

    const rows: Array<[string, string]> = [['STAFF ID:', staff.employeeId || '—']];
    if (config.showDepartment) rows.push(['DEPT:', departmentLabel]);
    rows.push(['VALID UNTIL:', config.validThruLabel]);

    let ry = 374;
    for (const [lbl, val] of rows) {
      ctx.fillStyle = theme.labelColor;
      ctx.font = '800 22px system-ui, sans-serif';
      ctx.fillText(lbl, 336, ry);
      ctx.fillStyle = '#111827';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, val, 260), 500, ry);
      ry += 38;
    }

    drawStaffCircularSealQr(ctx, W - 140, H - 142, 212, school.name, qrToken);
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

    drawGuillocheWaves(ctx, 0, cursorY, W, H - cursorY - 54, 'landscape-back', theme.guillocheAccent);
    drawSchoolCrest(ctx, W / 2, H * 0.56, 260, true, theme);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let ly = cursorY + 34;
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('STAFF CREDENTIALS', 46, ly);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(46, ly + 28, 250, 3.5);
    ly += 44;
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `Category: ${categoryBadge}`, 460), 46, ly);
    ly += 26;
    ctx.fillText(truncateText(ctx, `Department: ${departmentLabel}`, 460), 46, ly);
    ly += 26;
    ctx.fillText(truncateText(ctx, `Role: ${positionLabel}`, 460), 46, ly);
    ly += 26;
    ctx.fillText(truncateText(ctx, `Date Joined: ${joinedLabel}`, 460), 46, ly);

    if (config.showEmergencyContact) {
      ctx.fillStyle = theme.labelColor;
      ctx.font = '900 19px system-ui, sans-serif';
      ctx.fillText('HR & EMERGENCY CONTACT', 46, H - 126);
      ctx.fillStyle = '#1F2937';
      ctx.font = '500 17px system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, `Email: ${config.schoolEmail}`, 460), 46, H - 98);
      ctx.fillText(truncateText(ctx, `Web: ${config.schoolWebsite} • Tel: ${config.schoolPhone}`, 460), 46, H - 76);
    }

    const rx = 540;
    let ry = cursorY + 34;
    ctx.fillStyle = theme.labelColor;
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('TERMS & SECURITY POLICY', rx, ry);
    ctx.fillStyle = theme.dividerColor;
    ctx.fillRect(rx, ry + 28, 290, 3.5);
    ry += 44;
    ctx.fillStyle = '#1F2937';
    ctx.font = '500 17px system-ui, sans-serif';
    const terms = [
      `1. Property of ${school.name}; non-transferable.`,
      '2. Must be worn visibly while on campus.',
      '3. If found, return to HR or Campus Security.',
      '4. Report missing cards immediately for revocation.',
    ];
    for (const t of terms) {
      for (const line of wrapLines(ctx, t, W - rx - 46, 2)) {
        ctx.fillText(line, rx, ry);
        ry += 22;
      }
      ry += 5;
    }

    drawCode39Barcode(ctx, staff.employeeId, rx, H - 150, W - rx - 46, 80, 17);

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
    ctx.fillText(truncateText(ctx, `${schoolUpper} • ${locUpper} • FOUNDED ${config.foundedYear}`, W - 40), W / 2, H - 31);
  }

  ctx.restore();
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
  yPt: number;
  wPt: number;
  hPt: number;
}

interface PdfPageSpec {
  widthPt: number;
  heightPt: number;
  images: PdfImagePlacement[];
  extraContent?: string;
}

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
      data: concatBytes([enc.encode(`<< /Length ${contentBytes.length} >>\nstream\n`), contentBytes, enc.encode('\nendstream')]),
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

  objects.push({ id: fontId, data: enc.encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>') });
  objects.push({
    id: pagesId,
    data: enc.encode(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`),
  });
  objects.push({ id: catalogId, data: enc.encode(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`) });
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

export async function downloadStaffCr80Png(opts: StaffCr80ExportOptions): Promise<void> {
  const canvas = await renderStaffCr80SideToCanvas(opts);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png', 1.0));
  if (!blob) throw new Error('Unable to generate PNG image.');
  triggerBlobDownload(blob, `staff-id-${opts.staff.employeeId || opts.staff.id}-${opts.orientation}-${opts.side}.png`);
}

export async function downloadStaffCr80Pdf(
  opts: Omit<StaffCr80ExportOptions, 'side'>,
  sheet: 'exact' | 'a4' = 'exact',
): Promise<void> {
  const [frontCanvas, backCanvas] = await Promise.all([
    renderStaffCr80SideToCanvas({ ...opts, side: 'front' }),
    renderStaffCr80SideToCanvas({ ...opts, side: 'back' }),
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
        images: [{ bytes: frontBytes, pixelWidth: frontCanvas.width, pixelHeight: frontCanvas.height, xPt: 0, yPt: 0, wPt: cardW, hPt: cardH }],
      },
      {
        widthPt: cardW,
        heightPt: cardH,
        images: [{ bytes: backBytes, pixelWidth: backCanvas.width, pixelHeight: backCanvas.height, xPt: 0, yPt: 0, wPt: cardW, hPt: cardH }],
      },
    ]);
  } else {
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

    const header = pdfEscape(`${opts.school.name.toUpperCase()} - CR80 STAFF ID CARD (${opts.orientation.toUpperCase()})`);
    const sub = pdfEscape(`${opts.staff.fullName} | ID: ${opts.staff.employeeId} | Print at 100% scale (${dims.widthMm} x ${dims.heightMm} mm)`);
    const extra = [
      'q',
      '0.05 0.17 0.41 rg',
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
          { bytes: frontBytes, pixelWidth: frontCanvas.width, pixelHeight: frontCanvas.height, xPt: fx, yPt: fy, wPt: cardW, hPt: cardH },
          { bytes: backBytes, pixelWidth: backCanvas.width, pixelHeight: backCanvas.height, xPt: bx, yPt: by, wPt: cardW, hPt: cardH },
        ],
        extraContent: extra,
      },
    ]);
  }

  triggerBlobDownload(pdf, `staff-id-${opts.staff.employeeId || opts.staff.id}-${opts.orientation}-${sheet === 'a4' ? 'A4-sheet' : 'cr80'}.pdf`);
}

export interface BulkStaffCr80ExportOptions {
  staffList: StaffIdCardData[];
  school: StaffIdCardSchoolInfo;
  config: StaffIdCardConfig;
  orientation: StaffIdCardOrientation;
  onProgress?: (completed: number, total: number) => void;
}

/**
 * Generates a print-ready A4 PDF sheet with paired Front/Back CR80 Staff ID cards
 * and dashed cut guides at exact ISO/IEC 7810 ID-1 millimetre scale.
 */
export async function downloadBulkStaffCr80Pdf({
  staffList,
  school,
  config,
  orientation,
  onProgress,
}: BulkStaffCr80ExportOptions): Promise<void> {
  if (!staffList.length) throw new Error('Select at least one staff member to export.');

  const dims = CR80_DIMENSIONS[orientation];
  const cardW = dims.widthMm * MM_TO_PT;
  const cardH = dims.heightMm * MM_TO_PT;
  const a4W = 210 * MM_TO_PT;
  const a4H = 297 * MM_TO_PT;

  const rendered: Array<{
    staff: StaffIdCardData;
    frontBytes: Uint8Array;
    frontW: number;
    frontH: number;
    backBytes: Uint8Array;
    backW: number;
    backH: number;
  }> = [];

  for (let i = 0; i < staffList.length; i++) {
    const member = staffList[i];
    const [frontCanvas, backCanvas] = await Promise.all([
      renderStaffCr80SideToCanvas({ staff: member, school, config, orientation, side: 'front' }),
      renderStaffCr80SideToCanvas({ staff: member, school, config, orientation, side: 'back' }),
    ]);
    rendered.push({
      staff: member,
      frontBytes: dataUrlToBytes(frontCanvas.toDataURL('image/jpeg', 0.94)),
      frontW: frontCanvas.width,
      frontH: frontCanvas.height,
      backBytes: dataUrlToBytes(backCanvas.toDataURL('image/jpeg', 0.94)),
      backW: backCanvas.width,
      backH: backCanvas.height,
    });
    onProgress?.(i + 1, staffList.length);
  }

  const perPage = orientation === 'portrait' ? 2 : 4;
  const pages: PdfPageSpec[] = [];

  for (let p = 0; p < rendered.length; p += perPage) {
    const chunk = rendered.slice(p, p + perPage);
    const images: PdfImagePlacement[] = [];
    const lines: string[] = [
      'q',
      '0.05 0.17 0.41 rg',
      `BT /F1 11 Tf 32 ${(a4H - 28).toFixed(1)} Td (${pdfEscape(`${school.name.toUpperCase()} - STAFF ID SHEET (${orientation.toUpperCase()})`)}) Tj ET`,
      '0.35 0.40 0.48 rg',
      `BT /F1 8 Tf 32 ${(a4H - 42).toFixed(1)} Td (${pdfEscape(`Page ${Math.floor(p / perPage) + 1} of ${Math.ceil(rendered.length / perPage)} | Print at 100% scale (CR80 ${dims.widthMm} x ${dims.heightMm} mm)`)}) Tj ET`,
      '0.58 0.63 0.70 RG 0.6 w [3 3] 0 d',
    ];

    if (orientation === 'portrait') {
      const gapX = 14 * MM_TO_PT;
      const gapY = 18 * MM_TO_PT;
      const fx = (a4W - (cardW * 2 + gapX)) / 2;
      const bx = fx + cardW + gapX;
      chunk.forEach((item, idx) => {
        const y = a4H - 64 - cardH - idx * (cardH + gapY + 14);
        images.push(
          { bytes: item.frontBytes, pixelWidth: item.frontW, pixelHeight: item.frontH, xPt: fx, yPt: y, wPt: cardW, hPt: cardH },
          { bytes: item.backBytes, pixelWidth: item.backW, pixelHeight: item.backH, xPt: bx, yPt: y, wPt: cardW, hPt: cardH },
        );
        lines.push(
          `BT /F1 7.5 Tf ${fx.toFixed(1)} ${(y + cardH + 4).toFixed(1)} Td (${pdfEscape(`${item.staff.fullName} (${item.staff.employeeId}) - FRONT`)}) Tj ET`,
          `BT /F1 7.5 Tf ${bx.toFixed(1)} ${(y + cardH + 4).toFixed(1)} Td (BACK) Tj ET`,
          `${(fx - 2).toFixed(2)} ${(y - 2).toFixed(2)} ${(cardW + 4).toFixed(2)} ${(cardH + 4).toFixed(2)} re S`,
          `${(bx - 2).toFixed(2)} ${(y - 2).toFixed(2)} ${(cardW + 4).toFixed(2)} ${(cardH + 4).toFixed(2)} re S`,
        );
      });
    } else {
      const gapX = 10 * MM_TO_PT;
      const gapY = 14 * MM_TO_PT;
      const fx = (a4W - (cardW * 2 + gapX)) / 2;
      const bx = fx + cardW + gapX;
      chunk.forEach((item, idx) => {
        const y = a4H - 68 - cardH - idx * (cardH + gapY + 10);
        images.push(
          { bytes: item.frontBytes, pixelWidth: item.frontW, pixelHeight: item.frontH, xPt: fx, yPt: y, wPt: cardW, hPt: cardH },
          { bytes: item.backBytes, pixelWidth: item.backW, pixelHeight: item.backH, xPt: bx, yPt: y, wPt: cardW, hPt: cardH },
        );
        lines.push(
          `BT /F1 7.5 Tf ${fx.toFixed(1)} ${(y + cardH + 4).toFixed(1)} Td (${pdfEscape(`${item.staff.fullName} (${item.staff.employeeId}) - FRONT`)}) Tj ET`,
          `BT /F1 7.5 Tf ${bx.toFixed(1)} ${(y + cardH + 4).toFixed(1)} Td (BACK) Tj ET`,
          `${(fx - 2).toFixed(2)} ${(y - 2).toFixed(2)} ${(cardW + 4).toFixed(2)} ${(cardH + 4).toFixed(2)} re S`,
          `${(bx - 2).toFixed(2)} ${(y - 2).toFixed(2)} ${(cardW + 4).toFixed(2)} ${(cardH + 4).toFixed(2)} re S`,
        );
      });
    }

    lines.push('Q');
    pages.push({ widthPt: a4W, heightPt: a4H, images, extraContent: lines.join('\n') });
  }

  const blob = buildPdfDocument(pages);
  const slug = (school.slug || 'school').toLowerCase().replace(/[^a-z0-9-]/g, '');
  triggerBlobDownload(blob, `${slug}-staff-id-cards-${staffList.length}-${orientation}-A4.pdf`);
}
