'use server';

import { revalidatePath } from 'next/cache';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';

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
  enrollment_count: number;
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

export interface AssessmentRuleRecord {
  id: string;
  name: string;
  description: string | null;
  academic_year_id: string | null;
  assignments_weight: number;
  project_weight: number;
  ca_weight: number;
  final_exam_weight: number;
  pass_mark: number;
  applicable_class_levels: string[];
  is_default: boolean;
  is_active: boolean;
  updated_at: string;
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
      const dpRes = await pool.query(
        `SELECT d.id, d.name,
                COUNT(DISTINCT s.id)::int AS subject_count,
                COALESCE(ROUND(AVG(ccl.completion_percentage))::int, 0) AS coverage_pct
           FROM public.departments d
           LEFT JOIN public.subjects s ON s.department_id = d.id AND s.tenant_id = d.tenant_id AND COALESCE(s.is_active, true) = true
           LEFT JOIN public.curriculum_versions cv ON cv.subject_id = s.id AND cv.tenant_id = d.tenant_id
           LEFT JOIN public.curriculum_coverage_log ccl ON ccl.curriculum_version_id = cv.id AND ccl.tenant_id = d.tenant_id
          WHERE d.tenant_id = $1
          GROUP BY d.id, d.name
          ORDER BY subject_count DESC, d.name ASC
          LIMIT 6`,
        [tenantId]
      );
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
  migrationNotice?: string;
  error?: string;
}> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) return { success: false, data: [], teachers: [], error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: [], teachers: [], error: 'Tenant not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: [], teachers: [], error: 'Database pool unavailable.' };

  let migrationNotice: string | undefined;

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
        migrationNotice = MIGRATION_HINT;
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

    const [sectionsRes, teachersRes] = await Promise.all([
      pool.query(
        `SELECT s.id, s.class_id, s.name, s.capacity, s.class_teacher_id,
                NULLIF(TRIM(CONCAT(t.first_name, ' ', t.last_name)), '') AS class_teacher_name,
                COUNT(ce.id)::int AS enrollment_count
           FROM public.sections s
           LEFT JOIN public.teachers t ON t.id = s.class_teacher_id AND t.tenant_id = s.tenant_id
           LEFT JOIN public.class_enrollments ce ON ce.section_id = s.id AND ce.tenant_id = s.tenant_id
          WHERE s.tenant_id = $1
          GROUP BY s.id, t.first_name, t.last_name
          ORDER BY s.name ASC`,
        [tenantId]
      ),
      pool.query(
        `SELECT id, TRIM(CONCAT(first_name, ' ', last_name)) AS full_name
           FROM public.teachers
          WHERE tenant_id = $1 AND COALESCE(is_active, true) = true
          ORDER BY first_name ASC, last_name ASC`,
        [tenantId]
      ),
    ]);

    const sectionsByClass = new Map<string, ClassSectionItem[]>();
    for (const row of sectionsRes.rows) {
      const list = sectionsByClass.get(row.class_id) || [];
      list.push({
        id: row.id,
        name: row.name,
        capacity: Number(row.capacity) || 40,
        class_teacher_id: row.class_teacher_id || null,
        class_teacher_name: row.class_teacher_name || null,
        enrollment_count: Number(row.enrollment_count) || 0,
      });
      sectionsByClass.set(row.class_id, list);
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
      migrationNotice,
    };
  } catch (err) {
    console.error('getClassesRegistry error:', err);
    return { success: false, data: [], teachers: [], error: 'Failed to load classes registry.' };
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
      revalidatePath(`/${tenantSlug}/admin/academics/classes`);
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
    revalidatePath(`/${tenantSlug}/admin/academics/classes`);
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
    revalidatePath(`/${tenantSlug}/admin/academics/classes`);
    return { success: true };
  } catch (err) {
    console.error('deleteClassLevel error:', err);
    return { success: false, error: 'Failed to delete class level.' };
  }
}

