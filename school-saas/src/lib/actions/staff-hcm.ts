'use server';

import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { assertTenantOwnedRecords } from '@/lib/actions/tenant-owned-records';
import { getPgPool } from '@/lib/db/pg-fallback';
import { upsertOfficerSignatureDirect } from '@/lib/actions/officer-signatures';
import {
  sanitizeSignatureDataUrl,
  type OfficerSignatureRole,
  type SignatureCaptureMethod,
} from '@/lib/types/officer-signatures';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === '42703') return true;
  const msg = String(e.message || '');
  return msg.includes('does not exist') && (msg.includes('relation') || msg.includes('column'));
}

async function authorizeStaffRead(tenantSlug: string) {
  const viewAuth = await authorizeServerAction({
    permission: 'staff.directory.view',
    requestedTenantSlug: tenantSlug,
  });
  if (viewAuth.ok) return viewAuth;

  return authorizeServerAction({
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  });
}

async function authorizeStaffManage(tenantSlug: string) {
  const allocAuth = await authorizeServerAction({
    permission: 'staff.allocations.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (allocAuth.ok) return allocAuth;

  return authorizeServerAction({
    permission: 'staff.accounts.manage',
    requestedTenantSlug: tenantSlug,
  });
}

function revalidateStaffPaths(tenantSlug: string) {
  revalidatePath(`/${tenantSlug}/admin/staff`);
  revalidatePath(`/${tenantSlug}/admin/staff/employees`);
  revalidatePath(`/${tenantSlug}/admin/staff/teachers`);
  revalidatePath(`/${tenantSlug}/admin/staff/non-teaching`);
  revalidatePath(`/${tenantSlug}/admin/staff/positions`);
  revalidatePath(`/${tenantSlug}/admin/staff/attendance`);
  revalidatePath(`/${tenantSlug}/admin/staff/attendance/kiosk`);
  revalidatePath(`/${tenantSlug}/admin/security`);
  revalidatePath(`/${tenantSlug}/admin/security/checkin`);
  revalidatePath(`/${tenantSlug}/admin/staff/leave`);
  revalidatePath(`/${tenantSlug}/admin/staff/contracts`);
  revalidatePath(`/${tenantSlug}/admin/staff/payroll`);
  revalidatePath(`/${tenantSlug}/admin/staff/performance`);
  revalidatePath(`/${tenantSlug}/admin/staff/training`);
  revalidatePath(`/${tenantSlug}/admin/staff/bulk`);
  revalidatePath(`/${tenantSlug}/admin/staff/reports`);
  revalidatePath(`/${tenantSlug}/admin/hr`);
}

function cleanStr(val: unknown, maxLen = 200): string | null {
  if (typeof val !== 'string') return null;
  const t = val.trim();
  return t.length > 0 ? t.slice(0, maxLen) : null;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function parseMeta(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface StaffDirectoryEntry {
  id: string;
  source: 'teacher' | 'profile';
  name: string;
  firstName: string;
  lastName: string;
  avatarInitials: string;
  avatarUrl?: string | null;
  category: 'teaching' | 'support';
  position: string;
  department: string;
  departmentId: string | null;
  employeeId: string;
  email: string;
  phone: string;
  status: 'Active' | 'On Leave' | 'Inactive';
  employmentType: string;
  qualification: string | null;
  specialization: string | null;
  dateOfJoining: string | null;
  subjects: string[];
  classes: string[];
  totalStudents: number;
  periodsPerWeek: number;
  license: string | null;
  shift: string | null;
  zone: string | null;
}

export interface StaffDirectoryWorkspace {
  staff: StaffDirectoryEntry[];
  departments: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; name: string }>;
  sections: Array<{ id: string; label: string }>;
  counts: {
    total: number;
    teaching: number;
    support: number;
    active: number;
  };
}

export interface StaffDashboardExtras {
  totalHeadcount: number;
  teachingCount: number;
  supportCount: number;
  positionCount: number;
  attendanceRate: number;
  presentToday: number;
  lateToday: number;
  absentToday: number;
  onLeaveToday: number;
  currentUserStaffName: string;
  currentUserStaffId: string;
}

// ─────────────────────────────────────────────────────────────
// Shared Unified Staff Loader
// ─────────────────────────────────────────────────────────────

async function loadUnifiedStaff(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
): Promise<StaffDirectoryWorkspace> {
  const today = new Date().toISOString().split('T')[0];

  const [
    teachersRes,
    profilesRes,
    departmentsRes,
    subjectsRes,
    sectionsRes,
    assignmentsRes,
    studentCountsRes,
    leavesRes,
    extRes,
  ] = await Promise.all([
    pool.query(
      `SELECT t.id, t.profile_id, t.employee_id, t.first_name, t.last_name, t.email, t.phone,
              t.department_id, d.name AS department_name, t.qualification, t.specialization,
              t.date_of_joining, t.is_active, t.avatar_url
         FROM public.teachers t
         LEFT JOIN public.departments d ON d.id = t.department_id AND d.tenant_id = t.tenant_id
        WHERE t.tenant_id = $1
        ORDER BY t.first_name ASC, t.last_name ASC`,
      [tenantId],
    ),
    pool.query(
      `SELECT p.id, p.full_name, p.email, p.role, p.is_active, p.department, p.office, p.phone, p.job_title, p.staff_id, p.avatar_url
         FROM public.profiles p
        WHERE p.tenant_id = $1
          AND p.role IN ('school_admin', 'org_admin', 'teacher')
        ORDER BY p.full_name ASC`,
      [tenantId],
    ),
    pool.query(
      `SELECT id, name FROM public.departments WHERE tenant_id = $1 ORDER BY name ASC`,
      [tenantId],
    ),
    pool.query(
      `SELECT id, name FROM public.subjects WHERE tenant_id = $1 ORDER BY name ASC`,
      [tenantId],
    ),
    pool.query(
      `SELECT s.id, COALESCE(c.name || ' ' || s.name, s.name) AS label
         FROM public.sections s
         LEFT JOIN public.classes c ON c.id = s.class_id AND c.tenant_id = s.tenant_id
        WHERE s.tenant_id = $1
        ORDER BY c.sort_order ASC NULLS LAST, s.name ASC`,
      [tenantId],
    ),
    pool.query(
      `SELECT ta.teacher_id, ta.section_id, sub.name AS subject_name,
              COALESCE(c.name || ' ' || sec.name, sec.name) AS section_label
         FROM public.teacher_assignments ta
         JOIN public.subjects sub ON sub.id = ta.subject_id AND sub.tenant_id = ta.tenant_id
         JOIN public.sections sec ON sec.id = ta.section_id AND sec.tenant_id = ta.tenant_id
         LEFT JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sec.tenant_id
        WHERE ta.tenant_id = $1`,
      [tenantId],
    ).catch((err) => {
      if (isMissingSchemaError(err)) return { rows: [] };
      throw err;
    }),
    pool.query(
      `SELECT ce.section_id, COUNT(DISTINCT ce.student_id)::int AS cnt
         FROM public.class_enrollments ce
        WHERE ce.tenant_id = $1
        GROUP BY ce.section_id`,
      [tenantId],
    ).catch((err) => {
      if (isMissingSchemaError(err)) return { rows: [] };
      throw err;
    }),
    pool.query(
      `SELECT requester_id, requester_name, metadata
         FROM public.approval_requests
        WHERE tenant_id = $1
          AND type = 'leave'
          AND status = 'approved'`,
      [tenantId],
    ).catch(() => ({ rows: [] })),
    pool.query(
      `SELECT metadata
         FROM public.approval_requests
        WHERE tenant_id = $1
          AND type = 'staff_profile_ext'
        ORDER BY created_at DESC`,
      [tenantId],
    ).catch(() => ({ rows: [] })),
  ]);

  const sectionStudentCounts = new Map<string, number>();
  for (const row of studentCountsRes.rows as Array<{ section_id: string; cnt: number }>) {
    sectionStudentCounts.set(row.section_id, Number(row.cnt || 0));
  }

  const teacherAssignmentsMap = new Map<
    string,
    { subjects: Set<string>; classes: Set<string>; sectionIds: Set<string>; count: number }
  >();
  for (const row of assignmentsRes.rows as Array<{
    teacher_id: string;
    section_id: string;
    subject_name: string;
    section_label: string;
  }>) {
    const existing = teacherAssignmentsMap.get(row.teacher_id) ?? {
      subjects: new Set<string>(),
      classes: new Set<string>(),
      sectionIds: new Set<string>(),
      count: 0,
    };
    existing.subjects.add(row.subject_name);
    existing.classes.add(row.section_label);
    existing.sectionIds.add(row.section_id);
    existing.count += 1;
    teacherAssignmentsMap.set(row.teacher_id, existing);
  }

  const onLeaveTeacherIds = new Set<string>();
  const onLeaveNames = new Set<string>();
  for (const row of leavesRes.rows as Array<{
    requester_id: string | null;
    requester_name: string | null;
    metadata: Record<string, unknown> | null;
  }>) {
    const meta = parseMeta(row.metadata);
    const startDate = typeof meta.start_date === 'string' ? meta.start_date : null;
    const endDate = typeof meta.end_date === 'string' ? meta.end_date : null;
    const isTodayInRange = (!startDate || startDate <= today) && (!endDate || endDate >= today);
    if (isTodayInRange) {
      if (typeof meta.staff_record_id === 'string') onLeaveTeacherIds.add(meta.staff_record_id);
      if (row.requester_id) onLeaveTeacherIds.add(row.requester_id);
      if (row.requester_name) onLeaveNames.add(row.requester_name.toLowerCase().trim());
    }
  }

  const extByStaffId = new Map<string, Record<string, unknown>>();
  for (const row of extRes.rows as Array<{ metadata: Record<string, unknown> | null }>) {
    const meta = parseMeta(row.metadata);
    const sid = typeof meta.staff_id === 'string' ? meta.staff_id : null;
    if (sid && !extByStaffId.has(sid)) {
      extByStaffId.set(sid, meta);
    }
  }

  const linkedProfileIds = new Set<string>();
  const staff: StaffDirectoryEntry[] = [];

  for (const row of teachersRes.rows as Array<{
    id: string;
    profile_id: string | null;
    employee_id: string | null;
    first_name: string;
    last_name: string;
    email: string | null;
    phone: string | null;
    department_id: string | null;
    department_name: string | null;
    qualification: string | null;
    specialization: string | null;
    date_of_joining: string | null;
    is_active: boolean | null;
    avatar_url: string | null;
  }>) {
    if (row.profile_id) linkedProfileIds.add(row.profile_id);

    const ext = extByStaffId.get(row.id) ?? {};
    const fullName = `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || 'Staff Member';
    const rawSpec = (row.specialization ?? '').trim();
    const isSupportMarker = rawSpec.toLowerCase().startsWith('support:');
    const category: 'teaching' | 'support' =
      ext.category === 'support' || isSupportMarker ? 'support' : 'teaching';

    const position =
      cleanStr(ext.position, 120) ??
      (isSupportMarker ? rawSpec.slice(8).trim() || 'Support Staff' : rawSpec || 'Faculty Member');

    const assign = teacherAssignmentsMap.get(row.id);
    let totalStudents = 0;
    if (assign) {
      for (const secId of assign.sectionIds) {
        totalStudents += sectionStudentCounts.get(secId) ?? 0;
      }
    }

    const isOnLeave =
      onLeaveTeacherIds.has(row.id) ||
      (row.profile_id ? onLeaveTeacherIds.has(row.profile_id) : false) ||
      onLeaveNames.has(fullName.toLowerCase());

    const status: StaffDirectoryEntry['status'] = !row.is_active
      ? 'Inactive'
      : isOnLeave
        ? 'On Leave'
        : 'Active';

    const empId = row.employee_id?.trim() || `EMP-${row.id.slice(0, 6).toUpperCase()}`;

    staff.push({
      id: row.id,
      source: 'teacher',
      name: fullName,
      firstName: row.first_name ?? '',
      lastName: row.last_name ?? '',
      avatarInitials: initialsOf(fullName),
      avatarUrl: row.avatar_url ?? null,
      category,
      position,
      department: row.department_name ?? cleanStr(ext.department, 80) ?? (category === 'support' ? 'Operations' : 'Academic'),
      departmentId: row.department_id,
      employeeId: empId,
      email: row.email ?? '—',
      phone: row.phone ?? '—',
      status,
      employmentType: cleanStr(ext.employment_type, 60) ?? 'Full-Time',
      qualification: row.qualification,
      specialization: isSupportMarker ? position : row.specialization,
      dateOfJoining: row.date_of_joining ? String(row.date_of_joining).split('T')[0] : null,
      subjects: assign ? Array.from(assign.subjects) : [],
      classes: assign ? Array.from(assign.classes) : [],
      totalStudents,
      periodsPerWeek: assign ? assign.count * 4 : 0,
      license: cleanStr(ext.license, 120) ?? (category === 'teaching' ? row.qualification : null),
      shift: cleanStr(ext.shift, 80) ?? (category === 'support' ? '08:00 AM – 04:30 PM' : null),
      zone: cleanStr(ext.zone, 120) ?? (category === 'support' ? 'Main Campus' : null),
    });
  }

  for (const p of profilesRes.rows as Array<{
    id: string;
    full_name: string | null;
    email: string | null;
    role: string;
    is_active: boolean | null;
    department: string | null;
    office: string | null;
    phone: string | null;
    job_title: string | null;
    staff_id: string | null;
    avatar_url: string | null;
  }>) {
    if (linkedProfileIds.has(p.id)) continue;
    // Avoid duplicating teachers already added by email if profile_id wasn't linked
    const pEmail = (p.email ?? '').toLowerCase().trim();
    if (pEmail && staff.some((s) => s.email.toLowerCase().trim() === pEmail)) continue;

    const ext = extByStaffId.get(p.id) ?? {};
    const fullName = p.full_name?.trim() || p.email || 'Staff Member';
    const nameParts = fullName.split(/\s+/);
    const category: 'teaching' | 'support' = p.role === 'teacher' ? 'teaching' : 'support';
    const isOnLeave =
      onLeaveTeacherIds.has(p.id) || onLeaveNames.has(fullName.toLowerCase());

    const roleLabel =
      p.job_title?.trim() ||
      (p.role === 'school_admin'
        ? 'School Administrator'
        : p.role === 'org_admin'
          ? 'Organization Admin'
          : 'Faculty Member');

    staff.push({
      id: p.id,
      source: 'profile',
      name: fullName,
      firstName: nameParts[0] ?? fullName,
      lastName: nameParts.slice(1).join(' ') || '',
      avatarInitials: initialsOf(fullName),
      avatarUrl: p.avatar_url ?? null,
      category,
      position: cleanStr(ext.position, 120) ?? roleLabel,
      department: p.department?.trim() || cleanStr(ext.department, 80) || 'Administration',
      departmentId: null,
      employeeId: p.staff_id?.trim() || `ADM-${p.id.slice(0, 6).toUpperCase()}`,
      email: p.email ?? '—',
      phone: p.phone ?? '—',
      status: p.is_active === false ? 'Inactive' : isOnLeave ? 'On Leave' : 'Active',
      employmentType: cleanStr(ext.employment_type, 60) ?? 'Full-Time',
      qualification: cleanStr(ext.qualification, 160),
      specialization: roleLabel,
      dateOfJoining: null,
      subjects: [],
      classes: [],
      totalStudents: 0,
      periodsPerWeek: 0,
      license: cleanStr(ext.license, 120),
      shift: cleanStr(ext.shift, 80) ?? '08:00 AM – 05:00 PM',
      zone: p.office?.trim() || cleanStr(ext.zone, 120) || 'Main Administration Block',
    });
  }

  const teaching = staff.filter((s) => s.category === 'teaching').length;
  const support = staff.filter((s) => s.category === 'support').length;
  const active = staff.filter((s) => s.status === 'Active').length;

  return {
    staff,
    departments: (departmentsRes.rows as Array<{ id: string; name: string }>).map((d) => ({
      id: d.id,
      name: d.name,
    })),
    subjects: (subjectsRes.rows as Array<{ id: string; name: string }>).map((s) => ({
      id: s.id,
      name: s.name,
    })),
    sections: (sectionsRes.rows as Array<{ id: string; label: string }>).map((s) => ({
      id: s.id,
      label: s.label,
    })),
    counts: {
      total: staff.length,
      teaching,
      support,
      active,
    },
  };
}

// ─────────────────────────────────────────────────────────────
// 1. Dashboard Extras & Overview
// ─────────────────────────────────────────────────────────────

export async function getStaffDashboardExtras(
  tenantSlug: string,
): Promise<StaffDashboardExtras> {
  const empty: StaffDashboardExtras = {
    totalHeadcount: 0,
    teachingCount: 0,
    supportCount: 0,
    positionCount: 0,
    attendanceRate: 0,
    presentToday: 0,
    lateToday: 0,
    absentToday: 0,
    onLeaveToday: 0,
    currentUserStaffName: 'Staff Member',
    currentUserStaffId: '',
  };

  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok || !auth.target.tenantId) return empty;
  const pool = getPgPool();
  if (!pool) return empty;

  const tenantId = auth.target.tenantId;
  const today = new Date().toISOString().split('T')[0];

  try {
    const [directory, attRes, posRes, profileRes] = await Promise.all([
      loadUnifiedStaff(pool, tenantId),
      pool.query(
        `SELECT status, punctuality FROM public.staff_attendance WHERE tenant_id = $1 AND date = $2`,
        [tenantId, today],
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT COUNT(*)::int AS cnt FROM public.approval_requests WHERE tenant_id = $1 AND type = 'staff_position'`,
        [tenantId],
      ).catch(() => ({ rows: [{ cnt: 0 }] })),
      pool.query(
        `SELECT full_name, staff_id FROM public.profiles WHERE id = $1 LIMIT 1`,
        [auth.user.id],
      ).catch(() => ({ rows: [] })),
    ]);

    const attRows = attRes.rows as Array<{ status: string; punctuality: string }>;
    const presentToday = attRows.filter((r) => r.status === 'present').length;
    const onLeaveToday = attRows.filter((r) => r.status === 'on_leave').length;
    const absentToday = attRows.filter((r) => r.status === 'absent').length;
    const lateToday = attRows.filter((r) => r.punctuality === 'late').length;

    const denom = directory.counts.active || attRows.length || 0;
    const attendanceRate =
      denom > 0 ? Math.min(100, Math.round((presentToday / denom) * 1000) / 10) : 0;

    const distinctRoles = new Set(directory.staff.map((s) => s.position));
    const customPositions = Number((posRes.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0);
    const me = profileRes.rows[0] as { full_name?: string; staff_id?: string } | undefined;

    return {
      totalHeadcount: directory.counts.total,
      teachingCount: directory.counts.teaching,
      supportCount: directory.counts.support,
      positionCount: Math.max(distinctRoles.size, customPositions),
      attendanceRate,
      presentToday,
      lateToday,
      absentToday,
      onLeaveToday,
      currentUserStaffName: me?.full_name ?? 'Staff Member',
      currentUserStaffId: me?.staff_id ?? `USR-${auth.user.id.slice(0, 6).toUpperCase()}`,
    };
  } catch (err) {
    console.error('[getStaffDashboardExtras]', err);
    return empty;
  }
}

// ─────────────────────────────────────────────────────────────
// 2. Staff Directory, Teachers, Non-Teaching & Assignments
// ─────────────────────────────────────────────────────────────

export async function getStaffDirectoryWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; data: StaffDirectoryWorkspace; error?: string }> {
  const empty: StaffDirectoryWorkspace = {
    staff: [],
    departments: [],
    subjects: [],
    sections: [],
    counts: { total: 0, teaching: 0, support: 0, active: 0 },
  };

  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const data = await loadUnifiedStaff(pool, tenantId);
    return { success: true, data };
  } catch (err) {
    console.error('[getStaffDirectoryWorkspace]', err);
    return { success: false, data: empty, error: 'Failed to load staff directory.' };
  }
}

