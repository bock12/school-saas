/**
 * Staff Dashboard (HCM) - Server Component
 * Displays workforce metrics, modules, and action center
 */

import Link from 'next/link';
import {
  UsersRound, Briefcase, UserPlus, Users, GraduationCap, Shield, Layers, BookOpen,
  CalendarCheck, Clock, BarChart3, DollarSign, FileText, ClipboardList, Award,
  LayoutGrid, ArrowUpRight, ChevronRight, Plus, Download, CheckSquare, Settings,
  AlertTriangle, CheckCircle2, TrendingUp, Sparkles, UserCheck, ShieldCheck,
  Building, Activity, ArrowRight, BellRing, HeartHandshake, Eye, FileSpreadsheet,
  XCircle, Check
} from 'lucide-react';
import {
  getStaffDashboardStats,
  getPendingLeaveRequests,
  getExpiringContracts,
  getDailyAttendanceStats,
} from '@/lib/actions/staff';
import { getStaffDashboardExtras } from '@/lib/actions/staff-hcm';
import { ActiveTabs } from './_components/hcm-modules-client';
import { ActionCenterClient } from './_components/action-center-client';
import { requireSchoolAdmin } from '@/lib/auth/guards';
import type { StaffDashboardStats, DailyAttendanceStats, PendingLeaveRequest, ExpiringContract } from '@/lib/types/staff';

export const dynamic = 'force-dynamic';

