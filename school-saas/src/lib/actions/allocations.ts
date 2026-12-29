'use server';

import { revalidatePath } from 'next/cache';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import {
  buildSiblingKey,
  normalizeStudentGender,
  validateSingleAllocationConstraints,
  type AutoAllocationAssignment,
} from '@/lib/allocations/engine';
import { checkStreamSectionConsistency } from '@/lib/academics/class-structure';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AllocationAcademicYear {
  id: string;
  name: string;
  is_current: boolean;
}

export interface AllocationClassItem {
  id: string;
  name: string;
  short_name: string | null;
  sort_order: number;
  capacity: number;
}

export interface AllocationSectionItem {
  id: string;
  class_id: string;
  class_name: string;
  name: string;
  capacity: number;
  current_count: number;
  male_count: number;
  female_count: number;
  other_count: number;
  class_teacher_name: string | null;
  stream_id: string | null;
  stream_name: string | null;
}

export interface AllocationHouseItem {
  id: string;
  name: string;
  color: string;
  motto: string | null;
  capacity: number | null;
  is_active: boolean;
  current_count: number;
}

export interface AllocationHostelRoomItem {
  id: string;
  block_name: string;
  room_number: string;
  gender_policy: 'mixed' | 'male' | 'female';
  capacity: number;
  is_active: boolean;
  current_count: number;
}

export interface AllocationStreamItem {
  id: string;
  name: string;
  code: string | null;
}

export interface AllocationStudentRow {
  studentId: string;
  admissionNumber: string | null;
  fullName: string;
  gender: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
  siblingKey: string | null;
  enrollmentId: string | null;
  classId: string | null;
  className: string | null;
  sectionId: string | null;
  sectionName: string | null;
  streamId: string | null;
  streamName: string | null;
  houseId: string | null;
  houseName: string | null;
  hostelRoomId: string | null;
  hostelLabel: string | null;
  bedLabel: string | null;
}

export interface AllocationWorkspaceData {
  academicYears: AllocationAcademicYear[];
  selectedAcademicYearId: string;
  classes: AllocationClassItem[];
  sections: AllocationSectionItem[];
  houses: AllocationHouseItem[];
  hostelRooms: AllocationHostelRoomItem[];
  streams: AllocationStreamItem[];
  students: AllocationStudentRow[];
  permissions: {
    canManage: boolean;
  };
  migrationNotice: string | null;
}

function revalidateAllocationPaths(tenantSlug: string): void {
  revalidatePath(`/${tenantSlug}/admin/students/allocation`);
  revalidatePath(`/${tenantSlug}/admin/students`);
  revalidatePath(`/${tenantSlug}/admin/classes`);
  revalidatePath(`/${tenantSlug}/admin/academics/houses`);
}

async function appendLifecycleAuditSafe(
  client: { query: (sql: string, params?: unknown[]) => Promise<unknown> },
  input: {
    tenantId: string;
    studentId: string;
    eventType: string;
    sourceEntity: string;
    sourceId: string | null;
    reason: string;
    actorId: string | null;
  },
): Promise<void> {
  try {
    await client.query('SAVEPOINT sp_alloc_audit');
    await client.query(
      `INSERT INTO public.student_lifecycle_events (
         tenant_id, student_id, from_status, to_status,
         event_type, source_entity, source_id, reason, actor_id
       ) VALUES ($1, $2, 'active', 'active', $3, $4, $5, $6, $7)`,
      [
        input.tenantId,
        input.studentId,
        input.eventType,
        input.sourceEntity,
        input.sourceId,
        input.reason,
        input.actorId,
      ],
    );
    await client.query('RELEASE SAVEPOINT sp_alloc_audit');
  } catch {
    try {
      await client.query('ROLLBACK TO SAVEPOINT sp_alloc_audit');
    } catch {
      // Ignore savepoint errors outside transactions
    }
  }
}

