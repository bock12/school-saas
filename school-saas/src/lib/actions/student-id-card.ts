'use server';

import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import type { Pool } from 'pg';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createClient } from '@/lib/supabase/server';
import { resolvePrincipalSignatureForTenant } from '@/lib/actions/officer-signatures';
import {
  buildDefaultStudentIdCardConfig,
  CARD_REVOCATION_REASONS,
  FACILITY_CHECKPOINT_NAMES,
  normalizeStudentIdCardConfig,
  type IdCardAccessLogRecord,
  type IdCardAccessScanResult,
  type IdCardIncidentRecord,
  type IdCardIncidentStatus,
  type IdCardIncidentType,
  type StudentIdCardConfig,
  type StudentIdCardIssuanceRecord,
  type StudentIdCardOrientation,
  type StudentIdCardSchoolInfo,
  type StudentIdCardStatus,
  type StudentIdCardSummary,
} from '@/lib/types/student-id-card';

const ID_CARD_AUDIT_ACTION = 'student_id_card_config';
const CARD_ISSUED_AUDIT_ACTION = 'student_id_card_issued';
const CARD_REISSUED_AUDIT_ACTION = 'student_id_card_reissued';
const CARD_REVOKED_AUDIT_ACTION = 'student_id_card_revoked';
const CARD_BULK_ISSUED_AUDIT_ACTION = 'student_id_cards_bulk_issued';
const CARD_MISSING_REPORTED_AUDIT_ACTION = 'student_id_card_missing_reported';
const CARD_FLAGGED_SCAN_AUDIT_ACTION = 'student_id_card_flagged_scan';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

let cardTableEnsured = false;
let cardTablePromise: Promise<void> | null = null;

async function ensureStudentIdCardsTable(pool: Pool): Promise<void> {
  if (cardTableEnsured) return;
  if (!cardTablePromise) {
    cardTablePromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.student_id_cards (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
          card_serial TEXT NOT NULL,
          card_version INTEGER NOT NULL DEFAULT 1,
          orientation TEXT NOT NULL DEFAULT 'portrait' CHECK (orientation IN ('portrait', 'landscape')),
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reissued', 'revoked', 'expired')),
          issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          expires_at DATE,
          revoked_at TIMESTAMPTZ,
          revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          revocation_reason TEXT,
          replaces_card_id UUID REFERENCES public.student_id_cards(id) ON DELETE SET NULL,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT uq_student_id_cards_tenant_serial UNIQUE (tenant_id, card_serial)
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_student_id_cards_student
          ON public.student_id_cards (tenant_id, student_id, card_version DESC);
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_student_id_cards_status
          ON public.student_id_cards (tenant_id, status, issued_at DESC);
      `);
      cardTableEnsured = true;
    })().catch((err) => {
      cardTablePromise = null;
      throw err;
    });
  }
  await cardTablePromise;
}

let securityTablesEnsured = false;
let securityTablesPromise: Promise<void> | null = null;

async function ensureIncidentAndAccessTables(pool: Pool): Promise<void> {
  await ensureStudentIdCardsTable(pool);
  if (securityTablesEnsured) return;
  if (!securityTablesPromise) {
    securityTablesPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.student_id_card_incidents (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
          card_id UUID REFERENCES public.student_id_cards(id) ON DELETE SET NULL,
          card_serial TEXT,
          incident_type TEXT NOT NULL CHECK (
            incident_type IN (
              'lost_report',
              'stolen_report',
              'damaged_report',
              'flagged_access_attempt'
            )
          ),
          status TEXT NOT NULL DEFAULT 'open' CHECK (
            status IN ('open', 'acknowledged', 'reissued', 'resolved', 'dismissed')
          ),
          facility_name TEXT,
          reported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          reported_by_role TEXT,
          reporter_name TEXT,
          description TEXT NOT NULL,
          auto_revoked BOOLEAN NOT NULL DEFAULT false,
          resolution_notes TEXT,
          resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          resolved_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_student_id_card_incidents_tenant_status
          ON public.student_id_card_incidents (tenant_id, status, created_at DESC);
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_student_id_card_incidents_student
          ON public.student_id_card_incidents (tenant_id, student_id, created_at DESC);
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.student_id_card_access_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
          card_id UUID REFERENCES public.student_id_cards(id) ON DELETE SET NULL,
          scanned_identifier TEXT NOT NULL,
          card_serial TEXT,
          facility_name TEXT NOT NULL,
          decision TEXT NOT NULL CHECK (decision IN ('granted', 'flagged')),
          flag_reason TEXT,
          scanned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_student_id_card_access_logs_tenant
          ON public.student_id_card_access_logs (tenant_id, created_at DESC);
      `);
      securityTablesEnsured = true;
    })().catch((err) => {
      securityTablesPromise = null;
      throw err;
    });
  }
  await securityTablesPromise;
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return value ? String(value) : new Date().toISOString();
}

function toDateOnly(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function computeEffectiveCardStatus(
  status: unknown,
  expiresAt: unknown,
): StudentIdCardStatus {
  const raw = String(status || 'active');
  if (raw === 'revoked') return 'revoked';
  if (raw === 'reissued') return 'reissued';
  if (raw === 'expired') return 'expired';
  const exp = toDateOnly(expiresAt);
  if (exp) {
    const today = new Date().toISOString().slice(0, 10);
    if (exp < today) return 'expired';
  }
  return 'active';
}

function generateCardSerial(): string {
  const yr = new Date().getFullYear();
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `CID-${yr}-${token}`;
}

function parseOptionalExpiresAt(raw?: string | null): { valid: boolean; value: string | null } {
  const clean = String(raw || '').trim();
  if (!clean) return { valid: true, value: null };
  if (!ISO_DATE_RE.test(clean)) return { valid: false, value: null };
  const parsed = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== clean) {
    return { valid: false, value: null };
  }
  return { valid: true, value: clean };
}

function mapSummaryRow(row: Record<string, unknown>): StudentIdCardSummary {
  const statusRaw = String(row.status || 'active');
  const status: StudentIdCardStatus =
    statusRaw === 'reissued' || statusRaw === 'revoked' || statusRaw === 'expired'
      ? statusRaw
      : 'active';
  const expiresAt = toDateOnly(row.expires_at);
  return {
    cardId: String(row.id),
    cardSerial: String(row.card_serial),
    cardVersion: Number(row.card_version || 1),
    orientation: row.orientation === 'landscape' ? 'landscape' : 'portrait',
    status,
    effectiveStatus: computeEffectiveCardStatus(status, expiresAt),
    issuedAt: toIsoString(row.issued_at),
    expiresAt,
    revokedAt: row.revoked_at ? toIsoString(row.revoked_at) : null,
    revocationReason: row.revocation_reason ? String(row.revocation_reason) : null,
  };
}

export interface SaveStudentIdCardConfigResult {
  success: boolean;
  message: string;
  config?: StudentIdCardConfig;
}

/**
 * Loads the tenant's latest active CR80 Student ID Card configuration from PostgreSQL.
 * Safe for both admin server components and the student portal loader.
 */
export async function readStudentIdCardConfigByTenantId(
  tenantId: string,
  school?: Partial<StudentIdCardSchoolInfo> | null,
  academicYear?: string | null,
): Promise<StudentIdCardConfig> {
  const fallback = buildDefaultStudentIdCardConfig(school, academicYear);
  if (!tenantId) return fallback;

  try {
    const pool = getPgPool();
    if (!pool) return fallback;
    const [cfgRes, sigMeta] = await Promise.all([
      pool.query(
        `SELECT metadata, created_at
           FROM public.audit_logs
          WHERE tenant_id = $1
            AND action = $2
          ORDER BY created_at DESC
          LIMIT 1`,
        [tenantId, ID_CARD_AUDIT_ACTION],
      ),
      resolvePrincipalSignatureForTenant(tenantId),
    ]);
    const row = cfgRes.rows[0];
    const baseConfig = row?.metadata
      ? normalizeStudentIdCardConfig(row.metadata, fallback)
      : fallback;
    if (!baseConfig.updatedAt && row?.created_at) {
      baseConfig.updatedAt =
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at);
    }
    if (sigMeta) {
      if (!baseConfig.principalSignatureUrl && sigMeta.signatureDataUrl) {
        baseConfig.principalSignatureUrl = sigMeta.signatureDataUrl;
      }
      if ((!row?.metadata || !baseConfig.principalName) && sigMeta.officerName) {
        baseConfig.principalName = sigMeta.officerName;
      }
    }
    return baseConfig;
  } catch {
    return fallback;
  }
}

/**
 * Reads the latest issued/revoked/expired card summary for every student in a tenant.
 * Used by admin student lists and bulk ID card exports.
 */