export async function createStaffMember(
  tenantSlug: string,
  input: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    employeeId?: string;
    category: 'teaching' | 'support';
    position: string;
    departmentId?: string | null;
    qualification?: string;
    dateOfJoining?: string;
    employmentType?: string;
    shift?: string;
    zone?: string;
    officialSignature?: {
      roleDesignation: OfficerSignatureRole;
      signatureDataUrl: string;
      captureMethod?: SignatureCaptureMethod;
      customTitle?: string | null;
    } | null;
  },
): Promise<{ success: boolean; id?: string; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const firstName = cleanStr(input.firstName, 80);
  const lastName = cleanStr(input.lastName, 80);
  const position = cleanStr(input.position, 120);
  if (!firstName || !lastName || !position) {
    return { success: false, error: 'First name, last name, and position are required.' };
  }

  const departmentId = input.departmentId && UUID_RE.test(input.departmentId) ? input.departmentId : null;
  const email = cleanStr(input.email, 160)?.toLowerCase() ?? null;
  const phone = cleanStr(input.phone, 40);
  const employeeId = cleanStr(input.employeeId, 40) ?? `EMP-${Date.now().toString().slice(-6)}`;
  const qualification = cleanStr(input.qualification, 160);
  const dateOfJoining = cleanStr(input.dateOfJoining, 20) ?? new Date().toISOString().split('T')[0];
  const specialization = input.category === 'support' ? `Support: ${position}` : position;

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'departments', id: departmentId, label: 'Department' },
    ]);

    const dupRes = await pool.query(
      `SELECT id FROM public.teachers
        WHERE tenant_id = $1 AND (employee_id = $2 OR ($3::text IS NOT NULL AND LOWER(email) = $3))
        LIMIT 1`,
      [tenantId, employeeId, email],
    );
    if (dupRes.rows.length > 0) {
      return { success: false, error: 'An employee with this ID or email already exists.' };
    }

    const inserted = await pool.query(
      `INSERT INTO public.teachers (
         tenant_id, employee_id, first_name, last_name, email, phone,
         department_id, qualification, specialization, date_of_joining, is_active
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
       RETURNING id`,
      [
        tenantId,
        employeeId,
        firstName,
        lastName,
        email,
        phone,
        departmentId,
        qualification,
        specialization,
        dateOfJoining,
      ],
    );

    const newId = String((inserted.rows[0] as { id: string }).id);

    await pool.query(
      `INSERT INTO public.approval_requests (
         tenant_id, title, type, status, requester_id, metadata
       ) VALUES ($1, $2, 'staff_profile_ext', 'approved', $3, $4::jsonb)`,
      [
        tenantId,
        `Profile metadata - ${firstName} ${lastName}`,
        auth.user.id,
        JSON.stringify({
          staff_id: newId,
          category: input.category,
          position,
          employment_type: cleanStr(input.employmentType, 60) ?? 'Full-Time',
          shift: cleanStr(input.shift, 80) ?? (input.category === 'support' ? '08:00 AM – 04:30 PM' : null),
          zone: cleanStr(input.zone, 120) ?? null,
          license: qualification,
        }),
      ],
    ).catch(() => undefined);

    if (input.officialSignature) {
      const cleanSig = sanitizeSignatureDataUrl(input.officialSignature.signatureDataUrl);
      if (cleanSig) {
        await upsertOfficerSignatureDirect(pool, {
          tenantId,
          actorId: auth.user.id,
          roleDesignation: input.officialSignature.roleDesignation,
          officerName: `${firstName} ${lastName}`,
          customTitle: input.officialSignature.customTitle ?? position,
          signatureDataUrl: cleanSig,
          captureMethod: input.officialSignature.captureMethod || 'drawn',
          teacherId: newId,
        }).catch(() => undefined);
      }
    }

    revalidateStaffPaths(tenantSlug);
    revalidatePath(`/${tenantSlug}/admin/settings`);
    return { success: true, id: newId };
  } catch (err) {
    console.error('[createStaffMember]', err);
    return { success: false, error: err instanceof Error ? err.message : 'Failed to create employee.' };
  }
}