export async function getAllocationWorkspace(
  tenantSlug: string,
  requestedYearId?: string,
): Promise<{ success: boolean; data: AllocationWorkspaceData; error?: string }> {
  const empty: AllocationWorkspaceData = {
    academicYears: [],
    selectedAcademicYearId: '',
    classes: [],
    sections: [],
    houses: [],
    hostelRooms: [],
    streams: [],
    students: [],
    permissions: { canManage: false },
    migrationNotice: null,
  };

  const auth = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });
  if (!auth.ok) {
    return { success: false, data: empty, error: auth.error };
  }
  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return { success: false, data: empty, error: 'School not found.' };
  }

  const manageAuth = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      data: { ...empty, permissions: { canManage: manageAuth.ok } },
      error: 'Database connection unavailable.',
    };
  }

  try {
    const [yearsRes, classesRes, sectionsRes, studentsRes] = await Promise.all([
      pool.query(
        `SELECT id, name, COALESCE(is_current, false) AS is_current
           FROM public.academic_years
          WHERE tenant_id = $1
          ORDER BY is_current DESC, start_date DESC, name DESC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, name, short_name, COALESCE(sort_order, 0) AS sort_order, COALESCE(capacity, 40) AS capacity
           FROM public.classes
          WHERE tenant_id = $1
          ORDER BY sort_order ASC, name ASC`,
        [tenantId],
      ),
      pool
        .query(
          `SELECT s.id, s.class_id, c.name AS class_name, s.name, COALESCE(s.capacity, 40) AS capacity,
                  s.stream_id, cs.name AS stream_name,
                  NULLIF(TRIM(CONCAT(COALESCE(t.first_name, ''), ' ', COALESCE(t.last_name, ''))), '') AS class_teacher_name
             FROM public.sections s
             JOIN public.classes c ON c.id = s.class_id AND c.tenant_id = s.tenant_id
             LEFT JOIN public.curriculum_streams cs ON cs.id = s.stream_id AND cs.tenant_id = s.tenant_id
             LEFT JOIN public.teachers t ON t.id = s.class_teacher_id AND t.tenant_id = s.tenant_id
            WHERE s.tenant_id = $1
            ORDER BY c.sort_order ASC, c.name ASC, s.name ASC`,
          [tenantId],
        )
        .catch(async (err) => {
          if ((err as { code?: string })?.code !== '42703') throw err;
          return pool.query(
            `SELECT s.id, s.class_id, c.name AS class_name, s.name, COALESCE(s.capacity, 40) AS capacity,
                    NULL::uuid AS stream_id, NULL::text AS stream_name,
                    NULLIF(TRIM(CONCAT(COALESCE(t.first_name, ''), ' ', COALESCE(t.last_name, ''))), '') AS class_teacher_name
               FROM public.sections s
               JOIN public.classes c ON c.id = s.class_id AND c.tenant_id = s.tenant_id
               LEFT JOIN public.teachers t ON t.id = s.class_teacher_id AND t.tenant_id = s.tenant_id
              WHERE s.tenant_id = $1
              ORDER BY c.sort_order ASC, c.name ASC, s.name ASC`,
            [tenantId],
          );
        }),
      pool.query(
        `SELECT id, admission_number, first_name, last_name, gender::text AS gender,
                guardian_phone, guardian_email
           FROM public.students
          WHERE tenant_id = $1
            AND is_active = true
          ORDER BY last_name ASC, first_name ASC`,
        [tenantId],
      ),
    ]);

    const academicYears = yearsRes.rows as AllocationAcademicYear[];
    const selectedAcademicYearId =
      requestedYearId && academicYears.some((y) => y.id === requestedYearId)
        ? requestedYearId
        : academicYears.find((y) => y.is_current)?.id ?? academicYears[0]?.id ?? '';

    const enrollmentsByStudent = new Map<
      string,
      { enrollmentId: string; sectionId: string; classId: string; className: string; sectionName: string }
    >();
    const sectionCounts = new Map<string, { total: number; male: number; female: number; other: number }>();

    if (selectedAcademicYearId) {
      let enrollRows: Array<{
        id: string;
        student_id: string;
        section_id: string;
        class_id: string;
        class_name: string;
        section_name: string;
        gender: string | null;
      }> = [];

      try {
        const res = await pool.query(
          `SELECT ce.id, ce.student_id, ce.section_id, sec.class_id,
                  c.name AS class_name, sec.name AS section_name, st.gender::text AS gender
             FROM public.class_enrollments ce
             JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id
             JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
             JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sec.tenant_id
            WHERE ce.tenant_id = $1
              AND ce.academic_year_id = $2
              AND COALESCE(ce.is_current, true) = true
              AND st.is_active = true
            ORDER BY ce.enrolled_at DESC NULLS LAST, ce.created_at DESC`,
          [tenantId, selectedAcademicYearId],
        );
        enrollRows = res.rows;
      } catch {
        const res = await pool.query(
          `SELECT ce.id, ce.student_id, ce.section_id, sec.class_id,
                  c.name AS class_name, sec.name AS section_name, st.gender::text AS gender
             FROM public.class_enrollments ce
             JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id
             JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
             JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sec.tenant_id
            WHERE ce.tenant_id = $1
              AND ce.academic_year_id = $2
              AND st.is_active = true
            ORDER BY ce.created_at DESC`,
          [tenantId, selectedAcademicYearId],
        );
        enrollRows = res.rows;
      }

      for (const r of enrollRows) {
        if (enrollmentsByStudent.has(r.student_id)) continue;
        enrollmentsByStudent.set(r.student_id, {
          enrollmentId: r.id,
          sectionId: r.section_id,
          classId: r.class_id,
          className: r.class_name,
          sectionName: r.section_name,
        });
        const bucket = sectionCounts.get(r.section_id) ?? { total: 0, male: 0, female: 0, other: 0 };
        bucket.total += 1;
        const g = normalizeStudentGender(r.gender);
        if (g === 'Male') bucket.male += 1;
        else if (g === 'Female') bucket.female += 1;
        else bucket.other += 1;
        sectionCounts.set(r.section_id, bucket);
      }
    }

    // Optional curriculum streams
    let streams: AllocationStreamItem[] = [];
    const streamByStudent = new Map<string, { streamId: string; streamName: string }>();
    try {
      const streamsRes = await pool.query(
        `SELECT id, name, code FROM public.curriculum_streams
          WHERE tenant_id = $1 AND COALESCE(is_active, true) = true
          ORDER BY name ASC`,
        [tenantId],
      );
      streams = streamsRes.rows as AllocationStreamItem[];

      if (selectedAcademicYearId) {
        const assignRes = await pool.query(
          `SELECT ssa.student_id, ssa.stream_id, cs.name AS stream_name
             FROM public.student_stream_assignments ssa
             JOIN public.curriculum_streams cs ON cs.id = ssa.stream_id AND cs.tenant_id = ssa.tenant_id
            WHERE ssa.tenant_id = $1 AND ssa.academic_year_id = $2`,
          [tenantId, selectedAcademicYearId],
        );
        for (const row of assignRes.rows) {
          streamByStudent.set(row.student_id, {
            streamId: row.stream_id,
            streamName: row.stream_name,
          });
        }
      }
    } catch {
      // curriculum_streams optional when 041/043 hasn't run
    }

    // Houses, hostel rooms, and student resource allocations (migration 059)
    let migrationNotice: string | null = null;
    let houses: AllocationHouseItem[] = [];
    let hostelRooms: AllocationHostelRoomItem[] = [];
    const resourceByStudent = new Map<
      string,
      { houseId: string | null; houseName: string | null; hostelRoomId: string | null; hostelLabel: string | null; bedLabel: string | null }
    >();
    const houseCounts = new Map<string, number>();
    const hostelCounts = new Map<string, number>();

    try {
      const [hRes, rRes] = await Promise.all([
        pool.query(
          `SELECT id, name, COALESCE(color, '#6366f1') AS color, motto, capacity, is_active
             FROM public.school_houses
            WHERE tenant_id = $1
            ORDER BY name ASC`,
          [tenantId],
        ),
        pool.query(
          `SELECT id, block_name, room_number, gender_policy, capacity, is_active
             FROM public.hostel_rooms
            WHERE tenant_id = $1
            ORDER BY block_name ASC, room_number ASC`,
          [tenantId],
        ),
      ]);

      if (selectedAcademicYearId) {
        const sraRes = await pool.query(
          `SELECT sra.student_id, sra.house_id, sh.name AS house_name,
                  sra.hostel_room_id, hr.block_name, hr.room_number, sra.bed_label
             FROM public.student_resource_allocations sra
             JOIN public.students st ON st.id = sra.student_id AND st.tenant_id = sra.tenant_id
             LEFT JOIN public.school_houses sh ON sh.id = sra.house_id AND sh.tenant_id = sra.tenant_id
             LEFT JOIN public.hostel_rooms hr ON hr.id = sra.hostel_room_id AND hr.tenant_id = sra.tenant_id
            WHERE sra.tenant_id = $1
              AND sra.academic_year_id = $2
              AND st.is_active = true`,
          [tenantId, selectedAcademicYearId],
        );
        for (const row of sraRes.rows) {
          if (row.house_id) {
            houseCounts.set(row.house_id, (houseCounts.get(row.house_id) ?? 0) + 1);
          }
          if (row.hostel_room_id) {
            hostelCounts.set(row.hostel_room_id, (hostelCounts.get(row.hostel_room_id) ?? 0) + 1);
          }
          resourceByStudent.set(row.student_id, {
            houseId: row.house_id ?? null,
            houseName: row.house_name ?? null,
            hostelRoomId: row.hostel_room_id ?? null,
            hostelLabel:
              row.block_name && row.room_number
                ? `${row.block_name} — Room ${row.room_number}`
                : null,
            bedLabel: row.bed_label ?? null,
          });
        }
      }

      houses = hRes.rows.map((h) => ({
        id: h.id,
        name: h.name,
        color: h.color,
        motto: h.motto ?? null,
        capacity: h.capacity !== null ? Number(h.capacity) : null,
        is_active: Boolean(h.is_active),
        current_count: houseCounts.get(h.id) ?? 0,
      }));

      hostelRooms = rRes.rows.map((r) => ({
        id: r.id,
        block_name: r.block_name,
        room_number: r.room_number,
        gender_policy: r.gender_policy,
        capacity: Number(r.capacity),
        is_active: Boolean(r.is_active),
        current_count: hostelCounts.get(r.id) ?? 0,
      }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (/relation .*does not exist/i.test(msg)) {
        migrationNotice =
          'Database migration 059_allocation_and_transfers_module.sql has not been applied yet. Class section enrollments still work, while Houses & Hostel Rooms require running npm run migrate.';
      }
    }

    const sections: AllocationSectionItem[] = sectionsRes.rows.map((s) => {
      const c = sectionCounts.get(s.id) ?? { total: 0, male: 0, female: 0, other: 0 };
      return {
        id: s.id,
        class_id: s.class_id,
        class_name: s.class_name,
        name: s.name,
        capacity: Number(s.capacity ?? 40),
        current_count: c.total,
        male_count: c.male,
        female_count: c.female,
        other_count: c.other,
        class_teacher_name: s.class_teacher_name ?? null,
        stream_id: s.stream_id ?? null,
        stream_name: s.stream_name ?? null,
      };
    });

    const students: AllocationStudentRow[] = studentsRes.rows.map((st) => {
      const enr = enrollmentsByStudent.get(st.id);
      const strm = streamByStudent.get(st.id);
      const res = resourceByStudent.get(st.id);
      return {
        studentId: st.id,
        admissionNumber: st.admission_number ?? null,
        fullName: `${st.first_name} ${st.last_name}`.trim(),
        gender: st.gender ?? null,
        guardianPhone: st.guardian_phone ?? null,
        guardianEmail: st.guardian_email ?? null,
        siblingKey: buildSiblingKey(st.guardian_phone, st.guardian_email),
        enrollmentId: enr?.enrollmentId ?? null,
        classId: enr?.classId ?? null,
        className: enr?.className ?? null,
        sectionId: enr?.sectionId ?? null,
        sectionName: enr?.sectionName ?? null,
        streamId: strm?.streamId ?? null,
        streamName: strm?.streamName ?? null,
        houseId: res?.houseId ?? null,
        houseName: res?.houseName ?? null,
        hostelRoomId: res?.hostelRoomId ?? null,
        hostelLabel: res?.hostelLabel ?? null,
        bedLabel: res?.bedLabel ?? null,
      };
    });

    return {
      success: true,
      data: {
        academicYears,
        selectedAcademicYearId,
        classes: classesRes.rows.map((c) => ({
          id: c.id,
          name: c.name,
          short_name: c.short_name ?? null,
          sort_order: Number(c.sort_order ?? 0),
          capacity: Number(c.capacity ?? 40),
        })),
        sections,
        houses,
        hostelRooms,
        streams,
        students,
        permissions: { canManage: manageAuth.ok },
        migrationNotice,
      },
    };
  } catch (err: unknown) {
    console.error('getAllocationWorkspace error:', err);
    return {
      success: false,
      data: { ...empty, permissions: { canManage: manageAuth.ok } },
      error: err instanceof Error ? err.message : 'Failed to load allocation workspace.',
    };
  }
}

async function applyStudentEnrollmentInTx(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> },
  input: {
    tenantId: string;
    studentId: string;
    academicYearId: string;
    sectionId: string;
    actorId: string | null;
    reason?: string;
  },
): Promise<{ changedSection: boolean }> {
  let existingSectionId: string | null = null;
  try {
    const existing = await client.query(
      `SELECT id, section_id FROM public.class_enrollments
        WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3
          AND COALESCE(is_current, true) = true
        LIMIT 1`,
      [input.tenantId, input.studentId, input.academicYearId],
    );
    existingSectionId = (existing.rows[0]?.section_id as string | undefined) ?? null;

    if (existing.rows.length > 0 && existingSectionId === input.sectionId) {
      return { changedSection: false };
    }

    if (existing.rows.length > 0) {
      await client.query(
        `UPDATE public.class_enrollments
            SET is_current = false,
                enrollment_outcome = 'section_transferred'
          WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3
            AND COALESCE(is_current, true) = true`,
        [input.tenantId, input.studentId, input.academicYearId],
      );
    }

    const matchTarget = await client.query(
      `SELECT id FROM public.class_enrollments
        WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3 AND section_id = $4
        LIMIT 1`,
      [input.tenantId, input.studentId, input.academicYearId, input.sectionId],
    );

    if (matchTarget.rows.length > 0) {
      await client.query(
        `UPDATE public.class_enrollments
            SET is_current = true,
                enrollment_outcome = NULL
          WHERE id = $1 AND tenant_id = $2`,
        [matchTarget.rows[0].id, input.tenantId],
      );
    } else {
      await client.query(
        `INSERT INTO public.class_enrollments (
           tenant_id, student_id, section_id, academic_year_id, is_current
         ) VALUES ($1, $2, $3, $4, true)`,
        [input.tenantId, input.studentId, input.sectionId, input.academicYearId],
      );
    }
  } catch {
    // Fallback if migration 055 columns (is_current / enrollment_outcome) are not applied yet
    const existing = await client.query(
      `SELECT id, section_id FROM public.class_enrollments
        WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3
        LIMIT 1`,
      [input.tenantId, input.studentId, input.academicYearId],
    );
    existingSectionId = (existing.rows[0]?.section_id as string | undefined) ?? null;
    if (existing.rows.length > 0) {
      if (existingSectionId === input.sectionId) return { changedSection: false };
      await client.query(
        `UPDATE public.class_enrollments
            SET section_id = $1
          WHERE id = $2 AND tenant_id = $3`,
        [input.sectionId, existing.rows[0].id, input.tenantId],
      );
    } else {
      await client.query(
        `INSERT INTO public.class_enrollments (tenant_id, student_id, section_id, academic_year_id)
         VALUES ($1, $2, $3, $4)`,
        [input.tenantId, input.studentId, input.sectionId, input.academicYearId],
      );
    }
  }

  await appendLifecycleAuditSafe(client, {
    tenantId: input.tenantId,
    studentId: input.studentId,
    eventType: existingSectionId ? 'section_transferred' : 'class_allocated',
    sourceEntity: 'class_enrollments',
    sourceId: input.sectionId,
    reason: input.reason || (existingSectionId ? 'Section reassigned via allocation console' : 'Initial section allocation'),
    actorId: input.actorId,
  });

  return { changedSection: true };
}

