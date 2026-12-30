'use server';

import { revalidatePath } from 'next/cache';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import {
  type AssessmentComponentInput,
  type AssessmentComponentRecord,
  type CassComponentMappingInput,
  type CassComponentMappingRecord,
  type CassTargetSlot,
  deriveSummaryWeights,
  isValidCategory,
  normalizeComponentCode,
  synthesizeComponentsFromLegacyRule,
  validateAssessmentComponents,
  validateCassMapping,
} from '@/lib/academics/assessment-scoring';
import { formatSectionDisplayName } from '@/lib/academics/class-structure';

export type {
  AssessmentComponentInput,
  AssessmentComponentRecord,
  CassComponentMappingInput,
  CassComponentMappingRecord,
};

// ─────────────────────────────────────────────────────────────
// Shared Helpers
// ─────────────────────────────────────────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === '42703') return true;
  const msg = String(e.message || '');
  return (
    msg.includes('does not exist') &&
    (msg.includes('relation') || msg.includes('column'))
  );
}

const MIGRATION_HINT =
  'Run migration 062_academics_config_and_timetable.sql in Supabase to enable full persistence for this module.';
const SECTION_STREAM_MIGRATION_HINT =
  'Run migration 075_section_streams.sql in Supabase to enable linking section arms directly to curriculum streams.';

function toValidUuid(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

async function logAcademicAudit(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  actorId: string,
  action: string,
  entity: string,
  entityId: string | null,
  newValues: Record<string, unknown>
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO public.academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [tenantId, actorId, action, entity, entityId, JSON.stringify(newValues)]
    );
  } catch {
    // Audit logging must not block primary workflow if audit table is unavailable
  }
}

async function requireRead(tenantSlug: string) {
  return authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });
}

async function requireAcademicManage(tenantSlug: string) {
  return authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
}

async function requireExamConfigManage(tenantSlug: string) {
  return authorizeServerAction({
    permission: 'exams.categories.manage',
    requestedTenantSlug: tenantSlug,
  });
}

