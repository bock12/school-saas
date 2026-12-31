/**
 * Server Actions for Staff/HCM System
 * Works with teachers table (school_modules.sql) and optional staff_attendance table
 * Also handles leave requests via approval_requests table and contract renewals
 */

'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,159}$/i;
const ADMIN_ROLES = new Set(['super_admin', 'org_admin', 'school_admin']);
const VALID_CONTRACT_ACTIONS = new Set(['renew', 'terminate', 'extend', 'extend_to_end_of_year'] as const);

type ContractAction = 'renew' | 'terminate' | 'extend' | 'extend_to_end_of_year';
type AdminClient = ReturnType<typeof createAdminClient>;

interface AuthorizedTenantAdmin {
  admin: AdminClient;
  userId: string;
  fullName: string | null;
  role: string;
  tenantId: string;
  tenantSlug: string;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function formatDbError(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error);
  const err = error as { code?: string; message?: string; details?: string | null };
  return [err.code, err.message, err.details].filter(Boolean).join(' | ') || 'Unknown database error';
}

function normalizeOptionalString(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

async function resolveAndAuthorizeTenantAdmin(tenantIdOrSlug: string): Promise<AuthorizedTenantAdmin | null> {
  const raw = typeof tenantIdOrSlug === 'string' ? tenantIdOrSlug.trim() : '';
  if (!raw) return null;

  const sessionClient = await createClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError || !user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from('profiles')
    .select('id, full_name, role, tenant_id, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile || !Boolean(profile.is_active) || !ADMIN_ROLES.has(String(profile.role))) {
    return null;
  }

  let tenantQuery = admin.from('tenants').select('id, slug, parent_id');
  if (UUID_REGEX.test(raw)) {
    tenantQuery = tenantQuery.eq('id', raw);
  } else if (SLUG_REGEX.test(raw)) {
    tenantQuery = tenantQuery.eq('slug', raw.toLowerCase());
  } else {
    return null;
  }

  const { data: tenant } = await tenantQuery.maybeSingle();
  if (!tenant) return null;

  const role = String(profile.role);
  const isAuthorized =
    role === 'super_admin' ||
    profile.tenant_id === tenant.id ||
    (role === 'org_admin' && tenant.parent_id !== null && profile.tenant_id === tenant.parent_id);

  if (!isAuthorized) return null;

  return {
    admin,
    userId: user.id,
    fullName: typeof profile.full_name === 'string' ? profile.full_name : null,
    role,
    tenantId: String(tenant.id),
    tenantSlug: String(tenant.slug),
  };
}

/**
 * Get teacher counts by type for dashboard KPIs
 */
export async function getStaffDashboardStats(tenantId: string): Promise<{
  totalTeachers: number;
  activeTeachers: number;
  departmentBreakdown: Array<{ name: string; count: number; pct: string; chair: string | null; color: string }>;
  vacancyCount: number;
  pendingApplications: number;
}> {
  const empty = {
    totalTeachers: 0,
    activeTeachers: 0,
    departmentBreakdown: [],
    vacancyCount: 0,
    pendingApplications: 0,
  };

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return empty;

  const [
    { count: totalTeachers },
    { count: activeTeachers },
    { data: departments },
    { count: vacancyCount },
    { count: pendingApplications },
  ] = await Promise.all([
    auth.admin
      .from('teachers')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId),
    auth.admin
      .from('teachers')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId)
      .eq('is_active', true),
    auth.admin
      .from('departments')
      .select(`
        name,
        head_teacher:teachers!departments_head_teacher_id_fkey(first_name, last_name),
        teachers:teachers!teachers_department_id_fkey(count)
      `)
      .eq('tenant_id', auth.tenantId),
    auth.admin
      .from('job_vacancies')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId)
      .eq('status', 'published'),
    auth.admin
      .from('job_applications')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId)
      .eq('status', 'submitted'),
  ]);

  const deptColors = [
    'bg-emerald-500',
    'bg-purple-500',
    'bg-blue-500',
    'bg-amber-500',
    'bg-rose-500',
    'bg-cyan-500',
    'bg-fuchsia-500',
    'bg-violet-500',
  ];

  const safeTotal = totalTeachers ?? 0;

  const departmentBreakdown = ((departments ?? []) as Array<{
    name: string;
    head_teacher?: { first_name?: string | null; last_name?: string | null } | Array<{ first_name?: string | null; last_name?: string | null }> | null;
    teachers?: { count?: number } | Array<{ count?: number }> | null;
  }>).map((dept, idx) => {
    const headTeacher = unwrapSingle(dept.head_teacher);
    const teacherAgg = unwrapSingle(dept.teachers);
    const count = typeof teacherAgg?.count === 'number' ? teacherAgg.count : 0;
    const chair = headTeacher
      ? `${headTeacher.first_name ?? ''} ${headTeacher.last_name ?? ''}`.trim() || null
      : null;

    return {
      name: dept.name,
      count,
      pct: safeTotal > 0 ? `${Math.round((count / safeTotal) * 100)}%` : '0%',
      chair,
      color: deptColors[idx % deptColors.length],
    };
  });

  return {
    totalTeachers: safeTotal,
    activeTeachers: activeTeachers ?? 0,
    departmentBreakdown,
    vacancyCount: vacancyCount ?? 0,
    pendingApplications: pendingApplications ?? 0,
  };
}

