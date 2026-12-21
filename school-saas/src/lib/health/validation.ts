/**
 * Pure validation, state-machine, and formatting helpers for the Medical & Health Center module.
 * Shared across Server Actions, UI, and unit tests.
 */

export type HealthAllergySeverity = 'mild' | 'moderate' | 'severe' | 'anaphylactic';
export type HealthAllergyCategory = 'food' | 'medication' | 'environmental' | 'insect' | 'other';
export type HealthVisitStatus = 'observation' | 'treated' | 'sent_home' | 'referred' | 'closed';
export type HealthTriageLevel = 'routine' | 'urgent' | 'emergency';
export type HealthMedicationRoute =
  | 'oral'
  | 'inhaled'
  | 'injection'
  | 'topical'
  | 'eye_ear_drop'
  | 'other';
export type HealthImmunizationStatus = 'completed' | 'due' | 'overdue' | 'exempt' | 'declined';
export type HealthNotificationChannel = 'phone' | 'sms' | 'email' | 'in_person';

export const VALID_BLOOD_GROUPS = new Set([
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
]);

export const ALLOWED_VISIT_TRANSITIONS: Readonly<
  Record<HealthVisitStatus, readonly HealthVisitStatus[]>
> = {
  observation: ['treated', 'sent_home', 'referred', 'closed'],
  treated: ['observation', 'sent_home', 'referred', 'closed'],
  sent_home: ['closed'],
  referred: ['closed'],
  closed: [],
};

export function canTransitionVisitStatus(
  from: HealthVisitStatus,
  to: HealthVisitStatus,
): boolean {
  if (from === to) return true;
  return ALLOWED_VISIT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function normalizeBloodGroup(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;
  return VALID_BLOOD_GROUPS.has(cleaned) ? cleaned : null;
}

export function isValidBloodGroup(raw: string | null | undefined): boolean {
  if (!raw || !raw.trim()) return true;
  return VALID_BLOOD_GROUPS.has(raw.trim().toUpperCase());
}

export function isValidTemperatureC(raw: number | null | undefined): boolean {
  if (raw === null || raw === undefined) return true;
  return Number.isFinite(raw) && raw >= 30 && raw <= 45;
}

export function isValidPulseBpm(raw: number | null | undefined): boolean {
  if (raw === null || raw === undefined) return true;
  return Number.isInteger(raw) && raw >= 20 && raw <= 250;
}

export function isValidRespiratoryRate(raw: number | null | undefined): boolean {
  if (raw === null || raw === undefined) return true;
  return Number.isInteger(raw) && raw >= 5 && raw <= 80;
}

export function isValidSpo2(raw: number | null | undefined): boolean {
  if (raw === null || raw === undefined) return true;
  return Number.isInteger(raw) && raw >= 50 && raw <= 100;
}

export function isValidWeightKg(raw: number | null | undefined): boolean {
  if (raw === null || raw === undefined) return true;
  return Number.isFinite(raw) && raw > 0 && raw <= 300;
}

export function isValidBloodPressure(raw: string | null | undefined): boolean {
  if (!raw || !raw.trim()) return true;
  return /^\d{2,3}\/\d{2,3}$/.test(raw.trim());
}

/**
 * Validates external certificate/document URLs and blocks unsafe schemes.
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

export function parseConditionsList(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(',');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const cleaned = item.trim();
    if (cleaned && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      result.push(cleaned);
    }
  }
  return result;
}

export function isDateExpired(dateStr: string | null | undefined, now = new Date()): boolean {
  if (!dateStr) return false;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return target < today;
}

export function isDateExpiringSoon(
  dateStr: string | null | undefined,
  withinDays = 30,
  now = new Date(),
): boolean {
  if (!dateStr) return false;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cutoff = new Date(today.getTime() + withinDays * 86_400_000);
  return target >= today && target <= cutoff;
}

export function isSevereAllergy(severity: HealthAllergySeverity): boolean {
  return severity === 'severe' || severity === 'anaphylactic';
}
