import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';

export type StudentIdCardOrientation = 'portrait' | 'landscape';
export type StudentIdCardThemeMode = 'branding' | 'logo' | 'preset' | 'custom';
export type StudentIdCardStatus = 'active' | 'reissued' | 'revoked' | 'expired';

export const CARD_REVOCATION_REASONS = [
  'Lost / Stolen',
  'Damaged / Unreadable',
  'Student Withdrawn / Graduated',
  'Incorrect Card Details',
  'Administrative Hold',
] as const;

export type CardRevocationReason = (typeof CARD_REVOCATION_REASONS)[number];

/** ISO/IEC 7810 ID-1 / CR80 physical dimensions in millimetres */
export const CR80_DIMENSIONS = {
  portrait: { widthMm: 53.98, heightMm: 85.6, label: 'Portrait (53.98 × 85.6 mm)' },
  landscape: { widthMm: 85.6, heightMm: 53.98, label: 'Landscape (85.6 × 53.98 mm)' },
} as const;

export interface StudentIdCardConfig {
  /** Which orientation is actively published to the Student Portal */
  activeOrientation: StudentIdCardOrientation;
  /** Hybrid color theme source for CR80 cards */
  themeMode: StudentIdCardThemeMode;
  presetId?: string | null;
  primaryColor: string;
  accentColor: string;
  extractedSwatches?: string[];
  academicYear: string;
  validThruLabel: string;
  foundedYear: string;
  motto: string;
  principalName: string;
  principalTitle: string;
  /** Optional saved raster PNG/JPEG data URL of the Principal/Authorized signature */
  principalSignatureUrl?: string | null;
  schoolLocation: string;
  schoolEmail: string;
  schoolWebsite: string;
  schoolPhone: string;
  verifiedPrefix: string;
  showLanyardSlot: boolean;
  showMagneticStripe: boolean;
  showBloodGroup: boolean;
  showHouse: boolean;
  updatedAt?: string;
}

export const FACILITY_CHECKPOINT_NAMES = [
  'Main Campus Gate',
  'Library',
  'Examination Hall',
  'Hostel Gate',
  'Science Laboratory',
  'Dining Hall',
  'School Transport Bus',
] as const;

export type FacilityCheckpointName = (typeof FACILITY_CHECKPOINT_NAMES)[number];

export type IdCardIncidentType =
  | 'lost_report'
  | 'stolen_report'
  | 'damaged_report'
  | 'flagged_access_attempt';

export type IdCardIncidentStatus =
  | 'open'
  | 'acknowledged'
  | 'reissued'
  | 'resolved'
  | 'dismissed';