/**
 * Get pending leave requests for approval workflow
 * Based on the approval_requests table from migration 013
 */
export async function getPendingLeaveRequests(
  tenantId: string,
  limit = 10
): Promise<{
  requests: Array<{
    id: string;
    name: string;
    role: string;
    dept: string;
    type: string;
    dates: string;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
  }>;
  count: number;
}> {
  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { requests: [], count: 0 };

  const safeLimit = clampInt(limit, 10, 1, 100);

  const { data, count, error } = await auth.admin
    .from('approval_requests')
    .select(
      `
      id,
      title,
      description,
      notes,
      priority,
      due_at,
      requester_name,
      metadata,
      created_at,
      status
    `,
      { count: 'exact' }
    )
    .eq('tenant_id', auth.tenantId)
    .eq('type', 'leave')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error || !data) {
    return { requests: [], count: 0 };
  }

  const requests = data.map((req) => {
    const metadata = (req.metadata && typeof req.metadata === 'object' ? req.metadata : {}) as Record<string, unknown>;
    const status: 'pending' | 'approved' | 'rejected' =
      req.status === 'approved' ? 'approved' : req.status === 'rejected' ? 'rejected' : 'pending';

    return {
      id: String(req.id),
      name: String(metadata.staff_name ?? req.requester_name ?? 'Pending Request'),
      role: String(metadata.role ?? 'Staff Member'),
      dept: String(metadata.department ?? 'General'),
      type: String(metadata.leave_type ?? req.title ?? 'Leave Request'),
      dates: String(metadata.date_range ?? metadata.dates ?? 'Pending'),
      reason: String(metadata.reason ?? req.description ?? req.notes ?? ''),
      status,
    };
  });

  return {
    requests,
    count: count ?? 0,
  };
}

/**
 * Get expiring contracts for renewal tracking
 * Uses teachers table for employment dates (date_of_joining)
 */
