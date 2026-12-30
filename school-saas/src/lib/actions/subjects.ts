'use server';

import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { assertTenantOwnedRecords } from './tenant-owned-records';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import {
  MBSSE_SSSC_STREAMS,
  MBSSE_TIER_META,
  type MbsseStreamCode,
  type SssCurriculumMode,
  type SubjectTier,
  inferSubjectTier,
  subjectTierToRuleType,
} from '@/lib/academics/sl-sssc-framework';

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Unexpected error occurred.';
}

function getErrorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
    ? (err as { code: string }).code
    : undefined;
}

function sanitizePostgrestSearch(value: string): string {
  return value.replace(/[,()%*\\]/g, '').trim().slice(0, 100);
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export type SubjectCategory =
  | 'science' | 'mathematics' | 'language' | 'social_science'
  | 'business' | 'technology' | 'vocational' | 'creative_arts'
  | 'physical_education' | 'general' | 'other';

export type SubjectTypeVal = 'academic' | 'vocational' | 'co_curricular';

export type SelectionRuleType =
  | 'mandatory'
  | 'min_electives'
  | 'max_electives'
  | 'prerequisite'
  | 'incompatible'
  | 'stream_restriction';

export interface SubjectRecord {
  id: string;
  tenant_id: string;
  name: string;
  short_name?: string;
  code?: string;
  national_code?: string;
  exam_board_code?: string;
  description?: string;
  category: SubjectCategory;
  subject_type: SubjectTypeVal;
  department_id?: string;
  department_name?: string;
  head_teacher_id?: string | null;
  head_teacher_name?: string | null;
  is_elective: boolean;
  is_examinable: boolean;
  default_periods_per_week: number;
  default_period_duration: number;
  max_class_size?: number;
  is_active: boolean;
  archived_at?: string;
  created_at: string;
  updated_at: string;
  streams?: { stream_id: string; stream_name: string; stream_code: string; is_core: boolean }[];
}

export interface SubjectPayload {
  name: string;
  short_name?: string;
  code?: string;
  national_code?: string;
  exam_board_code?: string;
  description?: string;
  category?: SubjectCategory;
  subject_type?: SubjectTypeVal;
  department_id?: string;
  head_teacher_id?: string | null;
  is_elective?: boolean;
  is_examinable?: boolean;
  default_periods_per_week?: number;
  default_period_duration?: number;
  max_class_size?: number;
  stream_ids?: string[];
}

export interface CurriculumStreamRecord {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  description?: string;
  level?: string;
  sort_order: number;
  is_active: boolean;
  subject_count?: number;
  student_count?: number;
}

export interface SubjectFilters {
  search?: string;
  department_id?: string;
  category?: string;
  is_active?: boolean;
  is_examinable?: boolean;
  stream_id?: string;
  limit?: number;
  offset?: number;
}

export interface SubjectGroupMember {
  rule_id?: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  department_name?: string;
}

export interface SubjectGroupRecord {
  key: string;
  id?: string;
  stream_id: string;
  stream_name: string;
  stream_code: string;
  academic_year_id?: string | null;
  academic_year_name?: string | null;
  grade_level?: string | null;
  name: string;
  code?: string | null;
  description?: string | null;
  rule_type: 'core' | 'elective';
  min_selections: number;
  max_selections: number;
  sort_order: number;
  subjects: SubjectGroupMember[];
  has_drift: boolean;
  is_persisted_entity: boolean;
}

export interface SaveSubjectGroupPayload {
  id?: string;
  original_name?: string;
  original_stream_id?: string;
  original_academic_year_id?: string | null;
  original_rule_type?: 'core' | 'elective';
  stream_id: string;
  academic_year_id?: string | null;
  grade_level?: string | null;
  name: string;
  code?: string | null;
  description?: string | null;
  rule_type: 'core' | 'elective';
  min_selections: number;
  max_selections: number;
  sort_order?: number;
  subject_ids: string[];
}

export interface SubjectSelectionRuleRecord {
  id: string;
  tenant_id: string;
  grade_level?: string | null;
  stream_id?: string | null;
  stream_name?: string | null;
  rule_type: SelectionRuleType;
  subject_id?: string | null;
  subject_name?: string | null;
  subject_code?: string | null;
  target_subject_id?: string | null;
  target_subject_name?: string | null;
  target_subject_code?: string | null;
  numeric_value?: number | null;
  description?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

function generateCode(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'SUB';
  if (words.length === 1) {
    return words[0].replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'SUB';
  }
  return words
    .slice(0, 3)
    .map(w => w.replace(/[^a-zA-Z0-9]/g, '')[0] || '')
    .join('')
    .toUpperCase() || 'SUB';
}

async function ensureUniqueCode(
  db: { query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }> } | null,
  tenantId: string,
  base: string,
  excludeSubjectId?: string
): Promise<string> {
  const cleanBase = base.trim().toUpperCase() || 'SUB';
  if (!db) return cleanBase;
  let candidate = cleanBase;
  let suffix = 1;
  while (suffix < 500) {
    const res = excludeSubjectId
      ? await db.query(
          'SELECT id FROM subjects WHERE tenant_id = $1 AND code = $2 AND id <> $3 LIMIT 1',
          [tenantId, candidate, excludeSubjectId]
        )
      : await db.query(
          'SELECT id FROM subjects WHERE tenant_id = $1 AND code = $2 LIMIT 1',
          [tenantId, candidate]
        );
    if (res.rows.length === 0) return candidate;
    candidate = `${cleanBase}${String(suffix).padStart(3, '0')}`;
    suffix++;
  }
  return `${cleanBase}-${Date.now().toString().slice(-4)}`;
}

function revalidateAcademicPaths(tenantSlug: string, subjectId?: string) {
  revalidatePath(`/${tenantSlug}/admin/academics`);
  revalidatePath(`/${tenantSlug}/admin/academics/subjects`);
  if (subjectId) {
    revalidatePath(`/${tenantSlug}/admin/academics/subjects/${subjectId}`);
  }
  revalidatePath(`/${tenantSlug}/admin/academics/subject-groups`);
  revalidatePath(`/${tenantSlug}/admin/academics/streams`);
  revalidatePath(`/${tenantSlug}/admin/academics/electives`);
  revalidatePath(`/${tenantSlug}/student/electives`);
}

function validateSelectionBounds(
  ruleType: 'core' | 'elective',
  minVal: number | undefined,
  maxVal: number | undefined
): { min: number; max: number; error?: string } {
  if (ruleType === 'core') {
    return { min: 1, max: 1 };
  }
  const min = Math.floor(Number(minVal ?? 1));
  const max = Math.floor(Number(maxVal ?? min));
  if (!Number.isFinite(min) || min < 0 || min > 20) {
    return { min: 1, max: 1, error: 'Minimum selections must be between 0 and 20.' };
  }
  if (!Number.isFinite(max) || max < 1 || max > 20) {
    return { min: 1, max: 1, error: 'Maximum selections must be between 1 and 20.' };
  }
  if (max < min) {
    return { min, max, error: 'Maximum selections cannot be less than minimum selections.' };
  }
  return { min, max };
}

async function hasSubjectGroupsTable(
  db: { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }
): Promise<boolean> {
  try {
    const res = await db.query(`SELECT to_regclass('public.subject_groups') IS NOT NULL AS exists`);
    return Boolean(res.rows[0]?.exists);
  } catch {
    return false;
  }
}

async function getSubjectHeadSchemaFlags(
  db: { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }
): Promise<{ hasHeadTeacherColumn: boolean; hasQualificationsTable: boolean }> {
  try {
    const [colRes, tblRes] = await Promise.all([
      db.query(
        `SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'subjects' AND column_name = 'head_teacher_id'
         LIMIT 1`
      ),
      db.query(`SELECT to_regclass('public.teacher_subject_qualifications') IS NOT NULL AS exists`),
    ]);
    return {
      hasHeadTeacherColumn: colRes.rows.length > 0,
      hasQualificationsTable: Boolean(tblRes.rows[0]?.exists),
    };
  } catch {
    return { hasHeadTeacherColumn: false, hasQualificationsTable: false };
  }
}

function isMissingColumnOrRelationError(err: unknown): boolean {
  const code = getErrorCode(err);
  if (code === '42703' || code === '42P01' || code === 'PGRST200' || code === 'PGRST204') {
    return true;
  }
  const msg = getErrorMessage(err);
  return msg.includes('head_teacher_id') || msg.includes('Could not find a relationship');
}

function formatSubjectRow(s: Record<string, unknown>): SubjectRecord {
  return {
    ...s,
    head_teacher_id: s.head_teacher_id ? String(s.head_teacher_id) : null,
    head_teacher_name:
      typeof s.head_teacher_name === 'string' && s.head_teacher_name.trim()
        ? s.head_teacher_name.trim()
        : null,
    created_at: s.created_at instanceof Date ? s.created_at.toISOString() : (s.created_at ? String(s.created_at) : ''),
    updated_at: s.updated_at instanceof Date ? s.updated_at.toISOString() : (s.updated_at ? String(s.updated_at) : ''),
  } as SubjectRecord;
}

interface RawSubjectStreamLink {
  is_core?: boolean;
  curriculum_streams?: {
    id?: string;
    name?: string;
    code?: string;
  } | null;
}

function normalizeSupabaseSubject(row: Record<string, unknown>): SubjectRecord {
  const streams = Array.isArray(row.subject_streams)
    ? (row.subject_streams as RawSubjectStreamLink[])
        .filter((ss): ss is RawSubjectStreamLink & { curriculum_streams: { id: string; name?: string; code?: string } } =>
          Boolean(ss?.curriculum_streams?.id)
        )
        .map((ss) => ({
          stream_id: ss.curriculum_streams.id,
          stream_name: ss.curriculum_streams.name ?? '',
          stream_code: ss.curriculum_streams.code ?? '',
          is_core: Boolean(ss.is_core),
        }))
    : [];
  const dept = row.departments && typeof row.departments === 'object'
    ? (row.departments as { name?: string })
    : null;
  const headTeacherRaw = Array.isArray(row.head_teacher) ? row.head_teacher[0] : row.head_teacher;
  const headTeacher =
    headTeacherRaw && typeof headTeacherRaw === 'object'
      ? (headTeacherRaw as { first_name?: unknown; last_name?: unknown })
      : null;
  const headTeacherName = headTeacher
    ? `${String(headTeacher.first_name ?? '')} ${String(headTeacher.last_name ?? '')}`.trim() || null
    : typeof row.head_teacher_name === 'string' && row.head_teacher_name.trim()
      ? row.head_teacher_name.trim()
      : null;
  return {
    ...row,
    subject_type: row.subject_type_col || row.subject_type || 'academic',
    department_name: dept?.name || (typeof row.department_name === 'string' ? row.department_name : undefined),
    head_teacher_id: row.head_teacher_id ? String(row.head_teacher_id) : null,
    head_teacher_name: headTeacherName,
    streams,
  } as SubjectRecord;
}

function isValidGroupKeyPart(v: string | null | undefined): string {
  return v || 'ALL';
}

// ─────────────────────────────────────────────────────────────
// ACTION: getSubjects
// ─────────────────────────────────────────────────────────────

export async function getSubjects(
  tenantSlug: string,
  filters: SubjectFilters = {}
): Promise<{ success: boolean; data: SubjectRecord[]; total: number; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, data: [], total: 0, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (pool) {
      const conditions: string[] = ['s.tenant_id = $1'];
      const params: unknown[] = [tenantId];
      let pIdx = 2;

      if (filters.search?.trim()) {
        conditions.push(`(s.name ILIKE $${pIdx} OR s.code ILIKE $${pIdx} OR s.short_name ILIKE $${pIdx} OR s.exam_board_code ILIKE $${pIdx} OR s.national_code ILIKE $${pIdx})`);
        params.push(`%${filters.search.trim()}%`);
        pIdx++;
      }
      if (filters.department_id) {
        conditions.push(`s.department_id = $${pIdx}`);
        params.push(filters.department_id);
        pIdx++;
      }
      if (filters.category) {
        conditions.push(`s.category = $${pIdx}`);
        params.push(filters.category);
        pIdx++;
      }
      if (filters.is_active !== undefined) {
        conditions.push(`s.is_active = $${pIdx}`);
        params.push(filters.is_active);
        pIdx++;
      }
      if (filters.is_examinable !== undefined) {
        conditions.push(`s.is_examinable = $${pIdx}`);
        params.push(filters.is_examinable);
        pIdx++;
      }
      if (filters.stream_id) {
        conditions.push(`EXISTS (SELECT 1 FROM subject_streams ss JOIN curriculum_streams cs_f ON cs_f.id = ss.stream_id WHERE ss.subject_id = s.id AND ss.stream_id = $${pIdx} AND cs_f.tenant_id = $1)`);
        params.push(filters.stream_id);
        pIdx++;
      }

      const where = conditions.join(' AND ');
      const limit = Math.min(Math.max(Number(filters.limit ?? 50), 1), 1000);
      const offset = Math.max(Number(filters.offset ?? 0), 0);

      const countRes = await pool.query(
        `SELECT COUNT(*) FROM subjects s WHERE ${where}`,
        params
      );
      const total = parseInt(countRes.rows[0].count, 10);

      const headFlags = await getSubjectHeadSchemaFlags(pool);
      const headSelect = headFlags.hasHeadTeacherColumn
        ? `NULLIF(TRIM(CONCAT(ht.first_name, ' ', ht.last_name)), '') AS head_teacher_name,`
        : `NULL::text AS head_teacher_name,`;
      const headJoin = headFlags.hasHeadTeacherColumn
        ? `LEFT JOIN teachers ht ON ht.id = s.head_teacher_id AND ht.tenant_id = s.tenant_id`
        : '';
      const headGroupBy = headFlags.hasHeadTeacherColumn
        ? `, ht.first_name, ht.last_name`
        : '';

      const dataRes = await pool.query(
        `SELECT
            s.*,
            d.name AS department_name,
            ${headSelect}
            s.subject_type_col AS subject_type,
            COALESCE(
              json_agg(
                json_build_object(
                  'stream_id', cs.id,
                  'stream_name', cs.name,
                  'stream_code', cs.code,
                  'is_core', ss2.is_core
                )
              ) FILTER (WHERE cs.id IS NOT NULL),
              '[]'
            ) AS streams
          FROM subjects s
          LEFT JOIN departments d ON d.id = s.department_id AND d.tenant_id = s.tenant_id
          ${headJoin}
          LEFT JOIN subject_streams ss2 ON ss2.subject_id = s.id
          LEFT JOIN curriculum_streams cs ON cs.id = ss2.stream_id AND cs.tenant_id = s.tenant_id
          WHERE ${where}
          GROUP BY s.id, d.name${headGroupBy}
          ORDER BY s.name ASC
          LIMIT $${pIdx} OFFSET $${pIdx + 1}`,
        [...params, limit, offset]
      );

      return { success: true, data: dataRes.rows.map(formatSubjectRow), total };
    }

    // Supabase fallback (with full filter parity)
    const admin = createAdminClient();
    const limit = Math.min(Math.max(Number(filters.limit ?? 50), 1), 1000);
    const offset = Math.max(Number(filters.offset ?? 0), 0);

    let streamSubjectIds: string[] | null = null;
    if (filters.stream_id) {
      const { data: streamLinks, error: streamErr } = await admin
        .from('subject_streams')
        .select('subject_id, curriculum_streams!inner(tenant_id)')
        .eq('stream_id', filters.stream_id)
        .eq('curriculum_streams.tenant_id', tenantId);
      if (streamErr) throw streamErr;
      streamSubjectIds = (streamLinks || []).map((r: { subject_id: string }) => r.subject_id);
      if (streamSubjectIds.length === 0) {
        return { success: true, data: [], total: 0 };
      }
    }

    const buildSupabaseQuery = (withHeadTeacher: boolean) => {
      const selectClause = withHeadTeacher
        ? `*, departments(name), head_teacher:teachers(first_name, last_name), subject_streams(stream_id, is_core, curriculum_streams(id, name, code))`
        : `*, departments(name), subject_streams(stream_id, is_core, curriculum_streams(id, name, code))`;
      let query = admin
        .from('subjects')
        .select(selectClause, { count: 'exact' })
        .eq('tenant_id', tenantId)
        .order('name')
        .range(offset, offset + limit - 1);

      if (filters.search?.trim()) {
        const term = sanitizePostgrestSearch(filters.search);
        if (term) {
          query = query.or(`name.ilike.%${term}%,code.ilike.%${term}%,short_name.ilike.%${term}%`);
        }
      }
      if (filters.department_id) query = query.eq('department_id', filters.department_id);
      if (filters.category) query = query.eq('category', filters.category);
      if (filters.is_active !== undefined) query = query.eq('is_active', filters.is_active);
      if (filters.is_examinable !== undefined) query = query.eq('is_examinable', filters.is_examinable);
      if (streamSubjectIds) query = query.in('id', streamSubjectIds);
      return query;
    };

    let { data, count, error } = await buildSupabaseQuery(true);
    if (error && isMissingColumnOrRelationError(error)) {
      ({ data, count, error } = await buildSupabaseQuery(false));
    }
    if (error) throw error;
    return {
      success: true,
      data: ((data || []) as unknown as Record<string, unknown>[]).map(normalizeSupabaseSubject),
      total: count || 0,
    };
  } catch (err: unknown) {
    console.error('getSubjects error:', err);
    return { success: false, data: [], total: 0, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getSubjectById
// ─────────────────────────────────────────────────────────────

export async function getSubjectById(
  tenantSlug: string,
  subjectId: string
): Promise<{ success: boolean; data?: SubjectRecord; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (pool) {
      const headFlags = await getSubjectHeadSchemaFlags(pool);
      const headSelect = headFlags.hasHeadTeacherColumn
        ? `NULLIF(TRIM(CONCAT(ht.first_name, ' ', ht.last_name)), '') AS head_teacher_name,`
        : `NULL::text AS head_teacher_name,`;
      const headJoin = headFlags.hasHeadTeacherColumn
        ? `LEFT JOIN teachers ht ON ht.id = s.head_teacher_id AND ht.tenant_id = s.tenant_id`
        : '';
      const headGroupBy = headFlags.hasHeadTeacherColumn
        ? `, ht.first_name, ht.last_name`
        : '';

      const res = await pool.query(
        `SELECT s.*, d.name AS department_name, ${headSelect} s.subject_type_col AS subject_type,
            COALESCE(
              json_agg(
                json_build_object('stream_id', cs.id, 'stream_name', cs.name, 'stream_code', cs.code, 'is_core', ss2.is_core)
              ) FILTER (WHERE cs.id IS NOT NULL), '[]'
            ) AS streams
          FROM subjects s
          LEFT JOIN departments d ON d.id = s.department_id AND d.tenant_id = s.tenant_id
          ${headJoin}
          LEFT JOIN subject_streams ss2 ON ss2.subject_id = s.id
          LEFT JOIN curriculum_streams cs ON cs.id = ss2.stream_id AND cs.tenant_id = s.tenant_id
          WHERE s.id = $1 AND s.tenant_id = $2
          GROUP BY s.id, d.name${headGroupBy}`,
        [subjectId, tenantId]
      );
      if (res.rows.length === 0) return { success: false, error: 'Subject not found.' };
      return { success: true, data: formatSubjectRow(res.rows[0]) };
    }

    const admin = createAdminClient();
    let { data, error } = await admin
      .from('subjects')
      .select('*, departments(name), head_teacher:teachers(first_name, last_name), subject_streams(stream_id, is_core, curriculum_streams(id, name, code))')
      .eq('id', subjectId)
      .eq('tenant_id', tenantId)
      .single();
    if (error && isMissingColumnOrRelationError(error)) {
      ({ data, error } = await admin
        .from('subjects')
        .select('*, departments(name), subject_streams(stream_id, is_core, curriculum_streams(id, name, code))')
        .eq('id', subjectId)
        .eq('tenant_id', tenantId)
        .single());
    }
    if (error) throw error;
    return { success: true, data: normalizeSupabaseSubject(data as unknown as Record<string, unknown>) };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: createSubject
// ─────────────────────────────────────────────────────────────

export async function createSubject(
  tenantSlug: string,
  payload: SubjectPayload
): Promise<{ success: boolean; subject?: SubjectRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    if (!payload.name?.trim()) {
      return { success: false, error: 'Subject name is required.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const headFlags = await getSubjectHeadSchemaFlags(pool);
    if (payload.head_teacher_id && !headFlags.hasHeadTeacherColumn) {
      return {
        success: false,
        error:
          'Please run migration 077_subject_heads_and_department_simplification.sql in Supabase before assigning Subject Heads.',
      };
    }

    // Validate related records belong to authorized tenant
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'departments', id: payload.department_id, label: 'Department' },
      ...(payload.head_teacher_id
        ? [{ table: 'teachers' as const, id: payload.head_teacher_id, label: 'Subject Head' }]
        : []),
      ...(payload.stream_ids || []).map(streamId => ({
        table: 'curriculum_streams' as const,
        id: streamId,
        label: 'Curriculum stream',
      })),
    ]);

    const baseCode = payload.code?.trim().toUpperCase() || generateCode(payload.name);
    const code = await ensureUniqueCode(pool, tenantId, baseCode);

    const insertCols = [
      'tenant_id',
      'name',
      'short_name',
      'code',
      'national_code',
      'exam_board_code',
      'description',
      'category',
      'subject_type_col',
      'department_id',
      'is_elective',
      'is_examinable',
      'default_periods_per_week',
      'default_period_duration',
      'max_class_size',
      'is_active',
    ];
    const insertValues: unknown[] = [
      tenantId,
      payload.name.trim(),
      payload.short_name?.trim() || null,
      code,
      payload.national_code?.trim().toUpperCase() || null,
      payload.exam_board_code?.trim().toUpperCase() || null,
      payload.description?.trim() || null,
      payload.category || 'general',
      payload.subject_type || 'academic',
      payload.department_id || null,
      payload.is_elective ?? false,
      payload.is_examinable ?? false,
      Math.min(Math.max(Number(payload.default_periods_per_week ?? 4), 1), 20),
      Math.min(Math.max(Number(payload.default_period_duration ?? 40), 20), 120),
      payload.max_class_size ? Math.min(Math.max(Number(payload.max_class_size), 5), 300) : null,
      true,
    ];

    if (headFlags.hasHeadTeacherColumn) {
      insertCols.push('head_teacher_id');
      insertValues.push(payload.head_teacher_id || null);
    }

    const placeholders = insertCols.map((_, idx) => `$${idx + 1}`).join(',');
    const res = await pool.query(
      `INSERT INTO subjects (${insertCols.join(', ')}) VALUES (${placeholders}) RETURNING *`,
      insertValues
    );

    const subject = res.rows[0];

    if (payload.head_teacher_id && headFlags.hasQualificationsTable) {
      await pool.query(
        `INSERT INTO teacher_subject_qualifications (tenant_id, teacher_id, subject_id, is_primary)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (teacher_id, subject_id)
         DO UPDATE SET is_primary = true, updated_at = NOW()`,
        [tenantId, payload.head_teacher_id, subject.id]
      );
    }

    if (payload.stream_ids && payload.stream_ids.length > 0) {
      const uniqueStreamIds = Array.from(new Set(payload.stream_ids.filter(Boolean)));
      for (const streamId of uniqueStreamIds) {
        await pool.query(
          `INSERT INTO subject_streams (subject_id, stream_id, is_core)
           VALUES ($1, $2, $3) ON CONFLICT (subject_id, stream_id) DO NOTHING`,
          [subject.id, streamId, !(payload.is_elective ?? false)]
        );
      }
    }

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'subject.created', 'subject', $3, $4)`,
      [tenantId, actorId, subject.id, JSON.stringify({ name: subject.name, code: subject.code })]
    );

    revalidateAcademicPaths(tenantSlug, subject.id);
    return { success: true, subject: formatSubjectRow(subject) };
  } catch (err: unknown) {
    console.error('createSubject error:', err);
    if (getErrorCode(err) === '23505') {
      return { success: false, error: `A subject with code "${payload.code || ''}" already exists in this school.` };
    }
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: updateSubject
// ─────────────────────────────────────────────────────────────

export async function updateSubject(
  tenantSlug: string,
  subjectId: string,
  payload: Partial<SubjectPayload>
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    // Verify subject belongs to authorized tenant before any updates
    const existingRes = await pool.query(
      `SELECT id, name, code, is_elective FROM subjects WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [subjectId, tenantId]
    );
    if (existingRes.rows.length === 0) {
      return { success: false, error: 'Subject not found in this school.' };
    }
    const existing = existingRes.rows[0];

    const headFlags = await getSubjectHeadSchemaFlags(pool);
    if (payload.head_teacher_id && !headFlags.hasHeadTeacherColumn) {
      return {
        success: false,
        error:
          'Please run migration 077_subject_heads_and_department_simplification.sql in Supabase before assigning Subject Heads.',
      };
    }

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'departments', id: payload.department_id, label: 'Department' },
      ...(payload.head_teacher_id
        ? [{ table: 'teachers' as const, id: payload.head_teacher_id, label: 'Subject Head' }]
        : []),
      ...(payload.stream_ids || []).map(streamId => ({
        table: 'curriculum_streams' as const,
        id: streamId,
        label: 'Curriculum stream',
      })),
    ]);

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let pIdx = 1;

    if (payload.name !== undefined) {
      if (!payload.name.trim()) return { success: false, error: 'Subject name cannot be empty.' };
      sets.push(`name = $${pIdx++}`);
      params.push(payload.name.trim());
    }
    if (payload.short_name !== undefined) {
      sets.push(`short_name = $${pIdx++}`);
      params.push(payload.short_name?.trim() || null);
    }
    if (payload.code !== undefined) {
      const cleaned = payload.code.trim().toUpperCase();
      const finalCode = cleaned
        ? cleaned
        : await ensureUniqueCode(pool, tenantId, generateCode(payload.name || existing.name), subjectId);
      sets.push(`code = $${pIdx++}`);
      params.push(finalCode);
    }
    if (payload.national_code !== undefined) {
      sets.push(`national_code = $${pIdx++}`);
      params.push(payload.national_code?.trim().toUpperCase() || null);
    }
    if (payload.exam_board_code !== undefined) {
      sets.push(`exam_board_code = $${pIdx++}`);
      params.push(payload.exam_board_code?.trim().toUpperCase() || null);
    }
    if (payload.description !== undefined) {
      sets.push(`description = $${pIdx++}`);
      params.push(payload.description?.trim() || null);
    }
    if (payload.category !== undefined) {
      sets.push(`category = $${pIdx++}`);
      params.push(payload.category);
    }
    if (payload.subject_type !== undefined) {
      sets.push(`subject_type_col = $${pIdx++}`);
      params.push(payload.subject_type);
    }
    if (payload.department_id !== undefined) {
      sets.push(`department_id = $${pIdx++}`);
      params.push(payload.department_id || null);
    }
    if (payload.head_teacher_id !== undefined && headFlags.hasHeadTeacherColumn) {
      sets.push(`head_teacher_id = $${pIdx++}`);
      params.push(payload.head_teacher_id || null);
    }
    if (payload.is_elective !== undefined) {
      sets.push(`is_elective = $${pIdx++}`);
      params.push(payload.is_elective);
    }
    if (payload.is_examinable !== undefined) {
      sets.push(`is_examinable = $${pIdx++}`);
      params.push(payload.is_examinable);
    }
    if (payload.default_periods_per_week !== undefined) {
      sets.push(`default_periods_per_week = $${pIdx++}`);
      params.push(Math.min(Math.max(Number(payload.default_periods_per_week), 1), 20));
    }
    if (payload.default_period_duration !== undefined) {
      sets.push(`default_period_duration = $${pIdx++}`);
      params.push(Math.min(Math.max(Number(payload.default_period_duration), 20), 120));
    }
    if (payload.max_class_size !== undefined) {
      sets.push(`max_class_size = $${pIdx++}`);
      params.push(payload.max_class_size ? Math.min(Math.max(Number(payload.max_class_size), 5), 300) : null);
    }

    params.push(subjectId, tenantId);
    await pool.query(
      `UPDATE subjects SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
      params
    );

    if (payload.head_teacher_id && headFlags.hasQualificationsTable) {
      await pool.query(
        `INSERT INTO teacher_subject_qualifications (tenant_id, teacher_id, subject_id, is_primary)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (teacher_id, subject_id)
         DO UPDATE SET is_primary = true, updated_at = NOW()`,
        [tenantId, payload.head_teacher_id, subjectId]
      );
    }

    // Sync stream memberships WITHOUT wiping existing is_core flags
    if (payload.stream_ids !== undefined) {
      const uniqueStreamIds = Array.from(new Set(payload.stream_ids.filter(Boolean)));
      if (uniqueStreamIds.length === 0) {
        await pool.query(
          `DELETE FROM subject_streams ss
           USING curriculum_streams cs
           WHERE ss.subject_id = $1
             AND ss.stream_id = cs.id
             AND cs.tenant_id = $2`,
          [subjectId, tenantId]
        );
      } else {
        await pool.query(
          `DELETE FROM subject_streams ss
           USING curriculum_streams cs
           WHERE ss.subject_id = $1
             AND ss.stream_id = cs.id
             AND cs.tenant_id = $2
             AND NOT (ss.stream_id = ANY($3::uuid[]))`,
          [subjectId, tenantId, uniqueStreamIds]
        );
        const defaultCore = !(payload.is_elective ?? existing.is_elective ?? false);
        for (const streamId of uniqueStreamIds) {
          await pool.query(
            `INSERT INTO subject_streams (subject_id, stream_id, is_core)
             VALUES ($1, $2, $3)
             ON CONFLICT (subject_id, stream_id) DO NOTHING`,
            [subjectId, streamId, defaultCore]
          );
        }
      }
    }

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'subject.updated', 'subject', $3, $4)`,
      [tenantId, actorId, subjectId, JSON.stringify(payload)]
    );

    revalidateAcademicPaths(tenantSlug, subjectId);
    return { success: true };
  } catch (err: unknown) {
    if (getErrorCode(err) === '23505') return { success: false, error: 'A subject with that code already exists.' };
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: archiveSubject (soft delete)
// ─────────────────────────────────────────────────────────────

export async function archiveSubject(
  tenantSlug: string,
  subjectId: string
): Promise<{ success: boolean; blocked?: boolean; reason?: string; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subjects', id: subjectId, label: 'Subject' },
    ]);

    const checkRes = await pool.query(
      `SELECT
          (SELECT COUNT(*) FROM student_subject_enrollments sse
            JOIN subject_offerings so ON so.id = sse.offering_id
            WHERE so.subject_id = $1 AND so.tenant_id = $2 AND sse.tenant_id = $2 AND sse.status = 'active') AS active_enrollments,
          (SELECT COUNT(*) FROM subject_offerings
            WHERE subject_id = $1 AND tenant_id = $2 AND status = 'active') AS active_offerings,
          (SELECT COUNT(*) FROM grades
            WHERE subject_id = $1 AND tenant_id = $2) AS grade_records`,
      [subjectId, tenantId]
    );

    const { active_enrollments, active_offerings, grade_records } = checkRes.rows[0];

    if (parseInt(active_enrollments, 10) > 0 || parseInt(active_offerings, 10) > 0) {
      return {
        success: false,
        blocked: true,
        reason: `This subject has ${active_offerings} active offering(s) and ${active_enrollments} enrolled student(s). Remove all active offerings before archiving.`,
      };
    }

    await pool.query(
      `UPDATE subjects
       SET is_active = false, archived_at = NOW(), archived_by = $3, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [subjectId, tenantId, actorId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'subject.archived', 'subject', $3, $4)`,
      [tenantId, actorId, subjectId, JSON.stringify({ grade_records, archived_at: new Date().toISOString() })]
    );

    revalidateAcademicPaths(tenantSlug, subjectId);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: restoreSubject
