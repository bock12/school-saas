import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';
import {
  CR80_DIMENSIONS,
  FACILITY_CHECKPOINT_NAMES,
  deriveSchoolPrefix,
  formatSchoolLocation,
  type StudentIdCardOrientation,
  type StudentIdCardSchoolInfo,
  type StudentIdCardStatus,
  type StudentIdCardThemeMode,
} from '@/lib/types/student-id-card';

export { CR80_DIMENSIONS, FACILITY_CHECKPOINT_NAMES };

export type StaffIdCardSource = 'teacher' | 'profile';
export type StaffIdCardCategory = 'teaching' | 'support';
export type StaffIdCardOrientation = StudentIdCardOrientation;
export type StaffIdCardThemeMode = StudentIdCardThemeMode;
export type StaffIdCardStatus = StudentIdCardStatus;
export type StaffIdCardSchoolInfo = StudentIdCardSchoolInfo;

export const STAFF_CARD_REVOCATION_REASONS = [
  'Lost / Stolen',
  'Damaged / Unreadable',
  'Resigned / Contract Ended',
  'Role / Department Changed',
  'Administrative Hold',
] as const;

export type StaffCardRevocationReason = (typeof STAFF_CARD_REVOCATION_REASONS)[number];

export type StaffIdCardIncidentType =
  | 'lost_report'
  | 'stolen_report'
  | 'damaged_report'
  | 'flagged_access_attempt';

export type StaffIdCardIncidentStatus =
  | 'open'
  | 'acknowledged'
  | 'reissued'
  | 'resolved'
  | 'dismissed';

export interface StaffIdCardConfig {
  activeOrientation: StaffIdCardOrientation;
  themeMode: StaffIdCardThemeMode;
  presetId?: string | null;
  primaryColor: string;
  accentColor: string;
  extractedSwatches?: string[];
  academicYear: string;
  validThruLabel: string;
  foundedYear: string;
  motto: string;
  authorizedByName: string;
  authorizedByTitle: string;
  authorizedSignatureUrl?: string | null;
  schoolLocation: string;
  schoolEmail: string;
  schoolWebsite: string;
  schoolPhone: string;
  verifiedPrefix: string;
  showLanyardSlot: boolean;
  showMagneticStripe: boolean;
  showDepartment: boolean;
  showEmergencyContact: boolean;
  updatedAt?: string;
}

export interface StaffIdCardData {
  id: string;
  source: StaffIdCardSource;
  fullName: string;
  employeeId: string;
  category: StaffIdCardCategory;
  position: string;
  department: string;
  email?: string | null;
  phone?: string | null;
  qualification?: string | null;
  dateOfJoining?: string | null;
  employmentType?: string | null;
  shift?: string | null;
  zone?: string | null;
  avatarUrl?: string | null;
  qrToken?: string | null;
  cardSerial?: string | null;
  cardVersion?: number | null;
  cardStatus?: StaffIdCardStatus | null;
  cardExpiresAt?: string | null;
}

export interface StaffIdCardIssuanceRecord {
  id: string;
  staffSource: StaffIdCardSource;
  staffRecordId: string;
  employeeId: string | null;
  cardSerial: string;
  cardVersion: number;
  orientation: StaffIdCardOrientation;
  status: StaffIdCardStatus;
  effectiveStatus: StaffIdCardStatus;
  issuedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  replacesCardId: string | null;
  issuedByName: string | null;
  revokedByName: string | null;
  notes: string | null;
}

