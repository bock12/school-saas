'use server';

import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import type { Pool } from 'pg';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createClient } from '@/lib/supabase/server';
import { resolvePrincipalSignatureForTenant } from '@/lib/actions/officer-signatures';
import {
  FACILITY_CHECKPOINT_NAMES,
  STAFF_CARD_REVOCATION_REASONS,
  buildDefaultStaffIdCardConfig,
  normalizeStaffIdCardConfig,
  type StaffIdCardAccessLogRecord,
  type StaffIdCardAccessScanResult,
  type StaffIdCardCategory,
  type StaffIdCardConfig,
  type StaffIdCardIncidentRecord,
  type StaffIdCardIncidentStatus,
  type StaffIdCardIncidentType,
  type StaffIdCardIssuanceRecord,
  type StaffIdCardOrientation,
  type StaffIdCardSchoolInfo,
  type StaffIdCardSource,
  type StaffIdCardStatus,
  type StaffIdCardSummary,
} from '@/lib/types/staff-id-card';

const STAFF_ID_CARD_AUDIT_ACTION = 'staff_id_card_config';
const STAFF_CARD_ISSUED_AUDIT_ACTION = 'staff_id_card_issued';
const STAFF_CARD_REISSUED_AUDIT_ACTION = 'staff_id_card_reissued';
const STAFF_CARD_REVOKED_AUDIT_ACTION = 'staff_id_card_revoked';
const STAFF_CARD_BULK_ISSUED_AUDIT_ACTION = 'staff_id_cards_bulk_issued';
const STAFF_CARD_MISSING_REPORTED_AUDIT_ACTION = 'staff_id_card_missing_reported';
const STAFF_CARD_FLAGGED_SCAN_AUDIT_ACTION = 'staff_id_card_flagged_scan';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_ID_LENGTH = 3;
const MAX_ID_LENGTH = 64;

let staffTablesEnsured = false;
let staffTablesPromise: Promise<void> | null = null;