async function requireAllocationManage(tenantSlug: string) {
  return authorizeServerAction({
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  });
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface AcademicHubActivity {
  id: string;
  action: string;
  entity: string;
  actor_name: string;
  created_at: string;
}

export interface AcademicHubDepartmentProgress {
  id: string;
  name: string;
  subject_count: number;
  coverage_pct: number;
}

export interface AcademicHubStats {
  departments_count: number;
  subjects_count: number;
  classes_count: number;
  sections_count: number;
  total_capacity: number;
  class_enrollments_count: number;
  subject_enrollments_count: number;
  active_teachers_count: number;
  active_students_count: number;
  total_offerings_count: number;
  assigned_offerings_count: number;
  unassigned_offerings_count: number;
  published_curricula_count: number;
  total_curricula_count: number;
  active_streams_count: number;
  published_timetables_count: number;
  active_assessment_rule: {
    name: string;
    assignments_weight: number;
    project_weight: number;
    ca_weight: number;
    final_exam_weight: number;
    pass_mark: number;
  } | null;
  active_grading_scheme: {
    name: string;
    scale_type: string;
    band_count: number;
    top_band: string | null;
    bottom_band: string | null;
  } | null;
  department_progress: AcademicHubDepartmentProgress[];
  recent_activities: AcademicHubActivity[];
}

export interface ClassSectionItem {
  id: string;
  name: string;
  capacity: number;
  class_teacher_id: string | null;
  class_teacher_name: string | null;
  stream_id: string | null;
  stream_name: string | null;
  stream_code: string | null;
  enrollment_count: number;
  offering_count: number;
}

export interface ClassRecord {
  id: string;
  name: string;
  short_name: string | null;
  level: string;
  sort_order: number;
  capacity: number;
  supervisor_teacher_id: string | null;
  supervisor_name: string | null;
  enrollment_count: number;
  sections: ClassSectionItem[];
}

export interface ClassTeacherOption {
  id: string;
  full_name: string;
}

export interface ClassStreamOption {
  id: string;
  code: string;
  name: string;
  level: string | null;
  sort_order: number;
}

export interface AssessmentRuleRecord {
  id: string;
  name: string;
  description: string | null;
  academic_year_id: string | null;
  academic_year_name: string | null;
  term_id: string | null;
  term_name: string | null;
  assignments_weight: number;
  project_weight: number;
  ca_weight: number;
  final_exam_weight: number;
  pass_mark: number;
  applicable_class_levels: string[];
  applicable_subject_names: string[];
  version: number;
  parent_rule_id: string | null;
  is_locked: boolean;
  recorded_marks_count: number;
  is_default: boolean;
  is_active: boolean;
  updated_at: string;
  components: AssessmentComponentRecord[];
  cass_mappings: CassComponentMappingRecord[];
  cass_mapping_status: 'mapped' | 'unmapped' | 'invalid';
  cass_mapping_errors: string[];
}

export interface AssessmentScopeOption {
  id: string;
  name: string;
  academic_year_id?: string | null;
}

export interface GradingBandInput {
  letter: string;
  min_score: number;
  max_score: number;
  gpa_points: number;
  remark: string;
  is_pass: boolean;
}

export interface GradingBandRecord extends GradingBandInput {
  id: string;
  sort_order: number;
}

export interface GradingSchemeRecord {
  id: string;
  name: string;
  scale_type: 'waec_9' | 'gpa_4' | 'gpa_5' | 'percentage' | 'custom';
  description: string | null;
  is_default: boolean;
  is_active: boolean;
  bands: GradingBandRecord[];
}

export interface TimetableSlotDef {
  label: string;
  duration: number;
  isBreak: boolean;
}

export interface TimetableTemplateRecord {
  id: string;
  name: string;
  description: string;
  daysPerWeek: number;
  shift: 'morning' | 'afternoon' | 'full_day';
  startTime: string;
  slots: TimetableSlotDef[];
  isDefault: boolean;
}

export interface TimetableRuleRecord {
  id: string;
  name: string;
  type: 'teacher_availability' | 'room_capacity' | 'subject_consecutive' | 'double_period' | 'other';
  priority: number;
  active: boolean;
  description: string;
  config: Record<string, unknown>;
}

export interface TimetableEngineSettingsRecord {
  strictness: 'relaxed' | 'balanced' | 'strict';
  prioritizeTeacherAvailability: boolean;
  prioritizeRoomCapacity: boolean;
  allowConsecutiveSubjects: boolean;
  optimizationGoal: 'balance' | 'compact' | 'spread';
}

export interface TimetableEntryRecord {
  id: string;
  slotId: string;
  dayOfWeek: number;
  classSectionId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  subjectId: string;
  subject: string;
  roomName: string;
  color: string;
}

export interface TimetableRecord {
  id: string;
  name: string;
  academicYearId: string | null;
  academicYear: string;
  termId: string | null;
  status: 'draft' | 'published' | 'archived';
  templateId: string;
  templateName: string;
  entryCount: number;
  lastModified: string;
}

// ─────────────────────────────────────────────────────────────
// 1. ACADEMIC CONTROL HUB LIVE STATS
// ─────────────────────────────────────────────────────────────

export async function getAcademicHubStats(
  tenantSlug: string,
  academicYearId?: string
): Promise<{ success: boolean; data: AcademicHubStats | null; error?: string }> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) return { success: false, data: null, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: null, error: 'Tenant not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: null, error: 'Database pool unavailable.' };

  const yearId = toValidUuid(academicYearId);

  try {
    const [
      deptRes,
      subjRes,
      clsRes,
      secRes,
      teacherRes,
      studentRes,
      streamRes,
      classEnrollRes,
      subjEnrollRes,
      offeringsRes,
      currRes,
      auditRes,
    ] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.departments WHERE tenant_id = $1`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.subjects WHERE tenant_id = $1 AND COALESCE(is_active, true) = true`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt, COALESCE(SUM(capacity), 0)::int AS cap FROM public.classes WHERE tenant_id = $1`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt, COALESCE(SUM(capacity), 0)::int AS cap FROM public.sections WHERE tenant_id = $1`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.teachers WHERE tenant_id = $1 AND COALESCE(is_active, true) = true`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.students WHERE tenant_id = $1 AND COALESCE(is_active, true) = true`, [tenantId]),
      pool.query(`SELECT COUNT(*)::int AS cnt FROM public.curriculum_streams WHERE tenant_id = $1`, [tenantId]).catch(() => ({ rows: [{ cnt: 0 }] })),
      yearId
        ? pool.query(`SELECT COUNT(*)::int AS cnt FROM public.class_enrollments WHERE tenant_id = $1 AND academic_year_id = $2`, [tenantId, yearId])
        : pool.query(`SELECT COUNT(*)::int AS cnt FROM public.class_enrollments WHERE tenant_id = $1`, [tenantId]),
      yearId
        ? pool.query(`SELECT COUNT(*)::int AS cnt FROM public.student_subject_enrollments WHERE tenant_id = $1 AND academic_year_id = $2`, [tenantId, yearId]).catch(() => ({ rows: [{ cnt: 0 }] }))
        : pool.query(`SELECT COUNT(*)::int AS cnt FROM public.student_subject_enrollments WHERE tenant_id = $1`, [tenantId]).catch(() => ({ rows: [{ cnt: 0 }] })),
      yearId
        ? pool.query(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE teacher_id IS NOT NULL)::int AS assigned,
                    COUNT(*) FILTER (WHERE teacher_id IS NULL)::int AS unassigned
               FROM public.subject_offerings
              WHERE tenant_id = $1 AND academic_year_id = $2`,
            [tenantId, yearId]
          ).catch(() => ({ rows: [{ total: 0, assigned: 0, unassigned: 0 }] }))
        : pool.query(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE teacher_id IS NOT NULL)::int AS assigned,
                    COUNT(*) FILTER (WHERE teacher_id IS NULL)::int AS unassigned
               FROM public.subject_offerings
              WHERE tenant_id = $1`,
            [tenantId]
          ).catch(() => ({ rows: [{ total: 0, assigned: 0, unassigned: 0 }] })),
      pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'published')::int AS published
           FROM public.curriculum_versions
          WHERE tenant_id = $1`,
        [tenantId]
      ).catch(() => ({ rows: [{ total: 0, published: 0 }] })),
      pool.query(
        `SELECT l.id, l.action, l.entity, l.created_at,
                COALESCE(p.full_name, 'System Admin') AS actor_name
           FROM public.academic_audit_logs l
           LEFT JOIN public.profiles p ON p.id = l.actor_id
          WHERE l.tenant_id = $1
          ORDER BY l.created_at DESC
          LIMIT 6`,
        [tenantId]
      ).catch(() => ({ rows: [] })),
    ]);

    // Optional tables from migration 062 (fail gracefully if migration pending)
    let publishedTimetablesCount = 0;
    try {
      const ttRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM public.timetables WHERE tenant_id = $1 AND status = 'published'`,
        [tenantId]
      );
      publishedTimetablesCount = ttRes.rows[0]?.cnt ?? 0;
    } catch {
      publishedTimetablesCount = 0;
    }

    let activeAssessmentRule: AcademicHubStats['active_assessment_rule'] = null;
    try {
      const arRes = await pool.query(
        `SELECT name, assignments_weight, project_weight, ca_weight, final_exam_weight, pass_mark
           FROM public.assessment_rules
          WHERE tenant_id = $1 AND is_active = true
          ORDER BY is_default DESC, updated_at DESC
          LIMIT 1`,
        [tenantId]
      );
      if (arRes.rows[0]) activeAssessmentRule = arRes.rows[0];
    } catch {
      activeAssessmentRule = null;
    }

    let activeGradingScheme: AcademicHubStats['active_grading_scheme'] = null;
    try {
      const gsRes = await pool.query(
        `SELECT gs.id, gs.name, gs.scale_type,
                COUNT(gb.id)::int AS band_count,
                (SELECT letter FROM public.grading_bands WHERE scheme_id = gs.id ORDER BY max_score DESC LIMIT 1) AS top_band,
                (SELECT letter FROM public.grading_bands WHERE scheme_id = gs.id ORDER BY min_score ASC LIMIT 1) AS bottom_band
           FROM public.grading_schemes gs
           LEFT JOIN public.grading_bands gb ON gb.scheme_id = gs.id
          WHERE gs.tenant_id = $1 AND gs.is_active = true
          GROUP BY gs.id
          ORDER BY gs.is_default DESC, gs.updated_at DESC
          LIMIT 1`,
        [tenantId]
      );
      if (gsRes.rows[0]) {
        activeGradingScheme = {
          name: gsRes.rows[0].name,
          scale_type: gsRes.rows[0].scale_type,
          band_count: gsRes.rows[0].band_count,
          top_band: gsRes.rows[0].top_band || null,
          bottom_band: gsRes.rows[0].bottom_band || null,
        };
      }
    } catch {
      activeGradingScheme = null;
    }

    // Department coverage breakdown
    let departmentProgress: AcademicHubDepartmentProgress[] = [];
    try {
      const dpQuery = `
        SELECT d.id, d.name,
               COUNT(DISTINCT s.id)::int AS subject_count,
               COALESCE(ROUND(AVG(off_cov.pct))::int, 0) AS coverage_pct
          FROM public.departments d
          LEFT JOIN public.subjects s
            ON s.department_id = d.id
           AND s.tenant_id = d.tenant_id
           AND COALESCE(s.is_active, true) = true
          LEFT JOIN public.subject_offerings so
            ON so.subject_id = s.id
           AND so.tenant_id = d.tenant_id
           AND so.status = 'active'
           ${yearId ? 'AND so.academic_year_id = $2' : ''}
          LEFT JOIN LATERAL (
            SELECT
              CASE
                WHEN tc.total_topics > 0
                  THEN LEAST(100.0, (cc.completed_topics::numeric * 100.0) / tc.total_topics)
                ELSE NULL
              END AS pct
            FROM (
              SELECT cv_inner.id
              FROM public.curriculum_versions cv_inner
              WHERE cv_inner.tenant_id = so.tenant_id
                AND (
                  cv_inner.id = so.curriculum_version_id
                  OR (
                    so.curriculum_version_id IS NULL
                    AND cv_inner.subject_id = so.subject_id
                    AND cv_inner.academic_year_id = so.academic_year_id
                    AND cv_inner.status = 'published'
                  )
                )
              ORDER BY (cv_inner.id = so.curriculum_version_id) DESC, cv_inner.version DESC
              LIMIT 1
            ) cv
            CROSS JOIN LATERAL (
              SELECT COUNT(*)::int AS total_topics
              FROM public.curriculum_topics ct
              WHERE ct.curriculum_version_id = cv.id
            ) tc
            CROSS JOIN LATERAL (
              SELECT COUNT(*)::int AS completed_topics
              FROM public.curriculum_coverage_log ccl
              WHERE ccl.offering_id = so.id
                AND ccl.status = 'completed'
            ) cc
          ) off_cov ON so.id IS NOT NULL
         WHERE d.tenant_id = $1
         GROUP BY d.id, d.name
         ORDER BY subject_count DESC, d.name ASC
         LIMIT 6`;
      const dpRes = await pool.query(dpQuery, yearId ? [tenantId, yearId] : [tenantId]);
      departmentProgress = dpRes.rows.map(r => ({
        id: r.id,
        name: r.name,
        subject_count: r.subject_count ?? 0,
        coverage_pct: Math.min(100, Math.max(0, r.coverage_pct ?? 0)),
      }));
    } catch {
      try {
        const dpFallback = await pool.query(
          `SELECT d.id, d.name, COUNT(s.id)::int AS subject_count
             FROM public.departments d
             LEFT JOIN public.subjects s ON s.department_id = d.id AND s.tenant_id = d.tenant_id AND COALESCE(s.is_active, true) = true
            WHERE d.tenant_id = $1
            GROUP BY d.id, d.name
            ORDER BY subject_count DESC, d.name ASC
            LIMIT 6`,
          [tenantId]
        );
        departmentProgress = dpFallback.rows.map(r => ({
          id: r.id,
          name: r.name,
          subject_count: r.subject_count ?? 0,
          coverage_pct: 0,
        }));
      } catch {
        departmentProgress = [];
      }
    }

    const secCap = secRes.rows[0]?.cap ?? 0;
    const clsCap = clsRes.rows[0]?.cap ?? 0;

    return {
      success: true,
      data: {
        departments_count: deptRes.rows[0]?.cnt ?? 0,
        subjects_count: subjRes.rows[0]?.cnt ?? 0,
        classes_count: clsRes.rows[0]?.cnt ?? 0,
        sections_count: secRes.rows[0]?.cnt ?? 0,
        total_capacity: secCap > 0 ? secCap : clsCap,
        class_enrollments_count: classEnrollRes.rows[0]?.cnt ?? 0,
        subject_enrollments_count: subjEnrollRes.rows[0]?.cnt ?? 0,
        active_teachers_count: teacherRes.rows[0]?.cnt ?? 0,
        active_students_count: studentRes.rows[0]?.cnt ?? 0,
        total_offerings_count: offeringsRes.rows[0]?.total ?? 0,
        assigned_offerings_count: offeringsRes.rows[0]?.assigned ?? 0,
        unassigned_offerings_count: offeringsRes.rows[0]?.unassigned ?? 0,
        published_curricula_count: currRes.rows[0]?.published ?? 0,
        total_curricula_count: currRes.rows[0]?.total ?? 0,
        active_streams_count: streamRes.rows[0]?.cnt ?? 0,
        published_timetables_count: publishedTimetablesCount,
        active_assessment_rule: activeAssessmentRule,
        active_grading_scheme: activeGradingScheme,
        department_progress: departmentProgress,
        recent_activities: auditRes.rows.map(r => ({
          id: r.id,
          action: r.action,
          entity: r.entity,
          actor_name: r.actor_name,
          created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        })),
      },
    };
  } catch (err) {
    console.error('getAcademicHubStats error:', err);
    return { success: false, data: null, error: 'Failed to load academic hub statistics.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 2. CLASSES & SECTIONS REGISTRY
// ─────────────────────────────────────────────────────────────

export async function getClassesRegistry(
  tenantSlug: string
): Promise<{
  success: boolean;
  data: ClassRecord[];
  teachers: ClassTeacherOption[];
  streams: ClassStreamOption[];
  migrationNotice?: string;
  error?: string;
}> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) return { success: false, data: [], teachers: [], streams: [], error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: [], teachers: [], streams: [], error: 'Tenant not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: [], teachers: [], streams: [], error: 'Database pool unavailable.' };

  let migrationNotice: string | undefined;
  const appendNotice = (msg: string) => {
    migrationNotice = migrationNotice ? `${migrationNotice} ${msg}` : msg;
  };

  try {
    let classRows: Array<Record<string, unknown>> = [];
    try {
      const res = await pool.query(
        `SELECT c.id, c.name, c.short_name, c.sort_order, c.capacity,
                COALESCE(c.level, 'Senior Secondary') AS level,
                c.supervisor_teacher_id,
                COALESCE(NULLIF(TRIM(CONCAT(t.first_name, ' ', t.last_name)), ''), c.supervisor_name) AS supervisor_name
           FROM public.classes c
           LEFT JOIN public.teachers t ON t.id = c.supervisor_teacher_id AND t.tenant_id = c.tenant_id
          WHERE c.tenant_id = $1
          ORDER BY c.sort_order ASC, c.name ASC`,
        [tenantId]
      );
      classRows = res.rows;
    } catch (err) {
      if (isMissingSchemaError(err)) {
        appendNotice(MIGRATION_HINT);
        const fallbackRes = await pool.query(
          `SELECT id, name, short_name, sort_order, capacity
             FROM public.classes
            WHERE tenant_id = $1
            ORDER BY sort_order ASC, name ASC`,
          [tenantId]
        );
        classRows = fallbackRes.rows.map(r => ({
          ...r,
          level: 'Senior Secondary',
          supervisor_teacher_id: null,
          supervisor_name: null,
        }));
      } else {
        throw err;
      }
    }

    const currentYearRes = await pool
      .query(
        `SELECT id FROM public.academic_years
          WHERE tenant_id = $1
          ORDER BY COALESCE(is_current, false) DESC, start_date DESC NULLS LAST, created_at DESC
          LIMIT 1`,
        [tenantId]
      )
      .catch(() => ({ rows: [] as Array<{ id: string }> }));
    const activeYearId: string | null = currentYearRes.rows[0]?.id || null;

    let streamRows: ClassStreamOption[] = [];
    try {
      const sRes = await pool.query(
        `SELECT id, code, name, level, COALESCE(sort_order, 0)::int AS sort_order
           FROM public.curriculum_streams
          WHERE tenant_id = $1 AND COALESCE(is_active, true) = true
          ORDER BY COALESCE(sort_order, 0) ASC, name ASC`,
        [tenantId]
      );
      streamRows = sRes.rows.map(r => ({
        id: String(r.id),
        code: String(r.code),
        name: String(r.name),
        level: r.level ? String(r.level) : null,
        sort_order: Number(r.sort_order) || 0,
      }));
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    let sectionRows: Array<Record<string, unknown>> = [];
    try {
      const res = await pool.query(
        `SELECT s.id, s.class_id, s.name, s.capacity, s.class_teacher_id,
                s.stream_id,
                cs.name AS stream_name,
                cs.code AS stream_code,
                NULLIF(TRIM(CONCAT(t.first_name, ' ', t.last_name)), '') AS class_teacher_name,
                COUNT(DISTINCT ce.id) FILTER (
                  WHERE ce.id IS NOT NULL
                    AND st.id IS NOT NULL
                    AND COALESCE(ce.is_current, true) = true
                    AND ($2::uuid IS NULL OR ce.academic_year_id = $2)
                )::int AS enrollment_count,
                (
                  SELECT COUNT(*)::int
                    FROM public.subject_offerings so
                   WHERE so.section_id = s.id
                     AND so.tenant_id = s.tenant_id
                     AND ($2::uuid IS NULL OR so.academic_year_id = $2)
                     AND so.status = 'active'
                ) AS offering_count
           FROM public.sections s
           LEFT JOIN public.curriculum_streams cs ON cs.id = s.stream_id AND cs.tenant_id = s.tenant_id
           LEFT JOIN public.teachers t ON t.id = s.class_teacher_id AND t.tenant_id = s.tenant_id
           LEFT JOIN public.class_enrollments ce ON ce.section_id = s.id AND ce.tenant_id = s.tenant_id
           LEFT JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id AND st.is_active = true
          WHERE s.tenant_id = $1
          GROUP BY s.id, cs.name, cs.code, t.first_name, t.last_name
          ORDER BY s.name ASC`,
        [tenantId, activeYearId]
      );
      sectionRows = res.rows;
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      const errMsg = String((err as { message?: string })?.message || '');
      if (errMsg.includes('stream_id')) {
        appendNotice(SECTION_STREAM_MIGRATION_HINT);
      }
      try {
        const res = await pool.query(
          `SELECT s.id, s.class_id, s.name, s.capacity, s.class_teacher_id,
                  NULLIF(TRIM(CONCAT(t.first_name, ' ', t.last_name)), '') AS class_teacher_name,
                  COUNT(ce.id) FILTER (
                    WHERE ce.id IS NOT NULL
                      AND st.id IS NOT NULL
                      AND COALESCE(ce.is_current, true) = true
                      AND ($2::uuid IS NULL OR ce.academic_year_id = $2)
                  )::int AS enrollment_count
             FROM public.sections s
             LEFT JOIN public.teachers t ON t.id = s.class_teacher_id AND t.tenant_id = s.tenant_id
             LEFT JOIN public.class_enrollments ce ON ce.section_id = s.id AND ce.tenant_id = s.tenant_id
             LEFT JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id AND st.is_active = true
            WHERE s.tenant_id = $1
            GROUP BY s.id, t.first_name, t.last_name
            ORDER BY s.name ASC`,
          [tenantId, activeYearId]
        );
        sectionRows = res.rows.map(r => ({
          ...r,
          stream_id: null,
          stream_name: null,
          stream_code: null,
          offering_count: 0,
        }));
      } catch (err2) {
        if (!isMissingSchemaError(err2)) throw err2;
        const res = await pool.query(
          `SELECT s.id, s.class_id, s.name, s.capacity, s.class_teacher_id,
                  NULLIF(TRIM(CONCAT(t.first_name, ' ', t.last_name)), '') AS class_teacher_name,
                  COUNT(ce.id) FILTER (
                    WHERE ce.id IS NOT NULL
                      AND st.id IS NOT NULL
                      AND ($2::uuid IS NULL OR ce.academic_year_id = $2)
                  )::int AS enrollment_count
             FROM public.sections s
             LEFT JOIN public.teachers t ON t.id = s.class_teacher_id AND t.tenant_id = s.tenant_id
             LEFT JOIN public.class_enrollments ce ON ce.section_id = s.id AND ce.tenant_id = s.tenant_id
             LEFT JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id AND st.is_active = true
            WHERE s.tenant_id = $1
            GROUP BY s.id, t.first_name, t.last_name
            ORDER BY s.name ASC`,
          [tenantId, activeYearId]
        );
        sectionRows = res.rows.map(r => ({
          ...r,
          stream_id: null,
          stream_name: null,
          stream_code: null,
          offering_count: 0,
        }));
      }
    }

    const teachersRes = await pool.query(
      `SELECT id, TRIM(CONCAT(first_name, ' ', last_name)) AS full_name
         FROM public.teachers
        WHERE tenant_id = $1 AND COALESCE(is_active, true) = true
        ORDER BY first_name ASC, last_name ASC`,
      [tenantId]
    );

    const sectionsByClass = new Map<string, ClassSectionItem[]>();
    for (const row of sectionRows) {
      const classId = String(row.class_id);
      const list = sectionsByClass.get(classId) || [];
      list.push({
        id: String(row.id),
        name: String(row.name),
        capacity: Number(row.capacity) || 40,
        class_teacher_id: row.class_teacher_id ? String(row.class_teacher_id) : null,
        class_teacher_name: row.class_teacher_name ? String(row.class_teacher_name) : null,
        stream_id: row.stream_id ? String(row.stream_id) : null,
        stream_name: row.stream_name ? String(row.stream_name) : null,
        stream_code: row.stream_code ? String(row.stream_code) : null,
        enrollment_count: Number(row.enrollment_count) || 0,
        offering_count: Number(row.offering_count) || 0,
      });
      sectionsByClass.set(classId, list);
    }

    const data: ClassRecord[] = classRows.map(c => {
      const id = String(c.id);
      const sections = sectionsByClass.get(id) || [];
      const enrollmentCount = sections.reduce((sum, s) => sum + s.enrollment_count, 0);
      const sectionCap = sections.reduce((sum, s) => sum + s.capacity, 0);
      return {
        id,
        name: String(c.name),
        short_name: c.short_name ? String(c.short_name) : null,
        level: String(c.level || 'Senior Secondary'),
        sort_order: Number(c.sort_order) || 0,
        capacity: sectionCap > 0 ? sectionCap : Number(c.capacity) || 40,
        supervisor_teacher_id: c.supervisor_teacher_id ? String(c.supervisor_teacher_id) : null,
        supervisor_name: c.supervisor_name ? String(c.supervisor_name) : null,
        enrollment_count: enrollmentCount,
        sections,
      };
    });

    return {
      success: true,
      data,
      teachers: teachersRes.rows.map(r => ({ id: r.id, full_name: r.full_name || 'Unnamed Teacher' })),
      streams: streamRows,
      migrationNotice,
    };
  } catch (err) {
    console.error('getClassesRegistry error:', err);
    return { success: false, data: [], teachers: [], streams: [], error: 'Failed to load classes registry.' };
  }
}

export async function saveClassLevel(
  tenantSlug: string,
  payload: {
    id?: string;
    name: string;
    short_name?: string;
    level: string;
    capacity: number;
    sort_order?: number;
    supervisor_teacher_id?: string | null;
    supervisor_name?: string;
  }
): Promise<{ success: boolean; id?: string; error?: string }> {
  const auth = await requireAcademicManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const name = payload.name.trim();
  if (!name) return { success: false, error: 'Class level name is required.' };
  const capacity = Math.max(1, Math.min(2000, Math.round(Number(payload.capacity) || 40)));
  const sortOrder = Math.max(0, Math.min(999, Math.round(Number(payload.sort_order) || 0)));
  const level = payload.level?.trim() || 'Senior Secondary';
  const shortName = payload.short_name?.trim() || null;
  const supervisorTeacherId = toValidUuid(payload.supervisor_teacher_id);
  const supervisorName = payload.supervisor_name?.trim() || null;

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    if (supervisorTeacherId) {
      const tCheck = await pool.query(
        `SELECT id FROM public.teachers WHERE id = $1 AND tenant_id = $2`,
        [supervisorTeacherId, tenantId]
      );
      if (tCheck.rows.length === 0) {
        return { success: false, error: 'Selected supervisor does not belong to this school.' };
      }
    }

    const editId = toValidUuid(payload.id);
    if (editId) {
      try {
        const res = await pool.query(
          `UPDATE public.classes
              SET name = $1, short_name = $2, level = $3, capacity = $4,
                  sort_order = $5, supervisor_teacher_id = $6, supervisor_name = $7,
                  updated_at = NOW()
            WHERE id = $8 AND tenant_id = $9
            RETURNING id`,
          [name, shortName, level, capacity, sortOrder, supervisorTeacherId, supervisorName, editId, tenantId]
        );
        if (res.rows.length === 0) return { success: false, error: 'Class level not found.' };
      } catch (err) {
        if (isMissingSchemaError(err)) {
          await pool.query(
            `UPDATE public.classes
                SET name = $1, short_name = $2, capacity = $3, sort_order = $4, updated_at = NOW()
              WHERE id = $5 AND tenant_id = $6`,
            [name, shortName, capacity, sortOrder, editId, tenantId]
          );
        } else {
          throw err;
        }
      }
      await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'class.updated', 'class', editId, { name, level, capacity });
      revalidateClassPaths(tenantSlug);
      return { success: true, id: editId };
    }

    let createdId: string;
    try {
      const res = await pool.query(
        `INSERT INTO public.classes (tenant_id, name, short_name, level, capacity, sort_order, supervisor_teacher_id, supervisor_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [tenantId, name, shortName, level, capacity, sortOrder, supervisorTeacherId, supervisorName]
      );
      createdId = res.rows[0].id;
    } catch (err) {
      if (isMissingSchemaError(err)) {
        const res = await pool.query(
          `INSERT INTO public.classes (tenant_id, name, short_name, capacity, sort_order)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [tenantId, name, shortName, capacity, sortOrder]
        );
        createdId = res.rows[0].id;
      } else {
        throw err;
      }
    }

    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'class.created', 'class', createdId, { name, level, capacity });
    revalidateClassPaths(tenantSlug);
    return { success: true, id: createdId };
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (e.code === '23505') return { success: false, error: `A class named "${name}" already exists.` };
    console.error('saveClassLevel error:', err);
    return { success: false, error: 'Failed to save class level.' };
  }
}

