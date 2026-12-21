'use server';

import { getPgPool } from '@/lib/db/pg-fallback';

/**
 * Minimal, non-PII public verification payload.
 * Never returns student_id, admission_number, email, phone, grades, or tenant UUID.
 */
export interface PublicCertificateVerificationResult {
  status: 'issued' | 'reissued' | 'revoked';
  certificate_number: string;
  student_name: string;
  programme_name: string;
  graduation_date: string;
  revocation_reason: string | null;
  school_name: string;
}

const MIN_CODE_LENGTH = 8;
const MAX_CODE_LENGTH = 128;

export async function verifyPublicCertificate(
  tenantSlug: string,
  codeOrNumber: string,
): Promise<{
  success: boolean;
  found: boolean;
  result?: PublicCertificateVerificationResult;
  error?: string;
}> {
  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  const needle = String(codeOrNumber || '').trim();

  if (!cleanSlug || !/^[a-z0-9-]+$/.test(cleanSlug)) {
    return { success: false, found: false, error: 'Invalid school link.' };
  }

  if (needle.length < MIN_CODE_LENGTH || needle.length > MAX_CODE_LENGTH) {
    return {
      success: false,
      found: false,
      error: `Enter a valid verification code or certificate number (at least ${MIN_CODE_LENGTH} characters).`,
    };
  }

  try {
    const pool = getPgPool();
    if (!pool) {
      return {
        success: false,
        found: false,
        error: 'Verification service is temporarily unavailable.',
      };
    }

    // Tenant-scoped exact match only (no LIKE / prefix wildcard enumeration)
    const res = await pool.query(
      `SELECT gc.status,
              gc.certificate_number,
              COALESCE(p.full_name, TRIM(s.first_name || ' ' || s.last_name)) AS student_name,
              gc.programme_name,
              gc.graduation_date::text AS graduation_date,
              gc.revocation_reason,
              t.name AS school_name
         FROM public.tenants t
         JOIN public.graduation_certificates gc ON gc.tenant_id = t.id
         JOIN public.students s ON s.id = gc.student_id AND s.tenant_id = t.id
         LEFT JOIN public.profiles p ON p.id = s.profile_id
        WHERE LOWER(t.slug) = $1
          AND (
            LOWER(gc.verification_code) = LOWER($2)
            OR LOWER(gc.certificate_number) = LOWER($2)
          )
        LIMIT 1`,
      [cleanSlug, needle],
    );

    if (res.rows.length === 0) {
      return { success: true, found: false };
    }

    const row = res.rows[0];
    return {
      success: true,
      found: true,
      result: {
        status: row.status as 'issued' | 'reissued' | 'revoked',
        certificate_number: String(row.certificate_number),
        student_name: String(row.student_name || 'Graduate'),
        programme_name: String(row.programme_name),
        graduation_date: String(row.graduation_date),
        revocation_reason: row.status === 'revoked' && row.revocation_reason ? String(row.revocation_reason) : null,
        school_name: String(row.school_name),
      },
    };
  } catch {
    return {
      success: false,
      found: false,
      error: 'Could not verify certificate right now. Please try again later.',
    };
  }
}