export interface StaffIdCardSummary {
  cardId: string;
  cardSerial: string;
  cardVersion: number;
  orientation: StaffIdCardOrientation;
  status: StaffIdCardStatus;
  effectiveStatus: StaffIdCardStatus;
  issuedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

export interface StaffIdCardIncidentRecord {
  id: string;
  staffSource: StaffIdCardSource;
  staffRecordId: string;
  staffName: string;
  employeeId: string;
  department: string | null;
  position: string | null;
  cardId: string | null;
  cardSerial: string | null;
  incidentType: StaffIdCardIncidentType;
  status: StaffIdCardIncidentStatus;
  facilityName: string | null;
  reporterName: string | null;
  reportedByRole: string | null;
  description: string;
  autoRevoked: boolean;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface StaffIdCardAccessLogRecord {
  id: string;
  staffSource: StaffIdCardSource | null;
  staffRecordId: string | null;
  staffName: string | null;
  employeeId: string | null;
  scannedIdentifier: string;
  cardSerial: string | null;
  facilityName: string;
  decision: 'granted' | 'flagged';
  flagReason: string | null;
  createdAt: string;
}

export interface StaffIdCardAccessScanResult {
  decision: 'granted' | 'flagged';
  flagCode:
    | 'valid'
    | 'revoked'
    | 'reported_missing'
    | 'reissued'
    | 'expired'
    | 'inactive'
    | 'unrecognized_card'
    | 'not_found';
  headline: string;
  reason: string;
  facilityName: string;
  scannedAt: string;
  staff: {
    id: string;
    source: StaffIdCardSource;
    fullName: string;
    employeeId: string;
    category: StaffIdCardCategory;
    position: string;
    department: string;
    avatarUrl: string | null;
    cardSerial: string | null;
    cardVersion: number | null;
    cardStatus: StaffIdCardStatus | 'unissued' | null;
  } | null;
  openIncident: StaffIdCardIncidentRecord | null;
}

export function buildStaffVerifyUrl(
  school: { slug?: string | null; domain?: string | null },
  employeeId: string | null | undefined,
  fallbackToken?: string | null,
  cardSerial?: string | null,
): string {
  const cleanEmp = String(employeeId || '').trim();
  const cleanSlug = String(school.slug || '').trim().toLowerCase();
  const cleanCard = String(cardSerial || '').trim().toUpperCase();
  if (!cleanSlug || !cleanEmp || cleanEmp === '—' || cleanEmp === '-') {
    return String(fallbackToken || cleanEmp || 'STAFF-VERIFICATION');
  }
  let origin = '';
  if (typeof window !== 'undefined' && window.location?.origin) {
    origin = window.location.origin.replace(/\/+$/, '');
  } else if (school.domain && String(school.domain).trim()) {
    const rawDomain = String(school.domain).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    origin = `https://${rawDomain}`;
  }
  const cardQuery = cleanCard ? `&card=${encodeURIComponent(cleanCard)}` : '';
  const path = `/${encodeURIComponent(cleanSlug)}/verify?type=staff&id=${encodeURIComponent(cleanEmp)}${cardQuery}`;
  return origin ? `${origin}${path}` : path;
}

export function buildDefaultStaffIdCardConfig(
  school?: Partial<StaffIdCardSchoolInfo> | null,
  academicYear?: string | null,
): StaffIdCardConfig {
  const nowYear = new Date().getFullYear();
  const resolvedAcademicYear =
    (academicYear && academicYear.trim()) || `${nowYear}/${nowYear + 1}`;
  const endYearMatch = resolvedAcademicYear.match(/(\d{4})\s*$/);
  const endYear = endYearMatch ? endYearMatch[1] : String(nowYear + 2);
  const slug = (school?.slug || 'school').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const domain =
    (school?.domain && school.domain.trim().replace(/^https?:\/\//i, '')) ||
    `www.${slug}.edu`;

  const sanitizeHex = (val: string | null | undefined, fb: string): string => {
    const raw = String(val || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      const [r, g, b] = raw.slice(1).split('');
      return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
    }
    return fb;
  };

  return {
    activeOrientation: 'landscape',
    themeMode: 'branding',
    presetId: null,
    primaryColor: sanitizeHex(school?.primaryColor, '#0D2C68'),
    accentColor: sanitizeHex(school?.secondaryColor, '#F4C129'),
    extractedSwatches: [],
    academicYear: resolvedAcademicYear,
    validThruLabel: `Dec ${endYear}`,
    foundedYear: '1954',
    motto: 'Knowledge, Integrity, Service',
    authorizedByName: 'Dr. Samuel K. Davies',
    authorizedByTitle: 'Principal / HR Authority',
    authorizedSignatureUrl: null,
    schoolLocation: formatSchoolLocation(school),
    schoolEmail: (school?.contactEmail && school.contactEmail.trim()) || `hr@${slug}.edu`,
    schoolWebsite: domain,
    schoolPhone: (school?.contactPhone && school.contactPhone.trim()) || '+232 76 123 456',
    verifiedPrefix: `${deriveSchoolPrefix(school?.name || 'School', resolvedAcademicYear).split('-')[0]}-STF`,
    showLanyardSlot: true,
    showMagneticStripe: true,
    showDepartment: true,
    showEmergencyContact: true,
  };
}

export function normalizeStaffIdCardConfig(
  raw: unknown,
  fallback: StaffIdCardConfig,
): StaffIdCardConfig {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const orientation: StaffIdCardOrientation =
    obj.activeOrientation === 'portrait' ? 'portrait' : 'landscape';
  const str = (key: string, fb: string, maxLen = 120): string => {
    const val = obj[key];
    return typeof val === 'string' && val.trim() ? val.trim().slice(0, maxLen) : fb;
  };
  const bool = (key: string, fb: boolean): boolean =>
    typeof obj[key] === 'boolean' ? (obj[key] as boolean) : fb;

  const hex = (key: string, fb: string): string => {
    const val = obj[key];
    if (typeof val !== 'string') return fb;
    const rawHex = val.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(rawHex)) return rawHex.toUpperCase();
    if (/^#[0-9a-fA-F]{3}$/.test(rawHex)) {
      const [r, g, b] = rawHex.slice(1).split('');
      return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
    }
    return fb;
  };

  const themeMode: StaffIdCardThemeMode =
    obj.themeMode === 'logo' || obj.themeMode === 'preset' || obj.themeMode === 'custom'
      ? obj.themeMode
      : 'branding';
  const swatches = Array.isArray(obj.extractedSwatches)
    ? obj.extractedSwatches
        .filter((s): s is string => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.trim()))
        .map((s) => s.trim().toUpperCase())
        .slice(0, 6)
    : fallback.extractedSwatches || [];

  return {
    activeOrientation: orientation,
    themeMode,
    presetId:
      typeof obj.presetId === 'string' && obj.presetId.trim()
        ? obj.presetId.trim().slice(0, 48)
        : null,
    primaryColor: hex('primaryColor', fallback.primaryColor),
    accentColor: hex('accentColor', fallback.accentColor),
    extractedSwatches: swatches,
    academicYear: str('academicYear', fallback.academicYear, 32),
    validThruLabel: str('validThruLabel', fallback.validThruLabel, 40),
    foundedYear: str('foundedYear', fallback.foundedYear, 16),
    motto: str('motto', fallback.motto, 100),
    authorizedByName: str('authorizedByName', fallback.authorizedByName, 80),
    authorizedByTitle: str('authorizedByTitle', fallback.authorizedByTitle, 48),
    authorizedSignatureUrl:
      obj.authorizedSignatureUrl === null
        ? null
        : sanitizeSignatureDataUrl(obj.authorizedSignatureUrl) ||
          fallback.authorizedSignatureUrl ||
          null,
    schoolLocation: str('schoolLocation', fallback.schoolLocation, 120),
    schoolEmail: str('schoolEmail', fallback.schoolEmail, 100),
    schoolWebsite: str('schoolWebsite', fallback.schoolWebsite, 120),
    schoolPhone: str('schoolPhone', fallback.schoolPhone, 40),
    verifiedPrefix: str('verifiedPrefix', fallback.verifiedPrefix, 24),
    showLanyardSlot: bool('showLanyardSlot', fallback.showLanyardSlot),
    showMagneticStripe: bool('showMagneticStripe', fallback.showMagneticStripe),
    showDepartment: bool('showDepartment', fallback.showDepartment),
    showEmergencyContact: bool('showEmergencyContact', fallback.showEmergencyContact),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : fallback.updatedAt,
  };
}