// ─────────────────────────────────────────────────────────────

export async function restoreSubject(
  tenantSlug: string,
  subjectId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subjects', id: subjectId, label: 'Subject' },
    ]);

    await pool.query(
      `UPDATE subjects
       SET is_active = true, archived_at = NULL, archived_by = NULL, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [subjectId, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id)
       VALUES ($1, $2, 'subject.restored', 'subject', $3)`,
      [tenantId, actorId, subjectId]
    );

    revalidateAcademicPaths(tenantSlug, subjectId);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: bulkCreateSubjects
// ─────────────────────────────────────────────────────────────

export async function bulkCreateSubjects(
  tenantSlug: string,
  rows: SubjectPayload[]
): Promise<{ success: boolean; created: number; errors: { row: number; error: string }[] }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  const pool = getPgPool();
  if (!pool) return { success: false, created: 0, errors: [{ row: 0, error: 'Database unavailable.' }] };

  const errors: { row: number; error: string }[] = [];
  let created = 0;

  if (!Array.isArray(rows) || rows.length === 0) {
    return { success: false, created: 0, errors: [{ row: 0, error: 'No subjects provided.' }] };
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    for (let i = 0; i < rows.length; i++) {
      const payload = rows[i];
      if (!payload?.name?.trim()) {
        errors.push({ row: i + 1, error: 'Subject name is required.' });
        continue;
      }

      const savepoint = `sp_subj_${i}`;
      await client.query(`SAVEPOINT ${savepoint}`);
      try {
        await assertTenantOwnedRecords(client, tenantId, [
          { table: 'departments', id: payload.department_id, label: 'Department' },
          ...(payload.stream_ids || []).map(streamId => ({
            table: 'curriculum_streams' as const,
            id: streamId,
            label: 'Curriculum stream',
          })),
        ]);

        const explicitCode = payload.code?.trim().toUpperCase();
        const code = explicitCode
          ? explicitCode
          : await ensureUniqueCode(client, tenantId, generateCode(payload.name));

        const res = await client.query(
          `INSERT INTO subjects (
              tenant_id, name, short_name, code, national_code, exam_board_code, description,
              category, subject_type_col, department_id, is_elective, is_examinable,
              default_periods_per_week, default_period_duration, max_class_size, is_active
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,true)
            ON CONFLICT (tenant_id, code) DO UPDATE SET
              name = EXCLUDED.name,
              short_name = COALESCE(EXCLUDED.short_name, subjects.short_name),
              national_code = COALESCE(EXCLUDED.national_code, subjects.national_code),
              exam_board_code = COALESCE(EXCLUDED.exam_board_code, subjects.exam_board_code),
              category = EXCLUDED.category,
              subject_type_col = EXCLUDED.subject_type_col,
              department_id = COALESCE(EXCLUDED.department_id, subjects.department_id),
              is_elective = EXCLUDED.is_elective,
              is_examinable = EXCLUDED.is_examinable,
              default_periods_per_week = EXCLUDED.default_periods_per_week,
              default_period_duration = EXCLUDED.default_period_duration,
              max_class_size = COALESCE(EXCLUDED.max_class_size, subjects.max_class_size),
              updated_at = NOW()
            RETURNING id`,
          [
            tenantId,
            payload.name.trim(),
            payload.short_name?.trim() || null,
            code,
            payload.national_code?.trim().toUpperCase() || null,
            payload.exam_board_code?.trim().toUpperCase() || null,
            payload.description?.trim() || null,
            payload.category || 'general',
            payload.subject_type || 'academic',
            payload.department_id || null,
            payload.is_elective ?? false,
            payload.is_examinable ?? false,
            Math.min(Math.max(Number(payload.default_periods_per_week ?? 4), 1), 20),
            Math.min(Math.max(Number(payload.default_period_duration ?? 40), 20), 120),
            payload.max_class_size ? Math.min(Math.max(Number(payload.max_class_size), 5), 300) : null,
          ]
        );

        const subjectId = res.rows[0].id;

        if (payload.stream_ids?.length) {
          for (const streamId of Array.from(new Set(payload.stream_ids.filter(Boolean)))) {
            await client.query(
              `INSERT INTO subject_streams (subject_id, stream_id, is_core)
               VALUES ($1, $2, $3) ON CONFLICT (subject_id, stream_id) DO NOTHING`,
              [subjectId, streamId, !(payload.is_elective ?? false)]
            );
          }
        }

        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
        created++;
      } catch (rowErr: unknown) {
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        errors.push({ row: i + 1, error: getErrorMessage(rowErr) });
      }
    }

    if (created > 0) {
      await client.query(
        `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
         VALUES ($1, $2, 'subject.bulk_imported', 'subject', NULL, $3)`,
        [tenantId, actorId, JSON.stringify({ created, failed: errors.length })]
      );
      await client.query('COMMIT');
    } else {
      await client.query('ROLLBACK');
    }

    revalidateAcademicPaths(tenantSlug);
    return { success: created > 0, created, errors };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    return { success: false, created: 0, errors: [{ row: 0, error: getErrorMessage(err) }] };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getCurriculumStreams
// ─────────────────────────────────────────────────────────────

export async function getCurriculumStreams(
  tenantSlug: string
): Promise<{ success: boolean; data: CurriculumStreamRecord[]; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT cs.*,
            (SELECT COUNT(DISTINCT ssr.subject_id) FROM stream_subject_rules ssr WHERE ssr.stream_id = cs.id AND ssr.tenant_id = cs.tenant_id AND ssr.is_active = true) AS rule_subject_count,
            (SELECT COUNT(*) FROM subject_streams ss WHERE ss.stream_id = cs.id) AS linked_subject_count,
            (SELECT COUNT(*) FROM student_stream_assignments ssa WHERE ssa.stream_id = cs.id AND ssa.tenant_id = cs.tenant_id AND ssa.status = 'active') AS student_count
         FROM curriculum_streams cs
         WHERE cs.tenant_id = $1 AND cs.is_active = true
         ORDER BY cs.sort_order ASC, cs.name ASC`,
        [tenantId]
      );
      return {
        success: true,
        data: res.rows.map((r: Record<string, unknown>) => ({
          ...r,
          subject_count: Math.max(parseInt(String(r.rule_subject_count || '0'), 10), parseInt(String(r.linked_subject_count || '0'), 10)),
          student_count: parseInt(String(r.student_count || '0'), 10),
        })) as CurriculumStreamRecord[],
      };
    }

    const { data, error } = await createAdminClient()
      .from('curriculum_streams')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('sort_order');
    if (error) throw error;
    return { success: true, data: (data || []) as unknown as CurriculumStreamRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: createCurriculumStream
// ─────────────────────────────────────────────────────────────

export async function createCurriculumStream(
  tenantSlug: string,
  payload: {
    code: string;
    name: string;
    description?: string;
    level?: string;
    sort_order?: number;
  }
): Promise<{ success: boolean; stream?: CurriculumStreamRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    if (!payload.code?.trim() || !payload.name?.trim()) {
      return { success: false, error: 'Stream code and name are required.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    const res = await pool.query(
      `INSERT INTO curriculum_streams (tenant_id, code, name, description, level, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       RETURNING *`,
      [
        tenantId,
        payload.code.trim().toUpperCase(),
        payload.name.trim(),
        payload.description?.trim() || null,
        payload.level || 'SSS',
        payload.sort_order ?? 0,
      ]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'stream.created', 'curriculum_stream', $3, $4)`,
      [tenantId, actorId, res.rows[0].id, JSON.stringify({ code: res.rows[0].code, name: res.rows[0].name })]
    );

    revalidateAcademicPaths(tenantSlug);
    return { success: true, stream: res.rows[0] };
  } catch (err: unknown) {
    if (getErrorCode(err) === '23505') {
      return { success: false, error: `A stream with code "${payload.code}" already exists.` };
    }
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: updateCurriculumStream
// ─────────────────────────────────────────────────────────────

export async function updateCurriculumStream(
  tenantSlug: string,
  streamId: string,
  payload: Partial<{
    code: string;
    name: string;
    description?: string;
    level?: string;
    sort_order?: number;
    is_active?: boolean;
  }>
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_streams', id: streamId, label: 'Curriculum stream' },
    ]);

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let pIdx = 1;

    if (payload.code !== undefined)        { sets.push(`code = $${pIdx++}`);        params.push(payload.code.trim().toUpperCase()); }
    if (payload.name !== undefined)        { sets.push(`name = $${pIdx++}`);        params.push(payload.name.trim()); }
    if (payload.description !== undefined) { sets.push(`description = $${pIdx++}`); params.push(payload.description?.trim() || null); }
    if (payload.level !== undefined)       { sets.push(`level = $${pIdx++}`);       params.push(payload.level); }
    if (payload.sort_order !== undefined)  { sets.push(`sort_order = $${pIdx++}`);  params.push(payload.sort_order); }
    if (payload.is_active !== undefined)   { sets.push(`is_active = $${pIdx++}`);   params.push(payload.is_active); }

    params.push(streamId, tenantId);
    await pool.query(
      `UPDATE curriculum_streams SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
      params
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'stream.updated', 'curriculum_stream', $3, $4)`,
      [tenantId, actorId, streamId, JSON.stringify(payload)]
    );

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    if (getErrorCode(err) === '23505') return { success: false, error: 'A stream with that code already exists.' };
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: deleteCurriculumStream
// ─────────────────────────────────────────────────────────────

export async function deleteCurriculumStream(
  tenantSlug: string,
  streamId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_streams', id: streamId, label: 'Curriculum stream' },
    ]);

    const studentCheck = await pool.query(
      `SELECT COUNT(*) FROM student_stream_assignments
       WHERE stream_id = $1 AND tenant_id = $2 AND status = 'active'`,
      [streamId, tenantId]
    );
    if (parseInt(studentCheck.rows[0].count, 10) > 0) {
      return {
        success: false,
        error: `Cannot deactivate stream: ${studentCheck.rows[0].count} student(s) are currently enrolled in it.`,
      };
    }

    await pool.query(
      `UPDATE curriculum_streams SET is_active = false, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
      [streamId, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id)
       VALUES ($1, $2, 'stream.deactivated', 'curriculum_stream', $3)`,
      [tenantId, actorId, streamId]
    );

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getStreamSubjectRules
// ─────────────────────────────────────────────────────────────

