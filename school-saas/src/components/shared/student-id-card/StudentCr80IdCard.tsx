'use client';

import { useId } from 'react';
import { Phone, Home } from 'lucide-react';
import type {
  StudentIdCardConfig,
  StudentIdCardData,
  StudentIdCardOrientation,
  StudentIdCardSchoolInfo,
} from '@/lib/types/student-id-card';
import { cn } from '@/lib/utils';
import {
  buildStudentVerifyUrl,
  CircularSealQrSvg,
  Code39BarcodeSvg,
  GuillocheMeshSvg,
  SchoolCrestSvg,
} from './id-card-codes';
import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';
import { AutoTrimmedSignatureImg } from '@/components/shared/AutoTrimmedSignatureImg';
import { resolveIdCardTheme } from './id-card-theme';

interface StudentCr80IdCardProps {
  student: StudentIdCardData;
  school: StudentIdCardSchoolInfo;
  config: StudentIdCardConfig;
  orientation: StudentIdCardOrientation;
  side: 'front' | 'back';
  className?: string;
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

/**
 * Pixel-faithful ISO/IEC 7810 ID-1 (CR80) Student Identity Card renderer.
 * Uses pure `@container` + `cqw` typography so cards look identical across
 * phones, tablets, desktops, modals, and student portal sidebars.
 */
export function StudentCr80IdCard({
  student,
  school,
  config,
  orientation,
  side,
  className,
}: StudentCr80IdCardProps) {
  const principalSignatureUrl = sanitizeSignatureDataUrl(config.principalSignatureUrl);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const initials = getInitials(student.fullName);
  const classLabel = formatClassLabel(student.className, student.sectionName);
  const schoolNameUpper = (school.name || 'Greenwood High School').toUpperCase();
  const locationUpper = (config.schoolLocation || 'Freetown, Sierra Leone').toUpperCase();
  const qrToken = buildStudentVerifyUrl(
    school,
    student.admissionNumber,
    student.qrToken || `${config.verifiedPrefix}:${student.admissionNumber}`,
    student.cardSerial,
  );
  const verifiedFooterText = student.cardSerial
    ? `${student.cardSerial}${student.cardVersion ? ` · v${student.cardVersion}` : ''}`
    : `VERIFIED ID • ${config.verifiedPrefix}`;
  const guardianName = student.guardianName || 'School Registry';
  const guardianRel = student.guardianRelationship || 'Primary Guardian';
  const guardianPhone = student.guardianPhone || config.schoolPhone;
  const studentAddress = student.address || config.schoolLocation;

  const theme = resolveIdCardTheme(config, school);

  const CrestEl = school.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={school.logoUrl}
      alt={school.name}
      referrerPolicy="no-referrer"
      className="w-full h-full object-contain rounded-[4px] bg-white/10 p-[3%]"
    />
  ) : (
    <SchoolCrestSvg
      className="w-full h-full"
      ribbonText={school.name}
      primaryColor={theme.primaryDark}
      accentColor={theme.accent}
      pageFill={theme.crestPageFill}
    />
  );

