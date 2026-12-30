'use server';

import { revalidatePath } from 'next/cache';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createClient } from '@/lib/supabase/server';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import {
  StudentElectivePackage,
  SubmitElectivesPayload,
  ElectiveSubmissionAdminRow,
  ReviewStudentElectivesPayload,
  StreamElectiveGroupOption,
  StudentEnrolledSubjectDetail,
  MbsseChoiceOfferingOption,
  MbsseChoiceTemplateData,
} from '@/lib/types/curriculum';
import {
  inferSubjectTier,
  validateMbsseChoiceTemplate,
  type SssCurriculumMode,
  type SubjectTier,
} from '@/lib/academics/sl-sssc-framework';

async function resolveTenantAndActor(slugOrId: string): Promise<{ tenantId: string | null; userId: string | null; isStaff: boolean }> {
  if (!slugOrId || slugOrId === 'undefined' || slugOrId === 'null') {
    return { tenantId: null, userId: null, isStaff: false };
  }

  let userId: string | null = null;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    userId = user?.id || null;
  } catch {
    userId = null;
  }

  if (!userId) {
    return { tenantId: null, userId: null, isStaff: false };
  }

  const pool = getPgPool();
  if (!pool) return { tenantId: null, userId, isStaff: false };

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
  let tenantId: string | null = isUuid ? slugOrId : null;
  if (!tenantId) {
    const res = await pool.query('SELECT id FROM tenants WHERE slug = $1 LIMIT 1', [slugOrId.toLowerCase().trim()]);
    tenantId = res.rows[0]?.id || null;
  }
  if (!tenantId) return { tenantId: null, userId, isStaff: false };

  const profileRes = await pool.query(
    `SELECT tenant_id, role, is_active FROM profiles WHERE id = $1 LIMIT 1`,
    [userId]
  );
  const profile = profileRes.rows[0];
  if (!profile || profile.is_active === false) {
    return { tenantId: null, userId, isStaff: false };
  }

  const isSuper = profile.role === 'super_admin';
  const sameTenant = profile.tenant_id === tenantId;
  if (!isSuper && !sameTenant) {
    return { tenantId: null, userId, isStaff: false };
  }

  const isStaff = isSuper || ['school_admin', 'org_admin', 'vice_principal', 'hod', 'teacher', 'staff'].includes(profile.role);
  return { tenantId, userId, isStaff };
}

async function resolveNormalizedGroupBounds(
  db: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> },
  tenantId: string,
  streamId: string,
  academicYearId: string
): Promise<Array<{ elective_group: string; min_selections: number; max_selections: number }>> {
  const hasSgRes = await db.query(`SELECT to_regclass('public.subject_groups') IS NOT NULL AS exists`);
  const hasSg = Boolean(hasSgRes.rows[0]?.exists);

  if (hasSg) {
    const sgRes = await db.query(
      `SELECT name AS elective_group, min_selections, max_selections
       FROM subject_groups
       WHERE tenant_id = $1
         AND stream_id = $2
         AND rule_type = 'elective'
         AND is_active = true
         AND (academic_year_id IS NULL OR academic_year_id = $3)
       ORDER BY sort_order ASC, name ASC`,
      [tenantId, streamId, academicYearId]
    );
    if (sgRes.rows.length > 0) return sgRes.rows;
  }

  // Fallback: aggregate by normalized group name so row-level drift never causes duplicate checks
  const res = await db.query(
    `SELECT
       COALESCE(NULLIF(trim(elective_group), ''), 'Electives') AS elective_group,
       MIN(min_selections)::int AS min_selections,
       MAX(max_selections)::int AS max_selections
     FROM stream_subject_rules
     WHERE tenant_id = $1
       AND stream_id = $2
       AND rule_type = 'elective'
       AND is_active = true
       AND (academic_year_id IS NULL OR academic_year_id = $3)
     GROUP BY COALESCE(NULLIF(trim(elective_group), ''), 'Electives')
     ORDER BY 1 ASC`,
    [tenantId, streamId, academicYearId]
  );
  return res.rows;
}

// ─────────────────────────────────────────────────────────────
// ACTION: getStudentElectivePackage
// ─────────────────────────────────────────────────────────────