export async function getStreamSubjectRules(
  tenantSlug: string,
  streamId: string,
  academicYearId?: string
): Promise<{
  success: boolean;
  data: {
    id: string;
    stream_id: string;
    subject_id: string;
    subject_name: string;
    subject_code: string;
    academic_year_id?: string | null;
    rule_type: 'core' | 'elective';
    subject_tier?: SubjectTier | null;
    elective_group?: string;
    min_selections: number;
    max_selections: number;
    sort_order: number;
    is_active: boolean;
  }[];
  error?: string;
}> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

    const conditions = ['ssr.tenant_id = $1', 'ssr.stream_id = $2', 'ssr.is_active = true'];
    const params: unknown[] = [tenantId, streamId];

    if (academicYearId) {
      conditions.push('(ssr.academic_year_id IS NULL OR ssr.academic_year_id = $3)');
      params.push(academicYearId);
    }

    const res = await pool.query(
      `SELECT ssr.*, s.name AS subject_name, s.code AS subject_code
       FROM stream_subject_rules ssr
       JOIN subjects s ON s.id = ssr.subject_id AND s.tenant_id = ssr.tenant_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ssr.rule_type ASC, ssr.elective_group ASC NULLS FIRST, ssr.sort_order ASC, s.name ASC`,
      params
    );

    return {
      success: true,
      data: res.rows.map(r => ({
        ...r,
        subject_tier: inferSubjectTier({
          subject_tier: r.subject_tier,
          rule_type: r.rule_type,
          elective_group: r.elective_group,
        }),
      })),
    };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: upsertStreamSubjectRule
