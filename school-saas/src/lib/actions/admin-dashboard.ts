'use server';

import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';

const ADMIN_DASHBOARD_ROLES = new Set(['super_admin', 'org_admin', 'school_admin']);

export interface DashboardAttendancePoint {
  date: string;
  day: string;
  rate: number;
  present: number;
  marked: number;
}

export interface DashboardFeePoint {
  monthKey: string;
  month: string;
  collected: number;
  pending: number;
}

export interface DashboardRecentStudent {
  id: string;
  first_name: string | null;
  last_name: string | null;
  is_active: boolean;
  admitted_at: string | null;
  admission_number: string | null;
}

export interface DashboardActivityItem {
  id: string;
  category: 'admission' | 'finance' | 'approval' | 'attendance' | 'academic' | 'system';
  text: string;
  actorName: string;
  createdAt: string;
}

export interface DashboardUpcomingEvent {
  id: string;
  title: string;
  category: string;
  startDate: string;
  endDate: string;
  location: string | null;
}

export interface SchoolDashboardSnapshot {
  tenantId: string;
  tenantName: string;
  currency: string;
  kpis: {
    activeStudents: number;
    totalStudents: number;
    activeTeachers: number;
    totalStaffHeadcount: number;
    activeParents: number;
    totalParents: number;
    studentAttendanceRate: number;
    studentPresentToday: number;
    studentMarkedToday: number;
    staffAttendanceRate: number;
    staffPresentToday: number;
    staffMarkedToday: number;
    activeSections: number;
    activeClasses: number;
    pendingApplications: number;
    totalApplications: number;
    pendingApprovals: number;
    urgentApprovals: number;
    feesCollected: number;
    paymentsCount: number;
    outstandingFees: number;
    openInvoicesCount: number;
    upcomingExams: number;
    upcomingExamSessions: number;
    eventsThisWeek: number;
    upcomingEventsTotal: number;
  };
  weeklyAttendance: DashboardAttendancePoint[];
  weeklyAttendanceAverage: number | null;
  monthlyFees: DashboardFeePoint[];
  recentStudents: DashboardRecentStudent[];
  recentActivities: DashboardActivityItem[];
  upcomingEvents: DashboardUpcomingEvent[];
  warnings: string[];
}

export interface OrgDashboardSchoolItem {
  id: string;
  name: string;
  slug: string | null;
  status: string;
  studentCount: number;
  teacherCount: number;
  createdAt: string;
}

export interface OrgDashboardSnapshot {
  orgId: string;
  orgName: string;
  totalSchools: number;
  activeSchools: number;
  totalStudents: number;
  totalTeachers: number;
  adminCount: number;
  schools: OrgDashboardSchoolItem[];
  recentActivities: DashboardActivityItem[];
}

function sanitizeCurrency(raw: unknown): string {
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(upper)) {
      try {
        new Intl.NumberFormat('en-US', { style: 'currency', currency: upper }).format(0);
        return upper;
      } catch {
        return 'USD';
      }
    }
  }
  return 'USD';
}

function humanizeAuditAction(action: string, entityType: string | null, metadata: unknown): string {
  const cleanAction = action.replace(/[._]/g, ' ').trim();
  const meta =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : null;

  if (action === 'attendance.section.saved' && meta) {
    const count = Number(meta.saved_count ?? 0);
    const present = Number(meta.present ?? 0);
    return `Attendance saved for ${count} student${count === 1 ? '' : 's'} (${present} present)`;
  }

  if (entityType) {
    return `${cleanAction} (${entityType.replace(/_/g, ' ')})`;
  }
  return cleanAction;
}

function categorizeAction(action: string, entityType: string | null): DashboardActivityItem['category'] {
  const hay = `${action} ${entityType ?? ''}`.toLowerCase();
  if (hay.includes('attendance')) return 'attendance';
  if (hay.includes('fee') || hay.includes('payment') || hay.includes('invoice') || hay.includes('bursary')) {
    return 'finance';
  }
  if (hay.includes('admi') || hay.includes('applicant') || hay.includes('student')) return 'admission';
  if (hay.includes('approv') || hay.includes('leave')) return 'approval';
  if (hay.includes('subject') || hay.includes('curric') || hay.includes('exam') || hay.includes('department')) {
    return 'academic';
  }
  return 'system';
}

