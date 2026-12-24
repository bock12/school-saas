'use server';

import { revalidatePath } from 'next/cache';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { assertTenantOwnedRecords } from '@/lib/actions/tenant-owned-records';
import { getPgPool } from '@/lib/db/pg-fallback';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LmsResourceType =
  | 'textbook'
  | 'teacher_guide'
  | 'syllabus'
  | 'pdf'
  | 'document'
  | 'video'
  | 'url'
  | 'handout'
  | 'learning_material'
  | 'other';

const VALID_RESOURCE_TYPES = new Set<LmsResourceType>([
  'textbook',
  'teacher_guide',
  'syllabus',
  'pdf',
  'document',
  'video',
  'url',
  'handout',
  'learning_material',
  'other',
]);

export interface LmsAcademicYearOption {
  id: string;
  name: string;
  is_current: boolean;
}

export interface LmsSubjectOption {
  id: string;
  name: string;
  code: string | null;
}

export interface LmsCourseItem {
  offeringId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  departmentName: string | null;
  className: string;
  sectionName: string;
  teacherName: string;
  curriculumVersionId: string | null;
  curriculumLabel: string | null;
  periodsPerWeek: number;
  enrolledCount: number;
  totalTopics: number;
  completedTopics: number;
  startedTopics: number;
  deferredTopics: number;
  resourceCount: number;
  completionPct: number;
}

export interface LmsMaterialItem {
  id: string;
  title: string;
  resourceType: LmsResourceType;
  description: string | null;
  url: string | null;
  author: string | null;
  isPrimary: boolean;
  subjectId: string | null;
  subjectName: string;
  curriculumVersionId: string | null;
  topicId: string | null;
  topicTitle: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface LmsCourseTopicItem {
  id: string;
  title: string;
  description: string | null;
  term: number | null;
  estimatedPeriods: number;
  status: string;
  outcomeCount: number;
}

export interface LmsCourseDetails {
  course: LmsCourseItem;
  topics: LmsCourseTopicItem[];
  materials: LmsMaterialItem[];
}

export interface LmsWorkspaceData {
  academicYears: LmsAcademicYearOption[];
  selectedAcademicYearId: string;
  courses: LmsCourseItem[];
  materials: LmsMaterialItem[];
  subjects: LmsSubjectOption[];
  permissions: {
    canManageCourses: boolean;
    canManageMaterials: boolean;
  };
}

function sanitizeHttpUrl(raw?: string | null): { valid: boolean; value: string | null } {
  const trimmed = raw?.trim() || '';
  if (!trimmed) return { valid: true, value: null };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, value: null };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, value: null };
  }
}

async function authorizeLmsRead(tenantSlug: string) {
  const candidates = [
    'curriculum.version.create',
    'curriculum.version.review',
    'curriculum.coverage.log',
    'staff.allocations.manage',
    'students.records.view',
  ] as const;

  for (const permission of candidates) {
    const auth = await authorizeServerAction({
      permission,
      requestedTenantSlug: tenantSlug,
    });
    if (auth.ok) return auth;
  }

  return authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });
}

async function authorizeLmsMaterialWrite(tenantSlug: string) {
  const createAuth = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (createAuth.ok) return createAuth;

  return authorizeServerAction({
    permission: 'curriculum.coverage.log',
    requestedTenantSlug: tenantSlug,
  });
}

function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === '42703') return true;
  const msg = String(e.message || '');
  return msg.includes('does not exist') && (msg.includes('relation') || msg.includes('column'));
}