export async function getExpiringContracts(
  tenantId: string,
  daysThreshold = 30,
  limit = 5
): Promise<{
  contracts: Array<{
    id: string;
    name: string;
    role: string;
    dept: string;
    expiry: string;
    daysLeft: number;
  }>;
}> {
  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { contracts: [] };

  const safeDays = clampInt(daysThreshold, 30, 1, 3650);
  const safeLimit = clampInt(limit, 5, 1, 100);

  const { data: teachers, error } = await auth.admin
    .from('teachers')
    .select(`
      id,
      first_name,
      last_name,
      department_id,
      departments:departments!teachers_department_id_fkey(name),
      date_of_joining,
      is_active
    `)
    .eq('tenant_id', auth.tenantId)
    .eq('is_active', true)
    .not('date_of_joining', 'is', null)
    .order('date_of_joining', { ascending: true })
    .limit(Math.min(safeLimit * 20, 500));

  if (error || !teachers) {
    return { contracts: [] };
  }

  const today = new Date();
  const thresholdDate = new Date(today.getTime() + safeDays * 24 * 60 * 60 * 1000);

  const contracts = (teachers as Array<{
    id: string;
    first_name: string | null;
    last_name: string | null;
    department_id: string | null;
    departments?: { name?: string | null } | Array<{ name?: string | null }> | null;
    date_of_joining: string | null;
  }>)
    .map((t) => {
      const joiningDate = t.date_of_joining ? new Date(t.date_of_joining) : null;
      if (!joiningDate || Number.isNaN(joiningDate.getTime())) return null;

      // Estimate 3-year contract end date from date_of_joining
      const contractEnd = new Date(joiningDate);
      contractEnd.setFullYear(contractEnd.getFullYear() + 3);

      const daysLeft = Math.ceil((contractEnd.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

      if (contractEnd <= thresholdDate && daysLeft >= 0) {
        const dept = unwrapSingle(t.departments);
        const deptName = dept?.name ?? 'Teacher';
        return {
          id: String(t.id),
          name: `${t.first_name ?? ''} ${t.last_name ?? ''}`.trim() || 'Staff Member',
          role: t.department_id ? `${deptName} Department` : 'Teacher',
          dept: deptName,
          expiry: contractEnd.toISOString().split('T')[0],
          daysLeft,
        };
      }
      return null;
    })
    .filter((c): c is NonNullable<typeof c> => c !== null)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, safeLimit);

  return { contracts };
}

/**
 * Get attendance statistics for the day
 */
export async function getDailyAttendanceStats(tenantId: string): Promise<{
  totalStaff: number;
  present: number;
  absent: number;
  onLeave: number;
  late: number;
  overallRate: number;
}> {
  const empty = {
    totalStaff: 0,
    present: 0,
    absent: 0,
    onLeave: 0,
    late: 0,
    overallRate: 0,
  };

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return empty;

  const today = new Date().toISOString().split('T')[0];

  const { data: stats, error } = await auth.admin
    .from('staff_attendance')
    .select('status')
    .eq('tenant_id', auth.tenantId)
    .eq('date', today);

  if (error || !stats) {
    return empty;
  }

  const statusCounts = stats.reduce((acc, record) => {
    const key = String(record.status ?? '');
    if (key) acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const totalStaff = Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
  const present = statusCounts['present'] ?? 0;
  const absent = statusCounts['absent'] ?? 0;
  const onLeave = statusCounts['on_leave'] ?? 0;
  const late = statusCounts['late'] ?? 0;
  const overallRate = totalStaff > 0 ? Math.round(((present + onLeave + late) / totalStaff) * 1000) / 10 : 0;

  return {
    totalStaff,
    present,
    absent,
    onLeave,
    late,
    overallRate,
  };
}

/**
 * Get quick roster links data for the action center
 */
export async function getQuickRosterLinks(tenantId: string): Promise<{
  activeVacancies: number;
  employeesOnCampus: number;
}> {
  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { activeVacancies: 0, employeesOnCampus: 0 };

  const today = new Date().toISOString().split('T')[0];

  const [{ count: activeVacancies }, { data: onCampus, error: attendanceError }] = await Promise.all([
    auth.admin
      .from('job_vacancies')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', auth.tenantId)
      .eq('status', 'published'),
    auth.admin
      .from('staff_attendance')
      .select('status')
      .eq('tenant_id', auth.tenantId)
      .eq('date', today)
      .in('status', ['present', 'late']),
  ]);

  return {
    activeVacancies: activeVacancies ?? 0,
    employeesOnCampus: attendanceError || !onCampus ? 0 : onCampus.length,
  };
}

/**
 * Approve a pending leave request
 * Updates the approval_requests entry status and resolves the request
 */
export async function approveLeaveRequest(
  requestId: string,
  tenantId: string,
  _reviewerId?: string,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  const cleanId = typeof requestId === 'string' ? requestId.trim() : '';
  if (!UUID_REGEX.test(cleanId)) {
    return { success: false, error: 'Invalid request ID' };
  }

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { success: false, error: 'Unauthorized' };

  const { data, error } = await auth.admin
    .from('approval_requests')
    .update({
      status: 'approved',
      resolved_at: new Date().toISOString(),
      resolved_by: auth.userId,
      notes: normalizeOptionalString(notes, 2000),
    })
    .eq('id', cleanId)
    .eq('tenant_id', auth.tenantId)
    .eq('type', 'leave')
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('Error approving leave request:', formatDbError(error));
    return { success: false, error: 'Failed to approve leave request' };
  }

  if (!data) {
    return { success: false, error: 'Leave request not found or already resolved' };
  }

  revalidatePath(`/${auth.tenantSlug}/admin/staff/leave`);
  revalidatePath(`/${auth.tenantSlug}/admin/staff`);
  revalidatePath(`/${auth.tenantSlug}/admin/hr`);

  return { success: true };
}

/**
 * Reject a pending leave request
 * Updates the approval_requests entry status with rejection reason
 */
export async function rejectLeaveRequest(
  requestId: string,
  tenantId: string,
  reason?: string,
  _reviewerId?: string,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  const cleanId = typeof requestId === 'string' ? requestId.trim() : '';
  if (!UUID_REGEX.test(cleanId)) {
    return { success: false, error: 'Invalid request ID' };
  }

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { success: false, error: 'Unauthorized' };

  const combinedNotes = normalizeOptionalString(notes, 2000) ?? normalizeOptionalString(reason, 2000);

  const { data, error } = await auth.admin
    .from('approval_requests')
    .update({
      status: 'rejected',
      resolved_at: new Date().toISOString(),
      resolved_by: auth.userId,
      notes: combinedNotes,
    })
    .eq('id', cleanId)
    .eq('tenant_id', auth.tenantId)
    .eq('type', 'leave')
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('Error rejecting leave request:', formatDbError(error));
    return { success: false, error: 'Failed to reject leave request' };
  }

  if (!data) {
    return { success: false, error: 'Leave request not found or already resolved' };
  }

  revalidatePath(`/${auth.tenantSlug}/admin/staff/leave`);
  revalidatePath(`/${auth.tenantSlug}/admin/staff`);
  revalidatePath(`/${auth.tenantSlug}/admin/hr`);

  return { success: true };
}

/**
 * Review an expiring contract
 * Supports renew, terminate, or extend actions
 */
export async function reviewContract(
  teacherId: string,
  tenantId: string,
  action: ContractAction,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  const cleanTeacherId = typeof teacherId === 'string' ? teacherId.trim() : '';
  if (!UUID_REGEX.test(cleanTeacherId)) {
    return { success: false, error: 'Invalid staff ID' };
  }
  if (!VALID_CONTRACT_ACTIONS.has(action)) {
    return { success: false, error: 'Invalid contract action' };
  }

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { success: false, error: 'Unauthorized' };

  const { data: teacher } = await auth.admin
    .from('teachers')
    .select('id, first_name, last_name')
    .eq('id', cleanTeacherId)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();

  if (!teacher) {
    return { success: false, error: 'Staff member not found' };
  }

  const today = new Date();
  let newEndDate: string;

  if (action === 'renew') {
    newEndDate = new Date(today.getFullYear() + 3, today.getMonth(), today.getDate()).toISOString();
  } else if (action === 'extend') {
    newEndDate = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()).toISOString();
  } else if (action === 'extend_to_end_of_year') {
    const endOfYear = new Date(today.getFullYear() + (today.getMonth() >= 9 ? 1 : 0), 5, 30);
    newEndDate = endOfYear.toISOString();
  } else {
    newEndDate = today.toISOString();
  }

  const safeNotes = normalizeOptionalString(notes, 2000);
  const teacherName = `${teacher.first_name ?? ''} ${teacher.last_name ?? ''}`.trim() || cleanTeacherId;
  const actionLabel = action === 'terminate' ? 'Termination' : action === 'renew' ? 'Renewal' : 'Extension';

  const { error } = await auth.admin.from('approval_requests').insert({
    tenant_id: auth.tenantId,
    title: `Contract ${actionLabel} Request - ${teacherName}`,
    description: `Staff: ${teacherName} (${cleanTeacherId}). Action: ${action}${safeNotes ? `. Notes: ${safeNotes}` : ''}`,
    type: 'contract_review',
    priority: 'medium',
    status: 'pending',
    requester_id: auth.userId,
    requester_name: auth.fullName,
    metadata: {
      teacher_id: cleanTeacherId,
      action,
      new_end_date: newEndDate,
      notes: safeNotes,
    },
  });

  if (error) {
    console.error('Error creating contract review request:', formatDbError(error));
    return { success: false, error: 'Failed to create contract review request' };
  }

  revalidatePath(`/${auth.tenantSlug}/admin/staff/contracts`);
  revalidatePath(`/${auth.tenantSlug}/admin/staff`);

  return { success: true };
}