export async function getStudentElectivePackage(
  tenantSlug: string,
  studentId?: string,
  academicYearId?: string
): Promise<{ success: boolean; data?: StudentElectivePackage; error?: string }> {
  try {
    const { tenantId, userId, isStaff } = await resolveTenantAndActor(tenantSlug);
    if (!userId) return { success: false, error: 'Authentication required.' };
    if (!tenantId) return { success: false, error: 'Unauthorized or tenant not found.' };

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    // Resolve academic year if not provided
    let yearId = academicYearId;
    if (!yearId) {
      const yrRes = await pool.query(
        `SELECT id FROM academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
        [tenantId]
      );
      yearId = yrRes.rows[0]?.id;
    }
    if (!yearId) return { success: false, error: 'No active academic year found.' };

    // Resolve studentId securely: students can only view their own package
    let targetStudentId = studentId;
    if (!isStaff) {
      const ownStudentRes = await pool.query(
        `SELECT id FROM students WHERE tenant_id = $1 AND profile_id = $2 LIMIT 1`,
        [tenantId, userId]
      );
      const ownStudentId = ownStudentRes.rows[0]?.id;
      if (!ownStudentId || (targetStudentId && targetStudentId !== ownStudentId)) {
        return { success: false, error: 'You are not authorized to view this student record.' };
      }
      targetStudentId = ownStudentId;
    } else if (!targetStudentId) {
      const firstStudent = await pool.query(
        `SELECT ssa.student_id
         FROM student_stream_assignments ssa
         WHERE ssa.tenant_id = $1 AND ssa.academic_year_id = $2 AND ssa.status = 'active'
         ORDER BY ssa.assigned_at DESC LIMIT 1`,
        [tenantId, yearId]
      );
      targetStudentId = firstStudent.rows[0]?.student_id;
    }

    if (!targetStudentId) {
      return { success: false, error: 'No stream-assigned student found.' };
    }

    // 1. Fetch Student & Stream Assignment details
    const studentQuery = `
      SELECT
        s.id AS student_id,
        (s.first_name || ' ' || s.last_name) AS student_name,
        s.admission_number,
        cl.name AS class_name,
        sec.name AS section_name,
        sec.id AS section_id,
        ssa.id AS assignment_id,
        ssa.stream_id,
        cs.name AS stream_name,
        cs.code AS stream_code,
        $2::uuid AS academic_year_id,
        ay.name AS academic_year_name,
        COALESCE(ssa.electives_submitted, false) AS electives_submitted,
        COALESCE(ssa.electives_approved, false) AS electives_approved,
        COALESCE(ssa.electives_locked, false) AS electives_locked
      FROM students s
      JOIN student_stream_assignments ssa ON ssa.student_id = s.id AND ssa.tenant_id = s.tenant_id AND ssa.academic_year_id = $2 AND ssa.status = 'active'
      JOIN curriculum_streams cs ON cs.id = ssa.stream_id AND cs.tenant_id = s.tenant_id
      LEFT JOIN sections sec ON sec.id = ssa.section_id AND sec.tenant_id = s.tenant_id
      LEFT JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = s.tenant_id
      LEFT JOIN academic_years ay ON ay.id = $2 AND ay.tenant_id = s.tenant_id
      WHERE s.tenant_id = $1 AND s.id = $3
      LIMIT 1
    `;
    const studentRes = await pool.query(studentQuery, [tenantId, yearId, targetStudentId]);
    if (studentRes.rows.length === 0) {
      return { success: false, error: 'Student stream assignment not found for this academic year.' };
    }
    const studentInfo = studentRes.rows[0];

    // 2. Fetch Active Core Subjects (Tier 1 auto-enrolled)
    const coreQuery = `
      SELECT
        sse.id AS enrollment_id,
        s.id AS subject_id,
        s.name AS subject_name,
        s.code AS subject_code,
        so.id AS offering_id,
        sse.enrollment_type,
        sse.approval_status,
        sse.elective_group,
        so.periods_per_week,
        (t.first_name || ' ' || t.last_name) AS teacher_name,
        sse.enrolled_at,
        sse.waitlist_position
      FROM student_subject_enrollments sse
      JOIN subject_offerings so ON so.id = sse.offering_id AND so.tenant_id = sse.tenant_id
      JOIN subjects s ON s.id = so.subject_id AND s.tenant_id = sse.tenant_id
      LEFT JOIN teachers t ON t.id = so.teacher_id AND t.tenant_id = sse.tenant_id
      WHERE sse.tenant_id = $1
        AND sse.student_id = $2
        AND so.academic_year_id = $3
        AND sse.enrollment_type = 'stream_core'
        AND sse.status = 'active'
      ORDER BY s.name
    `;
    const coreRes = await pool.query(coreQuery, [tenantId, targetStudentId, yearId]);
    const coreSubjects: StudentEnrolledSubjectDetail[] = coreRes.rows;

    // 3. Fetch Currently Enrolled Electives
    const existingElectivesRes = await pool.query(
      `SELECT sse.offering_id, sse.approval_status, sse.elective_group
       FROM student_subject_enrollments sse
       JOIN subject_offerings so ON so.id = sse.offering_id AND so.tenant_id = sse.tenant_id
       WHERE sse.tenant_id = $1
         AND sse.student_id = $2
         AND so.academic_year_id = $3
         AND sse.enrollment_type = 'stream_elective'
         AND sse.status = 'active'`,
      [tenantId, targetStudentId, yearId]
    );
    const selectedOfferingIds = existingElectivesRes.rows.map(r => r.offering_id);

    // 4. Authoritative group min/max bounds (avoids row-level drift)
    const groupBounds = await resolveNormalizedGroupBounds(pool, tenantId, studentInfo.stream_id, yearId);
    const boundsByLower = new Map(
      groupBounds.map(b => [b.elective_group.toLowerCase(), b])
    );

    // 5. Fetch Stream Elective Rules and Subject Offerings scoped to academic year
    const rulesQuery = `
      SELECT
        ssr.id AS rule_id,
        ssr.stream_id,
        ssr.subject_id,
        COALESCE(NULLIF(trim(ssr.elective_group), ''), 'Electives') AS elective_group,
        ssr.min_selections,
        ssr.max_selections,
        s.name AS subject_name,
        s.code AS subject_code,
        so.id AS offering_id,
        COALESCE(so.periods_per_week, 4) AS periods_per_week,
        COALESCE(so.duration_minutes, 40) AS duration_minutes,
        (t.first_name || ' ' || t.last_name) AS teacher_name,
        COALESCE(sec.capacity, 35) AS capacity,
        COALESCE((
          SELECT COUNT(*)
          FROM student_subject_enrollments sse_count
          WHERE sse_count.offering_id = so.id
            AND sse_count.tenant_id = $1
            AND sse_count.status = 'active'
            AND sse_count.waitlist_position IS NULL
        ), 0)::int AS enrolled_count
      FROM stream_subject_rules ssr
      JOIN subjects s ON s.id = ssr.subject_id AND s.tenant_id = $1
      JOIN subject_offerings so ON so.subject_id = s.id
                                AND so.academic_year_id = $2
                                AND so.tenant_id = $1
                                AND (so.section_id = $4 OR so.section_id IS NULL)
                                AND so.status = 'active'
      LEFT JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = $1
      LEFT JOIN teachers t ON t.id = so.teacher_id AND t.tenant_id = $1
      WHERE ssr.tenant_id = $1
        AND ssr.stream_id = $3
        AND ssr.rule_type = 'elective'
        AND ssr.is_active = true
        AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = $2)
      ORDER BY elective_group, s.name
    `;

    const rulesRes = await pool.query(rulesQuery, [
      tenantId,
      yearId,
      studentInfo.stream_id,
      studentInfo.section_id || '00000000-0000-0000-0000-000000000000'
    ]);

    const groupsMap = new Map<string, StreamElectiveGroupOption>();
    for (const row of rulesRes.rows) {
      const gName = row.elective_group || 'Electives';
      const bound = boundsByLower.get(gName.toLowerCase());
      if (!groupsMap.has(gName)) {
        groupsMap.set(gName, {
          elective_group: gName,
          min_selections: Number(bound?.min_selections ?? row.min_selections ?? 1),
          max_selections: Number(bound?.max_selections ?? row.max_selections ?? 1),
          options: []
        });
      }

      const grp = groupsMap.get(gName)!;
      const isFull = row.enrolled_count >= row.capacity;

      if (!grp.options.some(o => o.offering_id === row.offering_id)) {
        grp.options.push({
          offering_id: row.offering_id,
          subject_id: row.subject_id,
          subject_name: row.subject_name,
          subject_code: row.subject_code,
          periods_per_week: row.periods_per_week,
          duration_minutes: row.duration_minutes,
          teacher_name: row.teacher_name || undefined,
          capacity: row.capacity,
          enrolled_count: row.enrolled_count,
          is_full: isFull
        });
      }
    }

    return {
      success: true,
      data: {
        student_id: studentInfo.student_id,
        student_name: studentInfo.student_name,
        admission_number: studentInfo.admission_number,
        class_name: studentInfo.class_name,
        section_name: studentInfo.section_name,
        stream_id: studentInfo.stream_id,
        stream_name: studentInfo.stream_name,
        stream_code: studentInfo.stream_code,
        academic_year_id: yearId,
        academic_year_name: studentInfo.academic_year_name,
        core_subjects: coreSubjects,
        elective_groups: Array.from(groupsMap.values()),
        selected_offering_ids: selectedOfferingIds,
        electives_submitted: studentInfo.electives_submitted,
        electives_approved: studentInfo.electives_approved,
        electives_locked: studentInfo.electives_locked
      }
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: submitStudentElectives
// ─────────────────────────────────────────────────────────────

export async function submitStudentElectives(
  tenantSlug: string,
  payload: SubmitElectivesPayload
): Promise<{ success: boolean; message?: string; waitlistCount?: number; error?: string }> {
  const { tenantId, userId, isStaff } = await resolveTenantAndActor(tenantSlug);
  if (!userId) return { success: false, error: 'Authentication required.' };
  if (!tenantId) return { success: false, error: 'Unauthorized or tenant not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Students may only submit for their own student record
    if (!isStaff) {
      const ownRes = await client.query(
        `SELECT id FROM students WHERE id = $1 AND tenant_id = $2 AND profile_id = $3 LIMIT 1`,
        [payload.student_id, tenantId, userId]
      );
      if (ownRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'You are not authorized to submit electives for this student.' };
      }
    }

    // 1. Check if student stream assignment exists and is unlocked
    const ssaRes = await client.query(
      `SELECT id, stream_id, section_id, electives_locked
       FROM student_stream_assignments
       WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3 AND status = 'active'
       LIMIT 1`,
      [tenantId, payload.student_id, payload.academic_year_id]
    );
    if (ssaRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Student stream assignment not found.' };
    }

    const assignment = ssaRes.rows[0];
    if (assignment.electives_locked) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Elective selections have been locked by the school administration.' };
    }

    // 2. Verify every submitted offering belongs to this tenant, academic year, and student's stream rules
    const seenOfferings = new Set<string>();
    const selectedSubjectIds = new Set<string>();

    // Include student's active core subjects in the selected set for prerequisite/incompatible checks
    const coreSubsRes = await client.query(
      `SELECT so.subject_id
       FROM student_subject_enrollments sse
       JOIN subject_offerings so ON so.id = sse.offering_id AND so.tenant_id = sse.tenant_id
       WHERE sse.tenant_id = $1
         AND sse.student_id = $2
         AND so.academic_year_id = $3
         AND sse.enrollment_type = 'stream_core'
         AND sse.status = 'active'`,
      [tenantId, payload.student_id, payload.academic_year_id]
    );
    for (const r of coreSubsRes.rows) selectedSubjectIds.add(r.subject_id);

    const validatedSelections: Array<{ offering_id: string; subject_id: string; elective_group: string }> = [];

    for (const sel of payload.selections) {
      if (seenOfferings.has(sel.offering_id)) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Duplicate subject offering in selection.' };
      }
      seenOfferings.add(sel.offering_id);

      const offRes = await client.query(
        `SELECT so.id, so.subject_id,
                COALESCE(NULLIF(trim(ssr.elective_group), ''), 'Electives') AS matched_group
         FROM subject_offerings so
         JOIN stream_subject_rules ssr ON ssr.subject_id = so.subject_id
                                      AND ssr.tenant_id = so.tenant_id
                                      AND ssr.stream_id = $4
                                      AND ssr.rule_type = 'elective'
                                      AND ssr.is_active = true
                                      AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = $3)
         WHERE so.id = $1
           AND so.tenant_id = $2
           AND so.academic_year_id = $3
           AND so.status = 'active'
           AND (so.section_id = $5 OR so.section_id IS NULL)
         LIMIT 1`,
        [sel.offering_id, tenantId, payload.academic_year_id, assignment.stream_id, assignment.section_id || '00000000-0000-0000-0000-000000000000']
      );

      if (offRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'One or more selected subjects are not valid elective offerings for your stream.' };
      }

      const row = offRes.rows[0];
      selectedSubjectIds.add(row.subject_id);
      validatedSelections.push({
        offering_id: row.id,
        subject_id: row.subject_id,
        elective_group: row.matched_group,
      });
    }

    // 3. Validate selection counts per normalized elective group
    const groupBounds = await resolveNormalizedGroupBounds(client, tenantId, assignment.stream_id, payload.academic_year_id);
    for (const rule of groupBounds) {
      const countInGroup = validatedSelections.filter(
        s => s.elective_group.toLowerCase() === rule.elective_group.toLowerCase()
      ).length;
      if (countInGroup < rule.min_selections) {
        await client.query('ROLLBACK');
        return {
          success: false,
          error: `Please select at least ${rule.min_selections} subject(s) in ${rule.elective_group}. Currently selected: ${countInGroup}.`
        };
      }
      if (countInGroup > rule.max_selections) {
        await client.query('ROLLBACK');
        return {
          success: false,
          error: `You may select at most ${rule.max_selections} subject(s) in ${rule.elective_group}. Currently selected: ${countInGroup}.`
        };
      }
    }

    // 4. Enforce cross-subject rules (incompatible pairs & prerequisites) from subject_selection_rules
    const crossRulesRes = await client.query(
      `SELECT r.rule_type, r.subject_id, r.target_subject_id, r.description,
              s1.name AS subject_name, s2.name AS target_subject_name
       FROM subject_selection_rules r
       LEFT JOIN subjects s1 ON s1.id = r.subject_id AND s1.tenant_id = r.tenant_id
       LEFT JOIN subjects s2 ON s2.id = r.target_subject_id AND s2.tenant_id = r.tenant_id
       WHERE r.tenant_id = $1
         AND r.is_active = true
         AND (r.stream_id IS NULL OR r.stream_id = $2)
         AND r.rule_type IN ('incompatible', 'prerequisite')`,
      [tenantId, assignment.stream_id]
    );

    for (const r of crossRulesRes.rows) {
      if (
        r.rule_type === 'incompatible' &&
        r.subject_id && r.target_subject_id &&
        selectedSubjectIds.has(r.subject_id) &&
        selectedSubjectIds.has(r.target_subject_id)
      ) {
        await client.query('ROLLBACK');
        return {
          success: false,
          error: r.description || `${r.subject_name || 'Selected subject'} cannot be taken together with ${r.target_subject_name || 'another selected subject'}.`
        };
      }
      if (
        r.rule_type === 'prerequisite' &&
        r.subject_id && r.target_subject_id &&
        selectedSubjectIds.has(r.subject_id) &&
        !selectedSubjectIds.has(r.target_subject_id)
      ) {
        await client.query('ROLLBACK');
        return {
          success: false,
          error: r.description || `${r.subject_name || 'Selected subject'} requires ${r.target_subject_name || 'a prerequisite subject'} to be included.`
        };
      }
    }

    // 5. Drop previous active elective enrollments SCOPED to this academic year only
    await client.query(
      `UPDATE student_subject_enrollments sse
       SET status = 'dropped', dropped_at = NOW()
       FROM subject_offerings so
       WHERE sse.offering_id = so.id
         AND sse.tenant_id = $1
         AND so.tenant_id = $1
         AND sse.student_id = $2
         AND so.academic_year_id = $3
         AND sse.enrollment_type = 'stream_elective'
         AND sse.status = 'active'`,
      [tenantId, payload.student_id, payload.academic_year_id]
    );

    let waitlistCount = 0;

    // 6. Insert each chosen elective with capacity and waitlist checking
    for (const sel of validatedSelections) {
      const capRes = await client.query(
        `SELECT so.id, COALESCE(sec.capacity, 35) AS capacity,
                COUNT(sse.id)::int AS current_active
         FROM subject_offerings so
         LEFT JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
         LEFT JOIN student_subject_enrollments sse ON sse.offering_id = so.id
                                                   AND sse.tenant_id = so.tenant_id
                                                   AND sse.status = 'active'
                                                   AND sse.waitlist_position IS NULL
         WHERE so.id = $1 AND so.tenant_id = $2
         GROUP BY so.id, sec.capacity`,
        [sel.offering_id, tenantId]
      );

      let waitlistPos: number | null = null;
      if (capRes.rows.length > 0) {
        const { capacity, current_active } = capRes.rows[0];
        if (current_active >= capacity) {
          const wlRes = await client.query(
            `SELECT COALESCE(MAX(waitlist_position), 0) + 1 AS next_pos
             FROM student_subject_enrollments
             WHERE offering_id = $1 AND tenant_id = $2 AND status = 'active'`,
            [sel.offering_id, tenantId]
          );
          waitlistPos = wlRes.rows[0]?.next_pos || 1;
          waitlistCount++;
        }
      }

      await client.query(
        `INSERT INTO student_subject_enrollments (
           tenant_id, student_id, offering_id,
           status, enrollment_type, elective_group,
           approval_status, waitlist_position, stream_assignment_id,
           enrolled_at
         ) VALUES (
           $1, $2, $3,
           'active', 'stream_elective', $4,
           'pending', $5, $6,
           NOW()
         )
         ON CONFLICT (student_id, offering_id) DO UPDATE SET
           status = 'active',
           enrollment_type = 'stream_elective',
           elective_group = EXCLUDED.elective_group,
           approval_status = 'pending',
           waitlist_position = EXCLUDED.waitlist_position,
           stream_assignment_id = EXCLUDED.stream_assignment_id,
           dropped_at = NULL,
           enrolled_at = NOW()`,
        [tenantId, payload.student_id, sel.offering_id, sel.elective_group, waitlistPos, assignment.id]
      );
    }

    // 7. Update assignment state
    await client.query(
      `UPDATE student_stream_assignments
       SET electives_submitted = true, electives_approved = false
       WHERE id = $1 AND tenant_id = $2`,
      [assignment.id, tenantId]
    );

    // 8. Audit log
    await client.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'student.electives_submitted', 'student_stream_assignment', $3, $4)`,
      [tenantId, userId, assignment.id, JSON.stringify({ selections_count: validatedSelections.length, waitlist_count: waitlistCount })]
    );

    await client.query('COMMIT');

    revalidatePath(`/${tenantSlug}/student/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/stream-assignments`);

    const message = waitlistCount > 0
      ? `Electives submitted successfully. Note: ${waitlistCount} subject(s) are at full capacity and placed on the waitlist.`
      : 'Electives submitted successfully. Awaiting administration review.';

    return { success: true, message, waitlistCount };
  } catch (err: any) {
    await client.query('ROLLBACK');
    return { success: false, error: err.message };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getAdminElectiveSubmissions
// ─────────────────────────────────────────────────────────────

export async function getAdminElectiveSubmissions(
  tenantSlug: string,
  filters: {
    academic_year_id?: string;
    stream_id?: string;
    class_id?: string;
    section_id?: string;
    status?: 'all' | 'pending' | 'approved' | 'rejected' | 'not_submitted' | 'locked';
    search?: string;
  } = {}
): Promise<{
  success: boolean;
  data: ElectiveSubmissionAdminRow[];
  totalStudents: number;
  submittedCount: number;
  pendingCount: number;
  approvedCount: number;
  lockedCount: number;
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
    return { success: false, data: [], totalStudents: 0, submittedCount: 0, pendingCount: 0, approvedCount: 0, lockedCount: 0, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], totalStudents: 0, submittedCount: 0, pendingCount: 0, approvedCount: 0, lockedCount: 0, error: 'Database unavailable.' };

    let yearId = filters.academic_year_id;
    if (!yearId) {
      const curYear = await pool.query(
        `SELECT id FROM academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
        [tenantId]
      );
      yearId = curYear.rows[0]?.id;
    }

    if (!yearId) {
      return { success: true, data: [], totalStudents: 0, submittedCount: 0, pendingCount: 0, approvedCount: 0, lockedCount: 0 };
    }

    const conditions = ['s.tenant_id = $1', 's.is_active = true', 'ssa.academic_year_id = $2', "ssa.status = 'active'"];
    const params: unknown[] = [tenantId, yearId];
    let p = 3;

    if (filters.stream_id) {
      conditions.push(`ssa.stream_id = $${p++}`);
      params.push(filters.stream_id);
    }
    if (filters.class_id) {
      conditions.push(`cl.id = $${p++}`);
      params.push(filters.class_id);
    }
    if (filters.section_id) {
      conditions.push(`sec.id = $${p++}`);
      params.push(filters.section_id);
    }
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'locked') {
        conditions.push(`ssa.electives_locked = true`);
      } else if (filters.status === 'approved') {
        conditions.push(`ssa.electives_approved = true`);
      } else if (filters.status === 'pending') {
        conditions.push(`ssa.electives_submitted = true AND ssa.electives_approved = false`);
      } else if (filters.status === 'not_submitted') {
        conditions.push(`ssa.electives_submitted = false`);
      }
    }
    if (filters.search?.trim()) {
      conditions.push(`(s.first_name ILIKE $${p} OR s.last_name ILIKE $${p} OR s.admission_number ILIKE $${p})`);
      params.push(`%${filters.search.trim()}%`);
      p++;
    }

    const query = `
      SELECT
        ssa.id AS assignment_id,
        s.id AS student_id,
        (s.first_name || ' ' || s.last_name) AS student_name,
        s.admission_number,
        cl.name AS class_name,
        sec.name AS section_name,
        cs.name AS stream_name,
        cs.code AS stream_code,
        COALESCE(ssa.electives_submitted, false) AS electives_submitted,
        COALESCE(ssa.electives_approved, false) AS electives_approved,
        COALESCE(ssa.electives_locked, false) AS electives_locked,
        ssa.assigned_at AS submitted_at,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'enrollment_id', sse.id,
                'subject_name', sub.name,
                'subject_code', sub.code,
                'elective_group', sse.elective_group,
                'approval_status', sse.approval_status,
                'waitlist_position', sse.waitlist_position
              )
            )
            FROM student_subject_enrollments sse
            JOIN subject_offerings so ON so.id = sse.offering_id AND so.tenant_id = s.tenant_id
            JOIN subjects sub ON sub.id = so.subject_id AND sub.tenant_id = s.tenant_id
            WHERE sse.student_id = s.id
              AND sse.tenant_id = s.tenant_id
              AND so.academic_year_id = $2
              AND sse.enrollment_type = 'stream_elective'
              AND sse.status = 'active'
          ),
          '[]'::json
        ) AS chosen_electives
      FROM student_stream_assignments ssa
      JOIN students s ON s.id = ssa.student_id AND s.tenant_id = ssa.tenant_id
      JOIN curriculum_streams cs ON cs.id = ssa.stream_id AND cs.tenant_id = ssa.tenant_id
      LEFT JOIN sections sec ON sec.id = ssa.section_id AND sec.tenant_id = ssa.tenant_id
      LEFT JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = ssa.tenant_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY cl.sort_order NULLS LAST, sec.name, s.last_name, s.first_name
    `;

    const res = await pool.query(query, params);
    const rows: ElectiveSubmissionAdminRow[] = res.rows;

    return {
      success: true,
      data: rows,
      totalStudents: rows.length,
      submittedCount: rows.filter(r => r.electives_submitted).length,
      pendingCount: rows.filter(r => r.electives_submitted && !r.electives_approved).length,
      approvedCount: rows.filter(r => r.electives_approved).length,
      lockedCount: rows.filter(r => r.electives_locked).length,
    };
  } catch (err: any) {
    return {
      success: false,
      data: [],
      totalStudents: 0,
      submittedCount: 0,
      pendingCount: 0,
      approvedCount: 0,
      lockedCount: 0,
      error: err.message
    };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: reviewStudentElectives
// ─────────────────────────────────────────────────────────────

export async function reviewStudentElectives(
  tenantSlug: string,
  payload: ReviewStudentElectivesPayload
): Promise<{ success: boolean; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.approve',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const userId = authorization.user.id;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    const isApprove = payload.action === 'approve';
    const newApprovalStatus = isApprove ? 'approved' : 'rejected';

    await pool.query(
      `UPDATE student_subject_enrollments
       SET approval_status = $1,
           approved_by = $2,
           approved_at = NOW()
       WHERE tenant_id = $3
         AND student_id = $4
         AND stream_assignment_id = $5
         AND enrollment_type = 'stream_elective'
         AND status = 'active'`,
      [newApprovalStatus, userId, tenantId, payload.student_id, payload.assignment_id]
    );

    if (isApprove) {
      await pool.query(
        `UPDATE student_stream_assignments
         SET electives_approved = true
         WHERE id = $1 AND tenant_id = $2`,
        [payload.assignment_id, tenantId]
      );
    } else {
      await pool.query(
        `UPDATE student_stream_assignments
         SET electives_approved = false,
             electives_submitted = false
         WHERE id = $1 AND tenant_id = $2`,
        [payload.assignment_id, tenantId]
      );
    }

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, $3, 'student_stream_assignment', $4, $5)`,
      [
        tenantId,
        userId,
        isApprove ? 'electives.approved' : 'electives.rejected',
        payload.assignment_id,
        JSON.stringify({ action: payload.action, comment: payload.review_comment })
      ]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/electives`);
    revalidatePath(`/${tenantSlug}/student/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/stream-assignments`);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: batchReviewCohortElectives
// ─────────────────────────────────────────────────────────────

export async function batchReviewCohortElectives(
  tenantSlug: string,
  assignmentIds: string[],
  action: 'approve' | 'reject'
): Promise<{ success: boolean; count: number; error?: string }> {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.version.approve',
    requestedTenantSlug: tenantSlug,
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    return { success: false, count: 0, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const userId = authorization.user.id;

  try {
    if (!assignmentIds || assignmentIds.length === 0) {
      return { success: false, count: 0, error: 'No student submissions selected.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, count: 0, error: 'Database unavailable.' };

    const isApprove = action === 'approve';
    const newApprovalStatus = isApprove ? 'approved' : 'rejected';

    await pool.query(
      `UPDATE student_subject_enrollments
       SET approval_status = $1, approved_by = $2, approved_at = NOW()
       WHERE tenant_id = $3
         AND enrollment_type = 'stream_elective'
         AND status = 'active'
         AND stream_assignment_id = ANY($4::uuid[])`,
      [newApprovalStatus, userId, tenantId, assignmentIds]
    );

    if (isApprove) {
      await pool.query(
        `UPDATE student_stream_assignments
         SET electives_approved = true
         WHERE id = ANY($1::uuid[]) AND tenant_id = $2`,
        [assignmentIds, tenantId]
      );
    } else {
      await pool.query(
        `UPDATE student_stream_assignments
         SET electives_approved = false, electives_submitted = false
         WHERE id = ANY($1::uuid[]) AND tenant_id = $2`,
        [assignmentIds, tenantId]
      );
    }

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, $3, 'student_stream_assignment', NULL, $4)`,
      [
        tenantId,
        userId,
        isApprove ? 'electives.batch_approved' : 'electives.batch_rejected',
        JSON.stringify({ count: assignmentIds.length })
      ]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/electives`);
    revalidatePath(`/${tenantSlug}/student/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/stream-assignments`);

    return { success: true, count: assignmentIds.length };
  } catch (err: any) {
    return { success: false, count: 0, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: ensureElectiveRulesAndOfferingsSeeded
// ─────────────────────────────────────────────────────────────

export async function ensureElectiveRulesAndOfferingsSeeded(
  tenantSlug: string
): Promise<{ success: boolean; message: string; error?: string }> {
  if (process.env.NODE_ENV === 'production') {
    return { success: false, message: '', error: 'Demo elective seeding is disabled in production.' };
  }

  const authorization = await requireServerActionAuthorization({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, message: '', error: 'Database unavailable.' };

    const yrRes = await pool.query(
      `SELECT id FROM academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
      [tenantId]
    );
    if (yrRes.rows.length === 0) return { success: false, message: '', error: 'No active academic year found.' };
    const academicYearId = yrRes.rows[0].id;

    const electiveSubjects = [
      { code: 'FMT-01', name: 'Further Mathematics' },
      { code: 'TDR-01', name: 'Technical Drawing' },
      { code: 'AGR-01', name: 'Agricultural Science' },
      { code: 'CSC-01', name: 'Computer Studies' },
      { code: 'FRE-01', name: 'French Language' },
      { code: 'CRS-01', name: 'Christian Religious Studies' },
      { code: 'IRS-01', name: 'Islamic Religious Studies' },
      { code: 'CAC-01', name: 'Cost Accounting' },
      { code: 'BMG-01', name: 'Business Management' },
    ];

    const subjectMap: Record<string, string> = {};
    for (const s of electiveSubjects) {
      const ins = await pool.query(
        `INSERT INTO subjects (tenant_id, code, name, is_examinable, is_elective, is_active)
         VALUES ($1, $2, $3, true, true, true)
         ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [tenantId, s.code, s.name]
      );
      subjectMap[s.code] = ins.rows[0].id;
    }

    const secSci = (await pool.query(`SELECT id FROM sections WHERE tenant_id = $1 AND name = 'SSS 1 Science' LIMIT 1`, [tenantId])).rows[0]?.id;
    const secArt = (await pool.query(`SELECT id FROM sections WHERE tenant_id = $1 AND name = 'SSS 1 Arts' LIMIT 1`, [tenantId])).rows[0]?.id;
    const secCom = (await pool.query(`SELECT id FROM sections WHERE tenant_id = $1 AND name = 'SSS 1 Commercial' LIMIT 1`, [tenantId])).rows[0]?.id;

    const sciStream = (await pool.query(`SELECT id FROM curriculum_streams WHERE tenant_id = $1 AND code = 'SCI_TECH' LIMIT 1`, [tenantId])).rows[0]?.id;
    const langStream = (await pool.query(`SELECT id FROM curriculum_streams WHERE tenant_id = $1 AND code = 'LANG_LIT' LIMIT 1`, [tenantId])).rows[0]?.id;
    const comStream = (await pool.query(`SELECT id FROM curriculum_streams WHERE tenant_id = $1 AND code = 'ECON_BUS' LIMIT 1`, [tenantId])).rows[0]?.id;

    const seedGroup = async (
      streamId: string | undefined,
      groupName: string,
      codes: string[],
      minPicks: number,
      maxPicks: number,
      sectionId?: string
    ) => {
      if (!streamId) return;
      for (const code of codes) {
        const subjId = subjectMap[code];
        if (!subjId) continue;

        await pool.query(
          `INSERT INTO stream_subject_rules (tenant_id, stream_id, subject_id, rule_type, elective_group, min_selections, max_selections, is_active)
           VALUES ($1, $2, $3, 'elective', $4, $5, $6, true)
           ON CONFLICT DO NOTHING`,
          [tenantId, streamId, subjId, groupName, minPicks, maxPicks]
        );

        if (sectionId) {
          await pool.query(
            `INSERT INTO subject_offerings (tenant_id, academic_year_id, subject_id, section_id, periods_per_week, duration_minutes, status, is_compulsory, requirement_type, elective_group)
             SELECT $1, $2, $3, $4, 4, 40, 'active', false, 'elective', $5
             WHERE NOT EXISTS (
               SELECT 1 FROM subject_offerings
               WHERE academic_year_id = $2 AND subject_id = $3 AND section_id = $4 AND term_id IS NULL
             )`,
            [tenantId, academicYearId, subjId, sectionId, groupName]
          );
        }
      }
    };

    await seedGroup(sciStream, 'Group A (Science Electives)', ['FMT-01', 'TDR-01'], 1, 1, secSci);
    await seedGroup(sciStream, 'Group B (Applied Electives)', ['AGR-01', 'CSC-01', 'FRE-01'], 1, 1, secSci);
    await seedGroup(langStream, 'Group A (Humanities Electives)', ['CRS-01', 'IRS-01'], 1, 1, secArt);
    await seedGroup(langStream, 'Group B (Languages & Skills)', ['FRE-01', 'CSC-01'], 1, 1, secArt);
    await seedGroup(comStream, 'Group A (Business Electives)', ['CAC-01', 'BMG-01'], 1, 1, secCom);
    await seedGroup(comStream, 'Group B (Applied Skills)', ['CSC-01', 'AGR-01'], 1, 1, secCom);

    revalidatePath(`/${tenantSlug}/student/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/subject-groups`);
    return { success: true, message: 'Elective groups and offerings initialized successfully.' };
  } catch (err: any) {
    return { success: false, message: '', error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// MBSSE SSSC CHOICE TEMPLATE (4-BUCKET CROSS-STREAM ENGINE)
// ─────────────────────────────────────────────────────────────

export async function getMbsseChoiceTemplateOptions(
  tenantSlug: string,
  studentId?: string,
  academicYearId?: string
): Promise<{ success: boolean; data?: MbsseChoiceTemplateData; error?: string }> {
  try {
    const { tenantId, userId, isStaff } = await resolveTenantAndActor(tenantSlug);
    if (!userId) return { success: false, error: 'Authentication required.' };
    if (!tenantId) return { success: false, error: 'Unauthorized or tenant not found.' };

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    let curriculumMode: SssCurriculumMode = 'flexible';
    try {
      const modeRes = await pool.query(
        `SELECT sss_curriculum_mode FROM tenants WHERE id = $1 LIMIT 1`,
        [tenantId]
      );
      if (modeRes.rows[0]?.sss_curriculum_mode === 'sl_mbsse_sssc') {
        curriculumMode = 'sl_mbsse_sssc';
      }
    } catch (modeErr: any) {
      if (modeErr?.code !== '42703') throw modeErr;
    }

    let yearId = academicYearId;
    if (!yearId) {
      const yrRes = await pool.query(
        `SELECT id FROM academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
        [tenantId]
      );
      yearId = yrRes.rows[0]?.id;
    }
    if (!yearId) return { success: false, error: 'No active academic year found.' };

    let targetStudentId = studentId;
    if (!isStaff) {
      const ownRes = await pool.query(
        `SELECT id FROM students WHERE tenant_id = $1 AND profile_id = $2 LIMIT 1`,
        [tenantId, userId]
      );
      const ownId = ownRes.rows[0]?.id;
      if (!ownId || (targetStudentId && targetStudentId !== ownId)) {
        return { success: false, error: 'You are not authorized to view this student record.' };
      }
      targetStudentId = ownId;
    } else if (!targetStudentId) {
      const firstStudent = await pool.query(
        `SELECT student_id FROM student_stream_assignments
         WHERE tenant_id = $1 AND academic_year_id = $2 AND status = 'active'
         ORDER BY assigned_at DESC LIMIT 1`,
        [tenantId, yearId]
      );
      targetStudentId = firstStudent.rows[0]?.student_id;
    }

    if (!targetStudentId) {
      return { success: false, error: 'No stream-assigned student found.' };
    }

    const stuRes = await pool.query(
      `SELECT
         s.id AS student_id,
         (s.first_name || ' ' || s.last_name) AS student_name,
         s.admission_number,
         cl.name AS class_name,
         sec.name AS section_name,
         sec.id AS section_id,
         ssa.stream_id,
         cs.name AS stream_name,
         cs.code AS stream_code,
         ay.name AS academic_year_name,
         COALESCE(ssa.electives_submitted, false) AS electives_submitted,
         COALESCE(ssa.electives_approved, false) AS electives_approved,
         COALESCE(ssa.electives_locked, false) AS electives_locked
       FROM students s
       JOIN student_stream_assignments ssa
         ON ssa.student_id = s.id AND ssa.tenant_id = s.tenant_id AND ssa.academic_year_id = $2 AND ssa.status = 'active'
       JOIN curriculum_streams cs ON cs.id = ssa.stream_id AND cs.tenant_id = s.tenant_id
       LEFT JOIN sections sec ON sec.id = ssa.section_id AND sec.tenant_id = s.tenant_id
       LEFT JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = s.tenant_id
       LEFT JOIN academic_years ay ON ay.id = $2 AND ay.tenant_id = s.tenant_id
       WHERE s.tenant_id = $1 AND s.id = $3
       LIMIT 1`,
      [tenantId, yearId, targetStudentId]
    );
    if (stuRes.rows.length === 0) {
      return { success: false, error: 'Student stream assignment not found for this academic year.' };
    }
    const stu = stuRes.rows[0];

    const existingRes = await pool.query(
      `SELECT sse.offering_id
       FROM student_subject_enrollments sse
       JOIN subject_offerings so ON so.id = sse.offering_id AND so.tenant_id = sse.tenant_id
       WHERE sse.tenant_id = $1
         AND sse.student_id = $2
         AND so.academic_year_id = $3
         AND sse.status = 'active'`,
      [tenantId, targetStudentId, yearId]
    );
    const selectedOfferingIds = existingRes.rows.map(r => String(r.offering_id));

    let rows: any[] = [];
    try {
      const q = await pool.query(
        `SELECT
           so.id AS offering_id,
           so.subject_id,
           s.name AS subject_name,
           s.code AS subject_code,
           ssr.stream_id,
           cs.name AS stream_name,
           cs.code AS stream_code,
           ssr.rule_type::text AS rule_type,
           ssr.subject_tier,
           ssr.elective_group,
           COALESCE(so.periods_per_week, 4)::int AS periods_per_week,
           COALESCE(so.duration_minutes, 40)::int AS duration_minutes,
           (t.first_name || ' ' || t.last_name) AS teacher_name,
           COALESCE(sec.capacity, 35)::int AS capacity,
           COALESCE((
             SELECT COUNT(*) FROM student_subject_enrollments sse_c
             WHERE sse_c.offering_id = so.id AND sse_c.tenant_id = $1
               AND sse_c.status = 'active' AND sse_c.waitlist_position IS NULL
           ), 0)::int AS enrolled_count
         FROM stream_subject_rules ssr
         JOIN curriculum_streams cs ON cs.id = ssr.stream_id AND cs.tenant_id = $1 AND cs.is_active = true
         JOIN subjects s ON s.id = ssr.subject_id AND s.tenant_id = $1 AND s.is_active = true
         JOIN subject_offerings so ON so.subject_id = s.id AND so.tenant_id = $1
           AND so.academic_year_id = $2 AND so.status = 'active'
           AND (so.stream_id IS NULL OR so.stream_id = ssr.stream_id)
         LEFT JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = $1
         LEFT JOIN teachers t ON t.id = so.teacher_id AND t.tenant_id = $1
         WHERE ssr.tenant_id = $1
           AND ssr.is_active = true
           AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = $2)
         ORDER BY cs.name ASC, s.name ASC`,
        [tenantId, yearId]
      );
      rows = q.rows;
    } catch (tierErr: any) {
      if (tierErr?.code !== '42703') throw tierErr;
      const q = await pool.query(
        `SELECT
           so.id AS offering_id,
           so.subject_id,
           s.name AS subject_name,
           s.code AS subject_code,
           ssr.stream_id,
           cs.name AS stream_name,
           cs.code AS stream_code,
           ssr.rule_type::text AS rule_type,
           NULL::text AS subject_tier,
           ssr.elective_group,
           COALESCE(so.periods_per_week, 4)::int AS periods_per_week,
           COALESCE(so.duration_minutes, 40)::int AS duration_minutes,
           (t.first_name || ' ' || t.last_name) AS teacher_name,
           COALESCE(sec.capacity, 35)::int AS capacity,
           COALESCE((
             SELECT COUNT(*) FROM student_subject_enrollments sse_c
             WHERE sse_c.offering_id = so.id AND sse_c.tenant_id = $1
               AND sse_c.status = 'active' AND sse_c.waitlist_position IS NULL
           ), 0)::int AS enrolled_count
         FROM stream_subject_rules ssr
         JOIN curriculum_streams cs ON cs.id = ssr.stream_id AND cs.tenant_id = $1 AND cs.is_active = true
         JOIN subjects s ON s.id = ssr.subject_id AND s.tenant_id = $1 AND s.is_active = true
         JOIN subject_offerings so ON so.subject_id = s.id AND so.tenant_id = $1
           AND so.academic_year_id = $2 AND so.status = 'active'
           AND (so.stream_id IS NULL OR so.stream_id = ssr.stream_id)
         LEFT JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = $1
         LEFT JOIN teachers t ON t.id = so.teacher_id AND t.tenant_id = $1
         WHERE ssr.tenant_id = $1
           AND ssr.is_active = true
           AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = $2)
         ORDER BY cs.name ASC, s.name ASC`,
        [tenantId, yearId]
      );
      rows = q.rows;
    }

    const buckets: MbsseChoiceTemplateData['buckets'] = {
      ownCore: [],
      ownApplied: [],
      otherApplied: [],
      otherEveryday: [],
    };
    const seenByBucket = new Set<string>();

    for (const r of rows) {
      const tier: SubjectTier = inferSubjectTier({
        subject_tier: r.subject_tier,
        rule_type: r.rule_type,
        elective_group: r.elective_group,
      });
      const isOwn = String(r.stream_id) === String(stu.stream_id);
      let bucket: MbsseChoiceOfferingOption['bucket'] | null = null;
      if (isOwn && tier === 'core') bucket = 'ownCore';
      else if (isOwn && tier === 'applied') bucket = 'ownApplied';
      else if (!isOwn && tier === 'applied') bucket = 'otherApplied';
      else if (!isOwn && tier === 'everyday') bucket = 'otherEveryday';

      if (!bucket) continue;
      const dedupeKey = `${bucket}:${r.offering_id}`;
      if (seenByBucket.has(dedupeKey)) continue;
      seenByBucket.add(dedupeKey);

      buckets[bucket].push({
        offering_id: String(r.offering_id),
        subject_id: String(r.subject_id),
        subject_name: String(r.subject_name),
        subject_code: String(r.subject_code || ''),
        stream_id: String(r.stream_id),
        stream_name: String(r.stream_name),
        stream_code: String(r.stream_code),
        subject_tier: tier,
        bucket,
        periods_per_week: Number(r.periods_per_week || 4),
        duration_minutes: Number(r.duration_minutes || 40),
        teacher_name: r.teacher_name || undefined,
        capacity: Number(r.capacity || 35),
        enrolled_count: Number(r.enrolled_count || 0),
        is_full: Number(r.enrolled_count || 0) >= Number(r.capacity || 35),
      });
    }

    return {
      success: true,
      data: {
        curriculum_mode: curriculumMode,
        student_id: String(stu.student_id),
        student_name: String(stu.student_name),
        admission_number: String(stu.admission_number || ''),
        class_name: String(stu.class_name || ''),
        section_name: String(stu.section_name || ''),
        stream_id: String(stu.stream_id),
        stream_name: String(stu.stream_name),
        stream_code: String(stu.stream_code),
        academic_year_id: String(yearId),
        academic_year_name: String(stu.academic_year_name || ''),
        electives_submitted: Boolean(stu.electives_submitted),
        electives_approved: Boolean(stu.electives_approved),
        electives_locked: Boolean(stu.electives_locked),
        buckets,
        selected_offering_ids: selectedOfferingIds,
      },
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function submitMbsseChoiceTemplate(
  tenantSlug: string,
  payload: {
    student_id: string;
    academic_year_id: string;
    offering_ids: string[];
  }
): Promise<{ success: boolean; message?: string; waitlistCount?: number; errors?: string[]; error?: string }> {
  const { tenantId, userId, isStaff } = await resolveTenantAndActor(tenantSlug);
  if (!userId) return { success: false, error: 'Authentication required.' };
  if (!tenantId) return { success: false, error: 'Unauthorized or tenant not found.' };

  const uniqueOfferingIds = Array.from(new Set((payload.offering_ids || []).filter(Boolean)));
  if (uniqueOfferingIds.length === 0) {
    return { success: false, error: 'Select subjects matching the MBSSE Choice Template before submitting.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (!isStaff) {
      const ownRes = await client.query(
        `SELECT id FROM students WHERE id = $1 AND tenant_id = $2 AND profile_id = $3 LIMIT 1`,
        [payload.student_id, tenantId, userId]
      );
      if (ownRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'You are not authorized to submit subjects for this student.' };
      }
    }

    const ssaRes = await client.query(
      `SELECT id, stream_id, electives_locked
       FROM student_stream_assignments
       WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3 AND status = 'active'
       LIMIT 1`,
      [tenantId, payload.student_id, payload.academic_year_id]
    );
    if (ssaRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Student stream assignment not found.' };
    }
    const assignment = ssaRes.rows[0];
    if (assignment.electives_locked) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Selections are locked by the school administration.' };
    }

    // Resolve authoritative stream & tier for each selected offering from stream_subject_rules
    const resolved: Array<{
      offering_id: string;
      subject_id: string;
      stream_id: string;
      tier: SubjectTier;
    }> = [];

    for (const offId of uniqueOfferingIds) {
      let offRow: any = null;
      await client.query('SAVEPOINT sp_mbsse_pick');
      try {
        const res = await client.query(
          `SELECT so.id AS offering_id, so.subject_id, ssr.stream_id,
                  ssr.rule_type::text AS rule_type, ssr.subject_tier, ssr.elective_group
           FROM subject_offerings so
           JOIN stream_subject_rules ssr
             ON ssr.subject_id = so.subject_id AND ssr.tenant_id = so.tenant_id AND ssr.is_active = true
            AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = $3)
            AND (so.stream_id IS NULL OR so.stream_id = ssr.stream_id)
           WHERE so.id = $1 AND so.tenant_id = $2 AND so.academic_year_id = $3 AND so.status = 'active'
           ORDER BY (ssr.stream_id = $4) DESC
           LIMIT 1`,
          [offId, tenantId, payload.academic_year_id, assignment.stream_id]
        );
        await client.query('RELEASE SAVEPOINT sp_mbsse_pick');
        offRow = res.rows[0] || null;
      } catch (err: any) {
        await client.query('ROLLBACK TO SAVEPOINT sp_mbsse_pick');
        if (err?.code !== '42703') throw err;
        const res = await client.query(
          `SELECT so.id AS offering_id, so.subject_id, ssr.stream_id,
                  ssr.rule_type::text AS rule_type, NULL::text AS subject_tier, ssr.elective_group
           FROM subject_offerings so
           JOIN stream_subject_rules ssr
             ON ssr.subject_id = so.subject_id AND ssr.tenant_id = so.tenant_id AND ssr.is_active = true
            AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = $3)
            AND (so.stream_id IS NULL OR so.stream_id = ssr.stream_id)
           WHERE so.id = $1 AND so.tenant_id = $2 AND so.academic_year_id = $3 AND so.status = 'active'
           ORDER BY (ssr.stream_id = $4) DESC
           LIMIT 1`,
          [offId, tenantId, payload.academic_year_id, assignment.stream_id]
        );
        offRow = res.rows[0] || null;
      }

      if (!offRow) {
        await client.query('ROLLBACK');
        return { success: false, error: 'One or more selected offerings are invalid or inactive for this academic year.' };
      }

      resolved.push({
        offering_id: String(offRow.offering_id),
        subject_id: String(offRow.subject_id),
        stream_id: String(offRow.stream_id),
        tier: inferSubjectTier({
          subject_tier: offRow.subject_tier,
          rule_type: offRow.rule_type,
          elective_group: offRow.elective_group,
        }),
      });
    }

    const validation = validateMbsseChoiceTemplate({
      specialistStreamId: String(assignment.stream_id),
      selections: resolved.map(r => ({
        offeringId: r.offering_id,
        subjectId: r.subject_id,
        streamId: r.stream_id,
        tier: r.tier,
      })),
    });

    if (!validation.valid) {
      await client.query('ROLLBACK');
      return {
        success: false,
        errors: validation.errors,
        error: validation.errors[0],
      };
    }

    // Drop previous stream_core & stream_elective enrollments scoped to this academic year
    await client.query(
      `UPDATE student_subject_enrollments sse
       SET status = 'dropped', dropped_at = NOW()
       FROM subject_offerings so
       WHERE sse.offering_id = so.id
         AND sse.tenant_id = $1 AND so.tenant_id = $1
         AND sse.student_id = $2
         AND so.academic_year_id = $3
         AND sse.enrollment_type IN ('stream_core', 'stream_elective')
         AND sse.status = 'active'`,
      [tenantId, payload.student_id, payload.academic_year_id]
    );

    let waitlistCount = 0;
    for (const item of resolved) {
      const isOwn = item.stream_id === String(assignment.stream_id);
      const enrollmentType = isOwn && item.tier === 'core' ? 'stream_core' : 'stream_elective';
      const electiveGroup =
        isOwn && item.tier === 'core'
          ? null
          : isOwn && item.tier === 'applied'
          ? 'Own Applied'
          : !isOwn && item.tier === 'applied'
          ? 'Other Applied'
          : 'Other Everyday';

      const capRes = await client.query(
        `SELECT COALESCE(sec.capacity, 35)::int AS capacity,
                COUNT(sse.id)::int AS current_active
         FROM subject_offerings so
         LEFT JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
         LEFT JOIN student_subject_enrollments sse
           ON sse.offering_id = so.id AND sse.tenant_id = so.tenant_id
          AND sse.status = 'active' AND sse.waitlist_position IS NULL
         WHERE so.id = $1 AND so.tenant_id = $2
         GROUP BY sec.capacity`,
        [item.offering_id, tenantId]
      );

      let waitlistPos: number | null = null;
      if (capRes.rows.length > 0 && capRes.rows[0].current_active >= capRes.rows[0].capacity) {
        const wlRes = await client.query(
          `SELECT COALESCE(MAX(waitlist_position), 0) + 1 AS next_pos
           FROM student_subject_enrollments
           WHERE offering_id = $1 AND tenant_id = $2 AND status = 'active'`,
          [item.offering_id, tenantId]
        );
        waitlistPos = wlRes.rows[0]?.next_pos || 1;
        waitlistCount += 1;
      }

      await client.query(
        `INSERT INTO student_subject_enrollments (
           tenant_id, student_id, offering_id,
           status, enrollment_type, elective_group,
           approval_status, waitlist_position, stream_assignment_id,
           enrolled_at
         ) VALUES (
           $1, $2, $3,
           'active', $4, $5,
           'pending', $6, $7,
           NOW()
         )
         ON CONFLICT (student_id, offering_id) DO UPDATE SET
           status = 'active',
           enrollment_type = EXCLUDED.enrollment_type,
           elective_group = EXCLUDED.elective_group,
           approval_status = 'pending',
           waitlist_position = EXCLUDED.waitlist_position,
           stream_assignment_id = EXCLUDED.stream_assignment_id,
           dropped_at = NULL,
           enrolled_at = NOW()`,
        [tenantId, payload.student_id, item.offering_id, enrollmentType, electiveGroup, waitlistPos, assignment.id]
      );
    }

    await client.query(
      `UPDATE student_stream_assignments
       SET electives_submitted = true, electives_approved = false
       WHERE id = $1 AND tenant_id = $2`,
      [assignment.id, tenantId]
    );

    await client.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'student.mbsse_choice_submitted', 'student_stream_assignment', $3, $4)`,
      [
        tenantId,
        userId,
        assignment.id,
        JSON.stringify({ counts: validation.counts, waitlist_count: waitlistCount }),
      ]
    );

    await client.query('COMMIT');
    revalidatePath(`/${tenantSlug}/student/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/electives`);
    revalidatePath(`/${tenantSlug}/admin/academics/stream-assignments`);

    const message = waitlistCount > 0
      ? `MBSSE Choice Template saved (${validation.counts.total} subjects). ${waitlistCount} placed on waitlist.`
      : `MBSSE Choice Template saved (${validation.counts.total} subjects). Awaiting administration review.`;
    return { success: true, message, waitlistCount };
  } catch (err: any) {
    await client.query('ROLLBACK');
    return { success: false, error: err.message };
  } finally {
    client.release();
  }
}