export async function assignTeacherCourse(
  tenantSlug: string,
  input: { teacherId: string; subjectId: string; sectionId: string },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  if (!UUID_RE.test(input.teacherId) || !UUID_RE.test(input.subjectId) || !UUID_RE.test(input.sectionId)) {
    return { success: false, error: 'Valid teacher, subject, and class section are required.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'teachers', id: input.teacherId, label: 'Teacher' },
      { table: 'subjects', id: input.subjectId, label: 'Subject' },
      { table: 'sections', id: input.sectionId, label: 'Section' },
    ]);

    const ayRes = await pool.query(
      `SELECT id FROM public.academic_years
        WHERE tenant_id = $1
        ORDER BY is_current DESC, start_date DESC
        LIMIT 1`,
      [tenantId],
    );
    if (ayRes.rows.length === 0) {
      return { success: false, error: 'Configure an academic year before assigning courses.' };
    }
    const academicYearId = String((ayRes.rows[0] as { id: string }).id);

    await pool.query(
      `INSERT INTO public.teacher_assignments (
         tenant_id, teacher_id, section_id, subject_id, academic_year_id
       ) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (teacher_id, section_id, subject_id, academic_year_id) DO NOTHING`,
      [tenantId, input.teacherId, input.sectionId, input.subjectId, academicYearId],
    );

    revalidateStaffPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[assignTeacherCourse]', err);
    return { success: false, error: err instanceof Error ? err.message : 'Failed to assign course.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 3. Positions & Role Designations
// ─────────────────────────────────────────────────────────────

export interface StaffPositionRecord {
  id: string;
  title: string;
  role: string;
  dept: string;
  count: number;
  desc: string;
}

export async function getStaffPositionsWorkspace(
  tenantSlug: string,
): Promise<{
  success: boolean;
  positions: StaffPositionRecord[];
  departments: Array<{ id: string; name: string }>;
  error?: string;
}> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, positions: [], departments: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, positions: [], departments: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, positions: [], departments: [], error: 'Database unavailable.' };

  try {
    const [directory, customPosRes] = await Promise.all([
      loadUnifiedStaff(pool, tenantId),
      pool.query(
        `SELECT id, title, description, metadata
           FROM public.approval_requests
          WHERE tenant_id = $1 AND type = 'staff_position'
          ORDER BY created_at DESC`,
        [tenantId],
      ).catch(() => ({ rows: [] })),
    ]);

    const grouped = new Map<string, StaffPositionRecord>();

    for (const emp of directory.staff) {
      const key = `${emp.position.toLowerCase()}::${emp.department.toLowerCase()}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        grouped.set(key, {
          id: `derived-${grouped.size + 1}`,
          title: emp.position,
          role: emp.category === 'teaching' ? 'Teaching Faculty' : 'Support / Admin',
          dept: emp.department,
          count: 1,
          desc: `Active ${emp.department} position (${emp.category === 'teaching' ? 'instructional' : 'operational'} roster).`,
        });
      }
    }

    for (const row of customPosRes.rows as Array<{
      id: string;
      title: string;
      description: string | null;
      metadata: Record<string, unknown> | null;
    }>) {
      const meta = parseMeta(row.metadata);
      const dept = cleanStr(meta.department, 80) ?? 'General';
      const role = cleanStr(meta.permission_role, 80) ?? 'Staff';
      const key = `${row.title.toLowerCase()}::${dept.toLowerCase()}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.id = row.id;
        existing.role = role;
        if (row.description) existing.desc = row.description;
      } else {
        grouped.set(key, {
          id: row.id,
          title: row.title,
          role,
          dept,
          count: 0,
          desc: row.description ?? 'Configured organizational position.',
        });
      }
    }

    return {
      success: true,
      positions: Array.from(grouped.values()),
      departments: directory.departments,
    };
  } catch (err) {
    console.error('[getStaffPositionsWorkspace]', err);
    return { success: false, positions: [], departments: [], error: 'Failed to load positions.' };
  }
}

export async function createStaffPosition(
  tenantSlug: string,
  input: { title: string; department: string; permissionRole: string; description: string },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const title = cleanStr(input.title, 120);
  const department = cleanStr(input.department, 80) ?? 'General';
  const permissionRole = cleanStr(input.permissionRole, 80) ?? 'Staff';
  const description = cleanStr(input.description, 500) ?? '';
  if (!title) return { success: false, error: 'Position title is required.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await pool.query(
      `INSERT INTO public.approval_requests (
         tenant_id, title, description, type, status, requester_id, metadata
       ) VALUES ($1, $2, $3, 'staff_position', 'approved', $4, $5::jsonb)`,
      [
        tenantId,
        title,
        description || `${title} in ${department}`,
        auth.user.id,
        JSON.stringify({ department, permission_role: permissionRole }),
      ],
    );
    revalidateStaffPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[createStaffPosition]', err);
    return { success: false, error: 'Failed to create position.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 4. Staff Attendance & Standalone Kiosk
// ─────────────────────────────────────────────────────────────

export interface StaffAttendanceViewRecord {
  id: string;
  staffRecordId: string;
  staffId: string;
  name: string;
  avatarInitials: string;
  role: string;
  department: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: 'Present' | 'On Leave' | 'Absent' | 'Half Day';
  punctuality: 'Early' | 'On Time' | 'Late' | 'Excused';
  lateMinutes: number;
  device: string;
  method: 'biometric' | 'rfid' | 'qr_scan' | 'geofence' | 'manual';
  notes: string;
}

function formatIsoToTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
}

function mapAttendanceStatus(raw: string | null | undefined): StaffAttendanceViewRecord['status'] {
  if (raw === 'present') return 'Present';
  if (raw === 'on_leave') return 'On Leave';
  if (raw === 'half_day') return 'Half Day';
  return 'Absent';
}

function mapPunctuality(raw: string | null | undefined): StaffAttendanceViewRecord['punctuality'] {
  if (raw === 'early') return 'Early';
  if (raw === 'late') return 'Late';
  if (raw === 'excused') return 'Excused';
  return 'On Time';
}

export async function getStaffAttendanceWorkspace(
  tenantSlug: string,
  date?: string,
): Promise<{
  success: boolean;
  records: StaffAttendanceViewRecord[];
  departments: string[];
  selectedDate: string;
  error?: string;
}> {
  const targetDate = cleanStr(date, 10) || new Date().toISOString().split('T')[0];
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) {
    return { success: false, records: [], departments: [], selectedDate: targetDate, error: auth.error };
  }
  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return { success: false, records: [], departments: [], selectedDate: targetDate, error: 'School not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, records: [], departments: [], selectedDate: targetDate, error: 'Database unavailable.' };
  }

  try {
    const [directory, attRes] = await Promise.all([
      loadUnifiedStaff(pool, tenantId),
      pool.query(
        `SELECT id, staff_id, staff_name, department, date, check_in_time, check_out_time,
                status, punctuality, late_minutes, method, device_node, notes
           FROM public.staff_attendance
          WHERE tenant_id = $1 AND date = $2`,
        [tenantId, targetDate],
      ).catch((err) => {
        if (isMissingSchemaError(err)) return { rows: [] };
        throw err;
      }),
    ]);

    const attByStaffId = new Map<string, {
      id: string;
      staff_id: string;
      staff_name: string;
      department: string;
      check_in_time: string | null;
      check_out_time: string | null;
      status: string;
      punctuality: string;
      late_minutes: number | null;
      method: string;
      device_node: string | null;
      notes: string | null;
    }>();

    for (const row of attRes.rows as Array<{
      id: string;
      staff_id: string;
      staff_name: string;
      department: string;
      check_in_time: string | null;
      check_out_time: string | null;
      status: string;
      punctuality: string;
      late_minutes: number | null;
      method: string;
      device_node: string | null;
      notes: string | null;
    }>) {
      attByStaffId.set(row.staff_id, row);
    }

    const seenStaffCodes = new Set<string>();
    const records: StaffAttendanceViewRecord[] = directory.staff.map((emp) => {
      seenStaffCodes.add(emp.employeeId);
      const log = attByStaffId.get(emp.employeeId);
      const fallbackLeave = emp.status === 'On Leave';

      return {
        id: log?.id ?? emp.id,
        staffRecordId: emp.id,
        staffId: emp.employeeId,
        name: emp.name,
        avatarInitials: emp.avatarInitials,
        role: emp.position,
        department: emp.department,
        date: targetDate,
        checkIn: log ? formatIsoToTime(log.check_in_time) : null,
        checkOut: log ? formatIsoToTime(log.check_out_time) : null,
        status: log ? mapAttendanceStatus(log.status) : fallbackLeave ? 'On Leave' : 'Absent',
        punctuality: log ? mapPunctuality(log.punctuality) : fallbackLeave ? 'Excused' : 'On Time',
        lateMinutes: Number(log?.late_minutes ?? 0),
        device: log?.device_node ?? (fallbackLeave ? 'Approved Leave' : 'Awaiting Check-in'),
        method: (log?.method as StaffAttendanceViewRecord['method']) ?? 'manual',
        notes: log?.notes ?? '',
      };
    });

    // Include any historical attendance logs whose staff_id isn't currently in directory
    for (const [code, log] of attByStaffId.entries()) {
      if (seenStaffCodes.has(code)) continue;
      records.push({
        id: log.id,
        staffRecordId: log.id,
        staffId: code,
        name: log.staff_name,
        avatarInitials: initialsOf(log.staff_name),
        role: 'Staff Member',
        department: log.department,
        date: targetDate,
        checkIn: formatIsoToTime(log.check_in_time),
        checkOut: formatIsoToTime(log.check_out_time),
        status: mapAttendanceStatus(log.status),
        punctuality: mapPunctuality(log.punctuality),
        lateMinutes: Number(log.late_minutes ?? 0),
        device: log.device_node ?? 'Web Kiosk',
        method: (log.method as StaffAttendanceViewRecord['method']) ?? 'manual',
        notes: log.notes ?? '',
      });
    }

    const depts = Array.from(new Set(records.map((r) => r.department))).sort();
    return { success: true, records, departments: depts, selectedDate: targetDate };
  } catch (err) {
    console.error('[getStaffAttendanceWorkspace]', err);
    return {
      success: false,
      records: [],
      departments: [],
      selectedDate: targetDate,
      error: 'Failed to load staff attendance.',
    };
  }
}

