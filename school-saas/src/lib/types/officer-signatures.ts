export const OFFICER_SIGNATURE_ROLES = [
  'principal',
  'vice_principal',
  'exam_officer',
  'hod',
  'form_master',
  'registrar',
  'bursar',
  'school_admin',
] as const;

export type OfficerSignatureRole = (typeof OFFICER_SIGNATURE_ROLES)[number];

export type SignatureCaptureMethod = 'drawn' | 'uploaded' | 'typed';

export interface OfficerSignatureRoleSpec {
  role: OfficerSignatureRole;
  label: string;
  usedOn: string;
  requiredForRole: boolean;
}

export const SIGNATURE_ROLE_SPECS: OfficerSignatureRoleSpec[] = [
  {
    role: 'principal',
    label: 'Principal / Head of School',
    usedOn: 'Student ID Cards, Report Cards, Transcripts & Graduation Certificates',
    requiredForRole: true,
  },
  {
    role: 'vice_principal',
    label: 'Vice Principal',
    usedOn: 'ID Cards (Delegate), Conduct Letters & Discipline Clearances',
    requiredForRole: true,
  },
  {
    role: 'exam_officer',
    label: 'Examination Officer',
    usedOn: 'Terminal Report Cards, Exam Pass Cards & Academic Transcripts',
    requiredForRole: true,
  },
  {
    role: 'hod',
    label: 'Head of Department (HOD)',
    usedOn: 'Department Moderation Sheets, Practical Approvals & Course Sign-Offs',
    requiredForRole: true,
  },
  {
    role: 'form_master',
    label: 'Form Master / Class Teacher',
    usedOn: 'Student Terminal Report Cards & Class Attendance Registers',
    requiredForRole: true,
  },
  {
    role: 'registrar',
    label: 'Registrar / Admissions Officer',
    usedOn: 'Admission Letters, Official Transcripts & Transfer Clearances',
    requiredForRole: true,
  },
  {
    role: 'bursar',
    label: 'Bursar / Finance Officer',
    usedOn: 'Fee Clearance Receipts & Graduation Financial Clearances',
    requiredForRole: true,
  },
  {
    role: 'school_admin',
    label: 'School Administrator',
    usedOn: 'Official Institutional Notices & ID Card Authority',
    requiredForRole: true,
  },
];

export interface OfficerSignatureRecord {
  id: string;
  tenantId: string;
  profileId: string | null;
  teacherId: string | null;
  roleDesignation: OfficerSignatureRole;
  officerName: string;
  customTitle: string | null;
  signatureDataUrl: string;
  captureMethod: SignatureCaptureMethod;
  isActive: boolean;
  updatedAt: string;
}

const RASTER_SIGNATURE_DATA_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\r\n]+$/;

export const MAX_SIGNATURE_DATA_URL_LENGTH = 350_000;

/**
 * Validates and normalizes signature image data URLs.
 * Strictly permits raster PNG/JPEG/WebP base64 images only (never SVG or external scripts).
 */
export function sanitizeSignatureDataUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_SIGNATURE_DATA_URL_LENGTH) return null;
  if (!RASTER_SIGNATURE_DATA_URI_RE.test(trimmed)) return null;
  return trimmed.replace(/[\r\n]/g, '');
}

/**
 * Detects whether a base role or job title/position corresponds to an officer designation
 * whose official signature is required on institutional documents.
 */
export function inferOfficerSignatureRole(
  roleOrTitle?: string | null,
  portalRole?: string | null,
): OfficerSignatureRole | null {
  const combined = `${roleOrTitle || ''} ${portalRole || ''}`.toLowerCase().trim();
  if (!combined) return null;

  if (/\bvice[\s_-]*principal\b|\bvp\b|\bdeputy\s+(?:principal|head)\b/.test(combined)) {
    return 'vice_principal';
  }
  if (/\bprincipal\b|\bheadmaster\b|\bheadmistress\b|\bhead\s+of\s+school\b|\bdirector\b/.test(combined)) {
    return 'principal';
  }
  if (/\bexam(?:ination)?s?[\s_-]*(?:officer|controller)\b/.test(combined)) {
    return 'exam_officer';
  }
  if (/\bhod\b|\bhead\s+of\s+department\b|\bdepartment\s+head\b|\bchairperson\b/.test(combined)) {
    return 'hod';
  }
  if (/\bform[\s_-]*master\b|\bclass\s+teacher\b|\bhomeroom\b|\byear\s+tutor\b/.test(combined)) {
    return 'form_master';
  }
  if (/\bregistrar\b|\badmissions\s+officer\b/.test(combined)) {
    return 'registrar';
  }
  if (/\bbursar\b|\bfinance\s+officer\b|\baccountant\b/.test(combined)) {
    return 'bursar';
  }
  if (portalRole === 'school_admin' || portalRole === 'org_admin') {
    return 'school_admin';
  }
  return null;
}

export function isSignatureRequiredForRoleOrTitle(
  roleOrTitle?: string | null,
  portalRole?: string | null,
): boolean {
  return inferOfficerSignatureRole(roleOrTitle, portalRole) !== null;
}

export function getSignatureRoleLabel(role: OfficerSignatureRole): string {
  return (
    SIGNATURE_ROLE_SPECS.find((s) => s.role === role)?.label ||
    role.replace(/_/g, ' ')
  );
}
