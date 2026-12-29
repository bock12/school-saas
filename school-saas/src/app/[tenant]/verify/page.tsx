import Link from 'next/link';
import {
  BadgeCheck,
  CheckCircle2,
  CreditCard,
  GraduationCap,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { verifyPublicCertificate } from '@/lib/actions/certificate-verify';
import { verifyPublicStudentIdCard } from '@/lib/actions/student-id-card';
import { verifyPublicStaffIdCard } from '@/lib/actions/staff-id-card';

function getInitials(fullName: string): string {
  return (
    fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'ST'
  );
}

function formatClassLabel(className: string | null, sectionName: string | null): string {
  const cls = (className || '').trim();
  const sec = (sectionName || '').trim();
  if (!cls && !sec) return 'Not Assigned';
  if (!sec) return cls;
  if (cls.toLowerCase().includes(sec.toLowerCase())) return cls;
  return `${cls} (${sec})`;
}

export default async function PublicVerifyPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ code?: string; id?: string; card?: string; mode?: string; type?: string }>;
}) {
  const { tenant } = await params;
  const { code, id, card, mode, type } = await searchParams;
  const trimmedCode = (code || '').trim();
  const trimmedId = (id || '').trim();
  const trimmedCard = (card || '').trim().toUpperCase();

  const activeMode: 'id' | 'staff' | 'cert' =
    type === 'staff' || mode === 'staff'
      ? 'staff'
      : trimmedId || trimmedCard || mode === 'id'
        ? 'id'
        : 'cert';

  const certLookup =
    activeMode === 'cert' && trimmedCode
      ? await verifyPublicCertificate(tenant, trimmedCode)
      : null;

  const lookupInput = trimmedId || trimmedCard;
  const studentLookup =
    activeMode === 'id' && lookupInput
      ? await verifyPublicStudentIdCard(tenant, lookupInput, trimmedCard || null)
      : null;

  const staffLookup =
    activeMode === 'staff' && lookupInput
      ? await verifyPublicStaffIdCard(tenant, lookupInput, trimmedCard || null)
      : null;

  const accentColor =
    staffLookup?.result?.primary_color || studentLookup?.result?.primary_color || undefined;

  const formatShortDate = (raw: string | null): string => {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const statusMeta = (() => {
    const res = studentLookup?.result;
    if (!res) return null;
    switch (res.card_status) {
      case 'valid':
        return {
          label: `Valid Active${res.card_version ? ` · v${res.card_version}` : ''}`,
          frameClass: 'border-emerald-500/40 bg-emerald-500/5',
          badgeClass: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
          detailText: 'Official Active Card',
          detailClass: 'text-emerald-400',
          alertBanner: null as string | null,
        };
      case 'revoked':
        return {
          label: 'Card Revoked',
          frameClass: 'border-rose-500/40 bg-rose-500/10',
          badgeClass: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
          detailText: 'Revoked / Invalid',
          detailClass: 'text-rose-400',
          alertBanner: res.revocation_reason
            ? `This card (${res.card_serial || 'ID'}) has been revoked: ${res.revocation_reason}.`
            : `This card (${res.card_serial || 'ID'}) has been revoked by school administration and is no longer valid.`,
        };
      case 'reissued':
        return {
          label: 'Superseded Card',
          frameClass: 'border-amber-500/40 bg-amber-500/10',
          badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
          detailText: 'Replaced by Newer Card',
          detailClass: 'text-amber-300',
          alertBanner: `Card ${res.card_serial || ''} (v${res.card_version || 1}) was superseded when a replacement ID card was issued.`,
        };
      case 'expired':
        return {
          label: 'Card Expired',
          frameClass: 'border-amber-500/40 bg-amber-500/10',
          badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
          detailText: 'Expired',
          detailClass: 'text-amber-300',
          alertBanner: `This card expired on ${formatShortDate(res.expires_at)}. Please contact the school registry for renewal.`,
        };
      case 'inactive':
        return {
          label: 'Student Inactive',
          frameClass: 'border-rose-500/40 bg-rose-500/10',
          badgeClass: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
          detailText: 'Inactive / Archived',
          detailClass: 'text-rose-400',
          alertBanner: 'Student enrollment record is currently inactive.',
        };
      default:
        return res.active
          ? {
              label: 'Enrolled (Unserialized)',
              frameClass: 'border-emerald-500/40 bg-emerald-500/5',
              badgeClass: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
              detailText: 'Currently Active (No Serial Recorded)',
              detailClass: 'text-emerald-400',
              alertBanner: null as string | null,
            }
          : {
              label: 'Unrecognized Card',
              frameClass: 'border-rose-500/40 bg-rose-500/10',
              badgeClass: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
              detailText: 'Card Serial Not Registered',
              detailClass: 'text-rose-400',
              alertBanner: `Card serial ${res.card_serial || trimmedCard} was not found in this school's active card registry.`,
            };
    }
  })();

  const staffStatusMeta = (() => {
    const res = staffLookup?.result;
    if (!res) return null;
    switch (res.card_status) {
      case 'valid':
        return {
          label: `Valid Active${res.card_version ? ` · v${res.card_version}` : ''}`,
          frameClass: 'border-emerald-500/40 bg-emerald-500/5',
          badgeClass: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
          detailText: 'Verified Active Staff Badge',
          detailClass: 'text-emerald-400',
          alertBanner: null as string | null,
        };
      case 'revoked':
        return {
          label: 'Badge Revoked',
          frameClass: 'border-rose-500/40 bg-rose-500/10',
          badgeClass: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
          detailText: 'Revoked / Invalid',
          detailClass: 'text-rose-400',
          alertBanner: res.revocation_reason
            ? `This staff badge (${res.card_serial || 'ID'}) has been revoked: ${res.revocation_reason}.`
            : `This staff badge (${res.card_serial || 'ID'}) has been revoked and is no longer valid.`,
        };
      case 'reissued':
        return {
          label: 'Superseded Badge',
          frameClass: 'border-amber-500/40 bg-amber-500/10',
          badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
          detailText: 'Replaced by Newer Badge',
          detailClass: 'text-amber-300',
          alertBanner: `Badge ${res.card_serial || ''} (v${res.card_version || 1}) was superseded when a replacement card was issued.`,
        };
      case 'expired':
        return {
          label: 'Badge Expired',
          frameClass: 'border-amber-500/40 bg-amber-500/10',
          badgeClass: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
          detailText: 'Expired',
          detailClass: 'text-amber-300',
          alertBanner: `This staff badge expired on ${formatShortDate(res.expires_at)}. Please contact HR for renewal.`,
        };
      case 'inactive':
        return {
          label: 'Staff Inactive',
          frameClass: 'border-rose-500/40 bg-rose-500/10',
          badgeClass: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
          detailText: 'Inactive / Separated',
          detailClass: 'text-rose-400',
          alertBanner: 'This staff member record is currently inactive.',
        };
      default:
        return res.active
          ? {
              label: 'Active (Unserialized)',
              frameClass: 'border-emerald-500/40 bg-emerald-500/5',
              badgeClass: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
              detailText: 'Currently Active (No Serial Recorded)',
              detailClass: 'text-emerald-400',
              alertBanner: null as string | null,
            }
          : {
              label: 'Unrecognized Badge',
              frameClass: 'border-rose-500/40 bg-rose-500/10',
              badgeClass: 'bg-rose-500/15 text-rose-400 border border-rose-500/30',
              detailText: 'Serial Not Registered',
              detailClass: 'text-rose-400',
              alertBanner: `Badge serial ${res.card_serial || trimmedCard} was not found in this school's active staff badge registry.`,
            };
    }
  })();

  return (
    <div className="min-h-screen bg-[hsl(var(--bg-primary))] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 sm:p-8 space-y-6 shadow-xl">
        <div className="space-y-1 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[hsl(var(--accent))] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Official Verification
          </p>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {activeMode === 'staff'
              ? 'Verify Staff ID Card'
              : activeMode === 'id'
                ? 'Verify Student ID Card'
                : 'Verify Graduation Certificate'}
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            {activeMode === 'staff'
              ? 'Enter the exact Employee ID or Staff Badge Serial (STF-...) printed on the card.'
              : activeMode === 'id'
                ? 'Enter the exact Student ID / Admission Number or Card Serial printed on the card.'
                : 'Enter the exact certificate number or verification code printed on the certificate.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[hsl(var(--bg-primary))] p-1 border border-[hsl(var(--border))]">
          <Link
            href={`/${tenant}/verify?mode=id${lookupInput ? `&id=${encodeURIComponent(lookupInput)}` : ''}${trimmedCard ? `&card=${encodeURIComponent(trimmedCard)}` : ''}`}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
              activeMode === 'id'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            Student ID
          </Link>
          <Link
            href={`/${tenant}/verify?type=staff${lookupInput ? `&id=${encodeURIComponent(lookupInput)}` : ''}${trimmedCard ? `&card=${encodeURIComponent(trimmedCard)}` : ''}`}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
              activeMode === 'staff'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <BadgeCheck className="w-3.5 h-3.5" />
            Staff ID
          </Link>
          <Link
            href={`/${tenant}/verify?mode=cert${trimmedCode ? `&code=${encodeURIComponent(trimmedCode)}` : ''}`}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
              activeMode === 'cert'
                ? 'bg-[hsl(var(--accent))] text-white shadow-sm'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Certificate
          </Link>
        </div>

        {activeMode === 'staff' ? (
          <>
            <form method="GET" action={`/${tenant}/verify`} className="space-y-3">
              <input type="hidden" name="type" value="staff" />
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))]">
                Staff Employee ID or Card Serial
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  name="id"
                  defaultValue={lookupInput}
                  minLength={3}
                  maxLength={64}
                  required
                  placeholder="e.g. EMP-1042 or STF-2026-123456-V1"
                  className="flex-1 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] px-3.5 py-2.5 text-sm font-mono text-[hsl(var(--text-primary))]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[hsl(var(--accent))] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
                >
                  <Search className="w-4 h-4" />
                  Verify
                </button>
              </div>
            </form>

            {staffLookup && !staffLookup.success && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300 flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                <p>{staffLookup.error || 'Unable to verify Staff ID.'}</p>
              </div>
            )}

            {staffLookup && staffLookup.success && !staffLookup.found && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-center space-y-1.5">
                <XCircle className="w-8 h-8 mx-auto text-rose-400" />
                <p className="text-sm font-semibold text-rose-300">No Matching Staff ID Found</p>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Double-check the employee ID or badge serial and confirm you are verifying on the issuing school&apos;s page.
                </p>
              </div>
            )}

            {staffLookup && staffLookup.success && staffLookup.found && staffLookup.result && staffStatusMeta && (
              <div className={`rounded-xl border overflow-hidden ${staffStatusMeta.frameClass}`}>
                <div
                  className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-[hsl(var(--border))]"
                  style={accentColor ? { backgroundColor: `${accentColor}14` } : undefined}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {staffLookup.result.school_logo_url && (
                      <img
                        src={staffLookup.result.school_logo_url}
                        alt={staffLookup.result.school_name}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-lg object-contain bg-white/90 p-0.5 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-[hsl(var(--text-primary))] truncate">
                        {staffLookup.result.school_name}
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-secondary))]">
                        Staff Identity Verification
                      </p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider shrink-0 ${staffStatusMeta.badgeClass}`}
                  >
                    {staffLookup.result.active ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : staffLookup.result.card_status === 'reissued' ||
                      staffLookup.result.card_status === 'expired' ? (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    {staffStatusMeta.label}
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  {staffLookup.result.open_incident_alert && (
                    <div className="rounded-lg border p-3 text-xs flex items-start gap-2 bg-rose-600/20 border-rose-500/50 text-rose-100 font-semibold">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                      <span>{staffLookup.result.open_incident_alert}</span>
                    </div>
                  )}

                  {staffStatusMeta.alertBanner && staffStatusMeta.alertBanner !== staffLookup.result.open_incident_alert && (
                    <div
                      className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                        staffLookup.result.card_status === 'reissued' ||
                        staffLookup.result.card_status === 'expired'
                          ? 'bg-amber-500/15 border-amber-500/30 text-amber-200'
                          : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                      }`}
                    >
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{staffStatusMeta.alertBanner}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-xl overflow-hidden border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shrink-0 flex items-center justify-center">
                      {staffLookup.result.avatar_url ? (
                        <img
                          src={staffLookup.result.avatar_url}
                          alt={staffLookup.result.full_name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <span className="text-lg font-black text-[hsl(var(--text-secondary))]">
                          {getInitials(staffLookup.result.full_name)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <span
                        className={`inline-block mb-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                          staffLookup.result.category === 'teaching'
                            ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                            : 'bg-teal-500/15 text-teal-400 border border-teal-500/30'
                        }`}
                      >
                        {staffLookup.result.category === 'teaching' ? 'Teaching Faculty' : 'Support Staff'}
                      </span>
                      <p className="text-lg font-bold text-[hsl(var(--text-primary))] truncate">
                        {staffLookup.result.full_name}
                      </p>
                      <p className="text-xs font-mono font-semibold text-[hsl(var(--text-secondary))]">
                        ID: {staffLookup.result.employee_id}
                      </p>
                      {staffLookup.result.card_serial && (
                        <p className="text-[11px] font-mono text-[hsl(var(--text-tertiary))] mt-0.5">
                          Serial: {staffLookup.result.card_serial}
                          {staffLookup.result.card_version ? ` (v${staffLookup.result.card_version})` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-t border-[hsl(var(--border))] pt-3">
                    <div>
                      <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Role / Position
                      </dt>
                      <dd className="font-semibold text-[hsl(var(--text-primary))]">
                        {staffLookup.result.position || 'Staff Member'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Department
                      </dt>
                      <dd className="font-semibold text-[hsl(var(--text-primary))]">
                        {staffLookup.result.department || 'General'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Badge Verification
                      </dt>
                      <dd className={`font-semibold ${staffStatusMeta.detailClass}`}>
                        {staffStatusMeta.detailText}
                      </dd>
                    </div>
                    {staffLookup.result.expires_at && (
                      <div>
                        <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                          Expires On
                        </dt>
                        <dd className="font-medium text-[hsl(var(--text-primary))]">
                          {formatShortDate(staffLookup.result.expires_at)}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] pt-1">
                    For privacy, only public staff verification details are displayed on this page.
                  </p>
                </div>
              </div>
            )}
          </>
        ) : activeMode === 'id' ? (
          <>
            <form method="GET" action={`/${tenant}/verify`} className="space-y-3">
              <input type="hidden" name="mode" value="id" />
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))]">
                Student ID / Admission Number or Card Serial
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  name="id"
                  defaultValue={lookupInput}
                  minLength={3}
                  maxLength={64}
                  required
                  placeholder="e.g. GHS-2026-0182 or CID-2026-A1B2C3"
                  className="flex-1 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] px-3.5 py-2.5 text-sm font-mono text-[hsl(var(--text-primary))]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[hsl(var(--accent))] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
                >
                  <Search className="w-4 h-4" />
                  Verify
                </button>
              </div>
            </form>

            {studentLookup && !studentLookup.success && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300 flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                <p>{studentLookup.error || 'Unable to verify Student ID.'}</p>
              </div>
            )}

            {studentLookup && studentLookup.success && !studentLookup.found && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-center space-y-1.5">
                <XCircle className="w-8 h-8 mx-auto text-rose-400" />
                <p className="text-sm font-semibold text-rose-300">No Matching Student ID Found</p>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Double-check the admission number or card serial and make sure you are verifying on
                  the issuing school&apos;s page.
                </p>
              </div>
            )}

            {studentLookup && studentLookup.success && studentLookup.found && studentLookup.result && statusMeta && (
              <div className={`rounded-xl border overflow-hidden ${statusMeta.frameClass}`}>
                <div
                  className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-[hsl(var(--border))]"
                  style={accentColor ? { backgroundColor: `${accentColor}14` } : undefined}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {studentLookup.result.school_logo_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={studentLookup.result.school_logo_url}
                        alt={studentLookup.result.school_name}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-lg object-contain bg-white/90 p-0.5 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-[hsl(var(--text-primary))] truncate">
                        {studentLookup.result.school_name}
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-secondary))]">
                        Student Identity Verification
                      </p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider shrink-0 ${statusMeta.badgeClass}`}
                  >
                    {studentLookup.result.active ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : studentLookup.result.card_status === 'reissued' ||
                      studentLookup.result.card_status === 'expired' ? (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    {statusMeta.label}
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  {studentLookup.result.open_incident_alert && (
                    <div className="rounded-lg border p-3 text-xs flex items-start gap-2 bg-rose-600/20 border-rose-500/50 text-rose-100 font-semibold">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                      <span>{studentLookup.result.open_incident_alert}</span>
                    </div>
                  )}

                  {statusMeta.alertBanner && statusMeta.alertBanner !== studentLookup.result.open_incident_alert && (
                    <div
                      className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                        studentLookup.result.card_status === 'reissued' ||
                        studentLookup.result.card_status === 'expired'
                          ? 'bg-amber-500/15 border-amber-500/30 text-amber-200'
                          : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                      }`}
                    >
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{statusMeta.alertBanner}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-xl overflow-hidden border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shrink-0 flex items-center justify-center">
                      {studentLookup.result.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={studentLookup.result.avatar_url}
                          alt={studentLookup.result.full_name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <span className="text-lg font-black text-[hsl(var(--text-secondary))]">
                          {getInitials(studentLookup.result.full_name)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-lg font-bold text-[hsl(var(--text-primary))] truncate">
                        {studentLookup.result.full_name}
                      </p>
                      <p className="text-xs font-mono font-semibold text-[hsl(var(--text-secondary))]">
                        ID: {studentLookup.result.admission_number}
                      </p>
                      {studentLookup.result.card_serial && (
                        <p className="text-[11px] font-mono text-[hsl(var(--text-tertiary))] mt-0.5">
                          Serial: {studentLookup.result.card_serial}
                          {studentLookup.result.card_version
                            ? ` (v${studentLookup.result.card_version})`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-t border-[hsl(var(--border))] pt-3">
                    <div>
                      <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Class / Section
                      </dt>
                      <dd className="font-semibold text-[hsl(var(--text-primary))]">
                        {formatClassLabel(
                          studentLookup.result.class_name,
                          studentLookup.result.section_name,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Academic Year
                      </dt>
                      <dd className="font-semibold text-[hsl(var(--text-primary))]">
                        {studentLookup.result.academic_year || 'Current Session'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        House
                      </dt>
                      <dd className="font-medium text-[hsl(var(--text-primary))]">
                        {studentLookup.result.house_name || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                        Card Verification
                      </dt>
                      <dd className={`font-semibold ${statusMeta.detailClass}`}>
                        {statusMeta.detailText}
                      </dd>
                    </div>
                    {studentLookup.result.issued_at && (
                      <div>
                        <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                          Issued Date
                        </dt>
                        <dd className="font-medium text-[hsl(var(--text-primary))]">
                          {formatShortDate(studentLookup.result.issued_at)}
                        </dd>
                      </div>
                    )}
                    {studentLookup.result.expires_at && (
                      <div>
                        <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                          Expires On
                        </dt>
                        <dd className="font-medium text-[hsl(var(--text-primary))]">
                          {formatShortDate(studentLookup.result.expires_at)}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] pt-1">
                    For privacy, only basic public verification details are displayed on this page.
                  </p>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <form method="GET" action={`/${tenant}/verify`} className="space-y-3">
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))]">
                Certificate Number or Verification Code
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  name="code"
                  defaultValue={trimmedCode}
                  minLength={8}
                  maxLength={128}
                  required
                  placeholder="e.g. CERT-2026-AB12CD34"
                  className="flex-1 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] px-3.5 py-2.5 text-sm font-mono text-[hsl(var(--text-primary))]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[hsl(var(--accent))] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
                >
                  <Search className="w-4 h-4" />
                  Verify
                </button>
              </div>
            </form>

            {certLookup && !certLookup.success && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300 flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                <p>{certLookup.error || 'Unable to verify certificate.'}</p>
              </div>
            )}

            {certLookup && certLookup.success && !certLookup.found && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-center space-y-1.5">
                <XCircle className="w-8 h-8 mx-auto text-rose-400" />
                <p className="text-sm font-semibold text-rose-300">No Matching Certificate Found</p>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Check the exact code and ensure you are verifying on the issuing school&apos;s
                  page.
                </p>
              </div>
            )}

            {certLookup && certLookup.success && certLookup.found && certLookup.result && (
              <div
                className={`rounded-xl border p-5 space-y-4 ${
                  certLookup.result.status === 'revoked'
                    ? 'border-rose-500/40 bg-rose-500/10'
                    : 'border-emerald-500/40 bg-emerald-500/10'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {certLookup.result.status === 'revoked' ? (
                    <XCircle className="w-6 h-6 text-rose-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                  )}
                  <div>
                    <p
                      className={`text-sm font-bold uppercase tracking-wide ${
                        certLookup.result.status === 'revoked'
                          ? 'text-rose-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {certLookup.result.status === 'revoked'
                        ? 'Certificate Revoked'
                        : certLookup.result.status === 'reissued'
                          ? 'Valid Certificate (Reissued)'
                          : 'Valid Certificate'}
                    </p>
                    <p className="text-xs text-[hsl(var(--text-secondary))]">
                      Issued by {certLookup.result.school_name}
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border-t border-[hsl(var(--border))] pt-3">
                  <div>
                    <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      Graduate Name
                    </dt>
                    <dd className="font-semibold text-[hsl(var(--text-primary))]">
                      {certLookup.result.student_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      Certificate Number
                    </dt>
                    <dd className="font-mono font-semibold text-[hsl(var(--text-primary))]">
                      {certLookup.result.certificate_number}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      Programme
                    </dt>
                    <dd className="font-medium text-[hsl(var(--text-primary))]">
                      {certLookup.result.programme_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      Graduation Date
                    </dt>
                    <dd className="font-medium text-[hsl(var(--text-primary))]">
                      {certLookup.result.graduation_date}
                    </dd>
                  </div>
                </dl>

                {certLookup.result.status === 'revoked' && certLookup.result.revocation_reason && (
                  <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-200">
                    <span className="font-semibold">Reason: </span>
                    {certLookup.result.revocation_reason}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div className="text-center pt-2 border-t border-[hsl(var(--border))]">
          <Link
            href={`/${tenant}`}
            className="text-xs text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
          >
            Return to school portal
          </Link>
        </div>
      </div>
    </div>
  );
}