export async function recordStaffAttendanceEvent(
  tenantSlug: string,
  input: {
    identifier: string;
    action: 'clock_in' | 'clock_out' | 'toggle';
    method?: 'biometric' | 'rfid' | 'qr_scan' | 'geofence' | 'manual';
    deviceNode?: string;
    date?: string;
  },
): Promise<{
  success: boolean;
  event?: {
    staffId: string;
    staffName: string;
    position: string;
    action: 'check_in' | 'check_out';
    time: string;
    punctuality: 'Early' | 'On Time' | 'Late';
  };
  error?: string;
}> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const query = cleanStr(input.identifier, 120)?.toLowerCase() ?? '';
  if (!query) return { success: false, error: 'Staff ID or name is required.' };

  const targetDate = cleanStr(input.date, 10) || new Date().toISOString().split('T')[0];
  const method = input.method ?? 'manual';
  const deviceNode = cleanStr(input.deviceNode, 100) ?? 'Web Terminal / Kiosk';

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const directory = await loadUnifiedStaff(pool, tenantId);
    const matched = directory.staff.find((s) => {
      const numericDigits = s.employeeId.replace(/\D/g, '');
      const last4 = numericDigits.slice(-4);
      return (
        s.employeeId.toLowerCase() === query ||
        s.id.toLowerCase() === query ||
        (last4.length === 4 && last4 === query) ||
        s.name.toLowerCase().includes(query)
      );
    });

    if (!matched) {
      return { success: false, error: `No staff member found matching "${input.identifier}".` };
    }

    const existingRes = await pool.query(
      `SELECT check_in_time, check_out_time
         FROM public.staff_attendance
        WHERE tenant_id = $1 AND staff_id = $2 AND date = $3
        LIMIT 1`,
      [tenantId, matched.employeeId, targetDate],
    );
    const existing = existingRes.rows[0] as
      | { check_in_time: string | null; check_out_time: string | null }
      | undefined;

    let resolvedAction: 'clock_in' | 'clock_out' =
      input.action === 'toggle'
        ? existing?.check_in_time && !existing?.check_out_time
          ? 'clock_out'
          : 'clock_in'
        : input.action;

    if (resolvedAction === 'clock_out' && !existing?.check_in_time) {
      resolvedAction = 'clock_in';
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });

    if (resolvedAction === 'clock_in') {
      const hour = now.getHours();
      const mins = now.getMinutes();
      const isLate = hour > 8 || (hour === 8 && mins > 0);
      const isEarly = hour < 7 || (hour === 7 && mins < 45);
      const punctualityDb = isLate ? 'late' : isEarly ? 'early' : 'on_time';
      const lateMinutes = isLate ? (hour - 8) * 60 + mins : 0;

      await pool.query(
        `INSERT INTO public.staff_attendance (
           tenant_id, staff_id, staff_name, department, date,
           check_in_time, status, punctuality, late_minutes, method, device_node
         ) VALUES ($1, $2, $3, $4, $5, $6, 'present', $7, $8, $9, $10)
         ON CONFLICT (tenant_id, staff_id, date) DO UPDATE SET
           check_in_time = COALESCE(public.staff_attendance.check_in_time, EXCLUDED.check_in_time),
           status = 'present',
           punctuality = EXCLUDED.punctuality,
           late_minutes = EXCLUDED.late_minutes,
           method = EXCLUDED.method,
           device_node = EXCLUDED.device_node,
           updated_at = NOW()`,
        [
          tenantId,
          matched.employeeId,
          matched.name,
          matched.department,
          targetDate,
          nowIso,
          punctualityDb,
          lateMinutes,
          method,
          deviceNode,
        ],
      );

      revalidateStaffPaths(tenantSlug);
      return {
        success: true,
        event: {
          staffId: matched.employeeId,
          staffName: matched.name,
          position: matched.position,
          action: 'check_in',
          time: timeStr,
          punctuality: isLate ? 'Late' : isEarly ? 'Early' : 'On Time',
        },
      };
    }

    await pool.query(
      `UPDATE public.staff_attendance
          SET check_out_time = $4,
              method = $5,
              device_node = $6,
              updated_at = NOW()
        WHERE tenant_id = $1 AND staff_id = $2 AND date = $3`,
      [tenantId, matched.employeeId, targetDate, nowIso, method, deviceNode],
    );

    revalidateStaffPaths(tenantSlug);
    return {
      success: true,
      event: {
        staffId: matched.employeeId,
        staffName: matched.name,
        position: matched.position,
        action: 'check_out',
        time: timeStr,
        punctuality: 'On Time',
      },
    };
  } catch (err) {
    console.error('[recordStaffAttendanceEvent]', err);
    return { success: false, error: 'Failed to record attendance event.' };
  }
}