export async function deleteClassLevel(
  tenantSlug: string,
  classId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAcademicManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const id = toValidUuid(classId);
  if (!tenantId || !id) return { success: false, error: 'Invalid class identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    const enrollCheck = await pool.query(
      `SELECT COUNT(*)::int AS cnt
         FROM public.class_enrollments ce
         JOIN public.sections s ON s.id = ce.section_id
        WHERE s.class_id = $1 AND ce.tenant_id = $2`,
      [id, tenantId]
    );
    if ((enrollCheck.rows[0]?.cnt ?? 0) > 0) {
      return { success: false, error: 'Cannot delete a class that has enrolled students. Reassign students first.' };
    }

    const res = await pool.query(
      `DELETE FROM public.classes WHERE id = $1 AND tenant_id = $2 RETURNING name`,
      [id, tenantId]
    );
    if (res.rows.length === 0) return { success: false, error: 'Class level not found.' };

    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'class.deleted', 'class', id, { name: res.rows[0].name });
    revalidateClassPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('deleteClassLevel error:', err);
    return { success: false, error: 'Failed to delete class level.' };
  }
}

function revalidateClassPaths(tenantSlug: string) {
  revalidatePath(`/${tenantSlug}/admin/academics/classes`);
  revalidatePath(`/${tenantSlug}/admin/academics`);
  revalidatePath(`/${tenantSlug}/admin/academics/stream-assignments`);
  revalidatePath(`/${tenantSlug}/admin/academics/offerings`);
  revalidatePath(`/${tenantSlug}/admin/academics/teacher-allocation`);
  revalidatePath(`/${tenantSlug}/admin/students/allocation`);
  revalidatePath(`/${tenantSlug}/admin/classes`);
}

