'use server';

import { revalidatePath } from 'next/cache';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { formatSectionDisplayName } from '@/lib/academics/class-structure';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

const VALID_STATUSES = new Set<AttendanceStatus>(['present', 'absent', 'late', 'excused']);

export interface AttendanceAcademicYearOption {
  id: string;
  name: string;
  is_current: boolean;
}

export interface AttendanceSectionOption {
  id: string;
  class_id: string;
  class_name: string;
  name: string;
  display_name: string;
  stream_name: string | null;
  class_teacher_name: string | null;
  enrolled_count: number;
}

export interface AttendanceStudentRow {
  student_id: string;
  admission_number: string | null;
  full_name: string;
  roll_number: number | null;
  gender: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  status: AttendanceStatus | null;
  remarks: string;
  marked_at: string | null;
  marked_by_name: string | null;
}

export interface AttendanceDailySummaryRow {
  date: string;
  section_id: string;
  section_label: string;
  total_marked: number;
  present_count: number;
  absent_count: number;
  late_count: number;
  excused_count: number;
  attendance_rate: number;
}

export interface StudentAttendanceWorkspaceData {
  date: string;
  academicYears: AttendanceAcademicYearOption[];
  selectedAcademicYearId: string;
  sections: AttendanceSectionOption[];
  selectedSectionId: string;
  students: AttendanceStudentRow[];
  recentHistory: AttendanceDailySummaryRow[];
  schoolTodayTotals: {
    total_marked: number;
    present_count: number;
    absent_count: number;
    late_count: number;
    excused_count: number;
  };
  permissions: {
    canMark: boolean;
  };
}

