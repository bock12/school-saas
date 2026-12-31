'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Plus,
  Search,
  Star,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  createStaffAppraisal,
  getHrLeaveRequests,
  getStaffAppraisalsWorkspace,
  getStaffDashboardExtras,
  submitLeaveRequest,
  type HrLeaveRequestItem,
  type StaffAppraisalRow,
  type StaffDashboardExtras,
} from '@/lib/actions/staff-hcm';
import { approveLeaveRequest, rejectLeaveRequest } from '@/lib/actions/staff';

type ActiveTab = 'leave' | 'appraisals';
type LeaveFilter = 'all' | 'pending' | 'approved' | 'rejected';

const LEAVE_TYPES = [
  'Annual Leave',
  'Sick Leave',
  'Maternity Leave',
  'Paternity Leave',
  'Emergency Leave',
  'Study Leave',
  'Unpaid Leave',
];

const APPRAISAL_RATINGS = [
  'Exceeds Expectations',
  'Meets Expectations',
  'Developing',
  'Needs Improvement',
];

function getTodayIso(): string {
  return new Date().toISOString().split('T')[0];
}

export default function HRPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [activeTab, setActiveTab] = useState<ActiveTab>('leave');
  const [leaveFilter, setLeaveFilter] = useState<LeaveFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);

  const [extras, setExtras] = useState<StaffDashboardExtras | null>(null);
  const [leaveRequests, setLeaveRequests] = useState<HrLeaveRequestItem[]>([]);
  const [appraisals, setAppraisals] = useState<StaffAppraisalRow[]>([]);
  const [avgScore, setAvgScore] = useState(0);
  const [staffOptions, setStaffOptions] = useState<
    Array<{ id: string; name: string; position: string; dept: string }>
  >([]);

  // Leave Modal state
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [savingLeave, setSavingLeave] = useState(false);
  const [leaveStaffId, setLeaveStaffId] = useState('');
  const [leaveStaffName, setLeaveStaffName] = useState('');
  const [leaveType, setLeaveType] = useState('Annual Leave');
  const [startDate, setStartDate] = useState(getTodayIso);
  const [endDate, setEndDate] = useState(getTodayIso);
  const [leaveReason, setLeaveReason] = useState('');

  // Appraisal Modal state
  const [isAppraisalModalOpen, setIsAppraisalModalOpen] = useState(false);
  const [savingAppraisal, setSavingAppraisal] = useState(false);
  const [appraisalStaffId, setAppraisalStaffId] = useState('');
  const [appraisalScore, setAppraisalScore] = useState('88');
  const [appraisalRating, setAppraisalRating] = useState('Exceeds Expectations');
  const [appraisalCycle, setAppraisalCycle] = useState('Annual 2025/2026');
  const [appraisalFeedback, setAppraisalFeedback] = useState('');

  const loadWorkspace = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const [extrasRes, leaveRes, appraisalRes] = await Promise.all([
        getStaffDashboardExtras(tenant),
        getHrLeaveRequests(tenant, 80),
        getStaffAppraisalsWorkspace(tenant),
      ]);

      setExtras(extrasRes);

      if (!leaveRes.success) {
        setErrorMsg(leaveRes.error || 'Failed to load HR leave requests.');
      } else {
        setLeaveRequests(leaveRes.requests);
      }

      if (!appraisalRes.success) {
        setErrorMsg((prev) => prev || appraisalRes.error || 'Failed to load appraisals.');
      } else {
        setAppraisals(appraisalRes.appraisals);
        setAvgScore(appraisalRes.avgScore);
        setStaffOptions(appraisalRes.staffOptions);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load HR workspace.');
    } finally {
      setLoading(false);
    }
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace]);

  const pendingLeaveCount = useMemo(
    () => leaveRequests.filter((r) => r.status === 'pending').length,
    [leaveRequests],
  );

  const filteredLeave = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return leaveRequests.filter((req) => {
      if (leaveFilter !== 'all' && req.status !== leaveFilter) return false;
      if (!q) return true;
      return (
        req.name.toLowerCase().includes(q) ||
        req.type.toLowerCase().includes(q) ||
        req.dept.toLowerCase().includes(q) ||
        req.role.toLowerCase().includes(q)
      );
    });
  }, [leaveRequests, leaveFilter, searchQuery]);

  const filteredAppraisals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return appraisals;
    return appraisals.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.position.toLowerCase().includes(q) ||
        a.dept.toLowerCase().includes(q) ||
        a.rating.toLowerCase().includes(q) ||
        a.cycle.toLowerCase().includes(q),
    );
  }, [appraisals, searchQuery]);

  const handleApproveLeave = async (req: HrLeaveRequestItem) => {
    setActionId(req.id);
    setBanner(null);
    const res = await approveLeaveRequest(req.id, tenant, undefined, `Approved for ${req.name}`);
    setActionId(null);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Failed to approve leave request.' });
      return;
    }

    setLeaveRequests((prev) =>
      prev.map((item) => (item.id === req.id ? { ...item, status: 'approved' } : item)),
    );
    setBanner({ tone: 'success', text: `Approved ${req.type} for ${req.name}.` });
  };

  const handleRejectLeave = async (req: HrLeaveRequestItem) => {
    setActionId(req.id);
    setBanner(null);
    const res = await rejectLeaveRequest(req.id, tenant, 'Declined by HR administrator');
    setActionId(null);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Failed to decline leave request.' });
      return;
    }

    setLeaveRequests((prev) =>
      prev.map((item) => (item.id === req.id ? { ...item, status: 'rejected' } : item)),
    );
    setBanner({ tone: 'success', text: `Declined ${req.type} for ${req.name}.` });
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const picked = staffOptions.find((s) => s.id === leaveStaffId);
    const resolvedName = picked?.name || leaveStaffName.trim();

    if (!resolvedName) {
      setBanner({ tone: 'error', text: 'Please select a staff member or enter their name.' });
      return;
    }

    setSavingLeave(true);
    setBanner(null);
    const res = await submitLeaveRequest(tenant, {
      staffId: picked?.id,
      staffName: resolvedName,
      leaveType,
      startDate,
      endDate,
      reason: leaveReason,
    });
    setSavingLeave(false);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Failed to submit leave request.' });
      return;
    }

    setIsLeaveModalOpen(false);
    setLeaveStaffId('');
    setLeaveStaffName('');
    setLeaveReason('');
    setBanner({
      tone: 'success',
      text: `Leave request submitted for ${res.requesterName || resolvedName}.`,
    });
    await loadWorkspace();
  };

  const handleSubmitAppraisal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appraisalStaffId) {
      setBanner({ tone: 'error', text: 'Please select a staff member to evaluate.' });
      return;
    }

    setSavingAppraisal(true);
    setBanner(null);
    const res = await createStaffAppraisal(tenant, {
      staffId: appraisalStaffId,
      score: Number(appraisalScore),
      rating: appraisalRating,
      cycle: appraisalCycle,
      feedback: appraisalFeedback,
    });
    setSavingAppraisal(false);

    if (!res.success) {
      setBanner({ tone: 'error', text: res.error || 'Failed to record appraisal.' });
      return;
    }

    setIsAppraisalModalOpen(false);
    setAppraisalFeedback('');
    setBanner({ tone: 'success', text: 'Staff performance appraisal recorded.' });
    await loadWorkspace();
  };

  const quickLinks = [
    { label: 'Staff Directory', href: `/${tenant}/admin/staff/employees` },
    { label: 'Leave Console', href: `/${tenant}/admin/staff/leave` },
    { label: 'Appraisals', href: `/${tenant}/admin/staff/performance` },
    { label: 'Payroll', href: `/${tenant}/admin/staff/payroll` },
    { label: 'Contracts', href: `/${tenant}/admin/staff/contracts` },
  ];

  return (
    <div className="space-y-6 max-w-[1440px] pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[hsl(var(--text-primary))]">
            Human Resources
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Staff leave approvals, performance appraisals, and workforce attendance overview.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setAppraisalStaffId(staffOptions[0]?.id || '');
              setIsAppraisalModalOpen(true);
            }}
            disabled={staffOptions.length === 0}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-3.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Star className="w-4 h-4 text-amber-400" />
            Log Appraisal
          </button>

          <button
            type="button"
            onClick={() => {
              setLeaveStaffId(staffOptions[0]?.id || '');
              setIsLeaveModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Leave Request
          </button>
        </div>
      </div>

      {/* Quick Links to Specialized Staff Modules */}
      <div className="flex flex-wrap items-center gap-2">
        {quickLinks.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-medium text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors whitespace-nowrap shrink-0"
          >
            <span>{link.label}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
          </Link>
        ))}
      </div>

      {/* Alerts */}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center gap-2.5 text-sm text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 text-xs font-medium ${
            banner.tone === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 text-current/70 hover:text-current cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 Single-Elevation KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Total Staff',
            value: String(extras?.totalHeadcount ?? staffOptions.length),
            sub: `${extras?.teachingCount ?? 0} teaching · ${extras?.supportCount ?? 0} support`,
            icon: Users,
            tone: 'text-[hsl(var(--text-primary))]',
          },
          {
            label: 'Pending Leave',
            value: String(pendingLeaveCount),
            sub: `${leaveRequests.length} total applications`,
            icon: Clock,
            tone: pendingLeaveCount > 0 ? 'text-amber-400' : 'text-emerald-400',
          },
          {
            label: 'Present Today',
            value: String(extras?.presentToday ?? 0),
            sub: `${extras?.attendanceRate ?? 0}% staff attendance`,
            icon: UserCheck,
            tone: 'text-emerald-400',
          },
          {
            label: 'Avg Appraisal Score',
            value: appraisals.length > 0 ? `${avgScore}%` : '—',
            sub: `${appraisals.length} recorded evaluations`,
            icon: Star,
            tone: 'text-sky-400',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  {kpi.label}
                </p>
                <p className={`text-2xl font-bold mt-1 tabular-nums ${kpi.tone}`}>{kpi.value}</p>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                  {kpi.sub}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-[hsl(var(--bg-tertiary))] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5 text-[hsl(var(--text-secondary))]" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabs & Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[hsl(var(--border))] pb-3">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('leave')}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'leave'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <CalendarCheck className="w-4 h-4" />
            Leave Requests
            <span className="tabular-nums opacity-80">({leaveRequests.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('appraisals')}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'appraisals'
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            <FileText className="w-4 h-4" />
            Performance Reviews
            <span className="tabular-nums opacity-80">({appraisals.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'leave' && (
            <select
              value={leaveFilter}
              onChange={(e) => setLeaveFilter(e.target.value as LeaveFilter)}
              className="min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending Only</option>
              <option value="approved">Approved</option>
              <option value="rejected">Declined</option>
            </select>
          )}

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'leave'
                  ? 'Search staff, leave type, dept...'
                  : 'Search staff, rating, cycle...'
              }
              className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 flex flex-col items-center justify-center gap-3 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <span>Loading live HR records...</span>
        </div>
      ) : activeTab === 'leave' ? (
        filteredLeave.length === 0 ? (
          <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-8 text-center space-y-3">
            <CalendarCheck className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              No leave requests match this view
            </h2>
            <p className="text-sm text-[hsl(var(--text-secondary))] max-w-md mx-auto">
              Submitted staff leave applications appear here for principal or HR approval.
            </p>
            <button
              type="button"
              onClick={() => {
                setLeaveStaffId(staffOptions[0]?.id || '');
                setIsLeaveModalOpen(true);
              }}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Leave Request
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] divide-y divide-[hsl(var(--border)/0.6)]">
            {filteredLeave.map((req) => {
              const isBusy = actionId === req.id;
              const statusStyle =
                req.status === 'approved'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                  : req.status === 'rejected'
                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/25'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/25';

              return (
                <div
                  key={req.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[hsl(var(--bg-tertiary)/0.3)] transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                        {req.name}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold uppercase tracking-wide ${statusStyle}`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs text-[hsl(var(--text-secondary))]">
                      {req.role} · {req.dept} ·{' '}
                      <span className="font-medium text-[hsl(var(--text-primary))]">
                        {req.type}
                      </span>
                    </p>
                    <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                      {req.dates} ({req.days} day{req.days === 1 ? '' : 's'})
                      {req.reason ? ` — ${req.reason}` : ''}
                    </p>
                  </div>

                  {req.status === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApproveLeave(req)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRejectLeave(req)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : filteredAppraisals.length === 0 ? (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-8 text-center space-y-3">
          <Star className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
            No staff appraisals recorded yet
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            Log classroom observations and annual performance reviews to track faculty benchmarks.
          </p>
          <button
            type="button"
            disabled={staffOptions.length === 0}
            onClick={() => {
              setAppraisalStaffId(staffOptions[0]?.id || '');
              setIsAppraisalModalOpen(true);
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Log Appraisal
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] divide-y divide-[hsl(var(--border)/0.6)]">
          {filteredAppraisals.map((review) => {
            const scoreTone =
              review.score >= 85
                ? 'text-emerald-400'
                : review.score >= 70
                  ? 'text-sky-400'
                  : 'text-amber-400';
            const barTone =
              review.score >= 85
                ? 'bg-emerald-500'
                : review.score >= 70
                  ? 'bg-sky-500'
                  : 'bg-amber-500';

            return (
              <div
                key={review.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[hsl(var(--bg-tertiary)/0.3)] transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                      {review.name}
                    </p>
                    <span className="px-2 py-0.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-medium text-[hsl(var(--text-secondary))]">
                      {review.rating}
                    </span>
                  </div>
                  <p className="text-xs text-[hsl(var(--text-secondary))]">
                    {review.position} · {review.dept} · {review.cycle}
                  </p>
                  {review.feedback && (
                    <p className="text-xs text-[hsl(var(--text-tertiary))] line-clamp-2">
                      {review.feedback}
                    </p>
                  )}
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                    Reviewed by {review.reviewer} · {review.date}
                  </p>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                  <span className={`text-lg font-bold tabular-nums ${scoreTone}`}>
                    {review.score}%
                  </span>
                  <div className="w-24 h-1.5 rounded-sm bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                    <div
                      className={`h-full ${barTone}`}
                      style={{ width: `${Math.max(0, Math.min(100, review.score))}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Leave Request Modal */}
      {isLeaveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                New Staff Leave Request
              </h2>
              <button
                type="button"
                onClick={() => setIsLeaveModalOpen(false)}
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitLeave} className="space-y-4">
              {staffOptions.length > 0 ? (
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Staff Member
                  </label>
                  <select
                    value={leaveStaffId}
                    onChange={(e) => setLeaveStaffId(e.target.value)}
                    required
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">Select staff member...</option>
                    {staffOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.position} · {s.dept})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Staff Member Name
                  </label>
                  <input
                    type="text"
                    required
                    value={leaveStaffName}
                    onChange={(e) => setLeaveStaffName(e.target.value)}
                    placeholder="Enter staff full name"
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Leave Type
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                >
                  {LEAVE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Reason
                </label>
                <textarea
                  rows={3}
                  required
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Provide brief justification for the leave request..."
                  className="w-full p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsLeaveModalOpen(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLeave}
                  className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {savingLeave && <Loader2 className="w-4 h-4 animate-spin" />}
                  Submit Leave Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log Appraisal Modal */}
      {isAppraisalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Record Staff Performance Appraisal
              </h2>
              <button
                type="button"
                onClick={() => setIsAppraisalModalOpen(false)}
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAppraisal} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Staff Member
                </label>
                <select
                  required
                  value={appraisalStaffId}
                  onChange={(e) => setAppraisalStaffId(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                >
                  <option value="">Select staff member...</option>
                  {staffOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.position} · {s.dept})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Score (0–100)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={appraisalScore}
                    onChange={(e) => setAppraisalScore(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Overall Rating
                  </label>
                  <select
                    value={appraisalRating}
                    onChange={(e) => setAppraisalRating(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    {APPRAISAL_RATINGS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Evaluation Cycle
                </label>
                <input
                  type="text"
                  required
                  value={appraisalCycle}
                  onChange={(e) => setAppraisalCycle(e.target.value)}
                  placeholder="e.g. Annual 2025/2026"
                  className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Observation &amp; Feedback
                </label>
                <textarea
                  rows={3}
                  required
                  value={appraisalFeedback}
                  onChange={(e) => setAppraisalFeedback(e.target.value)}
                  placeholder="Key strengths, classroom observation notes, and development goals..."
                  className="w-full p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAppraisalModalOpen(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAppraisal}
                  className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {savingAppraisal && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Appraisal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
