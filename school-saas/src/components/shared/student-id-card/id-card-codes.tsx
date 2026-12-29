'use client';

import QRCode from 'qrcode';

/**
 * Deterministic SVG visual primitives for CR80 Student ID Cards:
 * - Real scannable Code 39 (ISO/IEC 16388) barcode
 * - High-contrast circular official verification seal wrapping a real ISO/IEC 18004 QR code
 * - Official navy & gold school crest shield with torch, open book, laurel wreath & ribbon
 * - Fine guilloche security wave line accents matching official CR80 card artwork
 */

const CODE39_PATTERNS: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  $: 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

export function sanitizeCode39Value(raw: string): string {
  const cleaned = String(raw || 'ID0000')
    .toUpperCase()
    .replace(/[^0-9A-Z\-. $/+%]/g, '');
  return cleaned || 'ID0000';
}

export function encodeCode39Bars(rawValue: string): {
  value: string;
  bars: Array<{ x: number; width: number }>;
  totalWidth: number;
} {
  const value = sanitizeCode39Value(rawValue);
  const full = `*${value}*`;
  const narrow = 1;
  const wide = 2.55;
  const bars: Array<{ x: number; width: number }> = [];
  let cursor = 5; // left quiet zone

  for (let i = 0; i < full.length; i++) {
    const ch = full[i];
    const pat = CODE39_PATTERNS[ch] || CODE39_PATTERNS['-'];
    for (let j = 0; j < pat.length; j++) {
      const w = pat[j] === 'w' ? wide : narrow;
      if (j % 2 === 0) {
        bars.push({ x: Number(cursor.toFixed(2)), width: w });
      }
      cursor += w;
    }
    cursor += narrow;
  }

  return { value, bars, totalWidth: Number((cursor + 5).toFixed(2)) };
}

export function Code39BarcodeSvg({
  value,
  className,
  textClassName,
  showText = true,
  height = 30,
}: {
  value: string;
  className?: string;
  textClassName?: string;
  showText?: boolean;
  height?: number;
}) {
  const encoded = encodeCode39Bars(value);
  return (
    <div className={className}>
      <svg
        viewBox={`0 0 ${encoded.totalWidth} ${height}`}
        preserveAspectRatio="none"
        className="w-full block flex-1"
        style={{ height: showText ? '72%' : '100%' }}
        role="img"
        aria-label={`Barcode ${encoded.value}`}
      >
        <rect x="0" y="0" width={encoded.totalWidth} height={height} fill="#FFFFFF" />
        {encoded.bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y="1"
            width={bar.width}
            height={height - 2}
            fill="#111827"
          />
        ))}
      </svg>
      {showText && (
        <p
          className={
            textClassName ||
            'text-center font-mono font-semibold tracking-[0.14em] text-[#111827] leading-none mt-[1px]'
          }
        >
          *{encoded.value}*
        </p>
      )}
    </div>
  );
}

/**
 * Builds a concise tenant-scoped public Student ID verification URL for QR encoding.
 * Keeps the URL short so the QR stays compact and crisp at CR80 physical print scale.
 */
export function buildStudentVerifyUrl(
  school: { slug?: string | null; domain?: string | null },
  admissionNumber: string | null | undefined,
  fallbackToken?: string | null,
  cardSerial?: string | null,
): string {
  const cleanAdm = String(admissionNumber || '').trim();
  const cleanSlug = String(school.slug || '').trim().toLowerCase();
  const cleanCard = String(cardSerial || '').trim().toUpperCase();
  if (!cleanSlug || !cleanAdm || cleanAdm === '—' || cleanAdm === '-') {
    return String(fallbackToken || cleanAdm || 'STUDENT-VERIFICATION');
  }
  let origin = '';
  if (typeof window !== 'undefined' && window.location?.origin) {
    origin = window.location.origin.replace(/\/+$/, '');
  } else if (school.domain && String(school.domain).trim()) {
    const rawDomain = String(school.domain).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    origin = `https://${rawDomain}`;
  }
  const cardQuery = cleanCard ? `&card=${encodeURIComponent(cleanCard)}` : '';
  const path = `/${encodeURIComponent(cleanSlug)}/verify?id=${encodeURIComponent(cleanAdm)}${cardQuery}`;
  return origin ? `${origin}${path}` : path;
}

