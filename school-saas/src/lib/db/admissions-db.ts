import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export type DbResult<T> = { data: T | null; error: string | null };
export type DbRow = Record<string, unknown>;

const APPLICANT_COLUMNS = new Set([
  'tenant_id',
  'first_name',
  'last_name',
  'dob',
  'gender',
  'blood_group',
  'nin',
  'email',
  'phone',
  'address',
  'city',
  'target_grade',
  'previous_school',
  'parent_name',
  'parent_phone',
  'parent_email',
  'parent_relation',
  'avatar_url',
  'documents',
  'stage',
  'status',
  'source',
  'rejection_reason',
  'docs_verified',
  'interview_date',
  'interview_location',
  'interview_score',
  'assessment_date',
  'assessment_location',
  'assessment_score',
  'assessment_details',
  'offer_accepted',
  'accepted_at',
  'parent_signature',
  'offer_expiration_date',
  'policy_agreements',
  'fee_breakdown',
  'payment_cleared',
  'receipt_number',
  'payment_method',
  'payment_receipt_url',
  'payment_phone',
  'transaction_id',
  'class_arm',
  'student_id_number',
  'student_username',
  'student_password_temp',
  'parent_username',
  'parent_password_temp',
  'account_provisioned',
  'student_password_changed',
  'parent_password_changed',
  'school_level',
  'target_stream',
  'stream_auto_placed',
  'stream_placed_at',
  'npse_aggregate',
  'bece_aggregate',
  'bece_subjects',
  'wassce_credits',
  'wassce_subjects',
]);

const STUDENT_COLUMNS = new Set([
  'tenant_id',
  'applicant_id',
  'admission_number',
  'first_name',
  'last_name',
  'date_of_birth',
  'gender',
  'email',
  'phone',
  'address',
  'guardian_name',
  'guardian_phone',
  'guardian_email',
  'guardian_relationship',
  'blood_group',
  'avatar_url',
  'is_active',
]);

const APPROVAL_REQUEST_COLUMNS = new Set([
  'tenant_id',
  'title',
  'description',
  'type',
  'priority',
  'status',
  'requester_id',
  'requester_name',
  'assignee_id',
  'current_stage',
  'notes',
  'due_at',
  'resolved_at',
  'resolved_by',
  'metadata',
]);

const JSONB_COLUMNS = new Set([
  'documents',
  'assessment_details',
  'policy_agreements',
  'fee_breakdown',
  'bece_subjects',
  'wassce_subjects',
  'bursary_settings',
  'metadata',
]);

const PUBLIC_LOOKUP_COLUMNS =
  'id, first_name, last_name, target_grade, stage, created_at, docs_verified, interview_score, assessment_score, npse_aggregate, parent_name, parent_email, parent_phone, phone, email, status, rejection_reason, documents, interview_date, interview_location, assessment_date, assessment_location, assessment_details, offer_accepted, accepted_at, parent_signature, offer_expiration_date, fee_breakdown, policy_agreements, payment_cleared, receipt_number, payment_method, payment_receipt_url, payment_phone, transaction_id, class_arm, student_id_number, student_username, parent_username, account_provisioned, student_password_changed, parent_password_changed, school_level, target_stream, stream_auto_placed, stream_placed_at, bece_aggregate, bece_subjects, wassce_credits, wassce_subjects, admission_letter_sent, admission_letter_sent_at';

export function serializeIso(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  return String(value);
}

export function serializeDateOnly(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().split('T')[0];
  }
  const str = String(value);
  return str.includes('T') ? str.split('T')[0] : str;
}