export async function readStudentCardSummariesByTenantId(
  tenantId: string,
): Promise<Record<string, StudentIdCardSummary>> {
  if (!tenantId || !UUID_RE.test(tenantId)) return {};
  try {
    const pool = getPgPool();
    if (!pool) return {};
    await ensureStudentIdCardsTable(pool);
    const res = await pool.query(
      `SELECT DISTINCT ON (student_id)
              id, student_id, card_serial, card_version, orientation,
              status, issued_at, expires_at, revoked_at, revocation_reason
         FROM public.student_id_cards
        WHERE tenant_id = $1
        ORDER BY student_id, card_version DESC, issued_at DESC`,
      [tenantId],
    );
    const out: Record<string, StudentIdCardSummary> = {};
    for (const row of res.rows) {
      out[String(row.student_id)] = mapSummaryRow(row as Record<string, unknown>);
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Reads the latest issued/revoked/expired card summary for a single student in a tenant.
 * Used by the Student Portal profile view.
 */
export async function readLatestStudentIdCardSummary(
  tenantId: string,
  studentId: string,
): Promise<StudentIdCardSummary | null> {
  if (!tenantId || !studentId || !UUID_RE.test(tenantId) || !UUID_RE.test(studentId)) {
    return null;
  }
  try {
    const pool = getPgPool();
    if (!pool) return null;
    await ensureStudentIdCardsTable(pool);
    const res = await pool.query(
      `SELECT id, card_serial, card_version, orientation,
              status, issued_at, expires_at, revoked_at, revocation_reason
         FROM public.student_id_cards
        WHERE tenant_id = $1
          AND student_id = $2
        ORDER BY card_version DESC, issued_at DESC
        LIMIT 1`,
      [tenantId, studentId],
    );
    if (res.rows.length === 0) return null;
    return mapSummaryRow(res.rows[0] as Record<string, unknown>);
  } catch {
    return null;
  }
}

/**
 * Authenticated admin action to read the current CR80 Student ID Card configuration.
 */
export async function getStudentIdCardConfigAction(
  tenantSlug: string,
): Promise<{ success: boolean; config: StudentIdCardConfig; message?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return {
      success: false,
      config: buildDefaultStudentIdCardConfig({ slug: tenantSlug }),
      message: authorization.error,
    };
  }

  const tenantId = authorization.target.tenantId;
  let school: Partial<StudentIdCardSchoolInfo> = { slug: tenantSlug };
  let currentAcademicYear: string | null = null;

  try {
    const pool = getPgPool();
    if (!pool) {
      return {
        success: true,
        config: buildDefaultStudentIdCardConfig(school, currentAcademicYear),
      };
    }
    const [tenantRes, ayRes] = await Promise.all([
      pool.query(
        `SELECT name, slug, logo_url, primary_color, secondary_color, contact_email, contact_phone, address, city, country, domain
           FROM public.tenants
          WHERE id = $1
          LIMIT 1`,
        [tenantId],
      ),
      pool.query(
        `SELECT name
           FROM public.academic_years
          WHERE tenant_id = $1
            AND is_current = true
          LIMIT 1`,
        [tenantId],
      ),
    ]);
    const t = tenantRes.rows[0];
    if (t) {
      school = {
        name: t.name ? String(t.name) : undefined,
        slug: t.slug ? String(t.slug) : tenantSlug,
        logoUrl: t.logo_url ? String(t.logo_url) : null,
        primaryColor: t.primary_color ? String(t.primary_color) : null,
        secondaryColor: t.secondary_color ? String(t.secondary_color) : null,
        contactEmail: t.contact_email ? String(t.contact_email) : null,
        contactPhone: t.contact_phone ? String(t.contact_phone) : null,
        address: t.address ? String(t.address) : null,
        city: t.city ? String(t.city) : null,
        country: t.country ? String(t.country) : null,
        domain: t.domain ? String(t.domain) : null,
      };
    }
    if (ayRes.rows[0]?.name) {
      currentAcademicYear = String(ayRes.rows[0].name);
    }
  } catch {
    // Non-fatal; fallback defaults remain usable
  }

  const config = await readStudentIdCardConfigByTenantId(
    tenantId,
    school,
    currentAcademicYear,
  );
  return { success: true, config };
}

/**
 * Authenticated admin action to save the CR80 Student ID Card template settings
 * and publish which orientation (Portrait or Landscape) is actively shown to students.
 */
export async function saveStudentIdCardConfigAction(
  tenantSlug: string,
  input: Partial<StudentIdCardConfig>,
): Promise<SaveStudentIdCardConfigResult> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  const existing = await readStudentIdCardConfigByTenantId(tenantId, {
    slug: tenantSlug,
  });
  const normalized = normalizeStudentIdCardConfig(
    {
      ...existing,
      ...input,
      updatedAt: new Date().toISOString(),
    },
    existing,
  );

  try {
    const pool = getPgPool();
    if (!pool) {
      return { success: false, message: 'Database connection is unavailable.' };
    }
    await pool.query(
      `INSERT INTO public.audit_logs (actor_id, tenant_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, 'tenant', $4, $5::jsonb)`,
      [actorId, tenantId, ID_CARD_AUDIT_ACTION, tenantId, JSON.stringify(normalized)],
    );

    revalidatePath(`/${tenantSlug}/admin/students`);
    revalidatePath(`/${tenantSlug}/admin/students/bulk`);
    revalidatePath(`/${tenantSlug}/student`);
    return {
      success: true,
      message: `Saved CR80 ID card settings. ${
        normalized.activeOrientation === 'landscape' ? 'Landscape' : 'Portrait'
      } version is now active for students.`,
      config: normalized,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to save ID card settings.';
    return { success: false, message: msg };
  }
}

/**
 * Quick authenticated admin toggle to activate Portrait or Landscape as the sole
 * version visible to students in the Student Portal.
 */
export async function setActiveStudentIdCardOrientationAction(
  tenantSlug: string,
  orientation: StudentIdCardOrientation,
): Promise<SaveStudentIdCardConfigResult> {
  if (orientation !== 'portrait' && orientation !== 'landscape') {
    return { success: false, message: 'Invalid ID card orientation.' };
  }
  return saveStudentIdCardConfigAction(tenantSlug, { activeOrientation: orientation });
}

/**
 * Reads full card issuance & revocation history for one student inside the authorized tenant.
 */
export async function getStudentIdCardHistoryAction(
  tenantSlug: string,
  studentId: string,
): Promise<{
  success: boolean;
  records: StudentIdCardIssuanceRecord[];
  message?: string;
}> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, records: [], message: authorization.error };
  }

  if (!UUID_RE.test(String(studentId || '').trim())) {
    return { success: false, records: [], message: 'Invalid student identifier.' };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) {
      return { success: false, records: [], message: 'Database connection is unavailable.' };
    }
    await ensureStudentIdCardsTable(pool);

    const res = await pool.query(
      `SELECT sic.id,
              sic.student_id,
              sic.card_serial,
              sic.card_version,
              sic.orientation,
              sic.status,
              sic.issued_at,
              sic.expires_at,
              sic.revoked_at,
              sic.revocation_reason,
              sic.replaces_card_id,
              sic.notes,
              ib.full_name AS issued_by_name,
              rb.full_name AS revoked_by_name
         FROM public.student_id_cards sic
         LEFT JOIN public.profiles ib ON ib.id = sic.issued_by
         LEFT JOIN public.profiles rb ON rb.id = sic.revoked_by
        WHERE sic.tenant_id = $1
          AND sic.student_id = $2
        ORDER BY sic.card_version DESC, sic.issued_at DESC`,
      [tenantId, studentId],
    );

    const records: StudentIdCardIssuanceRecord[] = res.rows.map((r) => {
      const expiresAt = toDateOnly(r.expires_at);
      const rawStatus = String(r.status || 'active');
      const status: StudentIdCardStatus =
        rawStatus === 'reissued' || rawStatus === 'revoked' || rawStatus === 'expired'
          ? rawStatus
          : 'active';
      return {
        id: String(r.id),
        studentId: String(r.student_id),
        cardSerial: String(r.card_serial),
        cardVersion: Number(r.card_version || 1),
        orientation: r.orientation === 'landscape' ? 'landscape' : 'portrait',
        status,
        effectiveStatus: computeEffectiveCardStatus(status, expiresAt),
        issuedAt: toIsoString(r.issued_at),
        expiresAt,
        revokedAt: r.revoked_at ? toIsoString(r.revoked_at) : null,
        revocationReason: r.revocation_reason ? String(r.revocation_reason) : null,
        replacesCardId: r.replaces_card_id ? String(r.replaces_card_id) : null,
        issuedByName: r.issued_by_name ? String(r.issued_by_name) : null,
        revokedByName: r.revoked_by_name ? String(r.revoked_by_name) : null,
        notes: r.notes ? String(r.notes) : null,
      };
    });

    return { success: true, records };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load card issuance history.';
    return { success: false, records: [], message: msg };
  }
}