// ─────────────────────────────────────────────────────────────

export async function upsertStreamSubjectRule(
  tenantSlug: string,
  payload: {
    id?: string;
    stream_id: string;
    subject_id: string;
    academic_year_id?: string;
    rule_type: 'core' | 'elective';
    subject_tier?: SubjectTier | null;
    elective_group?: string;
    min_selections?: number;
    max_selections?: number;
    sort_order?: number;
  }
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const effectiveTier: SubjectTier | null = payload.subject_tier
    ? payload.subject_tier
    : payload.rule_type === 'core'
    ? 'core'
    : null;
  const effectiveRuleType: 'core' | 'elective' = effectiveTier
    ? subjectTierToRuleType(effectiveTier)
    : payload.rule_type;

  const bounds = validateSelectionBounds(effectiveRuleType, payload.min_selections, payload.max_selections);
  if (bounds.error) return { success: false, error: bounds.error };

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    await assertTenantOwnedRecords(client, tenantId, [
      { table: 'curriculum_streams', id: payload.stream_id, label: 'Curriculum stream' },
      { table: 'subjects', id: payload.subject_id, label: 'Subject' },
      { table: 'academic_years', id: payload.academic_year_id, label: 'Academic year' },
      { table: 'stream_subject_rules', id: payload.id, label: 'Stream rule' },
    ]);

    const defaultGroup = payload.subject_tier
      ? MBSSE_TIER_META[payload.subject_tier].electiveGroupName
      : 'Group A';
    const groupName = effectiveRuleType === 'elective'
      ? (payload.elective_group?.trim() || defaultGroup)
      : null;
    const yearId = payload.academic_year_id || null;
    const tierToPersist: SubjectTier = effectiveTier ?? inferSubjectTier({
      rule_type: effectiveRuleType,
      elective_group: groupName,
    });

    if (payload.id) {
      await client.query('SAVEPOINT sp_rule_tier_upd');
      try {
        await client.query(
          `UPDATE stream_subject_rules
           SET rule_type = $1, subject_tier = $2, elective_group = $3, min_selections = $4,
               max_selections = $5, sort_order = $6, is_active = true, updated_at = NOW()
           WHERE id = $7 AND tenant_id = $8`,
          [effectiveRuleType, tierToPersist, groupName, bounds.min, bounds.max, payload.sort_order ?? 0, payload.id, tenantId]
        );
        await client.query('RELEASE SAVEPOINT sp_rule_tier_upd');
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT sp_rule_tier_upd');
        if (getErrorCode(err) !== '42703') throw err;
        await client.query(
          `UPDATE stream_subject_rules
           SET rule_type = $1, elective_group = $2, min_selections = $3,
               max_selections = $4, sort_order = $5, is_active = true, updated_at = NOW()
           WHERE id = $6 AND tenant_id = $7`,
          [effectiveRuleType, groupName, bounds.min, bounds.max, payload.sort_order ?? 0, payload.id, tenantId]
        );
      }
    } else {
      // Safe upsert avoiding broken ON CONFLICT expression mismatch
      const existing = await client.query(
        `SELECT id FROM stream_subject_rules
         WHERE tenant_id = $1 AND stream_id = $2 AND subject_id = $3
           AND academic_year_id IS NOT DISTINCT FROM $4
         LIMIT 1`,
        [tenantId, payload.stream_id, payload.subject_id, yearId]
      );

      if (existing.rows.length > 0) {
        await client.query('SAVEPOINT sp_rule_tier_up');
        try {
          await client.query(
            `UPDATE stream_subject_rules
             SET rule_type = $1, subject_tier = $2, elective_group = $3, min_selections = $4,
                 max_selections = $5, sort_order = $6, is_active = true, updated_at = NOW()
             WHERE id = $7 AND tenant_id = $8`,
            [effectiveRuleType, tierToPersist, groupName, bounds.min, bounds.max, payload.sort_order ?? 0, existing.rows[0].id, tenantId]
          );
          await client.query('RELEASE SAVEPOINT sp_rule_tier_up');
        } catch (err) {
          await client.query('ROLLBACK TO SAVEPOINT sp_rule_tier_up');
          if (getErrorCode(err) !== '42703') throw err;
          await client.query(
            `UPDATE stream_subject_rules
             SET rule_type = $1, elective_group = $2, min_selections = $3,
                 max_selections = $4, sort_order = $5, is_active = true, updated_at = NOW()
             WHERE id = $6 AND tenant_id = $7`,
            [effectiveRuleType, groupName, bounds.min, bounds.max, payload.sort_order ?? 0, existing.rows[0].id, tenantId]
          );
        }
      } else {
        await client.query('SAVEPOINT sp_rule_tier_ins');
        try {
          await client.query(
            `INSERT INTO stream_subject_rules (
               tenant_id, stream_id, subject_id, academic_year_id,
               rule_type, subject_tier, elective_group, min_selections, max_selections, sort_order, is_active
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)`,
            [tenantId, payload.stream_id, payload.subject_id, yearId, effectiveRuleType, tierToPersist, groupName, bounds.min, bounds.max, payload.sort_order ?? 0]
          );
          await client.query('RELEASE SAVEPOINT sp_rule_tier_ins');
        } catch (err) {
          await client.query('ROLLBACK TO SAVEPOINT sp_rule_tier_ins');
          if (getErrorCode(err) !== '42703') throw err;
          await client.query(
            `INSERT INTO stream_subject_rules (
               tenant_id, stream_id, subject_id, academic_year_id,
               rule_type, elective_group, min_selections, max_selections, sort_order, is_active
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)`,
            [tenantId, payload.stream_id, payload.subject_id, yearId, effectiveRuleType, groupName, bounds.min, bounds.max, payload.sort_order ?? 0]
          );
        }
      }
    }

    // Keep all rows in the same elective group synchronized (prevents min/max drift)
    if (effectiveRuleType === 'elective' && groupName) {
      await client.query(
        `UPDATE stream_subject_rules
         SET min_selections = $1, max_selections = $2, updated_at = NOW()
         WHERE tenant_id = $3
           AND stream_id = $4
           AND rule_type = 'elective'
           AND lower(COALESCE(elective_group, '')) = lower($5)
           AND academic_year_id IS NOT DISTINCT FROM $6
           AND is_active = true`,
        [bounds.min, bounds.max, tenantId, payload.stream_id, groupName, yearId]
      );
    }

    // Mirror core/elective link into subject_streams for consistent badges
    await client.query(
      `INSERT INTO subject_streams (subject_id, stream_id, is_core)
       VALUES ($1, $2, $3)
       ON CONFLICT (subject_id, stream_id) DO UPDATE SET is_core = EXCLUDED.is_core`,
      [payload.subject_id, payload.stream_id, effectiveRuleType === 'core']
    );

    // Sync normalized subject_groups table if migration 071 is applied
    if (await hasSubjectGroupsTable(client)) {
      const normalizedName = effectiveRuleType === 'core' ? 'Core Subjects' : (groupName || 'Group A');
      const grpExisting = await client.query(
        `SELECT id FROM subject_groups
         WHERE tenant_id = $1
           AND stream_id IS NOT DISTINCT FROM $2
           AND academic_year_id IS NOT DISTINCT FROM $3
           AND lower(name) = lower($4)
         LIMIT 1`,
        [tenantId, payload.stream_id, yearId, normalizedName]
      );
      let groupId: string;
      if (grpExisting.rows.length > 0) {
        groupId = grpExisting.rows[0].id;
        await client.query(
          `UPDATE subject_groups
           SET rule_type = $1, min_selections = $2, max_selections = $3, is_active = true, updated_at = NOW()
           WHERE id = $4 AND tenant_id = $5`,
          [effectiveRuleType, bounds.min, bounds.max, groupId, tenantId]
        );
      } else {
        const ins = await client.query(
          `INSERT INTO subject_groups (
             tenant_id, stream_id, academic_year_id, name, rule_type, min_selections, max_selections, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           RETURNING id`,
          [tenantId, payload.stream_id, yearId, normalizedName, effectiveRuleType, bounds.min, bounds.max, actorId]
        );
        groupId = ins.rows[0].id;
      }

      await client.query(
        `UPDATE stream_subject_rules
         SET subject_group_id = $1
         WHERE tenant_id = $2
           AND stream_id = $3
           AND academic_year_id IS NOT DISTINCT FROM $4
           AND rule_type = $5
           AND (
             ($5 = 'core') OR lower(COALESCE(elective_group, '')) = lower($6)
           )`,
        [groupId, tenantId, payload.stream_id, yearId, effectiveRuleType, normalizedName]
      );
    }

    await client.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'stream_rule.upserted', 'stream_subject_rule', $3, $4)`,
      [
        tenantId,
        actorId,
        payload.stream_id,
        JSON.stringify({
          subject_id: payload.subject_id,
          rule_type: effectiveRuleType,
          subject_tier: tierToPersist,
          group: groupName,
          min: bounds.min,
          max: bounds.max,
        }),
      ]
    );

    await client.query('COMMIT');
    revalidateAcademicPaths(tenantSlug, payload.subject_id);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    return { success: false, error: getErrorMessage(err) };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: deleteStreamSubjectRule
// ─────────────────────────────────────────────────────────────

export async function deleteStreamSubjectRule(
  tenantSlug: string,
  ruleId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    const deleted = await pool.query(
      `DELETE FROM stream_subject_rules
       WHERE id = $1 AND tenant_id = $2
       RETURNING id, stream_id, subject_id, elective_group`,
      [ruleId, tenantId]
    );

    if (deleted.rows.length > 0) {
      await pool.query(
        `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, old_values)
         VALUES ($1, $2, 'stream_rule.deleted', 'stream_subject_rule', $3, $4)`,
        [tenantId, actorId, ruleId, JSON.stringify(deleted.rows[0])]
      );
    }

    revalidateAcademicPaths(tenantSlug, deleted.rows[0]?.subject_id);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getSubjectGroups (unified view over stream_subject_rules + subject_groups)
// ─────────────────────────────────────────────────────────────

export async function getSubjectGroups(
  tenantSlug: string,
  filters: { stream_id?: string; academic_year_id?: string; rule_type?: 'core' | 'elective' } = {}
): Promise<{ success: boolean; data: SubjectGroupRecord[]; normalizedTableReady: boolean; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, data: [], normalizedTableReady: false, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], normalizedTableReady: false, error: 'Database unavailable.' };

    const normalizedTableReady = await hasSubjectGroupsTable(pool);

    const conditions = ['ssr.tenant_id = $1', 'ssr.is_active = true', 'cs.is_active = true'];
    const params: unknown[] = [tenantId];
    let pIdx = 2;

    if (filters.stream_id) {
      conditions.push(`ssr.stream_id = $${pIdx++}`);
      params.push(filters.stream_id);
    }
    if (filters.academic_year_id) {
      conditions.push(`(ssr.academic_year_id IS NULL OR ssr.academic_year_id = $${pIdx++})`);
      params.push(filters.academic_year_id);
    }
    if (filters.rule_type) {
      conditions.push(`ssr.rule_type = $${pIdx++}`);
      params.push(filters.rule_type);
    }

    const res = await pool.query(
      `SELECT
          ssr.id AS rule_id,
          ssr.stream_id,
          cs.name AS stream_name,
          cs.code AS stream_code,
          ssr.academic_year_id,
          ay.name AS academic_year_name,
          ssr.rule_type,
          ssr.elective_group,
          ssr.min_selections,
          ssr.max_selections,
          ssr.sort_order,
          s.id AS subject_id,
          s.name AS subject_name,
          s.code AS subject_code,
          d.name AS department_name
       FROM stream_subject_rules ssr
       JOIN curriculum_streams cs ON cs.id = ssr.stream_id AND cs.tenant_id = ssr.tenant_id
       JOIN subjects s ON s.id = ssr.subject_id AND s.tenant_id = ssr.tenant_id
       LEFT JOIN departments d ON d.id = s.department_id AND d.tenant_id = ssr.tenant_id
       LEFT JOIN academic_years ay ON ay.id = ssr.academic_year_id AND ay.tenant_id = ssr.tenant_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY cs.sort_order ASC, cs.name ASC, ssr.rule_type ASC, ssr.elective_group ASC NULLS FIRST, ssr.sort_order ASC, s.name ASC`,
      params
    );

    const groupMap = new Map<string, SubjectGroupRecord>();
    const boundsTracker = new Map<string, Set<string>>();

    for (const row of res.rows) {
      const groupName = row.rule_type === 'core'
        ? 'Core Subjects'
        : (row.elective_group?.trim() || 'Group A');
      const key = `${row.stream_id}::${isValidGroupKeyPart(row.academic_year_id)}::${row.rule_type}::${groupName.toLowerCase()}`;

      if (!groupMap.has(key)) {
        groupMap.set(key, {
          key,
          stream_id: row.stream_id,
          stream_name: row.stream_name,
          stream_code: row.stream_code,
          academic_year_id: row.academic_year_id || null,
          academic_year_name: row.academic_year_name || null,
          grade_level: null,
          name: groupName,
          rule_type: row.rule_type,
          min_selections: Number(row.min_selections ?? 1),
          max_selections: Number(row.max_selections ?? 1),
          sort_order: Number(row.sort_order ?? 0),
          subjects: [],
          has_drift: false,
          is_persisted_entity: false,
        });
        boundsTracker.set(key, new Set());
      }

      const grp = groupMap.get(key)!;
      if (row.rule_type === 'elective') {
        boundsTracker.get(key)!.add(`${row.min_selections}-${row.max_selections}`);
        grp.has_drift = (boundsTracker.get(key)!.size > 1);
      }

      if (!grp.subjects.some(m => m.subject_id === row.subject_id)) {
        grp.subjects.push({
          rule_id: row.rule_id,
          subject_id: row.subject_id,
          subject_name: row.subject_name,
          subject_code: row.subject_code || 'NO-CODE',
          department_name: row.department_name || undefined,
        });
      }
    }

    // Merge metadata (id, description, code, grade_level, empty groups) if migration 071 is applied
    if (normalizedTableReady) {
      const sgConds = ['sg.tenant_id = $1', 'sg.is_active = true'];
      const sgParams: unknown[] = [tenantId];
      let sgIdx = 2;
      if (filters.stream_id) {
        sgConds.push(`sg.stream_id = $${sgIdx++}`);
        sgParams.push(filters.stream_id);
      }
      if (filters.academic_year_id) {
        sgConds.push(`(sg.academic_year_id IS NULL OR sg.academic_year_id = $${sgIdx++})`);
        sgParams.push(filters.academic_year_id);
      }
      if (filters.rule_type) {
        sgConds.push(`sg.rule_type = $${sgIdx++}`);
        sgParams.push(filters.rule_type);
      }

      const sgRes = await pool.query(
        `SELECT sg.*, cs.name AS stream_name, cs.code AS stream_code, ay.name AS academic_year_name
         FROM subject_groups sg
         LEFT JOIN curriculum_streams cs ON cs.id = sg.stream_id AND cs.tenant_id = sg.tenant_id
         LEFT JOIN academic_years ay ON ay.id = sg.academic_year_id AND ay.tenant_id = sg.tenant_id
         WHERE ${sgConds.join(' AND ')}
         ORDER BY sg.sort_order ASC, sg.name ASC`,
        sgParams
      );

      for (const sg of sgRes.rows) {
        if (!sg.stream_id) continue;
        const key = `${sg.stream_id}::${isValidGroupKeyPart(sg.academic_year_id)}::${sg.rule_type}::${String(sg.name).toLowerCase()}`;
        if (groupMap.has(key)) {
          const existing = groupMap.get(key)!;
          existing.id = sg.id;
          existing.code = sg.code;
          existing.description = sg.description;
          existing.grade_level = sg.grade_level;
          existing.sort_order = Number(sg.sort_order ?? existing.sort_order);
          existing.min_selections = Number(sg.min_selections ?? existing.min_selections);
          existing.max_selections = Number(sg.max_selections ?? existing.max_selections);
          existing.is_persisted_entity = true;
        } else {
          groupMap.set(key, {
            key,
            id: sg.id,
            stream_id: sg.stream_id,
            stream_name: sg.stream_name || 'Stream',
            stream_code: sg.stream_code || '',
            academic_year_id: sg.academic_year_id || null,
            academic_year_name: sg.academic_year_name || null,
            grade_level: sg.grade_level || null,
            name: sg.name,
            code: sg.code || null,
            description: sg.description || null,
            rule_type: sg.rule_type,
            min_selections: Number(sg.min_selections ?? 1),
            max_selections: Number(sg.max_selections ?? 1),
            sort_order: Number(sg.sort_order ?? 0),
            subjects: [],
            has_drift: false,
            is_persisted_entity: true,
          });
        }
      }
    }

    return {
      success: true,
      data: Array.from(groupMap.values()),
      normalizedTableReady,
    };
  } catch (err: unknown) {
    return { success: false, data: [], normalizedTableReady: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: saveSubjectGroup
// Creates or updates a Subject Group and atomically syncs all
// member rows in stream_subject_rules (eliminating min/max drift).
// ─────────────────────────────────────────────────────────────

export async function saveSubjectGroup(
  tenantSlug: string,
  payload: SaveSubjectGroupPayload
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  const trimmedName = payload.rule_type === 'core'
    ? (payload.name?.trim() || 'Core Subjects')
    : (payload.name?.trim() || '');

  if (!trimmedName) {
    return { success: false, error: 'Subject group name is required.' };
  }
  if (!payload.stream_id) {
    return { success: false, error: 'Please select a curriculum stream for this group.' };
  }

  const bounds = validateSelectionBounds(payload.rule_type, payload.min_selections, payload.max_selections);
  if (bounds.error) return { success: false, error: bounds.error };

  const uniqueSubjectIds = Array.from(new Set((payload.subject_ids || []).filter(Boolean)));
  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const normalizedReady = await hasSubjectGroupsTable(client);
    if (!normalizedReady && uniqueSubjectIds.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Add at least one subject to this group.' };
    }

    await assertTenantOwnedRecords(client, tenantId, [
      { table: 'curriculum_streams', id: payload.stream_id, label: 'Curriculum stream' },
      { table: 'academic_years', id: payload.academic_year_id || undefined, label: 'Academic year' },
      ...uniqueSubjectIds.map(sid => ({
        table: 'subjects' as const,
        id: sid,
        label: 'Subject',
      })),
    ]);

    const yearId = payload.academic_year_id || null;
    const origStreamId = payload.original_stream_id || payload.stream_id;
    const origYearId = payload.original_academic_year_id !== undefined ? (payload.original_academic_year_id || null) : yearId;
    const origRuleType = payload.original_rule_type || payload.rule_type;
    const origName = payload.original_name || trimmedName;
    const isRenameOrEdit = Boolean(payload.original_name || payload.id);

    // 1. Upsert normalized subject_groups record if migration 071 is applied
    let persistedGroupId: string | null = payload.id || null;
    if (normalizedReady) {
      if (persistedGroupId) {
        const upd = await client.query(
          `UPDATE subject_groups
           SET stream_id = $1, academic_year_id = $2, grade_level = $3,
               name = $4, code = $5, description = $6, rule_type = $7,
               min_selections = $8, max_selections = $9, sort_order = $10,
               is_active = true, updated_at = NOW()
           WHERE id = $11 AND tenant_id = $12
           RETURNING id`,
          [
            payload.stream_id, yearId, payload.grade_level?.trim() || null,
            trimmedName, payload.code?.trim().toUpperCase() || null, payload.description?.trim() || null,
            payload.rule_type, bounds.min, bounds.max, payload.sort_order ?? 0,
            persistedGroupId, tenantId,
          ]
        );
        if (upd.rows.length === 0) persistedGroupId = null;
      }

      if (!persistedGroupId) {
        const existingGrp = await client.query(
          `SELECT id FROM subject_groups
           WHERE tenant_id = $1
             AND stream_id IS NOT DISTINCT FROM $2
             AND academic_year_id IS NOT DISTINCT FROM $3
             AND lower(name) = lower($4)
           LIMIT 1`,
          [tenantId, payload.stream_id, yearId, trimmedName]
        );
        if (existingGrp.rows.length > 0) {
          persistedGroupId = existingGrp.rows[0].id;
          await client.query(
            `UPDATE subject_groups
             SET grade_level = $1, code = $2, description = $3, rule_type = $4,
                 min_selections = $5, max_selections = $6, sort_order = $7,
                 is_active = true, updated_at = NOW()
             WHERE id = $8 AND tenant_id = $9`,
            [
              payload.grade_level?.trim() || null, payload.code?.trim().toUpperCase() || null,
              payload.description?.trim() || null, payload.rule_type, bounds.min, bounds.max,
              payload.sort_order ?? 0, persistedGroupId, tenantId,
            ]
          );
        } else {
          const insGrp = await client.query(
            `INSERT INTO subject_groups (
               tenant_id, stream_id, academic_year_id, grade_level, name, code, description,
               rule_type, min_selections, max_selections, sort_order, is_active, created_by
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,$12)
             RETURNING id`,
            [
              tenantId, payload.stream_id, yearId, payload.grade_level?.trim() || null,
              trimmedName, payload.code?.trim().toUpperCase() || null, payload.description?.trim() || null,
              payload.rule_type, bounds.min, bounds.max, payload.sort_order ?? 0, actorId,
            ]
          );
          persistedGroupId = insGrp.rows[0].id;
        }
      }
    }

    // 2. Remove old rows belonging to the previous group identity that are no longer members
    if (isRenameOrEdit) {
      if (uniqueSubjectIds.length === 0) {
        await client.query(
          `DELETE FROM stream_subject_rules
           WHERE tenant_id = $1
             AND stream_id = $2
             AND academic_year_id IS NOT DISTINCT FROM $3
             AND rule_type = $4
             AND (
               ($4 = 'core') OR lower(COALESCE(elective_group, '')) = lower($5)
             )`,
          [tenantId, origStreamId, origYearId, origRuleType, origName]
        );
      } else {
        await client.query(
          `DELETE FROM stream_subject_rules
           WHERE tenant_id = $1
             AND stream_id = $2
             AND academic_year_id IS NOT DISTINCT FROM $3
             AND rule_type = $4
             AND (
               ($4 = 'core') OR lower(COALESCE(elective_group, '')) = lower($5)
             )
             AND NOT (subject_id = ANY($6::uuid[]))`,
          [tenantId, origStreamId, origYearId, origRuleType, origName, uniqueSubjectIds]
        );

        // If the group moved to another stream/year/type/name, clean old rows so we re-upsert under new identity
        const movedScope = origStreamId !== payload.stream_id || origYearId !== yearId;
        if (movedScope) {
          await client.query(
            `DELETE FROM stream_subject_rules
             WHERE tenant_id = $1
               AND stream_id = $2
               AND academic_year_id IS NOT DISTINCT FROM $3
               AND rule_type = $4
               AND (
                 ($4 = 'core') OR lower(COALESCE(elective_group, '')) = lower($5)
               )`,
            [tenantId, origStreamId, origYearId, origRuleType, origName]
          );
        }
      }
    }

    // 3. Upsert every member subject with uniform rules
    const electiveGroupLabel = payload.rule_type === 'elective' ? trimmedName : null;
    for (let i = 0; i < uniqueSubjectIds.length; i++) {
      const subjectId = uniqueSubjectIds[i];
      const existingRule = await client.query(
        `SELECT id FROM stream_subject_rules
         WHERE tenant_id = $1 AND stream_id = $2 AND subject_id = $3
           AND academic_year_id IS NOT DISTINCT FROM $4
         LIMIT 1`,
        [tenantId, payload.stream_id, subjectId, yearId]
      );

      if (existingRule.rows.length > 0) {
        if (normalizedReady) {
          await client.query(
            `UPDATE stream_subject_rules
             SET rule_type = $1, elective_group = $2, min_selections = $3,
                 max_selections = $4, sort_order = $5, subject_group_id = $6,
                 is_active = true, updated_at = NOW()
             WHERE id = $7 AND tenant_id = $8`,
            [payload.rule_type, electiveGroupLabel, bounds.min, bounds.max, i, persistedGroupId, existingRule.rows[0].id, tenantId]
          );
        } else {
          await client.query(
            `UPDATE stream_subject_rules
             SET rule_type = $1, elective_group = $2, min_selections = $3,
                 max_selections = $4, sort_order = $5, is_active = true, updated_at = NOW()
             WHERE id = $6 AND tenant_id = $7`,
            [payload.rule_type, electiveGroupLabel, bounds.min, bounds.max, i, existingRule.rows[0].id, tenantId]
          );
        }
      } else {
        if (normalizedReady) {
          await client.query(
            `INSERT INTO stream_subject_rules (
               tenant_id, stream_id, subject_id, academic_year_id,
               rule_type, elective_group, min_selections, max_selections,
               sort_order, subject_group_id, is_active
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)`,
            [tenantId, payload.stream_id, subjectId, yearId, payload.rule_type, electiveGroupLabel, bounds.min, bounds.max, i, persistedGroupId]
          );
        } else {
          await client.query(
            `INSERT INTO stream_subject_rules (
               tenant_id, stream_id, subject_id, academic_year_id,
               rule_type, elective_group, min_selections, max_selections,
               sort_order, is_active
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)`,
            [tenantId, payload.stream_id, subjectId, yearId, payload.rule_type, electiveGroupLabel, bounds.min, bounds.max, i]
          );
        }
      }

      // Keep subject_streams mirror accurate
      await client.query(
        `INSERT INTO subject_streams (subject_id, stream_id, is_core)
         VALUES ($1, $2, $3)
         ON CONFLICT (subject_id, stream_id) DO UPDATE SET is_core = EXCLUDED.is_core`,
        [subjectId, payload.stream_id, payload.rule_type === 'core']
      );
    }

    await client.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'subject_group.saved', 'subject_group', $3, $4)`,
      [
        tenantId,
        actorId,
        persistedGroupId || payload.stream_id,
        JSON.stringify({
          name: trimmedName,
          stream_id: payload.stream_id,
          rule_type: payload.rule_type,
          min_selections: bounds.min,
          max_selections: bounds.max,
          subject_count: uniqueSubjectIds.length,
        }),
      ]
    );

    await client.query('COMMIT');
    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    return { success: false, error: getErrorMessage(err) };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: deleteSubjectGroup