async function syncOfferingsForSectionInternal(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  params: {
    tenantId: string;
    actorId: string;
    sectionId: string;
    streamId: string;
    academicYearId?: string | null;
  }
): Promise<{ createdCount: number; skippedCount: number; academicYearId: string | null }> {
  let academicYearId = params.academicYearId || null;
  if (!academicYearId) {
    const curYearRes = await pool.query(
      `SELECT id FROM public.academic_years
        WHERE tenant_id = $1
        ORDER BY COALESCE(is_current, false) DESC, start_date DESC NULLS LAST, created_at DESC
        LIMIT 1`,
      [params.tenantId]
    );
    academicYearId = curYearRes.rows[0]?.id ? String(curYearRes.rows[0].id) : null;
  }
  if (!academicYearId) {
    return { createdCount: 0, skippedCount: 0, academicYearId: null };
  }

  let candidateSubjects: Array<{
    subject_id: string;
    requirement_type: 'core' | 'elective' | 'applied' | 'everyday';
    legacy_requirement_type: 'core' | 'elective';
    elective_group: string | null;
    is_compulsory: boolean;
  }> = [];

  try {
    let rulesRes;
    try {
      rulesRes = await pool.query(
        `SELECT ssr.subject_id,
                ssr.rule_type::text AS rule_type,
                ssr.subject_tier,
                ssr.elective_group
           FROM public.stream_subject_rules ssr
           JOIN public.subjects s ON s.id = ssr.subject_id AND s.tenant_id = ssr.tenant_id
          WHERE ssr.tenant_id = $1
            AND ssr.stream_id = $2
            AND COALESCE(ssr.is_active, true) = true
            AND COALESCE(s.is_active, true) = true
            AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = $3)
          ORDER BY COALESCE(ssr.sort_order, 0) ASC, s.name ASC`,
        [params.tenantId, params.streamId, academicYearId]
      );
    } catch (tierErr) {
      if (!isMissingSchemaError(tierErr)) throw tierErr;
      rulesRes = await pool.query(
        `SELECT ssr.subject_id,
                ssr.rule_type::text AS rule_type,
                NULL::text AS subject_tier,
                ssr.elective_group
           FROM public.stream_subject_rules ssr
           JOIN public.subjects s ON s.id = ssr.subject_id AND s.tenant_id = ssr.tenant_id
          WHERE ssr.tenant_id = $1
            AND ssr.stream_id = $2
            AND COALESCE(ssr.is_active, true) = true
            AND COALESCE(s.is_active, true) = true
            AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = $3)
          ORDER BY COALESCE(ssr.sort_order, 0) ASC, s.name ASC`,
        [params.tenantId, params.streamId, academicYearId]
      );
    }
    candidateSubjects = rulesRes.rows.map(r => {
      const rawTier = String(r.subject_tier || '').toLowerCase().trim();
      const isCore = rawTier ? rawTier === 'core' : String(r.rule_type || 'core') === 'core';
      const requirementType: 'core' | 'elective' | 'applied' | 'everyday' =
        rawTier === 'core' || rawTier === 'applied' || rawTier === 'everyday'
          ? rawTier
          : isCore
          ? 'core'
          : 'elective';
      return {
        subject_id: String(r.subject_id),
        requirement_type: requirementType,
        legacy_requirement_type: isCore ? 'core' : 'elective',
        elective_group: r.elective_group ? String(r.elective_group) : null,
        is_compulsory: isCore,
      };
    });
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  // Fallback to legacy subject_streams mapping if no stream_subject_rules are configured
  if (candidateSubjects.length === 0) {
    try {
      const legacyRes = await pool.query(
        `SELECT ss.subject_id, COALESCE(ss.is_core, true) AS is_core
           FROM public.subject_streams ss
           JOIN public.subjects s ON s.id = ss.subject_id AND s.tenant_id = $1
          WHERE ss.stream_id = $2
            AND COALESCE(s.is_active, true) = true
          ORDER BY s.name ASC`,
        [params.tenantId, params.streamId]
      );
      candidateSubjects = legacyRes.rows.map(r => {
        const isCore = Boolean(r.is_core);
        return {
          subject_id: String(r.subject_id),
          requirement_type: isCore ? 'core' : 'elective',
          legacy_requirement_type: isCore ? 'core' : 'elective',
          elective_group: null,
          is_compulsory: isCore,
        };
      });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }
  }

  let createdCount = 0;
  let skippedCount = 0;

  for (const subj of candidateSubjects) {
    try {
      const ins = await pool.query(
        `INSERT INTO public.subject_offerings (
            tenant_id, academic_year_id, subject_id, section_id, stream_id,
            periods_per_week, duration_minutes, is_compulsory,
            requirement_type, elective_group, status, created_by
          )
         SELECT $1, $2, $3, $4, $5, 4, 40, $6, $7, $8, 'active', $9
          WHERE NOT EXISTS (
            SELECT 1 FROM public.subject_offerings
             WHERE tenant_id = $1
               AND academic_year_id = $2
               AND subject_id = $3
               AND section_id = $4
               AND term_id IS NULL
          )
         RETURNING id`,
        [
          params.tenantId,
          academicYearId,
          subj.subject_id,
          params.sectionId,
          params.streamId,
          subj.is_compulsory,
          subj.requirement_type,
          subj.elective_group,
          params.actorId,
        ]
      );
      if (ins.rows.length > 0) createdCount++;
      else skippedCount++;
    } catch (err) {
      const errCode = (err as { code?: string })?.code;
      if (errCode === '23514' && subj.requirement_type !== subj.legacy_requirement_type) {
        const ins = await pool.query(
          `INSERT INTO public.subject_offerings (
              tenant_id, academic_year_id, subject_id, section_id, stream_id,
              periods_per_week, duration_minutes, is_compulsory,
              requirement_type, elective_group, status, created_by
            )
           SELECT $1, $2, $3, $4, $5, 4, 40, $6, $7, $8, 'active', $9
            WHERE NOT EXISTS (
              SELECT 1 FROM public.subject_offerings
               WHERE tenant_id = $1
                 AND academic_year_id = $2
                 AND subject_id = $3
                 AND section_id = $4
                 AND term_id IS NULL
            )
           RETURNING id`,
          [
            params.tenantId,
            academicYearId,
            subj.subject_id,
            params.sectionId,
            params.streamId,
            subj.is_compulsory,
            subj.legacy_requirement_type,
            subj.elective_group,
            params.actorId,
          ]
        );
        if (ins.rows.length > 0) createdCount++;
        else skippedCount++;
      } else if (isMissingSchemaError(err)) {
        const ins = await pool.query(
          `INSERT INTO public.subject_offerings (
              tenant_id, academic_year_id, subject_id, section_id, stream_id,
              periods_per_week, duration_minutes, is_compulsory, status, created_by
            )
           SELECT $1, $2, $3, $4, $5, 4, 40, $6, 'active', $7
            WHERE NOT EXISTS (
              SELECT 1 FROM public.subject_offerings
               WHERE tenant_id = $1
                 AND academic_year_id = $2
                 AND subject_id = $3
                 AND section_id = $4
                 AND term_id IS NULL
            )
           RETURNING id`,
          [
            params.tenantId,
            academicYearId,
            subj.subject_id,
            params.sectionId,
            params.streamId,
            subj.is_compulsory,
            params.actorId,
          ]
        );
        if (ins.rows.length > 0) createdCount++;
        else skippedCount++;
      } else {
        throw err;
      }
    }
  }

  return { createdCount, skippedCount, academicYearId };
}

export async function addClassSection(
  tenantSlug: string,
  payload: {
    class_id: string;
    name: string;
    capacity: number;
    class_teacher_id?: string | null;
    stream_id?: string | null;
    sync_offerings?: boolean;
  }
): Promise<{ success: boolean; id?: string; syncedOfferingsCount?: number; error?: string }> {
  const auth = await requireAcademicManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const classId = toValidUuid(payload.class_id);
  const name = payload.name.trim();
  if (!tenantId || !classId || !name) return { success: false, error: 'Class and section arm label are required.' };

  const capacity = Math.max(1, Math.min(500, Math.round(Number(payload.capacity) || 40)));
  const teacherId = toValidUuid(payload.class_teacher_id);
  const streamId = toValidUuid(payload.stream_id);

  if (payload.stream_id && !streamId) {
    return { success: false, error: 'Invalid stream identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  let streamName: string | null = null;
  let className = '';

  try {
    const clsCheck = await pool.query(
      `SELECT id, name FROM public.classes WHERE id = $1 AND tenant_id = $2`,
      [classId, tenantId]
    );
    if (clsCheck.rows.length === 0) return { success: false, error: 'Parent class not found.' };
    className = String(clsCheck.rows[0].name);

    if (teacherId) {
      const tCheck = await pool.query(
        `SELECT id FROM public.teachers WHERE id = $1 AND tenant_id = $2`,
        [teacherId, tenantId]
      );
      if (tCheck.rows.length === 0) return { success: false, error: 'Selected teacher does not belong to this school.' };
    }

    if (streamId) {
      const stCheck = await pool.query(
        `SELECT id, name FROM public.curriculum_streams WHERE id = $1 AND tenant_id = $2 AND COALESCE(is_active, true) = true`,
        [streamId, tenantId]
      );
      if (stCheck.rows.length === 0) {
        return { success: false, error: 'Selected stream does not belong to this school or is inactive.' };
      }
      streamName = String(stCheck.rows[0].name);
    }

    let createdId: string;
    try {
      const res = await pool.query(
        `INSERT INTO public.sections (tenant_id, class_id, name, capacity, class_teacher_id, stream_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [tenantId, classId, name, capacity, teacherId, streamId]
      );
      createdId = res.rows[0].id;
    } catch (err) {
      if (isMissingSchemaError(err)) {
        if (streamId) {
          return { success: false, error: SECTION_STREAM_MIGRATION_HINT };
        }
        const res = await pool.query(
          `INSERT INTO public.sections (tenant_id, class_id, name, capacity, class_teacher_id)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [tenantId, classId, name, capacity, teacherId]
        );
        createdId = res.rows[0].id;
      } else {
        throw err;
      }
    }

    let syncedOfferingsCount = 0;
    if (streamId && payload.sync_offerings) {
      const syncRes = await syncOfferingsForSectionInternal(pool, {
        tenantId,
        actorId: auth.authContext.actorId,
        sectionId: createdId,
        streamId,
      });
      syncedOfferingsCount = syncRes.createdCount;
    }

    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'section.created', 'section', createdId, {
      class_id: classId,
      stream_id: streamId,
      name,
      display_name: formatSectionDisplayName(className, name, streamName),
      capacity,
      synced_offerings_count: syncedOfferingsCount,
    });
    revalidateClassPaths(tenantSlug);
    return { success: true, id: createdId, syncedOfferingsCount };
  } catch (err) {
    const e = err as { code?: string };
    if (e.code === '23505') {
      return {
        success: false,
        error: streamName
          ? `Section "${name}" already exists in ${className || 'this class'} (${streamName} stream).`
          : `Section "${name}" already exists in ${className || 'this class'}.`,
      };
    }
    console.error('addClassSection error:', err);
    return { success: false, error: 'Failed to create section arm.' };
  }
}

export async function updateClassSection(
  tenantSlug: string,
  payload: {
    id: string;
    name: string;
    capacity: number;
    class_teacher_id?: string | null;
    stream_id?: string | null;
  }
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAcademicManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const sectionId = toValidUuid(payload.id);
  const name = payload.name.trim();
  if (!tenantId || !sectionId || !name) {
    return { success: false, error: 'Section identifier and arm label are required.' };
  }

  const capacity = Math.max(1, Math.min(500, Math.round(Number(payload.capacity) || 40)));
  const teacherId = toValidUuid(payload.class_teacher_id);
  const shouldUpdateStream = payload.stream_id !== undefined;
  const streamId = shouldUpdateStream ? toValidUuid(payload.stream_id) : null;

  if (payload.stream_id && !streamId) {
    return { success: false, error: 'Invalid stream identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  let streamName: string | null = null;

  try {
    if (teacherId) {
      const tCheck = await pool.query(
        `SELECT id FROM public.teachers WHERE id = $1 AND tenant_id = $2`,
        [teacherId, tenantId]
      );
      if (tCheck.rows.length === 0) {
        return { success: false, error: 'Selected teacher does not belong to this school.' };
      }
    }

    if (shouldUpdateStream && streamId) {
      const stCheck = await pool.query(
        `SELECT id, name FROM public.curriculum_streams WHERE id = $1 AND tenant_id = $2`,
        [streamId, tenantId]
      );
      if (stCheck.rows.length === 0) {
        return { success: false, error: 'Selected stream does not belong to this school.' };
      }
      streamName = String(stCheck.rows[0].name);
    }

    let updatedClassId: string;
    try {
      const res = shouldUpdateStream
        ? await pool.query(
            `UPDATE public.sections
                SET name = $1,
                    capacity = $2,
                    class_teacher_id = $3,
                    stream_id = $4,
                    updated_at = NOW()
              WHERE id = $5 AND tenant_id = $6
              RETURNING id, class_id`,
            [name, capacity, teacherId, streamId, sectionId, tenantId]
          )
        : await pool.query(
            `UPDATE public.sections
                SET name = $1,
                    capacity = $2,
                    class_teacher_id = $3,
                    updated_at = NOW()
              WHERE id = $4 AND tenant_id = $5
              RETURNING id, class_id`,
            [name, capacity, teacherId, sectionId, tenantId]
          );
      if (res.rows.length === 0) {
        return { success: false, error: 'Section arm not found.' };
      }
      updatedClassId = res.rows[0].class_id;
    } catch (err) {
      if (isMissingSchemaError(err)) {
        if (shouldUpdateStream && streamId) {
          return { success: false, error: SECTION_STREAM_MIGRATION_HINT };
        }
        const res = await pool.query(
          `UPDATE public.sections
              SET name = $1,
                  capacity = $2,
                  class_teacher_id = $3,
                  updated_at = NOW()
            WHERE id = $4 AND tenant_id = $5
            RETURNING id, class_id`,
          [name, capacity, teacherId, sectionId, tenantId]
        );
        if (res.rows.length === 0) {
          return { success: false, error: 'Section arm not found.' };
        }
        updatedClassId = res.rows[0].class_id;
      } else {
        throw err;
      }
    }

    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'section.updated', 'section', sectionId, {
      class_id: updatedClassId,
      ...(shouldUpdateStream ? { stream_id: streamId } : {}),
      name,
      capacity,
      class_teacher_id: teacherId,
    });
    revalidateClassPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    const e = err as { code?: string };
    if (e.code === '23505') {
      return {
        success: false,
        error: streamName
          ? `Section "${name}" already exists in this class (${streamName} stream).`
          : `Section "${name}" already exists in this class.`,
      };
    }
    console.error('updateClassSection error:', err);
    return { success: false, error: 'Failed to update section arm.' };
  }
}

export async function syncSectionStreamOfferings(
  tenantSlug: string,
  sectionId: string,
  academicYearId?: string | null
): Promise<{ success: boolean; createdCount: number; skippedCount: number; error?: string }> {
  const auth = await requireAcademicManage(tenantSlug);
  if (!auth.ok) return { success: false, createdCount: 0, skippedCount: 0, error: auth.error };

  const tenantId = auth.target.tenantId;
  const secId = toValidUuid(sectionId);
  const yearId = toValidUuid(academicYearId);
  if (!tenantId || !secId) {
    return { success: false, createdCount: 0, skippedCount: 0, error: 'Invalid section identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, createdCount: 0, skippedCount: 0, error: 'Database pool unavailable.' };

  try {
    let secRes;
    try {
      secRes = await pool.query(
        `SELECT s.id, s.name, s.stream_id, cs.name AS stream_name
           FROM public.sections s
           LEFT JOIN public.curriculum_streams cs ON cs.id = s.stream_id AND cs.tenant_id = s.tenant_id
          WHERE s.id = $1 AND s.tenant_id = $2`,
        [secId, tenantId]
      );
    } catch (err) {
      if (isMissingSchemaError(err)) {
        return { success: false, createdCount: 0, skippedCount: 0, error: SECTION_STREAM_MIGRATION_HINT };
      }
      throw err;
    }

    if (secRes.rows.length === 0) {
      return { success: false, createdCount: 0, skippedCount: 0, error: 'Section arm not found.' };
    }
    const streamId = secRes.rows[0].stream_id ? String(secRes.rows[0].stream_id) : null;
    if (!streamId) {
      return {
        success: false,
        createdCount: 0,
        skippedCount: 0,
        error: 'Link this section to a curriculum stream before syncing stream subjects.',
      };
    }

    const result = await syncOfferingsForSectionInternal(pool, {
      tenantId,
      actorId: auth.authContext.actorId,
      sectionId: secId,
      streamId,
      academicYearId: yearId,
    });

    if (!result.academicYearId) {
      return {
        success: false,
        createdCount: 0,
        skippedCount: 0,
        error: 'No academic year found. Create an academic year first before syncing offerings.',
      };
    }

    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'section.offerings_synced', 'section', secId, {
      stream_id: streamId,
      stream_name: secRes.rows[0].stream_name || null,
      academic_year_id: result.academicYearId,
      created_count: result.createdCount,
      skipped_count: result.skippedCount,
    });
    revalidateClassPaths(tenantSlug);
    return {
      success: true,
      createdCount: result.createdCount,
      skippedCount: result.skippedCount,
    };
  } catch (err) {
    console.error('syncSectionStreamOfferings error:', err);
    return { success: false, createdCount: 0, skippedCount: 0, error: 'Failed to sync stream subject offerings.' };
  }
}

export async function deleteClassSection(
  tenantSlug: string,
  sectionId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAcademicManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const id = toValidUuid(sectionId);
  if (!tenantId || !id) return { success: false, error: 'Invalid section identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    const enrollCheck = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM public.class_enrollments WHERE section_id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );
    if ((enrollCheck.rows[0]?.cnt ?? 0) > 0) {
      return { success: false, error: 'Cannot remove a section arm that has enrolled students.' };
    }
    await pool.query(`DELETE FROM public.sections WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'section.deleted', 'section', id, {});
    revalidateClassPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('deleteClassSection error:', err);
    return { success: false, error: 'Failed to remove section arm.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 3. ASSESSMENT WEIGHTING RULES
// ─────────────────────────────────────────────────────────────

export async function getAssessmentRules(
  tenantSlug: string
): Promise<{
  success: boolean;
  data: AssessmentRuleRecord[];
  classLevels: string[];
  subjectNames: string[];
  academicYears: AssessmentScopeOption[];
  terms: AssessmentScopeOption[];
  migrationNotice?: string;
  error?: string;
}> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) {
    return {
      success: false,
      data: [],
      classLevels: [],
      subjectNames: [],
      academicYears: [],
      terms: [],
      error: auth.error,
    };
  }

  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return {
      success: false,
      data: [],
      classLevels: [],
      subjectNames: [],
      academicYears: [],
      terms: [],
      error: 'Tenant not found.',
    };
  }

  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      data: [],
      classLevels: [],
      subjectNames: [],
      academicYears: [],
      terms: [],
      error: 'Database pool unavailable.',
    };
  }

  try {
    let hasVersioningCols = true;
    let rulesRows: Record<string, unknown>[] = [];

    try {
      const rulesRes = await pool.query(
        `SELECT r.id, r.name, r.description, r.academic_year_id, ay.name AS academic_year_name,
                r.term_id, t.name AS term_name,
                r.assignments_weight, r.project_weight, r.ca_weight, r.final_exam_weight,
                r.pass_mark, r.applicable_class_levels, r.applicable_subject_names,
                r.version, r.parent_rule_id, r.is_locked,
                r.is_default, r.is_active, r.updated_at
           FROM public.assessment_rules r
           LEFT JOIN public.academic_years ay ON ay.id = r.academic_year_id AND ay.tenant_id = r.tenant_id
           LEFT JOIN public.terms t ON t.id = r.term_id AND t.tenant_id = r.tenant_id
          WHERE r.tenant_id = $1
          ORDER BY r.is_default DESC, r.is_active DESC, r.version DESC, r.name ASC`,
        [tenantId]
      );
      rulesRows = rulesRes.rows;
    } catch (ruleErr) {
      if (!isMissingSchemaError(ruleErr)) throw ruleErr;
      hasVersioningCols = false;
      const rulesRes = await pool.query(
        `SELECT r.id, r.name, r.description, r.academic_year_id, ay.name AS academic_year_name,
                r.assignments_weight, r.project_weight, r.ca_weight, r.final_exam_weight,
                r.pass_mark, r.applicable_class_levels, r.is_default, r.is_active, r.updated_at
           FROM public.assessment_rules r
           LEFT JOIN public.academic_years ay ON ay.id = r.academic_year_id AND ay.tenant_id = r.tenant_id
          WHERE r.tenant_id = $1
          ORDER BY r.is_default DESC, r.is_active DESC, r.name ASC`,
        [tenantId]
      );
      rulesRows = rulesRes.rows;
    }

    const [classesRes, subjectsRes, yearsRes, termsRes] = await Promise.all([
      pool
        .query(`SELECT name FROM public.classes WHERE tenant_id = $1 ORDER BY sort_order ASC, name ASC`, [tenantId])
        .catch(() => ({ rows: [] })),
      pool
        .query(`SELECT name FROM public.subjects WHERE tenant_id = $1 ORDER BY name ASC`, [tenantId])
        .catch(() => ({ rows: [] })),
      pool
        .query(`SELECT id, name FROM public.academic_years WHERE tenant_id = $1 ORDER BY is_current DESC, start_date DESC`, [tenantId])
        .catch(() => ({ rows: [] })),
      pool
        .query(`SELECT id, name, academic_year_id FROM public.terms WHERE tenant_id = $1 ORDER BY is_current DESC, start_date DESC`, [tenantId])
        .catch(() => ({ rows: [] })),
    ]);

    let componentsByRule = new Map<string, AssessmentComponentRecord[]>();
    const notices: string[] = [];
    if (!hasVersioningCols) {
      notices.push(
        'Run migration 066_assessment_scheme_versioning_and_cass_mapping.sql in Supabase to enable term/subject scoping, immutable versioning, and CASS mapping.'
      );
    }

    try {
      const compRes = await pool.query(
        `SELECT id, rule_id, code, label, category, max_score, weight, is_exam, is_required, sort_order
           FROM public.assessment_components
          WHERE tenant_id = $1
          ORDER BY sort_order ASC, code ASC`,
        [tenantId]
      );
      for (const c of compRes.rows) {
        const list = componentsByRule.get(c.rule_id) || [];
        list.push({
          id: c.id,
          rule_id: c.rule_id,
          code: String(c.code),
          label: String(c.label),
          category: isValidCategory(String(c.category))
            ? (String(c.category) as AssessmentComponentRecord['category'])
            : 'ca',
          max_score: Number(c.max_score) || 0,
          weight: Number(c.weight) || 0,
          is_exam: Boolean(c.is_exam),
          is_required: c.is_required !== false,
          sort_order: Number(c.sort_order) || 0,
        });
        componentsByRule.set(c.rule_id, list);
      }
    } catch (compErr) {
      if (isMissingSchemaError(compErr)) {
        notices.push(
          'Run migration 065_customizable_assessment_components.sql in Supabase to enable customizable CA/test/assignment components.'
        );
        componentsByRule = new Map();
      } else {
        throw compErr;
      }
    }

    const mappingsByRule = new Map<string, CassComponentMappingRecord[]>();
    try {
      const mapRes = await pool.query(
        `SELECT id, rule_id, target_slot, source_component_codes, target_max_score
           FROM public.cass_component_mappings
          WHERE tenant_id = $1
          ORDER BY target_slot ASC`,
        [tenantId]
      );
      for (const m of mapRes.rows) {
        const list = mappingsByRule.get(m.rule_id) || [];
        list.push({
          id: m.id,
          rule_id: m.rule_id,
          target_slot: String(m.target_slot) as CassTargetSlot,
          source_component_codes: Array.isArray(m.source_component_codes)
            ? m.source_component_codes.map(String)
            : [],
          target_max_score: Number(m.target_max_score) || 10,
        });
        mappingsByRule.set(m.rule_id, list);
      }
    } catch (mapErr) {
      if (!isMissingSchemaError(mapErr)) throw mapErr;
    }

    const marksCountByRule = new Map<string, number>();
    try {
      const cntRes = await pool.query(
        `SELECT assessment_rule_id, COUNT(*)::int AS cnt
           FROM public.exam_marks
          WHERE tenant_id = $1 AND assessment_rule_id IS NOT NULL
          GROUP BY assessment_rule_id`,
        [tenantId]
      );
      for (const row of cntRes.rows) {
        marksCountByRule.set(row.assessment_rule_id, Number(row.cnt) || 0);
      }
    } catch (cntErr) {
      if (!isMissingSchemaError(cntErr)) throw cntErr;
    }

    return {
      success: true,
      data: rulesRows.map((r) => {
        const ruleId = String(r.id);
        const baseRule = {
          id: ruleId,
          name: String(r.name ?? ''),
          description: r.description ? String(r.description) : null,
          academic_year_id: r.academic_year_id ? String(r.academic_year_id) : null,
          academic_year_name: r.academic_year_name ? String(r.academic_year_name) : null,
          term_id: r.term_id ? String(r.term_id) : null,
          term_name: r.term_name ? String(r.term_name) : null,
          assignments_weight: Number(r.assignments_weight) || 0,
          project_weight: Number(r.project_weight) || 0,
          ca_weight: Number(r.ca_weight) || 0,
          final_exam_weight: Number(r.final_exam_weight) || 0,
          pass_mark: Number(r.pass_mark) || 50,
          applicable_class_levels: Array.isArray(r.applicable_class_levels)
            ? r.applicable_class_levels.map(String)
            : [],
          applicable_subject_names: Array.isArray(r.applicable_subject_names)
            ? r.applicable_subject_names.map(String)
            : [],
          version: Number(r.version) || 1,
          parent_rule_id: r.parent_rule_id ? String(r.parent_rule_id) : null,
          is_locked: Boolean(r.is_locked),
          recorded_marks_count: marksCountByRule.get(ruleId) || 0,
          is_default: Boolean(r.is_default),
          is_active: Boolean(r.is_active),
          updated_at:
            r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
        };
        const ruleComponents = componentsByRule.get(ruleId);
        const finalComponents =
          ruleComponents && ruleComponents.length > 0
            ? ruleComponents
            : synthesizeComponentsFromLegacyRule(baseRule);
        const cassMappings = mappingsByRule.get(ruleId) || [];
        const cassCheck = validateCassMapping(finalComponents, cassMappings);

        return {
          ...baseRule,
          components: finalComponents,
          cass_mappings: cassMappings,
          cass_mapping_status: cassCheck.status,
          cass_mapping_errors: cassCheck.errors,
        };
      }),
      classLevels: classesRes.rows.map((c) => String(c.name)),
      subjectNames: subjectsRes.rows.map((s) => String(s.name)),
      academicYears: yearsRes.rows.map((y) => ({ id: String(y.id), name: String(y.name) })),
      terms: termsRes.rows.map((t) => ({
        id: String(t.id),
        name: String(t.name),
        academic_year_id: t.academic_year_id ? String(t.academic_year_id) : null,
      })),
      migrationNotice: notices.length > 0 ? notices.join(' ') : undefined,
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return {
        success: true,
        data: [],
        classLevels: [],
        subjectNames: [],
        academicYears: [],
        terms: [],
        migrationNotice: MIGRATION_HINT,
      };
    }
    console.error('getAssessmentRules error:', err);
    return {
      success: false,
      data: [],
      classLevels: [],
      subjectNames: [],
      academicYears: [],
      terms: [],
      error: 'Failed to load assessment rules.',
    };
  }
}

export async function saveAssessmentRule(
  tenantSlug: string,
  payload: {
    id?: string;
    name: string;
    description?: string;
    academic_year_id?: string | null;
    term_id?: string | null;
    assignments_weight?: number;
    project_weight?: number;
    ca_weight?: number;
    final_exam_weight?: number;
    pass_mark: number;
    applicable_class_levels: string[];
    applicable_subject_names?: string[];
    is_default?: boolean;
    is_active?: boolean;
    createNewRevision?: boolean;
    components?: AssessmentComponentInput[];
  }
): Promise<{ success: boolean; id?: string; version?: number; revisedFromId?: string; error?: string }> {
  const auth = await requireExamConfigManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const name = payload.name.trim();
  if (!name) return { success: false, error: 'Rule name is required.' };

  const passMark = Math.max(0, Math.min(100, Math.round(Number(payload.pass_mark) || 50)));
  const academicYearId = toValidUuid(payload.academic_year_id);
  const termId = toValidUuid(payload.term_id);

  let assignments = Math.round(Number(payload.assignments_weight) || 0);
  let project = Math.round(Number(payload.project_weight) || 0);
  let ca = Math.round(Number(payload.ca_weight) || 0);
  let finalExam = Math.round(Number(payload.final_exam_weight) || 0);
  let validatedComponents: ReturnType<typeof validateAssessmentComponents>['normalized'] | null = null;

  if (payload.components && payload.components.length > 0) {
    const check = validateAssessmentComponents(payload.components);
    if (!check.ok) {
      return { success: false, error: check.error || 'Invalid assessment components.' };
    }
    validatedComponents = check.normalized;
    const summary = deriveSummaryWeights(validatedComponents);
    assignments = summary.assignments_weight;
    project = summary.project_weight;
    ca = summary.ca_weight;
    finalExam = summary.final_exam_weight;
  } else {
    if ([assignments, project, ca, finalExam].some((v) => v < 0 || v > 100)) {
      return { success: false, error: 'Each weighting percentage must be between 0 and 100.' };
    }
    const total = assignments + project + ca + finalExam;
    if (total !== 100) {
      return { success: false, error: `Weightings must add up to exactly 100% (currently ${total}%).` };
    }
  }

  const levels = Array.isArray(payload.applicable_class_levels)
    ? payload.applicable_class_levels.map((s) => s.trim()).filter(Boolean)
    : [];
  const subjects = Array.isArray(payload.applicable_subject_names)
    ? payload.applicable_subject_names.map((s) => s.trim()).filter(Boolean)
    : [];

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verify referenced academic_year_id / term_id belong to this tenant
    if (academicYearId) {
      const yrCheck = await client.query(
        `SELECT id FROM public.academic_years WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [academicYearId, tenantId]
      );
      if (yrCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Selected academic year does not belong to this school.' };
      }
    }
    if (termId) {
      const tmCheck = await client.query(
        `SELECT id FROM public.terms WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [termId, tenantId]
      );
      if (tmCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Selected term does not belong to this school.' };
      }
    }

    const editId = toValidUuid(payload.id);
    let ruleId: string;
    let actionName: string;
    let savedVersion = 1;
    let revisedFromId: string | undefined;

    // Historical accuracy check: if marks already exist under editId (or it is locked),
    // automatically create a NEW versioned revision instead of silently altering past grades.
    let mustCreateRevision = Boolean(payload.createNewRevision && editId);
    let prevVersion = 1;

    if (editId) {
      const prevRes = await client.query(
        `SELECT id, name, version, is_locked FROM public.assessment_rules WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [editId, tenantId]
      );
      if (prevRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Assessment rule not found.' };
      }
      prevVersion = Number(prevRes.rows[0].version) || 1;
      const isLocked = Boolean(prevRes.rows[0].is_locked);

      let recordedMarks = 0;
      try {
        const cntRes = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM public.exam_marks WHERE tenant_id = $1 AND assessment_rule_id = $2`,
          [tenantId, editId]
        );
        recordedMarks = Number(cntRes.rows[0]?.cnt) || 0;
      } catch (cntErr) {
        if (!isMissingSchemaError(cntErr)) throw cntErr;
      }

      if (isLocked || recordedMarks > 0) {
        mustCreateRevision = true;
      }
    }

    if (payload.is_default) {
      await client.query(
        `UPDATE public.assessment_rules SET is_default = false WHERE tenant_id = $1`,
        [tenantId]
      );
    }

    if (editId && !mustCreateRevision) {
      await client.query(
        `UPDATE public.assessment_rules
            SET name = $1, description = $2, academic_year_id = $3, term_id = $4,
                assignments_weight = $5, project_weight = $6,
                ca_weight = $7, final_exam_weight = $8, pass_mark = $9,
                applicable_class_levels = $10::text[], applicable_subject_names = $11::text[],
                is_default = $12, is_active = $13, updated_at = NOW()
          WHERE id = $14 AND tenant_id = $15`,
        [
          name,
          payload.description?.trim() || null,
          academicYearId,
          termId,
          assignments,
          project,
          ca,
          finalExam,
          passMark,
          levels,
          subjects,
          Boolean(payload.is_default),
          payload.is_active !== false,
          editId,
          tenantId,
        ]
      );
      ruleId = editId;
      savedVersion = prevVersion;
      actionName = 'assessment_rule.updated';
    } else if (editId && mustCreateRevision) {
      savedVersion = prevVersion + 1;
      revisedFromId = editId;
      // Lock & archive previous version so historical marks remain unchanged
      await client.query(
        `UPDATE public.assessment_rules
            SET is_locked = true, locked_at = COALESCE(locked_at, NOW()),
                is_active = false, is_default = false, updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [editId, tenantId]
      );

      // Avoid UNIQUE(tenant_id, name) collision by suffixing version if name unchanged
      const baseName = name.replace(/\s*\(v\d+\)$/i, '').trim();
      const revisionName = `${baseName} (v${savedVersion})`;

      const res = await client.query(
        `INSERT INTO public.assessment_rules
           (tenant_id, name, description, academic_year_id, term_id,
            assignments_weight, project_weight, ca_weight, final_exam_weight,
            pass_mark, applicable_class_levels, applicable_subject_names,
            version, parent_rule_id, is_locked, is_default, is_active, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text[], $12::text[], $13, $14, false, $15, $16, $17)
         RETURNING id`,
        [
          tenantId,
          revisionName,
          payload.description?.trim() || null,
          academicYearId,
          termId,
          assignments,
          project,
          ca,
          finalExam,
          passMark,
          levels,
          subjects,
          savedVersion,
          editId,
          Boolean(payload.is_default),
          payload.is_active !== false,
          auth.authContext.actorId,
        ]
      );
      ruleId = res.rows[0].id;
      actionName = 'assessment_rule.revised';
    } else {
      const res = await client.query(
        `INSERT INTO public.assessment_rules
           (tenant_id, name, description, academic_year_id, term_id,
            assignments_weight, project_weight, ca_weight, final_exam_weight,
            pass_mark, applicable_class_levels, applicable_subject_names,
            version, is_locked, is_default, is_active, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text[], $12::text[], 1, false, $13, $14, $15)
         RETURNING id`,
        [
          tenantId,
          name,
          payload.description?.trim() || null,
          academicYearId,
          termId,
          assignments,
          project,
          ca,
          finalExam,
          passMark,
          levels,
          subjects,
          Boolean(payload.is_default),
          payload.is_active !== false,
          auth.authContext.actorId,
        ]
      );
      ruleId = res.rows[0].id;
      actionName = 'assessment_rule.created';
    }

    if (validatedComponents) {
      const keepCodes = validatedComponents.map((c) => c.code);
      await client.query(
        `DELETE FROM public.assessment_components
          WHERE tenant_id = $1 AND rule_id = $2 AND NOT (code = ANY($3::text[]))`,
        [tenantId, ruleId, keepCodes]
      );

      for (let i = 0; i < validatedComponents.length; i++) {
        const comp = validatedComponents[i];
        await client.query(
          `INSERT INTO public.assessment_components
             (tenant_id, rule_id, code, label, category, max_score, weight, is_exam, is_required, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (rule_id, code) DO UPDATE SET
             label = EXCLUDED.label,
             category = EXCLUDED.category,
             max_score = EXCLUDED.max_score,
             weight = EXCLUDED.weight,
             is_exam = EXCLUDED.is_exam,
             is_required = EXCLUDED.is_required,
             sort_order = EXCLUDED.sort_order,
             updated_at = NOW()`,
          [
            tenantId,
            ruleId,
            comp.code,
            comp.label,
            comp.category,
            comp.max_score,
            comp.weight,
            comp.is_exam,
            comp.is_required,
            i + 1,
          ]
        );
      }
    }

    await client.query('COMMIT');
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, actionName, 'assessment_rule', ruleId, {
      name,
      version: savedVersion,
      revisedFromId: revisedFromId || null,
      ca,
      finalExam,
      componentCount: validatedComponents?.length ?? 0,
    });
    revalidatePath(`/${tenantSlug}/admin/academics/assessment-rules`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/marks`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/list`);
    return { success: true, id: ruleId, version: savedVersion, revisedFromId };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (isMissingSchemaError(err)) {
      return {
        success: false,
        error:
          'Run migrations 065_customizable_assessment_components.sql and 066_assessment_scheme_versioning_and_cass_mapping.sql in Supabase first.',
      };
    }
    const e = err as { code?: string };
    if (e.code === '23505') return { success: false, error: `An assessment rule named "${name}" already exists.` };
    console.error('saveAssessmentRule error:', err);
    return { success: false, error: 'Failed to save assessment rule.' };
  } finally {
    client.release();
  }
}

export async function deleteAssessmentRule(
  tenantSlug: string,
  ruleId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireExamConfigManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const id = toValidUuid(ruleId);
  if (!tenantId || !id) return { success: false, error: 'Invalid rule identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ruleRes = await client.query(
      `SELECT id, is_locked FROM public.assessment_rules
        WHERE id = $1 AND tenant_id = $2
        FOR UPDATE`,
      [id, tenantId]
    );
    if (ruleRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Assessment rule not found.' };
    }

    const marksRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM public.exam_marks
        WHERE tenant_id = $1 AND assessment_rule_id = $2`,
      [tenantId, id]
    );
    const sessionsRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM public.exam_sessions
        WHERE tenant_id = $1 AND assessment_rule_id = $2`,
      [tenantId, id]
    );
    const recordedMarks = Number(marksRes.rows[0]?.cnt) || 0;
    const assignedSessions = Number(sessionsRes.rows[0]?.cnt) || 0;
    if (Boolean(ruleRes.rows[0].is_locked) || recordedMarks > 0 || assignedSessions > 0) {
      await client.query('ROLLBACK');
      return {
        success: false,
        error: 'This assessment scheme is locked, has historical marks, or is assigned to exam sessions. Deactivate it or reassign those sessions instead of deleting it.',
      };
    }

    await client.query(
      `DELETE FROM public.assessment_rules WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );
    await client.query('COMMIT');
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'assessment_rule.deleted', 'assessment_rule', id, {});
    revalidatePath(`/${tenantSlug}/admin/academics/assessment-rules`);
    return { success: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    console.error('deleteAssessmentRule error:', err);
    return { success: false, error: 'Failed to delete assessment rule.' };
  } finally {
    client.release();
  }
}

export async function saveCassMappings(
  tenantSlug: string,
  ruleId: string,
  mappings: CassComponentMappingInput[]
): Promise<{ success: boolean; error?: string; errors?: string[] }> {
  const auth = await requireExamConfigManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const validRuleId = toValidUuid(ruleId);
  if (!tenantId || !validRuleId) {
    return { success: false, error: 'Invalid assessment rule identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const ruleRes = await client.query(
      `SELECT id, is_locked FROM public.assessment_rules
        WHERE id = $1 AND tenant_id = $2
        FOR UPDATE`,
      [validRuleId, tenantId]
    );
    if (ruleRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Assessment rule not found.' };
    }

    const compRes = await client.query(
      `SELECT code, label, weight, is_exam, category
         FROM public.assessment_components
        WHERE tenant_id = $1 AND rule_id = $2`,
      [tenantId, validRuleId]
    );

    const existingMappingsRes = await client.query(
      `SELECT target_slot, source_component_codes, target_max_score
         FROM public.cass_component_mappings
        WHERE tenant_id = $1 AND rule_id = $2
        ORDER BY target_slot ASC`,
      [tenantId, validRuleId]
    );
    const marksCountRes = await client.query(
      `SELECT COUNT(*)::int AS cnt
         FROM public.exam_marks
        WHERE tenant_id = $1 AND assessment_rule_id = $2`,
      [tenantId, validRuleId]
    );
    const hasRecordedMarks = Number(marksCountRes.rows[0]?.cnt) > 0;

    const mappingSignature = (items: Array<{
      target_slot: string;
      source_component_codes: string[];
      target_max_score: number;
    }>) => items
      .map((item) => `${item.target_slot}:${[...item.source_component_codes].map(normalizeComponentCode).sort().join(',')}:${Number(item.target_max_score)}`)
      .sort()
      .join('|');

    const currentMappings = existingMappingsRes.rows.map((item) => ({
      target_slot: String(item.target_slot),
      source_component_codes: Array.isArray(item.source_component_codes)
        ? item.source_component_codes.map(String)
        : [],
      target_max_score: Number(item.target_max_score),
    }));
    const incomingMappings = Array.isArray(mappings)
      ? mappings.map((item) => ({
          target_slot: String(item.target_slot),
          source_component_codes: Array.isArray(item.source_component_codes)
            ? item.source_component_codes.map(String)
            : [],
          target_max_score: item.target_slot === 'EXAM' ? 70 : 10,
        }))
      : [];

    // Permit the first mapping after marks have been entered, but freeze it once saved.
    if (hasRecordedMarks && currentMappings.length > 0) {
      if (mappingSignature(currentMappings) === mappingSignature(incomingMappings)) {
        await client.query('COMMIT');
        return { success: true };
      }
      await client.query('ROLLBACK');
      return {
        success: false,
        error: 'This scheme already has recorded marks and a saved CASS mapping. Create a new assessment scheme revision to change its export mapping.',
      };
    }

    // Allow explicitly clearing mappings when empty array is passed
    if (!Array.isArray(mappings) || mappings.length === 0) {
      await client.query(
        `DELETE FROM public.cass_component_mappings WHERE tenant_id = $1 AND rule_id = $2`,
        [tenantId, validRuleId]
      );
      await client.query('COMMIT');
      revalidatePath(`/${tenantSlug}/admin/academics/assessment-rules`);
      return { success: true };
    }

    const check = validateCassMapping(
      compRes.rows.map((c) => ({
        code: String(c.code),
        label: String(c.label),
        weight: Number(c.weight) || 0,
        is_exam: Boolean(c.is_exam),
        category: String(c.category),
      })),
      mappings
    );

    if (!check.valid) {
      await client.query('ROLLBACK');
      return {
        success: false,
        error: check.errors.join(' '),
        errors: check.errors,
      };
    }

    await client.query(
      `DELETE FROM public.cass_component_mappings WHERE tenant_id = $1 AND rule_id = $2`,
      [tenantId, validRuleId]
    );

    for (const m of mappings) {
      const targetMax = m.target_slot === 'EXAM' ? 70 : 10;
      const cleanCodes = Array.from(
        new Set((m.source_component_codes || []).map(normalizeComponentCode).filter(Boolean))
      );
      await client.query(
        `INSERT INTO public.cass_component_mappings
           (tenant_id, rule_id, target_slot, source_component_codes, target_max_score)
         VALUES ($1, $2, $3, $4::text[], $5)`,
        [tenantId, validRuleId, m.target_slot, cleanCodes, targetMax]
      );
    }

    await client.query('COMMIT');
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'cass_mapping.updated', 'assessment_rule', validRuleId, {
      slots: mappings.map((m) => m.target_slot),
    });
    revalidatePath(`/${tenantSlug}/admin/academics/assessment-rules`);
    return { success: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (isMissingSchemaError(err)) {
      return {
        success: false,
        error:
          'Run migration 066_assessment_scheme_versioning_and_cass_mapping.sql in Supabase to save CASS mappings.',
      };
    }
    console.error('saveCassMappings error:', err);
    return { success: false, error: 'Failed to save CASS export mapping.' };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// 4. GRADING SCHEMES & GRADE BANDS
// ─────────────────────────────────────────────────────────────

export async function getGradingSchemes(
  tenantSlug: string
): Promise<{
  success: boolean;
  data: GradingSchemeRecord[];
  migrationNotice?: string;
  error?: string;
}> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) return { success: false, data: [], error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: [], error: 'Tenant not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: [], error: 'Database pool unavailable.' };

  try {
    const [schemesRes, bandsRes] = await Promise.all([
      pool.query(
        `SELECT id, name, scale_type, description, is_default, is_active
           FROM public.grading_schemes
          WHERE tenant_id = $1
          ORDER BY is_default DESC, name ASC`,
        [tenantId]
      ),
      pool.query(
        `SELECT id, scheme_id, letter, min_score, max_score, gpa_points, remark, is_pass, sort_order
           FROM public.grading_bands
          WHERE tenant_id = $1
          ORDER BY sort_order ASC, max_score DESC`,
        [tenantId]
      ),
    ]);

    const bandsByScheme = new Map<string, GradingBandRecord[]>();
    for (const row of bandsRes.rows) {
      const list = bandsByScheme.get(row.scheme_id) || [];
      list.push({
        id: row.id,
        letter: row.letter,
        min_score: Number(row.min_score),
        max_score: Number(row.max_score),
        gpa_points: Number(row.gpa_points),
        remark: row.remark || '',
        is_pass: Boolean(row.is_pass),
        sort_order: Number(row.sort_order) || 0,
      });
      bandsByScheme.set(row.scheme_id, list);
    }

    return {
      success: true,
      data: schemesRes.rows.map(s => ({
        id: s.id,
        name: s.name,
        scale_type: s.scale_type,
        description: s.description || null,
        is_default: Boolean(s.is_default),
        is_active: Boolean(s.is_active),
        bands: bandsByScheme.get(s.id) || [],
      })),
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { success: true, data: [], migrationNotice: MIGRATION_HINT };
    }
    console.error('getGradingSchemes error:', err);
    return { success: false, data: [], error: 'Failed to load grading schemes.' };
  }
}

export async function saveGradingScheme(
  tenantSlug: string,
  payload: {
    id?: string;
    name: string;
    scale_type: 'waec_9' | 'gpa_4' | 'gpa_5' | 'percentage' | 'custom';
    description?: string;
    is_default?: boolean;
    bands: GradingBandInput[];
  }
): Promise<{ success: boolean; id?: string; error?: string }> {
  const auth = await requireExamConfigManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const name = payload.name.trim();
  if (!name) return { success: false, error: 'Grading scheme name is required.' };
  if (!Array.isArray(payload.bands) || payload.bands.length === 0) {
    return { success: false, error: 'At least one grade band is required.' };
  }

  for (const band of payload.bands) {
    if (!band.letter.trim()) return { success: false, error: 'Every grade band must have a letter label.' };
    if (band.min_score < 0 || band.max_score > 100 || band.max_score < band.min_score) {
      return { success: false, error: `Invalid percentage range for grade "${band.letter}".` };
    }
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (payload.is_default) {
      await client.query(
        `UPDATE public.grading_schemes SET is_default = false WHERE tenant_id = $1`,
        [tenantId]
      );
    }

    let schemeId = toValidUuid(payload.id);
    if (schemeId) {
      const upd = await client.query(
        `UPDATE public.grading_schemes
            SET name = $1, scale_type = $2, description = $3, is_default = $4, updated_at = NOW()
          WHERE id = $5 AND tenant_id = $6
          RETURNING id`,
        [name, payload.scale_type, payload.description?.trim() || null, Boolean(payload.is_default), schemeId, tenantId]
      );
      if (upd.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Grading scheme not found.' };
      }
      await client.query(`DELETE FROM public.grading_bands WHERE scheme_id = $1 AND tenant_id = $2`, [schemeId, tenantId]);
    } else {
      const ins = await client.query(
        `INSERT INTO public.grading_schemes (tenant_id, name, scale_type, description, is_default, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [tenantId, name, payload.scale_type, payload.description?.trim() || null, Boolean(payload.is_default), auth.authContext.actorId]
      );
      schemeId = ins.rows[0].id as string;
    }

    for (let i = 0; i < payload.bands.length; i++) {
      const b = payload.bands[i];
      await client.query(
        `INSERT INTO public.grading_bands (tenant_id, scheme_id, letter, min_score, max_score, gpa_points, remark, is_pass, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          tenantId,
          schemeId,
          b.letter.trim().toUpperCase(),
          Number(b.min_score),
          Number(b.max_score),
          Number(b.gpa_points) || 0,
          b.remark?.trim() || '',
          Boolean(b.is_pass),
          i,
        ]
      );
    }

    await client.query('COMMIT');
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, payload.id ? 'grading_scheme.updated' : 'grading_scheme.created', 'grading_scheme', schemeId, { name, bands: payload.bands.length });
    revalidatePath(`/${tenantSlug}/admin/academics/grading`);
    return { success: true, id: schemeId };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    const e = err as { code?: string };
    if (e.code === '23505') return { success: false, error: 'Duplicate grading scheme name or grade letter detected.' };
    console.error('saveGradingScheme error:', err);
    return { success: false, error: 'Failed to save grading scheme.' };
  } finally {
    client.release();
  }
}

export async function deleteGradingScheme(
  tenantSlug: string,
  schemeId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireExamConfigManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const id = toValidUuid(schemeId);
  if (!tenantId || !id) return { success: false, error: 'Invalid grading scheme identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    await pool.query(`DELETE FROM public.grading_schemes WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'grading_scheme.deleted', 'grading_scheme', id, {});
    revalidatePath(`/${tenantSlug}/admin/academics/grading`);
    return { success: true };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    console.error('deleteGradingScheme error:', err);
    return { success: false, error: 'Failed to delete grading scheme.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 5. MASTER TIMETABLE WORKSPACE & PERSISTENCE
// ─────────────────────────────────────────────────────────────

export async function getTimetableWorkspace(
  tenantSlug: string
): Promise<{
  success: boolean;
  timetables: TimetableRecord[];
  templates: TimetableTemplateRecord[];
  rules: TimetableRuleRecord[];
  settings: TimetableEngineSettingsRecord;
  academicYears: { id: string; name: string; is_current: boolean }[];
  teachers: { id: string; full_name: string }[];
  subjects: { id: string; name: string }[];
  classSections: { id: string; label: string }[];
  migrationNotice?: string;
  error?: string;
}> {
  const defaultSettings: TimetableEngineSettingsRecord = {
    strictness: 'balanced',
    prioritizeTeacherAvailability: true,
    prioritizeRoomCapacity: true,
    allowConsecutiveSubjects: false,
    optimizationGoal: 'balance',
  };

  const auth = await requireRead(tenantSlug);
  if (!auth.ok) {
    return {
      success: false,
      timetables: [],
      templates: [],
      rules: [],
      settings: defaultSettings,
      academicYears: [],
      teachers: [],
      subjects: [],
      classSections: [],
      error: auth.error,
    };
  }

  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return {
      success: false,
      timetables: [],
      templates: [],
      rules: [],
      settings: defaultSettings,
      academicYears: [],
      teachers: [],
      subjects: [],
      classSections: [],
      error: 'Tenant not found.',
    };
  }

  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      timetables: [],
      templates: [],
      rules: [],
      settings: defaultSettings,
      academicYears: [],
      teachers: [],
      subjects: [],
      classSections: [],
      error: 'Database pool unavailable.',
    };
  }

  try {
    const [yearsRes, teachersRes, subjectsRes, sectionsRes] = await Promise.all([
      pool.query(
        `SELECT id, name, is_current FROM public.academic_years WHERE tenant_id = $1 ORDER BY is_current DESC, start_date DESC`,
        [tenantId]
      ),
      pool.query(
        `SELECT id, TRIM(CONCAT(first_name, ' ', last_name)) AS full_name FROM public.teachers WHERE tenant_id = $1 AND COALESCE(is_active, true) = true ORDER BY first_name, last_name`,
        [tenantId]
      ),
      pool.query(
        `SELECT id, name FROM public.subjects WHERE tenant_id = $1 AND COALESCE(is_active, true) = true ORDER BY name`,
        [tenantId]
      ),
      pool.query(
        `SELECT s.id, CONCAT(c.name, ' ', s.name) AS label
           FROM public.sections s
           JOIN public.classes c ON c.id = s.class_id AND c.tenant_id = s.tenant_id
          WHERE s.tenant_id = $1
          ORDER BY c.sort_order ASC, c.name ASC, s.name ASC`,
        [tenantId]
      ),
    ]);

    try {
      const [ttRes, tplRes, ruleRes, setRes] = await Promise.all([
        pool.query(
          `SELECT t.id, t.name, t.academic_year_id, t.academic_year_label, t.term_id,
                  t.status, t.template_id, t.template_name, t.updated_at,
                  COUNT(e.id)::int AS entry_count
             FROM public.timetables t
             LEFT JOIN public.timetable_entries e ON e.timetable_id = t.id AND e.tenant_id = t.tenant_id
            WHERE t.tenant_id = $1
            GROUP BY t.id
            ORDER BY t.updated_at DESC`,
          [tenantId]
        ),
        pool.query(
          `SELECT id, name, description, days_per_week, shift, start_time, slots, is_default
             FROM public.timetable_templates
            WHERE tenant_id = $1
            ORDER BY is_default DESC, name ASC`,
          [tenantId]
        ),
        pool.query(
          `SELECT id, name, rule_type, priority, is_active, description, config
             FROM public.timetable_rules
            WHERE tenant_id = $1
            ORDER BY priority ASC, name ASC`,
          [tenantId]
        ),
        pool.query(
          `SELECT strictness, prioritize_teacher_availability, prioritize_room_capacity,
                  allow_consecutive_subjects, optimization_goal
             FROM public.timetable_engine_settings
            WHERE tenant_id = $1`,
          [tenantId]
        ),
      ]);

      const settings: TimetableEngineSettingsRecord = setRes.rows[0]
        ? {
            strictness: setRes.rows[0].strictness,
            prioritizeTeacherAvailability: Boolean(setRes.rows[0].prioritize_teacher_availability),
            prioritizeRoomCapacity: Boolean(setRes.rows[0].prioritize_room_capacity),
            allowConsecutiveSubjects: Boolean(setRes.rows[0].allow_consecutive_subjects),
            optimizationGoal: setRes.rows[0].optimization_goal,
          }
        : defaultSettings;

      return {
        success: true,
        timetables: ttRes.rows.map(r => ({
          id: r.id,
          name: r.name,
          academicYearId: r.academic_year_id || null,
          academicYear: r.academic_year_label || '',
          termId: r.term_id || null,
          status: r.status,
          templateId: r.template_id || '',
          templateName: r.template_name || '',
          entryCount: Number(r.entry_count) || 0,
          lastModified: r.updated_at instanceof Date ? r.updated_at.toLocaleDateString() : String(r.updated_at),
        })),
        templates: tplRes.rows.map(r => ({
          id: r.id,
          name: r.name,
          description: r.description || '',
          daysPerWeek: Number(r.days_per_week) || 5,
          shift: r.shift,
          startTime: r.start_time || '07:30',
          slots: Array.isArray(r.slots) ? r.slots : [],
          isDefault: Boolean(r.is_default),
        })),
        rules: ruleRes.rows.map(r => ({
          id: r.id,
          name: r.name,
          type: r.rule_type,
          priority: Number(r.priority) || 1,
          active: Boolean(r.is_active),
          description: r.description || '',
          config: (r.config && typeof r.config === 'object') ? r.config : {},
        })),
        settings,
        academicYears: yearsRes.rows.map(y => ({ id: y.id, name: y.name, is_current: Boolean(y.is_current) })),
        teachers: teachersRes.rows.map(t => ({ id: t.id, full_name: t.full_name || 'Unnamed Teacher' })),
        subjects: subjectsRes.rows.map(s => ({ id: s.id, name: s.name })),
        classSections: sectionsRes.rows.map(s => ({ id: s.id, label: s.label })),
      };
    } catch (err) {
      if (isMissingSchemaError(err)) {
        return {
          success: true,
          timetables: [],
          templates: [],
          rules: [],
          settings: defaultSettings,
          academicYears: yearsRes.rows.map(y => ({ id: y.id, name: y.name, is_current: Boolean(y.is_current) })),
          teachers: teachersRes.rows.map(t => ({ id: t.id, full_name: t.full_name || 'Unnamed Teacher' })),
          subjects: subjectsRes.rows.map(s => ({ id: s.id, name: s.name })),
          classSections: sectionsRes.rows.map(s => ({ id: s.id, label: s.label })),
          migrationNotice: MIGRATION_HINT,
        };
      }
      throw err;
    }
  } catch (err) {
    console.error('getTimetableWorkspace error:', err);
    return {
      success: false,
      timetables: [],
      templates: [],
      rules: [],
      settings: defaultSettings,
      academicYears: [],
      teachers: [],
      subjects: [],
      classSections: [],
      error: 'Failed to load timetable workspace.',
    };
  }
}