export async function overrideStaffAttendanceRecord(
  tenantSlug: string,
  input: {
    staffId: string;
    staffName: string;
    department: string;
    date: string;
    checkInTime?: string;
    checkOutTime?: string;
    status: 'Present' | 'On Leave' | 'Absent' | 'Half Day';
    punctuality: 'Early' | 'On Time' | 'Late' | 'Excused';
    notes?: string;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  if (!DATE_RE.test(String(input.date || '').trim())) {
    return { success: false, error: 'Valid date (YYYY-MM-DD) is required.' };
  }
  const cleanStaffId = cleanStr(input.staffId, 80);
  const cleanStaffName = cleanStr(input.staffName, 160);
  if (!cleanStaffId || !cleanStaffName) {
    return { success: false, error: 'Valid staff ID and name are required.' };
  }

  const statusDb =
    input.status === 'Present'
      ? 'present'
      : input.status === 'On Leave'
        ? 'on_leave'
        : input.status === 'Half Day'
          ? 'half_day'
          : 'absent';

  const punctualityDb =
    input.punctuality === 'Early'
      ? 'early'
      : input.punctuality === 'Late'
        ? 'late'
        : input.punctuality === 'Excused'
          ? 'excused'
          : 'on_time';

  const parseClockToIso = (clockText?: string): string | null => {
    const clean = cleanStr(clockText, 30);
    if (!clean) return null;
    const match = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!match) return null;
    let h = Number(match[1]);
    const m = Number(match[2]);
    const ampm = match[3]?.toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    const dt = new Date(`${input.date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await pool.query(
      `INSERT INTO public.staff_attendance (
         tenant_id, staff_id, staff_name, department, date,
         check_in_time, check_out_time, status, punctuality, method, device_node, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'manual', 'HR Admin Override', $10)
       ON CONFLICT (tenant_id, staff_id, date) DO UPDATE SET
         check_in_time = EXCLUDED.check_in_time,
         check_out_time = EXCLUDED.check_out_time,
         status = EXCLUDED.status,
         punctuality = EXCLUDED.punctuality,
         device_node = 'HR Admin Override',
         notes = EXCLUDED.notes,
         updated_at = NOW()`,
      [
        tenantId,
        cleanStaffId,
        cleanStaffName,
        cleanStr(input.department, 120) ?? 'General',
        input.date.trim(),
        parseClockToIso(input.checkInTime),
        parseClockToIso(input.checkOutTime),
        statusDb,
        punctualityDb,
        cleanStr(input.notes, 1000),
      ],
    );
    revalidateStaffPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[overrideStaffAttendanceRecord]', err);
    return { success: false, error: 'Failed to save attendance override.' };
  }
}

export async function markRemainingStaffPresent(
  tenantSlug: string,
  date?: string,
): Promise<{ success: boolean; updated: number; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, updated: 0, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, updated: 0, error: 'School not found.' };

  const targetDate = cleanStr(date, 10) || new Date().toISOString().split('T')[0];
  const pool = getPgPool();
  if (!pool) return { success: false, updated: 0, error: 'Database unavailable.' };

  try {
    const workspace = await getStaffAttendanceWorkspace(tenantSlug, targetDate);
    if (!workspace.success) {
      return { success: false, updated: 0, error: workspace.error };
    }

    const nowIso = new Date().toISOString();
    let updated = 0;

    for (const rec of workspace.records) {
      if (rec.status === 'Absent' && !rec.checkIn) {
        await pool.query(
          `INSERT INTO public.staff_attendance (
             tenant_id, staff_id, staff_name, department, date,
             check_in_time, status, punctuality, method, device_node
           ) VALUES ($1, $2, $3, $4, $5, $6, 'present', 'on_time', 'manual', 'HR Bulk Mark')
           ON CONFLICT (tenant_id, staff_id, date) DO UPDATE SET
             check_in_time = COALESCE(public.staff_attendance.check_in_time, EXCLUDED.check_in_time),
             status = 'present',
             device_node = 'HR Bulk Mark',
             updated_at = NOW()`,
          [tenantId, rec.staffId, rec.name, rec.department, targetDate, nowIso],
        );
        updated += 1;
      }
    }

    revalidateStaffPaths(tenantSlug);
    return { success: true, updated };
  } catch (err) {
    console.error('[markRemainingStaffPresent]', err);
    return { success: false, updated: 0, error: 'Failed to bulk mark attendance.' };
  }
}

export async function getSelfCheckInStatus(
  tenantSlug: string,
): Promise<{
  staffName: string;
  staffId: string;
  checkedIn: boolean;
  checkInTime: string | null;
  checkOutTime: string | null;
}> {
  const auth = await authorizeStaffRead(tenantSlug);
  const fallback = {
    staffName: 'Staff Member',
    staffId: 'EMP-SELF',
    checkedIn: false,
    checkInTime: null,
    checkOutTime: null,
  };
  if (!auth.ok || !auth.target.tenantId) return fallback;

  const pool = getPgPool();
  if (!pool) return fallback;

  const today = new Date().toISOString().split('T')[0];

  try {
    const profileRes = await pool.query(
      `SELECT full_name, staff_id FROM public.profiles WHERE id = $1 LIMIT 1`,
      [auth.user.id],
    );
    const profile = profileRes.rows[0] as { full_name?: string; staff_id?: string } | undefined;
    const staffName = profile?.full_name?.trim() || 'Staff Member';
    const staffId = profile?.staff_id?.trim() || `USR-${auth.user.id.slice(0, 6).toUpperCase()}`;

    const attRes = await pool.query(
      `SELECT check_in_time, check_out_time
         FROM public.staff_attendance
        WHERE tenant_id = $1 AND staff_id = $2 AND date = $3
        LIMIT 1`,
      [auth.target.tenantId, staffId, today],
    );
    const row = attRes.rows[0] as { check_in_time: string | null; check_out_time: string | null } | undefined;

    return {
      staffName,
      staffId,
      checkedIn: Boolean(row?.check_in_time),
      checkInTime: formatIsoToTime(row?.check_in_time ?? null),
      checkOutTime: formatIsoToTime(row?.check_out_time ?? null),
    };
  } catch {
    return fallback;
  }
}

export async function performSelfCheckInOut(
  tenantSlug: string,
  action: 'clock_in' | 'clock_out',
  method: 'geofence' | 'qr_scan',
): Promise<{ success: boolean; time?: string; error?: string }> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok || !auth.target.tenantId) return { success: false, error: 'Unauthorized' };
  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  const today = new Date().toISOString().split('T')[0];
  const now = new Date();
  const nowIso = now.toISOString();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });

  try {
    const profileRes = await pool.query(
      `SELECT full_name, staff_id, department FROM public.profiles WHERE id = $1 LIMIT 1`,
      [auth.user.id],
    );
    const profile = profileRes.rows[0] as
      | { full_name?: string; staff_id?: string; department?: string }
      | undefined;
    const staffName = profile?.full_name?.trim() || 'Staff Member';
    const staffId = profile?.staff_id?.trim() || `USR-${auth.user.id.slice(0, 6).toUpperCase()}`;
    const department = profile?.department?.trim() || 'General';

    if (action === 'clock_in') {
      const hour = now.getHours();
      const mins = now.getMinutes();
      const isLate = hour > 8 || (hour === 8 && mins > 0);
      await pool.query(
        `INSERT INTO public.staff_attendance (
           tenant_id, staff_id, staff_name, department, date,
           check_in_time, status, punctuality, late_minutes, method, device_node
         ) VALUES ($1, $2, $3, $4, $5, $6, 'present', $7, $8, $9, 'Mobile Self Check-In')
         ON CONFLICT (tenant_id, staff_id, date) DO UPDATE SET
           check_in_time = COALESCE(public.staff_attendance.check_in_time, EXCLUDED.check_in_time),
           status = 'present',
           method = EXCLUDED.method,
           device_node = 'Mobile Self Check-In',
           updated_at = NOW()`,
        [
          auth.target.tenantId,
          staffId,
          staffName,
          department,
          today,
          nowIso,
          isLate ? 'late' : 'on_time',
          isLate ? (hour - 8) * 60 + mins : 0,
          method,
        ],
      );
    } else {
      await pool.query(
        `UPDATE public.staff_attendance
            SET check_out_time = $4, updated_at = NOW()
          WHERE tenant_id = $1 AND staff_id = $2 AND date = $3`,
        [auth.target.tenantId, staffId, today, nowIso],
      );
    }

    revalidateStaffPaths(tenantSlug);
    return { success: true, time: timeStr };
  } catch (err) {
    console.error('[performSelfCheckInOut]', err);
    return { success: false, error: 'Failed to record self check-in.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 5. Payroll, Performance, Training & Leave Creation
// ─────────────────────────────────────────────────────────────

export interface PayrollProfileRow {
  staffId: string;
  employeeId: string;
  name: string;
  dept: string;
  scale: string;
  payrollNo: string;
  baseSalary: string;
  bank: string;
  status: string;
}

export async function getStaffPayrollWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; rows: PayrollProfileRow[]; staffOptions: Array<{ id: string; name: string }>; error?: string }> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, rows: [], staffOptions: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, rows: [], staffOptions: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, rows: [], staffOptions: [], error: 'Database unavailable.' };

  try {
    const [directory, payrollRes] = await Promise.all([
      loadUnifiedStaff(pool, tenantId),
      pool.query(
        `SELECT metadata
           FROM public.approval_requests
          WHERE tenant_id = $1 AND type = 'staff_payroll_profile'
          ORDER BY created_at DESC`,
        [tenantId],
      ).catch(() => ({ rows: [] })),
    ]);

    const payrollByStaff = new Map<string, Record<string, unknown>>();
    for (const r of payrollRes.rows as Array<{ metadata: Record<string, unknown> | null }>) {
      const m = parseMeta(r.metadata);
      const sid = typeof m.staff_id === 'string' ? m.staff_id : null;
      if (sid && !payrollByStaff.has(sid)) payrollByStaff.set(sid, m);
    }

    const rows: PayrollProfileRow[] = directory.staff.map((emp) => {
      const p = payrollByStaff.get(emp.id) ?? {};
      return {
        staffId: emp.id,
        employeeId: emp.employeeId,
        name: emp.name,
        dept: emp.department,
        scale: cleanStr(p.scale, 80) ?? 'Unassigned',
        payrollNo: cleanStr(p.payroll_no, 60) ?? `PAY-${emp.employeeId.replace(/^EMP-|^ADM-/, '')}`,
        baseSalary: cleanStr(p.base_salary, 40) ?? 'Not configured',
        bank: cleanStr(p.bank, 100) ?? 'Pending Setup',
        status: emp.status,
      };
    });

    return {
      success: true,
      rows,
      staffOptions: directory.staff.map((s) => ({ id: s.id, name: `${s.name} (${s.employeeId})` })),
    };
  } catch (err) {
    console.error('[getStaffPayrollWorkspace]', err);
    return { success: false, rows: [], staffOptions: [], error: 'Failed to load payroll profiles.' };
  }
}

export async function upsertStaffPayrollProfile(
  tenantSlug: string,
  input: { staffId: string; scale: string; payrollNo: string; baseSalary: string; bank: string },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(input.staffId)) return { success: false, error: 'Valid staff member is required.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const directory = await loadUnifiedStaff(pool, tenantId);
    const staff = directory.staff.find((s) => s.id === input.staffId);
    if (!staff) {
      return { success: false, error: 'Selected staff member was not found for this school.' };
    }

    await pool.query(
      `INSERT INTO public.approval_requests (
         tenant_id, title, type, status, requester_id, metadata
       ) VALUES ($1, $2, 'staff_payroll_profile', 'approved', $3, $4::jsonb)`,
      [
        tenantId,
        `Payroll scale - ${staff.name}`,
        auth.user.id,
        JSON.stringify({
          staff_id: input.staffId,
          scale: cleanStr(input.scale, 80) ?? 'Standard',
          payroll_no: cleanStr(input.payrollNo, 60) ?? '',
          base_salary: cleanStr(input.baseSalary, 40) ?? '',
          bank: cleanStr(input.bank, 100) ?? '',
        }),
      ],
    );
    revalidateStaffPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[upsertStaffPayrollProfile]', err);
    return { success: false, error: 'Failed to save payroll profile.' };
  }
}

export interface StaffAppraisalRow {
  id: string;
  staffId: string;
  name: string;
  position: string;
  dept: string;
  score: number;
  rating: string;
  cycle: string;
  reviewer: string;
  date: string;
  feedback: string;
}

export async function getStaffAppraisalsWorkspace(
  tenantSlug: string,
): Promise<{
  success: boolean;
  appraisals: StaffAppraisalRow[];
  avgScore: number;
  staffOptions: Array<{ id: string; name: string; position: string; dept: string }>;
  error?: string;
}> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) {
    return { success: false, appraisals: [], avgScore: 0, staffOptions: [], error: auth.error };
  }
  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return { success: false, appraisals: [], avgScore: 0, staffOptions: [], error: 'School not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, appraisals: [], avgScore: 0, staffOptions: [], error: 'Database unavailable.' };
  }

  try {
    const [directory, res] = await Promise.all([
      loadUnifiedStaff(pool, tenantId),
      pool.query(
        `SELECT id, title, description, requester_name, created_at, metadata
           FROM public.approval_requests
          WHERE tenant_id = $1 AND type = 'staff_appraisal'
          ORDER BY created_at DESC`,
        [tenantId],
      ).catch(() => ({ rows: [] })),
    ]);

    const staffById = new Map(directory.staff.map((s) => [s.id, s]));

    const appraisals: StaffAppraisalRow[] = (
      res.rows as Array<{
        id: string;
        title: string;
        description: string | null;
        requester_name: string | null;
        created_at: string;
        metadata: Record<string, unknown> | null;
      }>
    ).map((r) => {
      const m = parseMeta(r.metadata);
      const staff = typeof m.staff_id === 'string' ? staffById.get(m.staff_id) : undefined;
      const score = Number(m.score ?? 0);
      return {
        id: r.id,
        staffId: typeof m.staff_id === 'string' ? m.staff_id : '',
        name: staff?.name ?? cleanStr(m.staff_name, 120) ?? r.title,
        position: staff?.position ?? cleanStr(m.position, 100) ?? 'Staff Member',
        dept: staff?.department ?? cleanStr(m.dept, 80) ?? 'General',
        score,
        rating: cleanStr(m.rating, 80) ?? 'Meets Expectations',
        cycle: cleanStr(m.cycle, 80) ?? 'Annual Evaluation',
        reviewer: cleanStr(m.reviewer, 100) ?? r.requester_name ?? 'Admin Reviewer',
        date: cleanStr(m.review_date, 40) ?? new Date(r.created_at).toLocaleDateString(),
        feedback: r.description ?? '',
      };
    });

    const avgScore =
      appraisals.length > 0
        ? Math.round((appraisals.reduce((s, a) => s + a.score, 0) / appraisals.length) * 10) / 10
        : 0;

    return {
      success: true,
      appraisals,
      avgScore,
      staffOptions: directory.staff.map((s) => ({
        id: s.id,
        name: s.name,
        position: s.position,
        dept: s.department,
      })),
    };
  } catch (err) {
    console.error('[getStaffAppraisalsWorkspace]', err);
    return { success: false, appraisals: [], avgScore: 0, staffOptions: [], error: 'Failed to load appraisals.' };
  }
}

export async function createStaffAppraisal(
  tenantSlug: string,
  input: {
    staffId: string;
    score: number;
    rating: string;
    cycle: string;
    feedback: string;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(input.staffId)) return { success: false, error: 'Please select a staff member.' };

  const score = Math.max(0, Math.min(100, Math.round(Number(input.score) || 0)));
  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const directory = await loadUnifiedStaff(pool, tenantId);
    const staff = directory.staff.find((s) => s.id === input.staffId);
    if (!staff) return { success: false, error: 'Selected staff member was not found.' };

    const reviewerRes = await pool.query(
      `SELECT full_name FROM public.profiles WHERE id = $1 LIMIT 1`,
      [auth.user.id],
    );
    const reviewerName =
      (reviewerRes.rows[0] as { full_name?: string } | undefined)?.full_name ?? 'Administrator';

    await pool.query(
      `INSERT INTO public.approval_requests (
         tenant_id, title, description, type, status, requester_id, requester_name, metadata
       ) VALUES ($1, $2, $3, 'staff_appraisal', 'approved', $4, $5, $6::jsonb)`,
      [
        tenantId,
        `Evaluation - ${staff.name}`,
        cleanStr(input.feedback, 1000) ?? '',
        auth.user.id,
        reviewerName,
        JSON.stringify({
          staff_id: staff.id,
          staff_name: staff.name,
          position: staff.position,
          dept: staff.department,
          score,
          rating: cleanStr(input.rating, 80) ?? 'Exceeds Expectations',
          cycle: cleanStr(input.cycle, 80) ?? 'Annual 2025/2026',
          reviewer: reviewerName,
          review_date: new Date().toLocaleDateString(),
        }),
      ],
    );
    revalidateStaffPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[createStaffAppraisal]', err);
    return { success: false, error: 'Failed to save appraisal.' };
  }
}

export interface StaffTrainingRow {
  id: string;
  title: string;
  date: string;
  host: string;
  status: 'Upcoming' | 'Completed';
  attendeesCount: number;
  enrolledUserIds: string[];
  location: string;
}

export async function getStaffTrainingsWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; trainings: StaffTrainingRow[]; currentUserId: string; error?: string }> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, trainings: [], currentUserId: '', error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, trainings: [], currentUserId: '', error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, trainings: [], currentUserId: '', error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT id, title, status, created_at, metadata
         FROM public.approval_requests
        WHERE tenant_id = $1 AND type = 'staff_training'
        ORDER BY created_at DESC`,
      [tenantId],
    ).catch(() => ({ rows: [] }));

    const trainings: StaffTrainingRow[] = (
      res.rows as Array<{
        id: string;
        title: string;
        status: string;
        created_at: string;
        metadata: Record<string, unknown> | null;
      }>
    ).map((r) => {
      const m = parseMeta(r.metadata);
      const enrolled = Array.isArray(m.enrolled_ids) ? m.enrolled_ids.map(String) : [];
      const expected = Number(m.expected_attendees ?? enrolled.length);
      return {
        id: r.id,
        title: r.title,
        date: cleanStr(m.session_date, 40) ?? new Date(r.created_at).toLocaleDateString(),
        host: cleanStr(m.host, 120) ?? 'Internal Faculty Training',
        status: m.session_status === 'Completed' ? 'Completed' : 'Upcoming',
        attendeesCount: Math.max(expected, enrolled.length),
        enrolledUserIds: enrolled,
        location: cleanStr(m.location, 120) ?? 'Main Campus',
      };
    });

    return { success: true, trainings, currentUserId: auth.user.id };
  } catch (err) {
    console.error('[getStaffTrainingsWorkspace]', err);
    return { success: false, trainings: [], currentUserId: '', error: 'Failed to load training sessions.' };
  }
}

