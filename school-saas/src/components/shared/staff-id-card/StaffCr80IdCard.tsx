'use client';

import { useId } from 'react';
import { Phone, ShieldCheck } from 'lucide-react';
import {
  buildStaffVerifyUrl,
  type StaffIdCardConfig,
  type StaffIdCardData,
  type StaffIdCardOrientation,
  type StaffIdCardSchoolInfo,
} from '@/lib/types/staff-id-card';
import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';
import { AutoTrimmedSignatureImg } from '@/components/shared/AutoTrimmedSignatureImg';
import { cn } from '@/lib/utils';
import {
  CircularSealQrSvg,
  Code39BarcodeSvg,
  GuillocheMeshSvg,
  SchoolCrestSvg,
} from '@/components/shared/student-id-card/id-card-codes';
import { resolveIdCardTheme } from '@/components/shared/student-id-card/id-card-theme';

interface StaffCr80IdCardProps {
  staff: StaffIdCardData;
  school: StaffIdCardSchoolInfo;
  config: StaffIdCardConfig;
  orientation: StaffIdCardOrientation;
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
      .toUpperCase() || 'SF'
  );
}

function formatCategoryBadge(category: StaffIdCardData['category']): string {
  return category === 'teaching' ? 'TEACHING FACULTY' : 'SUPPORT STAFF';
}

function formatDateJoined(raw?: string | null): string {
  if (!raw) return 'Active Roster';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}

/**
 * ISO/IEC 7810 ID-1 (CR80) Staff Identity Card renderer.
 * Mirrors StudentCr80IdCard with pure @container + cqw sizing across
 * portrait & landscape, front & back views.
 */