/**
 * Issues or reissues an official serialized Student ID card for one student.
 * Any prior 'active' card for that student in the same tenant is automatically marked 'reissued'.
 */
export async function issueStudentIdCardAction(
  tenantSlug: string,
  input: {
    studentId: string;
    orientation?: StudentIdCardOrientation;
    expiresAt?: string | null;
    notes?: string | null;
  },
): Promise<{
  success: boolean;
  message: string;
  record?: StudentIdCardIssuanceRecord;
  records?: StudentIdCardIssuanceRecord[];
}> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const studentId = String(input.studentId || '').trim();
  if (!UUID_RE.test(studentId)) {
    return { success: false, message: 'Invalid student identifier.' };
  }

  const orientation: StudentIdCardOrientation =
    input.orientation === 'landscape' ? 'landscape' : 'portrait';
  const parsedExpiry = parseOptionalExpiresAt(input.expiresAt);
  if (!parsedExpiry.valid) {
    return { success: false, message: 'Expiry date must use YYYY-MM-DD format.' };
  }
  const notes = input.notes ? String(input.notes).trim().slice(0, 240) : null;

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  const pool = getPgPool();
  if (!pool) {
    return { success: false, message: 'Database connection is unavailable.' };
  }

  try {
    await ensureStudentIdCardsTable(pool);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Card registry initialization failed.';
    return { success: false, message: msg };
  }

  const client = await pool.connect();
  let hadPriorCard = false;
  let newCardId = '';
  let newSerial = '';
  let newVersion = 1;

  try {
    await client.query('BEGIN');

    const studentRes = await client.query(
      `SELECT id, admission_number, first_name, last_name
         FROM public.students
        WHERE id = $1
          AND tenant_id = $2
        LIMIT 1`,
      [studentId, tenantId],
    );

    if (studentRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, message: 'Student does not belong to this school.' };
    }

    const prevRes = await client.query(
      `SELECT id, card_version, status
         FROM public.student_id_cards
        WHERE tenant_id = $1
          AND student_id = $2
        ORDER BY card_version DESC, issued_at DESC
        FOR UPDATE`,
      [tenantId, studentId],
    );

    const priorRows = prevRes.rows;
    hadPriorCard = priorRows.length > 0;
    const latestPrior = priorRows[0];
    newVersion = latestPrior ? Number(latestPrior.card_version || 0) + 1 : 1;
    const activePrior = priorRows.find((r) => String(r.status) === 'active');

    if (activePrior) {
      await client.query(
        `UPDATE public.student_id_cards
            SET status = 'reissued',
                updated_at = now()
          WHERE tenant_id = $1
            AND student_id = $2
            AND status = 'active'`,
        [tenantId, studentId],
      );
    }

    newSerial = generateCardSerial();
    const insertRes = await client.query(
      `INSERT INTO public.student_id_cards (
         tenant_id, student_id, card_serial, card_version, orientation,
         status, issued_by, expires_at, replaces_card_id, notes
       )
       VALUES ($1, $2, $3, $4, $5, 'active', $6, $7::date, $8, $9)
       RETURNING id`,
      [
        tenantId,
        studentId,
        newSerial,
        newVersion,
        orientation,
        actorId,
        parsedExpiry.value,
        latestPrior ? String(latestPrior.id) : null,
        notes,
      ],
    );
    newCardId = String(insertRes.rows[0].id);

    await client.query(
      `INSERT INTO public.audit_logs (actor_id, tenant_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, 'student_id_card', $4, $5::jsonb)`,
      [
        actorId,
        tenantId,
        hadPriorCard ? CARD_REISSUED_AUDIT_ACTION : CARD_ISSUED_AUDIT_ACTION,
        newCardId,
        JSON.stringify({
          studentId,
          admissionNumber: String(studentRes.rows[0].admission_number || ''),
          cardSerial: newSerial,
          cardVersion: newVersion,
          orientation,
          expiresAt: parsedExpiry.value,
          replacesCardId: latestPrior ? String(latestPrior.id) : null,
        }),
      ],
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const msg = err instanceof Error ? err.message : 'Unable to issue Student ID card.';
    return { success: false, message: msg };
  } finally {
    client.release();
  }

  revalidatePath(`/${tenantSlug}/admin/students`);
  revalidatePath(`/${tenantSlug}/admin/students/bulk`);
  revalidatePath(`/${tenantSlug}/student`);
  revalidatePath(`/${tenantSlug}/verify`);

  const history = await getStudentIdCardHistoryAction(tenantSlug, studentId);
  const created = history.records.find((r) => r.id === newCardId);

  return {
    success: true,
    message: hadPriorCard
      ? `Reissued replacement card ${newSerial} (v${newVersion}). Prior active card superseded.`
      : `Issued official card ${newSerial} (v${newVersion}).`,
    record: created,
    records: history.records,
  };
}

/**
 * Bulk issues or reissues official serialized CR80 ID cards for multiple students in one transaction.
 */