export default async function StaffDashboardPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;

  if (!tenant) {
    return null;
  }

  const { school } = await requireSchoolAdmin(tenant);

  // Fetch all data in parallel
  const [
    stats,
    leaveRequests,
    expiringContracts,
    attendance,
    extrasRes,
  ] = await Promise.allSettled([
    getStaffDashboardStats(school.id),
    getPendingLeaveRequests(school.id, 5),
    getExpiringContracts(school.id, 30, 5),
    getDailyAttendanceStats(school.id),
    getStaffDashboardExtras(tenant),
  ]);

  // Extract results, using defaults where data fetch failed
  const dashboardStats: StaffDashboardStats = stats.status === 'fulfilled' ? stats.value : {
    totalTeachers: 0,
    activeTeachers: 0,
    departmentBreakdown: [],
    vacancyCount: 0,
    pendingApplications: 0,
  };

  const leaveData = leaveRequests.status === 'fulfilled' ? leaveRequests.value : { requests: [], count: 0 };
  const contractsData = expiringContracts.status === 'fulfilled' ? expiringContracts.value : { contracts: [] };
  const attendanceData: DailyAttendanceStats = attendance.status === 'fulfilled' ? attendance.value : {
    totalStaff: 0,
    present: 0,
    absent: 0,
    onLeave: 0,
    late: 0,
    overallRate: 0,
  };
  const extras = extrasRes.status === 'fulfilled' ? extrasRes.value : {
    totalHeadcount: dashboardStats.totalTeachers,
    teachingCount: dashboardStats.totalTeachers,
    supportCount: 0,
    positionCount: 0,
    attendanceRate: attendanceData.overallRate,
    presentToday: attendanceData.present,
    lateToday: attendanceData.late,
    absentToday: attendanceData.absent,
    onLeaveToday: attendanceData.onLeave,
    currentUserStaffName: 'Staff Member',
    currentUserStaffId: '',
  };

  const totalHeadcount = extras.totalHeadcount || dashboardStats.totalTeachers;
  const teachingCount = extras.teachingCount;
  const supportCount = extras.supportCount;
  const teachingPct = totalHeadcount > 0 ? Math.round((teachingCount / totalHeadcount) * 100) : 0;
  const supportPct = totalHeadcount > 0 ? Math.max(0, 100 - teachingPct) : 0;

  const attendanceRate = extras.attendanceRate;

  return (
    <div className="space-y-8 max-w-[1600px] animate-fade-in pb-10">
      {/* Title Bar - Server Rendered */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[hsl(var(--text-primary))]">
            Human Capital Management (HCM)
          </h1>
          {totalHeadcount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold mt-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {totalHeadcount} Active Staff
            </span>
          )}
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
            Workforce directory, teacher allocations, real-time attendance, and employment compliance.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <Link
            href={`/${tenant}/admin/staff/employees`}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs sm:text-sm font-bold shadow-lg shadow-[hsl(var(--accent)/0.25)] transition-all active:scale-95 shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Employee</span>
          </Link>
          <Link
            href={`/${tenant}/admin/staff/attendance`}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] text-xs sm:text-sm font-bold transition-all active:scale-95 shrink-0"
          >
            <CheckSquare className="w-4 h-4 text-[hsl(var(--accent))]" />
            <span>Attendance Pulse</span>
          </Link>
        </div>
      </div>

      {/* Active Tabs - Client Component for tab highlighting */}
      <ActiveTabs
        vacancyCount={dashboardStats.vacancyCount}
        pendingLeaveCount={leaveData.count}
        employeesOnCampus={extras.presentToday}
      />

      {/* SECTION 1: High-Level Executive KPI Roster */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {/* KPI 1: Headcount */}
        <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] bg-gradient-to-br from-blue-500/10 via-transparent to-transparent shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Total Headcount</p>
              <p className="text-3xl sm:text-4xl font-black text-[hsl(var(--text-primary))] mt-1">{totalHeadcount}</p>
            </div>
            <div className="p-3 rounded-2xl bg-blue-500/15 text-blue-400 border border-blue-500/20 shrink-0">
              <UsersRound className="w-5 h-5" />
            </div>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-[hsl(var(--border))]">
            <div className="flex items-center justify-between text-xs text-[hsl(var(--text-secondary))] font-medium">
              <span>{teachingCount} Teaching ({teachingPct}%)</span>
              <span>{supportCount} Support ({supportPct}%)</span>
            </div>
            <div className="flex h-1.5 rounded-full overflow-hidden bg-[hsl(var(--bg-tertiary))]">
              <div className="bg-blue-500" style={{ width: `${teachingPct}%` }} />
              <div className="bg-teal-400" style={{ width: `${supportPct}%` }} />
            </div>
          </div>
        </div>

        {/* KPI 2: Live Attendance */}
        <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] bg-gradient-to-br from-emerald-500/10 via-transparent to-transparent shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Live Attendance</p>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <p className="text-3xl sm:text-4xl font-black text-emerald-400 mt-1">{attendanceRate}%</p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/20 shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))]">
            <div className="flex items-center justify-between">
              <span>{extras.presentToday} Present On Campus</span>
              <span className="text-emerald-400 font-bold">{extras.lateToday} Late / {extras.absentToday} Absent</span>
            </div>
          </div>
        </div>

        {/* KPI 3: Compliance & Contracts */}
        <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] bg-gradient-to-br from-rose-500/10 via-transparent to-transparent shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Contract Renewals</p>
              <p className="text-3xl sm:text-4xl font-black text-rose-400 mt-1">{contractsData.contracts.length} Staff</p>
            </div>
            <div className="p-3 rounded-2xl bg-rose-500/15 text-rose-400 border border-rose-500/20 shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))]">
            <div className="flex items-center justify-between">
              <span className={contractsData.contracts.length > 0 ? 'text-rose-400 font-bold' : ''}>
                {contractsData.contracts.length > 0 ? 'Action Needed' : 'All Current'}
              </span>
              <span>{contractsData.contracts.length > 0 ? '< 30 Days' : 'On Track'}</span>
            </div>
          </div>
        </div>

        {/* KPI 4: Recruitment & Hiring */}
        <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] bg-gradient-to-br from-indigo-500/10 via-transparent to-transparent shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Active Hiring</p>
              <p className="text-3xl sm:text-4xl font-black text-indigo-400 mt-1">{dashboardStats.vacancyCount} Roles</p>
            </div>
            <div className="p-3 rounded-2xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/20 shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))]">
            <div className="flex items-center justify-between">
              <span>{dashboardStats.pendingApplications} Applicants Total</span>
              <span className="text-indigo-400 font-bold">In {dashboardStats.vacancyCount > 0 ? 'Process' : 'Review'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: Functional Module Hub - Renders directly (data-driven) */}
      <ModuleHub
        tenant={tenant}
        totalTeachers={totalHeadcount}
        positionCount={extras.positionCount}
        attendanceRate={attendanceRate}
        departmentBreakdown={dashboardStats.departmentBreakdown}
        vacancyCount={dashboardStats.vacancyCount}
        pendingLeaveCount={leaveData.count}
        expiringContractCount={contractsData.contracts.length}
        employeesOnCampus={extras.presentToday}
      />

      {/* SECTION 3: Action Center - Client Component for interactive approvals */}
      <ActionCenterClient
        tenant={tenant}
        pendingLeaveRequests={leaveData.requests as PendingLeaveRequest[]}
        expiringContracts={contractsData.contracts as ExpiringContract[]}
      />
    </div>
  );
}

/**
 * Module Hub - Pure presentational component that can render on server
 */