export async function saveTimetableSettings(
  tenantSlug: string,
  settings: TimetableEngineSettingsRecord
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAllocationManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    await pool.query(
      `INSERT INTO public.timetable_engine_settings
         (tenant_id, strictness, prioritize_teacher_availability, prioritize_room_capacity, allow_consecutive_subjects, optimization_goal, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_id) DO UPDATE SET
         strictness = EXCLUDED.strictness,
         prioritize_teacher_availability = EXCLUDED.prioritize_teacher_availability,
         prioritize_room_capacity = EXCLUDED.prioritize_room_capacity,
         allow_consecutive_subjects = EXCLUDED.allow_consecutive_subjects,
         optimization_goal = EXCLUDED.optimization_goal,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [
        tenantId,
        settings.strictness,
        Boolean(settings.prioritizeTeacherAvailability),
        Boolean(settings.prioritizeRoomCapacity),
        Boolean(settings.allowConsecutiveSubjects),
        settings.optimizationGoal,
        auth.authContext.actorId,
      ]
    );
    return { success: true };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    console.error('saveTimetableSettings error:', err);
    return { success: false, error: 'Failed to save engine settings.' };
  }
}

export async function saveTimetableTemplate(
  tenantSlug: string,
  payload: Omit<TimetableTemplateRecord, 'id' | 'isDefault'> & { id?: string; isDefault?: boolean }
): Promise<{ success: boolean; id?: string; error?: string }> {
  const auth = await requireAllocationManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const name = payload.name.trim();
  if (!tenantId || !name) return { success: false, error: 'Template name is required.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    const editId = toValidUuid(payload.id);
    if (editId) {
      await pool.query(
        `UPDATE public.timetable_templates
            SET name = $1, description = $2, days_per_week = $3, shift = $4,
                start_time = $5, slots = $6::jsonb, updated_at = NOW()
          WHERE id = $7 AND tenant_id = $8`,
        [
          name,
          payload.description?.trim() || '',
          Math.max(1, Math.min(7, Number(payload.daysPerWeek) || 5)),
          payload.shift,
          payload.startTime || '07:30',
          JSON.stringify(payload.slots || []),
          editId,
          tenantId,
        ]
      );
      return { success: true, id: editId };
    }

    const res = await pool.query(
      `INSERT INTO public.timetable_templates
         (tenant_id, name, description, days_per_week, shift, start_time, slots, is_default, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
       RETURNING id`,
      [
        tenantId,
        name,
        payload.description?.trim() || '',
        Math.max(1, Math.min(7, Number(payload.daysPerWeek) || 5)),
        payload.shift,
        payload.startTime || '07:30',
        JSON.stringify(payload.slots || []),
        Boolean(payload.isDefault),
        auth.authContext.actorId,
      ]
    );
    return { success: true, id: res.rows[0].id };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    const e = err as { code?: string };
    if (e.code === '23505') return { success: false, error: `A template named "${name}" already exists.` };
    console.error('saveTimetableTemplate error:', err);
    return { success: false, error: 'Failed to save template.' };
  }
}

export async function deleteTimetableTemplate(
  tenantSlug: string,
  templateId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAllocationManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  const id = toValidUuid(templateId);
  if (!tenantId || !id) return { success: false, error: 'Invalid template identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    await pool.query(`DELETE FROM public.timetable_templates WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    return { success: true };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    return { success: false, error: 'Failed to delete template.' };
  }
}

export async function saveTimetableRule(
  tenantSlug: string,
  payload: Omit<TimetableRuleRecord, 'id'> & { id?: string }
): Promise<{ success: boolean; id?: string; error?: string }> {
  const auth = await requireAllocationManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  const name = payload.name.trim();
  if (!tenantId || !name) return { success: false, error: 'Rule name is required.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    const editId = toValidUuid(payload.id);
    if (editId) {
      await pool.query(
        `UPDATE public.timetable_rules
            SET name = $1, rule_type = $2, priority = $3, is_active = $4,
                description = $5, config = $6::jsonb, updated_at = NOW()
          WHERE id = $7 AND tenant_id = $8`,
        [
          name,
          payload.type,
          Math.max(1, Math.round(Number(payload.priority) || 1)),
          Boolean(payload.active),
          payload.description?.trim() || '',
          JSON.stringify(payload.config || {}),
          editId,
          tenantId,
        ]
      );
      return { success: true, id: editId };
    }

    const res = await pool.query(
      `INSERT INTO public.timetable_rules (tenant_id, name, rule_type, priority, is_active, description, config)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       RETURNING id`,
      [
        tenantId,
        name,
        payload.type,
        Math.max(1, Math.round(Number(payload.priority) || 1)),
        Boolean(payload.active),
        payload.description?.trim() || '',
        JSON.stringify(payload.config || {}),
      ]
    );
    return { success: true, id: res.rows[0].id };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    const e = err as { code?: string };
    if (e.code === '23505') return { success: false, error: `A rule named "${name}" already exists.` };
    return { success: false, error: 'Failed to save rule.' };
  }
}

export async function deleteTimetableRule(
  tenantSlug: string,
  ruleId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAllocationManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  const id = toValidUuid(ruleId);
  if (!tenantId || !id) return { success: false, error: 'Invalid rule identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    await pool.query(`DELETE FROM public.timetable_rules WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    return { success: true };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    return { success: false, error: 'Failed to delete rule.' };
  }
}

export async function saveTimetable(
  tenantSlug: string,
  payload: {
    id?: string;
    name: string;
    academicYearId?: string | null;
    academicYear: string;
    templateId?: string | null;
    templateName?: string;
    status: 'draft' | 'published' | 'archived';
  }
): Promise<{ success: boolean; id?: string; error?: string }> {
  const auth = await requireAllocationManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  const name = payload.name.trim();
  if (!tenantId || !name) return { success: false, error: 'Timetable name is required.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    const yearId = toValidUuid(payload.academicYearId);
    const tplId = toValidUuid(payload.templateId);
    const editId = toValidUuid(payload.id);

    if (editId) {
      await pool.query(
        `UPDATE public.timetables
            SET name = $1, academic_year_id = $2, academic_year_label = $3,
                template_id = $4, template_name = $5, status = $6,
                published_at = CASE WHEN $6 = 'published' THEN COALESCE(published_at, NOW()) ELSE published_at END,
                updated_at = NOW()
          WHERE id = $7 AND tenant_id = $8`,
        [name, yearId, payload.academicYear || '', tplId, payload.templateName || null, payload.status, editId, tenantId]
      );
      await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'timetable.updated', 'timetable', editId, { name, status: payload.status });
      return { success: true, id: editId };
    }

    const res = await pool.query(
      `INSERT INTO public.timetables
         (tenant_id, name, academic_year_id, academic_year_label, template_id, template_name, status, created_by, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $7 = 'published' THEN NOW() ELSE NULL END)
       RETURNING id`,
      [tenantId, name, yearId, payload.academicYear || '', tplId, payload.templateName || null, payload.status, auth.authContext.actorId]
    );
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'timetable.created', 'timetable', res.rows[0].id, { name, status: payload.status });
    return { success: true, id: res.rows[0].id };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    console.error('saveTimetable error:', err);
    return { success: false, error: 'Failed to save timetable.' };
  }
}