// ─────────────────────────────────────────────────────────────

export async function deleteSubjectGroup(
  tenantSlug: string,
  payload: {
    id?: string;
    stream_id: string;
    academic_year_id?: string | null;
    rule_type: 'core' | 'elective';
    name: string;
  }
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    await assertTenantOwnedRecords(client, tenantId, [
      { table: 'curriculum_streams', id: payload.stream_id, label: 'Curriculum stream' },
    ]);

    const yearId = payload.academic_year_id || null;

    await client.query(
      `DELETE FROM stream_subject_rules
       WHERE tenant_id = $1
         AND stream_id = $2
         AND academic_year_id IS NOT DISTINCT FROM $3
         AND rule_type = $4
         AND (
           ($4 = 'core') OR lower(COALESCE(elective_group, '')) = lower($5)
         )`,
      [tenantId, payload.stream_id, yearId, payload.rule_type, payload.name]
    );

    if (await hasSubjectGroupsTable(client)) {
      if (payload.id) {
        await client.query(
          `DELETE FROM subject_groups WHERE id = $1 AND tenant_id = $2`,
          [payload.id, tenantId]
        );
      } else {
        await client.query(
          `DELETE FROM subject_groups
           WHERE tenant_id = $1
             AND stream_id = $2
             AND academic_year_id IS NOT DISTINCT FROM $3
             AND lower(name) = lower($4)`,
          [tenantId, payload.stream_id, yearId, payload.name]
        );
      }
    }

    await client.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, old_values)
       VALUES ($1, $2, 'subject_group.deleted', 'subject_group', $3, $4)`,
      [tenantId, actorId, payload.id || payload.stream_id, JSON.stringify(payload)]
    );

    await client.query('COMMIT');
    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    return { success: false, error: getErrorMessage(err) };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: Cross-Subject Selection Rules (subject_selection_rules)
// ─────────────────────────────────────────────────────────────

export async function getSubjectSelectionRules(
  tenantSlug: string,
  filters: { stream_id?: string; rule_type?: SelectionRuleType } = {}
): Promise<{ success: boolean; data: SubjectSelectionRuleRecord[]; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

    const conditions = ['r.tenant_id = $1', 'r.is_active = true'];
    const params: unknown[] = [tenantId];
    let pIdx = 2;

    if (filters.stream_id) {
      conditions.push(`r.stream_id = $${pIdx++}`);
      params.push(filters.stream_id);
    }
    if (filters.rule_type) {
      conditions.push(`r.rule_type = $${pIdx++}`);
      params.push(filters.rule_type);
    }

    const res = await pool.query(
      `SELECT r.*,
          cs.name AS stream_name,
          s1.name AS subject_name,
          s1.code AS subject_code,
          s2.name AS target_subject_name,
          s2.code AS target_subject_code
       FROM subject_selection_rules r
       LEFT JOIN curriculum_streams cs ON cs.id = r.stream_id AND cs.tenant_id = r.tenant_id
       LEFT JOIN subjects s1 ON s1.id = r.subject_id AND s1.tenant_id = r.tenant_id
       LEFT JOIN subjects s2 ON s2.id = r.target_subject_id AND s2.tenant_id = r.tenant_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY r.rule_type ASC, r.created_at DESC`,
      params
    );

    return {
      success: true,
      data: res.rows.map((r: Record<string, unknown>) => ({
        ...r,
        created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at || ''),
        updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at || ''),
      })) as unknown as SubjectSelectionRuleRecord[],
    };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

export async function upsertSubjectSelectionRule(
  tenantSlug: string,
  payload: {
    id?: string;
    grade_level?: string | null;
    stream_id?: string | null;
    rule_type: SelectionRuleType;
    subject_id?: string | null;
    target_subject_id?: string | null;
    numeric_value?: number | null;
    description?: string | null;
  }
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const allowed: SelectionRuleType[] = [
      'mandatory', 'min_electives', 'max_electives', 'prerequisite', 'incompatible', 'stream_restriction',
    ];
    if (!allowed.includes(payload.rule_type)) {
      return { success: false, error: 'Invalid selection rule type.' };
    }
    if ((payload.rule_type === 'prerequisite' || payload.rule_type === 'incompatible')) {
      if (!payload.subject_id || !payload.target_subject_id) {
        return { success: false, error: 'Both primary and target subjects are required for this rule.' };
      }
      if (payload.subject_id === payload.target_subject_id) {
        return { success: false, error: 'Primary and target subjects must be different.' };
      }
    }
    if ((payload.rule_type === 'min_electives' || payload.rule_type === 'max_electives') && (!payload.numeric_value || payload.numeric_value < 0)) {
      return { success: false, error: 'A valid non-negative number is required.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_streams', id: payload.stream_id || undefined, label: 'Curriculum stream' },
      { table: 'subjects', id: payload.subject_id || undefined, label: 'Subject' },
      { table: 'subjects', id: payload.target_subject_id || undefined, label: 'Target subject' },
      { table: 'subject_selection_rules', id: payload.id || undefined, label: 'Selection rule' },
    ]);

    if (payload.id) {
      await pool.query(
        `UPDATE subject_selection_rules
         SET grade_level = $1, stream_id = $2, rule_type = $3,
             subject_id = $4, target_subject_id = $5, numeric_value = $6,
             description = $7, updated_at = NOW()
         WHERE id = $8 AND tenant_id = $9`,
        [
          payload.grade_level?.trim() || null,
          payload.stream_id || null,
          payload.rule_type,
          payload.subject_id || null,
          payload.target_subject_id || null,
          payload.numeric_value ?? null,
          payload.description?.trim() || null,
          payload.id,
          tenantId,
        ]
      );
    } else {
      await pool.query(
        `INSERT INTO subject_selection_rules (
           tenant_id, grade_level, stream_id, rule_type,
           subject_id, target_subject_id, numeric_value, description, is_active
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true)`,
        [
          tenantId,
          payload.grade_level?.trim() || null,
          payload.stream_id || null,
          payload.rule_type,
          payload.subject_id || null,
          payload.target_subject_id || null,
          payload.numeric_value ?? null,
          payload.description?.trim() || null,
        ]
      );
    }

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'subject_selection_rule.saved', 'subject_selection_rule', $3, $4)`,
      [tenantId, actorId, payload.id || payload.subject_id || null, JSON.stringify(payload)]
    );

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function deleteSubjectSelectionRule(
  tenantSlug: string,
  ruleId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await pool.query(
      `DELETE FROM subject_selection_rules WHERE id = $1 AND tenant_id = $2`,
      [ruleId, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id)
       VALUES ($1, $2, 'subject_selection_rule.deleted', 'subject_selection_rule', $3)`,
      [tenantId, actorId, ruleId]
    );

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getDepartments (convenience for subject forms)
// ─────────────────────────────────────────────────────────────

export async function getDepartments(
  tenantSlug: string
): Promise<{ success: boolean; data: { id: string; name: string }[]; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        'SELECT id, name FROM departments WHERE tenant_id = $1 ORDER BY name ASC',
        [tenantId]
      );
      return { success: true, data: res.rows };
    }

    const { data, error } = await createAdminClient()
      .from('departments')
      .select('id, name')
      .eq('tenant_id', tenantId)
      .order('name');
    if (error) throw error;
    return { success: true, data: (data || []) as { id: string; name: string }[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// SIERRA LEONE MBSSE SSSC CURRICULUM MODE & CATALOG SEEDER
// ─────────────────────────────────────────────────────────────

export async function getTenantCurriculumMode(
  tenantSlug: string
): Promise<{ success: boolean; mode: SssCurriculumMode; migration076Missing?: boolean; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, mode: 'flexible', error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  try {
    const pool = getPgPool();
    if (!pool) return { success: false, mode: 'flexible', error: 'Database unavailable.' };

    const res = await pool.query(
      `SELECT sss_curriculum_mode FROM public.tenants WHERE id = $1 LIMIT 1`,
      [tenantId]
    );
    const raw = String(res.rows[0]?.sss_curriculum_mode || 'flexible');
    const mode: SssCurriculumMode = raw === 'sl_mbsse_sssc' ? 'sl_mbsse_sssc' : 'flexible';
    return { success: true, mode };
  } catch (err: unknown) {
    if (getErrorCode(err) === '42703') {
      return { success: true, mode: 'flexible', migration076Missing: true };
    }
    return { success: false, mode: 'flexible', error: getErrorMessage(err) };
  }
}

export async function updateTenantCurriculumMode(
  tenantSlug: string,
  mode: SssCurriculumMode
): Promise<{ success: boolean; mode?: SssCurriculumMode; error?: string }> {
  if (mode !== 'flexible' && mode !== 'sl_mbsse_sssc') {
    return { success: false, error: 'Invalid SSS curriculum mode.' };
  }

  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await pool.query(
      `UPDATE public.tenants SET sss_curriculum_mode = $1 WHERE id = $2`,
      [mode, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'tenant.sss_curriculum_mode_updated', 'tenant', $3, $4)`,
      [tenantId, actorId, tenantId, JSON.stringify({ sss_curriculum_mode: mode })]
    );

    revalidateAcademicPaths(tenantSlug);
    revalidatePath(`/${tenantSlug}/admin/academics/electives`);
    revalidatePath(`/${tenantSlug}/student/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/offerings`);
    revalidatePath(`/${tenantSlug}/admin/academics/timetable`);

    return { success: true, mode };
  } catch (err: unknown) {
    if (getErrorCode(err) === '42703') {
      return {
        success: false,
        error: 'Database column tenants.sss_curriculum_mode is missing. Run migration 076_sl_sssc_curriculum_tiers.sql first.',
      };
    }
    return { success: false, error: getErrorMessage(err) };
  }
}

