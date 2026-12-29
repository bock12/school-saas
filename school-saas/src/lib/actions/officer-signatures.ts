'use server';

import { revalidatePath } from 'next/cache';
import type { Pool } from 'pg';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import {
  OFFICER_SIGNATURE_ROLES,
  sanitizeSignatureDataUrl,
  type OfficerSignatureRecord,
  type OfficerSignatureRole,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let officerTableEnsured = false;
let officerTablePromise: Promise<void> | null = null;

export async function ensureOfficerSignaturesTable(pool: Pool): Promise<void> {
  if (officerTableEnsured) return;
  if (!officerTablePromise) {
    officerTablePromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.staff_official_signatures (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
          officer_role TEXT NOT NULL CHECK (
            officer_role IN ('principal', 'vice_principal', 'exam_officer', 'hod', 'form_master', 'registrar', 'bursar', 'school_admin')
          ),
          officer_name TEXT NOT NULL,
          officer_title TEXT,
          signature_data_url TEXT NOT NULL,
          capture_method TEXT NOT NULL DEFAULT 'drawn' CHECK (capture_method IN ('drawn', 'uploaded', 'typed')),
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_official_signatures_tenant
          ON public.staff_official_signatures (tenant_id, officer_role, is_active, updated_at DESC);
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_official_signatures_profile_role
          ON public.staff_official_signatures (tenant_id, profile_id, officer_role)
          WHERE profile_id IS NOT NULL;
      `);
      officerTableEnsured = true;
    })().catch((err) => {
      officerTablePromise = null;
      throw err;
    });
  }
  await officerTablePromise;
}

function normalizeRole(raw: unknown): OfficerSignatureRole {
  const val = String(raw || '').trim().toLowerCase();
  if ((OFFICER_SIGNATURE_ROLES as readonly string[]).includes(val)) {
    return val as OfficerSignatureRole;
  }
  return 'school_admin';
}

function normalizeCaptureMethod(raw: unknown): SignatureCaptureMethod {
  if (raw === 'uploaded' || raw === 'typed') return raw;
  return 'drawn';
}

function mapRow(row: Record<string, unknown>): OfficerSignatureRecord {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    profileId: row.profile_id ? String(row.profile_id) : null,
    teacherId: row.teacher_id ? String(row.teacher_id) : null,
    roleDesignation: normalizeRole(row.officer_role),
    officerName: String(row.officer_name || ''),
    customTitle: row.officer_title ? String(row.officer_title) : null,
    signatureDataUrl: sanitizeSignatureDataUrl(row.signature_data_url) || '',
    captureMethod: normalizeCaptureMethod(row.capture_method),
    isActive: row.is_active !== false,
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : String(row.updated_at || new Date().toISOString()),
  };
}

export async function readOfficerSignaturesByTenantId(
  tenantId: string,
): Promise<OfficerSignatureRecord[]> {
  if (!tenantId || !UUID_RE.test(tenantId)) return [];
  const pool = getPgPool();
  if (!pool) return [];
  try {
    await ensureOfficerSignaturesTable(pool);
    const res = await pool.query(
      `SELECT id, tenant_id, profile_id, teacher_id, officer_role, officer_name,
              officer_title, signature_data_url, capture_method, is_active, updated_at
         FROM public.staff_official_signatures
        WHERE tenant_id = $1
          AND is_active = true
        ORDER BY updated_at DESC`,
      [tenantId],
    );
    return res.rows.map((r) => mapRow(r as Record<string, unknown>)).filter((r) => Boolean(r.signatureDataUrl));
  } catch {
    return [];
  }
}

export async function resolvePrincipalSignatureForTenant(
  tenantId: string,
): Promise<{ officerName: string; customTitle: string | null; signatureDataUrl: string } | null> {
  const sigs = await readOfficerSignaturesByTenantId(tenantId);
  const principal =
    sigs.find((s) => s.roleDesignation === 'principal' && s.isActive) ||
    sigs.find((s) => s.roleDesignation === 'vice_principal' && s.isActive) ||
    null;
  if (!principal || !principal.signatureDataUrl) return null;
  return {
    officerName: principal.officerName,
    customTitle: principal.customTitle,
    signatureDataUrl: principal.signatureDataUrl,
  };
}

export interface UpsertOfficerSignatureParams {
  tenantId: string;
  profileId?: string | null;
  teacherId?: string | null;
  roleDesignation: OfficerSignatureRole;
  officerName: string;
  customTitle?: string | null;
  signatureDataUrl: string;
  captureMethod?: SignatureCaptureMethod;
  actorId?: string | null;
}

export async function upsertOfficerSignatureDirect(
  pool: Pool,
  params: UpsertOfficerSignatureParams,
): Promise<OfficerSignatureRecord | null> {
  const cleanUrl = sanitizeSignatureDataUrl(params.signatureDataUrl);
  if (!cleanUrl) {
    throw new Error('Signature image must be a valid PNG, JPEG, or WebP under 350 KB.');
  }

  const cleanName = String(params.officerName || '').trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Officer full name is required.');
  }

  await ensureOfficerSignaturesTable(pool);
  const role = normalizeRole(params.roleDesignation);
  const title = params.customTitle ? String(params.customTitle).trim().slice(0, 80) : null;
  const method = normalizeCaptureMethod(params.captureMethod);
  const profileId = params.profileId && UUID_RE.test(params.profileId) ? params.profileId : null;
  const teacherId = params.teacherId && UUID_RE.test(params.teacherId) ? params.teacherId : null;
  const actorId = params.actorId && UUID_RE.test(params.actorId) ? params.actorId : null;

  if (profileId) {
    const res = await pool.query(
      `INSERT INTO public.staff_official_signatures (
        tenant_id, profile_id, teacher_id, officer_role, officer_name,
        officer_title, signature_data_url, capture_method, is_active, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9)
      ON CONFLICT (tenant_id, profile_id, officer_role) WHERE profile_id IS NOT NULL
      DO UPDATE SET
        teacher_id = COALESCE(EXCLUDED.teacher_id, public.staff_official_signatures.teacher_id),
        officer_name = EXCLUDED.officer_name,
        officer_title = EXCLUDED.officer_title,
        signature_data_url = EXCLUDED.signature_data_url,
        capture_method = EXCLUDED.capture_method,
        is_active = true,
        updated_at = now()
      RETURNING *`,
      [params.tenantId, profileId, teacherId, role, cleanName, title, cleanUrl, method, actorId],
    );
    return res.rows[0] ? mapRow(res.rows[0] as Record<string, unknown>) : null;
  }

  if (teacherId) {
    const existing = await pool.query(
      `SELECT id FROM public.staff_official_signatures
        WHERE tenant_id = $1 AND teacher_id = $2 AND officer_role = $3
        LIMIT 1`,
      [params.tenantId, teacherId, role],
    );
    if (existing.rows.length > 0) {
      const upd = await pool.query(
        `UPDATE public.staff_official_signatures
            SET officer_name = $2,
                officer_title = $3,
                signature_data_url = $4,
                capture_method = $5,
                is_active = true,
                updated_at = now()
          WHERE id = $1
          RETURNING *`,
        [existing.rows[0].id, cleanName, title, cleanUrl, method],
      );
      return upd.rows[0] ? mapRow(upd.rows[0] as Record<string, unknown>) : null;
    }
  }

  const existingRoleOnly = await pool.query(
    `SELECT id FROM public.staff_official_signatures
      WHERE tenant_id = $1
        AND officer_role = $2
        AND profile_id IS NULL
        AND teacher_id IS NULL
        AND LOWER(TRIM(officer_name)) = LOWER(TRIM($3))
      LIMIT 1`,
    [params.tenantId, role, cleanName],
  );

  if (existingRoleOnly.rows.length > 0) {
    const upd = await pool.query(
      `UPDATE public.staff_official_signatures
          SET officer_title = $2,
              signature_data_url = $3,
              capture_method = $4,
              is_active = true,
              updated_at = now()
        WHERE id = $1
        RETURNING *`,
      [existingRoleOnly.rows[0].id, title, cleanUrl, method],
    );
    return upd.rows[0] ? mapRow(upd.rows[0] as Record<string, unknown>) : null;
  }

  const ins = await pool.query(
    `INSERT INTO public.staff_official_signatures (
      tenant_id, profile_id, teacher_id, officer_role, officer_name,
      officer_title, signature_data_url, capture_method, is_active, created_by
    ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, true, $8)
    RETURNING *`,
    [params.tenantId, teacherId, role, cleanName, title, cleanUrl, method, actorId],
  );
  return ins.rows[0] ? mapRow(ins.rows[0] as Record<string, unknown>) : null;
}

export async function getOfficerSignaturesAction(
  tenantSlug: string,
): Promise<{ success: boolean; signatures: OfficerSignatureRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'staff.directory.view',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    const fallbackAuth = await authorizeServerAction({
      permission: 'students.records.view',
      requestedTenantSlug: tenantSlug,
    });
    if (!fallbackAuth.ok || !fallbackAuth.target.tenantId) {
      return { success: false, signatures: [], error: authorization.error };
    }
    const signatures = await readOfficerSignaturesByTenantId(fallbackAuth.target.tenantId);
    return { success: true, signatures };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, signatures: [], error: 'Tenant not found.' };
  }

  const signatures = await readOfficerSignaturesByTenantId(tenantId);
  return { success: true, signatures };
}

export async function saveOfficerSignatureAction(
  tenantSlug: string,
  input: {
    profileId?: string | null;
    teacherId?: string | null;
    roleDesignation: OfficerSignatureRole;
    officerName: string;
    customTitle?: string | null;
    signatureDataUrl: string;
    captureMethod?: SignatureCaptureMethod;
  },
): Promise<{ success: boolean; message: string; signature?: OfficerSignatureRecord }> {
  const authorization = await authorizeServerAction({
    permission: 'staff.accounts.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, message: 'School tenant context not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, message: 'Database unavailable.' };
  }

  try {
    const saved = await upsertOfficerSignatureDirect(pool, {
      tenantId,
      profileId: input.profileId,
      teacherId: input.teacherId,
      roleDesignation: input.roleDesignation,
      officerName: input.officerName,
      customTitle: input.customTitle,
      signatureDataUrl: input.signatureDataUrl,
      captureMethod: input.captureMethod,
      actorId: authorization.user.id,
    });

    revalidatePath(`/${tenantSlug}/admin/settings`);
    revalidatePath(`/${tenantSlug}/admin/users-roles`);
    revalidatePath(`/${tenantSlug}/admin/staff/employees`);
    revalidatePath(`/${tenantSlug}/admin/students`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/report-cards`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/transcripts`);
    revalidatePath(`/${tenantSlug}/admin/students/graduation`);

    return {
      success: true,
      message: 'Official officer signature saved.',
      signature: saved || undefined,
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Unable to save official signature.',
    };
  }
}

export async function deleteOfficerSignatureAction(
  tenantSlug: string,
  signatureId: string,
): Promise<{ success: boolean; message: string }> {
  const authorization = await authorizeServerAction({
    permission: 'staff.accounts.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId || !UUID_RE.test(signatureId)) {
    return { success: false, message: 'Invalid signature identifier.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, message: 'Database unavailable.' };
  }

  try {
    await ensureOfficerSignaturesTable(pool);
    const del = await pool.query(
      `UPDATE public.staff_official_signatures
          SET is_active = false,
              updated_at = now()
        WHERE id = $1
          AND tenant_id = $2
        RETURNING id`,
      [signatureId, tenantId],
    );
    if (del.rows.length === 0) {
      return { success: false, message: 'Signature record not found for this school.' };
    }

    revalidatePath(`/${tenantSlug}/admin/settings`);
    revalidatePath(`/${tenantSlug}/admin/students`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/report-cards`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/transcripts`);
    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true, message: 'Officer signature removed.' };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Unable to remove signature.',
    };
  }
}
