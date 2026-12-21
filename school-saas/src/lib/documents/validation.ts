// Pure validation, state-machine, upload-allowlist, and sanitization helpers
// for the Digital Document Vault module.

export type DocumentEntityType = 'student' | 'staff' | 'parent' | 'school';

export type DocumentStatus =
  | 'pending_review'
  | 'verified'
  | 'rejected'
  | 'expired'
  | 'archived';

export type DocumentVisibility = 'admin_only' | 'staff' | 'guardian' | 'internal';

export type DocumentCategory =
  | 'admission'
  | 'birth_certificate'
  | 'academic'
  | 'transcript'
  | 'medical'
  | 'finance'
  | 'discipline'
  | 'certificate'
  | 'contract'
  | 'qualification'
  | 'security_clearance'
  | 'id_card'
  | 'custody'
  | 'consent_form'
  | 'policy'
  | 'other';

export const SCHOOL_DOCUMENTS_BUCKET = 'school-documents';
export const MAX_DOCUMENT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const VALID_DOCUMENT_ENTITY_TYPES: readonly DocumentEntityType[] = [
  'student',
  'staff',
  'parent',
  'school',
];

export const VALID_DOCUMENT_STATUSES: readonly DocumentStatus[] = [
  'pending_review',
  'verified',
  'rejected',
  'expired',
  'archived',
];

export const VALID_DOCUMENT_VISIBILITIES: readonly DocumentVisibility[] = [
  'admin_only',
  'staff',
  'guardian',
  'internal',
];

export const VALID_DOCUMENT_CATEGORIES: readonly DocumentCategory[] = [
  'admission',
  'birth_certificate',
  'academic',
  'transcript',
  'medical',
  'finance',
  'discipline',
  'certificate',
  'contract',
  'qualification',
  'security_clearance',
  'id_card',
  'custody',
  'consent_form',
  'policy',
  'other',
];

export const CATEGORIES_BY_ENTITY: Record<DocumentEntityType, readonly DocumentCategory[]> = {
  student: [
    'admission',
    'birth_certificate',
    'academic',
    'transcript',
    'medical',
    'finance',
    'discipline',
    'certificate',
    'consent_form',
    'id_card',
    'other',
  ],
  staff: [
    'contract',
    'qualification',
    'security_clearance',
    'medical',
    'id_card',
    'certificate',
    'finance',
    'other',
  ],
  parent: ['id_card', 'finance', 'custody', 'consent_form', 'other'],
  school: ['policy', 'certificate', 'finance', 'academic', 'other'],
};

/**
 * Strictly allowlisted MIME types and corresponding safe file extensions.
 * Excludes HTML, SVG, JS, and executable formats to prevent stored XSS/RCE.
 */
export const ALLOWED_DOCUMENT_MIME_TYPES = new Set<string>([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
]);

export const ALLOWED_DOCUMENT_EXTENSIONS = new Set<string>([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.txt',
  '.csv',
]);

/**
 * Allowed lifecycle transitions for document verification and archival.
 */
export const ALLOWED_DOCUMENT_TRANSITIONS: Record<DocumentStatus, readonly DocumentStatus[]> = {
  pending_review: ['verified', 'rejected', 'archived'],
  verified: ['expired', 'archived'],
  rejected: ['pending_review', 'archived'],
  expired: ['pending_review', 'archived'],
  archived: ['pending_review'],
};

export function canTransitionDocumentStatus(
  from: DocumentStatus,
  to: DocumentStatus,
): boolean {
  return ALLOWED_DOCUMENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function sanitizeSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? 'document';
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+/, '')
    .slice(0, 120);
  return cleaned || 'document';
}

export function getFileExtension(fileName: string): string {
  const cleaned = sanitizeFileName(fileName);
  const idx = cleaned.lastIndexOf('.');
  if (idx <= 0) return '';
  return cleaned.slice(idx).toLowerCase();
}

const EXTENSION_TO_CANONICAL_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
};

const MIME_ALIASES: Record<string, string> = {
  'image/jpg': 'image/jpeg',
  'application/x-csv': 'text/csv',
  'text/comma-separated-values': 'text/csv',
  'application/csv': 'text/csv',
  'text/x-csv': 'text/csv',
};

export function validateUploadFileMetadata(input: {
  name: string;
  mimeType: string;
  sizeBytes: number;
}):
  | { ok: true; safeName: string; extension: string; canonicalMimeType: string }
  | { ok: false; error: string } {
  const safeName = sanitizeFileName(input.name);
  const extension = getFileExtension(safeName);

  if (!ALLOWED_DOCUMENT_EXTENSIONS.has(extension)) {
    return {
      ok: false,
      error: 'Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, DOC, DOCX, XLS, XLSX, TXT, CSV.',
    };
  }

  const rawMime = (input.mimeType || '').trim().toLowerCase();
  const normalizedMime = MIME_ALIASES[rawMime] ?? rawMime;
  const canonicalMimeType =
    !normalizedMime || normalizedMime === 'application/octet-stream'
      ? EXTENSION_TO_CANONICAL_MIME[extension]
      : normalizedMime;

  if (!canonicalMimeType || !ALLOWED_DOCUMENT_MIME_TYPES.has(canonicalMimeType)) {
    return {
      ok: false,
      error: 'Unsupported file MIME type. Allowed: PDF, images, Office documents, TXT, CSV.',
    };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, error: 'Uploaded file appears to be empty.' };
  }
  if (input.sizeBytes > MAX_DOCUMENT_FILE_BYTES) {
    return { ok: false, error: 'File exceeds the 10 MB maximum upload size.' };
  }

  return { ok: true, safeName, extension, canonicalMimeType };
}

export function buildTenantStoragePath(
  tenantId: string,
  entityType: DocumentEntityType,
  uniqueToken: string,
  fileName: string,
): string {
  const safeTenant = tenantId.replace(/[^a-zA-Z0-9-]/g, '');
  const safeToken = uniqueToken.replace(/[^a-zA-Z0-9-]/g, '');
  const safeName = sanitizeFileName(fileName);
  return `${safeTenant}/${entityType}/${safeToken}-${safeName}`;
}

export function isValidStoragePathForTenant(
  tenantId: string,
  storagePath: string | null | undefined,
): boolean {
  if (!storagePath || !tenantId) return false;
  if (storagePath.includes('..') || storagePath.startsWith('/') || storagePath.includes('\\')) {
    return false;
  }
  return storagePath.startsWith(`${tenantId}/`);
}

export function csvEscapeCell(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function formatEnumLabel(value: string): string {
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parseTagsList(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : raw.split(/[,;\n]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const cleaned = String(item).trim().toLowerCase().slice(0, 40);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 12) break;
  }
  return out;
}

export function isDateExpired(isoDate: string | null | undefined): boolean {
  if (!isoDate) return false;
  const parsed = new Date(`${isoDate}T23:59:59Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() < Date.now();
}

export function isDateExpiringSoon(isoDate: string | null | undefined, days = 30): boolean {
  if (!isoDate) return false;
  const parsed = new Date(`${isoDate}T23:59:59Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  const now = Date.now();
  const limit = now + days * 24 * 60 * 60 * 1000;
  return parsed.getTime() >= now && parsed.getTime() <= limit;
}