export async function allocateSingleStudent(
  tenantSlug: string,
  payload: {
    studentId: string;
    academicYearId: string;
    sectionId: string;
    streamId?: string | null;
    houseId?: string | null;
    hostelRoomId?: string | null;
    bedLabel?: string | null;
    notes?: string | null;
    capacityOverride?: boolean;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = auth.target.tenantId;
  const actorId = auth.user.id;

  if (!UUID_PATTERN.test(payload.studentId) || !UUID_PATTERN.test(payload.academicYearId) || !UUID_PATTERN.test(payload.sectionId)) {
    return { success: false, error: 'Please select a valid student, academic year, and class section.' };
  }
  if (payload.houseId && !UUID_PATTERN.test(payload.houseId)) {
    return { success: false, error: 'Invalid house identifier.' };
  }
  if (payload.hostelRoomId && !UUID_PATTERN.test(payload.hostelRoomId)) {
    return { success: false, error: 'Invalid hostel room identifier.' };
  }
  if (payload.streamId && !UUID_PATTERN.test(payload.streamId)) {
    return { success: false, error: 'Invalid stream identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const [stRes, secRes, yrRes] = await Promise.all([
      client.query(
        `SELECT id, gender::text AS gender, is_active FROM public.students
          WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [payload.studentId, tenantId],
      ),
      client
        .query(
          `SELECT s.id, s.name, s.capacity, s.stream_id, cs.name AS stream_name
             FROM public.sections s
             LEFT JOIN public.curriculum_streams cs ON cs.id = s.stream_id AND cs.tenant_id = s.tenant_id
            WHERE s.id = $1 AND s.tenant_id = $2 LIMIT 1`,
          [payload.sectionId, tenantId],
        )
        .catch(async (err) => {
          if ((err as { code?: string })?.code !== '42703') throw err;
          return client.query(
            `SELECT id, name, capacity, NULL::uuid AS stream_id, NULL::text AS stream_name
               FROM public.sections
              WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
            [payload.sectionId, tenantId],
          );
        }),
      client.query(
        `SELECT id FROM public.academic_years
          WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [payload.academicYearId, tenantId],
      ),
    ]);

    if (stRes.rows.length === 0 || !stRes.rows[0].is_active) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Active student not found in this school.' };
    }
    if (secRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Target class section not found.' };
    }
    if (yrRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Academic year not found.' };
    }

    // Count active enrollments in target section
    let secCurrentCount = 0;
    let studentAlreadyInSection = false;
    try {
      const cntRes = await client.query(
        `SELECT COUNT(*) AS cnt,
                BOOL_OR(ce.student_id = $3) AS has_student
           FROM public.class_enrollments ce
           JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id
          WHERE ce.tenant_id = $1 AND ce.section_id = $2 AND ce.academic_year_id = $4
            AND COALESCE(ce.is_current, true) = true AND st.is_active = true`,
        [tenantId, payload.sectionId, payload.studentId, payload.academicYearId],
      );
      secCurrentCount = Number(cntRes.rows[0]?.cnt ?? 0);
      studentAlreadyInSection = Boolean(cntRes.rows[0]?.has_student);
    } catch {
      const cntRes = await client.query(
        `SELECT COUNT(*) AS cnt,
                BOOL_OR(ce.student_id = $3) AS has_student
           FROM public.class_enrollments ce
           JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id
          WHERE ce.tenant_id = $1 AND ce.section_id = $2 AND ce.academic_year_id = $4
            AND st.is_active = true`,
        [tenantId, payload.sectionId, payload.studentId, payload.academicYearId],
      );
      secCurrentCount = Number(cntRes.rows[0]?.cnt ?? 0);
      studentAlreadyInSection = Boolean(cntRes.rows[0]?.has_student);
    }

    // Optional hostel checks
    let hostelCapacity: number | null = null;
    let hostelCurrentCount: number | null = null;
    let alreadyInHostel = false;
    let hostelGenderPolicy: 'mixed' | 'male' | 'female' | null = null;

    if (payload.hostelRoomId) {
      const hrRes = await client.query(
        `SELECT id, capacity, gender_policy FROM public.hostel_rooms
          WHERE id = $1 AND tenant_id = $2 AND is_active = true LIMIT 1`,
        [payload.hostelRoomId, tenantId],
      );
      if (hrRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Selected hostel room was not found.' };
      }
      hostelCapacity = Number(hrRes.rows[0].capacity);
      hostelGenderPolicy = hrRes.rows[0].gender_policy;

      const hrCntRes = await client.query(
        `SELECT COUNT(*) AS cnt, BOOL_OR(sra.student_id = $3) AS has_student
           FROM public.student_resource_allocations sra
           JOIN public.students st ON st.id = sra.student_id AND st.tenant_id = sra.tenant_id
          WHERE sra.tenant_id = $1 AND sra.hostel_room_id = $2 AND sra.academic_year_id = $4
            AND st.is_active = true`,
        [tenantId, payload.hostelRoomId, payload.studentId, payload.academicYearId],
      );
      hostelCurrentCount = Number(hrCntRes.rows[0]?.cnt ?? 0);
      alreadyInHostel = Boolean(hrCntRes.rows[0]?.has_student);
    }

    const check = validateSingleAllocationConstraints({
      sectionCapacity: Number(secRes.rows[0].capacity ?? 40),
      sectionCurrentCount: secCurrentCount,
      studentAlreadyInTargetSection: studentAlreadyInSection,
      capacityOverride: Boolean(payload.capacityOverride),
      hostelRoomCapacity: hostelCapacity,
      hostelRoomCurrentCount: hostelCurrentCount,
      studentAlreadyInTargetHostel: alreadyInHostel,
      hostelGenderPolicy,
      studentGender: stRes.rows[0].gender,
    });

    if (!check.ok) {
      await client.query('ROLLBACK');
      return { success: false, error: check.error };
    }

    await applyStudentEnrollmentInTx(client, {
      tenantId,
      studentId: payload.studentId,
      academicYearId: payload.academicYearId,
      sectionId: payload.sectionId,
      actorId,
      reason: payload.capacityOverride ? 'Allocated with administrator capacity override' : undefined,
    });

    // Stream assignment: auto-default to section's linked stream or reject mismatch
    const sectionStreamId: string | null = secRes.rows[0].stream_id ?? null;
    const sectionStreamName: string | null = secRes.rows[0].stream_name ?? null;
    let effectiveStreamId: string | null = payload.streamId || sectionStreamId;

    if (sectionStreamId && payload.streamId && payload.streamId !== sectionStreamId) {
      const reqStreamRes = await client.query(
        `SELECT name FROM public.curriculum_streams WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [payload.streamId, tenantId],
      );
      const check = checkStreamSectionConsistency({
        sectionName: secRes.rows[0].name,
        sectionStreamId,
        sectionStreamName,
        requestedStreamId: payload.streamId,
        requestedStreamName: reqStreamRes.rows[0]?.name ?? null,
      });
      if (!check.ok) {
        await client.query('ROLLBACK');
        return { success: false, error: check.message };
      }
      effectiveStreamId = sectionStreamId;
    }

    if (effectiveStreamId) {
      try {
        await client.query('SAVEPOINT sp_stream');
        await client.query(
          `INSERT INTO public.student_stream_assignments (
             tenant_id, student_id, stream_id, academic_year_id, section_id, assigned_by, status
           ) VALUES ($1, $2, $3, $4, $5, $6, 'active')
           ON CONFLICT (student_id, academic_year_id)
           DO UPDATE SET
             stream_id = EXCLUDED.stream_id,
             section_id = EXCLUDED.section_id,
             assigned_by = EXCLUDED.assigned_by`,
          [tenantId, payload.studentId, effectiveStreamId, payload.academicYearId, payload.sectionId, actorId],
        );
        await client.query('RELEASE SAVEPOINT sp_stream');
      } catch {
        await client.query('ROLLBACK TO SAVEPOINT sp_stream');
      }
    }

    // House & hostel resource allocation (when tables exist)
    if (payload.houseId !== undefined || payload.hostelRoomId !== undefined) {
      try {
        await client.query('SAVEPOINT sp_sra');
        if (!payload.houseId && !payload.hostelRoomId) {
          await client.query(
            `DELETE FROM public.student_resource_allocations
              WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3`,
            [tenantId, payload.studentId, payload.academicYearId],
          );
        } else {
          await client.query(
            `INSERT INTO public.student_resource_allocations (
               tenant_id, student_id, academic_year_id, house_id, hostel_room_id, bed_label, assigned_by, notes
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (tenant_id, student_id, academic_year_id)
             DO UPDATE SET
               house_id = EXCLUDED.house_id,
               hostel_room_id = EXCLUDED.hostel_room_id,
               bed_label = EXCLUDED.bed_label,
               assigned_by = EXCLUDED.assigned_by,
               notes = EXCLUDED.notes`,
            [
              tenantId,
              payload.studentId,
              payload.academicYearId,
              payload.houseId || null,
              payload.hostelRoomId || null,
              payload.bedLabel?.trim() || null,
              actorId,
              payload.notes?.trim() || null,
            ],
          );
        }
        await client.query('RELEASE SAVEPOINT sp_sra');
      } catch (err: unknown) {
        await client.query('ROLLBACK TO SAVEPOINT sp_sra');
        if (payload.houseId || payload.hostelRoomId) {
          await client.query('ROLLBACK');
          return {
            success: false,
            error:
              err instanceof Error && /relation .*does not exist/i.test(err.message)
                ? 'Run migration 059_allocation_and_transfers_module.sql before assigning houses or hostel rooms.'
                : 'Failed to assign house or hostel room.',
          };
        }
      }
    }

    await client.query('COMMIT');
    revalidateAllocationPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    console.error('allocateSingleStudent error:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Allocation failed.' };
  } finally {
    client.release();
  }
}