export async function getLmsWorkspace(
  tenantSlug: string,
  requestedYearId?: string,
): Promise<{ success: boolean; data: LmsWorkspaceData; error?: string }> {
  const empty: LmsWorkspaceData = {
    academicYears: [],
    selectedAcademicYearId: '',
    courses: [],
    materials: [],
    subjects: [],
    permissions: { canManageCourses: false, canManageMaterials: false },
  };

  const auth = await authorizeLmsRead(tenantSlug);
  if (!auth.ok) {
    return { success: false, data: empty, error: auth.error };
  }

  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return { success: false, data: empty, error: 'School not found.' };
  }

  const [courseWriteAuth, materialWriteAuth] = await Promise.all([
    authorizeServerAction({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    }),
    authorizeLmsMaterialWrite(tenantSlug),
  ]);

  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      data: {
        ...empty,
        permissions: {
          canManageCourses: courseWriteAuth.ok,
          canManageMaterials: materialWriteAuth.ok,
        },
      },
      error: 'Database unavailable.',
    };
  }

  try {
    const [yearsRes, subjectsRes] = await Promise.all([
      pool.query(
        `SELECT id, name, COALESCE(is_current, false) AS is_current
           FROM public.academic_years
          WHERE tenant_id = $1
          ORDER BY COALESCE(is_current, false) DESC, start_date DESC NULLS LAST, name DESC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, name, code
           FROM public.subjects
          WHERE tenant_id = $1 AND COALESCE(is_active, true) = true
          ORDER BY name ASC`,
        [tenantId],
      ),
    ]);

    const academicYears: LmsAcademicYearOption[] = yearsRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      is_current: Boolean(r.is_current),
    }));

    const selectedAcademicYearId =
      requestedYearId &&
      UUID_RE.test(requestedYearId) &&
      academicYears.some((y) => y.id === requestedYearId)
        ? requestedYearId
        : academicYears.find((y) => y.is_current)?.id ?? academicYears[0]?.id ?? '';

    const subjects: LmsSubjectOption[] = subjectsRes.rows.map((s) => ({
      id: String(s.id),
      name: String(s.name),
      code: s.code ? String(s.code) : null,
    }));

    let courses: LmsCourseItem[] = [];
    if (selectedAcademicYearId) {
      try {
        const coursesRes = await pool.query(
          `SELECT
             so.id AS offering_id,
             s.id AS subject_id,
             s.name AS subject_name,
             s.code AS subject_code,
             d.name AS department_name,
             COALESCE(cl.name, 'General') AS class_name,
             COALESCE(sec.name, '') AS section_name,
             COALESCE(NULLIF(TRIM(te.first_name || ' ' || te.last_name), ''), 'Unassigned') AS teacher_name,
             cv.id AS curriculum_version_id,
             CASE
               WHEN cv.id IS NOT NULL THEN COALESCE(cv.grade_level || ' · v' || cv.version, 'v' || cv.version)
               ELSE NULL
             END AS curriculum_label,
             COALESCE(so.periods_per_week, 4)::int AS periods_per_week,
             GREATEST(
               COALESCE((
                 SELECT COUNT(*)::int
                   FROM public.student_subject_enrollments sse
                  WHERE sse.offering_id = so.id
                    AND sse.tenant_id = so.tenant_id
                    AND sse.status = 'active'
               ), 0),
               CASE
                 WHEN COALESCE(so.is_compulsory, true) THEN COALESCE((
                   SELECT COUNT(*)::int
                     FROM public.enrollments enr
                    WHERE enr.section_id = so.section_id
                      AND enr.academic_year_id = so.academic_year_id
                      AND enr.tenant_id = so.tenant_id
                      AND enr.status = 'active'
                 ), 0)
                 ELSE 0
               END
             )::int AS enrolled_count,
             COALESCE((
               SELECT COUNT(*)::int
                 FROM public.curriculum_topics ct
                WHERE ct.curriculum_version_id = cv.id
             ), 0) AS total_topics,
             COALESCE((
               SELECT COUNT(*)::int
                 FROM public.curriculum_coverage_log ccl
                WHERE ccl.offering_id = so.id AND ccl.status = 'completed'
             ), 0) AS completed_topics,
             COALESCE((
               SELECT COUNT(*)::int
                 FROM public.curriculum_coverage_log ccl
                WHERE ccl.offering_id = so.id AND ccl.status = 'started'
             ), 0) AS started_topics,
             COALESCE((
               SELECT COUNT(*)::int
                 FROM public.curriculum_coverage_log ccl
                WHERE ccl.offering_id = so.id AND ccl.status = 'deferred'
             ), 0) AS deferred_topics,
             COALESCE((
               SELECT COUNT(*)::int
                 FROM public.curriculum_resources cr
                WHERE cr.tenant_id = so.tenant_id
                  AND (
                    (cv.id IS NOT NULL AND cr.curriculum_version_id = cv.id)
                    OR cr.subject_id = s.id
                  )
             ), 0) AS resource_count
           FROM public.subject_offerings so
           JOIN public.subjects s ON s.id = so.subject_id AND s.tenant_id = so.tenant_id
           LEFT JOIN public.departments d ON d.id = s.department_id AND d.tenant_id = so.tenant_id
           LEFT JOIN public.sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
           LEFT JOIN public.classes cl ON cl.id = sec.class_id AND cl.tenant_id = so.tenant_id
           LEFT JOIN public.teachers te ON te.id = so.teacher_id AND te.tenant_id = so.tenant_id
           LEFT JOIN LATERAL (
             SELECT cv_inner.id, cv_inner.grade_level, cv_inner.version
               FROM public.curriculum_versions cv_inner
              WHERE cv_inner.tenant_id = so.tenant_id
                AND (
                  cv_inner.id = so.curriculum_version_id
                  OR (
                    so.curriculum_version_id IS NULL
                    AND cv_inner.subject_id = s.id
                    AND cv_inner.academic_year_id = so.academic_year_id
                    AND cv_inner.status = 'published'
                  )
                )
              ORDER BY (cv_inner.id = so.curriculum_version_id) DESC, cv_inner.version DESC
              LIMIT 1
           ) cv ON true
          WHERE so.tenant_id = $1
            AND so.academic_year_id = $2
            AND so.status = 'active'
          ORDER BY cl.sort_order NULLS LAST, sec.name ASC, s.name ASC`,
          [tenantId, selectedAcademicYearId],
        );

        courses = coursesRes.rows.map((r) => {
          const totalTopics = Number(r.total_topics) || 0;
          const completedTopics = Number(r.completed_topics) || 0;
          const completionPct =
            totalTopics > 0 ? Math.min(100, Math.round((completedTopics / totalTopics) * 100)) : 0;

          return {
            offeringId: String(r.offering_id),
            subjectId: String(r.subject_id),
            subjectName: String(r.subject_name),
            subjectCode: r.subject_code ? String(r.subject_code) : null,
            departmentName: r.department_name ? String(r.department_name) : null,
            className: String(r.class_name || 'General'),
            sectionName: String(r.section_name || ''),
            teacherName: String(r.teacher_name || 'Unassigned'),
            curriculumVersionId: r.curriculum_version_id ? String(r.curriculum_version_id) : null,
            curriculumLabel: r.curriculum_label ? String(r.curriculum_label) : null,
            periodsPerWeek: Number(r.periods_per_week) || 4,
            enrolledCount: Number(r.enrolled_count) || 0,
            totalTopics,
            completedTopics,
            startedTopics: Number(r.started_topics) || 0,
            deferredTopics: Number(r.deferred_topics) || 0,
            resourceCount: Number(r.resource_count) || 0,
            completionPct,
          };
        });
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
      }
    }

    let materials: LmsMaterialItem[] = [];
    try {
      const matRes = await pool.query(
        `SELECT
           cr.id,
           cr.title,
           cr.resource_type,
           cr.description,
           cr.url,
           cr.author,
           cr.is_primary,
           cr.subject_id,
           COALESCE(s.name, 'General Resource') AS subject_name,
           cr.curriculum_version_id,
           cr.topic_id,
           ct.title AS topic_title,
           NULLIF(TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')), '') AS created_by_name,
           cr.created_at
         FROM public.curriculum_resources cr
         LEFT JOIN public.subjects s ON s.id = cr.subject_id AND s.tenant_id = cr.tenant_id
         LEFT JOIN public.curriculum_topics ct ON ct.id = cr.topic_id
         LEFT JOIN public.profiles p ON p.id = cr.created_by
        WHERE cr.tenant_id = $1
        ORDER BY cr.created_at DESC
        LIMIT 100`,
        [tenantId],
      );

      materials = matRes.rows.map((r) => {
        const safeUrl = sanitizeHttpUrl(r.url ? String(r.url) : null);
        const typeStr = String(r.resource_type || 'document') as LmsResourceType;
        return {
          id: String(r.id),
          title: String(r.title),
          resourceType: VALID_RESOURCE_TYPES.has(typeStr) ? typeStr : 'document',
          description: r.description ? String(r.description) : null,
          url: safeUrl.valid ? safeUrl.value : null,
          author: r.author ? String(r.author) : null,
          isPrimary: Boolean(r.is_primary),
          subjectId: r.subject_id ? String(r.subject_id) : null,
          subjectName: String(r.subject_name || 'General Resource'),
          curriculumVersionId: r.curriculum_version_id ? String(r.curriculum_version_id) : null,
          topicId: r.topic_id ? String(r.topic_id) : null,
          topicTitle: r.topic_title ? String(r.topic_title) : null,
          createdByName: r.created_by_name ? String(r.created_by_name) : null,
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        };
      });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    return {
      success: true,
      data: {
        academicYears,
        selectedAcademicYearId,
        courses,
        materials,
        subjects,
        permissions: {
          canManageCourses: courseWriteAuth.ok,
          canManageMaterials: materialWriteAuth.ok,
        },
      },
    };
  } catch (err) {
    return {
      success: false,
      data: {
        ...empty,
        permissions: {
          canManageCourses: courseWriteAuth.ok,
          canManageMaterials: materialWriteAuth.ok,
        },
      },
      error: err instanceof Error ? err.message : 'Failed to load LMS workspace.',
    };
  }
}