export async function bulkIssueStudentIdCardsAction(
  tenantSlug: string,
  input: {
    studentIds: string[];
    orientation?: StudentIdCardOrientation;
    expiresAt?: string | null;
    reissueExisting?: boolean;
  },
): Promise<{
  success: boolean;
  message: string;
  issuedByStudentId: Record<string, StudentIdCardSummary>;
}> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, message: authorization.error, issuedByStudentId: {} };
  }

  const uniqueIds = Array.from(
    new Set(
      (Array.isArray(input.studentIds) ? input.studentIds : [])
        .map((id) => String(id || '').trim())
        .filter((id) => UUID_RE.test(id)),
    ),
  ).slice(0, 500);

  if (uniqueIds.length === 0) {
    return {
      success: false,
      message: 'Select at least one valid student to issue ID cards.',
      issuedByStudentId: {},
    };
  }

  const orientation: StudentIdCardOrientation =
    input.orientation === 'landscape' ? 'landscape' : 'portrait';
  const parsedExpiry = parseOptionalExpiresAt(input.expiresAt);
  if (!parsedExpiry.valid) {
    return {
      success: false,
      message: 'Expiry date must use YYYY-MM-DD format.',
      issuedByStudentId: {},
    };
  }
  const reissueExisting = input.reissueExisting !== false;

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;
  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      message: 'Database connection is unavailable.',
      issuedByStudentId: {},
    };
  }

  try {
    await ensureStudentIdCardsTable(pool);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Card registry initialization failed.';
    return { success: false, message: msg, issuedByStudentId: {} };
  }

  const client = await pool.connect();
  const issuedByStudentId: Record<string, StudentIdCardSummary> = {};
  let issuedCount = 0;
  let reusedCount = 0;

  try {
    await client.query('BEGIN');

    const validStudentsRes = await client.query(
      `SELECT id
         FROM public.students
        WHERE tenant_id = $1
          AND id = ANY($2::uuid[])`,
      [tenantId, uniqueIds],
    );

    const validStudentIds = validStudentsRes.rows.map((r) => String(r.id));
    if (validStudentIds.length === 0) {
      await client.query('ROLLBACK');
      return {
        success: false,
        message: 'No matching students found in this school.',
        issuedByStudentId: {},
      };
    }

    const existingRes = await client.query(
      `SELECT id, student_id, card_serial, card_version, orientation,
              status, issued_at, expires_at, revoked_at, revocation_reason
         FROM public.student_id_cards
        WHERE tenant_id = $1
          AND student_id = ANY($2::uuid[])
        ORDER BY student_id, card_version DESC, issued_at DESC
        FOR UPDATE`,
      [tenantId, validStudentIds],
    );

    const latestByStudent = new Map<string, Record<string, unknown>>();
    for (const row of existingRes.rows) {
      const sid = String(row.student_id);
      if (!latestByStudent.has(sid)) {
        latestByStudent.set(sid, row as Record<string, unknown>);
      }
    }

    for (const sid of validStudentIds) {
      const latest = latestByStudent.get(sid);
      const latestEff = latest
        ? computeEffectiveCardStatus(latest.status, latest.expires_at)
        : null;

      if (!reissueExisting && latest && latestEff === 'active') {
        issuedByStudentId[sid] = mapSummaryRow(latest);
        reusedCount += 1;
        continue;
      }

      if (latest && String(latest.status) === 'active') {
        await client.query(
          `UPDATE public.student_id_cards
              SET status = 'reissued',
                  updated_at = now()
            WHERE tenant_id = $1
              AND student_id = $2
              AND status = 'active'`,
          [tenantId, sid],
        );
      }

      const nextVersion = latest ? Number(latest.card_version || 0) + 1 : 1;
      const serial = generateCardSerial();
      const inserted = await client.query(
        `INSERT INTO public.student_id_cards (
           tenant_id, student_id, card_serial, card_version, orientation,
           status, issued_by, expires_at, replaces_card_id
         )
         VALUES ($1, $2, $3, $4, $5, 'active', $6, $7::date, $8)
         RETURNING id, student_id, card_serial, card_version, orientation,
                   status, issued_at, expires_at, revoked_at, revocation_reason`,
        [
          tenantId,
          sid,
          serial,
          nextVersion,
          orientation,
          actorId,
          parsedExpiry.value,
          latest ? String(latest.id) : null,
        ],
      );
      issuedByStudentId[sid] = mapSummaryRow(inserted.rows[0] as Record<string, unknown>);
      issuedCount += 1;
    }

    if (issuedCount > 0) {
      await client.query(
        `INSERT INTO public.audit_logs (actor_id, tenant_id, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, $3, 'tenant', $4, $5::jsonb)`,
        [
          actorId,
          tenantId,
          CARD_BULK_ISSUED_AUDIT_ACTION,
          tenantId,
          JSON.stringify({
            issuedCount,
            reusedCount,
            orientation,
            expiresAt: parsedExpiry.value,
          }),
        ],
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const msg = err instanceof Error ? err.message : 'Unable to issue batch ID cards.';
    return { success: false, message: msg, issuedByStudentId: {} };
  } finally {
    client.release();
  }

  revalidatePath(`/${tenantSlug}/admin/students`);
  revalidatePath(`/${tenantSlug}/admin/students/bulk`);
  revalidatePath(`/${tenantSlug}/student`);
  revalidatePath(`/${tenantSlug}/verify`);

  const msgParts: string[] = [];
  if (issuedCount > 0) msgParts.push(`Issued ${issuedCount} official card${issuedCount === 1 ? '' : 's'}`);
  if (reusedCount > 0) msgParts.push(`kept ${reusedCount} existing active serial${reusedCount === 1 ? '' : 's'}`);

  return {
    success: true,
    message: msgParts.join(' and ') || 'Updated batch card registry.',
    issuedByStudentId,
  };
}

/**
 * Revokes an issued Student ID card so QR/serial verification immediately flags it as revoked.
 */
export async function revokeStudentIdCardAction(
  tenantSlug: string,
  input: {
    cardId: string;
    reason: string;
    notes?: string | null;
  },
): Promise<{
  success: boolean;
  message: string;
  records?: StudentIdCardIssuanceRecord[];
}> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const cardId = String(input.cardId || '').trim();
  if (!UUID_RE.test(cardId)) {
    return { success: false, message: 'Invalid card identifier.' };
  }

  const cleanReason = String(input.reason || CARD_REVOCATION_REASONS[0])
    .trim()
    .slice(0, 120);
  if (cleanReason.length < 2) {
    return { success: false, message: 'Provide a reason for revoking this card.' };
  }
  const cleanNotes = input.notes ? String(input.notes).trim().slice(0, 240) : null;

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;
  const pool = getPgPool();
  if (!pool) {
    return { success: false, message: 'Database connection is unavailable.' };
  }

  try {
    await ensureStudentIdCardsTable(pool);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Card registry initialization failed.';
    return { success: false, message: msg };
  }

  const client = await pool.connect();
  let studentId = '';
  let cardSerial = '';

  try {
    await client.query('BEGIN');

    const cardRes = await client.query(
      `SELECT id, student_id, card_serial, status
         FROM public.student_id_cards
        WHERE id = $1
          AND tenant_id = $2
        FOR UPDATE`,
      [cardId, tenantId],
    );

    if (cardRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, message: 'ID card record not found in this school.' };
    }

    const row = cardRes.rows[0];
    studentId = String(row.student_id);
    cardSerial = String(row.card_serial);

    if (String(row.status) === 'revoked') {
      await client.query('ROLLBACK');
      return { success: false, message: `Card ${cardSerial} is already revoked.` };
    }

    await client.query(
      `UPDATE public.student_id_cards
          SET status = 'revoked',
              revoked_at = now(),
              revoked_by = $3,
              revocation_reason = $4,
              notes = COALESCE($5, notes),
              updated_at = now()
        WHERE id = $1
          AND tenant_id = $2`,
      [cardId, tenantId, actorId, cleanReason, cleanNotes],
    );

    await client.query(
      `INSERT INTO public.audit_logs (actor_id, tenant_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, 'student_id_card', $4, $5::jsonb)`,
      [
        actorId,
        tenantId,
        CARD_REVOKED_AUDIT_ACTION,
        cardId,
        JSON.stringify({
          studentId,
          cardSerial,
          reason: cleanReason,
          notes: cleanNotes,
        }),
      ],
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    const msg = err instanceof Error ? err.message : 'Unable to revoke Student ID card.';
    return { success: false, message: msg };
  } finally {
    client.release();
  }

  revalidatePath(`/${tenantSlug}/admin/students`);
  revalidatePath(`/${tenantSlug}/admin/students/bulk`);
  revalidatePath(`/${tenantSlug}/student`);
  revalidatePath(`/${tenantSlug}/verify`);

  const history = await getStudentIdCardHistoryAction(tenantSlug, studentId);

  return {
    success: true,
    message: `Revoked card ${cardSerial}. Public verification will now flag this card as revoked.`,
    records: history.records,
  };
}

export type PublicIdCardVerificationStatus =
  | 'valid'
  | 'revoked'
  | 'reissued'
  | 'expired'
  | 'inactive'
  | 'unissued';

/**
 * Minimal, strictly non-PII public payload for CR80 Student ID QR verification.
 * Never returns student_id, tenant_id, email, phone, address, guardian, medical, DOB, or blood group.
 */
export interface PublicStudentIdVerificationResult {
  active: boolean;
  card_status: PublicIdCardVerificationStatus;
  card_serial: string | null;
  card_version: number | null;
  issued_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
  open_incident_alert: string | null;
  full_name: string;
  admission_number: string;
  class_name: string | null;
  section_name: string | null;
  house_name: string | null;
  academic_year: string | null;
  school_name: string;
  school_logo_url: string | null;
  avatar_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
}

const MIN_ID_LENGTH = 3;
const MAX_ID_LENGTH = 64;

/**
 * Public, tenant-scoped Student ID card verification lookup.
 * Accepts Admission Number or Card Serial (and optional explicit ?card= serial from QR URL).
 * Uses exact case-insensitive match (no LIKE/prefix enumeration) and exposes zero student PII.
 */
