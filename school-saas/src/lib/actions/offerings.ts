'use server';

import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { executeAuthorizedServerAction } from '@/lib/auth/server-action-authorization-core';
import { getPgPool } from '@/lib/db/pg-fallback';
import { assertTenantOwnedRecords } from './tenant-owned-records';
import { checkStreamSectionConsistency } from '@/lib/academics/class-structure';
import { revalidatePath } from 'next/cache';

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Unexpected error occurred.';
}

function getErrorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
    ? (err as { code: string }).code
    : undefined;
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface SubjectOfferingRecord {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  academic_year_name?: string;
  term_id?: string;
  term_name?: string;
  subject_id: string;
  subject_name?: string;
  subject_code?: string;
  section_id: string;
  section_name?: string;
  class_name?: string;
  stream_id?: string;
  stream_name?: string;
  teacher_id?: string;
  teacher_name?: string;
  assistant_teacher_id?: string;
  assistant_teacher_name?: string;
  curriculum_version_id?: string;
  periods_per_week: number;
  duration_minutes: number;
  enrollment_capacity?: number;
  current_enrollment?: number;
  is_compulsory: boolean;
  requirement_type?: 'core' | 'elective' | 'optional' | 'applied' | 'everyday';
  elective_group?: string;
  overload_flag?: boolean;
  status: string;
  created_at: string;
}