export async function getLmsCourseDetails(
  tenantSlug: string,
  offeringId: string,
): Promise<{ success: boolean; data?: LmsCourseDetails; error?: string }> {
  const auth = await authorizeLmsRead(tenantSlug);
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }
  const tenantId = auth.target.tenantId;
  if (!tenantId || !UUID_RE.test(offeringId)) {
    return { success: false, error: 'Invalid course offering.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subject_offerings', id: offeringId, label: 'Subject offering' },
    ]);

    const offRes = await pool.query(
      `SELECT
         so.id AS offering_id,
         s.id AS subject_id,
         s.name AS subject_name,
         s.code AS subject_code,
         d.name AS department_name,
         COALESCE(cl.name, 'General') AS class_name,
         COALESCE(sec.name, '') AS section_name,
         COALESCE(NULLIF(TRIM(te.first_name || ' ' || te.last_name), ''), 'Unassigned') AS teacher_name,
         cv.id AS curriculum_version_id,
         CASE
           WHEN cv.id IS NOT NULL THEN COALESCE(cv.grade_level || ' · v' || cv.version, 'v' || cv.version)
           ELSE NULL
         END AS curriculum_label,
         COALESCE(so.periods_per_week, 4)::int AS periods_per_week,
         GREATEST(
           COALESCE((
             SELECT COUNT(*)::int
               FROM public.student_subject_enrollments sse
              WHERE sse.offering_id = so.id AND sse.tenant_id = so.tenant_id AND sse.status = 'active'
           ), 0),
           CASE
             WHEN COALESCE(so.is_compulsory, true) THEN COALESCE((
               SELECT COUNT(*)::int
                 FROM public.enrollments enr
                WHERE enr.section_id = so.section_id
                  AND enr.academic_year_id = so.academic_year_id
                  AND enr.tenant_id = so.tenant_id
                  AND enr.status = 'active'
             ), 0)
             ELSE 0
           END
         )::int AS enrolled_count
       FROM public.subject_offerings so
       JOIN public.subjects s ON s.id = so.subject_id AND s.tenant_id = so.tenant_id
       LEFT JOIN public.departments d ON d.id = s.department_id AND d.tenant_id = so.tenant_id
       LEFT JOIN public.sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
       LEFT JOIN public.classes cl ON cl.id = sec.class_id AND cl.tenant_id = so.tenant_id
       LEFT JOIN public.teachers te ON te.id = so.teacher_id AND te.tenant_id = so.tenant_id
       LEFT JOIN LATERAL (
         SELECT cv_inner.id, cv_inner.grade_level, cv_inner.version
           FROM public.curriculum_versions cv_inner
          WHERE cv_inner.tenant_id = so.tenant_id
            AND (
              cv_inner.id = so.curriculum_version_id
              OR (
                so.curriculum_version_id IS NULL
                AND cv_inner.subject_id = s.id
                AND cv_inner.academic_year_id = so.academic_year_id
                AND cv_inner.status = 'published'
              )
            )
          ORDER BY (cv_inner.id = so.curriculum_version_id) DESC, cv_inner.version DESC
          LIMIT 1
       ) cv ON true
      WHERE so.id = $1 AND so.tenant_id = $2
      LIMIT 1`,
      [offeringId, tenantId],
    );

    if (offRes.rows.length === 0) {
      return { success: false, error: 'Course offering not found.' };
    }

    const row = offRes.rows[0];
    const curriculumVersionId = row.curriculum_version_id ? String(row.curriculum_version_id) : null;
    const subjectId = String(row.subject_id);

    let topics: LmsCourseTopicItem[] = [];
    if (curriculumVersionId) {
      const topicRes = await pool.query(
        `SELECT
           ct.id,
           ct.title,
           ct.description,
           ct.term,
           COALESCE(ct.estimated_periods, 1)::int AS estimated_periods,
           COALESCE(ccl.status::text, 'planned') AS status,
           (SELECT COUNT(*)::int FROM public.learning_outcomes lo WHERE lo.topic_id = ct.id) AS outcome_count
         FROM public.curriculum_topics ct
         LEFT JOIN public.curriculum_coverage_log ccl
           ON ccl.topic_id = ct.id AND ccl.offering_id = $2
        WHERE ct.curriculum_version_id = $1
        ORDER BY ct.term NULLS FIRST, ct.sequence ASC, ct.title ASC`,
        [curriculumVersionId, offeringId],
      );

      topics = topicRes.rows.map((t) => ({
        id: String(t.id),
        title: String(t.title),
        description: t.description ? String(t.description) : null,
        term: t.term !== null && t.term !== undefined ? Number(t.term) : null,
        estimatedPeriods: Number(t.estimated_periods) || 1,
        status: String(t.status || 'planned'),
        outcomeCount: Number(t.outcome_count) || 0,
      }));
    }

    const matRes = await pool.query(
      `SELECT
         cr.id,
         cr.title,
         cr.resource_type,
         cr.description,
         cr.url,
         cr.author,
         cr.is_primary,
         cr.subject_id,
         COALESCE(s.name, 'General Resource') AS subject_name,
         cr.curriculum_version_id,
         cr.topic_id,
         ct.title AS topic_title,
         NULLIF(TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')), '') AS created_by_name,
         cr.created_at
       FROM public.curriculum_resources cr
       LEFT JOIN public.subjects s ON s.id = cr.subject_id AND s.tenant_id = cr.tenant_id
       LEFT JOIN public.curriculum_topics ct ON ct.id = cr.topic_id
       LEFT JOIN public.profiles p ON p.id = cr.created_by
      WHERE cr.tenant_id = $1
        AND (
          ($2::uuid IS NOT NULL AND cr.curriculum_version_id = $2::uuid)
          OR cr.subject_id = $3
        )
      ORDER BY cr.is_primary DESC, cr.created_at DESC`,
      [tenantId, curriculumVersionId, subjectId],
    );

    const materials: LmsMaterialItem[] = matRes.rows.map((m) => {
      const safeUrl = sanitizeHttpUrl(m.url ? String(m.url) : null);
      const typeStr = String(m.resource_type || 'document') as LmsResourceType;
      return {
        id: String(m.id),
        title: String(m.title),
        resourceType: VALID_RESOURCE_TYPES.has(typeStr) ? typeStr : 'document',
        description: m.description ? String(m.description) : null,
        url: safeUrl.valid ? safeUrl.value : null,
        author: m.author ? String(m.author) : null,
        isPrimary: Boolean(m.is_primary),
        subjectId: m.subject_id ? String(m.subject_id) : null,
        subjectName: String(m.subject_name || 'General Resource'),
        curriculumVersionId: m.curriculum_version_id ? String(m.curriculum_version_id) : null,
        topicId: m.topic_id ? String(m.topic_id) : null,
        topicTitle: m.topic_title ? String(m.topic_title) : null,
        createdByName: m.created_by_name ? String(m.created_by_name) : null,
        createdAt: m.created_at instanceof Date ? m.created_at.toISOString() : String(m.created_at),
      };
    });

    const completedTopics = topics.filter((t) => t.status === 'completed').length;
    const startedTopics = topics.filter((t) => t.status === 'started').length;
    const deferredTopics = topics.filter((t) => t.status === 'deferred').length;
    const completionPct =
      topics.length > 0 ? Math.min(100, Math.round((completedTopics / topics.length) * 100)) : 0;

    return {
      success: true,
      data: {
        course: {
          offeringId: String(row.offering_id),
          subjectId,
          subjectName: String(row.subject_name),
          subjectCode: row.subject_code ? String(row.subject_code) : null,
          departmentName: row.department_name ? String(row.department_name) : null,
          className: String(row.class_name || 'General'),
          sectionName: String(row.section_name || ''),
          teacherName: String(row.teacher_name || 'Unassigned'),
          curriculumVersionId,
          curriculumLabel: row.curriculum_label ? String(row.curriculum_label) : null,
          periodsPerWeek: Number(row.periods_per_week) || 4,
          enrolledCount: Number(row.enrolled_count) || 0,
          totalTopics: topics.length,
          completedTopics,
          startedTopics,
          deferredTopics,
          resourceCount: materials.length,
          completionPct,
        },
        topics,
        materials,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load course details.',
    };
  }
}