export function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function normalizeRow<T extends DbRow>(row: T | null | undefined): T | null {
  if (!row) return null;
  const out: DbRow = {};
  for (const [k, v] of Object.entries(row)) {
    if (v instanceof Date) {
      out[k] = k === 'dob' || k === 'date_of_birth' ? serializeDateOnly(v) : v.toISOString();
    } else if ((k === 'interview_score' || k === 'assessment_score' || k === 'bece_aggregate' || k === 'npse_aggregate' || k === 'wassce_credits') && v !== null && v !== undefined) {
      out[k] = toNumberOrNull(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

function normalizeRows<T extends DbRow>(rows: T[] | null | undefined): T[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => normalizeRow(r)!);
}

function encodePgParam(column: string, value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null) return null;
  if (JSONB_COLUMNS.has(column)) {
    return typeof value === 'string' ? value : JSON.stringify(value);
  }
  return value;
}

function extractEntries(payload: Record<string, unknown>, allowlist: Set<string>): Array<[string, unknown]> {
  const entries: Array<[string, unknown]> = [];
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    if (!allowlist.has(key)) {
      throw new Error(`Disallowed database column: ${key}`);
    }
    entries.push([key, value]);
  }
  return entries;
}

function getFallbackClient(fallback?: SupabaseClient): SupabaseClient {
  return fallback ?? createAdminClient();
}

function toErrorMessage(err: unknown, fallbackMsg: string): string {
  if (err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string') {
    return (err as { message: string }).message;
  }
  return fallbackMsg;
}

export async function findTenantBySlug(slug: string): Promise<DbResult<DbRow>> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return { data: null, error: 'Tenant slug is required.' };

  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        'SELECT id, name, slug, logo_url, domain, bursary_settings, school_levels FROM public.tenants WHERE slug = $1 LIMIT 1',
        [cleanSlug]
      );
      return { data: normalizeRow(res.rows[0]), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to load school.') };
    }
  }

  try {
    const client = getFallbackClient();
    const { data, error } = await client
      .from('tenants')
      .select('id, name, slug, logo_url, domain, bursary_settings, school_levels')
      .eq('slug', cleanSlug)
      .maybeSingle();
    if (error) return { data: null, error: error.message };
    return { data: normalizeRow(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load school.') };
  }
}

export async function findTenantById(tenantId: string): Promise<DbResult<DbRow>> {
  if (!isValidUuid(tenantId)) return { data: null, error: 'Invalid tenant ID.' };

  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        'SELECT id, name, slug, logo_url, domain, bursary_settings, school_levels FROM public.tenants WHERE id = $1 LIMIT 1',
        [tenantId]
      );
      return { data: normalizeRow(res.rows[0]), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to load tenant.') };
    }
  }

  try {
    const client = getFallbackClient();
    const { data, error } = await client
      .from('tenants')
      .select('id, name, slug, logo_url, domain, bursary_settings, school_levels')
      .eq('id', tenantId)
      .maybeSingle();
    if (error) return { data: null, error: error.message };
    return { data: normalizeRow(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load tenant.') };
  }
}

export async function listOnlineApplicants(
  tenantId: string,
  fallbackClient?: SupabaseClient
): Promise<DbResult<DbRow[]>> {
  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT * FROM public.applicants
         WHERE tenant_id = $1 AND source = 'online'
         ORDER BY created_at DESC`,
        [tenantId]
      );
      return { data: normalizeRows(res.rows), error: null };
    } catch (err) {
      // A stale or briefly interrupted direct connection should not make the
      // admin page fail when the request already has an authenticated client
      // available for the Supabase API fallback.
      if (fallbackClient) {
        try {
          const { data, error } = await fallbackClient
            .from('applicants')
            .select('*')
            .eq('tenant_id', tenantId)
            .eq('source', 'online')
            .order('created_at', { ascending: false });
          if (!error) return { data: normalizeRows(data), error: null };
          return { data: null, error: error.message };
        } catch (fallbackErr) {
          return { data: null, error: toErrorMessage(fallbackErr, toErrorMessage(err, 'Failed to load applicants.')) };
        }
      }
      return { data: null, error: toErrorMessage(err, 'Failed to load applicants.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('applicants')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('source', 'online')
      .order('created_at', { ascending: false });
    if (error) return { data: null, error: error.message };
    return { data: normalizeRows(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load applicants.') };
  }
}

export async function listClassesWithSections(
  tenantId: string,
  fallbackClient?: SupabaseClient
): Promise<DbResult<Array<{ id: string; name: string; sections: Array<{ id: string; name: string }> }>>> {
  const pool = getPgPool();
  if (pool) {
    try {
      const [classesRes, sectionsRes] = await Promise.all([
        pool.query('SELECT id, name FROM public.classes WHERE tenant_id = $1 ORDER BY name ASC', [tenantId]),
        pool.query('SELECT id, name, class_id FROM public.sections WHERE tenant_id = $1 ORDER BY name ASC', [tenantId]),
      ]);
      const sectionsByClass = new Map<string, Array<{ id: string; name: string }>>();
      for (const s of sectionsRes.rows) {
        const list = sectionsByClass.get(s.class_id) || [];
        list.push({ id: s.id, name: s.name });
        sectionsByClass.set(s.class_id, list);
      }
      const mapped = classesRes.rows.map((c: { id: string; name: string }) => ({
        id: c.id,
        name: c.name,
        sections: sectionsByClass.get(c.id) || [],
      }));
      return { data: mapped, error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to load classes.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('classes')
      .select('id, name, sections(id, name)')
      .eq('tenant_id', tenantId)
      .order('name');
    if (error) return { data: null, error: error.message };
    const mapped = (data || []).map((c: Record<string, unknown>) => ({
      id: String(c.id),
      name: String(c.name),
      sections: Array.isArray(c.sections)
        ? c.sections.map((s: Record<string, unknown>) => ({ id: String(s.id), name: String(s.name) }))
        : [],
    }));
    return { data: mapped, error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load classes.') };
  }
}

export async function listApplicantHistoryBatch(
  tenantId: string,
  applicantIds: string[],
  direction: 'asc' | 'desc' = 'desc',
  fallbackClient?: SupabaseClient
): Promise<DbResult<DbRow[]>> {
  const validIds = applicantIds.filter(isValidUuid);
  if (validIds.length === 0) return { data: [], error: null };

  const orderSql = direction === 'asc' ? 'ASC' : 'DESC';
  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT id, applicant_id, from_stage, to_stage, comment, created_at
         FROM public.admission_history
         WHERE tenant_id = $1 AND applicant_id = ANY($2::uuid[])
         ORDER BY created_at ${orderSql}`,
        [tenantId, validIds]
      );
      return { data: normalizeRows(res.rows), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to load admission history.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('admission_history')
      .select('id, applicant_id, from_stage, to_stage, comment, created_at')
      .eq('tenant_id', tenantId)
      .in('applicant_id', validIds)
      .order('created_at', { ascending: direction === 'asc' });
    if (error) return { data: null, error: error.message };
    return { data: normalizeRows(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load admission history.') };
  }
}

export async function findTenantApplicantsForLookup(tenantId: string): Promise<DbResult<DbRow[]>> {
  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT ${PUBLIC_LOOKUP_COLUMNS}
         FROM public.applicants
         WHERE tenant_id = $1`,
        [tenantId]
      );
      return { data: normalizeRows(res.rows), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to search applications.') };
    }
  }

  try {
    const client = getFallbackClient();
    const { data, error } = await client
      .from('applicants')
      .select(PUBLIC_LOOKUP_COLUMNS)
      .eq('tenant_id', tenantId);
    if (error) return { data: null, error: error.message };
    return { data: normalizeRows(data as unknown as DbRow[]), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to search applications.') };
  }
}

export async function findApplicantById(
  tenantId: string,
  applicantId: string,
  fallbackClient?: SupabaseClient
): Promise<DbResult<DbRow>> {
  if (!isValidUuid(applicantId)) return { data: null, error: 'Invalid applicant ID.' };

  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        'SELECT * FROM public.applicants WHERE id = $1 AND tenant_id = $2 LIMIT 1',
        [applicantId, tenantId]
      );
      return { data: normalizeRow(res.rows[0]), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to load applicant.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('applicants')
      .select('*')
      .eq('id', applicantId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) return { data: null, error: error.message };
    return { data: normalizeRow(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load applicant.') };
  }
}

export async function findApplicantPublicSummary(applicantId: string): Promise<DbResult<DbRow>> {
  if (!isValidUuid(applicantId)) return { data: null, error: 'Invalid applicant ID.' };

  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        'SELECT id, tenant_id, first_name, last_name, stage, status, documents, parent_name, parent_email, reference_code FROM public.applicants WHERE id = $1 LIMIT 1',
        [applicantId]
      );
      return { data: normalizeRow(res.rows[0]), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to load applicant.') };
    }
  }

  try {
    const client = getFallbackClient();
    const { data, error } = await client
      .from('applicants')
      .select('id, tenant_id, first_name, last_name, stage, status, documents, parent_name, parent_email, reference_code')
      .eq('id', applicantId)
      .maybeSingle();
    if (error) return { data: null, error: error.message };
    return { data: normalizeRow(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load applicant.') };
  }
}

export async function insertApplicant(
  payload: Record<string, unknown>,
  fallbackClient?: SupabaseClient
): Promise<DbResult<{ id: string; first_name: string; last_name: string; parent_name?: string; parent_email?: string }>> {
  const entries = extractEntries(payload, APPLICANT_COLUMNS);
  if (entries.length === 0) return { data: null, error: 'Empty applicant payload.' };

  const pool = getPgPool();
  if (pool) {
    try {
      const cols = entries.map(([k]) => `"${k}"`).join(', ');
      const placeholders = entries.map((_, i) => `$${i + 1}`).join(', ');
      const values = entries.map(([k, v]) => encodePgParam(k, v));
      const res = await pool.query(
        `INSERT INTO public.applicants (${cols}) VALUES (${placeholders}) RETURNING id, first_name, last_name, parent_name, parent_email`,
        values
      );
      return { data: res.rows[0] ?? null, error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to create applicant.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('applicants')
      .insert(Object.fromEntries(entries))
      .select('id, first_name, last_name, parent_name, parent_email')
      .single();
    if (error) return { data: null, error: error.message };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to create applicant.') };
  }
}

export async function updateApplicantScoped(
  tenantId: string,
  applicantId: string,
  payload: Record<string, unknown>,
  fallbackClient?: SupabaseClient
): Promise<DbResult<DbRow>> {
  if (!isValidUuid(applicantId)) return { data: null, error: 'Invalid applicant ID.' };
  const entries = extractEntries(payload, APPLICANT_COLUMNS);
  if (entries.length === 0) return { data: null, error: 'No fields to update.' };

  const pool = getPgPool();
  if (pool) {
    try {
      const setClauses = entries.map(([k], i) => `"${k}" = $${i + 1}`);
      setClauses.push('updated_at = NOW()');
      const values = entries.map(([k, v]) => encodePgParam(k, v));
      values.push(applicantId, tenantId);
      const idIdx = entries.length + 1;
      const tenantIdx = entries.length + 2;
      const res = await pool.query(
        `UPDATE public.applicants
         SET ${setClauses.join(', ')}
         WHERE id = $${idIdx} AND tenant_id = $${tenantIdx}
         RETURNING *`,
        values
      );
      return { data: normalizeRow(res.rows[0]), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to update applicant.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('applicants')
      .update(Object.fromEntries(entries))
      .eq('id', applicantId)
      .eq('tenant_id', tenantId)
      .select('*')
      .maybeSingle();
    if (error) return { data: null, error: error.message };
    return { data: normalizeRow(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to update applicant.') };
  }
}

export async function insertAdmissionHistory(
  entry: {
    tenantId: string;
    applicantId: string;
    fromStage: string | null;
    toStage: string;
    comment: string;
    createdBy: string | null;
  },
  fallbackClient?: SupabaseClient
): Promise<DbResult<{ id: string; from_stage: string | null; to_stage: string; comment: string | null; created_at: string }>> {
  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        `INSERT INTO public.admission_history (tenant_id, applicant_id, from_stage, to_stage, comment, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, from_stage, to_stage, comment, created_at`,
        [entry.tenantId, entry.applicantId, entry.fromStage, entry.toStage, entry.comment, entry.createdBy]
      );
      const row = res.rows[0];
      if (!row) return { data: null, error: 'Failed to record admission tracking update.' };
      return {
        data: {
          id: row.id,
          from_stage: row.from_stage ?? null,
          to_stage: row.to_stage,
          comment: row.comment ?? null,
          created_at: serializeIso(row.created_at) || new Date().toISOString(),
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to record admission tracking update.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('admission_history')
      .insert({
        tenant_id: entry.tenantId,
        applicant_id: entry.applicantId,
        from_stage: entry.fromStage,
        to_stage: entry.toStage,
        comment: entry.comment,
        created_by: entry.createdBy,
      })
      .select('id, from_stage, to_stage, comment, created_at')
      .single();
    if (error) return { data: null, error: error.message };
    return {
      data: data
        ? {
            id: data.id,
            from_stage: data.from_stage ?? null,
            to_stage: data.to_stage,
            comment: data.comment ?? null,
            created_at: serializeIso(data.created_at) || new Date().toISOString(),
          }
        : null,
      error: null,
    };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to record admission tracking update.') };
  }
}

export async function updateTenantBursary(
  tenantId: string,
  settings: Record<string, unknown>,
  fallbackClient?: SupabaseClient
): Promise<DbResult<{ id: string }>> {
  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        'UPDATE public.tenants SET bursary_settings = $1::jsonb WHERE id = $2 RETURNING id',
        [JSON.stringify(settings), tenantId]
      );
      return { data: res.rows[0] ?? null, error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to update bursary settings.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('tenants')
      .update({ bursary_settings: settings })
      .eq('id', tenantId)
      .select('id')
      .maybeSingle();
    if (error) return { data: null, error: error.message };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to update bursary settings.') };
  }
}

export async function callEnrollApplicantRpc(
  applicantId: string,
  actorId: string,
  fallbackClient?: SupabaseClient
): Promise<DbResult<string>> {
  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        'SELECT public.enroll_applicant($1::uuid, $2::uuid) AS student_id',
        [applicantId, actorId]
      );
      return { data: res.rows[0]?.student_id ?? null, error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Enrollment RPC failed.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client.rpc('enroll_applicant', {
      p_applicant_id: applicantId,
      p_actor_id: actorId,
    });
    if (error) return { data: null, error: error.message };
    return { data: typeof data === 'string' ? data : null, error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Enrollment RPC failed.') };
  }
}

export async function findStudentForApplicant(
  tenantId: string,
  applicantId: string,
  guardianEmail?: string | null,
  fallbackClient?: SupabaseClient
): Promise<DbResult<{ id: string; admission_number: string | null; guardian_email: string | null; guardian_phone: string | null }>> {
  const pool = getPgPool();
  if (pool) {
    try {
      const byApp = await pool.query(
        `SELECT id, admission_number, guardian_email, guardian_phone
         FROM public.students
         WHERE tenant_id = $1 AND applicant_id = $2
         LIMIT 1`,
        [tenantId, applicantId]
      );
      if (byApp.rows[0]) return { data: byApp.rows[0], error: null };

      if (guardianEmail && guardianEmail.trim()) {
        const byEmail = await pool.query(
          `SELECT id, admission_number, guardian_email, guardian_phone
           FROM public.students
           WHERE tenant_id = $1 AND guardian_email = $2
           LIMIT 1`,
          [tenantId, guardianEmail.trim()]
        );
        return { data: byEmail.rows[0] ?? null, error: null };
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to query student record.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const byApp = await client
      .from('students')
      .select('id, admission_number, guardian_email, guardian_phone')
      .eq('tenant_id', tenantId)
      .eq('applicant_id', applicantId)
      .maybeSingle();
    if (byApp.error) return { data: null, error: byApp.error.message };
    if (byApp.data) return { data: byApp.data, error: null };

    if (guardianEmail && guardianEmail.trim()) {
      const byEmail = await client
        .from('students')
        .select('id, admission_number, guardian_email, guardian_phone')
        .eq('tenant_id', tenantId)
        .eq('guardian_email', guardianEmail.trim())
        .maybeSingle();
      if (byEmail.error) return { data: null, error: byEmail.error.message };
      return { data: byEmail.data ?? null, error: null };
    }
    return { data: null, error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to query student record.') };
  }
}

export async function insertStudentRecord(
  payload: Record<string, unknown>,
  fallbackClient?: SupabaseClient
): Promise<DbResult<{ id: string; admission_number: string | null }>> {
  const entries = extractEntries(payload, STUDENT_COLUMNS);
  if (entries.length === 0) return { data: null, error: 'Empty student payload.' };

  const pool = getPgPool();
  if (pool) {
    try {
      const cols = entries.map(([k]) => `"${k}"`).join(', ');
      const placeholders = entries.map((_, i) => `$${i + 1}`).join(', ');
      const values = entries.map(([k, v]) => encodePgParam(k, v));
      const res = await pool.query(
        `INSERT INTO public.students (${cols}) VALUES (${placeholders}) RETURNING id, admission_number`,
        values
      );
      return { data: res.rows[0] ?? null, error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to create active student record.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('students')
      .insert(Object.fromEntries(entries))
      .select('id, admission_number')
      .single();
    if (error) return { data: null, error: error.message };
    return { data, error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to create active student record.') };
  }
}

export async function isProfilePasswordUpdated(
  tenantId: string,
  lookup: { id?: string | null; email?: string | null }
): Promise<boolean> {
  const hasValidId = Boolean(lookup.id && isValidUuid(lookup.id));
  const cleanEmail = lookup.email?.trim() || '';
  if (!hasValidId && !cleanEmail) return false;

  const pool = getPgPool();
  if (pool) {
    try {
      const res = hasValidId
        ? await pool.query(
            'SELECT requires_password_change FROM public.profiles WHERE tenant_id = $1 AND id = $2 LIMIT 1',
            [tenantId, lookup.id]
          )
        : await pool.query(
            'SELECT requires_password_change FROM public.profiles WHERE tenant_id = $1 AND email = $2 LIMIT 1',
            [tenantId, cleanEmail]
          );
      return res.rows[0]?.requires_password_change === false;
    } catch {
      return false;
    }
  }

  try {
    const client = getFallbackClient();
    const query = client
      .from('profiles')
      .select('requires_password_change')
      .eq('tenant_id', tenantId);
    const { data } = hasValidId
      ? await query.eq('id', lookup.id!).maybeSingle()
      : await query.eq('email', cleanEmail).maybeSingle();
    return data?.requires_password_change === false;
  } catch {
    return false;
  }
}

export async function insertApprovalRequestsBatch(
  rows: Array<Record<string, unknown>>,
  fallbackClient?: SupabaseClient
): Promise<Array<DbResult<DbRow>>> {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const pool = getPgPool();
  if (pool) {
    return Promise.all(
      rows.map(async (row) => {
        try {
          const entries = extractEntries(row, APPROVAL_REQUEST_COLUMNS);
          if (entries.length === 0) return { data: null, error: 'Empty approval request payload.' };
          const cols = entries.map(([k]) => `"${k}"`).join(', ');
          const placeholders = entries.map(([k], i) => (k === 'metadata' ? `$${i + 1}::jsonb` : `$${i + 1}`)).join(', ');
          const values = entries.map(([k, v]) => encodePgParam(k, v));
          const res = await pool.query(
            `INSERT INTO public.approval_requests (${cols}) VALUES (${placeholders}) RETURNING *`,
            values
          );
          return { data: normalizeRow(res.rows[0]), error: null };
        } catch (err) {
          return { data: null, error: toErrorMessage(err, 'Failed to create approval request.') };
        }
      })
    );
  }

  const client = getFallbackClient(fallbackClient);
  return Promise.all(
    rows.map(async (row) => {
      try {
        const entries = extractEntries(row, APPROVAL_REQUEST_COLUMNS);
        if (entries.length === 0) return { data: null, error: 'Empty approval request payload.' };
        const { data, error } = await client
          .from('approval_requests')
          .insert(Object.fromEntries(entries))
          .select('*')
          .single();
        if (error) return { data: null, error: error.message };
        return { data: normalizeRow(data), error: null };
      } catch (err) {
        return { data: null, error: toErrorMessage(err, 'Failed to create approval request.') };
      }
    })
  );
}

export async function listApprovalWorkflowByApplicationId(
  tenantId: string,
  applicationId: string,
  fallbackClient?: SupabaseClient
): Promise<DbResult<DbRow[]>> {
  if (!isValidUuid(tenantId) || !isValidUuid(applicationId)) {
    return { data: [], error: null };
  }

  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT id, tenant_id, title, description, type, priority, status, requester_id,
                requester_name, assignee_id, current_stage, notes, due_at, resolved_at,
                resolved_by, metadata, created_at, updated_at
         FROM public.approval_requests
         WHERE tenant_id = $1 AND metadata->>'application_id' = $2
         ORDER BY created_at ASC`,
        [tenantId, applicationId]
      );
      return { data: normalizeRows(res.rows), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to load approval workflow.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('approval_requests')
      .select(
        'id, tenant_id, title, description, type, priority, status, requester_id, requester_name, assignee_id, current_stage, notes, due_at, resolved_at, resolved_by, metadata, created_at, updated_at'
      )
      .eq('tenant_id', tenantId)
      .eq('metadata->>application_id', applicationId)
      .order('created_at', { ascending: true });
    if (error) return { data: null, error: error.message };
    return { data: normalizeRows(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load approval workflow.') };
  }
}

export async function listApprovalRequestsByTenants(
  tenantIds: string[],
  fallbackClient?: SupabaseClient
): Promise<DbResult<DbRow[]>> {
  const validIds = Array.from(new Set(tenantIds.filter(isValidUuid)));
  if (validIds.length === 0) return { data: [], error: null };

  const pool = getPgPool();
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT * FROM public.approval_requests
         WHERE tenant_id = ANY($1::uuid[])
         ORDER BY created_at DESC`,
        [validIds]
      );
      return { data: normalizeRows(res.rows), error: null };
    } catch (err) {
      return { data: null, error: toErrorMessage(err, 'Failed to load approval requests.') };
    }
  }

  try {
    const client = getFallbackClient(fallbackClient);
    const { data, error } = await client
      .from('approval_requests')
      .select('*')
      .in('tenant_id', validIds)
      .order('created_at', { ascending: false });
    if (error) return { data: null, error: error.message };
    return { data: normalizeRows(data), error: null };
  } catch (err) {
    return { data: null, error: toErrorMessage(err, 'Failed to load approval requests.') };
  }
}