export interface IdCardIncidentRecord {
  id: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: string | null;
  cardId: string | null;
  cardSerial: string | null;
  incidentType: IdCardIncidentType;
  status: IdCardIncidentStatus;
  facilityName: string | null;
  reporterName: string | null;
  reportedByRole: string | null;
  description: string;
  autoRevoked: boolean;
  resolutionNotes: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface IdCardAccessLogRecord {
  id: string;
  studentId: string | null;
  studentName: string | null;
  admissionNumber: string | null;
  scannedIdentifier: string;
  cardSerial: string | null;
  facilityName: string;
  decision: 'granted' | 'flagged';
  flagReason: string | null;
  createdAt: string;
}

export interface IdCardAccessScanResult {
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
  student: {
    id: string;
    fullName: string;
    admissionNumber: string;
    className: string | null;
    sectionName: string | null;
    avatarUrl: string | null;
    cardSerial: string | null;
    cardVersion: number | null;
    cardStatus: StudentIdCardStatus | 'unissued' | null;
  } | null;
  openIncident: IdCardIncidentRecord | null;
}

export interface StudentIdCardSchoolInfo {
  name: string;
  slug: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  location?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  domain?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
}

export interface StudentIdCardData {
  id: string;
  fullName: string;
  admissionNumber: string;
  className: string;
  sectionName?: string | null;
  houseName?: string | null;
  bloodGroup?: string | null;
  avatarUrl?: string | null;
  gender?: string | null;
  email?: string | null;
  guardianName?: string | null;
  guardianRelationship?: string | null;
  guardianPhone?: string | null;
  altContactName?: string | null;
  altContactPhone?: string | null;
  address?: string | null;
  admittedAt?: string | null;
  qrToken?: string | null;
  cardSerial?: string | null;
  cardVersion?: number | null;
  cardStatus?: StudentIdCardStatus | null;
  cardExpiresAt?: string | null;
}

export interface StudentIdCardIssuanceRecord {
  id: string;
  studentId: string;
  cardSerial: string;
  cardVersion: number;
  orientation: StudentIdCardOrientation;
  status: StudentIdCardStatus;
  effectiveStatus: StudentIdCardStatus;
  issuedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  replacesCardId: string | null;
  issuedByName: string | null;
  revokedByName: string | null;
  notes: string | null;
}

export interface StudentIdCardSummary {
  cardId: string;
  cardSerial: string;
  cardVersion: number;
  orientation: StudentIdCardOrientation;
  status: StudentIdCardStatus;
  effectiveStatus: StudentIdCardStatus;
  issuedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

export function deriveSchoolPrefix(schoolName: string, year?: string): string {
  const words = String(schoolName || 'SCH')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const acronym =
    words.length >= 2
      ? words
          .slice(0, 4)
          .map((w) => w[0])
          .join('')
          .toUpperCase()
      : (words[0] || 'SCH').slice(0, 3).toUpperCase();
  const yr = (year || String(new Date().getFullYear())).replace(/\D/g, '').slice(0, 4);
  return `${acronym}-${yr || new Date().getFullYear()}`;
}

export function formatSchoolLocation(school?: Partial<StudentIdCardSchoolInfo> | null): string {
  if (!school) return 'Campus Address';
  if (school.location && school.location.trim()) return school.location.trim();
  const parts = [school.city, school.country]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  if (parts.length > 0) return parts.join(', ');
  if (school.address && school.address.trim()) return school.address.trim();
  return 'Freetown, Sierra Leone';
}

export function buildDefaultStudentIdCardConfig(
  school?: Partial<StudentIdCardSchoolInfo> | null,
  academicYear?: string | null,
): StudentIdCardConfig {
  const nowYear = new Date().getFullYear();
  const resolvedAcademicYear =
    (academicYear && academicYear.trim()) || `${nowYear}/${nowYear + 1}`;
  const endYearMatch = resolvedAcademicYear.match(/(\d{4})\s*$/);
  const endYear = endYearMatch ? endYearMatch[1] : String(nowYear + 1);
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
    activeOrientation: 'portrait',
    themeMode: 'branding',
    presetId: null,
    primaryColor: sanitizeHex(school?.primaryColor, '#0D2C68'),
    accentColor: sanitizeHex(school?.secondaryColor, '#F4C129'),
    extractedSwatches: [],
    academicYear: resolvedAcademicYear,
    validThruLabel: `July ${endYear}`,
    foundedYear: '1954',
    motto: 'Knowledge, Integrity, Service',
    principalName: 'Dr. Samuel K. Davies',
    principalTitle: 'Principal',
    principalSignatureUrl: null,
    schoolLocation: formatSchoolLocation(school),
    schoolEmail: (school?.contactEmail && school.contactEmail.trim()) || `info@${slug}.edu`,
    schoolWebsite: domain,
    schoolPhone: (school?.contactPhone && school.contactPhone.trim()) || '+232 76 123 456',
    verifiedPrefix: deriveSchoolPrefix(school?.name || 'School', resolvedAcademicYear),
    showLanyardSlot: true,
    showMagneticStripe: true,
    showBloodGroup: true,
    showHouse: true,
  };
}

export function normalizeStudentIdCardConfig(
  raw: unknown,
  fallback: StudentIdCardConfig,
): StudentIdCardConfig {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const orientation: StudentIdCardOrientation =
    obj.activeOrientation === 'landscape' ? 'landscape' : 'portrait';
  const str = (key: string, fb: string, maxLen = 120): string => {
    const val = obj[key];
    return typeof val === 'string' && val.trim() ? val.trim().slice(0, maxLen) : fb;
  };
  const bool = (key: string, fb: boolean): boolean =>
    typeof obj[key] === 'boolean' ? (obj[key] as boolean) : fb;

  const hex = (key: string, fb: string): string => {
    const val = obj[key];
    if (typeof val !== 'string') return fb;
    const raw = val.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      const [r, g, b] = raw.slice(1).split('');
      return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
    }
    return fb;
  };
  const themeMode: StudentIdCardThemeMode =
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
    presetId: typeof obj.presetId === 'string' && obj.presetId.trim() ? obj.presetId.trim().slice(0, 48) : null,
    primaryColor: hex('primaryColor', fallback.primaryColor),
    accentColor: hex('accentColor', fallback.accentColor),
    extractedSwatches: swatches,
    academicYear: str('academicYear', fallback.academicYear, 32),
    validThruLabel: str('validThruLabel', fallback.validThruLabel, 40),
    foundedYear: str('foundedYear', fallback.foundedYear, 16),
    motto: str('motto', fallback.motto, 100),
    principalName: str('principalName', fallback.principalName, 80),
    principalTitle: str('principalTitle', fallback.principalTitle, 40),
    principalSignatureUrl:
      obj.principalSignatureUrl === null
        ? null
        : sanitizeSignatureDataUrl(obj.principalSignatureUrl) ||
          fallback.principalSignatureUrl ||
          null,
    schoolLocation: str('schoolLocation', fallback.schoolLocation, 120),
    schoolEmail: str('schoolEmail', fallback.schoolEmail, 100),
    schoolWebsite: str('schoolWebsite', fallback.schoolWebsite, 120),
    schoolPhone: str('schoolPhone', fallback.schoolPhone, 40),
    verifiedPrefix: str('verifiedPrefix', fallback.verifiedPrefix, 24),
    showLanyardSlot: bool('showLanyardSlot', fallback.showLanyardSlot),
    showMagneticStripe: bool('showMagneticStripe', fallback.showMagneticStripe),
    showBloodGroup: bool('showBloodGroup', fallback.showBloodGroup),
    showHouse: bool('showHouse', fallback.showHouse),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : fallback.updatedAt,
  };
}