function ModuleHub({
  tenant,
  totalTeachers,
  positionCount,
  attendanceRate,
  departmentBreakdown,
  vacancyCount,
  pendingLeaveCount,
  expiringContractCount,
  employeesOnCampus,
}: {
  tenant: string;
  totalTeachers: number;
  positionCount: number;
  attendanceRate: number;
  departmentBreakdown: StaffDashboardStats['departmentBreakdown'];
  vacancyCount: number;
  pendingLeaveCount: number;
  expiringContractCount: number;
  employeesOnCampus: number;
}) {
  // Functional Module Hub Tiles
  const hcmModules = [
    {
      title: 'Staff Directory',
      count: `${totalTeachers} Employees`,
      desc: 'Unified master roster of teaching faculty and support personnel',
      href: `/${tenant}/admin/staff/employees`,
      icon: Users,
      color: 'from-blue-500/15 to-blue-600/5 text-blue-400 border-blue-500/20',
      badge: 'Unified',
      badgeColor: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    },
    {
      title: 'Department Structure',
      count: `${departmentBreakdown.length} Departments`,
      desc: 'Organize academic faculties, administrative branches and department chairs',
      href: `/${tenant}/admin/staff/departments`,
      icon: Layers,
      color: 'from-purple-500/15 to-purple-600/5 text-purple-400 border-purple-500/20',
      badge: 'Active',
      badgeColor: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
    },
    {
      title: 'Positions & Roles',
      count: `${positionCount} Positions`,
      desc: 'Job architecture, structural titles and permission scope mapping',
      href: `/${tenant}/admin/staff/positions`,
      icon: BookOpen,
      color: 'from-teal-500/15 to-teal-600/5 text-teal-400 border-teal-500/20',
      badge: 'RBAC Mapped',
      badgeColor: 'bg-teal-500/10 text-teal-400 border-teal-500/20',
    },
    {
      title: 'Live Attendance',
      count: `${attendanceRate}% Today`,
      desc: 'Real-time check-ins, RFID terminals and campus attendance registers',
      href: `/${tenant}/admin/staff/attendance`,
      icon: CalendarCheck,
      color: 'from-emerald-500/15 to-emerald-600/5 text-emerald-400 border-emerald-500/20',
      badge: `${employeesOnCampus} Present`,
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    },
    {
      title: 'Leave & Absence Desk',
      count: `${pendingLeaveCount} Pending`,
      desc: 'Leave requests approval workflows, medical leaves and annual quotas',
      href: `/${tenant}/admin/staff/leave`,
      icon: Clock,
      color: 'from-amber-500/15 to-amber-600/5 text-amber-400 border-amber-500/20',
      badge: pendingLeaveCount > 0 ? 'Action Needed' : 'Review',
      badgeColor: pendingLeaveCount > 0 ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' : 'bg-slate-500/10 text-slate-400 border-slate-500/20',
    },
    {
      title: 'Contracts & Compliance',
      count: `${expiringContractCount} Expiring`,
      desc: 'Employment agreements, tenure compliance and upcoming renewals',
      href: `/${tenant}/admin/staff/contracts`,
      icon: ClipboardList,
      color: 'from-rose-500/15 to-rose-600/5 text-rose-400 border-rose-500/20',
      badge: expiringContractCount > 0 ? '< 30 Days' : 'Current',
      badgeColor: expiringContractCount > 0 ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    },
    {
      title: 'Recruitment & Hiring',
      count: `${vacancyCount} Vacancies`,
      desc: 'Job postings, candidate screening pipelines and onboarding offers',
      href: `/${tenant}/admin/staff/recruitment`,
      icon: Briefcase,
      color: 'from-indigo-500/15 to-indigo-600/5 text-indigo-400 border-indigo-500/20',
      badge: vacancyCount > 0 ? 'Openings' : 'No Openings',
      badgeColor: vacancyCount > 0 ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20' : 'bg-slate-500/10 text-slate-400 border-slate-500/20',
    },
    {
      title: 'Payroll & Compensation',
      count: 'Grade Scales',
      desc: 'Salary bands, tax identifiers, pension codes and bank ledger files',
      href: `/${tenant}/admin/staff/payroll`,
      icon: DollarSign,
      color: 'from-green-500/15 to-green-600/5 text-green-400 border-green-500/20',
      badge: 'Cycle Ready',
      badgeColor: 'bg-green-500/10 text-green-400 border-green-500/20',
    },
  ];

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-[hsl(var(--text-primary))] flex items-center gap-2">
            <LayoutGrid className="w-5 h-5 text-[hsl(var(--accent))]" />
            Workforce Management Hub
          </h2>
          <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
            Access core operational modules, employee rosters, attendance registers, and compliance files
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {hcmModules.map((mod) => {
          const Icon = mod.icon;
          return (
            <Link
              key={mod.title}
              href={mod.href}
              className="glass-card p-5 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)] hover:-translate-y-1 transition-all duration-300 shadow-sm flex flex-col justify-between space-y-4 group"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className={`p-3 rounded-2xl border bg-gradient-to-br ${mod.color} group-hover:scale-105 transition-transform shrink-0`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${mod.badgeColor} shrink-0`}>
                    {mod.badge}
                  </span>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] group-hover:text-[hsl(var(--accent))] transition-colors flex items-center justify-between">
                    <span>{mod.title}</span>
                    <ArrowUpRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity text-[hsl(var(--accent))]" />
                  </h3>
                  <p className="text-xs font-black text-[hsl(var(--accent))] mt-0.5">{mod.count}</p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-1 leading-snug line-clamp-2">
                    {mod.desc}
                  </p>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