async function ensureStaffIdCardTables(pool: Pool): Promise<void> {
  if (staffTablesEnsured) return;
  if (!staffTablesPromise) {
    staffTablesPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.staff_id_cards (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          staff_source TEXT NOT NULL CHECK (staff_source IN ('teacher', 'profile')),
          staff_record_id UUID NOT NULL,
          employee_id TEXT,
          card_serial TEXT NOT NULL,
          card_version INTEGER NOT NULL DEFAULT 1,
          orientation TEXT NOT NULL DEFAULT 'landscape' CHECK (orientation IN ('portrait', 'landscape')),
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reissued', 'revoked', 'expired')),
          issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          expires_at DATE,
          revoked_at TIMESTAMPTZ,
          revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          revocation_reason TEXT,
          replaces_card_id UUID REFERENCES public.staff_id_cards(id) ON DELETE SET NULL,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_id_cards_tenant_serial
          ON public.staff_id_cards (tenant_id, card_serial);
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_id_cards_tenant_staff
          ON public.staff_id_cards (tenant_id, staff_record_id, card_version DESC);
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_id_cards_one_active_per_staff
          ON public.staff_id_cards (tenant_id, staff_record_id)
          WHERE status = 'active';
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.staff_id_card_incidents (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          staff_source TEXT NOT NULL CHECK (staff_source IN ('teacher', 'profile')),
          staff_record_id UUID NOT NULL,
          card_id UUID REFERENCES public.staff_id_cards(id) ON DELETE SET NULL,
          card_serial TEXT,
          incident_type TEXT NOT NULL CHECK (
            incident_type IN ('lost_report', 'stolen_report', 'damaged_report', 'flagged_access_attempt')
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
        CREATE INDEX IF NOT EXISTS idx_staff_id_card_incidents_tenant_status
          ON public.staff_id_card_incidents (tenant_id, status, created_at DESC);
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.staff_id_card_access_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          staff_source TEXT CHECK (staff_source IN ('teacher', 'profile')),
          staff_record_id UUID,
          card_id UUID REFERENCES public.staff_id_cards(id) ON DELETE SET NULL,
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
        CREATE INDEX IF NOT EXISTS idx_staff_id_card_access_logs_tenant
          ON public.staff_id_card_access_logs (tenant_id, created_at DESC);
      `);
      staffTablesEnsured = true;
    })().catch((err) => {
      staffTablesPromise = null;
      throw err;
    });
  }
  await staffTablesPromise;
}

async function authorizeStaffIdRead(tenantSlug: string) {
  const dirAuth = await authorizeServerAction({
    permission: 'staff.directory.view',
    requestedTenantSlug: tenantSlug,
  });
  if (dirAuth.ok) return dirAuth;
  return authorizeServerAction({
    permission: 'staff.accounts.manage',
    requestedTenantSlug: tenantSlug,
  });
}

async function authorizeStaffIdManage(tenantSlug: string) {
  const accAuth = await authorizeServerAction({
    permission: 'staff.accounts.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (accAuth.ok) return accAuth;
  return authorizeServerAction({
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  });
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

function normalizeStatus(raw: unknown): StaffIdCardStatus {
  if (raw === 'reissued' || raw === 'revoked' || raw === 'expired') return raw;
  return 'active';
}

function computeEffectiveCardStatus(
  statusRaw: unknown,
  expiresAt: string | null,
): StaffIdCardStatus {
  const base = normalizeStatus(statusRaw);
  if (base === 'active' && expiresAt) {
    const today = new Date().toISOString().slice(0, 10);
    if (expiresAt < today) return 'expired';
  }
  return base;
}

function formatStaffCardSerial(version: number, year = new Date().getFullYear()): string {
  const rand = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  return `STF-${year}-${rand}-V${version}`;
}

function revalidateStaffIdCardPaths(tenantSlug: string) {
  revalidatePath(`/${tenantSlug}/admin/staff/id-cards`);
  revalidatePath(`/${tenantSlug}/admin/staff/employees`);
  revalidatePath(`/${tenantSlug}/admin/staff/teachers`);
  revalidatePath(`/${tenantSlug}/admin/staff/non-teaching`);
  revalidatePath(`/${tenantSlug}/admin/staff/bulk`);
  revalidatePath(`/${tenantSlug}/admin/security`);
  revalidatePath(`/${tenantSlug}/verify`);
}

function mapSummaryRow(row: Record<string, unknown>): StaffIdCardSummary {
  const expiresAt = toDateOnly(row.expires_at);
  return {
    cardId: String(row.id),
    cardSerial: String(row.card_serial),
    cardVersion: Number(row.card_version || 1),
    orientation: row.orientation === 'portrait' ? 'portrait' : 'landscape',
    status: normalizeStatus(row.status),
    effectiveStatus: computeEffectiveCardStatus(row.status, expiresAt),
    issuedAt: toIsoString(row.issued_at),
    expiresAt,
    revokedAt: row.revoked_at ? toIsoString(row.revoked_at) : null,
    revocationReason: row.revocation_reason ? String(row.revocation_reason) : null,
  };
}

function mapIssuanceRow(row: Record<string, unknown>): StaffIdCardIssuanceRecord {
  const expiresAt = toDateOnly(row.expires_at);
  return {
    id: String(row.id),
    staffSource: row.staff_source === 'profile' ? 'profile' : 'teacher',
    staffRecordId: String(row.staff_record_id),
    employeeId: row.employee_id ? String(row.employee_id) : null,
    cardSerial: String(row.card_serial),
    cardVersion: Number(row.card_version || 1),
    orientation: row.orientation === 'portrait' ? 'portrait' : 'landscape',
    status: normalizeStatus(row.status),
    effectiveStatus: computeEffectiveCardStatus(row.status, expiresAt),
    issuedAt: toIsoString(row.issued_at),
    expiresAt,
    revokedAt: row.revoked_at ? toIsoString(row.revoked_at) : null,
    revocationReason: row.revocation_reason ? String(row.revocation_reason) : null,
    replacesCardId: row.replaces_card_id ? String(row.replaces_card_id) : null,
    issuedByName: row.issued_by_name ? String(row.issued_by_name) : null,
    revokedByName: row.revoked_by_name ? String(row.revoked_by_name) : null,
    notes: row.notes ? String(row.notes) : null,
  };
}

function mapIncidentRow(r: Record<string, unknown>): StaffIdCardIncidentRecord {
  const typeRaw = String(r.incident_type || 'lost_report');
  const incidentType: StaffIdCardIncidentType =
    typeRaw === 'stolen_report' ||
    typeRaw === 'damaged_report' ||
    typeRaw === 'flagged_access_attempt'
      ? typeRaw
      : 'lost_report';
  const statusRaw = String(r.status || 'open');
  const status: StaffIdCardIncidentStatus =
    statusRaw === 'acknowledged' ||
    statusRaw === 'reissued' ||
    statusRaw === 'resolved' ||
    statusRaw === 'dismissed'
      ? statusRaw
      : 'open';

  return {
    id: String(r.id),
    staffSource: r.staff_source === 'profile' ? 'profile' : 'teacher',
    staffRecordId: String(r.staff_record_id),
    staffName: String(r.staff_name || 'Staff Member').trim() || 'Staff Member',
    employeeId: String(r.employee_id || '—'),
    department: r.department ? String(r.department) : null,
    position: r.position ? String(r.position) : null,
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

export async function readStaffIdCardConfigByTenantId(
  tenantId: string,
  school?: Partial<StaffIdCardSchoolInfo> | null,
  academicYear?: string | null,
): Promise<StaffIdCardConfig> {
  const fallback = buildDefaultStaffIdCardConfig(school, academicYear);
  if (!tenantId || !UUID_RE.test(tenantId)) return fallback;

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
        [tenantId, STAFF_ID_CARD_AUDIT_ACTION],
      ),
      resolvePrincipalSignatureForTenant(tenantId),
    ]);
    const row = cfgRes.rows[0];
    const baseConfig = row?.metadata
      ? normalizeStaffIdCardConfig(row.metadata, fallback)
      : fallback;
    if (!baseConfig.updatedAt && row?.created_at) {
      baseConfig.updatedAt = toIsoString(row.created_at);
    }
    if (sigMeta) {
      if (!baseConfig.authorizedSignatureUrl && sigMeta.signatureDataUrl) {
        baseConfig.authorizedSignatureUrl = sigMeta.signatureDataUrl;
      }
      if ((!row?.metadata || !baseConfig.authorizedByName) && sigMeta.officerName) {
        baseConfig.authorizedByName = sigMeta.officerName;
      }
    }
    return baseConfig;
  } catch {
    return fallback;
  }
}

export async function getStaffIdCardConfigAction(
  tenantSlug: string,
): Promise<{
  success: boolean;
  config?: StaffIdCardConfig;
  school?: StaffIdCardSchoolInfo;
  error?: string;
}> {
  const authorization = await authorizeStaffIdRead(tenantSlug);
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const pool = getPgPool();
  if (!pool || !tenantId) {
    return { success: false, error: 'Database unavailable.' };
  }

  try {
    const [tenantRes, ayRes] = await Promise.all([
      pool.query(
        `SELECT name, slug, logo_url, primary_color, secondary_color,
                contact_email, contact_phone, domain, address, city, country
           FROM public.tenants
          WHERE id = $1
          LIMIT 1`,
        [tenantId],
      ),
      pool.query(
        `SELECT name FROM public.academic_years
          WHERE tenant_id = $1 AND is_current = true
          LIMIT 1`,
        [tenantId],
      ),
    ]);

    const t = tenantRes.rows[0];
    if (!t) return { success: false, error: 'School not found.' };

    const school: StaffIdCardSchoolInfo = {
      name: String(t.name || tenantSlug),
      slug: String(t.slug || tenantSlug),
      logoUrl: t.logo_url ? String(t.logo_url) : null,
      primaryColor: t.primary_color ? String(t.primary_color) : null,
      secondaryColor: t.secondary_color ? String(t.secondary_color) : null,
      contactEmail: t.contact_email ? String(t.contact_email) : null,
      contactPhone: t.contact_phone ? String(t.contact_phone) : null,
      domain: t.domain ? String(t.domain) : null,
      address: t.address ? String(t.address) : null,
      city: t.city ? String(t.city) : null,
      country: t.country ? String(t.country) : null,
    };

    const academicYear = ayRes.rows[0]?.name ? String(ayRes.rows[0].name) : null;
    const config = await readStaffIdCardConfigByTenantId(tenantId, school, academicYear);
    return { success: true, config, school };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to load staff ID card settings.',
    };
  }
}

export async function saveStaffIdCardConfigAction(
  tenantSlug: string,
  nextConfig: Partial<StaffIdCardConfig>,
): Promise<{ success: boolean; config?: StaffIdCardConfig; error?: string }> {
  const authorization = await authorizeStaffIdManage(tenantSlug);
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const pool = getPgPool();
  if (!pool || !tenantId) {
    return { success: false, error: 'Database unavailable.' };
  }

  try {
    const existing = await readStaffIdCardConfigByTenantId(tenantId);
    const merged = normalizeStaffIdCardConfig(nextConfig, existing);
    merged.updatedAt = new Date().toISOString();

    await pool.query(
      `INSERT INTO public.audit_logs (tenant_id, actor_id, action, entity_type, metadata)
       VALUES ($1, $2, $3, 'staff_id_card', $4::jsonb)`,
      [tenantId, authorization.user.id, STAFF_ID_CARD_AUDIT_ACTION, JSON.stringify(merged)],
    );

    revalidateStaffIdCardPaths(tenantSlug);
    return { success: true, config: merged };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save staff ID card settings.',
    };
  }
}

export async function readStaffCardSummariesByTenantId(
  tenantId: string,
): Promise<Record<string, StaffIdCardSummary>> {
  if (!tenantId || !UUID_RE.test(tenantId)) return {};
  try {
    const pool = getPgPool();
    if (!pool) return {};
    await ensureStaffIdCardTables(pool);
    const res = await pool.query(
      `SELECT DISTINCT ON (staff_record_id)
              id, staff_record_id, card_serial, card_version, orientation,
              status, issued_at, expires_at, revoked_at, revocation_reason
         FROM public.staff_id_cards
        WHERE tenant_id = $1
        ORDER BY staff_record_id, card_version DESC, issued_at DESC`,
      [tenantId],
    );
    const out: Record<string, StaffIdCardSummary> = {};
    for (const row of res.rows) {
      out[String(row.staff_record_id)] = mapSummaryRow(row as Record<string, unknown>);
    }
    return out;
  } catch {
    return {};
  }
}

export async function getStaffIdCardSummariesAction(
  tenantSlug: string,
): Promise<{ success: boolean; summaries: Record<string, StaffIdCardSummary>; error?: string }> {
  const authorization = await authorizeStaffIdRead(tenantSlug);
  if (!authorization.ok) {
    return { success: false, summaries: {}, error: authorization.error };
  }
  const summaries = await readStaffCardSummariesByTenantId(authorization.target.tenantId);
  return { success: true, summaries };
}

export async function getStaffIdCardHistoryAction(
  tenantSlug: string,
  staffRecordId: string,
): Promise<{ success: boolean; cards: StaffIdCardIssuanceRecord[]; error?: string }> {
  const authorization = await authorizeStaffIdRead(tenantSlug);
  if (!authorization.ok) {
    return { success: false, cards: [], error: authorization.error };
  }
  if (!UUID_RE.test(staffRecordId)) {
    return { success: false, cards: [], error: 'Invalid staff record identifier.' };
  }
  const pool = getPgPool();
  if (!pool) return { success: false, cards: [], error: 'Database unavailable.' };

  try {
    await ensureStaffIdCardTables(pool);
    const res = await pool.query(
      `SELECT c.*,
              ib.full_name AS issued_by_name,
              rb.full_name AS revoked_by_name
         FROM public.staff_id_cards c
         LEFT JOIN public.profiles ib ON ib.id = c.issued_by
         LEFT JOIN public.profiles rb ON rb.id = c.revoked_by
        WHERE c.tenant_id = $1
          AND c.staff_record_id = $2
        ORDER BY c.card_version DESC, c.issued_at DESC`,
      [authorization.target.tenantId, staffRecordId],
    );
    return {
      success: true,
      cards: res.rows.map((r) => mapIssuanceRow(r as Record<string, unknown>)),
    };
  } catch (err) {
    return {
      success: false,
      cards: [],
      error: err instanceof Error ? err.message : 'Unable to load card history.',
    };
  }
}

export async function issueStaffIdCardAction(
  tenantSlug: string,
  input: {
    staffRecordId: string;
    staffSource: StaffIdCardSource;
    employeeId?: string | null;
    orientation?: StaffIdCardOrientation;
    expiresAt?: string | null;
    notes?: string | null;
  },
): Promise<{ success: boolean; card?: StaffIdCardIssuanceRecord; error?: string }> {
  const authorization = await authorizeStaffIdManage(tenantSlug);
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!UUID_RE.test(input.staffRecordId)) {
    return { success: false, error: 'Invalid staff record identifier.' };
  }
  const staffSource: StaffIdCardSource = input.staffSource === 'profile' ? 'profile' : 'teacher';
  const orientation: StaffIdCardOrientation =
    input.orientation === 'portrait' ? 'portrait' : 'landscape';
  const expiresAt =
    input.expiresAt && ISO_DATE_RE.test(input.expiresAt.trim())
      ? input.expiresAt.trim()
      : null;
  const notes = input.notes ? String(input.notes).trim().slice(0, 240) : null;
  const employeeId = input.employeeId ? String(input.employeeId).trim().slice(0, 48) : null;

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const client = await pool.connect();
  try {
    await ensureStaffIdCardTables(pool);
    await client.query('BEGIN');

    // Confirm staff member belongs to this tenant
    const verifyRes =
      staffSource === 'teacher'
        ? await client.query(
            `SELECT id, employee_id FROM public.teachers WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
            [input.staffRecordId, tenantId],
          )
        : await client.query(
            `SELECT id, staff_id AS employee_id FROM public.profiles WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
            [input.staffRecordId, tenantId],
          );

    if (verifyRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Staff member not found in this school.' };
    }

    const resolvedEmployeeId =
      employeeId ||
      (verifyRes.rows[0].employee_id ? String(verifyRes.rows[0].employee_id) : null);

    const latestRes = await client.query(
      `SELECT id, card_version, status
         FROM public.staff_id_cards
        WHERE tenant_id = $1 AND staff_record_id = $2
        ORDER BY card_version DESC
        LIMIT 1`,
      [tenantId, input.staffRecordId],
    );

    const previous = latestRes.rows[0] ?? null;
    const nextVersion = previous ? Number(previous.card_version || 1) + 1 : 1;
    const replacesCardId = previous ? String(previous.id) : null;

    if (previous && previous.status === 'active') {
      await client.query(
        `UPDATE public.staff_id_cards
            SET status = 'reissued',
                updated_at = now()
          WHERE id = $1 AND tenant_id = $2`,
        [previous.id, tenantId],
      );
    }

    const cardSerial = formatStaffCardSerial(nextVersion);
    const ins = await client.query(
      `INSERT INTO public.staff_id_cards (
         tenant_id, staff_source, staff_record_id, employee_id,
         card_serial, card_version, orientation, status,
         issued_by, expires_at, replaces_card_id, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8, $9, $10, $11)
       RETURNING *`,
      [
        tenantId,
        staffSource,
        input.staffRecordId,
        resolvedEmployeeId,
        cardSerial,
        nextVersion,
        orientation,
        authorization.user.id,
        expiresAt,
        replacesCardId,
        notes,
      ],
    );

    await client.query(
      `INSERT INTO public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, 'staff_id_card', $4, $5::jsonb)`,
      [
        tenantId,
        authorization.user.id,
        previous ? STAFF_CARD_REISSUED_AUDIT_ACTION : STAFF_CARD_ISSUED_AUDIT_ACTION,
        ins.rows[0].id,
        JSON.stringify({
          staff_source: staffSource,
          staff_record_id: input.staffRecordId,
          employee_id: resolvedEmployeeId,
          card_serial: cardSerial,
          card_version: nextVersion,
          replaces_card_id: replacesCardId,
          orientation,
          expires_at: expiresAt,
        }),
      ],
    );

    await client.query('COMMIT');
    revalidateStaffIdCardPaths(tenantSlug);

    return {
      success: true,
      card: mapIssuanceRow(ins.rows[0] as Record<string, unknown>),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to issue staff ID card.',
    };
  } finally {
    client.release();
  }
}

export async function bulkIssueStaffIdCardsAction(
  tenantSlug: string,
  input: {
    staff: Array<{ id: string; source: StaffIdCardSource; employeeId?: string | null }>;
    orientation?: StaffIdCardOrientation;
    expiresAt?: string | null;
    forceReissue?: boolean;
  },
): Promise<{
  success: boolean;
  issuedCount: number;
  skippedCount: number;
  cards: Record<string, StaffIdCardSummary>;
  error?: string;
}> {
  const authorization = await authorizeStaffIdManage(tenantSlug);
  if (!authorization.ok) {
    return { success: false, issuedCount: 0, skippedCount: 0, cards: {}, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const orientation: StaffIdCardOrientation =
    input.orientation === 'portrait' ? 'portrait' : 'landscape';
  const expiresAt =
    input.expiresAt && ISO_DATE_RE.test(input.expiresAt.trim())
      ? input.expiresAt.trim()
      : null;

  const validStaff = input.staff.filter((s) => UUID_RE.test(s.id)).slice(0, 300);
  if (validStaff.length === 0) {
    return { success: false, issuedCount: 0, skippedCount: 0, cards: {}, error: 'No staff selected.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, issuedCount: 0, skippedCount: 0, cards: {}, error: 'Database unavailable.' };
  }

  try {
    await ensureStaffIdCardTables(pool);
    const existing = await readStaffCardSummariesByTenantId(tenantId);
    let issuedCount = 0;
    let skippedCount = 0;
    const issuedMap: Record<string, StaffIdCardSummary> = {};

    for (const member of validStaff) {
      const current = existing[member.id];
      if (current && current.effectiveStatus === 'active' && !input.forceReissue) {
        skippedCount += 1;
        issuedMap[member.id] = current;
        continue;
      }

      const res = await issueStaffIdCardAction(tenantSlug, {
        staffRecordId: member.id,
        staffSource: member.source,
        employeeId: member.employeeId,
        orientation,
        expiresAt,
        notes: 'Batch staff ID issuance',
      });
      if (res.success && res.card) {
        issuedCount += 1;
        issuedMap[member.id] = {
          cardId: res.card.id,
          cardSerial: res.card.cardSerial,
          cardVersion: res.card.cardVersion,
          orientation: res.card.orientation,
          status: res.card.status,
          effectiveStatus: res.card.effectiveStatus,
          issuedAt: res.card.issuedAt,
          expiresAt: res.card.expiresAt,
          revokedAt: res.card.revokedAt,
          revocationReason: res.card.revocationReason,
        };
      } else {
        skippedCount += 1;
      }
    }

    await pool.query(
      `INSERT INTO public.audit_logs (tenant_id, actor_id, action, entity_type, metadata)
       VALUES ($1, $2, $3, 'staff_id_card', $4::jsonb)`,
      [
        tenantId,
        authorization.user.id,
        STAFF_CARD_BULK_ISSUED_AUDIT_ACTION,
        JSON.stringify({ issuedCount, skippedCount, orientation, expiresAt }),
      ],
    );

    revalidateStaffIdCardPaths(tenantSlug);
    return { success: true, issuedCount, skippedCount, cards: issuedMap };
  } catch (err) {
    return {
      success: false,
      issuedCount: 0,
      skippedCount: 0,
      cards: {},
      error: err instanceof Error ? err.message : 'Bulk issuance failed.',
    };
  }
}

export async function revokeStaffIdCardAction(
  tenantSlug: string,
  input: {
    cardId: string;
    reason: string;
    notes?: string | null;
  },
): Promise<{ success: boolean; card?: StaffIdCardIssuanceRecord; error?: string }> {
  const authorization = await authorizeStaffIdManage(tenantSlug);
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  if (!UUID_RE.test(input.cardId)) {
    return { success: false, error: 'Invalid card identifier.' };
  }
  const cleanReason =
    String(input.reason || STAFF_CARD_REVOCATION_REASONS[0]).trim().slice(0, 120) ||
    STAFF_CARD_REVOCATION_REASONS[0];
  const notes = input.notes ? String(input.notes).trim().slice(0, 240) : null;

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const client = await pool.connect();
  try {
    await ensureStaffIdCardTables(pool);
    await client.query('BEGIN');

    const upd = await client.query(
      `UPDATE public.staff_id_cards
          SET status = 'revoked',
              revoked_at = now(),
              revoked_by = $3,
              revocation_reason = $4,
              notes = COALESCE($5, notes),
              updated_at = now()
        WHERE id = $1
          AND tenant_id = $2
        RETURNING *`,
      [input.cardId, authorization.target.tenantId, authorization.user.id, cleanReason, notes],
    );

    if (upd.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Staff ID card not found in this school.' };
    }

    await client.query(
      `INSERT INTO public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, 'staff_id_card', $4, $5::jsonb)`,
      [
        authorization.target.tenantId,
        authorization.user.id,
        STAFF_CARD_REVOKED_AUDIT_ACTION,
        input.cardId,
        JSON.stringify({
          card_serial: upd.rows[0].card_serial,
          staff_record_id: upd.rows[0].staff_record_id,
          reason: cleanReason,
        }),
      ],
    );

    await client.query('COMMIT');
    revalidateStaffIdCardPaths(tenantSlug);
    return { success: true, card: mapIssuanceRow(upd.rows[0] as Record<string, unknown>) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to revoke staff ID card.',
    };
  } finally {
    client.release();
  }
}

export interface PublicStaffIdVerificationResult {
  active: boolean;
  card_status: 'valid' | 'revoked' | 'reissued' | 'expired' | 'inactive' | 'unissued';
  card_serial: string | null;
  card_version: number | null;
  issued_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
  open_incident_alert: string | null;
  full_name: string;
  employee_id: string;
  category: StaffIdCardCategory;
  position: string | null;
  department: string | null;
  school_name: string;
  school_logo_url: string | null;
  avatar_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
}

/**
 * Public, tenant-scoped Staff ID Card verification lookup.
 * Strictly zero PII: never exposes email, phone, address, salary, or emergency contacts.
 */
export async function verifyPublicStaffIdCard(
  tenantSlug: string,
  employeeIdOrSerial: string,
  cardSerial?: string | null,
): Promise<{
  success: boolean;
  found: boolean;
  result?: PublicStaffIdVerificationResult;
  error?: string;
}> {
  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  const needle = String(employeeIdOrSerial || '').trim();
  const cleanCard = String(cardSerial || '').trim().toUpperCase() || null;

  if (!cleanSlug || !/^[a-z0-9-]+$/.test(cleanSlug)) {
    return { success: false, found: false, error: 'Invalid school verification link.' };
  }
  if (needle.length < MIN_ID_LENGTH || needle.length > MAX_ID_LENGTH) {
    return {
      success: false,
      found: false,
      error: `Enter a valid Staff ID or Card Serial (${MIN_ID_LENGTH}–${MAX_ID_LENGTH} characters).`,
    };
  }

  try {
    const pool = getPgPool();
    if (!pool) {
      return { success: false, found: false, error: 'Verification service temporarily unavailable.' };
    }
    await ensureStaffIdCardTables(pool);

    // Search teachers first, then staff profiles
    const teacherRes = await pool.query(
      `SELECT 'teacher' AS staff_source,
              t.id AS staff_record_id,
              t.is_active,
              TRIM(COALESCE(t.first_name, '') || ' ' || COALESCE(t.last_name, '')) AS full_name,
              COALESCE(NULLIF(TRIM(t.employee_id), ''), 'EMP-' || UPPER(LEFT(t.id::text, 6))) AS employee_id,
              CASE WHEN LOWER(COALESCE(t.specialization, '')) LIKE 'support:%' THEN 'support' ELSE 'teaching' END AS category,
              COALESCE(NULLIF(TRIM(REGEXP_REPLACE(COALESCE(t.specialization, ''), '^support:\\s*', '', 'i')), ''), 'Faculty Member') AS position,
              d.name AS department,
              t.avatar_url,
              ten.name AS school_name,
              ten.logo_url AS school_logo_url,
              ten.primary_color,
              ten.secondary_color,
              card.card_serial,
              card.card_version,
              card.status AS card_status_raw,
              card.issued_at AS card_issued_at,
              card.expires_at AS card_expires_at,
              card.revoked_at AS card_revoked_at,
              card.revocation_reason AS card_revocation_reason,
              inc.incident_type AS open_incident_type
         FROM public.tenants ten
         JOIN public.teachers t ON t.tenant_id = ten.id
         LEFT JOIN public.departments d ON d.id = t.department_id AND d.tenant_id = ten.id
         LEFT JOIN LATERAL (
           SELECT sic.card_serial, sic.card_version, sic.status, sic.issued_at,
                  sic.expires_at, sic.revoked_at, sic.revocation_reason
             FROM public.staff_id_cards sic
            WHERE sic.tenant_id = ten.id
              AND sic.staff_record_id = t.id
              AND ($3::text IS NULL OR LOWER(sic.card_serial) = LOWER($3))
            ORDER BY CASE WHEN LOWER(sic.card_serial) = LOWER($2) THEN 0 ELSE 1 END ASC,
                     sic.card_version DESC, sic.issued_at DESC
            LIMIT 1
         ) card ON true
         LEFT JOIN LATERAL (
           SELECT i.incident_type
             FROM public.staff_id_card_incidents i
            WHERE i.tenant_id = ten.id
              AND i.staff_record_id = t.id
              AND i.status IN ('open', 'acknowledged')
              AND i.incident_type IN ('lost_report', 'stolen_report')
            ORDER BY i.created_at DESC
            LIMIT 1
         ) inc ON true
        WHERE LOWER(ten.slug) = $1
          AND (
            LOWER(COALESCE(t.employee_id, '')) = LOWER($2)
            OR LOWER('EMP-' || LEFT(t.id::text, 6)) = LOWER($2)
            OR EXISTS (
              SELECT 1 FROM public.staff_id_cards m
               WHERE m.tenant_id = ten.id AND m.staff_record_id = t.id
                 AND LOWER(m.card_serial) = LOWER($2)
            )
          )
        LIMIT 1`,
      [cleanSlug, needle, cleanCard],
    );

    let row = teacherRes.rows[0] ?? null;

    if (!row) {
      const profileRes = await pool.query(
        `SELECT 'profile' AS staff_source,
                p.id AS staff_record_id,
                COALESCE(p.is_active, true) AS is_active,
                TRIM(COALESCE(p.full_name, 'Staff Member')) AS full_name,
                COALESCE(NULLIF(TRIM(p.staff_id), ''), 'ADM-' || UPPER(LEFT(p.id::text, 6))) AS employee_id,
                CASE WHEN p.role = 'teacher' THEN 'teaching' ELSE 'support' END AS category,
                COALESCE(NULLIF(TRIM(p.job_title), ''), 'School Administrator') AS position,
                COALESCE(NULLIF(TRIM(p.department), ''), 'Administration') AS department,
                p.avatar_url,
                ten.name AS school_name,
                ten.logo_url AS school_logo_url,
                ten.primary_color,
                ten.secondary_color,
                card.card_serial,
                card.card_version,
                card.status AS card_status_raw,
                card.issued_at AS card_issued_at,
                card.expires_at AS card_expires_at,
                card.revoked_at AS card_revoked_at,
                card.revocation_reason AS card_revocation_reason,
                inc.incident_type AS open_incident_type
           FROM public.tenants ten
           JOIN public.profiles p ON p.tenant_id = ten.id
           LEFT JOIN LATERAL (
             SELECT sic.card_serial, sic.card_version, sic.status, sic.issued_at,
                    sic.expires_at, sic.revoked_at, sic.revocation_reason
               FROM public.staff_id_cards sic
              WHERE sic.tenant_id = ten.id
                AND sic.staff_record_id = p.id
                AND ($3::text IS NULL OR LOWER(sic.card_serial) = LOWER($3))
              ORDER BY CASE WHEN LOWER(sic.card_serial) = LOWER($2) THEN 0 ELSE 1 END ASC,
                       sic.card_version DESC, sic.issued_at DESC
              LIMIT 1
           ) card ON true
           LEFT JOIN LATERAL (
             SELECT i.incident_type
               FROM public.staff_id_card_incidents i
              WHERE i.tenant_id = ten.id
                AND i.staff_record_id = p.id
                AND i.status IN ('open', 'acknowledged')
                AND i.incident_type IN ('lost_report', 'stolen_report')
              ORDER BY i.created_at DESC
              LIMIT 1
           ) inc ON true
          WHERE LOWER(ten.slug) = $1
            AND p.role IN ('school_admin', 'org_admin', 'teacher')
            AND (
              LOWER(COALESCE(p.staff_id, '')) = LOWER($2)
              OR LOWER('ADM-' || LEFT(p.id::text, 6)) = LOWER($2)
              OR EXISTS (
                SELECT 1 FROM public.staff_id_cards m
                 WHERE m.tenant_id = ten.id AND m.staff_record_id = p.id
                   AND LOWER(m.card_serial) = LOWER($2)
              )
            )
          LIMIT 1`,
        [cleanSlug, needle, cleanCard],
      );
      row = profileRes.rows[0] ?? null;
    }

    if (!row) {
      return { success: true, found: false };
    }

    const activeFlag = Boolean(row.is_active);
    const matchedSerial = row.card_serial ? String(row.card_serial) : null;
    const expiresAt = toDateOnly(row.card_expires_at);
    const openIncidentType = row.open_incident_type ? String(row.open_incident_type) : null;
    const openIncidentAlert = openIncidentType
      ? openIncidentType === 'stolen_report'
        ? 'SECURITY ALERT: This staff ID card has an active STOLEN complaint on file.'
        : 'SECURITY ALERT: This staff ID card has an active MISSING / LOST complaint on file.'
      : null;

    let cardStatus: PublicStaffIdVerificationResult['card_status'] = 'unissued';
    let isVerifiedValid = false;

    if (!activeFlag) {
      cardStatus = 'inactive';
      isVerifiedValid = false;
    } else if (cleanCard && !matchedSerial) {
      cardStatus = 'unissued';
      isVerifiedValid = false;
    } else if (matchedSerial) {
      const eff = computeEffectiveCardStatus(row.card_status_raw, expiresAt);
      if (eff === 'revoked' || openIncidentAlert) {
        cardStatus = 'revoked';
        isVerifiedValid = false;
      } else if (eff === 'reissued') {
        cardStatus = 'reissued';
        isVerifiedValid = false;
      } else if (eff === 'expired') {
        cardStatus = 'expired';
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
        full_name: String(row.full_name || 'Staff Member').trim() || 'Staff Member',
        employee_id: String(row.employee_id),
        category: row.category === 'support' ? 'support' : 'teaching',
        position: row.position ? String(row.position) : null,
        department: row.department ? String(row.department) : null,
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
      error: 'Could not verify Staff ID right now. Please try again later.',
    };
  }
}

export async function reportMissingStaffIdCardAction(
  tenantSlug: string,
  input: {
    staffRecordId: string;
    staffSource: StaffIdCardSource;
    incidentType: 'lost_report' | 'stolen_report' | 'damaged_report';
    description: string;
    lastSeenLocation?: string | null;
  },
): Promise<{
  success: boolean;
  message: string;
  incident?: StaffIdCardIncidentRecord;
  autoRevokedCardSerial?: string | null;
}> {
  const description = String(input.description || '').trim().slice(0, 500);
  const lastSeen = input.lastSeenLocation ? String(input.lastSeenLocation).trim().slice(0, 120) : null;
  const incidentType: StaffIdCardIncidentType =
    input.incidentType === 'stolen_report' || input.incidentType === 'damaged_report'
      ? input.incidentType
      : 'lost_report';

  if (!UUID_RE.test(input.staffRecordId)) {
    return { success: false, message: 'Invalid staff identifier.' };
  }
  if (description.length < 5) {
    return { success: false, message: 'Provide brief details about what happened to the ID card.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { success: false, message: 'Authentication required.' };
  }

  const authorization = await authorizeStaffIdManage(tenantSlug);
  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const staffSource: StaffIdCardSource = input.staffSource === 'profile' ? 'profile' : 'teacher';
  const pool = getPgPool();
  if (!pool) return { success: false, message: 'Database unavailable.' };

  const client = await pool.connect();
  try {
    await ensureStaffIdCardTables(pool);
    await client.query('BEGIN');

    let autoRevokedCardSerial: string | null = null;
    let latestCardId: string | null = null;
    let latestCardSerial: string | null = null;

    const cardRes = await client.query(
      `SELECT id, card_serial, status
         FROM public.staff_id_cards
        WHERE tenant_id = $1 AND staff_record_id = $2
        ORDER BY card_version DESC, issued_at DESC
        LIMIT 1`,
      [tenantId, input.staffRecordId],
    );
    if (cardRes.rows[0]) {
      latestCardId = String(cardRes.rows[0].id);
      latestCardSerial = String(cardRes.rows[0].card_serial);
      if (
        cardRes.rows[0].status === 'active' &&
        (incidentType === 'lost_report' || incidentType === 'stolen_report')
      ) {
        const reason =
          incidentType === 'stolen_report'
            ? 'Auto-revoked: Reported Stolen'
            : 'Auto-revoked: Reported Missing / Lost';
        await client.query(
          `UPDATE public.staff_id_cards
              SET status = 'revoked',
                  revoked_at = now(),
                  revoked_by = $2,
                  revocation_reason = $3,
                  updated_at = now()
            WHERE id = $1`,
          [latestCardId, authorization.user.id, reason],
        );
        autoRevokedCardSerial = latestCardSerial;
      }
    }

    const ins = await client.query(
      `INSERT INTO public.staff_id_card_incidents (
         tenant_id, staff_source, staff_record_id, card_id, card_serial,
         incident_type, status, facility_name, reported_by, reported_by_role,
         reporter_name, description, auto_revoked
       ) VALUES ($1, $2, $3, $4, $5, $6, 'open', $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        tenantId,
        staffSource,
        input.staffRecordId,
        latestCardId,
        latestCardSerial,
        incidentType,
        lastSeen || 'Staff Registry',
        authorization.user.id,
        authorization.user.role,
        authorization.user.email || 'Admin',
        description,
        Boolean(autoRevokedCardSerial),
      ],
    );

    await client.query(
      `INSERT INTO public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, 'staff_id_card_incident', $4, $5::jsonb)`,
      [
        tenantId,
        authorization.user.id,
        STAFF_CARD_MISSING_REPORTED_AUDIT_ACTION,
        ins.rows[0].id,
        JSON.stringify({
          staff_source: staffSource,
          staff_record_id: input.staffRecordId,
          incident_type: incidentType,
          auto_revoked_serial: autoRevokedCardSerial,
        }),
      ],
    );

    await client.query('COMMIT');
    revalidateStaffIdCardPaths(tenantSlug);

    return {
      success: true,
      message: autoRevokedCardSerial
        ? `Complaint filed and active card ${autoRevokedCardSerial} has been automatically revoked.`
        : 'Staff ID complaint logged for follow-up.',
      incident: mapIncidentRow(ins.rows[0] as Record<string, unknown>),
      autoRevokedCardSerial,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Could not file staff ID complaint.',
    };
  } finally {
    client.release();
  }
}