export async function deleteTimetable(
  tenantSlug: string,
  timetableId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAllocationManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  const id = toValidUuid(timetableId);
  if (!tenantId || !id) return { success: false, error: 'Invalid timetable identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    await pool.query(`DELETE FROM public.timetables WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'timetable.deleted', 'timetable', id, {});
    return { success: true };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    return { success: false, error: 'Failed to delete timetable.' };
  }
}

export async function getTimetableEntries(
  tenantSlug: string,
  timetableId: string
): Promise<{ success: boolean; data: TimetableEntryRecord[]; error?: string }> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) return { success: false, data: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  const id = toValidUuid(timetableId);
  if (!tenantId || !id) return { success: false, data: [], error: 'Invalid timetable identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: [], error: 'Database pool unavailable.' };

  try {
    const res = await pool.query(
      `SELECT id, slot_key, day_of_week, class_section_id, class_name,
              teacher_id, teacher_name, subject_id, subject_name, room_name, color_class
         FROM public.timetable_entries
        WHERE tenant_id = $1 AND timetable_id = $2
        ORDER BY day_of_week ASC, slot_key ASC`,
      [tenantId, id]
    );
    return {
      success: true,
      data: res.rows.map(r => ({
        id: r.id,
        slotId: r.slot_key,
        dayOfWeek: Number(r.day_of_week),
        classSectionId: r.class_section_id || r.class_name,
        className: r.class_name,
        teacherId: r.teacher_id || '',
        teacherName: r.teacher_name,
        subjectId: r.subject_id || '',
        subject: r.subject_name,
        roomName: r.room_name || '',
        color: r.color_class || '',
      })),
    };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: true, data: [] };
    console.error('getTimetableEntries error:', err);
    return { success: false, data: [], error: 'Failed to load timetable entries.' };
  }
}

