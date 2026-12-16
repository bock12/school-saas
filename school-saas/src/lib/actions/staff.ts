/**
 * Server Actions for Staff/HCM System
 * Works with teachers table (school_modules.sql) and staff_attendance table
 * Also handles leave requests via approval_requests table and contract renewals
 */

'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';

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
  if (!tenantId) {
    return {
      totalTeachers: 0,
      activeTeachers: 0,
      departmentBreakdown: [],
      vacancyCount: 0,
      pendingApplications: 0,
    };
  }

  const supabase = await createAdminClient();

  // Get teacher counts
  const { count: totalTeachers } = await supabase
    .from('teachers')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId);

  const { count: activeTeachers } = await supabase
    .from('teachers')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('is_active', true);

  // Get department breakdown with totals and head teachers
  const { data: departments } = await supabase
    .from('departments')
    .select(`
      name,
      code,
      head_teacher:head_teacher_id(first_name, last_name),
      teachers:teachers(count)
    `)
    .eq('tenant_id', tenantId);

  // Color mapping by department index
  const deptColors = ['bg-emerald-500', 'bg-purple-500', 'bg-blue-500', 'bg-amber-500', 'bg-rose-500', 'bg-cyan-500', 'bg-fuchsia-500', 'bg-violet-500'];

  const departmentBreakdown = ((departments ?? []) as any[]).map((dept, idx) => {
    const headTeacher = dept.head_teacher?.[0];
    const chair = headTeacher
      ? `${headTeacher.first_name} ${headTeacher.last_name}`.trim()
      : null;
    return {
      name: dept.name,
      count: dept.teachers?.[0]?.count ?? 0,
      pct: totalTeachers ? `${Math.round(((dept.teachers?.[0]?.count ?? 0) / totalTeachers) * 100)}%` : '0%',
      chair,
      color: deptColors[idx % deptColors.length],
    };
  });

  // Calculate percentages
  const totalFromDepts = departmentBreakdown.reduce((sum, d) => sum + d.count, 0);

  // Get vacancy count and pending applications
  const { count: vacancyCount } = await supabase
    .from('job_vacancies')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'published');

  const { count: pendingApplications } = await supabase
    .from('job_applications')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'submitted');

  return {
    totalTeachers: totalTeachers ?? 0,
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
export async function getPendingLeaveRequests(tenantId: string, limit = 10): Promise<{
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
  const supabase = await createAdminClient();

  const { data, count } = await supabase
    .from('approval_requests')
    .select(`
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
    `, { count: 'exact' })
    .eq('tenant_id', tenantId)
    .eq('type', 'leave')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(limit);

  const requests = (data ?? []).map((req) => {
    // Parse metadata for leave details
    const metadata = req.metadata as Record<string, any> || {};
    return {
      id: req.id,
      name: req.requester_name ?? 'Pending Request',
      role: 'Staff Member',
      dept: 'General',
      type: metadata.leave_type ?? req.title ?? 'Leave Request',
      dates: metadata.date_range ?? metadata.dates ?? 'Pending',
      reason: metadata.reason ?? req.description ?? req.notes ?? '',
      status: (req.status === 'approved' ? 'approved' : req.status === 'rejected' ? 'rejected' : 'pending') as 'pending' | 'approved' | 'rejected',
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
export async function getExpiringContracts(tenantId: string, daysThreshold = 30, limit = 5): Promise<{
  contracts: Array<{
    id: string;
    name: string;
    role: string;
    dept: string;
    expiry: string;
    daysLeft: number;
  }>;
}> {
  const supabase = await createAdminClient();

  // Query teachers with department info
  // Calculate approximate contract end date (hire_date + ~3 years)
  const { data: teachers } = await supabase
    .from('teachers')
    .select(`
      id,
      first_name,
      last_name,
      department_id,
      departments(name),
      hire_date,
      is_active
    `)
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('hire_date', { ascending: false })
    .limit(limit * 3); // Get more to filter

  const today = new Date();
  const thirtyDaysFromNow = new Date(Date.now() + daysThreshold * 24 * 60 * 60 * 1000);

  // Filter teachers whose contracts are expiring within threshold
  // Assuming 3-year contracts - contracts expire 3 years after hire date
  const contracts = ((teachers ?? []) as any[])
    .map((t) => {
      const hireDate = t.hire_date ? new Date(t.hire_date) : null;
      if (!hireDate) return null;

      // Estimate contract end date (hire date + 3 years)
      const contractEnd = new Date(hireDate);
      contractEnd.setFullYear(contractEnd.getFullYear() + 3);

      const daysLeft = Math.ceil((contractEnd.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

      // Only include if expiring within threshold
      if (contractEnd <= thirtyDaysFromNow && daysLeft >= 0) {
        const deptName = t.departments?.[0]?.name ?? 'Teacher';
        return {
          id: t.id,
          name: `${t.first_name} ${t.last_name}`,
          role: t.department_id ? `${deptName} Department` : 'Teacher',
          dept: deptName,
          expiry: contractEnd.toISOString().split('T')[0],
          daysLeft,
        };
      }
      return null;
    })
    .filter((c): c is NonNullable<typeof c> => c !== null)
    .slice(0, limit);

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
  const supabase = await createAdminClient();

  const today = new Date().toISOString().split('T')[0];

  const { data: stats } = await supabase
    .from('staff_attendance')
    .select('status')
    .eq('tenant_id', tenantId)
    .eq('date', today);

  const statusCounts = (stats ?? []).reduce((acc, record) => {
    acc[record.status as string] = (acc[record.status as string] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const totalStaff = Object.values(statusCounts).reduce((sum, count) => sum + count, 0);
  const present = statusCounts['present'] ?? 0;
  const absent = statusCounts['absent'] ?? 0;
  const onLeave = statusCounts['on_leave'] ?? 0;
  const late = statusCounts['late'] ?? 0;

  const overallRate = totalStaff > 0 ? Math.round(((present + onLeave + late) / totalStaff) * 100 * 10) / 10 : 0;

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
  const supabase = await createAdminClient();

  // Count active vacancies
  const { count: activeVacancies } = await supabase
    .from('job_vacancies')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'published');

  // Count employees on campus from staff attendance
  const { data: onCampus } = await supabase
    .from('staff_attendance')
    .select('status')
    .eq('tenant_id', tenantId)
    .eq('date', new Date().toISOString().split('T')[0])
    .in('status', ['present', 'late']);

  const employeesOnCampus = onCampus?.length ?? 0;

  return {
    activeVacancies: activeVacancies ?? 0,
    employeesOnCampus,
  };
}

/**
 * Approve a pending leave request
 * Updates the approval_requests entry status and resolves the request
 */
export async function approveLeaveRequest(
  requestId: string,
  tenantId: string,
  reviewerId?: string,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();

  const { error } = await supabase
    .from('approval_requests')
    .update({
      status: 'approved',
      resolved_at: new Date().toISOString(),
      resolved_by: reviewerId || null,
      notes: notes || null,
    })
    .eq('id', requestId)
    .eq('status', 'pending')
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Error approving leave request:', error);
    return { success: false, error: error.message };
  }

  // Revalidate relevant paths with tenant context
  revalidatePath(`/${tenantId}/admin/staff/leave`);
  revalidatePath(`/${tenantId}/admin/staff`);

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
  reviewerId?: string,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();

  const { error } = await supabase
    .from('approval_requests')
    .update({
      status: 'rejected',
      resolved_at: new Date().toISOString(),
      resolved_by: reviewerId || null,
      notes: notes || reason || null,
    })
    .eq('id', requestId)
    .eq('status', 'pending')
    .eq('tenant_id', tenantId);

  if (error) {
    console.error('Error rejecting leave request:', error);
    return { success: false, error: error.message };
  }

  // Revalidate relevant paths with tenant context
  revalidatePath(`/${tenantId}/admin/staff/leave`);
  revalidatePath(`/${tenantId}/admin/staff`);

  return { success: true };
}

/**
 * Review an expiring contract
 * Supports renew, terminate, or extend actions
 */
export async function reviewContract(
  teacherId: string,
  tenantId: string,
  action: 'renew' | 'terminate' | 'extend' | 'extend_to_end_of_year',
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = await createAdminClient();

  // Get current date info
  const today = new Date();
  let newEndDate: string;

  if (action === 'renew') {
    // Set new contract end date 3 years from now
    newEndDate = new Date(today.getFullYear() + 3, today.getMonth(), today.getDate()).toISOString();
  } else if (action === 'extend') {
    // Set new contract end date 1 year from now
    newEndDate = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()).toISOString();
  } else if (action === 'extend_to_end_of_year') {
    // Set to end of current academic year (approximately June 30)
    const endOfYear = new Date(today.getFullYear() + (today.getMonth() >= 9 ? 1 : 0), 5, 30);
    newEndDate = endOfYear.toISOString();
  } else {
    newEndDate = today.toISOString();
  }

  // Create an approval request for contract reviews
  const { error } = await supabase
    .from('approval_requests')
    .insert({
      tenant_id: tenantId,
      title: `Contract ${action === 'terminate' ? 'Termination' : action === 'renew' ? 'Renewal' : 'Extension'} Request`,
      description: `Teacher ID: ${teacherId}. Action: ${action}${notes ? `. Notes: ${notes}` : ''}`,
      type: 'contract_review',
      priority: 'medium',
      status: 'pending',
      metadata: {
        teacher_id: teacherId,
        action,
        new_end_date: newEndDate,
        notes,
      },
    });

  if (error) {
    console.error('Error creating contract review request:', error);
    return { success: false, error: error.message };
  }

  // Revalidate relevant paths with tenant context
  revalidatePath(`/${tenantId}/admin/staff/contracts`);
  revalidatePath(`/${tenantId}/admin/staff`);

  return { success: true };
}
