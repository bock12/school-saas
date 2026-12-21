/**
 * Pure validation, state-machine, and formatting helpers for the Alumni Network module.
 * Shared across Server Actions, UI, and unit tests.
 */

export type AlumniRequestType =
  | 'transcript'
  | 'recommendation_letter'
  | 'certificate_reissue'
  | 'enrollment_verification'
  | 'other';

export type AlumniRequestStatus =
  | 'pending'
  | 'in_progress'
  | 'ready'
  | 'fulfilled'
  | 'rejected'
  | 'cancelled';

export type AlumniEventType =
  | 'reunion'
  | 'networking'
  | 'prize_giving'
  | 'fundraiser'
  | 'webinar'
  | 'workshop'
  | 'other';

export type AlumniEventStatus = 'draft' | 'published' | 'completed' | 'cancelled';

export type AlumniRsvpStatus =
  | 'invited'
  | 'attending'
  | 'declined'
  | 'checked_in'
  | 'no_show';

export type AlumniDonationStatus = 'pledged' | 'completed' | 'refunded' | 'cancelled';

export type AlumniPaymentMethod =
  | 'bank_transfer'
  | 'cash'
  | 'card'
  | 'mobile_money'
  | 'cheque'
  | 'other';

export const ALLOWED_REQUEST_TRANSITIONS: Readonly<
  Record<AlumniRequestStatus, readonly AlumniRequestStatus[]>
> = {
  pending: ['in_progress', 'ready', 'fulfilled', 'rejected', 'cancelled'],
  in_progress: ['ready', 'fulfilled', 'rejected', 'cancelled'],
  ready: ['fulfilled', 'in_progress', 'cancelled'],
  fulfilled: [],
  rejected: [],
  cancelled: [],
};

export const ALLOWED_EVENT_TRANSITIONS: Readonly<
  Record<AlumniEventStatus, readonly AlumniEventStatus[]>
> = {
  draft: ['published', 'cancelled'],
  published: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export const ALLOWED_DONATION_TRANSITIONS: Readonly<
  Record<AlumniDonationStatus, readonly AlumniDonationStatus[]>
> = {
  pledged: ['completed', 'cancelled'],
  completed: ['refunded'],
  refunded: [],
  cancelled: [],
};

export function canTransitionRequestStatus(
  from: AlumniRequestStatus,
  to: AlumniRequestStatus,
): boolean {
  if (from === to) return true;
  return ALLOWED_REQUEST_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionEventStatus(
  from: AlumniEventStatus,
  to: AlumniEventStatus,
): boolean {
  if (from === to) return true;
  return ALLOWED_EVENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionDonationStatus(
  from: AlumniDonationStatus,
  to: AlumniDonationStatus,
): boolean {
  if (from === to) return true;
  return ALLOWED_DONATION_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Validates external URLs (LinkedIn, virtual meeting links, document URLs)
 * and blocks unsafe schemes such as javascript:, data:, or vbscript:.
 */
export function sanitizeSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidEmailAddress(email: string | null | undefined): boolean {
  if (!email) return true;
  const trimmed = email.trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function isValidGraduationYear(year: number | null | undefined): boolean {
  if (year === null || year === undefined) return true;
  return Number.isInteger(year) && year >= 1900 && year <= 2200;
}

export function normalizeCurrencyCode(raw: string | null | undefined, fallback = 'USD'): string {
  const cleaned = (raw ?? '').trim().toUpperCase();
  if (/^[A-Z]{3,6}$/.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

export function parsePositiveAmount(raw: unknown): number | null {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

export function formatCurrencyAmount(amount: number, currency = 'USD'): string {
  const safeCode = normalizeCurrencyCode(currency, 'USD');
  const value = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${safeCode} ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}

export function groupDonationsByCurrency(
  donations: Array<{ amount: number; currency: string; status: string }>,
): Array<{ currency: string; total: number }> {
  const totals = new Map<string, number>();
  for (const d of donations) {
    if (d.status !== 'completed') continue;
    const code = normalizeCurrencyCode(d.currency, 'USD');
    totals.set(code, (totals.get(code) ?? 0) + Number(d.amount || 0));
  }
  return [...totals.entries()]
    .map(([currency, total]) => ({ currency, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Neutralizes spreadsheet formula injection when exporting CSV strings.
 */
export function csvEscapeCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatEnumLabel(value: string): string {
  return value.replace(/_/g, ' ');
}