function extractStaffScanTokens(rawInput: string): {
  employeeOrSerial: string;
  cardSerial: string | null;
} {
  const raw = String(rawInput || '').trim();
  if (/^https?:\/\//i.test(raw) || raw.includes('/verify?')) {
    try {
      const url = new URL(raw.startsWith('http') ? raw : `https://local.invalid${raw}`);
      const id = (url.searchParams.get('id') || '').trim();
      const card = (url.searchParams.get('card') || '').trim().toUpperCase() || null;
      return {
        employeeOrSerial: id || card || raw,
        cardSerial: card,
      };
    } catch {
      return { employeeOrSerial: raw, cardSerial: null };
    }
  }
  if (/^STF-\d{4}-/i.test(raw)) {
    return { employeeOrSerial: raw.toUpperCase(), cardSerial: raw.toUpperCase() };
  }
  return { employeeOrSerial: raw, cardSerial: null };
}

export async function scanStaffIdForFacilityAccessAction(
  tenantSlug: string,
  input: {
    identifier: string;
    facilityName: string;
  },
): Promise<{
  success: boolean;
  scan?: StaffIdCardAccessScanResult;
  message?: string;
}> {
  const authorization = await authorizeStaffIdRead(tenantSlug);
  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }

  const rawIdentifier = String(input.identifier || '').trim().slice(0, 300);
  if (rawIdentifier.length < MIN_ID_LENGTH) {
    return { success: false, message: 'Scan a QR code, staff card serial (STF-...), or employee ID.' };
  }

  const facilityName =
    String(input.facilityName || FACILITY_CHECKPOINT_NAMES[0]).trim().slice(0, 80) ||
    FACILITY_CHECKPOINT_NAMES[0];
  const { employeeOrSerial, cardSerial } = extractStaffScanTokens(rawIdentifier);

  const tenantId = authorization.target.tenantId;
  const pool = getPgPool();
  if (!pool) return { success: false, message: 'Database unavailable.' };

  try {
    await ensureStaffIdCardTables(pool);
    const verified = await verifyPublicStaffIdCard(tenantSlug, employeeOrSerial, cardSerial);
    const scannedAt = new Date().toISOString();

    if (!verified.success || !verified.found || !verified.result) {
      await pool.query(
        `INSERT INTO public.staff_id_card_access_logs (
           tenant_id, scanned_identifier, card_serial, facility_name,
           decision, flag_reason, scanned_by
         ) VALUES ($1, $2, $3, $4, 'flagged', 'Unrecognized staff ID or serial', $5)`,
        [tenantId, employeeOrSerial, cardSerial, facilityName, authorization.user.id],
      );
      return {
        success: true,
        scan: {
          decision: 'flagged',
          flagCode: 'not_found',
          headline: 'FLAGGED — Staff Record Not Found',
          reason: `No staff member or card matched "${employeeOrSerial}" in this school.`,
          facilityName,
          scannedAt,
          staff: null,
          openIncident: null,
        },
      };
    }

    const r = verified.result;
    // Resolve staffRecordId & source for audit logging
    const lookupRes = await pool.query(
      `SELECT 'teacher' AS src, id FROM public.teachers
        WHERE tenant_id = $1 AND (LOWER(COALESCE(employee_id, '')) = LOWER($2) OR LOWER('EMP-' || LEFT(id::text, 6)) = LOWER($2))
       UNION ALL
       SELECT 'profile' AS src, id FROM public.profiles
        WHERE tenant_id = $1 AND (LOWER(COALESCE(staff_id, '')) = LOWER($2) OR LOWER('ADM-' || LEFT(id::text, 6)) = LOWER($2))
       LIMIT 1`,
      [tenantId, r.employee_id],
    );
    const staffSource: StaffIdCardSource = lookupRes.rows[0]?.src === 'profile' ? 'profile' : 'teacher';
    const staffRecordId: string | null = lookupRes.rows[0]?.id ? String(lookupRes.rows[0].id) : null;

    const decision: 'granted' | 'flagged' = r.active ? 'granted' : 'flagged';
    const flagCode: StaffIdCardAccessScanResult['flagCode'] = r.active
      ? 'valid'
      : r.open_incident_alert
        ? 'reported_missing'
        : r.card_status === 'revoked'
          ? 'revoked'
          : r.card_status === 'reissued'
            ? 'reissued'
            : r.card_status === 'expired'
              ? 'expired'
              : r.card_status === 'inactive'
                ? 'inactive'
                : 'unrecognized_card';

    const reason = r.active
      ? `Valid active staff credential verified at ${facilityName}.`
      : r.open_incident_alert || r.revocation_reason || `Card status is ${r.card_status}.`;

    await pool.query(
      `INSERT INTO public.staff_id_card_access_logs (
         tenant_id, staff_source, staff_record_id, scanned_identifier,
         card_serial, facility_name, decision, flag_reason, scanned_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        tenantId,
        staffRecordId ? staffSource : null,
        staffRecordId,
        employeeOrSerial,
        r.card_serial,
        facilityName,
        decision,
        decision === 'flagged' ? reason : null,
        authorization.user.id,
      ],
    );

    if (decision === 'flagged' && staffRecordId) {
      await pool.query(
        `INSERT INTO public.staff_id_card_incidents (
           tenant_id, staff_source, staff_record_id, card_serial,
           incident_type, status, facility_name, reported_by,
           reported_by_role, reporter_name, description, auto_revoked
         ) VALUES ($1, $2, $3, $4, 'flagged_access_attempt', 'open', $5, $6, $7, $8, $9, false)`,
        [
          tenantId,
          staffSource,
          staffRecordId,
          r.card_serial,
          facilityName,
          authorization.user.id,
          authorization.user.role,
          authorization.user.email || 'Gate Officer',
          `Flagged staff ID scan at ${facilityName}: ${reason}`,
        ],
      );
      await pool.query(
        `INSERT INTO public.audit_logs (tenant_id, actor_id, action, entity_type, metadata)
         VALUES ($1, $2, $3, 'staff_id_card_access', $4::jsonb)`,
        [
          tenantId,
          authorization.user.id,
          STAFF_CARD_FLAGGED_SCAN_AUDIT_ACTION,
          JSON.stringify({ staffRecordId, staffSource, facilityName, cardSerial: r.card_serial, flagCode }),
        ],
      );
    }

    revalidateStaffIdCardPaths(tenantSlug);
    return {
      success: true,
      scan: {
        decision,
        flagCode,
        headline: r.active
          ? `ACCESS GRANTED — ${r.full_name}`
          : `FLAGGED — ${flagCode.replace(/_/g, ' ').toUpperCase()}`,
        reason,
        facilityName,
        scannedAt,
        staff: {
          id: staffRecordId || r.employee_id,
          source: staffSource,
          fullName: r.full_name,
          employeeId: r.employee_id,
          category: r.category,
          position: r.position || 'Staff Member',
          department: r.department || 'General',
          avatarUrl: r.avatar_url,
          cardSerial: r.card_serial,
          cardVersion: r.card_version,
          cardStatus:
            r.card_status === 'valid'
              ? 'active'
              : r.card_status === 'inactive' || r.card_status === 'unissued'
                ? null
                : r.card_status,
        },
        openIncident: null,
      },
    };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Unable to complete staff checkpoint scan.',
    };
  }
}

export async function getStaffCardSecurityWorkspaceAction(
  tenantSlug: string,
): Promise<{
  success: boolean;
  incidents: StaffIdCardIncidentRecord[];
  accessLogs: StaffIdCardAccessLogRecord[];
  stats: {
    openComplaints: number;
    flaggedAttempts: number;
    revokedCards: number;
    totalScansToday: number;
  };
  message?: string;
}> {
  const emptyStats = { openComplaints: 0, flaggedAttempts: 0, revokedCards: 0, totalScansToday: 0 };
  const authorization = await authorizeStaffIdRead(tenantSlug);
  if (!authorization.ok) {
    return { success: false, incidents: [], accessLogs: [], stats: emptyStats, message: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const pool = getPgPool();
  if (!pool) {
    return { success: false, incidents: [], accessLogs: [], stats: emptyStats, message: 'Database unavailable.' };
  }

  try {
    await ensureStaffIdCardTables(pool);
    const [incRes, logRes, revokedRes] = await Promise.all([
      pool.query(
        `SELECT i.*,
                CASE WHEN i.staff_source = 'teacher'
                  THEN TRIM(COALESCE(t.first_name, '') || ' ' || COALESCE(t.last_name, ''))
                  ELSE COALESCE(p.full_name, 'Staff Member')
                END AS staff_name,
                CASE WHEN i.staff_source = 'teacher'
                  THEN COALESCE(NULLIF(TRIM(t.employee_id), ''), 'EMP-' || UPPER(LEFT(i.staff_record_id::text, 6)))
                  ELSE COALESCE(NULLIF(TRIM(p.staff_id), ''), 'ADM-' || UPPER(LEFT(i.staff_record_id::text, 6)))
                END AS employee_id,
                CASE WHEN i.staff_source = 'teacher' THEN d.name ELSE p.department END AS department,
                CASE WHEN i.staff_source = 'teacher' THEN t.specialization ELSE p.job_title END AS position
           FROM public.staff_id_card_incidents i
           LEFT JOIN public.teachers t ON i.staff_source = 'teacher' AND t.id = i.staff_record_id AND t.tenant_id = i.tenant_id
           LEFT JOIN public.departments d ON d.id = t.department_id AND d.tenant_id = i.tenant_id
           LEFT JOIN public.profiles p ON i.staff_source = 'profile' AND p.id = i.staff_record_id AND p.tenant_id = i.tenant_id
          WHERE i.tenant_id = $1
          ORDER BY CASE WHEN i.status IN ('open', 'acknowledged') THEN 0 ELSE 1 END ASC, i.created_at DESC
          LIMIT 80`,
        [tenantId],
      ),
      pool.query(
        `SELECT l.*,
                CASE WHEN l.staff_source = 'teacher'
                  THEN TRIM(COALESCE(t.first_name, '') || ' ' || COALESCE(t.last_name, ''))
                  WHEN l.staff_source = 'profile'
                  THEN COALESCE(p.full_name, 'Staff Member')
                  ELSE NULL
                END AS staff_name,
                CASE WHEN l.staff_source = 'teacher'
                  THEN COALESCE(NULLIF(TRIM(t.employee_id), ''), 'EMP-' || UPPER(LEFT(l.staff_record_id::text, 6)))
                  WHEN l.staff_source = 'profile'
                  THEN COALESCE(NULLIF(TRIM(p.staff_id), ''), 'ADM-' || UPPER(LEFT(l.staff_record_id::text, 6)))
                  ELSE NULL
                END AS employee_id
           FROM public.staff_id_card_access_logs l
           LEFT JOIN public.teachers t ON l.staff_source = 'teacher' AND t.id = l.staff_record_id AND t.tenant_id = l.tenant_id
           LEFT JOIN public.profiles p ON l.staff_source = 'profile' AND p.id = l.staff_record_id AND p.tenant_id = l.tenant_id
          WHERE l.tenant_id = $1
          ORDER BY l.created_at DESC
          LIMIT 60`,
        [tenantId],
      ),
      pool.query(
        `SELECT COUNT(*)::int AS cnt FROM public.staff_id_cards WHERE tenant_id = $1 AND status = 'revoked'`,
        [tenantId],
      ),
    ]);

    const incidents = incRes.rows.map((r) => mapIncidentRow(r as Record<string, unknown>));
    const accessLogs: StaffIdCardAccessLogRecord[] = logRes.rows.map((r) => ({
      id: String(r.id),
      staffSource: r.staff_source === 'profile' ? 'profile' : r.staff_source === 'teacher' ? 'teacher' : null,
      staffRecordId: r.staff_record_id ? String(r.staff_record_id) : null,
      staffName: r.staff_name ? String(r.staff_name).trim() || null : null,
      employeeId: r.employee_id ? String(r.employee_id) : null,
      scannedIdentifier: String(r.scanned_identifier || ''),
      cardSerial: r.card_serial ? String(r.card_serial) : null,
      facilityName: String(r.facility_name || ''),
      decision: r.decision === 'flagged' ? 'flagged' : 'granted',
      flagReason: r.flag_reason ? String(r.flag_reason) : null,
      createdAt: toIsoString(r.created_at),
    }));

    const todayStr = new Date().toISOString().slice(0, 10);
    return {
      success: true,
      incidents,
      accessLogs,
      stats: {
        openComplaints: incidents.filter(
          (i) => (i.status === 'open' || i.status === 'acknowledged') && i.incidentType !== 'flagged_access_attempt',
        ).length,
        flaggedAttempts: incidents.filter(
          (i) => (i.status === 'open' || i.status === 'acknowledged') && i.incidentType === 'flagged_access_attempt',
        ).length,
        revokedCards: Number(revokedRes.rows[0]?.cnt || 0),
        totalScansToday: accessLogs.filter((l) => l.createdAt.slice(0, 10) === todayStr).length,
      },
    };
  } catch (err) {
    return {
      success: false,
      incidents: [],
      accessLogs: [],
      stats: emptyStats,
      message: err instanceof Error ? err.message : 'Unable to load staff card security workspace.',
    };
  }
}

export async function resolveStaffIdCardIncidentAction(
  tenantSlug: string,
  input: {
    incidentId: string;
    status: 'acknowledged' | 'reissued' | 'resolved' | 'dismissed';
    resolutionNotes?: string | null;
  },
): Promise<{ success: boolean; message: string }> {
  const authorization = await authorizeStaffIdManage(tenantSlug);
  if (!authorization.ok) {
    return { success: false, message: authorization.error };
  }
  if (!UUID_RE.test(input.incidentId)) {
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
    await ensureStaffIdCardTables(pool);
    const upd = await pool.query(
      `UPDATE public.staff_id_card_incidents
          SET status = $3,
              resolution_notes = COALESCE($4, resolution_notes),
              resolved_by = CASE WHEN $3 IN ('reissued', 'resolved', 'dismissed') THEN $5::uuid ELSE resolved_by END,
              resolved_at = CASE WHEN $3 IN ('reissued', 'resolved', 'dismissed') THEN now() ELSE resolved_at END,
              updated_at = now()
        WHERE id = $1 AND tenant_id = $2
        RETURNING id`,
      [input.incidentId, authorization.target.tenantId, nextStatus, notes, authorization.user.id],
    );
    if (upd.rows.length === 0) {
      return { success: false, message: 'Incident not found in this school.' };
    }
    revalidateStaffIdCardPaths(tenantSlug);
    return { success: true, message: `Updated incident status to ${nextStatus}.` };
  } catch (err) {
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Unable to update staff incident.',
    };
  }
}