export async function createStaffTrainingSession(
  tenantSlug: string,
  input: { title: string; date: string; host: string; location: string; expectedAttendees: number },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const title = cleanStr(input.title, 160);
  if (!title) return { success: false, error: 'Workshop title is required.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    await pool.query(
      `INSERT INTO public.approval_requests (
         tenant_id, title, type, status, requester_id, metadata
       ) VALUES ($1, $2, 'staff_training', 'approved', $3, $4::jsonb)`,
      [
        tenantId,
        title,
        auth.user.id,
        JSON.stringify({
          session_date: cleanStr(input.date, 40) ?? new Date().toISOString().split('T')[0],
          host: cleanStr(input.host, 120) ?? 'School Administration',
          location: cleanStr(input.location, 120) ?? 'Conference Hall',
          expected_attendees: Math.max(1, Math.round(Number(input.expectedAttendees) || 10)),
          session_status: 'Upcoming',
          enrolled_ids: [],
        }),
      ],
    );
    revalidateStaffPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[createStaffTrainingSession]', err);
    return { success: false, error: 'Failed to schedule training workshop.' };
  }
}

export async function enrollInStaffTraining(
  tenantSlug: string,
  trainingId: string,
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(trainingId)) return { success: false, error: 'Invalid training session.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT metadata FROM public.approval_requests WHERE id = $1 AND tenant_id = $2 AND type = 'staff_training' LIMIT 1`,
      [trainingId, tenantId],
    );
    if (res.rows.length === 0) return { success: false, error: 'Training session not found.' };

    const meta = parseMeta((res.rows[0] as { metadata: Record<string, unknown> | null }).metadata);
    const enrolled = Array.isArray(meta.enrolled_ids) ? meta.enrolled_ids.map(String) : [];
    if (!enrolled.includes(auth.user.id)) {
      enrolled.push(auth.user.id);
    }
    meta.enrolled_ids = enrolled;

    await pool.query(
      `UPDATE public.approval_requests SET metadata = $1::jsonb, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`,
      [JSON.stringify(meta), trainingId, tenantId],
    );
    revalidateStaffPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[enrollInStaffTraining]', err);
    return { success: false, error: 'Failed to enroll in training session.' };
  }
}

export async function updateStaffTrainingStatus(
  tenantSlug: string,
  trainingId: string,
  status: 'Upcoming' | 'Completed',
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(trainingId)) return { success: false, error: 'Invalid training session.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const res = await pool.query(
      `SELECT metadata FROM public.approval_requests WHERE id = $1 AND tenant_id = $2 AND type = 'staff_training' LIMIT 1`,
      [trainingId, tenantId],
    );
    if (res.rows.length === 0) return { success: false, error: 'Training session not found.' };

    const meta = parseMeta((res.rows[0] as { metadata: Record<string, unknown> | null }).metadata);
    meta.session_status = status === 'Completed' ? 'Completed' : 'Upcoming';

    await pool.query(
      `UPDATE public.approval_requests SET metadata = $1::jsonb, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`,
      [JSON.stringify(meta), trainingId, tenantId],
    );
    revalidateStaffPaths(tenantSlug);
    return { success: true };
  } catch (err) {
    console.error('[updateStaffTrainingStatus]', err);
    return { success: false, error: 'Failed to update training session status.' };
  }
}