export interface TermOfferingRecord {
  id: string;
  tenant_id: string;
  subject_offering_id: string;
  term_id: string;
  term_name?: string;
  subject_id?: string;
  subject_name?: string;
  subject_code?: string;
  class_name?: string;
  section_name?: string;
  teacher_id?: string;
  teacher_name?: string;
  assistant_teacher_id?: string;
  assistant_teacher_name?: string;
  periods_per_week: number;
  duration_minutes: number;
  timetable_status: 'draft' | 'scheduled' | 'active' | 'cancelled';
  status: 'active' | 'completed' | 'suspended';
  overload_flag: boolean;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface OfferingMutationResult {
  success: boolean;
  offering?: SubjectOfferingRecord;
  error?: string;
  overload_warning?: boolean;
  current_periods?: number;
  projected_periods?: number;
  max_periods?: number;
  teacher_name?: string;
  overloaded?: boolean;
}

export interface TeacherWorkloadRecord {
  teacher_id: string;
  teacher_name: string;
  department_name?: string;
  total_periods: number;
  offering_count: number;
  overload_flag?: boolean;
  offerings: {
    offering_id: string;
    subject_name: string;
    section_name: string;
    class_name: string;
    periods_per_week: number;
    overload_flag?: boolean;
  }[];
}

export interface AllocationMatrixRow {
  teacher_id: string;
  teacher_name: string;
  employee_id?: string;
  department_name?: string;
  total_periods: number;
  max_periods: number;
  is_overloaded?: boolean;
  assignments: {
    section_id: string;
    section_name: string;
    class_name: string;
    offering_id?: string;
    subject_id?: string;
    subject_name?: string;
    subject_code?: string;
    periods_per_week?: number;
    is_form_tutor?: boolean;
    overload_flag?: boolean;
  }[];
}

// ─────────────────────────────────────────────────────────────
// Helper: tenant ownership validation
// ─────────────────────────────────────────────────────────────


async function resolveUserId(): Promise<string | null> {
  try {
    const { createClient } = await import('@/lib/supabase/server');
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return user?.id || null;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getSubjectOfferings
// ─────────────────────────────────────────────────────────────

export async function getSubjectOfferings(
  tenantSlug: string,
  filters: {
    academic_year_id?: string;
    term_id?: string;
    subject_id?: string;
    teacher_id?: string;
    section_id?: string;
    status?: string;
  } = {}
): Promise<{ success: boolean; data: SubjectOfferingRecord[]; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {
  const tenantId = authorization.target.tenantId;


  try {
    if (!tenantId) return { success: false, data: [], error: 'Tenant not found.' };

    const pool = getPgPool();
    if (pool) {
      const conditions = ['so.tenant_id = $1'];
      const params: unknown[] = [tenantId];
      let p = 2;

      if (filters.academic_year_id) { conditions.push(`so.academic_year_id = $${p++}`); params.push(filters.academic_year_id); }
      if (filters.term_id)           { conditions.push(`so.term_id = $${p++}`);           params.push(filters.term_id); }
      if (filters.subject_id)        { conditions.push(`so.subject_id = $${p++}`);        params.push(filters.subject_id); }
      if (filters.teacher_id)        { conditions.push(`so.teacher_id = $${p++}`);        params.push(filters.teacher_id); }
      if (filters.section_id)        { conditions.push(`so.section_id = $${p++}`);        params.push(filters.section_id); }
      if (filters.status)            { conditions.push(`so.status = $${p++}`);            params.push(filters.status); }

      const res = await pool.query(
        `SELECT
            so.*,
            s.name AS subject_name, s.code AS subject_code,
            sec.name AS section_name,
            cl.name AS class_name,
            ay.name AS academic_year_name,
            t.name AS term_name,
            cs.name AS stream_name,
            (te.first_name || ' ' || te.last_name) AS teacher_name,
            (ate.first_name || ' ' || ate.last_name) AS assistant_teacher_name,
            (SELECT COUNT(*) FROM student_subject_enrollments sse
              WHERE sse.offering_id = so.id AND sse.tenant_id = so.tenant_id AND sse.status = 'active') AS current_enrollment
          FROM subject_offerings so
          JOIN subjects s ON s.id = so.subject_id AND s.tenant_id = so.tenant_id
          JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
          JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = sec.tenant_id
          JOIN academic_years ay ON ay.id = so.academic_year_id AND ay.tenant_id = so.tenant_id
          LEFT JOIN terms t ON t.id = so.term_id AND t.tenant_id = so.tenant_id
          LEFT JOIN curriculum_streams cs ON cs.id = so.stream_id AND cs.tenant_id = so.tenant_id
          LEFT JOIN teachers te ON te.id = so.teacher_id AND te.tenant_id = so.tenant_id
          LEFT JOIN teachers ate ON ate.id = so.assistant_teacher_id AND ate.tenant_id = so.tenant_id
          WHERE ${conditions.join(' AND ')}
          ORDER BY cl.sort_order, sec.name, s.name`,
        params
      );

      return { success: true, data: res.rows };
    }

    // Supabase fallback
    const query = authorization.supabase
      .from('subject_offerings')
      .select(`*, subjects(name, code), sections(name), classes(name), academic_years(name), terms(name), curriculum_streams(name), teachers(first_name, last_name), assistant_teachers:assistant_teacher_id(first_name, last_name)`, { count: 'exact' })
      .eq('tenant_id', tenantId)
      .order('created_at');

    const { data, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as unknown as SubjectOfferingRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: createSubjectOffering
// ─────────────────────────────────────────────────────────────

export async function createSubjectOffering(
  tenantSlug: string,
  payload: {
    academic_year_id: string;
    term_id?: string;
    subject_id: string;
    section_id: string;
    stream_id?: string;
    teacher_id?: string;
    assistant_teacher_id?: string;
    curriculum_version_id?: string;
    periods_per_week?: number;
    duration_minutes?: number;
    enrollment_capacity?: number;
    is_compulsory?: boolean;
    requirement_type?: 'core' | 'elective' | 'optional' | 'applied' | 'everyday';
    elective_group?: string;
    override_overload?: boolean;
  }
): Promise<OfferingMutationResult> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'academic_years', id: payload.academic_year_id, label: 'Academic year' },
      { table: 'terms', id: payload.term_id, label: 'Term' },
      { table: 'subjects', id: payload.subject_id, label: 'Subject' },
      { table: 'sections', id: payload.section_id, label: 'Section' },
      { table: 'curriculum_streams', id: payload.stream_id, label: 'Stream' },
      { table: 'teachers', id: payload.teacher_id, label: 'Teacher' },
      { table: 'teachers', id: payload.assistant_teacher_id, label: 'Assistant teacher' },
      { table: 'curriculum_versions', id: payload.curriculum_version_id, label: 'Curriculum version' },
    ]);

    if (payload.term_id) {
      const term = await pool.query(
        `SELECT id FROM terms WHERE id = $1 AND tenant_id = $2 AND academic_year_id = $3`,
        [payload.term_id, tenantId, payload.academic_year_id],
      );
      if (term.rows.length === 0) throw new Error('Selected term does not belong to the selected academic year.');
    }
    if (payload.curriculum_version_id) {
      const curriculumVersion = await pool.query(
        `SELECT id FROM curriculum_versions
         WHERE id = $1 AND tenant_id = $2 AND subject_id = $3 AND academic_year_id = $4`,
        [payload.curriculum_version_id, tenantId, payload.subject_id, payload.academic_year_id],
      );
      if (curriculumVersion.rows.length === 0) {
        throw new Error('Selected curriculum version does not match the subject and academic year.');
      }
    }

    // Auto-inherit or validate stream consistency against the target section's linked stream
    let effectiveStreamId = payload.stream_id || null;
    try {
      const secStreamRes = await pool.query(
        `SELECT s.name AS section_name, s.stream_id, cs.name AS stream_name
           FROM sections s
           LEFT JOIN curriculum_streams cs ON cs.id = s.stream_id AND cs.tenant_id = s.tenant_id
          WHERE s.id = $1 AND s.tenant_id = $2
          LIMIT 1`,
        [payload.section_id, tenantId]
      );
      const secRow = secStreamRes.rows[0];
      if (secRow?.stream_id) {
        if (!effectiveStreamId) {
          effectiveStreamId = secRow.stream_id;
        } else if (effectiveStreamId !== secRow.stream_id) {
          const reqStreamRes = await pool.query(
            `SELECT name FROM curriculum_streams WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
            [effectiveStreamId, tenantId]
          );
          const check = checkStreamSectionConsistency({
            sectionName: secRow.section_name,
            sectionStreamId: secRow.stream_id,
            sectionStreamName: secRow.stream_name,
            requestedStreamId: effectiveStreamId,
            requestedStreamName: reqStreamRes.rows[0]?.name || null,
          });
          if (!check.ok) {
            return { success: false, error: check.message };
          }
        }
      }
    } catch (err) {
      if (getErrorCode(err) !== '42703') throw err;
    }

    const userId = await resolveUserId();

    let isOverloaded = false;

    // Validate teacher workload if teacher is assigned (Option B: Warn but allow)
    if (payload.teacher_id) {
      const workload = await getTeacherWorkload(tenantSlug, payload.teacher_id, payload.academic_year_id);
      if (workload.success && workload.data) {
        const addedPeriods = payload.periods_per_week || 4;
        const projectedPeriods = workload.data.total_periods + addedPeriods;
        const maxPeriods = 30; // configurable standard threshold

        if (projectedPeriods > maxPeriods) {
          isOverloaded = true;
          if (!payload.override_overload) {
            const tRes = await pool.query('SELECT first_name, last_name FROM teachers WHERE id = $1 AND tenant_id = $2', [payload.teacher_id, tenantId]);
            const teacherName = tRes.rows[0] ? `${tRes.rows[0].first_name} ${tRes.rows[0].last_name}` : 'Teacher';
            return {
              success: false,
              overload_warning: true,
              current_periods: workload.data.total_periods,
              projected_periods: projectedPeriods,
              max_periods: maxPeriods,
              teacher_name: teacherName,
              error: `Assigning this offering will give ${teacherName} ${projectedPeriods} periods/week, exceeding the standard threshold of ${maxPeriods} periods/week.`
            };
          }
        }
      }
    }

    const res = await pool.query(
      `INSERT INTO subject_offerings (
          tenant_id, academic_year_id, term_id, subject_id, section_id, stream_id,
          teacher_id, assistant_teacher_id, curriculum_version_id,
          periods_per_week, duration_minutes, enrollment_capacity,
          is_compulsory, requirement_type, elective_group, overload_flag, status, created_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'active',$17)
        RETURNING id`,
      [
        tenantId,
        payload.academic_year_id,
        payload.term_id || null,
        payload.subject_id,
        payload.section_id,
        effectiveStreamId,
        payload.teacher_id || null,
        payload.assistant_teacher_id || null,
        payload.curriculum_version_id || null,
        payload.periods_per_week || 4,
        payload.duration_minutes || 40,
        payload.enrollment_capacity || null,
        payload.is_compulsory ?? (payload.requirement_type ? payload.requirement_type === 'core' : true),
        payload.requirement_type || 'core',
        payload.elective_group || null,
        isOverloaded,
        userId,
      ]
    );

    const offeringId = res.rows[0].id;

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, $3, 'subject_offering', $4, $5)`,
      [
        tenantId,
        userId,
        isOverloaded ? 'offering.created_with_overload_override' : 'offering.created',
        offeringId,
        JSON.stringify({
          subject_id: payload.subject_id,
          section_id: payload.section_id,
          teacher_id: payload.teacher_id,
          overload_flag: isOverloaded,
        })
      ]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/teacher-allocation`);
    revalidatePath(`/${tenantSlug}/admin/academics/subjects`);
    revalidatePath(`/${tenantSlug}/admin/academics/offerings`);
    return { success: true, overloaded: isOverloaded };
  } catch (err: unknown) {
    if (getErrorCode(err) === '23505') {
      return { success: false, error: 'This subject is already assigned to this class for the selected year/term.' };
    }
    return { success: false, error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: updateSubjectOffering
// ─────────────────────────────────────────────────────────────

export async function updateSubjectOffering(
  tenantSlug: string,
  offeringId: string,
  payload: {
    teacher_id?: string | null;
    assistant_teacher_id?: string | null;
    periods_per_week?: number;
    enrollment_capacity?: number | null;
    status?: string;
    curriculum_version_id?: string | null;
    override_overload?: boolean;
  }
): Promise<OfferingMutationResult> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    const userId = await resolveUserId();

    const current = await pool.query(
      `SELECT academic_year_id, periods_per_week, teacher_id, subject_id
       FROM subject_offerings
       WHERE id = $1 AND tenant_id = $2`,
      [offeringId, tenantId],
    );
    if (current.rows.length === 0) return { success: false, error: 'Offering not found.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'teachers', id: payload.teacher_id, label: 'Teacher' },
      { table: 'teachers', id: payload.assistant_teacher_id, label: 'Assistant teacher' },
      { table: 'curriculum_versions', id: payload.curriculum_version_id, label: 'Curriculum version' },
    ]);

    if (payload.curriculum_version_id) {
      const curriculumVersion = await pool.query(
        `SELECT id FROM curriculum_versions
         WHERE id = $1 AND tenant_id = $2 AND subject_id = $3 AND academic_year_id = $4`,
        [payload.curriculum_version_id, tenantId, current.rows[0].subject_id, current.rows[0].academic_year_id],
      );
      if (curriculumVersion.rows.length === 0) {
        throw new Error('Selected curriculum version does not match the offering subject and academic year.');
      }
    }

    let isOverloaded = false;

    // Re-validate workload if changing teacher or changing periods
    if (payload.teacher_id !== undefined && payload.teacher_id !== null) {
      if (current.rows.length > 0) {
        const workload = await getTeacherWorkload(tenantSlug, payload.teacher_id, current.rows[0].academic_year_id);
        if (workload.success && workload.data) {
          const periodsForThisOffering = payload.periods_per_week ?? current.rows[0].periods_per_week;
          // If the teacher was already assigned to this offering, subtract current periods to get net added
          const alreadyAssigned = current.rows[0].teacher_id === payload.teacher_id;
          const netTotal = alreadyAssigned
            ? (workload.data.total_periods - current.rows[0].periods_per_week + periodsForThisOffering)
            : (workload.data.total_periods + periodsForThisOffering);

          const maxPeriods = 30;
          if (netTotal > maxPeriods) {
            isOverloaded = true;
            if (!payload.override_overload) {
              const tRes = await pool.query('SELECT first_name, last_name FROM teachers WHERE id = $1 AND tenant_id = $2', [payload.teacher_id, tenantId]);
              const teacherName = tRes.rows[0] ? `${tRes.rows[0].first_name} ${tRes.rows[0].last_name}` : 'Teacher';
              return {
                success: false,
                overload_warning: true,
                current_periods: workload.data.total_periods,
                projected_periods: netTotal,
                max_periods: maxPeriods,
                teacher_name: teacherName,
                error: `Assigning this offering will give ${teacherName} ${netTotal} periods/week, exceeding the standard threshold of ${maxPeriods} periods/week.`
              };
            }
          }
        }
      }
    }

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let p = 1;

    if (payload.teacher_id !== undefined)            { sets.push(`teacher_id = $${p++}`);            params.push(payload.teacher_id); }
    if (payload.assistant_teacher_id !== undefined)  { sets.push(`assistant_teacher_id = $${p++}`);  params.push(payload.assistant_teacher_id); }
    if (payload.periods_per_week !== undefined)      { sets.push(`periods_per_week = $${p++}`);      params.push(payload.periods_per_week); }
    if (payload.enrollment_capacity !== undefined)   { sets.push(`enrollment_capacity = $${p++}`);   params.push(payload.enrollment_capacity); }
    if (payload.status !== undefined)                { sets.push(`status = $${p++}`);                params.push(payload.status); }
    if (payload.curriculum_version_id !== undefined) { sets.push(`curriculum_version_id = $${p++}`); params.push(payload.curriculum_version_id); }
    if (isOverloaded || payload.override_overload !== undefined) {
      sets.push(`overload_flag = $${p++}`);
      params.push(isOverloaded);
    }

    params.push(offeringId, tenantId);
    await pool.query(
      `UPDATE subject_offerings SET ${sets.join(', ')}
       WHERE id = $${p} AND tenant_id = $${p + 1}`,
      params
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'offering.updated', 'subject_offering', $3, $4)`,
      [tenantId, userId, offeringId, JSON.stringify({ ...payload, overload_flag: isOverloaded })]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/teacher-allocation`);
    revalidatePath(`/${tenantSlug}/admin/academics/offerings`);
    return { success: true, overloaded: isOverloaded };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: deleteSubjectOffering
// ─────────────────────────────────────────────────────────────

export async function deleteSubjectOffering(
  tenantSlug: string,
  offeringId: string
): Promise<{
  success: boolean; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    const enrollmentCheck = await pool.query(
      `SELECT COUNT(*)
       FROM student_subject_enrollments sse
       JOIN subject_offerings so
         ON so.id = sse.offering_id AND so.tenant_id = sse.tenant_id
       WHERE sse.offering_id = $1 AND so.tenant_id = $2 AND sse.status = 'active'`,
      [offeringId, tenantId]
    );
    if (parseInt(enrollmentCheck.rows[0].count) > 0) {
      return { success: false, error: 'Cannot remove offering with active student enrollments.' };
    }

    await pool.query(
      `DELETE FROM subject_offerings WHERE id = $1 AND tenant_id = $2`,
      [offeringId, tenantId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/teacher-allocation`);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: getTeacherWorkload
// ─────────────────────────────────────────────────────────────

export async function getTeacherWorkload(
  tenantSlug: string,
  teacherId: string,
  academicYearId: string
): Promise<{ success: boolean; data?: { total_periods: number; offering_count: number }; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {
  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'teachers', id: teacherId, label: 'Teacher' },
      { table: 'academic_years', id: academicYearId, label: 'Academic year' },
    ]);

    const res = await pool.query(
      `SELECT
          COALESCE(SUM(periods_per_week), 0) AS total_periods,
          COUNT(*) AS offering_count
        FROM subject_offerings
        WHERE tenant_id = $1 AND teacher_id = $2 AND academic_year_id = $3 AND status = 'active'`,
      [tenantId, teacherId, academicYearId]
    );

    return {
      success: true,
      data: {
        total_periods: parseInt(res.rows[0].total_periods),
        offering_count: parseInt(res.rows[0].offering_count),
      }
    };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: getAllocationMatrix
// ─────────────────────────────────────────────────────────────

export async function getAllocationMatrix(
  tenantSlug: string,
  academicYearId: string,
  termId?: string
): Promise<{ success: boolean; data: AllocationMatrixRow[]; sections: { id: string; name: string; class_name: string }[]; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {
  const tenantId = authorization.target.tenantId;


  try {
    if (!tenantId) return { success: false, data: [], sections: [], error: 'Tenant not found.' };

    const pool = getPgPool();
    if (!pool) return { success: false, data: [], sections: [], error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'academic_years', id: academicYearId, label: 'Academic year' },
      { table: 'terms', id: termId, label: 'Term' },
    ]);

    // Get all sections for this tenant/year
    const sectionsRes = await pool.query(
      `SELECT sec.id, sec.name, cl.name AS class_name
       FROM sections sec
       JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = sec.tenant_id
       WHERE sec.tenant_id = $1
       ORDER BY cl.sort_order, sec.name`,
      [tenantId]
    );
    const sections = sectionsRes.rows;

    // Get all teachers
    const teachersRes = await pool.query(
      `SELECT t.id, (t.first_name || ' ' || t.last_name) AS teacher_name,
              t.employee_id, d.name AS department_name
       FROM teachers t
       LEFT JOIN departments d ON d.id = t.department_id AND d.tenant_id = t.tenant_id
       WHERE t.tenant_id = $1 AND t.is_active = true
       ORDER BY t.first_name, t.last_name`,
      [tenantId]
    );

    // Get all offerings for this year
    const offeringsConditions = ['so.tenant_id = $1', 'so.academic_year_id = $2'];
    const offeringsParams: unknown[] = [tenantId, academicYearId];
    if (termId) {
      offeringsConditions.push('so.term_id = $3');
      offeringsParams.push(termId);
    }

    const offeringsRes = await pool.query(
      `SELECT so.id, so.teacher_id, so.section_id, so.subject_id, so.periods_per_week,
              so.overload_flag,
              s.name AS subject_name, s.code AS subject_code,
              sec.name AS section_name, cl.name AS class_name
       FROM subject_offerings so
       JOIN subjects s ON s.id = so.subject_id AND s.tenant_id = so.tenant_id
       JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
       JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = sec.tenant_id
       WHERE ${offeringsConditions.join(' AND ')} AND so.status = 'active'`,
      offeringsParams
    );

    // Get form tutor assignments
    const tutorsRes = await pool.query(
      `SELECT class_teacher_id AS teacher_id, id AS section_id
       FROM sections WHERE tenant_id = $1 AND class_teacher_id IS NOT NULL`,
      [tenantId]
    );

    const offeringsByTeacher = new Map<string, typeof offeringsRes.rows>();
    for (const o of offeringsRes.rows) {
      if (!o.teacher_id) continue;
      if (!offeringsByTeacher.has(o.teacher_id)) offeringsByTeacher.set(o.teacher_id, []);
      offeringsByTeacher.get(o.teacher_id)!.push(o);
    }

    const tutorsBySectionTeacher = new Map<string, boolean>();
    for (const t of tutorsRes.rows) {
      tutorsBySectionTeacher.set(`${t.teacher_id}:${t.section_id}`, true);
    }

    const matrixRows: AllocationMatrixRow[] = teachersRes.rows.map(teacher => {
      const teacherOfferings = offeringsByTeacher.get(teacher.id) || [];
      const totalPeriods = teacherOfferings.reduce((sum, o) => sum + (o.periods_per_week || 0), 0);

      const assignments = sections.map(section => {
        const offering = teacherOfferings.find(o => o.section_id === section.id);
        const isFormTutor = tutorsBySectionTeacher.has(`${teacher.id}:${section.id}`);
        return {
          section_id: section.id,
          section_name: section.name,
          class_name: section.class_name,
          offering_id: offering?.id,
          subject_id: offering?.subject_id,
          subject_name: offering?.subject_name,
          subject_code: offering?.subject_code,
          periods_per_week: offering?.periods_per_week,
          is_form_tutor: isFormTutor,
          overload_flag: offering?.overload_flag || false,
        };
      });

      return {
        teacher_id: teacher.id,
        teacher_name: teacher.teacher_name,
        employee_id: teacher.employee_id,
        department_name: teacher.department_name,
        total_periods: totalPeriods,
        max_periods: 30,
        is_overloaded: totalPeriods > 30 || teacherOfferings.some(o => o.overload_flag),
        assignments,
      };
    });

    return { success: true, data: matrixRows, sections };
  } catch (err: unknown) {
    return { success: false, data: [], sections: [], error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: getTeacherQualifications
// ─────────────────────────────────────────────────────────────

export async function getTeacherQualifications(
  tenantSlug: string,
  teacherId: string
): Promise<{ success: boolean; data: { subject_id: string; subject_name: string; qualification_level?: string; is_primary: boolean }[]; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {
  const tenantId = authorization.target.tenantId;


  try {
    if (!tenantId) return { success: false, data: [], error: 'Tenant not found.' };

    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'teachers', id: teacherId, label: 'Teacher' },
    ]);

    const res = await pool.query(
      `SELECT tsq.subject_id, s.name AS subject_name, tsq.qualification_level, tsq.is_primary
       FROM teacher_subject_qualifications tsq
       JOIN subjects s ON s.id = tsq.subject_id AND s.tenant_id = tsq.tenant_id
       WHERE tsq.teacher_id = $1 AND tsq.tenant_id = $2
       ORDER BY tsq.is_primary DESC, s.name`,
      [teacherId, tenantId]
    );

    return { success: true, data: res.rows };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: upsertTeacherQualification
// ─────────────────────────────────────────────────────────────

export async function upsertTeacherQualification(
  tenantSlug: string,
  teacherId: string,
  subjectId: string,
  payload: {
  qualification_level?: string; is_primary?: boolean }
): Promise<{ success: boolean; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'teachers', id: teacherId, label: 'Teacher' },
      { table: 'subjects', id: subjectId, label: 'Subject' },
    ]);

    await pool.query(
      `INSERT INTO teacher_subject_qualifications (tenant_id, teacher_id, subject_id, qualification_level, is_primary)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (teacher_id, subject_id) DO UPDATE
         SET qualification_level = EXCLUDED.qualification_level,
             is_primary = EXCLUDED.is_primary,
             updated_at = NOW()`,
      [tenantId, teacherId, subjectId, payload.qualification_level || null, payload.is_primary ?? false]
    );

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: getUnassignedSubjects (alert helper)
// ─────────────────────────────────────────────────────────────

export async function getUnassignedSubjects(
  tenantSlug: string,
  academicYearId: string
): Promise<{ success: boolean; data: { subject_id: string; subject_name: string; subject_code?: string }[]; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {
  const tenantId = authorization.target.tenantId;


  try {
    if (!tenantId) return { success: false, data: [], error: 'Tenant not found.' };

    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'academic_years', id: academicYearId, label: 'Academic year' },
    ]);

    const res = await pool.query(
      `SELECT s.id AS subject_id, s.name AS subject_name, s.code AS subject_code
       FROM subjects s
       WHERE s.tenant_id = $1 AND s.is_active = true
         AND NOT EXISTS (
           SELECT 1 FROM subject_offerings so
           WHERE so.subject_id = s.id
             AND so.tenant_id = s.tenant_id
             AND so.academic_year_id = $2
             AND so.teacher_id IS NOT NULL
             AND so.status = 'active'
         )
       ORDER BY s.name`,
      [tenantId, academicYearId]
    );

    return { success: true, data: res.rows };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: generateTermOfferingsFromYear (Operational Bridge)
// ─────────────────────────────────────────────────────────────

export async function generateTermOfferingsFromYear(
  tenantSlug: string,
  academicYearId: string,
  termId: string
): Promise<{
  success: boolean; count?: number; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'academic_years', id: academicYearId, label: 'Academic year' },
      { table: 'terms', id: termId, label: 'Term' },
    ]);

    const termYear = await pool.query(
      `SELECT id FROM terms WHERE id = $1 AND tenant_id = $2 AND academic_year_id = $3`,
      [termId, tenantId, academicYearId],
    );
    if (termYear.rows.length === 0) {
      throw new Error('Selected term does not belong to the selected academic year.');
    }

    // Batch insert term offerings for all active subject offerings of the year that do not yet exist
    const res = await pool.query(
      `INSERT INTO term_offerings (
         tenant_id, subject_offering_id, term_id, term_teacher_id, assistant_teacher_id,
         periods_per_week, duration_minutes, timetable_status, status, overload_flag
       )
       SELECT
         so.tenant_id,
         so.id AS subject_offering_id,
         $1 AS term_id,
         so.teacher_id AS term_teacher_id,
         so.assistant_teacher_id,
         so.periods_per_week,
         so.duration_minutes,
         'scheduled'::timetable_status,
         'active'::term_offering_status,
         so.overload_flag
       FROM subject_offerings so
       WHERE so.tenant_id = $2
         AND so.academic_year_id = $3
         AND so.status = 'active'
         AND EXISTS (SELECT 1 FROM terms t WHERE t.id = $1 AND t.tenant_id = $2)
       ON CONFLICT (subject_offering_id, term_id) DO NOTHING
       RETURNING id`,
      [termId, tenantId, academicYearId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/offerings`);
    return { success: true, count: res.rowCount ?? 0 };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: getTermOfferings
// ─────────────────────────────────────────────────────────────

export async function getTermOfferings(
  tenantSlug: string,
  filters: {
    term_id?: string;
    academic_year_id?: string;
    subject_id?: string;
    teacher_id?: string;
    section_id?: string;
    timetable_status?: string;
    status?: string;
  } = {}
): Promise<{ success: boolean; data: TermOfferingRecord[]; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {
  const tenantId = authorization.target.tenantId;


  try {
    if (!tenantId) return { success: false, data: [], error: 'Tenant not found.' };

    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

    const conditions = ['tro.tenant_id = $1'];
    const params: unknown[] = [tenantId];
    let p = 2;

    if (filters.term_id)          { conditions.push(`tro.term_id = $${p++}`);          params.push(filters.term_id); }
    if (filters.academic_year_id) { conditions.push(`so.academic_year_id = $${p++}`);  params.push(filters.academic_year_id); }
    if (filters.subject_id)       { conditions.push(`so.subject_id =$${p++}`);        params.push(filters.subject_id); }
    if (filters.teacher_id)       { conditions.push(`(tro.term_teacher_id = $${p} OR (tro.term_teacher_id IS NULL AND so.teacher_id = $${p}))`); params.push(filters.teacher_id); p++; }
    if (filters.section_id)       { conditions.push(`so.section_id = $${p++}`);        params.push(filters.section_id); }
    if (filters.timetable_status) { conditions.push(`tro.timetable_status = $${p++}`); params.push(filters.timetable_status); }
    if (filters.status)           { conditions.push(`tro.status = $${p++}`);           params.push(filters.status); }

    const res = await pool.query(
      `SELECT
         tro.*,
         t.name AS term_name,
         s.id AS subject_id, s.name AS subject_name, s.code AS subject_code,
         sec.name AS section_name, cl.name AS class_name,
         COALESCE(te.first_name || ' ' || te.last_name, ste.first_name || ' ' || ste.last_name) AS teacher_name,
         COALESCE(tro.term_teacher_id, so.teacher_id) AS effective_teacher_id,
         (ate.first_name || ' ' || ate.last_name) AS assistant_teacher_name
       FROM term_offerings tro
       JOIN subject_offerings so ON so.id = tro.subject_offering_id AND so.tenant_id = tro.tenant_id
       JOIN subjects s ON s.id = so.subject_id AND s.tenant_id = so.tenant_id
       JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
       JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = sec.tenant_id
       JOIN terms t ON t.id = tro.term_id AND t.tenant_id = tro.tenant_id
       LEFT JOIN teachers te ON te.id = tro.term_teacher_id AND te.tenant_id = tro.tenant_id
       LEFT JOIN teachers ste ON ste.id = so.teacher_id AND ste.tenant_id = so.tenant_id
       LEFT JOIN teachers ate ON ate.id = tro.assistant_teacher_id AND ate.tenant_id = tro.tenant_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY cl.sort_order, sec.name, s.name`,
      params
    );

    return { success: true, data: res.rows };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: updateTermOffering
// ─────────────────────────────────────────────────────────────

export async function updateTermOffering(
  tenantSlug: string,
  termOfferingId: string,
  payload: {
    term_teacher_id?: string | null;
    assistant_teacher_id?: string | null;
    periods_per_week?: number;
    duration_minutes?: number;
    timetable_status?: 'draft' | 'scheduled' | 'active' | 'cancelled';
    status?: 'active' | 'completed' | 'suspended';
    notes?: string | null;
    override_overload?: boolean;
  }
): Promise<OfferingMutationResult> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    const userId = await resolveUserId();

    const current = await pool.query(
      `SELECT tro.term_id, tro.periods_per_week, tro.term_teacher_id
       FROM term_offerings tro
       JOIN subject_offerings so
         ON so.id = tro.subject_offering_id AND so.tenant_id = tro.tenant_id
       WHERE tro.id = $1 AND tro.tenant_id = $2`,
      [termOfferingId, tenantId],
    );
    if (current.rows.length === 0) return { success: false, error: 'Term offering not found.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'terms', id: current.rows[0].term_id, label: 'Term' },
      { table: 'teachers', id: payload.term_teacher_id, label: 'Term teacher' },
      { table: 'teachers', id: payload.assistant_teacher_id, label: 'Assistant teacher' },
    ]);

    let isOverloaded = false;

    // Check term teacher workload if updating teacher
    if (payload.term_teacher_id) {
      if (current.rows.length > 0) {
        const termId = current.rows[0].term_id;
        const wkRes = await pool.query(
          `SELECT COALESCE(SUM(tro.periods_per_week), 0) AS total_periods,
                  COALESCE(BOOL_OR(tro.overload_flag), false) AS is_overloaded
           FROM term_offerings tro
           JOIN subject_offerings so
             ON so.id = tro.subject_offering_id AND so.tenant_id = tro.tenant_id
           WHERE tro.tenant_id = $1
             AND tro.term_id = $2
             AND COALESCE(tro.term_teacher_id, so.teacher_id) = $3
             AND tro.id <> $4`,
          [tenantId, termId, payload.term_teacher_id, termOfferingId]
        );
        const currentLoad = parseInt(wkRes.rows[0]?.total_periods || '0');
        const added = payload.periods_per_week ?? current.rows[0].periods_per_week;
        const projected = currentLoad + added;
        const maxPeriods = 30;

        if (projected > maxPeriods) {
          isOverloaded = true;
          if (!payload.override_overload) {
            const tRes = await pool.query('SELECT first_name, last_name FROM teachers WHERE id = $1 AND tenant_id = $2', [payload.term_teacher_id, tenantId]);
            const teacherName = tRes.rows[0] ? `${tRes.rows[0].first_name} ${tRes.rows[0].last_name}` : 'Teacher';
            return {
              success: false,
              overload_warning: true,
              current_periods: currentLoad,
              projected_periods: projected,
              max_periods: maxPeriods,
              teacher_name: teacherName,
              error: `Term allocation will give ${teacherName} ${projected} periods/week, exceeding standard limit of ${maxPeriods}.`
            };
          }
        }
      }
    }

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let p = 1;

    if (payload.term_teacher_id !== undefined)      { sets.push(`term_teacher_id = $${p++}`);      params.push(payload.term_teacher_id); }
    if (payload.assistant_teacher_id !== undefined) { sets.push(`assistant_teacher_id = $${p++}`); params.push(payload.assistant_teacher_id); }
    if (payload.periods_per_week !== undefined)     { sets.push(`periods_per_week = $${p++}`);     params.push(payload.periods_per_week); }
    if (payload.duration_minutes !== undefined)     { sets.push(`duration_minutes = $${p++}`);     params.push(payload.duration_minutes); }
    if (payload.timetable_status !== undefined)     { sets.push(`timetable_status = $${p++}`);     params.push(payload.timetable_status); }
    if (payload.status !== undefined)               { sets.push(`status = $${p++}`);               params.push(payload.status); }
    if (payload.notes !== undefined)                { sets.push(`notes = $${p++}`);                params.push(payload.notes); }
    if (isOverloaded || payload.override_overload !== undefined) {
      sets.push(`overload_flag = $${p++}`);
      params.push(isOverloaded);
    }

    params.push(termOfferingId, tenantId);
    await pool.query(
      `UPDATE term_offerings SET ${sets.join(', ')} WHERE id = $${p} AND tenant_id = $${p + 1}`,
      params
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'term_offering.updated', 'term_offering', $3, $4)`,
      [tenantId, userId, termOfferingId, JSON.stringify({ ...payload, overload_flag: isOverloaded })]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/offerings`);
    return { success: true, overloaded: isOverloaded };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
    }
  );
}

// ─────────────────────────────────────────────────────────────
// ACTION: getTeacherTermWorkloadDetailed
// ─────────────────────────────────────────────────────────────

export async function getTeacherTermWorkloadDetailed(
  tenantSlug: string,
  teacherId: string,
  termId: string
): Promise<{ success: boolean; data?: { total_periods: number; offering_count: number; is_overloaded: boolean }; error?: string }> {
  return executeAuthorizedServerAction(
    {
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  },
    requireServerActionAuthorization,
    async (authorization) => {
  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'teachers', id: teacherId, label: 'Teacher' },
      { table: 'terms', id: termId, label: 'Term' },
    ]);

    const res = await pool.query(
      `SELECT COALESCE(SUM(tro.periods_per_week), 0) AS total_periods,
              COUNT(*) AS offering_count,
              COALESCE(BOOL_OR(tro.overload_flag), false) AS is_overloaded
       FROM term_offerings tro
       JOIN subject_offerings so
         ON so.id = tro.subject_offering_id AND so.tenant_id = tro.tenant_id
       WHERE tro.tenant_id = $1
         AND tro.term_id = $2
         AND COALESCE(tro.term_teacher_id, so.teacher_id) = $3`,
      [tenantId, termId, teacherId],
    );

    if (res.rows.length === 0) {
      return { success: true, data: { total_periods: 0, offering_count: 0, is_overloaded: false } };
    }

    const row = res.rows[0];
    return {
      success: true,
      data: {
        total_periods: parseInt(row.total_periods || '0'),
        offering_count: parseInt(row.offering_count || '0'),
        is_overloaded: row.is_overloaded ?? false,
      }
    };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
    }
  );
}