export async function removeStudentAllocation(
  tenantSlug: string,
  payload: { studentId: string; academicYearId: string },
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = auth.target.tenantId;
  const actorId = auth.user.id;

  if (!UUID_PATTERN.test(payload.studentId) || !UUID_PATTERN.test(payload.academicYearId)) {
    return { success: false, error: 'Invalid student or academic year identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    try {
      await client.query('SAVEPOINT sp_unassign');
      await client.query(
        `UPDATE public.class_enrollments
            SET is_current = false, enrollment_outcome = 'unassigned'
          WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3
            AND COALESCE(is_current, true) = true`,
        [tenantId, payload.studentId, payload.academicYearId],
      );
      await client.query('RELEASE SAVEPOINT sp_unassign');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_unassign');
      await client.query(
        `DELETE FROM public.class_enrollments
          WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3`,
        [tenantId, payload.studentId, payload.academicYearId],
      );
    }

    try {
      await client.query('SAVEPOINT sp_sra_del');
      await client.query(
        `DELETE FROM public.student_resource_allocations
          WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3`,
        [tenantId, payload.studentId, payload.academicYearId],
      );
      await client.query('RELEASE SAVEPOINT sp_sra_del');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_sra_del');
    }

    await appendLifecycleAuditSafe(client, {
      tenantId,
      studentId: payload.studentId,
      eventType: 'class_unassigned',
      sourceEntity: 'class_enrollments',
      sourceId: null,
      reason: 'Removed section and resource assignment via allocation console',
      actorId,
    });

    await client.query('COMMIT');
    revalidateAllocationPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    return { success: false, error: err instanceof Error ? err.message : 'Failed to unassign student.' };
  } finally {
    client.release();
  }
}