export function StaffCr80IdCard({
  staff,
  school,
  config,
  orientation,
  side,
  className,
}: StaffCr80IdCardProps) {
  const authorizedSignatureUrl = sanitizeSignatureDataUrl(config.authorizedSignatureUrl);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const initials = getInitials(staff.fullName);
  const schoolNameUpper = (school.name || 'Greenwood High School').toUpperCase();
  const locationUpper = (config.schoolLocation || 'Freetown, Sierra Leone').toUpperCase();
  const categoryBadge = formatCategoryBadge(staff.category);
  const positionLabel = (staff.position || (staff.category === 'teaching' ? 'Teacher' : 'Staff Member')).trim();
  const departmentLabel = (staff.department || 'General Administration').trim();
  const joinedLabel = formatDateJoined(staff.dateOfJoining);
  const qrToken = buildStaffVerifyUrl(
    school,
    staff.employeeId,
    staff.qrToken || `${config.verifiedPrefix}:${staff.employeeId}`,
    staff.cardSerial,
  );
  const verifiedFooterText = staff.cardSerial
    ? `${staff.cardSerial}${staff.cardVersion ? ` · v${staff.cardVersion}` : ''}`
    : `VERIFIED • ${config.verifiedPrefix}`;

  const theme = resolveIdCardTheme(config, school);
  const categoryBg = staff.category === 'teaching' ? '#1E3A8A' : '#0F766E';

  const CrestEl = school.logoUrl ? (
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

  const PhotoEl = staff.avatarUrl ? (
    <img
      src={staff.avatarUrl}
      alt={staff.fullName}
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover object-top"
    />
  ) : (
    <div
      className="w-full h-full flex items-center justify-center bg-[#E8EBEF] font-black text-[10.5cqw] tracking-wide"
      style={{ color: theme.labelColor }}
    >
      {initials}
    </div>
  );

  /* =====================================================================
     1. PORTRAIT FRONT — CR80 (53.98 × 85.6 mm)
     ===================================================================== */
  if (orientation === 'portrait' && side === 'front') {
    return (
      <div className={cn('w-full @container', className)}>
        <div
          className="relative w-full aspect-[53.98/85.6] rounded-[clamp(10px,4.5cqw,16px)] overflow-hidden bg-[#FCFCFD] text-[#0F172A] ring-1 ring-slate-900/12 select-none"
          style={{ boxShadow: `0 14px 34px ${theme.shadowRgba}` }}
          data-staff-cr80-card="portrait-front"
        >
        <svg
          viewBox="0 0 540 430"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 w-full h-[50.2%] pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}-spf-primary`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.primaryLight} />
              <stop offset="100%" stopColor={theme.primaryDark} />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="540" height="430" fill="#FCFCFD" />
          <path d="M0,0 L540,0 L540,285 L270,398 L0,285 Z" fill={`url(#${uid}-spf-primary)`} />
          <path d="M0,284 L270,396 L540,284 L540,322 L270,428 L0,322 Z" fill={theme.accent} />
          <path
            d="M0,268 L270,380 L540,268"
            fill="none"
            stroke={theme.accent}
            strokeWidth="4.2"
          />
        </svg>

        <GuillocheMeshSvg
          placement="portrait-front"
          accentColor={theme.guillocheAccent}
          className="absolute inset-x-0 top-[36%] bottom-[6.5%] w-full h-[57.5%] pointer-events-none"
        />

        <div className="absolute left-1/2 top-[73.5%] -translate-x-1/2 -translate-y-1/2 w-[52%] opacity-[0.12] pointer-events-none">
          <SchoolCrestSvg
            watermark
            primaryColor={theme.watermarkPrimary}
            accentColor={theme.watermarkAccent}
            className="w-full h-auto"
          />
        </div>

        {config.showLanyardSlot && (
          <div
            className="absolute top-[2.5%] left-1/2 -translate-x-1/2 w-[21.5%] h-[3.4%] rounded-full bg-[#E5E9EF] shadow-[inset_0_2px_4px_rgba(15,23,42,0.42)] border border-slate-500/40 z-30"
            aria-hidden="true"
          />
        )}

        <div className="relative z-10 pt-[9%] px-[6%]">
          <div className="flex items-center gap-[3.2cqw]">
            <div className="w-[17.5%] aspect-[120/124] shrink-0">{CrestEl}</div>
            <div className="min-w-0 flex-1">
              <p
                className="font-black uppercase leading-[1.06] tracking-[0.01em] text-[5.1cqw] truncate"
                style={{ color: theme.headerTitleColor }}
              >
                {schoolNameUpper}
              </p>
              <p
                className="font-semibold uppercase tracking-[0.03em] text-[3.3cqw] leading-tight mt-[1cqw] truncate"
                style={{ color: theme.headerSubtitleColor }}
              >
                {locationUpper}
              </p>
            </div>
          </div>

          <div className="mt-[4cqw] flex justify-center">
            <span
              className="inline-flex items-center justify-center rounded-full font-black uppercase tracking-[0.04em] px-[7cqw] py-[1.4cqw] text-[4cqw] shadow-sm"
              style={{ backgroundColor: theme.accent, color: theme.pillTextColor }}
            >
              Staff ID Card
            </span>
          </div>

          <p
            className="mt-[2cqw] text-center font-bold uppercase tracking-[0.05em] text-[2.95cqw]"
            style={{ color: theme.headerSubtitleColor }}
          >
            Academic Year {config.academicYear}
          </p>
        </div>

        {/* Triple-border portrait photo */}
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

        {/* Staff Name + Role Category Tag */}
        <div className="absolute inset-x-[6%] top-[60.2%] z-20 text-center">
          <div className="flex justify-center mb-[1.2cqw]">
            <span
              className="inline-flex items-center rounded-full px-[3.2cqw] py-[0.55cqw] text-[2.35cqw] font-extrabold uppercase tracking-[0.06em] text-white"
              style={{ backgroundColor: categoryBg }}
            >
              {categoryBadge}
            </span>
          </div>
          <p
            className="font-black uppercase tracking-[0.015em] leading-[1.06] text-[6.35cqw] truncate"
            style={{ color: theme.labelColor }}
          >
            {staff.fullName}
          </p>
          <p className="font-bold text-[#334155] text-[3.25cqw] leading-tight mt-[0.6cqw] truncate">
            {positionLabel}
          </p>
          <div
            className="mt-[1.4cqw] h-[0.5cqw] w-full rounded-full"
            style={{ backgroundColor: theme.dividerColor }}
          />
        </div>

        {/* Metadata Rows */}
        <div className="absolute left-[6%] right-[24%] top-[73.2%] z-20 text-[3.65cqw] leading-[1.15] space-y-[2.1cqw]">
          <div className="grid grid-cols-[24cqw_1fr] items-baseline">
            <span className="font-extrabold whitespace-nowrap" style={{ color: theme.labelColor }}>
              Staff ID:
            </span>
            <span className="font-semibold text-[#111827] tabular-nums truncate">
              {staff.employeeId}
            </span>
          </div>
          {config.showDepartment && (
            <div className="grid grid-cols-[24cqw_1fr] items-baseline">
              <span className="font-extrabold whitespace-nowrap" style={{ color: theme.labelColor }}>
                Dept:
              </span>
              <span className="font-semibold text-[#111827] truncate">{departmentLabel}</span>
            </div>
          )}
          <div className="grid grid-cols-[24cqw_1fr] items-baseline">
            <span className="font-extrabold whitespace-nowrap" style={{ color: theme.labelColor }}>
              Valid Thru:
            </span>
            <span className="font-semibold text-[#111827] truncate">{config.validThruLabel}</span>
          </div>
        </div>

        <div className="absolute right-[3.8%] bottom-[7.8%] w-[32%] aspect-square z-20 pointer-events-none">
          <CircularSealQrSvg
            uid={`${uid}-spf`}
            schoolName={school.name}
            token={qrToken}
            sealLabel="• STAFF VERIFICATION •"
            className="w-full h-full drop-shadow-sm"
          />
        </div>

        <div
          className="absolute inset-x-0 bottom-[8.8%] h-[0.45cqw] z-10"
          style={{ backgroundColor: theme.dividerColor }}
        />

        <div className="absolute inset-x-0 bottom-0 h-[8.8%] bg-[#FCFCFD]/90 px-[5.8%] flex items-center justify-between gap-[2cqw] z-20">
          <div className="min-w-0">
            <div className="flex items-center gap-[1.4cqw] text-[2.35cqw] text-[#1E293B] leading-none min-w-0">
              <span className="shrink-0">Authorized:</span>
              {authorizedSignatureUrl ? (
                <AutoTrimmedSignatureImg
                  src={authorizedSignatureUrl}
                  alt={`${config.authorizedByName} signature`}
                  className="h-[4.8cqw] max-w-[34cqw] object-contain object-left"
                />
              ) : (
                <span
                  className="italic font-semibold text-[4cqw] truncate"
                  style={{
                    color: theme.labelColor,
                    fontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive",
                  }}
                >
                  {config.authorizedByName}
                </span>
              )}
            </div>
            <p className="text-[2.25cqw] font-medium text-[#1E293B] leading-none mt-[1.1cqw] truncate">
              {config.authorizedByName} • {config.authorizedByTitle}
            </p>
          </div>
          <p className="text-[2.15cqw] font-bold text-[#0F172A] uppercase tracking-[0.02em] shrink-0 whitespace-nowrap self-end pb-[1.5cqw]">
            {verifiedFooterText}
          </p>
        </div>
        </div>
      </div>
    );
  }

  /* =====================================================================
     2. PORTRAIT BACK — CR80 (53.98 × 85.6 mm)
     ===================================================================== */
  if (orientation === 'portrait' && side === 'back') {
    return (
      <div className={cn('w-full @container', className)}>
        <div
          className="relative w-full aspect-[53.98/85.6] rounded-[clamp(10px,4.5cqw,16px)] overflow-hidden bg-[#FCFCFD] text-[#0F172A] ring-1 ring-slate-900/12 select-none flex flex-col"
          style={{ boxShadow: `0 14px 34px ${theme.shadowRgba}` }}
          data-staff-cr80-card="portrait-back"
        >
        <div className="relative h-[10.5%] bg-[#FFFFFF] shrink-0">
          {config.showLanyardSlot && (
            <div
              className="absolute top-[34%] left-1/2 -translate-x-1/2 w-[21.5%] h-[32%] rounded-full bg-[#DCE1E7] shadow-[inset_0_2px_4px_rgba(15,23,42,0.3)] border border-slate-400/40"
              aria-hidden="true"
            />
          )}
        </div>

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

        <div className="relative flex-1 flex flex-col px-[6.5%] pt-[4.5%] pb-[3%] min-h-0">
          <GuillocheMeshSvg
            placement="portrait-back"
            accentColor={theme.guillocheAccent}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          <div className="absolute right-[4%] top-[48%] -translate-y-1/2 w-[48%] opacity-[0.14] pointer-events-none">
            <SchoolCrestSvg
              watermark
              primaryColor={theme.watermarkPrimary}
              accentColor={theme.watermarkAccent}
              className="w-full h-auto"
            />
          </div>

          <div className="relative z-10 space-y-[3.6cqw] leading-[1.32]">
            <div>
              <div
                className="inline-flex items-center gap-[1.3cqw] border-b-[0.5cqw] pb-[0.8cqw] mb-[1.6cqw]"
                style={{ borderBottomColor: theme.dividerColor }}
              >
                <ShieldCheck className="w-[3.4cqw] h-[3.4cqw] shrink-0" style={{ color: theme.labelColor }} />
                <p
                  className="font-black uppercase tracking-[0.02em] text-[3.45cqw]"
                  style={{ color: theme.labelColor }}
                >
                  Employment Profile
                </p>
              </div>
              <p className="text-[#1F2937] text-[2.7cqw] truncate">
                <span className="font-bold text-[#0F172A]">Role:</span> {positionLabel}
              </p>
              <p className="text-[#1F2937] text-[2.7cqw] truncate">
                <span className="font-bold text-[#0F172A]">Department:</span> {departmentLabel}
              </p>
              <p className="text-[#1F2937] text-[2.7cqw] truncate">
                <span className="font-bold text-[#0F172A]">Date Joined:</span> {joinedLabel}
              </p>
              {staff.employmentType && (
                <p className="text-[#1F2937] text-[2.7cqw] truncate">
                  <span className="font-bold text-[#0F172A]">Contract:</span> {staff.employmentType}
                </p>
              )}
              {(staff.shift || staff.zone) && (
                <p className="text-[#1F2937] text-[2.65cqw] truncate">
                  <span className="font-bold text-[#0F172A]">Assignment:</span>{' '}
                  {[staff.zone, staff.shift].filter(Boolean).join(' • ')}
                </p>
              )}
            </div>

            {config.showEmergencyContact && (
              <div>
                <div
                  className="inline-flex items-center gap-[1.3cqw] border-b-[0.5cqw] pb-[0.8cqw] mb-[1.5cqw]"
                  style={{ borderBottomColor: theme.dividerColor }}
                >
                  <Phone className="w-[3.2cqw] h-[3.2cqw] shrink-0" style={{ color: theme.labelColor }} />
                  <p
                    className="font-black uppercase tracking-[0.02em] text-[3.45cqw]"
                    style={{ color: theme.labelColor }}
                  >
                    HR &amp; Emergency Contact
                  </p>
                </div>
                <p className="text-[#1F2937] text-[2.65cqw] truncate">Human Resources Office</p>
                <p className="text-[#1F2937] text-[2.65cqw] tabular-nums">Phone: {config.schoolPhone}</p>
                <p className="text-[#1F2937] text-[2.65cqw] truncate">Email: {config.schoolEmail}</p>
              </div>
            )}

            <div>
              <p className="font-extrabold text-[#111827] uppercase text-[2.6cqw] mb-[1.2cqw]">
                Staff ID Terms &amp; Policy
              </p>
              <ol className="list-decimal pl-[4.2cqw] space-y-[1cqw] text-[#1F2937] text-[2.45cqw] leading-[1.3]">
                <li>This badge remains the property of {school.name} and is non-transferable.</li>
                <li>Must be worn visibly while on school premises or performing official duties.</li>
                <li>If found, please return immediately to the Human Resources or Security Office.</li>
                <li>Report lost, stolen, or damaged cards immediately so access can be revoked.</li>
              </ol>
            </div>
          </div>

          <div className="relative z-10 mt-auto pt-[3cqw] text-center">
            <p className="font-extrabold uppercase text-[#111827] tracking-[0.02em] text-[2.45cqw]">
              Official Verification Portal
            </p>
            <p className="text-[#1F2937] text-[2.4cqw] leading-[1.32] truncate">
              Web: {config.schoolWebsite}
            </p>
            <div className="mt-[2.2cqw] mx-auto w-[92%] h-[13cqw] bg-white px-[2.4cqw] py-[1.4cqw] rounded-[1cqw] shadow-xs flex flex-col justify-center">
              <Code39BarcodeSvg
                value={staff.employeeId}
                className="w-full h-full flex flex-col justify-center"
                textClassName="text-center font-mono font-semibold tracking-[0.14em] text-[#111827] leading-none text-[2.6cqw] mt-[0.5cqw]"
                height={28}
              />
            </div>
          </div>
        </div>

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
     ===================================================================== */
  if (orientation === 'landscape' && side === 'front') {
    return (
      <div className={cn('w-full @container', className)}>
        <div
          className="relative w-full aspect-[85.6/53.98] rounded-[clamp(10px,3.1cqw,16px)] overflow-hidden bg-[#FCFCFD] text-[#0F172A] ring-1 ring-slate-900/12 select-none"
          style={{ boxShadow: `0 14px 34px ${theme.shadowRgba}` }}
          data-staff-cr80-card="landscape-front"
        >
        <svg
          viewBox="0 0 856 215"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 w-full h-[39.8%] pointer-events-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${uid}-slf-primary`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={theme.primaryLight} />
              <stop offset="100%" stopColor={theme.primaryDark} />
            </linearGradient>
            <linearGradient id={`${uid}-slf-accent`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={theme.accentEdge} />
              <stop offset="50%" stopColor={theme.accentMid} />
              <stop offset="100%" stopColor={theme.accentEdge} />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="856" height="215" fill="#FCFCFD" />
          <path d="M0,0 L856,0 L856,162 C630,118 280,210 0,164 Z" fill={`url(#${uid}-slf-primary)`} />
          <path
            d="M0,164 C280,210 630,118 856,162 L856,184 C630,136 280,224 0,180 Z"
            fill={`url(#${uid}-slf-accent)`}
          />
        </svg>

        <GuillocheMeshSvg
          placement="landscape-front"
          accentColor={theme.guillocheAccent}
          className="absolute inset-x-0 bottom-0 w-full h-[70%] pointer-events-none"
        />

        <div className="absolute left-[69%] top-[73%] -translate-x-1/2 -translate-y-1/2 w-[25%] opacity-[0.15] pointer-events-none">
          <SchoolCrestSvg
            watermark
            primaryColor={theme.watermarkPrimary}
            accentColor={theme.watermarkAccent}
            className="w-full h-auto"
          />
        </div>

        {config.showLanyardSlot && (
          <div
            className="absolute top-[3.4%] left-1/2 -translate-x-1/2 w-[13.5%] h-[5.4%] rounded-full bg-[#CBD2DA]/80 shadow-[inset_0_2px_4px_rgba(15,23,42,0.38)] border border-slate-500/30 z-30"
            aria-hidden="true"
          />
        )}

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
              className="inline-flex items-center justify-center rounded-full font-black uppercase tracking-[0.04em] px-[3.2cqw] py-[0.8cqw] text-[2.05cqw]"
              style={{ backgroundColor: theme.accent, color: theme.pillTextColor }}
            >
              Staff ID Card
            </span>
            <p
              className="font-bold uppercase tracking-[0.04em] text-[1.8cqw] mt-[1.05cqw]"
              style={{ color: theme.headerSubtitleColor }}
            >
              Academic Year {config.academicYear}
            </p>
          </div>
        </div>

        {/* Left Portrait Photo */}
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

        {/* Bottom-Left Authorized Signature */}
        <div className="absolute left-[4.6%] bottom-[5%] max-w-[46%] z-20">
          <div className="flex items-center gap-[1cqw] text-[1.85cqw] text-[#1E293B] leading-none min-w-0">
            <span className="shrink-0">Authorized Sign:</span>
            {authorizedSignatureUrl ? (
              <AutoTrimmedSignatureImg
                src={authorizedSignatureUrl}
                alt={`${config.authorizedByName} signature`}
                className="h-[3.8cqw] max-w-[26cqw] object-contain object-left"
              />
            ) : (
              <span
                className="italic font-semibold text-[3cqw] truncate"
                style={{
                  color: theme.labelColor,
                  fontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive",
                }}
              >
                {config.authorizedByName}
              </span>
            )}
          </div>
          <p className="text-[1.8cqw] font-medium text-[#1E293B] mt-[0.8cqw] truncate">
            {config.authorizedByName} • {config.authorizedByTitle}
          </p>
        </div>

        {/* Right Column: Category Badge, Name, Position, Metadata */}
        <div className="absolute left-[33.2%] right-[4.6%] top-[37.5%] z-20">
          <div className="flex items-center justify-between gap-[1.5cqw] mb-[0.7cqw]">
            <span
              className="inline-flex items-center rounded-full px-[1.9cqw] py-[0.35cqw] text-[1.55cqw] font-extrabold uppercase tracking-[0.06em] text-white"
              style={{ backgroundColor: categoryBg }}
            >
              {categoryBadge}
            </span>
            {staff.cardSerial && (
              <span className="font-mono text-[1.5cqw] font-bold text-[#475569] truncate">
                {staff.cardSerial}
              </span>
            )}
          </div>
          <p
            className="font-black uppercase tracking-[0.015em] leading-[1.05] text-[4.1cqw] truncate"
            style={{ color: theme.labelColor }}
          >
            {staff.fullName}
          </p>
          <p className="font-bold text-[#334155] text-[2.15cqw] mt-[0.35cqw] truncate">
            {positionLabel}
          </p>
          <div
            className="mt-[0.9cqw] h-[0.38cqw] w-full"
            style={{ backgroundColor: theme.dividerColor }}
          />

          <div className="mt-[1.4cqw] pr-[26%] space-y-[1.05cqw] text-[2.25cqw] leading-[1.15]">
            <div className="grid grid-cols-[16.5cqw_1fr] items-baseline">
              <span className="font-extrabold uppercase whitespace-nowrap" style={{ color: theme.labelColor }}>
                Staff ID:
              </span>
              <span className="font-bold text-[#111827] tabular-nums truncate">
                {staff.employeeId}
              </span>
            </div>
            {config.showDepartment && (
              <div className="grid grid-cols-[16.5cqw_1fr] items-baseline">
                <span className="font-extrabold uppercase whitespace-nowrap" style={{ color: theme.labelColor }}>
                  Dept:
                </span>
                <span className="font-bold text-[#111827] truncate">{departmentLabel}</span>
              </div>
            )}
            <div className="grid grid-cols-[16.5cqw_1fr] items-baseline">
              <span className="font-extrabold uppercase whitespace-nowrap" style={{ color: theme.labelColor }}>
                Valid Until:
              </span>
              <span className="font-bold text-[#111827] truncate">{config.validThruLabel}</span>
            </div>
          </div>
        </div>

        <div className="absolute right-[3.2%] bottom-[4.8%] w-[21.5%] aspect-square z-20 pointer-events-none">
          <CircularSealQrSvg
            uid={`${uid}-slf`}
            schoolName={school.name}
            token={qrToken}
            sealLabel="• STAFF VERIFICATION •"
            className="w-full h-full drop-shadow-sm"
          />
        </div>
        </div>
      </div>
    );
  }

  /* =====================================================================
     4. LANDSCAPE BACK — CR80 (85.6 × 53.98 mm)
     ===================================================================== */
  return (
    <div className={cn('w-full @container', className)}>
      <div
        className="relative w-full aspect-[85.6/53.98] rounded-[clamp(10px,3.1cqw,16px)] overflow-hidden bg-[#FCFCFD] text-[#0F172A] ring-1 ring-slate-900/12 select-none flex flex-col"
        style={{ boxShadow: `0 14px 34px ${theme.shadowRgba}` }}
        data-staff-cr80-card="landscape-back"
      >
      <div className="relative h-[13.5%] bg-[#FFFFFF] shrink-0">
        {config.showLanyardSlot && (
          <div
            className="absolute top-[28%] left-1/2 -translate-x-1/2 w-[13.5%] h-[42%] rounded-full bg-[#DCE1E7] shadow-[inset_0_2px_4px_rgba(15,23,42,0.3)] border border-slate-400/40"
            aria-hidden="true"
          />
        )}
      </div>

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

      <div className="relative flex-1 grid grid-cols-[1.08fr_0.92fr] gap-[4.2cqw] px-[4.6%] pt-[3.4%] pb-[2.8%] min-h-0">
        <GuillocheMeshSvg
          placement="landscape-back"
          accentColor={theme.guillocheAccent}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        <div className="absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2 w-[27%] opacity-[0.14] pointer-events-none">
          <SchoolCrestSvg
            watermark
            primaryColor={theme.watermarkPrimary}
            accentColor={theme.watermarkAccent}
            className="w-full h-auto"
          />
        </div>

        <div className="relative z-10 flex flex-col justify-between leading-[1.3] min-w-0">
          <div>
            <div
              className="inline-flex items-center gap-[0.9cqw] border-b-[0.4cqw] pb-[0.55cqw] mb-[1cqw]"
              style={{ borderBottomColor: theme.dividerColor }}
            >
              <ShieldCheck className="w-[2.4cqw] h-[2.4cqw] shrink-0" style={{ color: theme.labelColor }} />
              <p
                className="font-black uppercase tracking-[0.02em] text-[2.3cqw]"
                style={{ color: theme.labelColor }}
              >
                Staff Credentials
              </p>
            </div>
            <p className="text-[#1F2937] text-[1.85cqw] truncate">
              <span className="font-bold text-[#0F172A]">Category:</span> {categoryBadge}
            </p>
            <p className="text-[#1F2937] text-[1.85cqw] truncate">
              <span className="font-bold text-[#0F172A]">Department:</span> {departmentLabel}
            </p>
            <p className="text-[#1F2937] text-[1.85cqw] truncate">
              <span className="font-bold text-[#0F172A]">Role:</span> {positionLabel}
            </p>
            <p className="text-[#1F2937] text-[1.85cqw] truncate">
              <span className="font-bold text-[#0F172A]">Joined:</span> {joinedLabel}
            </p>
          </div>

          {config.showEmergencyContact && (
            <div>
              <div
                className="inline-flex items-center gap-[0.8cqw] border-b-[0.4cqw] pb-[0.45cqw] mb-[0.65cqw]"
                style={{ borderBottomColor: theme.dividerColor }}
              >
                <Phone className="w-[2.1cqw] h-[2.1cqw] shrink-0" style={{ color: theme.labelColor }} />
                <p
                  className="font-black uppercase tracking-[0.02em] text-[2.05cqw]"
                  style={{ color: theme.labelColor }}
                >
                  HR &amp; Emergency Contact
                </p>
              </div>
              <p className="text-[#1F2937] text-[1.8cqw] truncate">Email: {config.schoolEmail}</p>
              <p className="text-[#1F2937] text-[1.8cqw] truncate tabular-nums">
                Web: {config.schoolWebsite} • Tel: {config.schoolPhone}
              </p>
            </div>
          )}
        </div>

        <div className="relative z-10 flex flex-col justify-between min-w-0">
          <div>
            <div
              className="inline-block border-b-[0.4cqw] pb-[0.55cqw] mb-[1cqw]"
              style={{ borderBottomColor: theme.dividerColor }}
            >
              <p
                className="font-black uppercase tracking-[0.02em] text-[2.3cqw]"
                style={{ color: theme.labelColor }}
              >
                Terms &amp; Security Policy
              </p>
            </div>
            <ol className="list-decimal pl-[3cqw] space-y-[0.7cqw] text-[#1F2937] text-[1.82cqw] leading-[1.28]">
              <li>Property of {school.name}; non-transferable.</li>
              <li>Must be worn visibly while on campus.</li>
              <li>If found, return to HR or Campus Security.</li>
              <li>Report missing or stolen cards immediately for revocation.</li>
            </ol>
          </div>

          <div className="w-full h-[8.5cqw] bg-white px-[1.5cqw] py-[0.8cqw] rounded-[0.8cqw] shadow-xs flex flex-col justify-center">
            <Code39BarcodeSvg
              value={staff.employeeId}
              className="w-full h-full flex flex-col justify-center"
              textClassName="text-center font-mono font-semibold tracking-[0.12em] text-[#111827] leading-none text-[1.85cqw] mt-[0.3cqw]"
              height={26}
            />
          </div>
        </div>
      </div>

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