  const PhotoEl = student.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={student.avatarUrl}
      alt={student.fullName}
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover object-top"
    />
  ) : (
    <div
      className="w-full h-full flex items-center justify-center bg-[#E8EBEF] font-black text-[11cqw] tracking-wide"
      style={{ color: theme.labelColor }}
    >
      {initials}
    </div>
  );

  /* =====================================================================
     1. PORTRAIT FRONT — CR80 (53.98 × 85.6 mm)
     Exact visual match to attached reference Image 1
     ===================================================================== */
  if (orientation === 'portrait' && side === 'front') {
    return (
      <div className={cn('w-full @container', className)}>
        <div
          className="relative w-full aspect-[53.98/85.6] rounded-[clamp(10px,4.5cqw,16px)] overflow-hidden bg-[#FCFCFD] text-[#0F172A] ring-1 ring-slate-900/12 select-none"
          style={{ boxShadow: `0 14px 34px ${theme.shadowRgba}` }}
          data-cr80-card="portrait-front"
        >
        {/* Top Primary Zone with Sharp Double-Accent Chevron SVG */}
        <svg
          viewBox="0 0 540 430"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 w-full h-[50.2%] pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}-pf-primary`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.primaryLight} />
              <stop offset="100%" stopColor={theme.primaryDark} />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="540" height="430" fill="#FCFCFD" />
          <path d="M0,0 L540,0 L540,285 L270,398 L0,285 Z" fill={`url(#${uid}-pf-primary)`} />
          <path d="M0,284 L270,396 L540,284 L540,322 L270,428 L0,322 Z" fill={theme.accent} />
          <path
            d="M0,268 L270,380 L540,268"
            fill="none"
            stroke={theme.accent}
            strokeWidth="4.2"
          />
        </svg>

        {/* Guilloche security waves in lower white section */}
        <GuillocheMeshSvg
          placement="portrait-front"
          accentColor={theme.guillocheAccent}
          className="absolute inset-x-0 top-[36%] bottom-[6.5%] w-full h-[57.5%] pointer-events-none"
        />

        {/* Faint crest watermark centered behind detail rows */}
        <div className="absolute left-1/2 top-[73.5%] -translate-x-1/2 -translate-y-1/2 w-[52%] opacity-[0.12] pointer-events-none">
          <SchoolCrestSvg
            watermark
            primaryColor={theme.watermarkPrimary}
            accentColor={theme.watermarkAccent}
            className="w-full h-auto"
          />
        </div>

        {/* Lanyard punch slot */}
        {config.showLanyardSlot && (
          <div
            className="absolute top-[2.5%] left-1/2 -translate-x-1/2 w-[21.5%] h-[3.4%] rounded-full bg-[#E5E9EF] shadow-[inset_0_2px_4px_rgba(15,23,42,0.42)] border border-slate-500/40 z-30"
            aria-hidden="true"
          />
        )}

        {/* Header content inside Primary Zone */}
        <div className="relative z-10 pt-[9%] px-[6%]">
          <div className="flex items-center gap-[3.2cqw]">
            <div className="w-[17.5%] aspect-[120/124] shrink-0">{CrestEl}</div>
            <div className="min-w-0 flex-1">
              <p
                className="font-black uppercase leading-[1.06] tracking-[0.01em] text-[5.15cqw] truncate"
                style={{ color: theme.headerTitleColor }}
              >
                {schoolNameUpper}
              </p>
              <p
                className="font-semibold uppercase tracking-[0.03em] text-[3.35cqw] leading-tight mt-[1cqw] truncate"
                style={{ color: theme.headerSubtitleColor }}
              >
                {locationUpper}
              </p>
            </div>
          </div>

          <div className="mt-[4.2cqw] flex justify-center">
            <span
              className="inline-flex items-center justify-center rounded-full font-black uppercase tracking-[0.035em] px-[6.5cqw] py-[1.4cqw] text-[4.05cqw] shadow-sm"
              style={{ backgroundColor: theme.accent, color: theme.pillTextColor }}
            >
              Student Identity Card
            </span>
          </div>

          <p
            className="mt-[2.2cqw] text-center font-bold uppercase tracking-[0.04em] text-[3.2cqw]"
            style={{ color: theme.headerSubtitleColor }}
          >
            Academic Year {config.academicYear}
          </p>
        </div>

        {/* Centered Triple-Border Portrait Photo Frame sitting squarely over chevron */}
        <div
          className="absolute left-1/2 top-[30.5%] -translate-x-1/2 w-[42.5%] aspect-[1/1.04] rounded-[4.2cqw] p-[0.8cqw] z-20"
          style={{
            backgroundColor: theme.primaryDark,
            boxShadow: `0 6px 18px ${theme.shadowRgba}`,
          }}
        >
          <div
            className="w-full h-full rounded-[3.5cqw] p-[1cqw]"
            style={{ backgroundColor: theme.accent }}
          >
            <div className="w-full h-full rounded-[2.8cqw] bg-white p-[0.75cqw]">
              <div className="w-full h-full rounded-[2.2cqw] overflow-hidden bg-[#E8EBEF]">
                {PhotoEl}
              </div>
            </div>
          </div>
        </div>

        {/* Student Full Name + Thin Accent Underline */}
        <div className="absolute inset-x-[6%] top-[60.8%] z-20 text-center">
          <p
            className="font-black uppercase tracking-[0.02em] leading-[1.08] text-[7.1cqw] truncate"
            style={{ color: theme.labelColor }}
          >
            {student.fullName}
          </p>
          <div
            className="mt-[1.8cqw] h-[0.55cqw] w-full rounded-full"
            style={{ backgroundColor: theme.dividerColor }}
          />
        </div>

        {/* Airy 2-Column Student Metadata Rows */}
        <div
          className={cn(
            'absolute left-[6%] right-[24%] top-[67.6%] z-20 text-[3.85cqw] leading-[1.15]',
            config.showBloodGroup && config.showHouse ? 'space-y-[1.8cqw]' : 'space-y-[2.6cqw]',
          )}
        >
          <div className="grid grid-cols-[27cqw_1fr] items-baseline">
            <span className="font-extrabold whitespace-nowrap" style={{ color: theme.labelColor }}>
              Student ID:
            </span>
            <span className="font-semibold text-[#111827] tabular-nums truncate">
              {student.admissionNumber}
            </span>
          </div>
          <div className="grid grid-cols-[27cqw_1fr] items-baseline">
            <span className="font-extrabold whitespace-nowrap" style={{ color: theme.labelColor }}>
              Class:
            </span>
            <span className="font-semibold text-[#111827] truncate">{classLabel}</span>
          </div>
          {config.showHouse && (
            <div className="grid grid-cols-[27cqw_1fr] items-baseline">
              <span className="font-extrabold whitespace-nowrap" style={{ color: theme.labelColor }}>
                House:
              </span>
              <span className="font-semibold text-[#111827] truncate">
                {student.houseName || '—'}
              </span>
            </div>
          )}
          <div className="grid grid-cols-[27cqw_1fr] items-baseline">
            <span className="font-extrabold whitespace-nowrap" style={{ color: theme.labelColor }}>
              Valid Thru:
            </span>
            <span className="font-semibold text-[#111827] truncate">{config.validThruLabel}</span>
          </div>
          {config.showBloodGroup && (
            <div className="grid grid-cols-[27cqw_1fr] items-baseline">
              <span className="font-extrabold whitespace-nowrap" style={{ color: theme.labelColor }}>
                Blood Group:
              </span>
              <span className="font-semibold text-[#111827] truncate">
                {student.bloodGroup || '—'}
              </span>
            </div>
          )}
        </div>

        {/* Circular Official Verification Seal + QR Code */}
        <div className="absolute right-[3.8%] bottom-[7.8%] w-[33%] aspect-square z-20 pointer-events-none">
          <CircularSealQrSvg
            uid={`${uid}-pf`}
            schoolName={school.name}
            token={qrToken}
            className="w-full h-full drop-shadow-sm"
          />
        </div>

        {/* Thin Accent Rule Above Bottom Footer */}
        <div
          className="absolute inset-x-0 bottom-[8.8%] h-[0.45cqw] z-10"
          style={{ backgroundColor: theme.dividerColor }}
        />

        {/* Principal Signature & Verified ID Footer */}
        <div className="absolute inset-x-0 bottom-0 h-[8.8%] bg-[#FCFCFD]/90 px-[5.8%] flex items-center justify-between gap-[2cqw] z-20">
          <div className="min-w-0">
            <div className="flex items-center gap-[1.4cqw] text-[2.45cqw] text-[#1E293B] leading-none min-w-0">
              <span className="shrink-0">Principal Signature:</span>
              {principalSignatureUrl ? (
                <AutoTrimmedSignatureImg
                  src={principalSignatureUrl}
                  alt={`${config.principalName} signature`}
                  className="h-[4.8cqw] max-w-[32cqw] object-contain object-left"
                />
              ) : (
                <span
                  className="italic font-semibold text-[4.1cqw] truncate"
                  style={{
                    color: theme.labelColor,
                    fontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive",
                  }}
                >
                  {config.principalName}
                </span>
              )}
            </div>
            <p className="text-[2.4cqw] font-medium text-[#1E293B] leading-none mt-[1.1cqw] truncate">
              {config.principalName} • {config.principalTitle}
            </p>
          </div>
          <p className="text-[2.2cqw] font-bold text-[#0F172A] uppercase tracking-[0.02em] shrink-0 whitespace-nowrap self-end pb-[1.5cqw]">
            {verifiedFooterText}
          </p>
        </div>
        </div>
      </div>
    );
  }

  /* =====================================================================
     2. PORTRAIT BACK — CR80 (53.98 × 85.6 mm)
     Exact visual match to attached reference Image 2
     ===================================================================== */
  if (orientation === 'portrait' && side === 'back') {
    return (
      <div className={cn('w-full @container', className)}>
        <div
          className="relative w-full aspect-[53.98/85.6] rounded-[clamp(10px,4.5cqw,16px)] overflow-hidden bg-[#FCFCFD] text-[#0F172A] ring-1 ring-slate-900/12 select-none flex flex-col"
          style={{ boxShadow: `0 14px 34px ${theme.shadowRgba}` }}
          data-cr80-card="portrait-back"
        >
        {/* Top White Margin + Lanyard Punch Slot */}
        <div className="relative h-[10.5%] bg-[#FFFFFF] shrink-0">
          {config.showLanyardSlot && (
            <div
              className="absolute top-[34%] left-1/2 -translate-x-1/2 w-[21.5%] h-[32%] rounded-full bg-[#DCE1E7] shadow-[inset_0_2px_4px_rgba(15,23,42,0.3)] border border-slate-400/40"
              aria-hidden="true"
            />
          )}
        </div>

        {/* Glossy Dark Magnetic Stripe + Accent Bar */}
        {config.showMagneticStripe ? (
          <div className="shrink-0">
            <div className="h-[13.5cqw] bg-gradient-to-br from-[#2B2825] via-[#1C1A18] to-[#121110]" />
            <div className="h-[1.6cqw]" style={{ backgroundColor: theme.accent }} />
          </div>
        ) : (
          <div className="shrink-0">
            <div className="h-[2.4cqw]" style={{ backgroundColor: theme.primary }} />
            <div className="h-[1.4cqw]" style={{ backgroundColor: theme.accent }} />
          </div>
        )}

        {/* Main White Body */}
        <div className="relative flex-1 flex flex-col px-[6.5%] pt-[4.5%] pb-[3%] min-h-0">
          <GuillocheMeshSvg
            placement="portrait-back"
            accentColor={theme.guillocheAccent}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {/* Faint Crest Watermark positioned right-of-center behind Terms */}
          <div className="absolute right-[4%] top-[48%] -translate-y-1/2 w-[48%] opacity-[0.14] pointer-events-none">
            <SchoolCrestSvg
              watermark
              primaryColor={theme.watermarkPrimary}
              accentColor={theme.watermarkAccent}
              className="w-full h-auto"
            />
          </div>

          <div className="relative z-10 space-y-[3.8cqw] leading-[1.32]">
            {/* Emergency Contacts */}
            <div>
              <div
                className="inline-flex items-center gap-[1.3cqw] border-b-[0.5cqw] pb-[0.8cqw] mb-[1.6cqw]"
                style={{ borderBottomColor: theme.dividerColor }}
              >
                <Phone
                  className="w-[3.4cqw] h-[3.4cqw] shrink-0"
                  style={{ color: theme.labelColor }}
                />
                <p
                  className="font-black uppercase tracking-[0.02em] text-[3.55cqw]"
                  style={{ color: theme.labelColor }}
                >
                  Emergency Contacts
                </p>
              </div>
              <p className="font-extrabold text-[#111827] uppercase text-[2.75cqw]">
                Emergency Contact
              </p>
              <p className="text-[#1F2937] text-[2.7cqw] truncate">{guardianName}</p>
              <p className="text-[#1F2937] text-[2.7cqw] truncate">Relationship: {guardianRel}</p>
              <p className="text-[#1F2937] text-[2.7cqw] tabular-nums">Phone: {guardianPhone}</p>
              {student.altContactPhone && (
                <p className="text-[#1F2937] text-[2.65cqw] truncate">
                  Alternative: {student.altContactPhone}
                  {student.altContactName ? ` (${student.altContactName})` : ''}
                </p>
              )}
            </div>

            {/* Student Address */}
            <div>
              <div
                className="inline-block border-b-[0.5cqw] pb-[0.8cqw] mb-[1.6cqw]"
                style={{ borderBottomColor: theme.dividerColor }}
              >
                <p
                  className="font-black uppercase tracking-[0.02em] text-[3.55cqw]"
                  style={{ color: theme.labelColor }}
                >
                  Student Address
                </p>
              </div>
              <p className="font-extrabold text-[#111827] uppercase text-[2.75cqw]">
                Residential Address
              </p>
              <p className="text-[#1F2937] text-[2.7cqw] line-clamp-2">{studentAddress}</p>
            </div>

            {/* Terms & Conditions */}
            <div>
              <p className="font-extrabold text-[#111827] uppercase text-[2.65cqw] mb-[1.2cqw]">
                Terms &amp; Conditions
              </p>
              <ol className="list-decimal pl-[4.2cqw] space-y-[1cqw] text-[#1F2937] text-[2.45cqw] leading-[1.3]">
                <li>This card is the property of {school.name} and is non-transferable.</li>
                <li>Students must wear and display this ID visibly at all times while on campus and at school events.</li>
                <li>If found, please return to the school Registry Office.</li>
                <li>Report lost or stolen cards immediately to the Registry or Bursar Office. Replacement fees apply.</li>
              </ol>
            </div>
          </div>

          {/* Campus Contact + Crisp White-Backed Code 39 Barcode */}
          <div className="relative z-10 mt-auto pt-[3cqw] text-center">
            <p className="font-extrabold uppercase text-[#111827] tracking-[0.02em] text-[2.5cqw]">
              Campus Contact &amp; Inquiries
            </p>
            <p className="text-[#1F2937] text-[2.4cqw] leading-[1.32] truncate">
              Email: {config.schoolEmail}
            </p>
            <p className="text-[#1F2937] text-[2.4cqw] leading-[1.32] truncate">
              Web: {config.schoolWebsite}
            </p>
            <p className="text-[#1F2937] text-[2.4cqw] leading-[1.32] tabular-nums">
              Phone: {config.schoolPhone}
            </p>

            <div className="mt-[2.2cqw] mx-auto w-[92%] h-[13cqw] bg-white px-[2.4cqw] py-[1.4cqw] rounded-[1cqw] shadow-xs flex flex-col justify-center">
              <Code39BarcodeSvg
                value={student.admissionNumber}
                className="w-full h-full flex flex-col justify-center"
                textClassName="text-center font-mono font-semibold tracking-[0.14em] text-[#111827] leading-none text-[2.6cqw] mt-[0.5cqw]"
                height={28}
              />
            </div>
          </div>
        </div>

        {/* Bottom Rich Primary Footer Bar with Accent Top Rule */}
        <div
          className="border-t-[1.1cqw] px-[4%] py-[2.8cqw] text-center shrink-0"
          style={{
            borderTopColor: theme.accent,
            backgroundImage: `linear-gradient(to bottom, ${theme.primaryLight}, ${theme.primaryDark})`,
            color: theme.footerTextColor,
          }}
        >
          <p className="font-extrabold uppercase tracking-[0.04em] text-[2.45cqw] truncate leading-tight">
            {schoolNameUpper} • {locationUpper}
          </p>
          <p className="opacity-90 font-semibold uppercase tracking-[0.03em] text-[2.2cqw] mt-[0.8cqw] truncate leading-tight">
            FOUNDED {config.foundedYear} • {config.motto.toUpperCase()}
          </p>
        </div>
        </div>
      </div>
    );
  }

  /* =====================================================================
     3. LANDSCAPE FRONT — CR80 (85.6 × 53.98 mm)
     Exact visual match to attached reference Image 3 (LEFT)
     ===================================================================== */
  if (orientation === 'landscape' && side === 'front') {
    return (
      <div className={cn('w-full @container', className)}>
        <div
          className="relative w-full aspect-[85.6/53.98] rounded-[clamp(10px,3.1cqw,16px)] overflow-hidden bg-[#FCFCFD] text-[#0F172A] ring-1 ring-slate-900/12 select-none"
          style={{ boxShadow: `0 14px 34px ${theme.shadowRgba}` }}
          data-cr80-card="landscape-front"
        >
        {/* Top Primary Header with Sweeping Curved Accent Ribbon */}
        <svg
          viewBox="0 0 856 215"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 w-full h-[39.8%] pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}-lf-primary`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={theme.primaryLight} />
              <stop offset="100%" stopColor={theme.primaryDark} />
            </linearGradient>
            <linearGradient id={`${uid}-lf-accent`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={theme.accentEdge} />
              <stop offset="50%" stopColor={theme.accentMid} />
              <stop offset="100%" stopColor={theme.accentEdge} />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="856" height="215" fill="#FCFCFD" />
          <path d="M0,0 L856,0 L856,162 C630,118 280,210 0,164 Z" fill={`url(#${uid}-lf-primary)`} />
          <path
            d="M0,164 C280,210 630,118 856,162 L856,184 C630,136 280,224 0,180 Z"
            fill={`url(#${uid}-lf-accent)`}
          />
        </svg>

        {/* Faint guilloche waves on right side */}
        <GuillocheMeshSvg
          placement="landscape-front"
          accentColor={theme.guillocheAccent}
          className="absolute inset-x-0 bottom-0 w-full h-[70%] pointer-events-none"
        />

        {/* Faint crest watermark sitting between details and circular seal */}
        <div className="absolute left-[69%] top-[73%] -translate-x-1/2 -translate-y-1/2 w-[25%] opacity-[0.15] pointer-events-none">
          <SchoolCrestSvg
            watermark
            primaryColor={theme.watermarkPrimary}
            accentColor={theme.watermarkAccent}
            className="w-full h-auto"
          />
        </div>

        {/* Lanyard punch slot */}
        {config.showLanyardSlot && (
          <div
            className="absolute top-[3.4%] left-1/2 -translate-x-1/2 w-[13.5%] h-[5.4%] rounded-full bg-[#CBD2DA]/80 shadow-[inset_0_2px_4px_rgba(15,23,42,0.38)] border border-slate-500/30 z-30"
            aria-hidden="true"
          />
        )}

        {/* Header Content */}
        <div className="relative z-10 px-[4.6%] pt-[5.4%] flex items-start justify-between gap-[3cqw]">
          <div className="flex items-center gap-[2.2cqw] min-w-0 max-w-[60%]">
            <div className="w-[10.5cqw] aspect-[120/124] shrink-0">{CrestEl}</div>
            <div className="min-w-0">
              <p
                className="font-black uppercase leading-[1.06] tracking-[0.015em] text-[3.15cqw] truncate"
                style={{ color: theme.headerTitleColor }}
              >
                {schoolNameUpper}
              </p>
              <p
                className="font-semibold uppercase tracking-[0.03em] text-[1.95cqw] mt-[0.4cqw] truncate"
                style={{ color: theme.headerSubtitleColor }}
              >
                {locationUpper}
              </p>
              <p
                className="opacity-90 font-medium uppercase tracking-[0.03em] text-[1.65cqw] mt-[0.25cqw]"
                style={{ color: theme.headerSubtitleColor }}
              >
                FOUNDED {config.foundedYear}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0 pt-[0.6cqw]">
            <span
              className="inline-flex items-center justify-center rounded-full font-black uppercase tracking-[0.03em] px-[2.8cqw] py-[0.8cqw] text-[2.05cqw]"
              style={{ backgroundColor: theme.accent, color: theme.pillTextColor }}
            >
              Student Identity Card
            </span>
            <p
              className="font-bold uppercase tracking-[0.04em] text-[1.9cqw] mt-[1.1cqw]"
              style={{ color: theme.headerSubtitleColor }}
            >
              Academic Year {config.academicYear}
            </p>
          </div>
        </div>

        {/* Left Portrait Photo Frame */}
        <div
          className="absolute left-[4.6%] top-[36.5%] w-[24.5%] aspect-[1/1.08] rounded-[2.6cqw] p-[0.55cqw] z-20"
          style={{
            backgroundColor: theme.primaryDark,
            boxShadow: `0 6px 14px ${theme.shadowRgba}`,
          }}
        >
          <div
            className="w-full h-full rounded-[2.1cqw] p-[0.75cqw]"
            style={{ backgroundColor: theme.accent }}
          >
            <div className="w-full h-full rounded-[1.5cqw] bg-white p-[0.5cqw]">
              <div className="w-full h-full rounded-[1.2cqw] overflow-hidden bg-[#E8EBEF]">
                {PhotoEl}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom-Left Principal Signature */}
        <div className="absolute left-[4.6%] bottom-[5%] max-w-[46%] z-20">
          <div className="flex items-center gap-[1cqw] text-[1.9cqw] text-[#1E293B] leading-none min-w-0">
            <span className="shrink-0">Principal Signature:</span>
            {principalSignatureUrl ? (
              <AutoTrimmedSignatureImg
                src={principalSignatureUrl}
                alt={`${config.principalName} signature`}
                className="h-[3.8cqw] max-w-[26cqw] object-contain object-left"
              />
            ) : (
              <span
                className="italic font-semibold text-[3.1cqw] truncate"
                style={{
                  color: theme.labelColor,
                  fontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive",
                }}
              >
                {config.principalName}
              </span>
            )}
          </div>
          <p className="text-[1.85cqw] font-medium text-[#1E293B] mt-[0.8cqw] truncate">
            {config.principalName} • {config.principalTitle}
          </p>
        </div>

        {/* Right Column: Student Name + Accent Rule + Rows */}
        <div className="absolute left-[33.2%] right-[4.6%] top-[38.5%] z-20">
          <p
            className="font-black uppercase tracking-[0.02em] leading-[1.06] text-[4.5cqw] truncate"
            style={{ color: theme.labelColor }}
          >
            {student.fullName}
          </p>
          <div
            className="mt-[1.1cqw] h-[0.4cqw] w-full"
            style={{ backgroundColor: theme.dividerColor }}
          />

          <div className="mt-[1.8cqw] pr-[26%] space-y-[1.2cqw] text-[2.4cqw] leading-[1.15]">
            <div className="grid grid-cols-[19cqw_1fr] items-baseline">
              <span
                className="font-extrabold uppercase whitespace-nowrap"
                style={{ color: theme.labelColor }}
              >
                Student ID:
              </span>
              <span className="font-bold text-[#111827] tabular-nums truncate">
                {student.admissionNumber}
              </span>
            </div>
            <div className="grid grid-cols-[19cqw_1fr] items-baseline">
              <span
                className="font-extrabold uppercase whitespace-nowrap"
                style={{ color: theme.labelColor }}
              >
                Class:
              </span>
              <span className="font-bold text-[#111827] truncate">{classLabel}</span>
            </div>
            {config.showHouse && (
              <div className="grid grid-cols-[19cqw_1fr] items-baseline">
                <span
                  className="font-extrabold uppercase whitespace-nowrap"
                  style={{ color: theme.labelColor }}
                >
                  House:
                </span>
                <span className="font-bold text-[#111827] inline-flex items-center gap-[0.8cqw] truncate">
                  <span className="truncate">{student.houseName || '—'}</span>
                  {student.houseName && (
                    <Home className="w-[2.5cqw] h-[2.5cqw] text-[#B91C1C] shrink-0 fill-[#DC2626]" />
                  )}
                </span>
              </div>
            )}
            <div className="grid grid-cols-[19cqw_1fr] items-baseline">
              <span
                className="font-extrabold uppercase whitespace-nowrap"
                style={{ color: theme.labelColor }}
              >
                Valid Until:
              </span>
              <span className="font-bold text-[#111827] truncate">{config.validThruLabel}</span>
            </div>
            {config.showBloodGroup && (
              <div className="grid grid-cols-[19cqw_1fr] items-baseline">
                <span
                  className="font-extrabold uppercase whitespace-nowrap"
                  style={{ color: theme.labelColor }}
                >
                  Blood Group:
                </span>
                <span className="font-bold text-[#111827] truncate">
                  {student.bloodGroup || '—'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Bottom-Right Official Circular Verification Seal + QR */}
        <div className="absolute right-[3.2%] bottom-[4.8%] w-[21.5%] aspect-square z-20 pointer-events-none">
          <CircularSealQrSvg
            uid={`${uid}-lf`}
            schoolName={school.name}
            token={qrToken}
            className="w-full h-full drop-shadow-sm"
          />
        </div>
        </div>
      </div>
    );
  }

  /* =====================================================================
     4. LANDSCAPE BACK — CR80 (85.6 × 53.98 mm)
     Exact visual match to attached reference Image 3 (RIGHT)
     ===================================================================== */
  return (
    <div className={cn('w-full @container', className)}>
      <div
        className="relative w-full aspect-[85.6/53.98] rounded-[clamp(10px,3.1cqw,16px)] overflow-hidden bg-[#FCFCFD] text-[#0F172A] ring-1 ring-slate-900/12 select-none flex flex-col"
        style={{ boxShadow: `0 14px 34px ${theme.shadowRgba}` }}
        data-cr80-card="landscape-back"
      >
      {/* White Top Strip + Punch Slot */}
      <div className="relative h-[13.5%] bg-[#FFFFFF] shrink-0">
        {config.showLanyardSlot && (
          <div
            className="absolute top-[28%] left-1/2 -translate-x-1/2 w-[13.5%] h-[42%] rounded-full bg-[#DCE1E7] shadow-[inset_0_2px_4px_rgba(15,23,42,0.3)] border border-slate-400/40"
            aria-hidden="true"
          />
        )}
      </div>

      {/* Thick Dark Magnetic Stripe + Solid Accent Bar */}
      {config.showMagneticStripe ? (
        <div className="shrink-0">
          <div className="h-[8.8cqw] bg-gradient-to-br from-[#2B2825] via-[#1C1A18] to-[#121110]" />
          <div className="h-[1.1cqw]" style={{ backgroundColor: theme.accent }} />
        </div>
      ) : (
        <div className="shrink-0">
          <div className="h-[1.8cqw]" style={{ backgroundColor: theme.primary }} />
          <div className="h-[1cqw]" style={{ backgroundColor: theme.accent }} />
        </div>
      )}

      {/* 2-Column Body */}
      <div className="relative flex-1 grid grid-cols-[1.08fr_0.92fr] gap-[4.2cqw] px-[4.6%] pt-[3.4%] pb-[2.8%] min-h-0">
        <GuillocheMeshSvg
          placement="landscape-back"
          accentColor={theme.guillocheAccent}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Large Centered Faint Crest Watermark */}
        <div className="absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2 w-[27%] opacity-[0.14] pointer-events-none">
          <SchoolCrestSvg
            watermark
            primaryColor={theme.watermarkPrimary}
            accentColor={theme.watermarkAccent}
            className="w-full h-auto"
          />
        </div>

        {/* Left Column */}
        <div className="relative z-10 flex flex-col justify-between leading-[1.3] min-w-0">
          <div>
            <div
              className="inline-flex items-center gap-[0.9cqw] border-b-[0.4cqw] pb-[0.55cqw] mb-[1.1cqw]"
              style={{ borderBottomColor: theme.dividerColor }}
            >
              <Phone
                className="w-[2.4cqw] h-[2.4cqw] shrink-0"
                style={{ color: theme.labelColor }}
              />
              <p
                className="font-black uppercase tracking-[0.02em] text-[2.4cqw]"
                style={{ color: theme.labelColor }}
              >
                Emergency Contacts
              </p>
            </div>
            <p className="font-extrabold text-[#111827] uppercase text-[1.95cqw]">
              Emergency Contact
            </p>
            <p className="text-[#1F2937] text-[1.9cqw] truncate">
              {guardianName} ({guardianRel})
            </p>
            <p className="text-[#1F2937] text-[1.9cqw] tabular-nums">Phone: {guardianPhone}</p>
            {student.altContactPhone && (
              <p className="text-[#1F2937] text-[1.85cqw] truncate">
                Alt Contact: {student.altContactPhone}
                {student.altContactName ? ` (${student.altContactName})` : ''}
              </p>
            )}
          </div>

          <div>
            <div
              className="inline-block border-b-[0.4cqw] pb-[0.45cqw] mb-[0.7cqw]"
              style={{ borderBottomColor: theme.dividerColor }}
            >
              <p
                className="font-black uppercase tracking-[0.02em] text-[2.2cqw]"
                style={{ color: theme.labelColor }}
              >
                Residential Address
              </p>
            </div>
            <p className="text-[#1F2937] text-[1.85cqw] line-clamp-2">{studentAddress}</p>
          </div>

          <div>
            <p
              className="font-black uppercase tracking-[0.02em] text-[1.95cqw]"
              style={{ color: theme.labelColor }}
            >
              Campus Contact &amp; Inquiries
            </p>
            <p className="text-[#1F2937] text-[1.8cqw] truncate">Email: {config.schoolEmail}</p>
            <p className="text-[#1F2937] text-[1.8cqw] truncate tabular-nums">
              Web: {config.schoolWebsite} • Tel: {config.schoolPhone}
            </p>
          </div>
        </div>

        {/* Right Column */}
        <div className="relative z-10 flex flex-col justify-between min-w-0">
          <div>
            <div
              className="inline-block border-b-[0.4cqw] pb-[0.55cqw] mb-[1.1cqw]"
              style={{ borderBottomColor: theme.dividerColor }}
            >
              <p
                className="font-black uppercase tracking-[0.02em] text-[2.4cqw]"
                style={{ color: theme.labelColor }}
              >
                Terms &amp; Regulations
              </p>
            </div>
            <ol className="list-decimal pl-[3cqw] space-y-[0.7cqw] text-[#1F2937] text-[1.85cqw] leading-[1.28]">
              <li>This card is the property of {school.name} and is non-transferable.</li>
              <li>Must be visibly displayed on campus.</li>
              <li>If found, return to the School Registry.</li>
              <li>Report loss immediately; replacement fee applies.</li>
            </ol>
          </div>

          <div className="w-full h-[8.5cqw] bg-white px-[1.5cqw] py-[0.8cqw] rounded-[0.8cqw] shadow-xs flex flex-col justify-center">
            <Code39BarcodeSvg
              value={student.admissionNumber}
              className="w-full h-full flex flex-col justify-center"
              textClassName="text-center font-mono font-semibold tracking-[0.12em] text-[#111827] leading-none text-[1.85cqw] mt-[0.3cqw]"
              height={26}
            />
          </div>
        </div>
      </div>

      {/* Bottom Rich Primary Bar */}
      <div
        className="border-t-[0.85cqw] px-[4%] py-[1.6cqw] text-center shrink-0"
        style={{
          borderTopColor: theme.accent,
          backgroundImage: `linear-gradient(to bottom, ${theme.primaryLight}, ${theme.primaryDark})`,
          color: theme.footerTextColor,
        }}
      >
        <p className="font-extrabold uppercase tracking-[0.04em] text-[1.95cqw] truncate leading-none">
          {schoolNameUpper} • {locationUpper} • FOUNDED {config.foundedYear}
        </p>
      </div>
      </div>
    </div>
  );
}