export async function bulkAllocateStudents(
  tenantSlug: string,
  payload: {
    academicYearId: string;
    capacityOverride: boolean;
    rows: Array<{
      studentId: string;
      sectionId: string;
      houseId?: string | null;
      hostelRoomId?: string | null;
    }>;
  },
): Promise<{
  success: boolean;
  appliedCount: number;
  skippedCount: number;
  errors: string[];
  error?: string;
}> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = auth.target.tenantId;
  const actorId = auth.user.id;

  if (!UUID_PATTERN.test(payload.academicYearId)) {
    return { success: false, appliedCount: 0, skippedCount: 0, errors: [], error: 'Invalid academic year.' };
  }
  if (!Array.isArray(payload.rows) || payload.rows.length === 0) {
    return { success: false, appliedCount: 0, skippedCount: 0, errors: [], error: 'No rows provided.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, appliedCount: 0, skippedCount: 0, errors: [], error: 'Database connection unavailable.' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Load section counts & capacities
    const secRes = await client.query(
      `SELECT id, capacity FROM public.sections WHERE tenant_id = $1`,
      [tenantId],
    );
    const sectionCap = new Map<string, number>();
    for (const r of secRes.rows) sectionCap.set(r.id, Number(r.capacity ?? 40));

    const secFill = new Map<string, number>();
    const existingEnr = new Map<string, string>();
    try {
      const enrRes = await client.query(
        `SELECT ce.student_id, ce.section_id
           FROM public.class_enrollments ce
           JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id
          WHERE ce.tenant_id = $1 AND ce.academic_year_id = $2
            AND COALESCE(ce.is_current, true) = true AND st.is_active = true`,
        [tenantId, payload.academicYearId],
      );
      for (const r of enrRes.rows) {
        existingEnr.set(r.student_id, r.section_id);
        secFill.set(r.section_id, (secFill.get(r.section_id) ?? 0) + 1);
      }
    } catch {
      const enrRes = await client.query(
        `SELECT ce.student_id, ce.section_id
           FROM public.class_enrollments ce
           JOIN public.students st ON st.id = ce.student_id AND st.tenant_id = ce.tenant_id
          WHERE ce.tenant_id = $1 AND ce.academic_year_id = $2 AND st.is_active = true`,
        [tenantId, payload.academicYearId],
      );
      for (const r of enrRes.rows) {
        existingEnr.set(r.student_id, r.section_id);
        secFill.set(r.section_id, (secFill.get(r.section_id) ?? 0) + 1);
      }
    }

    const activeStudentIds = new Set<string>();
    const stRes = await client.query(
      `SELECT id FROM public.students WHERE tenant_id = $1 AND is_active = true`,
      [tenantId],
    );
    for (const r of stRes.rows) activeStudentIds.add(r.id);

    let appliedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    for (const row of payload.rows) {
      if (!UUID_PATTERN.test(row.studentId) || !UUID_PATTERN.test(row.sectionId)) {
        skippedCount += 1;
        errors.push('Skipped row with invalid student or section identifier.');
        continue;
      }
      if (!activeStudentIds.has(row.studentId) || !sectionCap.has(row.sectionId)) {
        skippedCount += 1;
        errors.push(`Skipped ${row.studentId}: student or section not found in school.`);
        continue;
      }

      const prevSec = existingEnr.get(row.studentId);
      const currentFill = secFill.get(row.sectionId) ?? 0;
      const cap = sectionCap.get(row.sectionId) ?? 40;

      if (prevSec !== row.sectionId && !payload.capacityOverride && currentFill >= cap) {
        skippedCount += 1;
        errors.push(`Skipped student ${row.studentId.slice(0, 8)}: target section is full (${currentFill}/${cap}).`);
        continue;
      }

      await applyStudentEnrollmentInTx(client, {
        tenantId,
        studentId: row.studentId,
        academicYearId: payload.academicYearId,
        sectionId: row.sectionId,
        actorId,
        reason: 'Bulk class allocation import',
      });

      if (prevSec !== row.sectionId) {
        if (prevSec) secFill.set(prevSec, Math.max(0, (secFill.get(prevSec) ?? 1) - 1));
        secFill.set(row.sectionId, currentFill + 1);
        existingEnr.set(row.studentId, row.sectionId);
      }

      if (row.houseId || row.hostelRoomId) {
        try {
          await client.query('SAVEPOINT sp_bulk_sra');
          await client.query(
            `INSERT INTO public.student_resource_allocations (
               tenant_id, student_id, academic_year_id, house_id, hostel_room_id, assigned_by
             ) VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (tenant_id, student_id, academic_year_id)
             DO UPDATE SET
               house_id = COALESCE(EXCLUDED.house_id, student_resource_allocations.house_id),
               hostel_room_id = COALESCE(EXCLUDED.hostel_room_id, student_resource_allocations.hostel_room_id),
               assigned_by = EXCLUDED.assigned_by`,
            [
              tenantId,
              row.studentId,
              payload.academicYearId,
              row.houseId && UUID_PATTERN.test(row.houseId) ? row.houseId : null,
              row.hostelRoomId && UUID_PATTERN.test(row.hostelRoomId) ? row.hostelRoomId : null,
              actorId,
            ],
          );
          await client.query('RELEASE SAVEPOINT sp_bulk_sra');
        } catch {
          await client.query('ROLLBACK TO SAVEPOINT sp_bulk_sra');
        }
      }

      appliedCount += 1;
    }

    await client.query('COMMIT');
    revalidateAllocationPaths(tenantSlug);
    return { success: true, appliedCount, skippedCount, errors };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    return {
      success: false,
      appliedCount: 0,
      skippedCount: payload.rows.length,
      errors: [],
      error: err instanceof Error ? err.message : 'Bulk allocation failed.',
    };
  } finally {
    client.release();
  }
}

