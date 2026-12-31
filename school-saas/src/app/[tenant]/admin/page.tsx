import { StatCard } from '@/components/super-admin/stat-card';
import { StatusBadge } from '@/components/shared/status-badge';
import {
  Users,
  GraduationCap,
  CalendarCheck,
  Wallet,
  ArrowRight,
  Clock,
  BookOpen,
  UserPlus,
  BarChart3,
  UserCheck,
  UsersRound,
  Layers,
  ClipboardList,
  DollarSign,
  AlertTriangle,
  Trophy,
  Zap,
  Brain,
  CalendarDays,
  Activity,
  TrendingUp,
  History,
  MessageSquare,
  FileCheck2,
} from 'lucide-react';
import Link from 'next/link';
import { requireSchoolAdmin } from '@/lib/auth/guards';
import { tenantPath } from '@/lib/tenant-url';
import {
  getSchoolAdminDashboardData,
  type DashboardActivityItem,
} from '@/lib/actions/admin-dashboard';
import { DashboardCharts } from './_components/dashboard-charts';
import { OrgDashboard } from './_components/org-dashboard';

export const dynamic = 'force-dynamic';

function formatCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `$${Math.round(amount).toLocaleString()}`;
  }
}

function formatRelativeTime(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 'Recent';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatEventDateRange(startIso: string, endIso: string): string {
  const start = new Date(`${startIso.slice(0, 10)}T00:00:00Z`);
  const end = new Date(`${endIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return startIso;
  const startLabel = start.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  if (Number.isNaN(end.getTime()) || startIso.slice(0, 10) === endIso.slice(0, 10)) {
    return startLabel;
  }
  const endLabel = end.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return `${startLabel} – ${endLabel}`;
}

const quickActions = [
  { label: 'Direct Admission', href: '/students/admissions', icon: UserPlus, color: 'emerald' },
  { label: 'Applications', href: '/students/applications', icon: FileCheck2, color: 'indigo' },
  { label: 'Staff Directory', href: '/staff', icon: UsersRound, color: 'blue' },
  { label: 'Bursary & Fees', href: '/bursary', icon: DollarSign, color: 'amber' },
  { label: 'Attendance', href: '/attendance', icon: CalendarCheck, color: 'green' },
  { label: 'Approvals', href: '/approvals', icon: ClipboardList, color: 'orange' },
  { label: 'School Calendar', href: '/academics/calendar', icon: CalendarDays, color: 'pink' },
  { label: 'Communication', href: '/communication', icon: MessageSquare, color: 'purple' },
  { label: 'Audit Logs', href: '/audit-logs', icon: History, color: 'teal' },
  { label: 'AI Assistant', href: '/ai-assistant', icon: Brain, color: 'accent' },
];

const colorMap: Record<string, string> = {
  emerald: 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400',
  blue: 'bg-blue-500/10 hover:bg-blue-500/20 text-blue-400',
  amber: 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-400',
  purple: 'bg-purple-500/10 hover:bg-purple-500/20 text-purple-400',
  teal: 'bg-teal-500/10 hover:bg-teal-500/20 text-teal-400',
  green: 'bg-green-500/10 hover:bg-green-500/20 text-green-400',
  orange: 'bg-orange-500/10 hover:bg-orange-500/20 text-orange-400',
  pink: 'bg-pink-500/10 hover:bg-pink-500/20 text-pink-400',
  indigo: 'bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400',
  accent: 'bg-[hsl(var(--accent)/0.1)] hover:bg-[hsl(var(--accent)/0.2)] text-[hsl(var(--accent))]',
};

const eventTypeColors: Record<string, string> = {
  exam: 'bg-red-500/15 text-red-400',
  meeting: 'bg-blue-500/15 text-blue-400',
  event: 'bg-emerald-500/15 text-emerald-400',
  holiday: 'bg-amber-500/15 text-amber-400',
  term: 'bg-purple-500/15 text-purple-400',
  ceremony: 'bg-pink-500/15 text-pink-400',
};

const activityStyleMap: Record<
  DashboardActivityItem['category'],
  { icon: typeof Activity; color: string; bg: string }
> = {
  admission: { icon: UserPlus, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
  finance: { icon: DollarSign, color: 'text-blue-400', bg: 'bg-blue-500/10' },
  approval: { icon: ClipboardList, color: 'text-amber-400', bg: 'bg-amber-500/10' },
  attendance: { icon: CalendarCheck, color: 'text-purple-400', bg: 'bg-purple-500/10' },
  academic: { icon: BookOpen, color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
  system: { icon: Activity, color: 'text-zinc-300', bg: 'bg-zinc-500/15' },
};

export default async function SchoolDashboardPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const { school } = await requireSchoolAdmin(tenant);
  const basePath = tenantPath(tenant, '/admin');

  if (school.type === 'organization') {
    return (
      <OrgDashboard
        tenant={tenant}
        orgId={school.id}
        orgName={school.name ?? tenant}
      />
    );
  }

  const snapshotRes = await getSchoolAdminDashboardData(tenant);
  const dataLoadWarning = !snapshotRes.success || (snapshotRes.data?.warnings.length ?? 0) > 0;
  const snapshot = snapshotRes.data;

  const kpis = snapshot?.kpis ?? {
    activeStudents: 0,
    totalStudents: 0,
    activeTeachers: 0,
    totalStaffHeadcount: 0,
    activeParents: 0,
    totalParents: 0,
    studentAttendanceRate: 0,
    studentPresentToday: 0,
    studentMarkedToday: 0,
    staffAttendanceRate: 0,
    staffPresentToday: 0,
    staffMarkedToday: 0,
    activeSections: 0,
    activeClasses: 0,
    pendingApplications: 0,
    totalApplications: 0,
    pendingApprovals: 0,
    urgentApprovals: 0,
    feesCollected: 0,
    paymentsCount: 0,
    outstandingFees: 0,
    openInvoicesCount: 0,
    upcomingExams: 0,
    upcomingExamSessions: 0,
    eventsThisWeek: 0,
    upcomingEventsTotal: 0,
  };

  const currency = snapshot?.currency ?? 'USD';
  const weeklyAttendance = snapshot?.weeklyAttendance ?? [];
  const weeklyAttendanceAverage = snapshot?.weeklyAttendanceAverage ?? null;
  const monthlyFees = snapshot?.monthlyFees ?? [];
  const recentStudents = snapshot?.recentStudents ?? [];
  const recentActivities = snapshot?.recentActivities ?? [];
  const upcomingEvents = snapshot?.upcomingEvents ?? [];

  const hasAttendanceData = weeklyAttendance.some((d) => d.marked > 0);
  const hasFeeData = monthlyFees.some((m) => m.collected > 0 || m.pending > 0);

  const kpiCards = [
    {
      title: 'Total Students',
      value: kpis.activeStudents.toLocaleString(),
      icon: Users,
      subtitle:
        kpis.totalStudents > kpis.activeStudents
          ? `${kpis.totalStudents.toLocaleString()} total records`
          : 'Active enrollments',
      accentColor: 'hsl(250, 90%, 65%)',
      href: `${basePath}/students`,
    },
    {
      title: 'Total Teachers',
      value: kpis.activeTeachers.toLocaleString(),
      icon: GraduationCap,
      subtitle:
        kpis.totalStaffHeadcount > kpis.activeTeachers
          ? `${kpis.totalStaffHeadcount.toLocaleString()} total active staff`
          : 'Active faculty',
      accentColor: 'hsl(142, 71%, 45%)',
      href: `${basePath}/staff/teachers`,
    },
    {
      title: 'Registered Parents',
      value: kpis.activeParents.toLocaleString(),
      icon: UserCheck,
      subtitle:
        kpis.totalParents > kpis.activeParents
          ? `${kpis.totalParents.toLocaleString()} total contacts`
          : 'Active guardians',
      accentColor: 'hsl(217, 91%, 60%)',
      href: `${basePath}/parents`,
    },
    {
      title: 'Student Attendance',
      value: kpis.studentMarkedToday > 0 ? `${kpis.studentAttendanceRate}%` : '—',
      icon: CalendarCheck,
      subtitle:
        kpis.studentMarkedToday > 0
          ? `${kpis.studentPresentToday}/${kpis.studentMarkedToday} present today`
          : 'Not marked today',
      statusTone:
        kpis.studentMarkedToday > 0 && kpis.studentAttendanceRate < 80
          ? ('warning' as const)
          : ('neutral' as const),
      accentColor: 'hsl(38, 92%, 50%)',
      href: `${basePath}/attendance`,
    },
    {
      title: 'Staff Attendance',
      value: kpis.staffMarkedToday > 0 ? `${kpis.staffAttendanceRate}%` : '—',
      icon: Activity,
      subtitle:
        kpis.staffMarkedToday > 0
          ? `${kpis.staffPresentToday}/${kpis.staffMarkedToday} marked today`
          : 'Not marked today',
      accentColor: 'hsl(168, 76%, 42%)',
      href: `${basePath}/staff/attendance`,
    },
    {
      title: 'Classes & Sections',
      value: kpis.activeSections.toLocaleString(),
      icon: Layers,
      subtitle: `${kpis.activeClasses.toLocaleString()} grade classes`,
      accentColor: 'hsl(280, 87%, 65%)',
      href: `${basePath}/academics/classes`,
    },
    {
      title: 'Pending Applications',
      value: kpis.pendingApplications.toLocaleString(),
      icon: UserPlus,
      subtitle: `${kpis.totalApplications.toLocaleString()} total applications`,
      accentColor: 'hsl(38, 92%, 50%)',
      href: `${basePath}/students/applications`,
    },
    {
      title: 'Pending Approvals',
      value: kpis.pendingApprovals.toLocaleString(),
      icon: ClipboardList,
      subtitle:
        kpis.urgentApprovals > 0
          ? `${kpis.urgentApprovals} urgent priority`
          : kpis.pendingApprovals === 0
            ? 'All caught up'
            : 'Awaiting review',
      statusTone: kpis.urgentApprovals > 0 ? ('danger' as const) : ('neutral' as const),
      accentColor: 'hsl(0, 84%, 60%)',
      href: `${basePath}/approvals`,
    },
    {
      title: 'Fees Collected',
      value: formatCurrency(kpis.feesCollected, currency),
      icon: Wallet,
      subtitle: `${kpis.paymentsCount.toLocaleString()} recorded payment${kpis.paymentsCount === 1 ? '' : 's'}`,
      accentColor: 'hsl(142, 71%, 45%)',
      href: `${basePath}/bursary`,
    },
    {
      title: 'Outstanding Fees',
      value: formatCurrency(kpis.outstandingFees, currency),
      icon: DollarSign,
      subtitle: `${kpis.openInvoicesCount.toLocaleString()} open invoice${kpis.openInvoicesCount === 1 ? '' : 's'}`,
      statusTone: kpis.outstandingFees > 0 ? ('warning' as const) : ('neutral' as const),
      accentColor: 'hsl(0, 84%, 60%)',
      href: `${basePath}/bursary`,
    },
    {
      title: 'Upcoming Exams',
      value: kpis.upcomingExams.toLocaleString(),
      icon: BarChart3,
      subtitle: `${kpis.upcomingExamSessions} active or upcoming session${kpis.upcomingExamSessions === 1 ? '' : 's'}`,
      accentColor: 'hsl(250, 90%, 65%)',
      href: `${basePath}/academics/examinations`,
    },
    {
      title: 'Events This Week',
      value: kpis.eventsThisWeek.toLocaleString(),
      icon: Trophy,
      subtitle: `${kpis.upcomingEventsTotal} upcoming scheduled`,
      accentColor: 'hsl(168, 76%, 42%)',
      href: `${basePath}/academics/calendar`,
    },
  ];

  return (
    <div className="space-y-6 max-w-[1600px] min-w-0">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] truncate">
            Dashboard
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Welcome back to{' '}
            <span className="font-medium text-[hsl(var(--text-primary))]">
              {snapshot?.tenantName ?? school.name ?? tenant}
            </span>
            . Here is your live school overview.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href={`${basePath}/reports`}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] sm:min-h-[40px] rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all whitespace-nowrap"
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>Reports</span>
          </Link>
          <Link
            href={`${basePath}/students/admissions`}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] sm:min-h-[40px] rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>Admit Student</span>
          </Link>
        </div>
      </div>

      {dataLoadWarning && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-700 dark:text-amber-300"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {snapshotRes.error
              ? snapshotRes.error
              : 'Some school metrics could not be loaded cleanly. Showing verified records.'}
          </span>
        </div>
      )}

      {/* KPI Grid — 2 cols mobile, 3 tablet, 4 desktop, 6 xl */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {kpiCards.map((card, i) => (
          <StatCard
            key={card.title}
            title={card.title}
            value={card.value}
            icon={card.icon}
            subtitle={card.subtitle}
            statusTone={card.statusTone}
            accentColor={card.accentColor}
            href={card.href}
            delay={i * 30}
          />
        ))}
      </div>

      {/* Charts Row */}
      <DashboardCharts
        attendanceData={weeklyAttendance}
        weeklyAverage={weeklyAttendanceAverage}
        hasAttendanceData={hasAttendanceData}
        feeData={monthlyFees}
        hasFeeData={hasFeeData}
        currency={currency}
        basePath={basePath}
      />

      {/* Middle Row: Recent Admissions + Activities + Upcoming Events */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Recently Admitted */}
        <div className="glass-card min-w-0 animate-fade-in" style={{ animationDelay: '260ms' }}>
          <div className="flex items-center justify-between gap-2 p-4 sm:p-5 border-b border-[hsl(var(--border))]">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Recent Admissions
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                Latest enrolled students
              </p>
            </div>
            <Link
              href={`${basePath}/students`}
              className="flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline shrink-0 py-1"
            >
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="p-3 space-y-1">
            {recentStudents.length === 0 ? (
              <div className="py-8 text-center px-3 space-y-2">
                <Users className="w-7 h-7 text-[hsl(var(--text-tertiary))] mx-auto opacity-50" />
                <p className="text-sm text-[hsl(var(--text-tertiary))]">
                  No students admitted yet.
                </p>
                <Link
                  href={`${basePath}/students/admissions`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline"
                >
                  Admit first student <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              recentStudents.map((student) => {
                const fullName =
                  `${student.first_name ?? ''} ${student.last_name ?? ''}`.trim() || 'Student';
                return (
                  <Link
                    key={student.id}
                    href={`${basePath}/students/${student.id}`}
                    className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary)/0.5)] transition-colors"
                  >
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[hsl(var(--accent)/0.2)] to-[hsl(var(--info)/0.2)] flex items-center justify-center text-[hsl(var(--accent))] text-xs font-bold shrink-0">
                      {(student.first_name?.[0] ?? '?').toUpperCase()}
                      {(student.last_name?.[0] ?? '').toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[hsl(var(--text-primary))] truncate">
                        {fullName}
                      </p>
                      <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1.5 mt-0.5 truncate tabular-nums">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>
                          {student.admitted_at
                            ? new Date(student.admitted_at).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                              })
                            : 'Admitted'}
                        </span>
                        {student.admission_number && (
                          <span className="text-[11px] opacity-80">
                            · {student.admission_number}
                          </span>
                        )}
                      </p>
                    </div>
                    <StatusBadge status={student.is_active ? 'active' : 'inactive'} />
                  </Link>
                );
              })
            )}
          </div>
        </div>

        {/* Recent Activity Feed */}
        <div className="glass-card min-w-0 animate-fade-in" style={{ animationDelay: '300ms' }}>
          <div className="flex items-center justify-between gap-2 p-4 sm:p-5 border-b border-[hsl(var(--border))]">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Recent Activity
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                Live school audit trail
              </p>
            </div>
            <Link
              href={`${basePath}/audit-logs`}
              className="flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline shrink-0 py-1"
            >
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="p-3 space-y-1">
            {recentActivities.length === 0 ? (
              <div className="py-8 text-center px-3 space-y-2">
                <History className="w-7 h-7 text-[hsl(var(--text-tertiary))] mx-auto opacity-50" />
                <p className="text-sm text-[hsl(var(--text-tertiary))]">
                  No recent activity recorded yet.
                </p>
              </div>
            ) : (
              recentActivities.map((activity) => {
                const style = activityStyleMap[activity.category] ?? activityStyleMap.system;
                const Icon = style.icon;
                return (
                  <div
                    key={activity.id}
                    className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary)/0.5)] transition-colors"
                  >
                    <div
                      className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${style.bg}`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${style.color}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-[hsl(var(--text-primary))] leading-relaxed line-clamp-2">
                        {activity.text}
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-1 flex items-center gap-1.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {activity.actorName} · {formatRelativeTime(activity.createdAt)}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Upcoming Events */}
        <div
          className="glass-card min-w-0 md:col-span-2 xl:col-span-1 animate-fade-in"
          style={{ animationDelay: '340ms' }}
        >
          <div className="flex items-center justify-between gap-2 p-4 sm:p-5 border-b border-[hsl(var(--border))]">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Upcoming Events
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                From the academic calendar
              </p>
            </div>
            <Link
              href={`${basePath}/academics/calendar`}
              className="flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline shrink-0 py-1"
            >
              Calendar <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="p-3 space-y-1">
            {upcomingEvents.length === 0 ? (
              <div className="py-8 text-center px-3 space-y-2">
                <CalendarDays className="w-7 h-7 text-[hsl(var(--text-tertiary))] mx-auto opacity-50" />
                <p className="text-sm text-[hsl(var(--text-tertiary))]">
                  No upcoming events scheduled.
                </p>
                <Link
                  href={`${basePath}/academics/calendar`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline"
                >
                  Schedule an event <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              upcomingEvents.map((event) => {
                const catKey = event.category.toLowerCase();
                return (
                  <Link
                    key={event.id}
                    href={`${basePath}/academics/calendar`}
                    className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary)/0.5)] transition-colors"
                  >
                    <div
                      className={`mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider shrink-0 ${
                        eventTypeColors[catKey] ?? 'bg-zinc-500/15 text-zinc-400'
                      }`}
                    >
                      {event.category}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[hsl(var(--text-primary))] leading-tight truncate">
                        {event.title}
                      </p>
                      <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 flex items-center gap-1.5 truncate">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{formatEventDateRange(event.startDate, event.endDate)}</span>
                        {event.location && (
                          <span className="truncate">· {event.location}</span>
                        )}
                      </p>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* AI Assistant Teaser */}
      <div
        className="glass-card p-4 sm:p-5 animate-fade-in relative overflow-hidden"
        style={{ animationDelay: '380ms' }}
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 relative">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-[hsl(var(--accent)/0.2)] to-[hsl(var(--info)/0.2)] flex items-center justify-center shrink-0">
            <Brain className="w-6 h-6 text-[hsl(var(--accent))]" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
              AI Administration Assistant
              <span className="px-2 py-0.5 rounded-md bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] text-[10px] font-bold uppercase tracking-wider">
                Beta
              </span>
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
              Summarize attendance trends, review operational alerts, draft communications, and surface academic insights across your school.
            </p>
          </div>
          <Link
            href={`${basePath}/ai-assistant`}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] sm:min-h-[40px] rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--info))] text-white text-sm font-medium hover:opacity-90 transition-opacity shrink-0 whitespace-nowrap"
          >
            <Zap className="w-4 h-4 shrink-0" />
            <span>Open Assistant</span>
          </Link>
        </div>
      </div>

      {/* Quick Actions */}
      <div>
        <h2 className="text-xs font-semibold text-[hsl(var(--text-secondary))] uppercase tracking-wider mb-3">
          Quick Actions
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {quickActions.map((action, i) => {
            const colorClass = colorMap[action.color] || colorMap.accent;
            const Icon = action.icon;
            return (
              <Link
                key={action.label}
                href={`${basePath}${action.href}`}
                className="glass-card p-3.5 flex items-center sm:flex-col sm:text-center gap-3 sm:gap-2.5 group hover:border-[hsl(var(--border-hover))] transition-all animate-fade-in min-h-[56px]"
                style={{ animationDelay: `${420 + i * 25}ms` }}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${colorClass}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-xs font-medium text-[hsl(var(--text-secondary))] group-hover:text-[hsl(var(--text-primary))] leading-tight truncate">
                  {action.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