export async function createLmsResource(
  tenantSlug: string,
  payload: {
    title: string;
    resourceType: LmsResourceType;
    subjectId?: string | null;
    curriculumVersionId?: string | null;
    topicId?: string | null;
    url?: string | null;
    description?: string | null;
    author?: string | null;
    isPrimary?: boolean;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeLmsMaterialWrite(tenantSlug);
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const tenantId = auth.target.tenantId;
  const actorId = auth.user.id;
  const title = payload.title?.trim() || '';
  if (!title) {
    return { success: false, error: 'Material title is required.' };
  }

  if (!VALID_RESOURCE_TYPES.has(payload.resourceType)) {
    return { success: false, error: 'Invalid resource type.' };
  }

  const urlCheck = sanitizeHttpUrl(payload.url);
  if (!urlCheck.valid) {
    return { success: false, error: 'Resource URL must begin with http:// or https://.' };
  }

  const subjectId = payload.subjectId?.trim() || null;
  const curriculumVersionId = payload.curriculumVersionId?.trim() || null;
  const topicId = payload.topicId?.trim() || null;

  if (subjectId && !UUID_RE.test(subjectId)) {
    return { success: false, error: 'Invalid subject identifier.' };
  }
  if (curriculumVersionId && !UUID_RE.test(curriculumVersionId)) {
    return { success: false, error: 'Invalid curriculum version identifier.' };
  }
  if (topicId && !UUID_RE.test(topicId)) {
    return { success: false, error: 'Invalid topic identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    if (subjectId) {
      await assertTenantOwnedRecords(pool, tenantId, [
        { table: 'subjects', id: subjectId, label: 'Subject' },
      ]);
    }
    if (curriculumVersionId) {
      await assertTenantOwnedRecords(pool, tenantId, [
        { table: 'curriculum_versions', id: curriculumVersionId, label: 'Curriculum version' },
      ]);
    }
    if (topicId) {
      const topicCheck = await pool.query(
        `SELECT ct.id
           FROM public.curriculum_topics ct
           JOIN public.curriculum_versions cv ON cv.id = ct.curriculum_version_id
          WHERE ct.id = $1 AND cv.tenant_id = $2
          LIMIT 1`,
        [topicId, tenantId],
      );
      if (topicCheck.rows.length === 0) {
        return { success: false, error: 'Selected topic does not belong to this school.' };
      }
    }

    await pool.query(
      `INSERT INTO public.curriculum_resources (
         tenant_id, subject_id, curriculum_version_id, topic_id,
         resource_type, title, description, url, author, is_primary, created_by
       ) VALUES ($1, $2, $3, $4, $5::resource_type, $6, $7, $8, $9, $10, $11)`,
      [
        tenantId,
        subjectId,
        curriculumVersionId,
        topicId,
        payload.resourceType,
        title,
        payload.description?.trim() || null,
        urlCheck.value,
        payload.author?.trim() || null,
        Boolean(payload.isPrimary),
        actorId,
      ],
    );

    revalidatePath(`/${tenantSlug}/admin/academics/lms`);
    revalidatePath(`/${tenantSlug}/admin/academics/curriculum`);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create learning material.',
    };
  }
}

export async function deleteLmsResource(
  tenantSlug: string,
  resourceId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeLmsMaterialWrite(tenantSlug);
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  if (!UUID_RE.test(resourceId)) {
    return { success: false, error: 'Invalid resource identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `DELETE FROM public.curriculum_resources
        WHERE id = $1 AND tenant_id = $2
        RETURNING id`,
      [resourceId, auth.target.tenantId],
    );
    if (res.rows.length === 0) {
      return { success: false, error: 'Learning material not found or already deleted.' };
    }

    revalidatePath(`/${tenantSlug}/admin/academics/lms`);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete learning material.',
    };
  }
}