export async function submitLeaveRequest(
  tenantSlug: string,
  input: { staffId?: string; staffName: string; leaveType: string; startDate: string; endDate: string; reason: string },
): Promise<{ success: boolean; id?: string; staffRole?: string; staffDept?: string; requesterName?: string; error?: string }> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };

  const leaveType = cleanStr(input.leaveType, 60);
  const startDate = cleanStr(input.startDate, 20);
  const endDate = cleanStr(input.endDate, 20);
  const reason = cleanStr(input.reason, 1000);
  if (!leaveType || !startDate || !endDate || !reason) {
    return { success: false, error: 'Leave type, start/end dates, and reason are required.' };
  }
  if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate) || endDate < startDate) {
    return { success: false, error: 'Please provide a valid date range (end date must be on or after start date).' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const [profileRes, directory] = await Promise.all([
      pool.query(`SELECT full_name FROM public.profiles WHERE id = $1 LIMIT 1`, [auth.user.id]),
      loadUnifiedStaff(pool, tenantId),
    ]);

    const cleanInputId = input.staffId && UUID_RE.test(input.staffId) ? input.staffId : null;
    const cleanInputName = cleanStr(input.staffName, 120);
    const matchedStaff =
      (cleanInputId ? directory.staff.find((s) => s.id === cleanInputId) : undefined) ??
      (cleanInputName
        ? directory.staff.find((s) => s.name.toLowerCase() === cleanInputName.toLowerCase())
        : undefined);

    const requesterName =
      matchedStaff?.name ??
      cleanInputName ??
      (profileRes.rows[0] as { full_name?: string } | undefined)?.full_name ??
      'Staff Member';
    const staffRole = matchedStaff?.position ?? 'Staff Member';
    const staffDept = matchedStaff?.department ?? 'General';

    const inserted = await pool.query(
      `INSERT INTO public.approval_requests (
         tenant_id, title, description, type, priority, status, requester_id, requester_name, metadata
       ) VALUES ($1, $2, $3, 'leave', 'medium', 'pending', $4, $5, $6::jsonb)
       RETURNING id`,
      [
        tenantId,
        leaveType,
        reason,
        auth.user.id,
        requesterName,
        JSON.stringify({
          staff_id: matchedStaff?.id ?? null,
          staff_record_id: matchedStaff?.id ?? null,
          staff_name: requesterName,
          role: staffRole,
          department: staffDept,
          leave_type: leaveType,
          start_date: startDate,
          end_date: endDate,
          date_range: `${startDate} to ${endDate}`,
          reason,
        }),
      ],
    );
    const createdId = String((inserted.rows[0] as { id: string }).id);
    revalidateStaffPaths(tenantSlug);
    return { success: true, id: createdId, staffRole, staffDept, requesterName };
  } catch (err) {
    console.error('[submitLeaveRequest]', err);
    return { success: false, error: 'Failed to submit leave application.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 6. Bulk Operations & Workforce Reports
// ─────────────────────────────────────────────────────────────

export async function bulkImportStaff(
  tenantSlug: string,
  rows: Array<{
    fullName: string;
    email?: string;
    phone?: string;
    position?: string;
    department?: string;
    category?: 'teaching' | 'support';
  }>,
): Promise<{ success: boolean; imported: number; skipped: number; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, imported: 0, skipped: 0, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, imported: 0, skipped: 0, error: 'School not found.' };

  if (!Array.isArray(rows) || rows.length === 0) {
    return { success: false, imported: 0, skipped: 0, error: 'No rows provided to import.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, imported: 0, skipped: 0, error: 'Database unavailable.' };

  let imported = 0;
  let skipped = 0;

  try {
    const deptsRes = await pool.query(
      `SELECT id, name FROM public.departments WHERE tenant_id = $1`,
      [tenantId],
    );
    const deptByName = new Map<string, string>();
    for (const d of deptsRes.rows as Array<{ id: string; name: string }>) {
      deptByName.set(d.name.toLowerCase().trim(), d.id);
    }

    for (const raw of rows.slice(0, 500)) {
      const fullName = cleanStr(raw.fullName, 140);
      if (!fullName) {
        skipped += 1;
        continue;
      }
      const parts = fullName.split(/\s+/);
      const firstName = parts[0];
      const lastName = parts.slice(1).join(' ') || 'Staff';
      const email = cleanStr(raw.email, 160)?.toLowerCase() ?? null;
      const phone = cleanStr(raw.phone, 40);
      const position = cleanStr(raw.position, 100) ?? 'Faculty Member';
      const deptName = cleanStr(raw.department, 80);
      const deptId = deptName ? deptByName.get(deptName.toLowerCase()) ?? null : null;
      const specialization =
        raw.category === 'support' ? `Support: ${position}` : position;

      if (email) {
        const dup = await pool.query(
          `SELECT id FROM public.teachers WHERE tenant_id = $1 AND LOWER(email) = $2 LIMIT 1`,
          [tenantId, email],
        );
        if (dup.rows.length > 0) {
          skipped += 1;
          continue;
        }
      }

      const empId = `EMP-${crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
      await pool.query(
        `INSERT INTO public.teachers (
           tenant_id, employee_id, first_name, last_name, email, phone, department_id, specialization, is_active
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
        [tenantId, empId, firstName, lastName, email, phone, deptId, specialization],
      );
      imported += 1;
    }

    revalidateStaffPaths(tenantSlug);
    return { success: true, imported, skipped };
  } catch (err) {
    console.error('[bulkImportStaff]', err);
    return { success: false, imported, skipped, error: 'Bulk import failed.' };
  }
}

export interface StaffReportsWorkspace {
  totalActiveStaff: number;
  qualifiedCount: number;
  qualificationRate: number;
  retentionRate: number;
  punctualityRate: number;
  byDepartment: Array<{ label: string; count: number; pct: number }>;
  byQualification: Array<{ label: string; count: number; pct: number }>;
  attendanceTrend: Array<{ label: string; rate: number }>;
}

export async function getStaffReportsWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; data: StaffReportsWorkspace; error?: string }> {
  const empty: StaffReportsWorkspace = {
    totalActiveStaff: 0,
    qualifiedCount: 0,
    qualificationRate: 0,
    retentionRate: 0,
    punctualityRate: 0,
    byDepartment: [],
    byQualification: [],
    attendanceTrend: [],
  };

  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, data: empty, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: empty, error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: empty, error: 'Database unavailable.' };

  try {
    const [directory, trendRes] = await Promise.all([
      loadUnifiedStaff(pool, tenantId),
      pool.query(
        `SELECT date::text AS date_str,
                COUNT(*)::int AS total_cnt,
                COUNT(*) FILTER (WHERE status = 'present')::int AS present_cnt,
                COUNT(*) FILTER (WHERE punctuality IN ('early', 'on_time'))::int AS on_time_cnt
           FROM public.staff_attendance
          WHERE tenant_id = $1
            AND date >= CURRENT_DATE - INTERVAL '6 days'
          GROUP BY date
          ORDER BY date ASC`,
        [tenantId],
      ).catch(() => ({ rows: [] })),
    ]);

    const staff = directory.staff;
    const total = staff.length;
    const active = staff.filter((s) => s.status !== 'Inactive').length;

    const deptCounts = new Map<string, number>();
    const qualCounts = new Map<string, number>();
    let qualified = 0;

    for (const emp of staff) {
      deptCounts.set(emp.department, (deptCounts.get(emp.department) ?? 0) + 1);
      const qRaw = (emp.qualification ?? '').toLowerCase();
      let tier = 'Unspecified';
      if (qRaw.includes('phd') || qRaw.includes('doctor')) tier = 'Doctorate';
      else if (qRaw.includes('msc') || qRaw.includes('master') || qRaw.includes('m.')) tier = 'Masters';
      else if (qRaw.includes('bsc') || qRaw.includes('b.ed') || qRaw.includes('bachelor')) tier = 'Bachelors';
      else if (qRaw.includes('diploma') || qRaw.includes('cert')) tier = 'Diploma / Cert';
      qualCounts.set(tier, (qualCounts.get(tier) ?? 0) + 1);
      if (tier !== 'Unspecified') qualified += 1;
    }

    const maxDept = Math.max(1, ...Array.from(deptCounts.values()));
    const byDepartment = Array.from(deptCounts.entries()).map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / maxDept) * 100),
    }));

    const maxQual = Math.max(1, ...Array.from(qualCounts.values()));
    const byQualification = Array.from(qualCounts.entries()).map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / maxQual) * 100),
    }));

    let sumTotal = 0;
    let sumOnTime = 0;
    const attendanceTrend = (
      trendRes.rows as Array<{ date_str: string; total_cnt: number; present_cnt: number; on_time_cnt: number }>
    ).map((r) => {
      const denom = Math.max(r.total_cnt, active, 1);
      sumTotal += r.total_cnt;
      sumOnTime += r.on_time_cnt;
      return {
        label: new Date(`${r.date_str}T00:00:00`).toLocaleDateString([], { weekday: 'short' }),
        rate: Math.min(100, Math.round((r.present_cnt / denom) * 1000) / 10),
      };
    });

    return {
      success: true,
      data: {
        totalActiveStaff: active,
        qualifiedCount: qualified,
        qualificationRate: total > 0 ? Math.round((qualified / total) * 100) : 0,
        retentionRate: total > 0 ? Math.round((active / total) * 1000) / 10 : 0,
        punctualityRate: sumTotal > 0 ? Math.round((sumOnTime / sumTotal) * 1000) / 10 : 0,
        byDepartment,
        byQualification,
        attendanceTrend,
      },
    };
  } catch (err) {
    console.error('[getStaffReportsWorkspace]', err);
    return { success: false, data: empty, error: 'Failed to compute workforce reports.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 7. Employee 360 Dossier
// ─────────────────────────────────────────────────────────────

export interface EmployeeDossierData {
  id: string;
  source: 'teacher' | 'profile';
  firstName: string;
  lastName: string;
  avatarInitials: string;
  employeeId: string;
  email: string;
  phone: string;
  gender: string;
  position: string;
  department: string;
  category: 'teaching' | 'support';
  status: 'Active' | 'On Leave' | 'Inactive';
  employmentType: string;
  qualification: string;
  dateOfJoining: string | null;
  shift: string;
  zone: string;
  payroll: {
    scale: string;
    payrollNo: string;
    baseSalary: string;
    bank: string;
  };
  subjects: string[];
  classes: string[];
  attendanceRate: number;
  presentDays: number;
  lateArrivals: number;
  attendanceLogs: Array<{
    date: string;
    checkIn: string | null;
    checkOut: string | null;
    status: string;
    punctuality: string;
    device: string;
  }>;
  leaveRequests: Array<{
    id: string;
    type: string;
    dates: string;
    status: string;
    reason: string;
  }>;
  appraisals: StaffAppraisalRow[];
  documents: Array<{
    id: string;
    title: string;
    category: string;
    status: string;
    date: string;
    fileName: string | null;
  }>;
}

export async function getEmployeeDossier(
  tenantSlug: string,
  staffUuid: string,
): Promise<{ success: boolean; data: EmployeeDossierData | null; error?: string }> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, data: null, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, data: null, error: 'School not found.' };
  if (!UUID_RE.test(staffUuid)) return { success: false, data: null, error: 'Invalid employee ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, data: null, error: 'Database unavailable.' };

  try {
    const directory = await loadUnifiedStaff(pool, tenantId);
    const emp = directory.staff.find((s) => s.id === staffUuid);
    if (!emp) return { success: false, data: null, error: 'Employee not found.' };

    const [attRes, reqRes, docRes, teacherGenderRes] = await Promise.all([
      pool.query(
        `SELECT date::text AS date_str, check_in_time, check_out_time, status, punctuality, device_node
           FROM public.staff_attendance
          WHERE tenant_id = $1 AND staff_id = $2
          ORDER BY date DESC
          LIMIT 30`,
        [tenantId, emp.employeeId],
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, type, title, description, status, requester_id, requester_name, created_at, metadata
           FROM public.approval_requests
          WHERE tenant_id = $1
            AND type IN ('leave', 'staff_payroll_profile', 'staff_appraisal')
          ORDER BY created_at DESC`,
        [tenantId],
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT id, title, category, status, file_name, created_at
           FROM public.school_documents
          WHERE tenant_id = $1 AND teacher_id = $2
          ORDER BY created_at DESC`,
        [tenantId, emp.id],
      ).catch(() => ({ rows: [] })),
      emp.source === 'teacher'
        ? pool.query(`SELECT gender FROM public.teachers WHERE id = $1 AND tenant_id = $2 LIMIT 1`, [emp.id, tenantId])
        : Promise.resolve({ rows: [] }),
    ]);

    const attendanceLogs = (
      attRes.rows as Array<{
        date_str: string;
        check_in_time: string | null;
        check_out_time: string | null;
        status: string;
        punctuality: string;
        device_node: string | null;
      }>
    ).map((r) => ({
      date: r.date_str,
      checkIn: formatIsoToTime(r.check_in_time),
      checkOut: formatIsoToTime(r.check_out_time),
      status: mapAttendanceStatus(r.status),
      punctuality: mapPunctuality(r.punctuality),
      device: r.device_node ?? 'Web Kiosk',
    }));

    const presentDays = attendanceLogs.filter((l) => l.status === 'Present').length;
    const lateArrivals = attendanceLogs.filter((l) => l.punctuality === 'Late').length;
    const attendanceRate =
      attendanceLogs.length > 0 ? Math.round((presentDays / attendanceLogs.length) * 1000) / 10 : 0;

    let payroll = {
      scale: 'Unassigned',
      payrollNo: `PAY-${emp.employeeId.replace(/^EMP-|^ADM-/, '')}`,
      baseSalary: 'Not configured',
      bank: 'Pending Setup',
    };
    let hasPayroll = false;

    const leaveRequests: EmployeeDossierData['leaveRequests'] = [];
    const appraisals: StaffAppraisalRow[] = [];

    for (const r of reqRes.rows as Array<{
      id: string;
      type: string;
      title: string;
      description: string | null;
      status: string;
      requester_id: string | null;
      requester_name: string | null;
      created_at: string;
      metadata: Record<string, unknown> | null;
    }>) {
      const m = parseMeta(r.metadata);
      const matchesStaff =
        m.staff_id === emp.id ||
        m.staff_record_id === emp.id ||
        (r.type === 'leave' &&
          (r.requester_id === emp.id ||
            (typeof m.staff_name === 'string' &&
              m.staff_name.toLowerCase() === emp.name.toLowerCase()) ||
            (typeof r.requester_name === 'string' &&
              r.requester_name.toLowerCase() === emp.name.toLowerCase())));

      if (r.type === 'staff_payroll_profile' && !hasPayroll && m.staff_id === emp.id) {
        hasPayroll = true;
        payroll = {
          scale: cleanStr(m.scale, 80) ?? 'Unassigned',
          payrollNo: cleanStr(m.payroll_no, 60) ?? payroll.payrollNo,
          baseSalary: cleanStr(m.base_salary, 40) ?? 'Not configured',
          bank: cleanStr(m.bank, 100) ?? 'Pending Setup',
        };
      } else if (r.type === 'staff_appraisal' && m.staff_id === emp.id) {
        appraisals.push({
          id: r.id,
          staffId: emp.id,
          name: emp.name,
          position: emp.position,
          dept: emp.department,
          score: Number(m.score ?? 0),
          rating: cleanStr(m.rating, 80) ?? 'Meets Expectations',
          cycle: cleanStr(m.cycle, 80) ?? 'Annual Evaluation',
          reviewer: cleanStr(m.reviewer, 100) ?? 'Administrator',
          date: cleanStr(m.review_date, 40) ?? new Date(r.created_at).toLocaleDateString(),
          feedback: r.description ?? '',
        });
      } else if (r.type === 'leave' && matchesStaff) {
        leaveRequests.push({
          id: r.id,
          type: cleanStr(m.leave_type, 60) ?? r.title,
          dates: cleanStr(m.date_range, 80) ?? 'Pending',
          status: r.status,
          reason: r.description ?? '',
        });
      }
    }

    const documents = (
      docRes.rows as Array<{
        id: string;
        title: string;
        category: string;
        status: string;
        file_name: string | null;
        created_at: string;
      }>
    ).map((d) => ({
      id: d.id,
      title: d.title,
      category: d.category,
      status: d.status,
      fileName: d.file_name,
      date: new Date(d.created_at).toLocaleDateString(),
    }));

    const genderVal =
      (teacherGenderRes.rows[0] as { gender?: string | null } | undefined)?.gender ?? 'Not specified';

    return {
      success: true,
      data: {
        id: emp.id,
        source: emp.source,
        firstName: emp.firstName,
        lastName: emp.lastName,
        avatarInitials: emp.avatarInitials,
        employeeId: emp.employeeId,
        email: emp.email,
        phone: emp.phone,
        gender: genderVal,
        position: emp.position,
        department: emp.department,
        category: emp.category,
        status: emp.status,
        employmentType: emp.employmentType,
        qualification: emp.qualification ?? 'Not recorded',
        dateOfJoining: emp.dateOfJoining,
        shift: emp.shift ?? '08:00 AM – 04:30 PM',
        zone: emp.zone ?? 'Main Campus',
        payroll,
        subjects: emp.subjects,
        classes: emp.classes,
        attendanceRate,
        presentDays,
        lateArrivals,
        attendanceLogs,
        leaveRequests,
        appraisals,
        documents,
      },
    };
  } catch (err) {
    console.error('[getEmployeeDossier]', err);
    return { success: false, data: null, error: 'Failed to load employee dossier.' };
  }
}

export async function updateEmployeeDossier(
  tenantSlug: string,
  staffUuid: string,
  input: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    position: string;
    qualification: string;
    scale: string;
    baseSalary: string;
    bank: string;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await authorizeStaffManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, error: 'School not found.' };
  if (!UUID_RE.test(staffUuid)) return { success: false, error: 'Invalid employee ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database unavailable.' };

  try {
    const [tRes, pRes, extRes, payRes] = await Promise.all([
      pool.query(
        `SELECT id, employee_id, specialization FROM public.teachers WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [staffUuid, tenantId],
      ),
      pool.query(
        `SELECT id, staff_id FROM public.profiles WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [staffUuid, tenantId],
      ),
      pool.query(
        `SELECT metadata FROM public.approval_requests
          WHERE tenant_id = $1 AND type = 'staff_profile_ext' AND metadata->>'staff_id' = $2
          ORDER BY created_at DESC LIMIT 1`,
        [tenantId, staffUuid],
      ).catch(() => ({ rows: [] })),
      pool.query(
        `SELECT metadata FROM public.approval_requests
          WHERE tenant_id = $1 AND type = 'staff_payroll_profile' AND metadata->>'staff_id' = $2
          ORDER BY created_at DESC LIMIT 1`,
        [tenantId, staffUuid],
      ).catch(() => ({ rows: [] })),
    ]);

    if (tRes.rows.length === 0 && pRes.rows.length === 0) {
      return { success: false, error: 'Employee not found for this school.' };
    }

    const prevExt = parseMeta((extRes.rows[0] as { metadata?: Record<string, unknown> | null } | undefined)?.metadata);
    const prevPay = parseMeta((payRes.rows[0] as { metadata?: Record<string, unknown> | null } | undefined)?.metadata);
    const cleanPosition = cleanStr(input.position, 120) ?? 'Staff Member';
    const cleanQual = cleanStr(input.qualification, 160);

    if (tRes.rows.length > 0) {
      const tRow = tRes.rows[0] as { employee_id: string | null; specialization: string | null };
      const isSupport =
        prevExt.category === 'support' ||
        String(tRow.specialization ?? '').toLowerCase().startsWith('support:');
      const savedSpec = isSupport ? `Support: ${cleanPosition}` : cleanPosition;

      await pool.query(
        `UPDATE public.teachers
            SET first_name = $1,
                last_name = $2,
                email = $3,
                phone = $4,
                qualification = $5,
                specialization = $6,
                updated_at = NOW()
          WHERE id = $7 AND tenant_id = $8`,
        [
          cleanStr(input.firstName, 80) ?? 'Staff',
          cleanStr(input.lastName, 80) ?? 'Member',
          cleanStr(input.email, 160)?.toLowerCase() ?? null,
          cleanStr(input.phone, 40),
          cleanQual,
          savedSpec,
          staffUuid,
          tenantId,
        ],
      );
    } else {
      await pool.query(
        `UPDATE public.profiles
            SET full_name = $1,
                phone = $2,
                job_title = $3,
                updated_at = NOW()
          WHERE id = $4 AND tenant_id = $5`,
        [
          `${cleanStr(input.firstName, 80) ?? ''} ${cleanStr(input.lastName, 80) ?? ''}`.trim() || 'Staff Member',
          cleanStr(input.phone, 40),
          cleanPosition,
          staffUuid,
          tenantId,
        ],
      );
    }

    await pool.query(
      `INSERT INTO public.approval_requests (
         tenant_id, title, type, status, requester_id, metadata
       ) VALUES ($1, $2, 'staff_profile_ext', 'approved', $3, $4::jsonb)`,
      [
        tenantId,
        `Profile edit - ${staffUuid}`,
        auth.user.id,
        JSON.stringify({
          ...prevExt,
          staff_id: staffUuid,
          position: cleanPosition,
          qualification: cleanQual,
          ...(prevExt.category ? {} : tRes.rows.length > 0 && String((tRes.rows[0] as { specialization?: string | null }).specialization ?? '').toLowerCase().startsWith('support:') ? { category: 'support' } : {}),
        }),
      ],
    );

    if (input.scale || input.baseSalary || input.bank) {
      const empCode =
        (tRes.rows[0] as { employee_id?: string | null } | undefined)?.employee_id ||
        (pRes.rows[0] as { staff_id?: string | null } | undefined)?.staff_id ||
        staffUuid.slice(0, 6).toUpperCase();
      const preservedPayrollNo =
        cleanStr(prevPay.payroll_no, 60) ??
        `PAY-${String(empCode).replace(/^EMP-|^ADM-/, '')}`;

      await upsertStaffPayrollProfile(tenantSlug, {
        staffId: staffUuid,
        scale: input.scale,
        payrollNo: preservedPayrollNo,
        baseSalary: input.baseSalary,
        bank: input.bank,
      });
    }

    revalidateStaffPaths(tenantSlug);
    revalidatePath(`/${tenantSlug}/admin/staff/${staffUuid}`);
    return { success: true };
  } catch (err) {
    console.error('[updateEmployeeDossier]', err);
    return { success: false, error: 'Failed to update employee profile.' };
  }
}