export async function verifyPublicStudentIdCard(
  tenantSlug: string,
  admissionNumberOrSerial: string,
  cardSerial?: string | null,
): Promise<{
  success: boolean;
  found: boolean;
  result?: PublicStudentIdVerificationResult;
  error?: string;
}> {
  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  const needle = String(admissionNumberOrSerial || '').trim();
  const cleanCard = String(cardSerial || '').trim().toUpperCase() || null;

  if (!cleanSlug || !/^[a-z0-9-]+$/.test(cleanSlug)) {
    return { success: false, found: false, error: 'Invalid school verification link.' };
  }

  if (needle.length < MIN_ID_LENGTH || needle.length > MAX_ID_LENGTH) {
    return {
      success: false,
      found: false,
      error: `Enter a valid Student ID, Admission Number, or Card Serial (${MIN_ID_LENGTH}–${MAX_ID_LENGTH} characters).`,
    };
  }

  if (cleanCard && (cleanCard.length < MIN_ID_LENGTH || cleanCard.length > MAX_ID_LENGTH)) {
    return {
      success: false,
      found: false,
      error: 'Invalid card serial format.',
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

    await ensureIncidentAndAccessTables(pool);

    const res = await pool.query(
      `SELECT s.is_active,
              TRIM(COALESCE(s.first_name, '') || ' ' || COALESCE(s.last_name, '')) AS full_name,
              s.admission_number,
              s.avatar_url,
              t.name AS school_name,
              t.logo_url AS school_logo_url,
              t.primary_color,
              t.secondary_color,
              enr.class_name,
              enr.section_name,
              COALESCE(enr.academic_year, cur_ay.name) AS academic_year,
              hs.house_name,
              card.card_serial,
              card.card_version,
              card.status AS card_status_raw,
              card.issued_at AS card_issued_at,
              card.expires_at AS card_expires_at,
              card.revoked_at AS card_revoked_at,
              card.revocation_reason AS card_revocation_reason,
              inc.incident_type AS open_incident_type
         FROM public.tenants t
         JOIN public.students s ON s.tenant_id = t.id
         LEFT JOIN LATERAL (
           SELECT c.name AS class_name,
                  sec.name AS section_name,
                  ay.name AS academic_year
             FROM public.class_enrollments ce
             LEFT JOIN public.sections sec ON sec.id = ce.section_id
             LEFT JOIN public.classes c ON c.id = sec.class_id
             LEFT JOIN public.academic_years ay ON ay.id = ce.academic_year_id
            WHERE ce.tenant_id = t.id
              AND ce.student_id = s.id
            ORDER BY COALESCE(ay.is_current, false) DESC, ce.enrolled_at DESC NULLS LAST
            LIMIT 1
         ) enr ON true
         LEFT JOIN LATERAL (
           SELECT ay2.name
             FROM public.academic_years ay2
            WHERE ay2.tenant_id = t.id
              AND ay2.is_current = true
            LIMIT 1
         ) cur_ay ON true
         LEFT JOIN LATERAL (
           SELECT sh.name AS house_name
             FROM public.student_resource_allocations sra
             JOIN public.school_houses sh ON sh.id = sra.house_id
            WHERE sra.tenant_id = t.id
              AND sra.student_id = s.id
              AND sra.house_id IS NOT NULL
            ORDER BY sra.created_at DESC
            LIMIT 1
         ) hs ON true
         LEFT JOIN LATERAL (
           SELECT sic.card_serial,
                  sic.card_version,
                  sic.status,
                  sic.issued_at,
                  sic.expires_at,
                  sic.revoked_at,
                  sic.revocation_reason
             FROM public.student_id_cards sic
            WHERE sic.tenant_id = t.id
              AND sic.student_id = s.id
              AND ($3::text IS NULL OR LOWER(sic.card_serial) = LOWER($3))
            ORDER BY
              CASE WHEN LOWER(sic.card_serial) = LOWER($2) THEN 0 ELSE 1 END ASC,
              sic.card_version DESC,
              sic.issued_at DESC
            LIMIT 1
         ) card ON true
         LEFT JOIN LATERAL (
           SELECT i.incident_type
             FROM public.student_id_card_incidents i
            WHERE i.tenant_id = t.id
              AND i.student_id = s.id
              AND i.status IN ('open', 'acknowledged')
              AND i.incident_type IN ('lost_report', 'stolen_report')
            ORDER BY i.created_at DESC
            LIMIT 1
         ) inc ON true
        WHERE LOWER(t.slug) = $1
          AND (
            LOWER(s.admission_number) = LOWER($2)
            OR EXISTS (
              SELECT 1
                FROM public.student_id_cards sic_match
               WHERE sic_match.tenant_id = t.id
                 AND sic_match.student_id = s.id
                 AND LOWER(sic_match.card_serial) = LOWER($2)
            )
          )
        LIMIT 1`,
      [cleanSlug, needle, cleanCard],
    );

    if (res.rows.length === 0) {
      return { success: true, found: false };
    }

    const row = res.rows[0];
    const studentActive = Boolean(row.is_active);
    const matchedSerial = row.card_serial ? String(row.card_serial) : null;
    const expiresAt = toDateOnly(row.card_expires_at);
    const openIncidentType = row.open_incident_type ? String(row.open_incident_type) : null;
    const openIncidentAlert = openIncidentType
      ? openIncidentType === 'stolen_report'
        ? 'SECURITY ALERT: This ID card has an active STOLEN complaint on file.'
        : 'SECURITY ALERT: This ID card has an active MISSING / LOST complaint on file.'
      : null;

    let cardStatus: PublicIdCardVerificationStatus = 'unissued';
    let isVerifiedValid = false;

    if (!studentActive) {
      cardStatus = 'inactive';
      isVerifiedValid = false;
    } else if (cleanCard && !matchedSerial) {
      cardStatus = 'unissued';
      isVerifiedValid = false;
    } else if (matchedSerial) {
      const eff = computeEffectiveCardStatus(row.card_status_raw, expiresAt);
      if (eff === 'revoked') {
        cardStatus = 'revoked';
        isVerifiedValid = false;
      } else if (eff === 'reissued') {
        cardStatus = 'reissued';
        isVerifiedValid = false;
      } else if (eff === 'expired') {
        cardStatus = 'expired';
        isVerifiedValid = false;
      } else if (openIncidentAlert) {
        cardStatus = 'revoked';
        isVerifiedValid = false;
      } else {
        cardStatus = 'valid';
        isVerifiedValid = true;
      }
    } else if (openIncidentAlert) {
      cardStatus = 'revoked';
      isVerifiedValid = false;
    } else {
      cardStatus = 'unissued';
      isVerifiedValid = true;
    }

    return {
      success: true,
      found: true,
      result: {
        active: isVerifiedValid,
        card_status: cardStatus,
        card_serial: matchedSerial || cleanCard,
        card_version: row.card_version ? Number(row.card_version) : null,
        issued_at: row.card_issued_at ? toIsoString(row.card_issued_at) : null,
        expires_at: expiresAt,
        revoked_at: row.card_revoked_at ? toIsoString(row.card_revoked_at) : null,
        revocation_reason: row.card_revocation_reason
          ? String(row.card_revocation_reason)
          : openIncidentAlert,
        open_incident_alert: openIncidentAlert,
        full_name: String(row.full_name || 'Student').trim() || 'Student',
        admission_number: String(row.admission_number),
        class_name: row.class_name ? String(row.class_name) : null,
        section_name: row.section_name ? String(row.section_name) : null,
        house_name: row.house_name ? String(row.house_name) : null,
        academic_year: row.academic_year ? String(row.academic_year) : null,
        school_name: String(row.school_name),
        school_logo_url: row.school_logo_url ? String(row.school_logo_url) : null,
        avatar_url: row.avatar_url ? String(row.avatar_url) : null,
        primary_color: row.primary_color ? String(row.primary_color) : null,
        secondary_color: row.secondary_color ? String(row.secondary_color) : null,
      },
    };
  } catch {
    return {
      success: false,
      found: false,
      error: 'Could not verify Student ID right now. Please try again later.',
    };
  }
}

function mapIncidentRow(r: Record<string, unknown>): IdCardIncidentRecord {
  const typeRaw = String(r.incident_type || 'lost_report');
  const incidentType: IdCardIncidentType =
    typeRaw === 'stolen_report' ||
    typeRaw === 'damaged_report' ||
    typeRaw === 'flagged_access_attempt'
      ? typeRaw
      : 'lost_report';
  const statusRaw = String(r.status || 'open');
  const status: IdCardIncidentStatus =
    statusRaw === 'acknowledged' ||
    statusRaw === 'reissued' ||
    statusRaw === 'resolved' ||
    statusRaw === 'dismissed'
      ? statusRaw
      : 'open';

  return {
    id: String(r.id),
    studentId: String(r.student_id),
    studentName: String(r.student_name || 'Student').trim() || 'Student',
    admissionNumber: String(r.admission_number || '—'),
    className: r.class_name ? String(r.class_name) : null,
    cardId: r.card_id ? String(r.card_id) : null,
    cardSerial: r.card_serial ? String(r.card_serial) : null,
    incidentType,
    status,
    facilityName: r.facility_name ? String(r.facility_name) : null,
    reporterName: r.reporter_name ? String(r.reporter_name) : null,
    reportedByRole: r.reported_by_role ? String(r.reported_by_role) : null,
    description: String(r.description || ''),
    autoRevoked: Boolean(r.auto_revoked),
    resolutionNotes: r.resolution_notes ? String(r.resolution_notes) : null,
    resolvedAt: r.resolved_at ? toIsoString(r.resolved_at) : null,
    createdAt: toIsoString(r.created_at),
  };
}

/**
 * Reads the latest open missing/stolen/damaged ID card complaint for a single student.
 * Used by Student Portal profile view.
 */
export async function readOpenIncidentForStudent(
  tenantId: string,
  studentId: string,
): Promise<IdCardIncidentRecord | null> {
  if (!tenantId || !studentId || !UUID_RE.test(tenantId) || !UUID_RE.test(studentId)) {
    return null;
  }
  try {
    const pool = getPgPool();
    if (!pool) return null;
    await ensureIncidentAndAccessTables(pool);
    const res = await pool.query(
      `SELECT i.*,
              TRIM(COALESCE(s.first_name, '') || ' ' || COALESCE(s.last_name, '')) AS student_name,
              s.admission_number,
              NULL::text AS class_name
         FROM public.student_id_card_incidents i
         JOIN public.students s ON s.id = i.student_id AND s.tenant_id = i.tenant_id
        WHERE i.tenant_id = $1
          AND i.student_id = $2
          AND i.status IN ('open', 'acknowledged')
          AND i.incident_type IN ('lost_report', 'stolen_report', 'damaged_report')
        ORDER BY i.created_at DESC
        LIMIT 1`,
      [tenantId, studentId],
    );
    if (res.rows.length === 0) return null;
    return mapIncidentRow(res.rows[0] as Record<string, unknown>);
  } catch {
    return null;
  }
}

/**
 * Submits a missing/lost/stolen/damaged Student ID card complaint.
 * - Students may only report their own linked student record in the active tenant.
 * - Staff/Admins with `students.records.manage` may also file on behalf of any student in their tenant.
 * - For `lost_report` and `stolen_report`, any active card is automatically revoked immediately
 *   so campus gates & public QR scans immediately flag the lost card.
 */
export async function reportMissingStudentIdCardAction(
  tenantSlug: string,
  input: {
    studentId?: string | null;
    incidentType: 'lost_report' | 'stolen_report' | 'damaged_report';
    description: string;
    lastSeenLocation?: string | null;
  },
): Promise<{
  success: boolean;
  message: string;
  incident?: IdCardIncidentRecord;
  autoRevokedCardSerial?: string | null;
}> {
  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  const description = String(input.description || '').trim().slice(0, 500);
  const lastSeen = input.lastSeenLocation ? String(input.lastSeenLocation).trim().slice(0, 120) : null;
  const incidentType: IdCardIncidentType =
    input.incidentType === 'stolen_report' || input.incidentType === 'damaged_report'
      ? input.incidentType
      : 'lost_report';

  if (description.length < 5) {
    return { success: false, message: 'Provide brief details about what happened to the ID card.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, message: 'You must be signed in to report an ID card.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, message: 'Database connection is unavailable.' };
  }

  try {
    await ensureIncidentAndAccessTables(pool);

    const profileRes = await pool.query(
      `SELECT p.id, p.tenant_id, p.role, p.full_name, t.slug
         FROM public.profiles p
         JOIN public.tenants t ON t.id = p.tenant_id
        WHERE p.id = $1
        LIMIT 1`,
      [user.id],
    );
    if (profileRes.rows.length === 0) {
      return { success: false, message: 'Authenticated profile not found.' };
    }
    const actor = profileRes.rows[0];
    const actorRole = String(actor.role || '');
    const actorTenantId = String(actor.tenant_id || '');
    const actorName = String(actor.full_name || user.email || 'Portal User');

    // Resolve tenant by slug and verify tenant ownership / management rights
    const tenantRes = await pool.query(
      `SELECT id FROM public.tenants WHERE LOWER(slug) = $1 LIMIT 1`,
      [cleanSlug],
    );
    if (tenantRes.rows.length === 0) {
      return { success: false, message: 'School tenant not found.' };
    }
    const targetTenantId = String(tenantRes.rows[0].id);

    let resolvedStudentId = '';
    if (actorRole === 'student') {
      if (actorTenantId !== targetTenantId) {
        return { success: false, message: 'You can only report your own school ID card.' };
      }
      const ownStuRes = await pool.query(
        `SELECT id
           FROM public.students
          WHERE tenant_id = $1
            AND profile_id = $2
          LIMIT 1`,
        [targetTenantId, user.id],
      );
      if (ownStuRes.rows.length === 0) {
        return { success: false, message: 'Linked student profile not found.' };
      }
      resolvedStudentId = String(ownStuRes.rows[0].id);
      if (input.studentId && UUID_RE.test(input.studentId) && input.studentId !== resolvedStudentId) {
        return { success: false, message: 'Students can only report their own ID card.' };
      }
    } else {
      const manageAuth = await authorizeServerAction({
        permission: 'students.records.manage',
        requestedTenantSlug: cleanSlug,
      });
      if (!manageAuth.ok) {
        return { success: false, message: manageAuth.error };
      }
      if (!input.studentId || !UUID_RE.test(input.studentId)) {
        return { success: false, message: 'Valid student ID is required.' };
      }
      resolvedStudentId = input.studentId;
    }

    const client = await pool.connect();
    let createdIncidentId = '';
    let autoRevokedCardSerial: string | null = null;

    try {
      await client.query('BEGIN');

      const stuRes = await client.query(
        `SELECT id, first_name, last_name, admission_number
           FROM public.students
          WHERE id = $1
            AND tenant_id = $2
          LIMIT 1`,
        [resolvedStudentId, targetTenantId],
      );
      if (stuRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, message: 'Student record not found in this school.' };
      }

      const cardRes = await client.query(
        `SELECT id, card_serial, status
           FROM public.student_id_cards
          WHERE tenant_id = $1
            AND student_id = $2
          ORDER BY card_version DESC, issued_at DESC
          LIMIT 1
          FOR UPDATE`,
        [targetTenantId, resolvedStudentId],
      );
      const latestCard = cardRes.rows[0] || null;
      const shouldAutoRevoke =
        (incidentType === 'lost_report' || incidentType === 'stolen_report') &&
        latestCard &&
        String(latestCard.status) === 'active';

      const revokeLabel =
        incidentType === 'stolen_report'
          ? 'Stolen (Reported Missing)'
          : 'Lost / Stolen (Self-Reported)';

      if (shouldAutoRevoke && latestCard) {
        autoRevokedCardSerial = String(latestCard.card_serial);
        await client.query(
          `UPDATE public.student_id_cards
              SET status = 'revoked',
                  revoked_at = now(),
                  revoked_by = $3,
                  revocation_reason = $4,
                  notes = COALESCE($5, notes),
                  updated_at = now()
            WHERE id = $1
              AND tenant_id = $2`,
          [
            latestCard.id,
            targetTenantId,
            user.id,
            revokeLabel,
            lastSeen ? `Last seen: ${lastSeen}` : null,
          ],
        );
      }

      const incInsert = await client.query(
        `INSERT INTO public.student_id_card_incidents (
           tenant_id, student_id, card_id, card_serial, incident_type, status,
           facility_name, reported_by, reported_by_role, reporter_name, description, auto_revoked
         )
         VALUES ($1, $2, $3, $4, $5, 'open', $6, $7, $8, $9, $10, $11)
         RETURNING id`,
        [
          targetTenantId,
          resolvedStudentId,
          latestCard ? latestCard.id : null,
          latestCard ? String(latestCard.card_serial) : null,
          incidentType,
          lastSeen || 'Student Portal',
          user.id,
          actorRole,
          actorName,
          description,
          Boolean(shouldAutoRevoke),
        ],
      );
      createdIncidentId = String(incInsert.rows[0].id);

      await client.query(
        `INSERT INTO public.audit_logs (actor_id, tenant_id, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, $3, 'student_id_card', $4, $5::jsonb)`,
        [
          user.id,
          targetTenantId,
          CARD_MISSING_REPORTED_AUDIT_ACTION,
          createdIncidentId,
          JSON.stringify({
            studentId: resolvedStudentId,
            admissionNumber: String(stuRes.rows[0].admission_number || ''),
            cardSerial: latestCard ? String(latestCard.card_serial) : null,
            incidentType,
            autoRevoked: Boolean(shouldAutoRevoke),
            lastSeen,
          }),
        ],
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    revalidatePath(`/${cleanSlug}/student`);
    revalidatePath(`/${cleanSlug}/admin/students`);
    revalidatePath(`/${cleanSlug}/admin/students/card-security`);
    revalidatePath(`/${cleanSlug}/admin/security`);
    revalidatePath(`/${cleanSlug}/verify`);

    const openIncident = await readOpenIncidentForStudent(targetTenantId, resolvedStudentId);

    return {
      success: true,
      message: autoRevokedCardSerial
        ? `Complaint submitted. Card ${autoRevokedCardSerial} has been automatically revoked and flagged at all campus gates.`
        : 'Complaint submitted and logged for school registry review.',
      incident: openIncident || undefined,
      autoRevokedCardSerial,
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Unable to submit missing ID card report.',
    };
  }
}

function extractScanTokens(rawInput: string): {
  admissionOrSerial: string;
  cardSerial: string | null;
} {
  const raw = String(rawInput || '').trim();
  if (!raw) return { admissionOrSerial: '', cardSerial: null };

  // Support scanning full QR verification URL like https://.../verify?id=ADM-001&card=CID-2026-ABCDEF
  if (/^https?:\/\//i.test(raw) || raw.includes('?') || raw.includes('/verify')) {
    try {
      const normalizedUrl = raw.startsWith('http') ? raw : `https://local.invalid${raw.startsWith('/') ? '' : '/'}${raw}`;
      const u = new URL(normalizedUrl);
      const qId = (u.searchParams.get('id') || '').trim();
      const qCard = (u.searchParams.get('card') || '').trim().toUpperCase() || null;
      if (qId || qCard) {
        return { admissionOrSerial: qId || qCard || raw, cardSerial: qCard };
      }
    } catch {
      // Fall through to raw string handling
    }
  }

  // Handle colon-prefixed fallback tokens such as "GHS-2026:ADM-001"
  if (raw.includes(':') && !raw.startsWith('http')) {
    const parts = raw.split(':').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      return { admissionOrSerial: parts[parts.length - 1], cardSerial: null };
    }
  }

  const upper = raw.toUpperCase();
  if (upper.startsWith('CID-')) {
    return { admissionOrSerial: upper, cardSerial: upper };
  }

  return { admissionOrSerial: raw, cardSerial: null };
}

/**
 * Campus gate / library / exam hall checkpoint scanner.
 * Validates student admission ID, card serial, or scanned QR URL against revocation status,
 * active missing/stolen reports, superseded replacement cards, expiry, and enrollment status.
 * Automatically flags invalid/stolen/revoked cards and logs an alert for campus security & admins.
 */
export async function scanStudentIdForFacilityAccessAction(
  tenantSlug: string,
  input: {
    identifier: string;
    facilityName: string;
  },
): Promise<{
  success: boolean;
  scan?: IdCardAccessScanResult;
  message?: string;
}> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const rawIdentifier = String(input.identifier || '').trim().slice(0, 300);
  if (rawIdentifier.length < MIN_ID_LENGTH) {
    return { success: false, message: 'Scan a QR code, card serial (CID-...), or admission number.' };
  }

  const facilityName =
    String(input.facilityName || FACILITY_CHECKPOINT_NAMES[0]).trim().slice(0, 80) ||
    FACILITY_CHECKPOINT_NAMES[0];
  const { admissionOrSerial, cardSerial } = extractScanTokens(rawIdentifier);

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;
  const pool = getPgPool();
  if (!pool) {
    return { success: false, message: 'Database connection is unavailable.' };
  }

  try {
    await ensureIncidentAndAccessTables(pool);

    const lookupRes = await pool.query(
      `SELECT s.id AS student_id,
              s.is_active,
              TRIM(COALESCE(s.first_name, '') || ' ' || COALESCE(s.last_name, '')) AS full_name,
              s.admission_number,
              s.avatar_url,
              enr.class_name,
              enr.section_name,
              card.id AS card_id,
              card.card_serial,
              card.card_version,
              card.status AS card_status_raw,
              card.expires_at AS card_expires_at,
              card.revocation_reason AS card_revocation_reason,
              inc.id AS open_inc_id,
              inc.incident_type AS open_inc_type,
              inc.status AS open_inc_status,
              inc.description AS open_inc_description,
              inc.created_at AS open_inc_created_at
         FROM public.students s
         LEFT JOIN LATERAL (
           SELECT c.name AS class_name,
                  sec.name AS section_name
             FROM public.class_enrollments ce
             LEFT JOIN public.sections sec ON sec.id = ce.section_id
             LEFT JOIN public.classes c ON c.id = sec.class_id
             LEFT JOIN public.academic_years ay ON ay.id = ce.academic_year_id
            WHERE ce.tenant_id = $1
              AND ce.student_id = s.id
            ORDER BY COALESCE(ay.is_current, false) DESC, ce.enrolled_at DESC NULLS LAST
            LIMIT 1
         ) enr ON true
         LEFT JOIN LATERAL (
           SELECT sic.id,
                  sic.card_serial,
                  sic.card_version,
                  sic.status,
                  sic.expires_at,
                  sic.revocation_reason
             FROM public.student_id_cards sic
            WHERE sic.tenant_id = $1
              AND sic.student_id = s.id
              AND ($3::text IS NULL OR LOWER(sic.card_serial) = LOWER($3))
            ORDER BY
              CASE WHEN LOWER(sic.card_serial) = LOWER($2) THEN 0 ELSE 1 END ASC,
              sic.card_version DESC,
              sic.issued_at DESC
            LIMIT 1
         ) card ON true
         LEFT JOIN LATERAL (
           SELECT i.id, i.incident_type, i.status, i.description, i.created_at
             FROM public.student_id_card_incidents i
            WHERE i.tenant_id = $1
              AND i.student_id = s.id
              AND i.status IN ('open', 'acknowledged')
              AND i.incident_type IN ('lost_report', 'stolen_report')
            ORDER BY i.created_at DESC
            LIMIT 1
         ) inc ON true
        WHERE s.tenant_id = $1
          AND (
            LOWER(s.admission_number) = LOWER($2)
            OR EXISTS (
              SELECT 1
                FROM public.student_id_cards sic_match
               WHERE sic_match.tenant_id = $1
                 AND sic_match.student_id = s.id
                 AND LOWER(sic_match.card_serial) = LOWER($2)
            )
          )
        LIMIT 1`,
      [tenantId, admissionOrSerial, cardSerial],
    );

    const nowIso = new Date().toISOString();

    if (lookupRes.rows.length === 0) {
      await pool.query(
        `INSERT INTO public.student_id_card_access_logs (
           tenant_id, scanned_identifier, card_serial, facility_name, decision, flag_reason, scanned_by
         )
         VALUES ($1, $2, $3, $4, 'flagged', $5, $6)`,
        [
          tenantId,
          rawIdentifier,
          cardSerial,
          facilityName,
          'Unrecognized student ID or unregistered card serial.',
          actorId,
        ],
      );
      revalidatePath(`/${tenantSlug}/admin/students/card-security`);
      revalidatePath(`/${tenantSlug}/admin/security`);
      return {
        success: true,
        scan: {
          decision: 'flagged',
          flagCode: 'not_found',
          headline: 'FLAGGED — UNRECOGNIZED ID CARD',
          reason: `No student or registered card matches "${admissionOrSerial}". Deny entry and escalate to Registry.`,
          facilityName,
          scannedAt: nowIso,
          student: null,
          openIncident: null,
        },
      };
    }

    const r = lookupRes.rows[0];
    const studentId = String(r.student_id);
    const fullName = String(r.full_name || 'Student').trim() || 'Student';
    const admissionNumber = String(r.admission_number || '—');
    const matchedCardId = r.card_id ? String(r.card_id) : null;
    const matchedSerial = r.card_serial ? String(r.card_serial) : cardSerial;
    const expiresAt = toDateOnly(r.card_expires_at);
    const studentActive = Boolean(r.is_active);
    const effCardStatus: StudentIdCardStatus | 'unissued' = matchedCardId
      ? computeEffectiveCardStatus(r.card_status_raw, expiresAt)
      : 'unissued';

    let decision: 'granted' | 'flagged' = 'granted';
    let flagCode: IdCardAccessScanResult['flagCode'] = 'valid';
    let headline = 'ACCESS GRANTED — VALID STUDENT ID';
    let reason = `Verified active identity at ${facilityName}.`;

    if (!studentActive) {
      decision = 'flagged';
      flagCode = 'inactive';
      headline = 'FLAGGED — STUDENT ENROLLMENT INACTIVE';
      reason = 'Student record is inactive, suspended, or withdrawn.';
    } else if (cardSerial && !matchedCardId) {
      decision = 'flagged';
      flagCode = 'unrecognized_card';
      headline = 'FLAGGED — UNREGISTERED CARD SERIAL';
      reason = `Presented serial ${cardSerial} is not issued in the school registry (possible counterfeit card).`;
    } else if (r.open_inc_id && effCardStatus !== 'active') {
      decision = 'flagged';
      flagCode = 'reported_missing';
      headline = 'FLAGGED — REPORTED LOST / STOLEN ID CARD';
      reason = `Card ${matchedSerial || admissionNumber} was reported ${r.open_inc_type === 'stolen_report' ? 'stolen' : 'lost'}. Hold card and notify security desk.`;
    } else if (effCardStatus === 'revoked') {
      decision = 'flagged';
      flagCode = 'revoked';
      headline = 'FLAGGED — REVOKED ID CARD';
      reason = r.card_revocation_reason
        ? `Card ${matchedSerial} is revoked (${String(r.card_revocation_reason)}). Confiscate card and refer student to Registry.`
        : `Card ${matchedSerial} has been revoked and is invalid for campus access.`;
    } else if (r.open_inc_id) {
      decision = 'flagged';
      flagCode = 'reported_missing';
      headline = 'FLAGGED — MISSING CARD COMPLAINT ON FILE';
      reason = `Student has an open ${r.open_inc_type === 'stolen_report' ? 'stolen' : 'missing'} ID report. Verify identity manually.`;
    } else if (effCardStatus === 'reissued') {
      decision = 'flagged';
      flagCode = 'reissued';
      headline = 'FLAGGED — SUPERSEDED OLD CARD';
      reason = `Card ${matchedSerial} was replaced by a newer version. Old card must be deactivated/collected.`;
    } else if (effCardStatus === 'expired') {
      decision = 'flagged';
      flagCode = 'expired';
      headline = 'FLAGGED — EXPIRED ID CARD';
      reason = `Card ${matchedSerial} expired on ${expiresAt}. Direct student to renew ID card.`;
    }

    await pool.query(
      `INSERT INTO public.student_id_card_access_logs (
         tenant_id, student_id, card_id, scanned_identifier, card_serial, facility_name, decision, flag_reason, scanned_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        tenantId,
        studentId,
        matchedCardId,
        rawIdentifier,
        matchedSerial,
        facilityName,
        decision,
        decision === 'flagged' ? reason : null,
        actorId,
      ],
    );

    if (decision === 'flagged') {
      await pool.query(
        `INSERT INTO public.student_id_card_incidents (
           tenant_id, student_id, card_id, card_serial, incident_type, status,
           facility_name, reported_by, reported_by_role, reporter_name, description, auto_revoked
         )
         VALUES ($1, $2, $3, $4, 'flagged_access_attempt', 'open', $5, $6, 'gate_checkpoint', $7, $8, false)`,
        [
          tenantId,
          studentId,
          matchedCardId,
          matchedSerial,
          facilityName,
          actorId,
          authorization.user.fullName || 'Campus Checkpoint',
          `${headline}: ${reason}`,
        ],
      );
      await pool.query(
        `INSERT INTO public.audit_logs (actor_id, tenant_id, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, $3, 'student_id_card', $4, $5::jsonb)`,
        [
          actorId,
          tenantId,
          CARD_FLAGGED_SCAN_AUDIT_ACTION,
          studentId,
          JSON.stringify({
            admissionNumber,
            cardSerial: matchedSerial,
            facilityName,
            flagCode,
            reason,
          }),
        ],
      ).catch(() => {});
    }

    revalidatePath(`/${tenantSlug}/admin/students/card-security`);
    revalidatePath(`/${tenantSlug}/admin/security`);

    return {
      success: true,
      scan: {
        decision,
        flagCode,
        headline,
        reason,
        facilityName,
        scannedAt: nowIso,
        student: {
          id: studentId,
          fullName,
          admissionNumber,
          className: r.class_name ? String(r.class_name) : null,
          sectionName: r.section_name ? String(r.section_name) : null,
          avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
          cardSerial: matchedSerial,
          cardVersion: r.card_version ? Number(r.card_version) : null,
          cardStatus: effCardStatus,
        },
        openIncident: r.open_inc_id
          ? {
              id: String(r.open_inc_id),
              studentId,
              studentName: fullName,
              admissionNumber,
              className: r.class_name ? String(r.class_name) : null,
              cardId: matchedCardId,
              cardSerial: matchedSerial,
              incidentType: String(r.open_inc_type || 'lost_report') as IdCardIncidentType,
              status: String(r.open_inc_status || 'open') as IdCardIncidentStatus,
              facilityName,
              reporterName: null,
              reportedByRole: null,
              description: String(r.open_inc_description || ''),
              autoRevoked: true,
              resolutionNotes: null,
              resolvedAt: null,
              createdAt: toIsoString(r.open_inc_created_at),
            }
          : null,
      },
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Unable to complete ID checkpoint scan.',
    };
  }
}

export async function getCardSecurityWorkspaceAction(
  tenantSlug: string,
): Promise<{
  success: boolean;
  incidents: IdCardIncidentRecord[];
  accessLogs: IdCardAccessLogRecord[];
  stats: {
    openComplaints: number;
    flaggedAttempts: number;
    revokedCards: number;
    totalScansToday: number;
  };
  message?: string;
}> {
  const emptyStats = { openComplaints: 0, flaggedAttempts: 0, revokedCards: 0, totalScansToday: 0 };
  const authorization = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, incidents: [], accessLogs: [], stats: emptyStats, message: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const pool = getPgPool();
  if (!pool) {
    return { success: false, incidents: [], accessLogs: [], stats: emptyStats, message: 'Database unavailable.' };
  }

  try {
    await ensureIncidentAndAccessTables(pool);

    const [incRes, logRes, revokedRes] = await Promise.all([
      pool.query(
        `SELECT i.*,
                TRIM(COALESCE(s.first_name, '') || ' ' || COALESCE(s.last_name, '')) AS student_name,
                s.admission_number,
                enr.class_name
           FROM public.student_id_card_incidents i
           JOIN public.students s ON s.id = i.student_id AND s.tenant_id = i.tenant_id
           LEFT JOIN LATERAL (
             SELECT c.name AS class_name
               FROM public.class_enrollments ce
               LEFT JOIN public.sections sec ON sec.id = ce.section_id
               LEFT JOIN public.classes c ON c.id = sec.class_id
              WHERE ce.tenant_id = $1 AND ce.student_id = s.id
              ORDER BY ce.enrolled_at DESC NULLS LAST
              LIMIT 1
           ) enr ON true
          WHERE i.tenant_id = $1
          ORDER BY
            CASE WHEN i.status IN ('open', 'acknowledged') THEN 0 ELSE 1 END ASC,
            i.created_at DESC
          LIMIT 80`,
        [tenantId],
      ),
      pool.query(
        `SELECT l.*,
                TRIM(COALESCE(s.first_name, '') || ' ' || COALESCE(s.last_name, '')) AS student_name,
                s.admission_number
           FROM public.student_id_card_access_logs l
           LEFT JOIN public.students s ON s.id = l.student_id AND s.tenant_id = l.tenant_id
          WHERE l.tenant_id = $1
          ORDER BY l.created_at DESC
          LIMIT 60`,
        [tenantId],
      ),
      pool.query(
        `SELECT COUNT(*)::int AS cnt
           FROM public.student_id_cards
          WHERE tenant_id = $1
            AND status = 'revoked'`,
        [tenantId],
      ),
    ]);

    const incidents = incRes.rows.map((r) => mapIncidentRow(r as Record<string, unknown>));
    const accessLogs: IdCardAccessLogRecord[] = logRes.rows.map((r) => ({
      id: String(r.id),
      studentId: r.student_id ? String(r.student_id) : null,
      studentName: r.student_name ? String(r.student_name).trim() || null : null,
      admissionNumber: r.admission_number ? String(r.admission_number) : null,
      scannedIdentifier: String(r.scanned_identifier || ''),
      cardSerial: r.card_serial ? String(r.card_serial) : null,
      facilityName: String(r.facility_name || ''),
      decision: r.decision === 'flagged' ? 'flagged' : 'granted',
      flagReason: r.flag_reason ? String(r.flag_reason) : null,
      createdAt: toIsoString(r.created_at),
    }));

    const todayStr = new Date().toISOString().slice(0, 10);
    const openComplaints = incidents.filter(
      (i) =>
        (i.status === 'open' || i.status === 'acknowledged') &&
        i.incidentType !== 'flagged_access_attempt',
    ).length;
    const flaggedAttempts = incidents.filter(
      (i) =>
        (i.status === 'open' || i.status === 'acknowledged') &&
        i.incidentType === 'flagged_access_attempt',
    ).length;
    const totalScansToday = accessLogs.filter((l) => l.createdAt.slice(0, 10) === todayStr).length;
    const revokedCards = Number(revokedRes.rows[0]?.cnt || 0);

    return {
      success: true,
      incidents,
      accessLogs,
      stats: { openComplaints, flaggedAttempts, revokedCards, totalScansToday },
    };
  } catch (err) {
    return {
      success: false,
      incidents: [],
      accessLogs: [],
      stats: emptyStats,
      message: err instanceof Error ? err.message : 'Unable to load card security workspace.',
    };
  }
}

export async function resolveIdCardIncidentAction(
  tenantSlug: string,
  input: {
    incidentId: string;
    status: 'acknowledged' | 'reissued' | 'resolved' | 'dismissed';
    resolutionNotes?: string | null;
  },
): Promise<{ success: boolean; message: string }> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const incidentId = String(input.incidentId || '').trim();
  if (!UUID_RE.test(incidentId)) {
    return { success: false, message: 'Invalid incident identifier.' };
  }

  const nextStatus =
    input.status === 'acknowledged' ||
    input.status === 'reissued' ||
    input.status === 'dismissed'
      ? input.status
      : 'resolved';
  const notes = input.resolutionNotes ? String(input.resolutionNotes).trim().slice(0, 300) : null;

  const pool = getPgPool();
  if (!pool) return { success: false, message: 'Database unavailable.' };

  try {
    await ensureIncidentAndAccessTables(pool);
    const upd = await pool.query(
      `UPDATE public.student_id_card_incidents
          SET status = $3,
              resolution_notes = COALESCE($4, resolution_notes),
              resolved_by = CASE WHEN $3 IN ('reissued', 'resolved', 'dismissed') THEN $5::uuid ELSE resolved_by END,
              resolved_at = CASE WHEN $3 IN ('reissued', 'resolved', 'dismissed') THEN now() ELSE resolved_at END,
              updated_at = now()
        WHERE id = $1
          AND tenant_id = $2
        RETURNING id`,
      [incidentId, authorization.target.tenantId, nextStatus, notes, authorization.user.id],
    );
    if (upd.rows.length === 0) {
      return { success: false, message: 'Incident not found in this school.' };
    }

    revalidatePath(`/${tenantSlug}/admin/students/card-security`);
    revalidatePath(`/${tenantSlug}/admin/security`);
    revalidatePath(`/${tenantSlug}/student`);
    revalidatePath(`/${tenantSlug}/verify`);
    return { success: true, message: `Updated incident status to ${nextStatus}.` };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Failed to update incident status.',
    };
  }
}