export interface SaveSectionAttendanceInput {
  date: string;
  sectionId: string;
  records: Array<{
    studentId: string;
    status: AttendanceStatus;
    remarks?: string | null;
  }>;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

function normalizeDate(raw?: string | null): string {
  if (typeof raw === 'string' && DATE_REGEX.test(raw.trim())) {
    return raw.trim();
  }
  return getTodayIsoDate();
}

export async function getStudentAttendanceWorkspace(
  tenantSlug: string,
  options?: {
    date?: string;
    sectionId?: string;
    academicYearId?: string;
  }
): Promise<{ success: boolean; data?: StudentAttendanceWorkspaceData; error?: string }> {
  const auth = await authorizeServerAction({
    requestedTenantSlug: tenantSlug,
    permission: 'attendance.records.view',
  });

  if (!auth.ok || !auth.target.tenantId) {
    return { success: false, error: auth.ok ? 'Tenant context missing.' : auth.error };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is unavailable.' };
  }

  const tenantId = auth.target.tenantId;
  const targetDate = normalizeDate(options?.date);

  try {
    // Detect optional schema columns safely
    const schemaCheck = await pool.query<{
      has_section_stream: boolean;
      has_enroll_current: boolean;
      has_streams_table: boolean;
    }>(
      `SELECT
         EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'sections' AND column_name = 'stream_id'
         ) AS has_section_stream,
         EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'class_enrollments' AND column_name = 'is_current'
         ) AS has_enroll_current,
         EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'curriculum_streams'
         ) AS has_streams_table`
    );

    const flags = schemaCheck.rows[0] ?? {
      has_section_stream: false,
      has_enroll_current: false,
      has_streams_table: false,
    };

    const yearsRes = await pool.query<AttendanceAcademicYearOption>(
      `SELECT id, name, COALESCE(is_current, false) AS is_current
         FROM public.academic_years
        WHERE tenant_id = $1
        ORDER BY is_current DESC, start_date DESC NULLS LAST, name DESC`,
      [tenantId]
    );

    const academicYears = yearsRes.rows;
    const requestedYearId = options?.academicYearId?.trim();
    const selectedAcademicYearId =
      requestedYearId && academicYears.some((y) => y.id === requestedYearId)
        ? requestedYearId
        : academicYears.find((y) => y.is_current)?.id ?? academicYears[0]?.id ?? '';

    const streamSelect =
      flags.has_section_stream && flags.has_streams_table
        ? `cs.name AS stream_name`
        : `NULL::text AS stream_name`;
    const streamJoin =
      flags.has_section_stream && flags.has_streams_table
        ? `LEFT JOIN public.curriculum_streams cs ON cs.id = sec.stream_id AND cs.tenant_id = sec.tenant_id`
        : ``;

    const currentEnrollClause = flags.has_enroll_current
      ? `AND COALESCE(ce.is_current, true) = true`
      : ``;

    const sectionsRes = await pool.query<{
      id: string;
      class_id: string;
      class_name: string;
      name: string;
      stream_name: string | null;
      class_teacher_name: string | null;
      enrolled_count: number;
    }>(
      `SELECT sec.id,
              sec.class_id,
              c.name AS class_name,
              sec.name,
              ${streamSelect},
              NULLIF(TRIM(CONCAT_WS(' ', t.first_name, t.last_name)), '') AS class_teacher_name,
              COUNT(DISTINCT CASE
                WHEN st.id IS NOT NULL AND ($2::uuid IS NULL OR ce.academic_year_id = $2::uuid)
                THEN ce.student_id
                ELSE NULL
              END)::int AS enrolled_count
         FROM public.sections sec
         JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sec.tenant_id
         LEFT JOIN public.teachers t ON t.id = sec.class_teacher_id AND t.tenant_id = sec.tenant_id
         ${streamJoin}
         LEFT JOIN public.class_enrollments ce
           ON ce.section_id = sec.id
          AND ce.tenant_id = sec.tenant_id
          ${currentEnrollClause}
         LEFT JOIN public.students st
           ON st.id = ce.student_id
          AND st.tenant_id = ce.tenant_id
          AND COALESCE(st.is_active, true) = true
        WHERE sec.tenant_id = $1
        GROUP BY sec.id, sec.class_id, c.name, c.sort_order, sec.name, ${
          flags.has_section_stream && flags.has_streams_table ? 'cs.name,' : ''
        } t.first_name, t.last_name
        ORDER BY c.sort_order ASC NULLS LAST, c.name ASC, sec.name ASC`,
      [tenantId, selectedAcademicYearId || null]
    );

    const sections: AttendanceSectionOption[] = sectionsRes.rows.map((row) => ({
      id: row.id,
      class_id: row.class_id,
      class_name: row.class_name,
      name: row.name,
      stream_name: row.stream_name,
      display_name: formatSectionDisplayName(
        row.class_name,
        row.name,
        row.stream_name,
      ),
      class_teacher_name: row.class_teacher_name,
      enrolled_count: row.enrolled_count,
    }));

    const requestedSectionId = options?.sectionId?.trim();
    const selectedSectionId =
      requestedSectionId && sections.some((s) => s.id === requestedSectionId)
        ? requestedSectionId
        : sections.find((s) => s.enrolled_count > 0)?.id ?? sections[0]?.id ?? '';

    let students: AttendanceStudentRow[] = [];

    if (selectedSectionId) {
      const rosterRes = await pool.query<{
        student_id: string;
        admission_number: string | null;
        first_name: string;
        last_name: string;
        roll_number: number | null;
        gender: string | null;
        guardian_name: string | null;
        guardian_phone: string | null;
        status: AttendanceStatus | null;
        remarks: string | null;
        marked_at: string | null;
        marked_by_name: string | null;
      }>(
        `SELECT DISTINCT ON (st.id)
                st.id AS student_id,
                st.admission_number,
                st.first_name,
                st.last_name,
                ce.roll_number,
                st.gender::text AS gender,
                st.guardian_name,
                st.guardian_phone,
                att.status::text AS status,
                att.remarks,
                att.updated_at::text AS marked_at,
                p.full_name AS marked_by_name
           FROM public.class_enrollments ce
           JOIN public.students st
             ON st.id = ce.student_id
            AND st.tenant_id = ce.tenant_id
          LEFT JOIN public.attendance att
             ON att.student_id = st.id
            AND att.tenant_id = ce.tenant_id
            AND att.date = $3::date
           LEFT JOIN public.profiles p
             ON p.id = att.marked_by
          WHERE ce.tenant_id = $1
            AND ce.section_id = $2
            AND ($4::uuid IS NULL OR ce.academic_year_id = $4::uuid)
            ${currentEnrollClause}
            AND COALESCE(st.is_active, true) = true
          ORDER BY st.id, ce.enrolled_at DESC NULLS LAST, ce.created_at DESC`,
        [tenantId, selectedSectionId, targetDate, selectedAcademicYearId || null]
      );

      students = rosterRes.rows
        .map((r) => ({
          student_id: r.student_id,
          admission_number: r.admission_number,
          full_name: `${r.first_name} ${r.last_name}`.trim(),
          roll_number: r.roll_number,
          gender: r.gender,
          guardian_name: r.guardian_name,
          guardian_phone: r.guardian_phone,
          status: r.status && VALID_STATUSES.has(r.status) ? r.status : null,
          remarks: r.remarks ?? '',
          marked_at: r.marked_at,
          marked_by_name: r.marked_by_name,
        }))
        .sort((a, b) => {
          if (a.roll_number !== null && b.roll_number !== null && a.roll_number !== b.roll_number) {
            return a.roll_number - b.roll_number;
          }
          return a.full_name.localeCompare(b.full_name);
        });
    }

    const [todayTotalsRes, historyRes] = await Promise.all([
      pool.query<{
        total_marked: number;
        present_count: number;
        absent_count: number;
        late_count: number;
        excused_count: number;
      }>(
        `SELECT COUNT(*)::int AS total_marked,
                COUNT(*) FILTER (WHERE status = 'present')::int AS present_count,
                COUNT(*) FILTER (WHERE status = 'absent')::int AS absent_count,
                COUNT(*) FILTER (WHERE status = 'late')::int AS late_count,
                COUNT(*) FILTER (WHERE status = 'excused')::int AS excused_count
           FROM public.attendance
          WHERE tenant_id = $1
            AND date = $2::date`,
        [tenantId, targetDate]
      ),
      pool.query<{
        date: string;
        section_id: string;
        class_name: string;
        section_name: string;
        stream_name: string | null;
        total_marked: number;
        present_count: number;
        absent_count: number;
        late_count: number;
        excused_count: number;
      }>(
        `SELECT att.date::text AS date,
                att.section_id,
                c.name AS class_name,
                sec.name AS section_name,
                ${streamSelect},
                COUNT(*)::int AS total_marked,
                COUNT(*) FILTER (WHERE att.status = 'present')::int AS present_count,
                COUNT(*) FILTER (WHERE att.status = 'absent')::int AS absent_count,
                COUNT(*) FILTER (WHERE att.status = 'late')::int AS late_count,
                COUNT(*) FILTER (WHERE att.status = 'excused')::int AS excused_count
           FROM public.attendance att
           JOIN public.sections sec ON sec.id = att.section_id AND sec.tenant_id = att.tenant_id
           JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sec.tenant_id
           ${streamJoin}
          WHERE att.tenant_id = $1
            AND ($2::uuid IS NULL OR att.section_id = $2::uuid)
          GROUP BY att.date, att.section_id, c.name, sec.name${
            flags.has_section_stream && flags.has_streams_table ? ', cs.name' : ''
          }
          ORDER BY att.date DESC
          LIMIT 21`,
        [tenantId, selectedSectionId || null]
      ),
    ]);

    const recentHistory: AttendanceDailySummaryRow[] = historyRes.rows.map((r) => {
      const attended = r.present_count + r.late_count;
      return {
        date: r.date.slice(0, 10),
        section_id: r.section_id,
        section_label: formatSectionDisplayName(
          r.class_name,
          r.section_name,
          r.stream_name,
        ),
        total_marked: r.total_marked,
        present_count: r.present_count,
        absent_count: r.absent_count,
        late_count: r.late_count,
        excused_count: r.excused_count,
        attendance_rate: r.total_marked > 0 ? Math.round((attended / r.total_marked) * 100) : 0,
      };
    });

    const todayRow = todayTotalsRes.rows[0] ?? {
      total_marked: 0,
      present_count: 0,
      absent_count: 0,
      late_count: 0,
      excused_count: 0,
    };

    return {
      success: true,
      data: {
        date: targetDate,
        academicYears,
        selectedAcademicYearId,
        sections,
        selectedSectionId,
        students,
        recentHistory,
        schoolTodayTotals: todayRow,
        permissions: {
          canMark: ['super_admin', 'org_admin', 'school_admin', 'teacher'].includes(
            auth.authContext.baseRole,
          ),
        },
      },
    };
  } catch (err) {
    console.error('[getStudentAttendanceWorkspace]', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load student attendance workspace.',
    };
  }
}

export async function saveSectionAttendance(
  tenantSlug: string,
  payload: SaveSectionAttendanceInput
): Promise<{ success: boolean; savedCount?: number; error?: string }> {
  const auth = await authorizeServerAction({
    requestedTenantSlug: tenantSlug,
    permission: 'attendance.sessions.mark',
  });

  if (!auth.ok || !auth.target.tenantId) {
    return { success: false, error: auth.ok ? 'Tenant context missing.' : auth.error };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is unavailable.' };
  }

  const tenantId = auth.target.tenantId;
  const date = typeof payload.date === 'string' ? payload.date.trim() : '';
  const sectionId = typeof payload.sectionId === 'string' ? payload.sectionId.trim() : '';

  if (!DATE_REGEX.test(date)) {
    return { success: false, error: 'Please select a valid attendance date (YYYY-MM-DD).' };
  }
  if (!UUID_REGEX.test(sectionId)) {
    return { success: false, error: 'Please select a valid class section.' };
  }
  if (!Array.isArray(payload.records) || payload.records.length === 0) {
    return { success: false, error: 'No student attendance marks to save.' };
  }

  const deduped = new Map<string, { status: AttendanceStatus; remarks: string | null }>();
  for (const row of payload.records) {
    const sid = typeof row.studentId === 'string' ? row.studentId.trim() : '';
    if (!UUID_REGEX.test(sid)) continue;
    if (!VALID_STATUSES.has(row.status)) {
      return { success: false, error: `Invalid attendance status "${String(row.status)}".` };
    }
    const remarks =
      typeof row.remarks === 'string' && row.remarks.trim().length > 0
        ? row.remarks.trim().slice(0, 500)
        : null;
    deduped.set(sid, { status: row.status, remarks });
  }

  if (deduped.size === 0) {
    return { success: false, error: 'No valid student IDs supplied.' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Verify section belongs to tenant
    const secCheck = await client.query<{ id: string }>(
      `SELECT id FROM public.sections WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [sectionId, tenantId]
    );
    if (secCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Selected section does not belong to this school.' };
    }

    // Verify all student IDs belong to tenant
    const studentIds = [...deduped.keys()];
    const validStudentsRes = await client.query<{ id: string }>(
      `SELECT id FROM public.students WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [tenantId, studentIds]
    );
    const validIds = new Set(validStudentsRes.rows.map((r) => r.id));

    const filteredIds: string[] = [];
    const statuses: string[] = [];
    const remarksList: (string | null)[] = [];

    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;

    for (const [sid, rec] of deduped.entries()) {
      if (!validIds.has(sid)) continue;
      filteredIds.push(sid);
      statuses.push(rec.status);
      remarksList.push(rec.remarks);
      if (rec.status === 'present') present++;
      else if (rec.status === 'absent') absent++;
      else if (rec.status === 'late') late++;
      else if (rec.status === 'excused') excused++;
    }

    if (filteredIds.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'None of the selected students belong to this school.' };
    }

    await client.query(
      `INSERT INTO public.attendance (tenant_id, student_id, section_id, date, status, remarks, marked_by)
       SELECT $1::uuid,
              u.student_id,
              $2::uuid,
              $3::date,
              u.status::attendance_status,
              u.remarks,
              $4::uuid
         FROM UNNEST($5::uuid[], $6::text[], $7::text[]) AS u(student_id, status, remarks)
       ON CONFLICT (student_id, date)
       DO UPDATE SET
         section_id = EXCLUDED.section_id,
         status = EXCLUDED.status,
         remarks = EXCLUDED.remarks,
         marked_by = EXCLUDED.marked_by,
         updated_at = NOW()`,
      [tenantId, sectionId, date, auth.user.id, filteredIds, statuses, remarksList]
    );

    // Best-effort audit entry in public.audit_logs
    await client.query(
      `INSERT INTO public.audit_logs (actor_id, tenant_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, 'attendance.section.saved', 'attendance', $3, $4::jsonb)`,
      [
        auth.user.id,
        tenantId,
        sectionId,
        JSON.stringify({
          date,
          saved_count: filteredIds.length,
          present,
          absent,
          late,
          excused,
        }),
      ]
    ).catch(() => undefined);

    await client.query('COMMIT');

    revalidatePath(`/${tenantSlug}/admin/attendance`);
    revalidatePath(`/${tenantSlug}/admin`);
    revalidatePath(`/${tenantSlug}/admin/academics/reports`);

    return { success: true, savedCount: filteredIds.length };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('[saveSectionAttendance]', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save attendance register.',
    };
  } finally {
    client.release();
  }
}