export async function commitAutoAllocationPlan(
  tenantSlug: string,
  payload: {
    academicYearId: string;
    respectCapacity: boolean;
    assignments: AutoAllocationAssignment[];
  },
): Promise<{ success: boolean; appliedCount: number; error?: string }> {
  const result = await bulkAllocateStudents(tenantSlug, {
    academicYearId: payload.academicYearId,
    capacityOverride: !payload.respectCapacity,
    rows: payload.assignments.map((a) => ({
      studentId: a.studentId,
      sectionId: a.targetSectionId,
      houseId: a.targetHouseId,
    })),
  });
  return {
    success: result.success,
    appliedCount: result.appliedCount,
    error: result.error ?? (result.errors.length > 0 && result.appliedCount === 0 ? result.errors[0] : undefined),
  };
}

export async function upsertSchoolHouse(
  tenantSlug: string,
  payload: {
    id?: string;
    name: string;
    color?: string;
    motto?: string | null;
    capacity?: number | null;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = auth.target.tenantId;
  const name = payload.name.trim();
  if (!name) return { success: false, error: 'House name is required.' };

  const safeColor =
    payload.color && /^#[0-9a-f]{6}$/i.test(payload.color.trim())
      ? payload.color.trim()
      : '#6366f1';

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  try {
    if (payload.id && UUID_PATTERN.test(payload.id)) {
      await pool.query(
        `UPDATE public.school_houses
            SET name = $1, color = $2, motto = $3, capacity = $4
          WHERE id = $5 AND tenant_id = $6`,
        [
          name,
          safeColor,
          payload.motto?.trim() || null,
          payload.capacity && payload.capacity > 0 ? Math.floor(payload.capacity) : null,
          payload.id,
          tenantId,
        ],
      );
    } else {
      await pool.query(
        `INSERT INTO public.school_houses (tenant_id, name, color, motto, capacity)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          tenantId,
          name,
          safeColor,
          payload.motto?.trim() || null,
          payload.capacity && payload.capacity > 0 ? Math.floor(payload.capacity) : null,
        ],
      );
    }
    revalidateAllocationPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to save house.' };
  }
}

export async function deleteSchoolHouse(
  tenantSlug: string,
  houseId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!UUID_PATTERN.test(houseId)) return { success: false, error: 'Invalid house ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  try {
    await pool.query(`DELETE FROM public.school_houses WHERE id = $1 AND tenant_id = $2`, [
      houseId,
      auth.target.tenantId,
    ]);
    revalidateAllocationPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to delete house.' };
  }
}

export async function upsertHostelRoom(
  tenantSlug: string,
  payload: {
    id?: string;
    blockName: string;
    roomNumber: string;
    genderPolicy: 'mixed' | 'male' | 'female';
    capacity: number;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = auth.target.tenantId;
  const blockName = payload.blockName.trim();
  const roomNumber = payload.roomNumber.trim();
  if (!blockName || !roomNumber) {
    return { success: false, error: 'Block name and room number are required.' };
  }
  const capacity = Math.max(1, Math.floor(payload.capacity || 4));
  const genderPolicy = ['mixed', 'male', 'female'].includes(payload.genderPolicy)
    ? payload.genderPolicy
    : 'mixed';

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  try {
    if (payload.id && UUID_PATTERN.test(payload.id)) {
      await pool.query(
        `UPDATE public.hostel_rooms
            SET block_name = $1, room_number = $2, gender_policy = $3, capacity = $4
          WHERE id = $5 AND tenant_id = $6`,
        [blockName, roomNumber, genderPolicy, capacity, payload.id, tenantId],
      );
    } else {
      await pool.query(
        `INSERT INTO public.hostel_rooms (tenant_id, block_name, room_number, gender_policy, capacity)
         VALUES ($1, $2, $3, $4, $5)`,
        [tenantId, blockName, roomNumber, genderPolicy, capacity],
      );
    }
    revalidateAllocationPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to save hostel room.' };
  }
}

export async function deleteHostelRoom(
  tenantSlug: string,
  roomId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!UUID_PATTERN.test(roomId)) return { success: false, error: 'Invalid room ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  try {
    await pool.query(`DELETE FROM public.hostel_rooms WHERE id = $1 AND tenant_id = $2`, [
      roomId,
      auth.target.tenantId,
    ]);
    revalidateAllocationPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to delete hostel room.' };
  }
}