function buildLastSevenDays(): Array<{ date: string; day: string }> {
  const days: Array<{ date: string; day: string }> = [];
  const now = new Date();
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    days.push({
      date: d.toISOString().slice(0, 10),
      day: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
    });
  }
  return days;
}

function buildLastSixMonths(): Array<{ monthKey: string; month: string }> {
  const months: Array<{ monthKey: string; month: string }> = [];
  const now = new Date();
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    months.push({
      monthKey: `${y}-${m}`,
      month: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
    });
  }
  return months;
}

async function getExistingTables(pool: NonNullable<ReturnType<typeof getPgPool>>, candidates: string[]) {
  const res = await pool.query<{ table_name: string }>(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])`,
    [candidates],
  );
  return new Set(res.rows.map((r) => r.table_name));
}

export async function getSchoolAdminDashboardData(
  tenantSlug: string,
): Promise<{ success: boolean; data?: SchoolDashboardSnapshot; error?: string }> {
  const auth = await authorizeServerAction({
    permission: 'staff.directory.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!auth.ok || !auth.target.tenantId) {
    return { success: false, error: auth.ok ? 'Tenant context missing.' : auth.error };
  }

  if (!ADMIN_DASHBOARD_ROLES.has(auth.authContext.baseRole)) {
    return { success: false, error: 'Administrator access is required.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is unavailable.' };
  }

  const tenantId = auth.target.tenantId;
  const warnings: string[] = [];

  try {
    const tables = await getExistingTables(pool, [
      'tenants',
      'students',
      'teachers',
      'staff_profiles',
      'parents',
      'sections',
      'classes',
      'attendance',
      'staff_attendance',
      'applicants',
      'approval_requests',
      'fee_payments',
      'fee_invoices',
      'exam_schedules',
      'exam_sessions',
      'academic_calendar_events',
      'audit_logs',
      'academic_audit_logs',
    ]);

    const tenantRes = await pool.query<{
      id: string;
      name: string | null;
      bursary_settings: Record<string, unknown> | null;
    }>(
      `SELECT id, name, bursary_settings
         FROM public.tenants
        WHERE id = $1
        LIMIT 1`,
      [tenantId],
    );

    const tenantRow = tenantRes.rows[0];
    const tenantName = tenantRow?.name?.trim() || tenantSlug;
    const currency = sanitizeCurrency(tenantRow?.bursary_settings?.currency);

    const safeQuery = async <T extends Record<string, unknown>>(
      label: string,
      enabled: boolean,
      sql: string,
      params: unknown[],
    ): Promise<T[]> => {
      if (!enabled) return [];
      try {
        const res = await pool.query<T>(sql, params);
        return res.rows;
      } catch (err) {
        console.warn(`[getSchoolAdminDashboardData:${label}]`, err);
        warnings.push(label);
        return [];
      }
    };

    const [
      studentStatsRows,
      recentStudentRows,
      teacherStatsRows,
      staffHeadcountRows,
      parentStatsRows,
      classSectionStatsRows,
      studentAttendanceRows,
      staffAttendanceRows,
      applicantStatsRows,
      approvalStatsRows,
      feeCollectedTotalRows,
      feeCollectedMonthlyRows,
      feeInvoiceTotalRows,
      feeInvoiceMonthlyRows,
      examStatsRows,
      examSessionRows,
      eventCountRows,
      upcomingEventRows,
      auditRows,
      academicAuditRows,
    ] = await Promise.all([
      safeQuery<{ active_count: number; total_count: number }>(
        'students',
        tables.has('students'),
        `SELECT COUNT(*) FILTER (WHERE COALESCE(is_active, true))::int AS active_count,
                COUNT(*)::int AS total_count
           FROM public.students
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{
        id: string;
        first_name: string | null;
        last_name: string | null;
        is_active: boolean | null;
        admitted_at: string | null;
        created_at: string | null;
        admission_number: string | null;
      }>(
        'recent_students',
        tables.has('students'),
        `SELECT id, first_name, last_name, is_active, admitted_at::text, created_at::text, admission_number
           FROM public.students
          WHERE tenant_id = $1
          ORDER BY COALESCE(admitted_at, created_at) DESC NULLS LAST
          LIMIT 5`,
        [tenantId],
      ),
      safeQuery<{ active_count: number }>(
        'teachers',
        tables.has('teachers'),
        `SELECT COUNT(*) FILTER (WHERE COALESCE(is_active, true))::int AS active_count
           FROM public.teachers
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{ active_count: number }>(
        'staff_profiles',
        tables.has('staff_profiles'),
        `SELECT COUNT(*) FILTER (WHERE COALESCE(status, 'active') NOT IN ('terminated', 'resigned', 'inactive'))::int AS active_count
           FROM public.staff_profiles
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{ active_count: number; total_count: number }>(
        'parents',
        tables.has('parents'),
        `SELECT COUNT(*) FILTER (WHERE COALESCE(is_active, true))::int AS active_count,
                COUNT(*)::int AS total_count
           FROM public.parents
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{ sections_count: number; classes_count: number }>(
        'sections_classes',
        tables.has('sections') && tables.has('classes'),
        `SELECT (SELECT COUNT(*)::int FROM public.sections WHERE tenant_id = $1) AS sections_count,
                (SELECT COUNT(*)::int FROM public.classes WHERE tenant_id = $1) AS classes_count`,
        [tenantId],
      ),
      safeQuery<{ att_date: string; marked_count: number; attended_count: number }>(
        'student_attendance',
        tables.has('attendance'),
        `SELECT date::text AS att_date,
                COUNT(*)::int AS marked_count,
                COUNT(*) FILTER (WHERE status::text IN ('present', 'late'))::int AS attended_count
           FROM public.attendance
          WHERE tenant_id = $1
            AND date >= CURRENT_DATE - INTERVAL '6 days'
            AND date <= CURRENT_DATE
          GROUP BY date`,
        [tenantId],
      ),
      safeQuery<{ marked_count: number; present_count: number }>(
        'staff_attendance',
        tables.has('staff_attendance'),
        `SELECT COUNT(*)::int AS marked_count,
                COUNT(*) FILTER (WHERE status = 'present')::int AS present_count
           FROM public.staff_attendance
          WHERE tenant_id = $1
            AND date = CURRENT_DATE`,
        [tenantId],
      ),
      safeQuery<{ pending_count: number; total_count: number }>(
        'applicants',
        tables.has('applicants'),
        `SELECT COUNT(*) FILTER (WHERE COALESCE(stage, 'Application') NOT IN ('Enrolled', 'Rejected', 'Withdrawn'))::int AS pending_count,
                COUNT(*)::int AS total_count
           FROM public.applicants
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{ pending_count: number; urgent_count: number }>(
        'approval_requests',
        tables.has('approval_requests'),
        `SELECT COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
                COUNT(*) FILTER (WHERE status = 'pending' AND priority IN ('high', 'urgent'))::int AS urgent_count
           FROM public.approval_requests
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{ collected_total: string; payments_count: number }>(
        'fee_payments_total',
        tables.has('fee_payments'),
        `SELECT COALESCE(SUM(amount), 0)::text AS collected_total,
                COUNT(*)::int AS payments_count
           FROM public.fee_payments
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{ month_key: string; collected: string }>(
        'fee_payments_monthly',
        tables.has('fee_payments'),
        `SELECT to_char(date_trunc('month', COALESCE(paid_at, created_at)), 'YYYY-MM') AS month_key,
                COALESCE(SUM(amount), 0)::text AS collected
           FROM public.fee_payments
          WHERE tenant_id = $1
            AND COALESCE(paid_at, created_at) >= date_trunc('month', NOW()) - INTERVAL '5 months'
          GROUP BY 1`,
        [tenantId],
      ),
      safeQuery<{ outstanding_total: string; open_count: number }>(
        'fee_invoices_total',
        tables.has('fee_invoices'),
        `SELECT COALESCE(SUM(GREATEST(total_amount - paid_amount, 0)) FILTER (WHERE status::text <> 'paid'), 0)::text AS outstanding_total,
                COUNT(*) FILTER (WHERE status::text <> 'paid' AND total_amount > paid_amount)::int AS open_count
           FROM public.fee_invoices
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{ month_key: string; pending: string }>(
        'fee_invoices_monthly',
        tables.has('fee_invoices'),
        `SELECT to_char(date_trunc('month', COALESCE(due_date::timestamptz, created_at)), 'YYYY-MM') AS month_key,
                COALESCE(SUM(GREATEST(total_amount - paid_amount, 0)) FILTER (WHERE status::text <> 'paid'), 0)::text AS pending
           FROM public.fee_invoices
          WHERE tenant_id = $1
            AND COALESCE(due_date::timestamptz, created_at) >= date_trunc('month', NOW()) - INTERVAL '5 months'
          GROUP BY 1`,
        [tenantId],
      ),
      safeQuery<{ upcoming_count: number }>(
        'exam_schedules',
        tables.has('exam_schedules'),
        `SELECT COUNT(*)::int AS upcoming_count
           FROM public.exam_schedules
          WHERE tenant_id = $1
            AND exam_date >= CURRENT_DATE
            AND exam_date <= CURRENT_DATE + INTERVAL '30 days'`,
        [tenantId],
      ),
      safeQuery<{ upcoming_count: number }>(
        'exam_sessions',
        tables.has('exam_sessions'),
        `SELECT COUNT(*)::int AS upcoming_count
           FROM public.exam_sessions
          WHERE tenant_id = $1
            AND (status IN ('Upcoming', 'Scheduled', 'Active') OR (start_date >= CURRENT_DATE AND start_date <= CURRENT_DATE + INTERVAL '30 days'))`,
        [tenantId],
      ),
      safeQuery<{ week_count: number; upcoming_total: number }>(
        'academic_calendar_counts',
        tables.has('academic_calendar_events'),
        `SELECT COUNT(*) FILTER (WHERE end_date >= CURRENT_DATE AND start_date <= CURRENT_DATE + INTERVAL '7 days')::int AS week_count,
                COUNT(*) FILTER (WHERE end_date >= CURRENT_DATE)::int AS upcoming_total
           FROM public.academic_calendar_events
          WHERE tenant_id = $1`,
        [tenantId],
      ),
      safeQuery<{
        id: string;
        title: string;
        category: string;
        start_date: string;
        end_date: string;
        location: string | null;
      }>(
        'upcoming_events',
        tables.has('academic_calendar_events'),
        `SELECT id, title, category, start_date::text, end_date::text, location
           FROM public.academic_calendar_events
          WHERE tenant_id = $1
            AND end_date >= CURRENT_DATE
          ORDER BY start_date ASC
          LIMIT 5`,
        [tenantId],
      ),
      safeQuery<{
        id: string;
        action: string;
        entity_type: string | null;
        metadata: unknown;
        actor_name: string | null;
        created_at: string;
      }>(
        'audit_logs',
        tables.has('audit_logs'),
        `SELECT al.id, al.action, al.entity_type, al.metadata, p.full_name AS actor_name, al.created_at::text
           FROM public.audit_logs al
           LEFT JOIN public.profiles p ON p.id = al.actor_id
          WHERE al.tenant_id = $1
          ORDER BY al.created_at DESC
          LIMIT 6`,
        [tenantId],
      ),
      safeQuery<{
        id: string;
        action: string;
        entity: string;
        actor_name: string | null;
        created_at: string;
      }>(
        'academic_audit_logs',
        tables.has('academic_audit_logs'),
        `SELECT aal.id, aal.action, aal.entity, p.full_name AS actor_name, aal.created_at::text
           FROM public.academic_audit_logs aal
           LEFT JOIN public.profiles p ON p.id = aal.actor_id
          WHERE aal.tenant_id = $1
          ORDER BY aal.created_at DESC
          LIMIT 4`,
        [tenantId],
      ),
    ]);

    const activeStudents = studentStatsRows[0]?.active_count ?? 0;
    const totalStudents = studentStatsRows[0]?.total_count ?? 0;
    const activeTeachers = teacherStatsRows[0]?.active_count ?? 0;
    const staffProfilesCount = staffHeadcountRows[0]?.active_count ?? 0;
    const totalStaffHeadcount = Math.max(activeTeachers, staffProfilesCount);

    const activeParents = parentStatsRows[0]?.active_count ?? 0;
    const totalParents = parentStatsRows[0]?.total_count ?? 0;
    const activeSections = classSectionStatsRows[0]?.sections_count ?? 0;
    const activeClasses = classSectionStatsRows[0]?.classes_count ?? 0;

    // Weekly attendance series
    const todayIso = new Date().toISOString().slice(0, 10);
    const attByDate = new Map(
      studentAttendanceRows.map((r) => [
        r.att_date,
        { marked: r.marked_count, present: r.attended_count },
      ]),
    );
    const todayAtt = attByDate.get(todayIso) ?? { marked: 0, present: 0 };
    const studentAttendanceRate =
      todayAtt.marked > 0 ? Math.round((todayAtt.present / todayAtt.marked) * 100) : 0;

    const weeklyAttendance: DashboardAttendancePoint[] = buildLastSevenDays().map(({ date, day }) => {
      const row = attByDate.get(date);
      const marked = row?.marked ?? 0;
      const present = row?.present ?? 0;
      const rate = marked > 0 ? Math.round((present / marked) * 100) : 0;
      return { date, day, rate, present, marked };
    });

    const activeAttendanceDays = weeklyAttendance.filter((d) => d.marked > 0);
    const weeklyAttendanceAverage =
      activeAttendanceDays.length > 0
        ? Math.round(
            activeAttendanceDays.reduce((sum, d) => sum + d.rate, 0) / activeAttendanceDays.length,
          )
        : null;

    // Staff attendance today
    const staffPresentToday = staffAttendanceRows[0]?.present_count ?? 0;
    const staffMarkedToday = staffAttendanceRows[0]?.marked_count ?? 0;
    const staffDenominator = totalStaffHeadcount > 0 ? totalStaffHeadcount : staffMarkedToday;
    const staffAttendanceRate =
      staffDenominator > 0 ? Math.min(100, Math.round((staffPresentToday / staffDenominator) * 100)) : 0;

    // Monthly fees series (last 6 months)
    const collectedByMonth = new Map(
      feeCollectedMonthlyRows.map((r) => [r.month_key, Number(r.collected) || 0]),
    );
    const pendingByMonth = new Map(
      feeInvoiceMonthlyRows.map((r) => [r.month_key, Number(r.pending) || 0]),
    );
    const monthlyFees: DashboardFeePoint[] = buildLastSixMonths().map(({ monthKey, month }) => ({
      monthKey,
      month,
      collected: Math.round(collectedByMonth.get(monthKey) ?? 0),
      pending: Math.round(pendingByMonth.get(monthKey) ?? 0),
    }));

    const feesCollected = Number(feeCollectedTotalRows[0]?.collected_total ?? 0);
    const paymentsCount = feeCollectedTotalRows[0]?.payments_count ?? 0;
    const outstandingFees = Number(feeInvoiceTotalRows[0]?.outstanding_total ?? 0);
    const openInvoicesCount = feeInvoiceTotalRows[0]?.open_count ?? 0;

    const upcomingExams = examStatsRows[0]?.upcoming_count ?? 0;
    const upcomingExamSessions = examSessionRows[0]?.upcoming_count ?? 0;

    const eventsThisWeek = eventCountRows[0]?.week_count ?? 0;
    const upcomingEventsTotal = eventCountRows[0]?.upcoming_total ?? 0;

    // Merge recent activity items
    const activities: DashboardActivityItem[] = [
      ...auditRows.map((r) => ({
        id: `audit-${r.id}`,
        category: categorizeAction(r.action, r.entity_type),
        text: humanizeAuditAction(r.action, r.entity_type, r.metadata),
        actorName: r.actor_name?.trim() || 'Administrator',
        createdAt: r.created_at,
      })),
      ...academicAuditRows.map((r) => ({
        id: `acad-${r.id}`,
        category: 'academic' as const,
        text: `${r.action.replace(/[._]/g, ' ')} on ${r.entity.replace(/_/g, ' ')}`,
        actorName: r.actor_name?.trim() || 'Staff Member',
        createdAt: r.created_at,
      })),
    ]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 6);

    return {
      success: true,
      data: {
        tenantId,
        tenantName,
        currency,
        kpis: {
          activeStudents,
          totalStudents,
          activeTeachers,
          totalStaffHeadcount,
          activeParents,
          totalParents,
          studentAttendanceRate,
          studentPresentToday: todayAtt.present,
          studentMarkedToday: todayAtt.marked,
          staffAttendanceRate,
          staffPresentToday,
          staffMarkedToday,
          activeSections,
          activeClasses,
          pendingApplications: applicantStatsRows[0]?.pending_count ?? 0,
          totalApplications: applicantStatsRows[0]?.total_count ?? 0,
          pendingApprovals: approvalStatsRows[0]?.pending_count ?? 0,
          urgentApprovals: approvalStatsRows[0]?.urgent_count ?? 0,
          feesCollected,
          paymentsCount,
          outstandingFees,
          openInvoicesCount,
          upcomingExams,
          upcomingExamSessions,
          eventsThisWeek,
          upcomingEventsTotal,
        },
        weeklyAttendance,
        weeklyAttendanceAverage,
        monthlyFees,
        recentStudents: recentStudentRows.map((s) => ({
          id: s.id,
          first_name: s.first_name,
          last_name: s.last_name,
          is_active: Boolean(s.is_active ?? true),
          admitted_at: s.admitted_at ?? s.created_at ?? null,
          admission_number: s.admission_number ?? null,
        })),
        recentActivities: activities,
        upcomingEvents: upcomingEventRows.map((e) => ({
          id: e.id,
          title: e.title,
          category: e.category,
          startDate: e.start_date,
          endDate: e.end_date,
          location: e.location,
        })),
        warnings,
      },
    };
  } catch (err) {
    console.error('[getSchoolAdminDashboardData]', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load dashboard snapshot.',
    };
  }
}

export async function getOrgAdminDashboardData(
  tenantSlug: string,
): Promise<{ success: boolean; data?: OrgDashboardSnapshot; error?: string }> {
  const auth = await authorizeServerAction({
    permission: 'staff.directory.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!auth.ok || !auth.target.tenantId) {
    return { success: false, error: auth.ok ? 'Tenant context missing.' : auth.error };
  }

  if (!ADMIN_DASHBOARD_ROLES.has(auth.authContext.baseRole)) {
    return { success: false, error: 'Administrator access is required.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is unavailable.' };
  }

  const orgId = auth.target.tenantId;

  try {
    const [orgRes, schoolsRes] = await Promise.all([
      pool.query<{ id: string; name: string | null }>(
        `SELECT id, name FROM public.tenants WHERE id = $1 LIMIT 1`,
        [orgId],
      ),
      pool.query<{
        id: string;
        name: string;
        slug: string | null;
        status: string;
        student_count: number | null;
        teacher_count: number | null;
        created_at: string;
      }>(
        `SELECT id, name, slug, status, student_count, teacher_count, created_at::text
           FROM public.tenants
          WHERE parent_id = $1 AND type = 'school'
          ORDER BY name ASC`,
        [orgId],
      ),
    ]);

    const schoolIds = schoolsRes.rows.map((s) => s.id);
    const scopeTenantIds = [orgId, ...schoolIds];

    const [adminsRes, studentCountsRes, teacherCountsRes, auditRes] = await Promise.all([
      pool.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
           FROM public.profiles
          WHERE tenant_id = ANY($1::uuid[])
            AND role::text IN ('org_admin', 'school_admin')`,
        [scopeTenantIds],
      ),
      schoolIds.length > 0
        ? pool.query<{ tenant_id: string; total: number }>(
            `SELECT tenant_id, COUNT(*)::int AS total
               FROM public.students
              WHERE tenant_id = ANY($1::uuid[])
                AND COALESCE(is_active, true)
              GROUP BY tenant_id`,
            [schoolIds],
          )
        : Promise.resolve({ rows: [] as Array<{ tenant_id: string; total: number }> }),
      schoolIds.length > 0
        ? pool.query<{ tenant_id: string; total: number }>(
            `SELECT tenant_id, COUNT(*)::int AS total
               FROM public.teachers
              WHERE tenant_id = ANY($1::uuid[])
                AND COALESCE(is_active, true)
              GROUP BY tenant_id`,
            [schoolIds],
          )
        : Promise.resolve({ rows: [] as Array<{ tenant_id: string; total: number }> }),
      pool.query<{
        id: string;
        action: string;
        entity_type: string | null;
        metadata: unknown;
        actor_name: string | null;
        tenant_name: string | null;
        created_at: string;
      }>(
        `SELECT al.id, al.action, al.entity_type, al.metadata,
                p.full_name AS actor_name, t.name AS tenant_name, al.created_at::text
           FROM public.audit_logs al
           LEFT JOIN public.profiles p ON p.id = al.actor_id
           LEFT JOIN public.tenants t ON t.id = al.tenant_id
          WHERE al.tenant_id = ANY($1::uuid[])
          ORDER BY al.created_at DESC
          LIMIT 6`,
        [scopeTenantIds],
      ),
    ]);

    const studentsBySchool = new Map(studentCountsRes.rows.map((r) => [r.tenant_id, r.total]));
    const teachersBySchool = new Map(teacherCountsRes.rows.map((r) => [r.tenant_id, r.total]));

    const schools: OrgDashboardSchoolItem[] = schoolsRes.rows.map((s) => ({
      id: s.id,
      name: s.name,
      slug: s.slug,
      status: s.status,
      studentCount: studentsBySchool.get(s.id) ?? s.student_count ?? 0,
      teacherCount: teachersBySchool.get(s.id) ?? s.teacher_count ?? 0,
      createdAt: s.created_at,
    }));

    const totalStudents = schools.reduce((sum, sc) => sum + sc.studentCount, 0);
    const totalTeachers = schools.reduce((sum, sc) => sum + sc.teacherCount, 0);

    return {
      success: true,
      data: {
        orgId,
        orgName: orgRes.rows[0]?.name?.trim() || tenantSlug,
        totalSchools: schools.length,
        activeSchools: schools.filter((s) => s.status === 'active').length,
        totalStudents,
        totalTeachers,
        adminCount: adminsRes.rows[0]?.total ?? 0,
        schools,
        recentActivities: auditRes.rows.map((r) => ({
          id: r.id,
          category: categorizeAction(r.action, r.entity_type),
          text: r.tenant_name
            ? `${r.tenant_name}: ${humanizeAuditAction(r.action, r.entity_type, r.metadata)}`
            : humanizeAuditAction(r.action, r.entity_type, r.metadata),
          actorName: r.actor_name?.trim() || 'Administrator',
          createdAt: r.created_at,
        })),
      },
    };
  } catch (err) {
    console.error('[getOrgAdminDashboardData]', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load organization dashboard.',
    };
  }
}

export async function getPendingApprovalsCount(tenantSlug: string): Promise<number> {
  const auth = await authorizeServerAction({
    permission: 'staff.directory.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!auth.ok || !auth.target.tenantId) {
    return 0;
  }

  if (!ADMIN_DASHBOARD_ROLES.has(auth.authContext.baseRole)) {
    return 0;
  }

  const pool = getPgPool();
  if (!pool) {
    return 0;
  }

  const tenantId = auth.target.tenantId;

  try {
    const tableCheck = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = 'approval_requests'
       ) AS exists`,
    );

    if (!tableCheck.rows[0]?.exists) {
      return 0;
    }

    const res = await pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
         FROM public.approval_requests
        WHERE status = 'pending'
          AND (
            tenant_id = $1
            OR tenant_id IN (
              SELECT id FROM public.tenants WHERE parent_id = $1 AND type = 'school'
            )
          )`,
      [tenantId],
    );

    return res.rows[0]?.total ?? 0;
  } catch (err) {
    console.warn('[getPendingApprovalsCount]', err);
    return 0;
  }
}