/** Real ISO/IEC 18004 scannable QR code matrix using error correction level M. */
export function buildQrMatrix(value: string): boolean[][] {
  const payload = String(value || 'STUDENT-VERIFICATION').trim() || 'STUDENT-VERIFICATION';
  try {
    const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const grid: boolean[][] = Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (_, c) => Boolean(qr.modules.get(r, c))),
    );
    return grid;
  } catch {
    const size = 21;
    const grid: boolean[][] = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => false),
    );
    const placeFinder = (r0: number, c0: number) => {
      for (let r = 0; r <= 6; r++) {
        for (let c = 0; c <= 6; c++) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = isBorder || isCenter;
        }
      }
    };
    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);
    return grid;
  }
}

export function CircularSealQrSvg({
  schoolName,
  token,
  className,
  uid = 'seal',
  sealLabel = '• STUDENT VERIFICATION •',
}: {
  schoolName: string;
  token: string;
  className?: string;
  uid?: string;
  sealLabel?: string;
}) {
  const safeSchool = String(schoolName || 'SCHOOL')
    .toUpperCase()
    .slice(0, 26);
  const safeSealLabel = String(sealLabel || '• STUDENT VERIFICATION •').toUpperCase();
  const matrix = buildQrMatrix(token);
  const n = matrix.length;
  const qrSize = 43;
  const cell = qrSize / n;
  const qrOffset = (100 - qrSize) / 2;
  const quietPad = 2.0;
  const topArcId = `${uid}-top-arc`;
  const botArcId = `${uid}-bot-arc`;

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      role="img"
      aria-label={`${safeSchool} verification seal`}
    >
      <defs>
        <path id={topArcId} d="M 9.5,50 A 40.5,40.5 0 1,1 90.5,50" fill="none" />
        <path id={botArcId} d="M 89,54.5 A 40.5,40.5 0 0,1 11,54.5" fill="none" />
      </defs>
      {/* Official soft-slate seal ring matching reference artwork */}
      <circle cx="50" cy="50" r="48.5" fill="rgba(241,245,249,0.92)" stroke="#9CA3AF" strokeWidth="1.2" />
      <circle cx="50" cy="50" r="45.2" fill="none" stroke="#CBD5E1" strokeWidth="0.6" />
      <circle cx="50" cy="50" r="34" fill="#FFFFFF" stroke="#9CA3AF" strokeWidth="0.9" />

      <text fill="#4B5563" fontSize="6.6" fontWeight="700" letterSpacing="0.8">
        <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
          {safeSchool}
        </textPath>
      </text>

      <text fill="#4B5563" fontSize="6.1" fontWeight="700" letterSpacing="0.7">
        <textPath href={`#${botArcId}`} startOffset="50%" textAnchor="middle">
          {safeSealLabel}
        </textPath>
      </text>

      <rect
        x={qrOffset - quietPad}
        y={qrOffset - quietPad}
        width={qrSize + quietPad * 2}
        height={qrSize + quietPad * 2}
        rx="1.2"
        fill="#FFFFFF"
      />
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? (
            <rect
              key={`${r}-${c}`}
              x={qrOffset + c * cell}
              y={qrOffset + r * cell}
              width={cell * 1.05}
              height={cell * 1.05}
              fill="#111827"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}

/** Official navy & gold school crest shield matching attached reference emblem. */
export function SchoolCrestSvg({
  className,
  watermark = false,
  ribbonText,
  primaryColor,
  accentColor,
  pageFill: customPageFill,
}: {
  className?: string;
  watermark?: boolean;
  ribbonText?: string;
  primaryColor?: string;
  accentColor?: string;
  pageFill?: string;
}) {
  const gold = accentColor || (watermark ? '#C6A34A' : '#F4C129');
  const navy = primaryColor || (watermark ? '#0D2C68' : '#0B2457');
  const pageFill = customPageFill || (watermark ? '#E2E8F0' : '#FFF7D6');
  const shortRibbon = (ribbonText || '').toUpperCase().slice(0, 22);

  return (
    <svg viewBox="0 0 120 124" className={className} aria-hidden="true">
      {/* Left laurel branch */}
      <path d="M27,92 C10,73 8,40 24,18" fill="none" stroke={gold} strokeWidth="2.8" strokeLinecap="round" />
      <g fill={gold}>
        <ellipse cx="14" cy="30" rx="5.5" ry="2.6" transform="rotate(-38 14 30)" />
        <ellipse cx="11" cy="43" rx="6" ry="2.7" transform="rotate(-24 11 43)" />
        <ellipse cx="11" cy="56" rx="6" ry="2.7" transform="rotate(-8 11 56)" />
        <ellipse cx="14" cy="69" rx="5.8" ry="2.6" transform="rotate(14 14 69)" />
        <ellipse cx="20" cy="81" rx="5.4" ry="2.4" transform="rotate(34 20 81)" />
      </g>

      {/* Right laurel branch */}
      <path d="M93,92 C110,73 112,40 96,18" fill="none" stroke={gold} strokeWidth="2.8" strokeLinecap="round" />
      <g fill={gold}>
        <ellipse cx="106" cy="30" rx="5.5" ry="2.6" transform="rotate(38 106 30)" />
        <ellipse cx="109" cy="43" rx="6" ry="2.7" transform="rotate(24 109 43)" />
        <ellipse cx="109" cy="56" rx="6" ry="2.7" transform="rotate(8 109 56)" />
        <ellipse cx="106" cy="69" rx="5.8" ry="2.6" transform="rotate(-14 106 69)" />
        <ellipse cx="100" cy="81" rx="5.4" ry="2.4" transform="rotate(-34 100 81)" />
      </g>

      {/* Crowned outer shield */}
      <path
        d="M32,16 Q60,10 88,16 L88,58 C88,80 60,96 60,96 C60,96 32,80 32,58 Z"
        fill={navy}
        stroke={gold}
        strokeWidth="3.8"
        strokeLinejoin="round"
      />
      {/* Inner double border */}
      <path
        d="M38,21 Q60,16 82,21 L82,56 C82,74 60,88 60,88 C60,88 38,74 38,56 Z"
        fill="none"
        stroke={gold}
        strokeWidth="1.5"
      />
      {/* Inner side pillar accent lines */}
      <line x1="45" y1="26" x2="45" y2="70" stroke={gold} strokeWidth="1" opacity="0.55" />
      <line x1="75" y1="26" x2="75" y2="70" stroke={gold} strokeWidth="1" opacity="0.55" />

      {/* Torch flame */}
      <path d="M60,23 C65,30 67,36 60,42 C53,36 55,30 60,23 Z" fill={gold} />
      <path d="M60,29 C62.5,33 63.5,36 60,39.5 C56.5,36 57.5,33 60,29 Z" fill={pageFill} opacity="0.8" />
      <rect x="57.5" y="42" width="5" height="6" rx="1" fill={gold} />

      {/* Open book */}
      <path
        d="M42,50 Q51,46 60,51 Q69,46 78,50 L78,66 Q69,62 60,67 Q51,62 42,66 Z"
        fill={pageFill}
        stroke={gold}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <line x1="60" y1="51" x2="60" y2="67" stroke={navy} strokeWidth="1.5" />
      <line x1="46" y1="54" x2="56" y2="55" stroke={navy} strokeWidth="0.9" opacity="0.5" />
      <line x1="46" y1="58" x2="56" y2="59" stroke={navy} strokeWidth="0.9" opacity="0.5" />
      <line x1="64" y1="55" x2="74" y2="54" stroke={navy} strokeWidth="0.9" opacity="0.5" />
      <line x1="64" y1="59" x2="74" y2="58" stroke={navy} strokeWidth="0.9" opacity="0.5" />

      {/* Torch pedestal */}
      <polygon points="56,69 64,69 61.5,82 58.5,82" fill={gold} />

      {/* Scroll ribbon banner */}
      <path
        d="M17,92 Q60,111 103,92 L97,104 Q60,122 23,104 Z"
        fill={gold}
        stroke={navy}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {!watermark && shortRibbon && (
        <text
          x="60"
          y="108.5"
          textAnchor="middle"
          fill={navy}
          fontSize="5.2"
          fontWeight="900"
          letterSpacing="0.4"
        >
          {shortRibbon}
        </text>
      )}
    </svg>
  );
}

/** Delicate guilloche security wave mesh placed strictly in edges/corners like reference cards. */
export function GuillocheMeshSvg({
  className,
  placement,
  accentColor = '#C7A64B',
}: {
  className?: string;
  placement: 'portrait-front' | 'portrait-back' | 'landscape-front' | 'landscape-back';
  accentColor?: string;
}) {
  const bands = Array.from({ length: 10 }, (_, i) => i);

  if (placement === 'portrait-front') {
    return (
      <svg viewBox="0 0 300 320" preserveAspectRatio="none" className={className} aria-hidden="true">
        {/* Left faint theme swoop */}
        {bands.map((i) => (
          <path
            key={`l-${i}`}
            d={`M -12,${18 + i * 7} C 48,${35 + i * 10} 26,${125 - i * 6} -10,${175 + i * 3}`}
            fill="none"
            stroke={accentColor}
            strokeWidth="0.55"
            opacity="0.34"
          />
        ))}
        {/* Right faint theme swoop */}
        {bands.map((i) => (
          <path
            key={`r-${i}`}
            d={`M 312,${10 + i * 8} C 242,${26 + i * 11} 230,${120 - i * 4} 312,${170 + i * 4}`}
            fill="none"
            stroke={accentColor}
            strokeWidth="0.55"
            opacity="0.36"
          />
        ))}
        {/* Bottom security wave ribbon above footer rule */}
        {bands.map((i) => (
          <path
            key={`b-${i}`}
            d={`M -10,${248 + i * 3.5} C 70,${215 + i * 7} 170,${288 - i * 3} 310,${242 + i * 4}`}
            fill="none"
            stroke={i % 2 === 0 ? accentColor : '#94A3B8'}
            strokeWidth="0.55"
            opacity="0.32"
          />
        ))}
      </svg>
    );
  }

  if (placement === 'portrait-back') {
    return (
      <svg viewBox="0 0 300 360" preserveAspectRatio="none" className={className} aria-hidden="true">
        {/* Top-right slate/theme swirl */}
        {bands.map((i) => (
          <path
            key={`tr-${i}`}
            d={`M 135,-8 C 195,${48 + i * 7} 230,${12 + i * 12} 312,${95 + i * 5}`}
            fill="none"
            stroke={i % 2 === 0 ? accentColor : '#94A3B8'}
            strokeWidth="0.55"
            opacity="0.35"
          />
        ))}
        {/* Bottom corner waves */}
        {bands.map((i) => (
          <path
            key={`bb-${i}`}
            d={`M -10,${330 - i * 3} C 90,${285 + i * 6} 210,${355 - i * 5} 310,${288 + i * 4}`}
            fill="none"
            stroke={i % 2 === 0 ? accentColor : '#94A3B8'}
            strokeWidth="0.55"
            opacity="0.32"
          />
        ))}
      </svg>
    );
  }

  if (placement === 'landscape-front') {
    return (
      <svg viewBox="0 0 420 200" preserveAspectRatio="none" className={className} aria-hidden="true">
        {bands.map((i) => (
          <path
            key={`lf-${i}`}
            d={`M 250,-8 C 300,${40 + i * 8} 335,${18 + i * 12} 425,${88 + i * 6}`}
            fill="none"
            stroke={accentColor}
            strokeWidth="0.55"
            opacity="0.34"
          />
        ))}
        {bands.map((i) => (
          <path
            key={`lb-${i}`}
            d={`M 140,206 C 210,${145 + i * 6} 310,${196 - i * 5} 425,${140 + i * 5}`}
            fill="none"
            stroke={i % 2 === 0 ? accentColor : '#94A3B8'}
            strokeWidth="0.55"
            opacity="0.32"
          />
        ))}
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 420 200" preserveAspectRatio="none" className={className} aria-hidden="true">
      {bands.map((i) => (
        <path
          key={`br-${i}`}
          d={`M 300,-8 C 340,${55 + i * 8} 360,${18 + i * 10} 428,${105 + i * 6}`}
          fill="none"
          stroke={i % 2 === 0 ? accentColor : '#94A3B8'}
          strokeWidth="0.55"
          opacity="0.32"
        />
      ))}
      {bands.map((i) => (
        <path
          key={`bl-${i}`}
          d={`M -10,${162 + i * 4} C 110,${125 + i * 6} 260,${196 - i * 4} 428,${155 + i * 3}`}
          fill="none"
          stroke={i % 2 === 0 ? accentColor : '#94A3B8'}
          strokeWidth="0.55"
          opacity="0.28"
        />
      ))}
    </svg>
  );
}