export interface HrLeaveRequestItem {
  id: string;
  name: string;
  role: string;
  dept: string;
  type: string;
  startDate: string | null;
  endDate: string | null;
  dates: string;
  days: number;
  reason: string;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export async function getHrLeaveRequests(
  tenantSlug: string,
  limit = 60,
): Promise<{ success: boolean; requests: HrLeaveRequestItem[]; error?: string }> {
  const auth = await authorizeStaffRead(tenantSlug);
  if (!auth.ok) return { success: false, requests: [], error: auth.error };
  const tenantId = auth.target.tenantId;
  if (!tenantId) return { success: false, requests: [], error: 'School not found.' };

  const pool = getPgPool();
  if (!pool) return { success: false, requests: [], error: 'Database unavailable.' };

  const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
  try {
    const res = await pool.query(
      `SELECT id, title, description, notes, status, requester_name, metadata, created_at
         FROM public.approval_requests
        WHERE tenant_id = $1
          AND type = 'leave'
        ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC
        LIMIT $2`,
      [tenantId, safeLimit],
    );

    const requests: HrLeaveRequestItem[] = (
      res.rows as Array<{
        id: string;
        title: string;
        description: string | null;
        notes: string | null;
        status: string;
        requester_name: string | null;
        metadata: Record<string, unknown> | null;
        created_at: string;
      }>
    ).map((r) => {
      const m = parseMeta(r.metadata);
      const startDate = cleanStr(m.start_date, 20);
      const endDate = cleanStr(m.end_date, 20);
      let days = 1;
      if (startDate && endDate && DATE_RE.test(startDate) && DATE_RE.test(endDate)) {
        const ms = new Date(`${endDate}T00:00:00Z`).getTime() - new Date(`${startDate}T00:00:00Z`).getTime();
        if (Number.isFinite(ms) && ms >= 0) {
          days = Math.max(1, Math.round(ms / 86400000) + 1);
        }
      }
      const status: 'pending' | 'approved' | 'rejected' =
        r.status === 'approved' ? 'approved' : r.status === 'rejected' ? 'rejected' : 'pending';

      return {
        id: String(r.id),
        name: cleanStr(m.staff_name, 120) ?? r.requester_name ?? 'Staff Member',
        role: cleanStr(m.role, 80) ?? 'Staff Member',
        dept: cleanStr(m.department, 80) ?? 'General',
        type: cleanStr(m.leave_type, 80) ?? r.title ?? 'Leave Request',
        startDate,
        endDate,
        dates:
          cleanStr(m.date_range, 80) ??
          (startDate && endDate ? `${startDate} to ${endDate}` : 'Dates unspecified'),
        days,
        reason: cleanStr(m.reason, 500) ?? r.description ?? '',
        notes: r.notes,
        status,
        createdAt: String(r.created_at),
      };
    });

    return { success: true, requests };
  } catch (err) {
    console.error('[getHrLeaveRequests]', err);
    return { success: false, requests: [], error: 'Failed to load leave requests.' };
  }
}