export interface SeedMbsseCatalogPayload {
  streamCodes: MbsseStreamCode[];
  includeOptionalLater?: boolean;
  optionalLaterCodes?: string[];
}

export interface SeedMbsseCatalogResult {
  success: boolean;
  streamsCreated: number;
  streamsReused: number;
  subjectsCreated: number;
  subjectsReused: number;
  rulesCreated: number;
  rulesReused: number;
  migration076Missing?: boolean;
  error?: string;
}

export async function seedMbsseCatalog(
  tenantSlug: string,
  payload: SeedMbsseCatalogPayload
): Promise<SeedMbsseCatalogResult> {
  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = authorization.target.tenantId;
  const actorId = authorization.user.id;

  const selectedCodes = new Set(payload.streamCodes || []);
  const targetStreams = MBSSE_SSSC_STREAMS.filter(s => selectedCodes.has(s.code));
  if (targetStreams.length === 0) {
    return {
      success: false,
      streamsCreated: 0,
      streamsReused: 0,
      subjectsCreated: 0,
      subjectsReused: 0,
      rulesCreated: 0,
      rulesReused: 0,
      error: 'Select at least one MBSSE SSSC stream to load.',
    };
  }

  const optionalCodeSet = new Set(payload.optionalLaterCodes || []);
  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      streamsCreated: 0,
      streamsReused: 0,
      subjectsCreated: 0,
      subjectsReused: 0,
      rulesCreated: 0,
      rulesReused: 0,
      error: 'Database unavailable.',
    };
  }

  const client = await pool.connect();
  let streamsCreated = 0;
  let streamsReused = 0;
  let subjectsCreated = 0;
  let subjectsReused = 0;
  let rulesCreated = 0;
  let rulesReused = 0;
  let migration076Missing = false;

  try {
    await client.query('BEGIN');

    for (const streamDef of targetStreams) {
      // Reuse existing stream by tenant + code (case-insensitive)
      const streamRes = await client.query(
        `SELECT id FROM curriculum_streams
         WHERE tenant_id = $1 AND upper(code) = upper($2)
         LIMIT 1`,
        [tenantId, streamDef.code]
      );

      let streamId: string;
      if (streamRes.rows.length > 0) {
        streamId = String(streamRes.rows[0].id);
        await client.query(
          `UPDATE curriculum_streams SET is_active = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
          [streamId, tenantId]
        );
        streamsReused += 1;
      } else {
        const insStream = await client.query(
          `INSERT INTO curriculum_streams (tenant_id, code, name, description, level, sort_order, is_active)
           VALUES ($1, $2, $3, $4, 'SSS', $5, true)
           RETURNING id`,
          [tenantId, streamDef.code, streamDef.name, streamDef.description, streamDef.sortOrder]
        );
        streamId = String(insStream.rows[0].id);
        streamsCreated += 1;
      }

      const subjectsToSeed = streamDef.subjects.filter(subj => {
        if (!subj.isOptionalLater) return true;
        if (optionalCodeSet.size > 0) return optionalCodeSet.has(subj.code);
        return Boolean(payload.includeOptionalLater);
      });

      for (let idx = 0; idx < subjectsToSeed.length; idx++) {
        const subj = subjectsToSeed[idx];

        // Reuse existing subject by tenant + case-insensitive name OR code
        const existingSubj = await client.query(
          `SELECT id FROM subjects
           WHERE tenant_id = $1
             AND (lower(name) = lower($2) OR (code IS NOT NULL AND upper(code) = upper($3)))
           LIMIT 1`,
          [tenantId, subj.name, subj.code]
        );

        let subjectId: string;
        if (existingSubj.rows.length > 0) {
          subjectId = String(existingSubj.rows[0].id);
          subjectsReused += 1;
        } else {
          const isElective = subj.tier !== 'core';
          await client.query('SAVEPOINT sp_mbsse_subj_ins');
          try {
            const insSubj = await client.query(
              `INSERT INTO subjects (
                 tenant_id, name, code, category, subject_type_col,
                 is_elective, is_examinable, default_periods_per_week, default_period_duration, is_active
               ) VALUES ($1, $2, $3, $4, 'academic', $5, true, 4, 40, true)
               RETURNING id`,
              [tenantId, subj.name, subj.code, subj.category, isElective]
            );
            await client.query('RELEASE SAVEPOINT sp_mbsse_subj_ins');
            subjectId = String(insSubj.rows[0].id);
          } catch (subjErr) {
            await client.query('ROLLBACK TO SAVEPOINT sp_mbsse_subj_ins');
            if (getErrorCode(subjErr) !== '42703') throw subjErr;
            const insFallback = await client.query(
              `INSERT INTO subjects (tenant_id, name, code, is_elective, is_active)
               VALUES ($1, $2, $3, $4, true)
               RETURNING id`,
              [tenantId, subj.name, subj.code, isElective]
            );
            subjectId = String(insFallback.rows[0].id);
          }
          subjectsCreated += 1;
        }

        // Idempotent stream_subject_rules insert (never overwrite existing rule)
        const existingRule = await client.query(
          `SELECT id FROM stream_subject_rules
           WHERE tenant_id = $1 AND stream_id = $2 AND subject_id = $3
             AND academic_year_id IS NULL
           LIMIT 1`,
          [tenantId, streamId, subjectId]
        );

        const ruleType = subjectTierToRuleType(subj.tier);
        const electiveGroup = ruleType === 'elective' ? MBSSE_TIER_META[subj.tier].electiveGroupName : null;
        const minSel = subj.tier === 'core' ? 3 : 1;
        const maxSel = subj.tier === 'core' ? 4 : 2;

        if (existingRule.rows.length > 0) {
          rulesReused += 1;
        } else {
          await client.query('SAVEPOINT sp_mbsse_rule_ins');
          try {
            await client.query(
              `INSERT INTO stream_subject_rules (
                 tenant_id, stream_id, subject_id, academic_year_id,
                 rule_type, subject_tier, elective_group, min_selections, max_selections, sort_order, is_active
               ) VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, $8, $9, true)`,
              [tenantId, streamId, subjectId, ruleType, subj.tier, electiveGroup, minSel, maxSel, idx + 1]
            );
            await client.query('RELEASE SAVEPOINT sp_mbsse_rule_ins');
          } catch (ruleErr) {
            await client.query('ROLLBACK TO SAVEPOINT sp_mbsse_rule_ins');
            if (getErrorCode(ruleErr) !== '42703') throw ruleErr;
            migration076Missing = true;
            await client.query(
              `INSERT INTO stream_subject_rules (
                 tenant_id, stream_id, subject_id, academic_year_id,
                 rule_type, elective_group, min_selections, max_selections, sort_order, is_active
               ) VALUES ($1, $2, $3, NULL, $4, $5, $6, $7, $8, true)`,
              [tenantId, streamId, subjectId, ruleType, electiveGroup, minSel, maxSel, idx + 1]
            );
          }
          rulesCreated += 1;
        }

        await client.query(
          `INSERT INTO subject_streams (subject_id, stream_id, is_core)
           VALUES ($1, $2, $3)
           ON CONFLICT (subject_id, stream_id) DO NOTHING`,
          [subjectId, streamId, subj.tier === 'core']
        );
      }
    }

    await client.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'mbsse.catalog_seeded', 'curriculum_stream', $3, $4)`,
      [
        tenantId,
        actorId,
        tenantId,
        JSON.stringify({
          streamCodes: targetStreams.map(s => s.code),
          streamsCreated,
          streamsReused,
          subjectsCreated,
          subjectsReused,
          rulesCreated,
          rulesReused,
          migration076Missing,
        }),
      ]
    );

    await client.query('COMMIT');
    revalidateAcademicPaths(tenantSlug);

    return {
      success: true,
      streamsCreated,
      streamsReused,
      subjectsCreated,
      subjectsReused,
      rulesCreated,
      rulesReused,
      migration076Missing,
    };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    return {
      success: false,
      streamsCreated,
      streamsReused,
      subjectsCreated,
      subjectsReused,
      rulesCreated,
      rulesReused,
      error: getErrorMessage(err),
    };
  } finally {
    client.release();
  }
}