export async function replaceTimetableEntries(
  tenantSlug: string,
  timetableId: string,
  entries: TimetableEntryRecord[]
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAllocationManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  const id = toValidUuid(timetableId);
  if (!tenantId || !id) return { success: false, error: 'Invalid timetable identifier.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const check = await client.query(
      `SELECT id FROM public.timetables WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );
    if (check.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Timetable not found.' };
    }

    await client.query(
      `DELETE FROM public.timetable_entries WHERE timetable_id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );

    for (const e of entries) {
      await client.query(
        `INSERT INTO public.timetable_entries
           (tenant_id, timetable_id, slot_key, day_of_week, class_section_id, class_name, teacher_id, teacher_name, subject_id, subject_name, room_name, color_class)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          tenantId,
          id,
          e.slotId,
          Math.max(0, Math.min(6, Number(e.dayOfWeek) || 0)),
          toValidUuid(e.classSectionId),
          e.className,
          toValidUuid(e.teacherId),
          e.teacherName,
          toValidUuid(e.subjectId),
          e.subject,
          e.roomName || '',
          e.color || '',
        ]
      );
    }

    await client.query(`UPDATE public.timetables SET updated_at = NOW() WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    await client.query('COMMIT');
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'timetable.entries_saved', 'timetable', id, { count: entries.length });
    return { success: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    console.error('replaceTimetableEntries error:', err);
    return { success: false, error: 'Failed to save timetable schedule.' };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// 7. ACADEMIC ANALYTICS & REPORTS
// ─────────────────────────────────────────────────────────────

export interface AcademicReportTeacherWorkload {
  teacher_id: string;
  teacher_name: string;
  offering_count: number;
  total_periods: number;
}

export interface AcademicReportDepartmentCoverage {
  department_id: string;
  department_name: string;
  subject_count: number;
  offering_count: number;
  completed_topics: number;
  total_topics: number;
  coverage_pct: number;
}

export interface AcademicReportPromotionOutcome {
  key: 'promoted' | 'repeated' | 'deferred';
  label: string;
  count: number;
  percentage: number;
}

export interface AcademicReportsData {
  academicYears: Array<{ id: string; name: string; is_current: boolean }>;
  selectedYearId: string | null;
  selectedYearName: string | null;
  summary: {
    overall_coverage_pct: number;
    total_weekly_periods: number;
    active_teachers_with_load: number;
    tracked_offerings_count: number;
    total_promotion_decisions: number;
  };
  teacherWorkload: AcademicReportTeacherWorkload[];
  curriculumCoverage: AcademicReportDepartmentCoverage[];
  promotionOutcomes: AcademicReportPromotionOutcome[];
}

export async function getAcademicReportsData(
  tenantSlug: string,
  academicYearId?: string
): Promise<{ success: boolean; data: AcademicReportsData | null; error?: string }> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) return { success: false, data: null, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: null, error: 'Tenant not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: null, error: 'Database pool unavailable.' };

  try {
    const yearsRes = await pool.query(
      `SELECT id, name, COALESCE(is_current, false) AS is_current
         FROM public.academic_years
        WHERE tenant_id = $1
        ORDER BY is_current DESC, start_date DESC`,
      [tenantId]
    );

    const academicYears = yearsRes.rows.map(r => ({
      id: String(r.id),
      name: String(r.name),
      is_current: Boolean(r.is_current),
    }));

    const requestedYearId = toValidUuid(academicYearId);
    const matchedYear =
      (requestedYearId ? academicYears.find(y => y.id === requestedYearId) : undefined) ||
      academicYears.find(y => y.is_current) ||
      academicYears[0] ||
      null;

    const selectedYearId = matchedYear?.id ?? null;
    const selectedYearName = matchedYear?.name ?? null;

    // 1. Teacher Workload Distribution (Periods/Week)
    let teacherWorkload: AcademicReportTeacherWorkload[] = [];
    let totalWeeklyPeriods = 0;
    try {
      const wlQuery = `
        SELECT t.id AS teacher_id,
               COALESCE(NULLIF(TRIM(CONCAT(t.first_name, ' ', t.last_name)), ''), 'Unnamed Teacher') AS teacher_name,
               COUNT(so.id)::int AS offering_count,
               COALESCE(SUM(COALESCE(so.periods_per_week, 4)), 0)::int AS total_periods
          FROM public.subject_offerings so
          JOIN public.teachers t
            ON t.id = so.teacher_id
           AND t.tenant_id = so.tenant_id
         WHERE so.tenant_id = $1
           AND so.status = 'active'
           ${selectedYearId ? 'AND so.academic_year_id = $2' : ''}
         GROUP BY t.id, t.first_name, t.last_name
         ORDER BY total_periods DESC, teacher_name ASC`;
      const wlRes = await pool.query(wlQuery, selectedYearId ? [tenantId, selectedYearId] : [tenantId]);
      teacherWorkload = wlRes.rows.map(r => ({
        teacher_id: String(r.teacher_id),
        teacher_name: String(r.teacher_name),
        offering_count: Number(r.offering_count) || 0,
        total_periods: Number(r.total_periods) || 0,
      }));
      totalWeeklyPeriods = teacherWorkload.reduce((sum, t) => sum + t.total_periods, 0);
    } catch {
      teacherWorkload = [];
      totalWeeklyPeriods = 0;
    }

    // 2. Department Curriculum Completion Coverage
    let curriculumCoverage: AcademicReportDepartmentCoverage[] = [];
    let overallCoveragePct = 0;
    let trackedOfferingsCount = 0;
    try {
      const covQuery = `
        SELECT d.id AS department_id,
               d.name AS department_name,
               COUNT(DISTINCT s.id)::int AS subject_count,
               COUNT(DISTINCT so.id)::int AS offering_count,
               COALESCE(SUM(COALESCE(off_cov.completed_topics, 0)), 0)::int AS completed_topics,
               COALESCE(SUM(COALESCE(off_cov.total_topics, 0)), 0)::int AS total_topics,
               COALESCE(ROUND(AVG(off_cov.pct))::int, 0) AS coverage_pct
          FROM public.departments d
          LEFT JOIN public.subjects s
            ON s.department_id = d.id
           AND s.tenant_id = d.tenant_id
           AND COALESCE(s.is_active, true) = true
          LEFT JOIN public.subject_offerings so
            ON so.subject_id = s.id
           AND so.tenant_id = d.tenant_id
           AND so.status = 'active'
           ${selectedYearId ? 'AND so.academic_year_id = $2' : ''}
          LEFT JOIN LATERAL (
            SELECT tc.total_topics,
                   cc.completed_topics,
                   CASE
                     WHEN tc.total_topics > 0
                       THEN LEAST(100.0, (cc.completed_topics::numeric * 100.0) / tc.total_topics)
                     ELSE NULL
                   END AS pct
              FROM (
                SELECT cv_inner.id
                  FROM public.curriculum_versions cv_inner
                 WHERE cv_inner.tenant_id = so.tenant_id
                   AND (
                     cv_inner.id = so.curriculum_version_id
                     OR (
                       so.curriculum_version_id IS NULL
                       AND cv_inner.subject_id = so.subject_id
                       AND cv_inner.academic_year_id = so.academic_year_id
                       AND cv_inner.status = 'published'
                     )
                   )
                 ORDER BY (cv_inner.id = so.curriculum_version_id) DESC, cv_inner.version DESC
                 LIMIT 1
              ) cv
              CROSS JOIN LATERAL (
                SELECT COUNT(*)::int AS total_topics
                  FROM public.curriculum_topics ct
                 WHERE ct.curriculum_version_id = cv.id
              ) tc
              CROSS JOIN LATERAL (
                SELECT COUNT(*)::int AS completed_topics
                  FROM public.curriculum_coverage_log ccl
                 WHERE ccl.offering_id = so.id
                   AND ccl.status = 'completed'
              ) cc
          ) off_cov ON so.id IS NOT NULL
         WHERE d.tenant_id = $1
         GROUP BY d.id, d.name
         ORDER BY coverage_pct DESC, subject_count DESC, d.name ASC`;
      const covRes = await pool.query(covQuery, selectedYearId ? [tenantId, selectedYearId] : [tenantId]);
      curriculumCoverage = covRes.rows.map(r => ({
        department_id: String(r.department_id),
        department_name: String(r.department_name),
        subject_count: Number(r.subject_count) || 0,
        offering_count: Number(r.offering_count) || 0,
        completed_topics: Number(r.completed_topics) || 0,
        total_topics: Number(r.total_topics) || 0,
        coverage_pct: Math.min(100, Math.max(0, Number(r.coverage_pct) || 0)),
      }));

      const totalCompletedAll = curriculumCoverage.reduce((sum, d) => sum + d.completed_topics, 0);
      const totalTopicsAll = curriculumCoverage.reduce((sum, d) => sum + d.total_topics, 0);
      trackedOfferingsCount = curriculumCoverage.reduce((sum, d) => sum + d.offering_count, 0);
      overallCoveragePct = totalTopicsAll > 0 ? Math.min(100, Math.round((totalCompletedAll / totalTopicsAll) * 100)) : 0;
    } catch {
      curriculumCoverage = [];
      overallCoveragePct = 0;
      trackedOfferingsCount = 0;
    }

    // 3. Student Promotion Ratios (excluding reversed promotion runs)
    let promotionOutcomes: AcademicReportPromotionOutcome[] = [];
    let totalPromotionDecisions = 0;
    try {
      const promoRes = await pool.query(
        `WITH reversed_runs AS (
           SELECT DISTINCT source_id
             FROM public.student_lifecycle_events
            WHERE tenant_id = $1
              AND source_entity = 'promotion_run'
              AND event_type = 'promotion_reversed'
              AND source_id IS NOT NULL
         )
         SELECT
           COUNT(*) FILTER (WHERE sle.event_type = 'student_promoted')::int AS promoted,
           COUNT(*) FILTER (WHERE sle.event_type = 'student_repeated')::int AS repeated,
           COUNT(*) FILTER (WHERE sle.event_type = 'student_deferred')::int AS deferred
           FROM public.student_lifecycle_events sle
          WHERE sle.tenant_id = $1
            AND sle.source_entity = 'promotion_run'
            AND sle.event_type IN ('student_promoted', 'student_repeated', 'student_deferred')
            AND (sle.source_id IS NULL OR sle.source_id NOT IN (SELECT source_id FROM reversed_runs))`,
        [tenantId]
      );
      const row = promoRes.rows[0] || { promoted: 0, repeated: 0, deferred: 0 };
      const promoted = Number(row.promoted) || 0;
      const repeated = Number(row.repeated) || 0;
      const deferred = Number(row.deferred) || 0;
      totalPromotionDecisions = promoted + repeated + deferred;

      if (totalPromotionDecisions > 0) {
        promotionOutcomes = [
          {
            key: 'promoted',
            label: 'Promoted',
            count: promoted,
            percentage: Math.round((promoted / totalPromotionDecisions) * 1000) / 10,
          },
          {
            key: 'deferred',
            label: 'Deferred / Conditional',
            count: deferred,
            percentage: Math.round((deferred / totalPromotionDecisions) * 1000) / 10,
          },
          {
            key: 'repeated',
            label: 'Repeated Year',
            count: repeated,
            percentage: Math.round((repeated / totalPromotionDecisions) * 1000) / 10,
          },
        ];
      }
    } catch {
      promotionOutcomes = [];
      totalPromotionDecisions = 0;
    }

    return {
      success: true,
      data: {
        academicYears,
        selectedYearId,
        selectedYearName,
        summary: {
          overall_coverage_pct: overallCoveragePct,
          total_weekly_periods: totalWeeklyPeriods,
          active_teachers_with_load: teacherWorkload.length,
          tracked_offerings_count: trackedOfferingsCount,
          total_promotion_decisions: totalPromotionDecisions,
        },
        teacherWorkload,
        curriculumCoverage,
        promotionOutcomes,
      },
    };
  } catch (err) {
    console.error('getAcademicReportsData error:', err);
    return { success: false, data: null, error: 'Failed to load academic reports.' };
  }
}

export interface TeacherAssignedClassRecord {
  id: string;
  name: string;
  className: string;
  sectionName: string;
  level: string;
  department: string;
  capacity: number;
  students: number;
  attendanceRate: number | null;
  avgScore: number | null;
  isFormMaster: boolean;
  subjects: string[];
  lastAttendance: string | null;
}

export async function getTeacherAssignedClasses(
  tenantSlug: string
): Promise<{
  success: boolean;
  data: TeacherAssignedClassRecord[];
  teacherFound: boolean;
  academicYearName: string | null;
  error?: string;
}> {
  const auth = await authorizeServerAction({
    permission: 'staff.directory.view',
    requestedTenantSlug: tenantSlug,
  });
  if (!auth.ok) {
    return { success: false, data: [], teacherFound: false, academicYearName: null, error: auth.error };
  }

  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], teacherFound: false, academicYearName: null, error: 'Tenant not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, data: [], teacherFound: false, academicYearName: null, error: 'Database pool unavailable.' };
  }

  try {
    const teacherRes = await pool.query(
      `SELECT t.id, d.name AS department_name
         FROM public.teachers t
         LEFT JOIN public.departments d ON d.id = t.department_id AND d.tenant_id = t.tenant_id
        WHERE t.tenant_id = $1
          AND t.profile_id = $2
          AND COALESCE(t.is_active, true) = true
        LIMIT 1`,
      [tenantId, auth.authContext.actorId]
    );

    if (teacherRes.rows.length === 0) {
      return { success: true, data: [], teacherFound: false, academicYearName: null };
    }

    const teacherId = String(teacherRes.rows[0].id);
    const teacherDeptName = teacherRes.rows[0].department_name
      ? String(teacherRes.rows[0].department_name)
      : 'General';

    const yearRes = await pool
      .query(
        `SELECT id, name
           FROM public.academic_years
          WHERE tenant_id = $1
          ORDER BY COALESCE(is_current, false) DESC, start_date DESC NULLS LAST, created_at DESC
          LIMIT 1`,
        [tenantId]
      )
      .catch(() => ({ rows: [] as Array<{ id: string; name: string }> }));

    const activeYearId: string | null = yearRes.rows[0]?.id ? String(yearRes.rows[0].id) : null;
    const academicYearName: string | null = yearRes.rows[0]?.name ? String(yearRes.rows[0].name) : null;

    // 1. Load sections where teacher is Form Master or teaches an offering / legacy assignment
    let sectionRows: Array<Record<string, unknown>> = [];
    try {
      const secRes = await pool.query(
        `SELECT DISTINCT
                s.id,
                s.name AS section_name,
                COALESCE(s.capacity, 40)::int AS capacity,
                (s.class_teacher_id = $2) AS is_form_master,
                c.name AS class_name,
                c.short_name,
                COALESCE(c.level, 'School') AS level,
                c.sort_order
           FROM public.sections s
           JOIN public.classes c ON c.id = s.class_id AND c.tenant_id = s.tenant_id
           LEFT JOIN public.subject_offerings so
             ON so.section_id = s.id
            AND so.tenant_id = s.tenant_id
            AND so.status = 'active'
            AND ($3::uuid IS NULL OR so.academic_year_id = $3)
            AND (so.teacher_id = $2 OR so.assistant_teacher_id = $2)
           LEFT JOIN public.teacher_assignments ta
             ON ta.section_id = s.id
            AND ta.tenant_id = s.tenant_id
            AND ($3::uuid IS NULL OR ta.academic_year_id = $3)
            AND ta.teacher_id = $2
          WHERE s.tenant_id = $1
            AND (s.class_teacher_id = $2 OR so.id IS NOT NULL OR ta.id IS NOT NULL)
          ORDER BY c.sort_order ASC, c.name ASC, s.name ASC`,
        [tenantId, teacherId, activeYearId]
      );
      sectionRows = secRes.rows;
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      const fallbackSecRes = await pool.query(
        `SELECT DISTINCT
                s.id,
                s.name AS section_name,
                COALESCE(s.capacity, 40)::int AS capacity,
                (s.class_teacher_id = $2) AS is_form_master,
                c.name AS class_name,
                c.short_name,
                'School'::text AS level,
                c.sort_order
           FROM public.sections s
           JOIN public.classes c ON c.id = s.class_id AND c.tenant_id = s.tenant_id
           LEFT JOIN public.teacher_assignments ta
             ON ta.section_id = s.id
            AND ta.tenant_id = s.tenant_id
            AND ($3::uuid IS NULL OR ta.academic_year_id = $3)
            AND ta.teacher_id = $2
          WHERE s.tenant_id = $1
            AND (s.class_teacher_id = $2 OR ta.id IS NOT NULL)
          ORDER BY c.sort_order ASC, c.name ASC, s.name ASC`,
        [tenantId, teacherId, activeYearId]
      );
      sectionRows = fallbackSecRes.rows;
    }

    if (sectionRows.length === 0) {
      return { success: true, data: [], teacherFound: true, academicYearName };
    }

    const sectionIds = sectionRows.map(r => String(r.id));

    // 2. Subjects & department per section for this teacher
    const subjectsBySection = new Map<string, Set<string>>();
    const deptBySection = new Map<string, string>();
    try {
      const subjRes = await pool.query(
        `SELECT so.section_id, subj.name AS subject_name, d.name AS department_name
           FROM public.subject_offerings so
           JOIN public.subjects subj ON subj.id = so.subject_id AND subj.tenant_id = so.tenant_id
           LEFT JOIN public.departments d ON d.id = subj.department_id AND d.tenant_id = subj.tenant_id
          WHERE so.tenant_id = $1
            AND so.section_id = ANY($2::uuid[])
            AND so.status = 'active'
            AND ($3::uuid IS NULL OR so.academic_year_id = $3)
            AND (so.teacher_id = $4 OR so.assistant_teacher_id = $4)`,
        [tenantId, sectionIds, activeYearId, teacherId]
      );
      for (const row of subjRes.rows) {
        const secId = String(row.section_id);
        if (!subjectsBySection.has(secId)) subjectsBySection.set(secId, new Set());
        subjectsBySection.get(secId)!.add(String(row.subject_name));
        if (row.department_name && !deptBySection.has(secId)) {
          deptBySection.set(secId, String(row.department_name));
        }
      }
    } catch {
      // Optional subject_offerings fallback
    }

    if (subjectsBySection.size === 0) {
      try {
        const taRes = await pool.query(
          `SELECT ta.section_id, subj.name AS subject_name, d.name AS department_name
             FROM public.teacher_assignments ta
             JOIN public.subjects subj ON subj.id = ta.subject_id AND subj.tenant_id = ta.tenant_id
             LEFT JOIN public.departments d ON d.id = subj.department_id AND d.tenant_id = subj.tenant_id
            WHERE ta.tenant_id = $1
              AND ta.section_id = ANY($2::uuid[])
              AND ($3::uuid IS NULL OR ta.academic_year_id = $3)
              AND ta.teacher_id = $4`,
          [tenantId, sectionIds, activeYearId, teacherId]
        );
        for (const row of taRes.rows) {
          const secId = String(row.section_id);
          if (!subjectsBySection.has(secId)) subjectsBySection.set(secId, new Set());
          subjectsBySection.get(secId)!.add(String(row.subject_name));
          if (row.department_name && !deptBySection.has(secId)) {
            deptBySection.set(secId, String(row.department_name));
          }
        }
      } catch {
        // Ignore if teacher_assignments unavailable
      }
    }

    // 3. Active enrollment counts per section
    const studentCounts = new Map<string, number>();
    try {
      const countRes = await pool.query(
        `SELECT ce.section_id, COUNT(DISTINCT ce.student_id)::int AS cnt
           FROM public.class_enrollments ce
           JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id
          WHERE ce.tenant_id = $1
            AND ce.section_id = ANY($2::uuid[])
            AND st.is_active = true
            AND COALESCE(ce.is_current, true) = true
            AND ($3::uuid IS NULL OR ce.academic_year_id = $3)
          GROUP BY ce.section_id`,
        [tenantId, sectionIds, activeYearId]
      );
      for (const row of countRes.rows) {
        studentCounts.set(String(row.section_id), Number(row.cnt) || 0);
      }
    } catch (err) {
      if (isMissingSchemaError(err)) {
        const fallbackCountRes = await pool
          .query(
            `SELECT ce.section_id, COUNT(DISTINCT ce.student_id)::int AS cnt
               FROM public.class_enrollments ce
               JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id
              WHERE ce.tenant_id = $1
                AND ce.section_id = ANY($2::uuid[])
                AND st.is_active = true
                AND ($3::uuid IS NULL OR ce.academic_year_id = $3)
              GROUP BY ce.section_id`,
            [tenantId, sectionIds, activeYearId]
          )
          .catch(() => ({ rows: [] as Array<{ section_id: string; cnt: number }> }));
        for (const row of fallbackCountRes.rows) {
          studentCounts.set(String(row.section_id), Number(row.cnt) || 0);
        }
      }
    }

    // 4. Attendance rate (last 30 days) & last attendance date per section
    const attendanceMap = new Map<string, { rate: number | null; lastDate: string | null }>();
    try {
      const attRes = await pool.query(
        `SELECT section_id,
                COUNT(*) FILTER (WHERE date >= CURRENT_DATE - INTERVAL '30 days')::int AS total_30d,
                COUNT(*) FILTER (WHERE date >= CURRENT_DATE - INTERVAL '30 days' AND status IN ('present', 'late'))::int AS present_30d,
                MAX(date)::text AS last_date
           FROM public.attendance
          WHERE tenant_id = $1
            AND section_id = ANY($2::uuid[])
          GROUP BY section_id`,
        [tenantId, sectionIds]
      );
      for (const row of attRes.rows) {
        const total = Number(row.total_30d) || 0;
        const present = Number(row.present_30d) || 0;
        attendanceMap.set(String(row.section_id), {
          rate: total > 0 ? Math.round((present / total) * 100) : null,
          lastDate: row.last_date ? String(row.last_date).slice(0, 10) : null,
        });
      }
    } catch {
      // Attendance table optional
    }

    // 5. Average exam score per section (optional)
    const avgScoreMap = new Map<string, number>();
    try {
      const scoreRes = await pool.query(
        `SELECT ce.section_id,
                ROUND(AVG(
                  CASE
                    WHEN COALESCE(em.max_score, 0) > 0 THEN (em.score / em.max_score) * 100
                    ELSE NULL
                  END
                ))::int AS avg_pct
           FROM public.exam_marks em
           JOIN public.class_enrollments ce
             ON ce.student_id = em.student_id
            AND ce.tenant_id = em.tenant_id
          WHERE em.tenant_id = $1
            AND ce.section_id = ANY($2::uuid[])
            AND COALESCE(ce.is_current, true) = true
            AND ($3::uuid IS NULL OR ce.academic_year_id = $3)
          GROUP BY ce.section_id`,
        [tenantId, sectionIds, activeYearId]
      );
      for (const row of scoreRes.rows) {
        if (row.avg_pct !== null && row.avg_pct !== undefined) {
          avgScoreMap.set(String(row.section_id), Math.min(100, Math.max(0, Number(row.avg_pct))));
        }
      }
    } catch {
      // Exam marks optional
    }

    const data: TeacherAssignedClassRecord[] = sectionRows.map(row => {
      const secId = String(row.id);
      const className = String(row.class_name);
      const sectionName = String(row.section_name);
      const shortName = row.short_name ? String(row.short_name) : null;
      const att = attendanceMap.get(secId);

      return {
        id: secId,
        name: shortName ? `${shortName} ${sectionName}` : `${className} — ${sectionName}`,
        className,
        sectionName,
        level: String(row.level || 'School'),
        department: deptBySection.get(secId) || teacherDeptName,
        capacity: Number(row.capacity) || 40,
        students: studentCounts.get(secId) ?? 0,
        attendanceRate: att?.rate ?? null,
        avgScore: avgScoreMap.get(secId) ?? null,
        isFormMaster: Boolean(row.is_form_master),
        subjects: Array.from(subjectsBySection.get(secId) ?? []),
        lastAttendance: att?.lastDate ?? null,
      };
    });

    return { success: true, data, teacherFound: true, academicYearName };
  } catch (err) {
    console.error('getTeacherAssignedClasses error:', err);
    return {
      success: false,
      data: [],
      teacherFound: false,
      academicYearName: null,
      error: 'Failed to load assigned classes.',
    };
  }
}