export async function addClassSection(
  tenantSlug: string,
  payload: {
    class_id: string;
    name: string;
    capacity: number;
    class_teacher_id?: string | null;
  }
): Promise<{ success: boolean; id?: string; error?: string }> {
  const auth = await requireAcademicManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const classId = toValidUuid(payload.class_id);
  const name = payload.name.trim();
  if (!tenantId || !classId || !name) return { success: false, error: 'Class and section arm name are required.' };

  const capacity = Math.max(1, Math.min(500, Math.round(Number(payload.capacity) || 40)));
  const teacherId = toValidUuid(payload.class_teacher_id);

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    const clsCheck = await pool.query(
      `SELECT id FROM public.classes WHERE id = $1 AND tenant_id = $2`,
      [classId, tenantId]
    );
    if (clsCheck.rows.length === 0) return { success: false, error: 'Parent class not found.' };

    if (teacherId) {
      const tCheck = await pool.query(
        `SELECT id FROM public.teachers WHERE id = $1 AND tenant_id = $2`,
        [teacherId, tenantId]
      );
      if (tCheck.rows.length === 0) return { success: false, error: 'Selected teacher does not belong to this school.' };
    }

    const res = await pool.query(
      `INSERT INTO public.sections (tenant_id, class_id, name, capacity, class_teacher_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [tenantId, classId, name, capacity, teacherId]
    );
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'section.created', 'section', res.rows[0].id, { class_id: classId, name, capacity });
    revalidatePath(`/${tenantSlug}/admin/academics/classes`);
    return { success: true, id: res.rows[0].id };
  } catch (err) {
    const e = err as { code?: string };
    if (e.code === '23505') return { success: false, error: `Section "${name}" already exists in this class.` };
    console.error('addClassSection error:', err);
    return { success: false, error: 'Failed to create section arm.' };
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
    revalidatePath(`/${tenantSlug}/admin/academics/classes`);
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
  migrationNotice?: string;
  error?: string;
}> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) return { success: false, data: [], classLevels: [], error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: [], classLevels: [], error: 'Tenant not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: [], classLevels: [], error: 'Database pool unavailable.' };

  try {
    const [rulesRes, classesRes] = await Promise.all([
      pool.query(
        `SELECT id, name, description, academic_year_id,
                assignments_weight, project_weight, ca_weight, final_exam_weight,
                pass_mark, applicable_class_levels, is_default, is_active, updated_at
           FROM public.assessment_rules
          WHERE tenant_id = $1
          ORDER BY is_default DESC, is_active DESC, name ASC`,
        [tenantId]
      ),
      pool.query(
        `SELECT name FROM public.classes WHERE tenant_id = $1 ORDER BY sort_order ASC, name ASC`,
        [tenantId]
      ).catch(() => ({ rows: [] })),
    ]);

    return {
      success: true,
      data: rulesRes.rows.map(r => ({
        id: r.id,
        name: r.name,
        description: r.description || null,
        academic_year_id: r.academic_year_id || null,
        assignments_weight: Number(r.assignments_weight) || 0,
        project_weight: Number(r.project_weight) || 0,
        ca_weight: Number(r.ca_weight) || 0,
        final_exam_weight: Number(r.final_exam_weight) || 0,
        pass_mark: Number(r.pass_mark) || 50,
        applicable_class_levels: Array.isArray(r.applicable_class_levels) ? r.applicable_class_levels : [],
        is_default: Boolean(r.is_default),
        is_active: Boolean(r.is_active),
        updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      })),
      classLevels: classesRes.rows.map(c => String(c.name)),
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { success: true, data: [], classLevels: [], migrationNotice: MIGRATION_HINT };
    }
    console.error('getAssessmentRules error:', err);
    return { success: false, data: [], classLevels: [], error: 'Failed to load assessment rules.' };
  }
}

export async function saveAssessmentRule(
  tenantSlug: string,
  payload: {
    id?: string;
    name: string;
    description?: string;
    assignments_weight: number;
    project_weight: number;
    ca_weight: number;
    final_exam_weight: number;
    pass_mark: number;
    applicable_class_levels: string[];
    is_default?: boolean;
    is_active?: boolean;
  }
): Promise<{ success: boolean; id?: string; error?: string }> {
  const auth = await requireExamConfigManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'Tenant not found.' };

  const name = payload.name.trim();
  if (!name) return { success: false, error: 'Rule name is required.' };

  const assignments = Math.round(Number(payload.assignments_weight) || 0);
  const project = Math.round(Number(payload.project_weight) || 0);
  const ca = Math.round(Number(payload.ca_weight) || 0);
  const finalExam = Math.round(Number(payload.final_exam_weight) || 0);
  const passMark = Math.max(0, Math.min(100, Math.round(Number(payload.pass_mark) || 50)));

  if ([assignments, project, ca, finalExam].some(v => v < 0 || v > 100)) {
    return { success: false, error: 'Each weighting percentage must be between 0 and 100.' };
  }
  const total = assignments + project + ca + finalExam;
  if (total !== 100) {
    return { success: false, error: `Weightings must add up to exactly 100% (currently ${total}%).` };
  }

  const levels = Array.isArray(payload.applicable_class_levels)
    ? payload.applicable_class_levels.map(s => s.trim()).filter(Boolean)
    : [];

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    if (payload.is_default) {
      await pool.query(
        `UPDATE public.assessment_rules SET is_default = false WHERE tenant_id = $1`,
        [tenantId]
      );
    }

    const editId = toValidUuid(payload.id);
    if (editId) {
      const res = await pool.query(
        `UPDATE public.assessment_rules
            SET name = $1, description = $2, assignments_weight = $3, project_weight = $4,
                ca_weight = $5, final_exam_weight = $6, pass_mark = $7,
                applicable_class_levels = $8::text[], is_default = $9, is_active = $10,
                updated_at = NOW()
          WHERE id = $11 AND tenant_id = $12
          RETURNING id`,
        [
          name,
          payload.description?.trim() || null,
          assignments,
          project,
          ca,
          finalExam,
          passMark,
          levels,
          Boolean(payload.is_default),
          payload.is_active !== false,
          editId,
          tenantId,
        ]
      );
      if (res.rows.length === 0) return { success: false, error: 'Assessment rule not found.' };
      await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'assessment_rule.updated', 'assessment_rule', editId, { name, ca, finalExam });
      revalidatePath(`/${tenantSlug}/admin/academics/assessment-rules`);
      return { success: true, id: editId };
    }

    const res = await pool.query(
      `INSERT INTO public.assessment_rules
         (tenant_id, name, description, assignments_weight, project_weight, ca_weight, final_exam_weight, pass_mark, applicable_class_levels, is_default, is_active, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text[], $10, $11, $12)
       RETURNING id`,
      [
        tenantId,
        name,
        payload.description?.trim() || null,
        assignments,
        project,
        ca,
        finalExam,
        passMark,
        levels,
        Boolean(payload.is_default),
        payload.is_active !== false,
        auth.authContext.actorId,
      ]
    );

    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'assessment_rule.created', 'assessment_rule', res.rows[0].id, { name, ca, finalExam });
    revalidatePath(`/${tenantSlug}/admin/academics/assessment-rules`);
    return { success: true, id: res.rows[0].id };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    const e = err as { code?: string };
    if (e.code === '23505') return { success: false, error: `An assessment rule named "${name}" already exists.` };
    console.error('saveAssessmentRule error:', err);
    return { success: false, error: 'Failed to save assessment rule.' };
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

  try {
    await pool.query(`DELETE FROM public.assessment_rules WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
    await logAcademicAudit(pool, tenantId, auth.authContext.actorId, 'assessment_rule.deleted', 'assessment_rule', id, {});
    revalidatePath(`/${tenantSlug}/admin/academics/assessment-rules`);
    return { success: true };
  } catch (err) {
    if (isMissingSchemaError(err)) return { success: false, error: MIGRATION_HINT };
    console.error('deleteAssessmentRule error:', err);
    return { success: false, error: 'Failed to delete assessment rule.' };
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
