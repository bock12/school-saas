'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  Plus,
  Download,
  CheckCircle2,
  CalendarCheck2,
  CalendarX2,
  Clock,
  X,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { submitStudentLeaveAction } from '@/lib/actions/student-portal';
import type {
  StudentAttendanceDay,
  StudentLeaveRequest,
  StudentPortalBundle,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface AttendanceTabProps {
  bundle: StudentPortalBundle;
  onDownloadDocument: (title: string, body: string) => void;
}

type AttendanceSubTab = 'calendar' | 'subjects' | 'leave' | 'policy';

const MONTH_INDEX: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

function buildMonthDays(
  monthLabel: string,
  history: StudentAttendanceDay[],
  fallbackDays: StudentAttendanceDay[],
): StudentAttendanceDay[] {
  const parts = monthLabel.trim().split(/\s+/);
  const monthNum = MONTH_INDEX[(parts[0] || '').toLowerCase()];
  const yearNum = Number.parseInt(parts[1] || '', 10);
  if (!monthNum || !Number.isFinite(yearNum)) return fallbackDays;

  const prefix = `${String(yearNum).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}-`;
  const matching = history.filter((d) => d.date.startsWith(prefix));
  if (matching.length === 0) {
    if (fallbackDays[0]?.date.startsWith(prefix)) return fallbackDays;
  }

  const byDate = new Map(matching.map((d) => [d.date, d]));
  const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
  const todayIso = new Date().toISOString().slice(0, 10);
  const cells: StudentAttendanceDay[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${prefix}${String(day).padStart(2, '0')}`;
    const hit = byDate.get(iso);
    if (hit) {
      cells.push(hit);
      continue;
    }
    const dt = new Date(`${iso}T00:00:00Z`);
    const dow = dt.getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    cells.push({
      date: iso,
      dayNum: day,
      weekday: dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      status: isWeekend ? 'weekend' : iso > todayIso ? 'future' : 'present',
      checkInTime: '—',
      subjectOrNotes: isWeekend
        ? 'Weekend'
        : iso > todayIso
        ? 'Upcoming school day'
        : 'No attendance logged',
      recordedBy: '—',
    });
  }
  return cells;
}

function statusPillClasses(status: StudentAttendanceDay['status']): string {
  switch (status) {
    case 'present':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
    case 'excused':
      return 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
    case 'late':
      return 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300';
    case 'absent':
      return 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300';
    default:
      return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  }
}

function formatStatusLabel(status: StudentAttendanceDay['status']): string {
  if (status === 'excused') return 'Excused';
  if (status === 'present') return 'Present';
  if (status === 'late') return 'Late';
  if (status === 'absent') return 'Absent';
  if (status === 'weekend') return 'Weekend';
  return 'Upcoming';
}

export function AttendanceTab({ bundle, onDownloadDocument }: AttendanceTabProps) {
  const availableMonths = useMemo(() => {
    const meta = bundle.attendanceMeta;
    const raw =
      meta && meta.availableMonths.length > 0
        ? meta.availableMonths
        : ['December 2026', 'November 2026', 'October 2026'];
    return Array.from(new Set(raw));
  }, [bundle.attendanceMeta]);

  const [selectedMonth, setSelectedMonth] = useState(availableMonths[0] || 'December 2026');
  const [activeSubTab, setActiveSubTab] = useState<AttendanceSubTab>('calendar');
  const [selectedDay, setSelectedDay] = useState<StudentAttendanceDay | null>(null);
  const [leaveRequests, setLeaveRequests] = useState<StudentLeaveRequest[]>(bundle.leaveRequests);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveTitle, setLeaveTitle] = useState('');
  const [leaveDateRange, setLeaveDateRange] = useState('');
  const [leaveDays, setLeaveDays] = useState('1 Day');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveFeedback, setLeaveFeedback] = useState<string | null>(null);
  const [isSubmitting, startTransition] = useTransition();

  const monthDays = useMemo(() => {
    const history = bundle.attendanceHistory || [];
    return buildMonthDays(selectedMonth, history, bundle.attendanceDays);
  }, [selectedMonth, bundle.attendanceHistory, bundle.attendanceDays]);

  // Compute Monday-first leading blanks from the actual first day of the selected month
  const leadingBlanks = useMemo(() => {
    const firstIso = monthDays[0]?.date;
    if (!firstIso) return 0;
    const d = new Date(`${firstIso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return 0;
    return (d.getUTCDay() + 6) % 7;
  }, [monthDays]);

  const calendarCells = useMemo(() => {
    const cells: Array<StudentAttendanceDay | null> = [
      ...Array.from({ length: leadingBlanks }, () => null),
      ...monthDays,
    ];
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [leadingBlanks, monthDays]);

  const recentLogs = useMemo(() => {
    const source =
      bundle.attendanceHistory && bundle.attendanceHistory.length > 0
        ? bundle.attendanceHistory
        : monthDays.filter((d) => d.status !== 'weekend' && d.status !== 'future').slice().reverse();
    return source.slice(0, 8);
  }, [bundle.attendanceHistory, monthDays]);

  const unexcusedAbsences = bundle.attendanceMeta?.unexcusedAbsences || 0;
  const approvedLeavesCount = leaveRequests.filter((l) => l.status === 'Approved').length;

  function handleLeaveSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await submitStudentLeaveAction(bundle.school.slug, {
        title: leaveTitle,
        dateRange: leaveDateRange,
        daysLabel: leaveDays,
        reason: leaveReason,
      });
      setLeaveFeedback(res.message);
      if (res.success) {
        setLeaveRequests((prev) => [
          {
            id: res.id || `lv-${Date.now()}`,
            title: leaveTitle.trim(),
            dateRange: leaveDateRange.trim() || 'Upcoming',
            daysLabel: leaveDays,
            reason: leaveReason.trim(),
            status: 'Pending',
          },
          ...prev,
        ]);
        setLeaveTitle('');
        setLeaveDateRange('');
        setLeaveReason('');
        setTimeout(() => {
          setShowLeaveModal(false);
          setLeaveFeedback(null);
        }, 1000);
      }
    });
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            Student Portal /{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Attendance Record
            </span>
          </p>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 sm:mt-1">
            Attendance Record
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track daily school attendance, subject-wise presence, tardiness, and leave requests for{' '}
            {bundle.student.currentTerm}
            {bundle.attendanceMeta?.isSynced
              ? ` · Synced with ${bundle.attendanceMeta.sourceLabel}`
              : ''}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 shrink-0 no-print">
          <button
            type="button"
            onClick={() => setShowLeaveModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Request Leave</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onDownloadDocument(
                `${bundle.school.name} — Attendance Report (${selectedMonth})`,
                [
                  `Student: ${bundle.student.fullName} (${bundle.student.admissionNumber})`,
                  `Overall Attendance: ${bundle.kpis.attendanceRatePct}% (${bundle.kpis.daysPresent}/${bundle.kpis.totalSchoolDays} Days)`,
                  `Excused Absences: ${bundle.kpis.excusedAbsences} | Late Arrivals: ${bundle.kpis.lateArrivals} | Unexcused: ${unexcusedAbsences}`,
                  '',
                  ...recentLogs.map(
                    (l) =>
                      `${l.date} (${l.weekday}) | ${l.status.toUpperCase()} | ${l.checkInTime} | ${l.subjectOrNotes} | ${l.recordedBy}`,
                  ),
                ].join('\n'),
              )
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Export Report</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards — 2 columns per row on mobile & tablet, 4 on desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">Overall Attendance</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.attendanceRatePct}%
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
            Target: 95% · {bundle.kpis.attendanceRatePct >= 95 ? 'On Track' : 'Monitor'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">Days Present</span>
            <CalendarCheck2 className="w-4 h-4 text-[#0B2253] dark:text-amber-400 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.daysPresent} {bundle.kpis.daysPresent === 1 ? 'Day' : 'Days'}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
            of {bundle.kpis.totalSchoolDays} logged days
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">Excused Absences</span>
            <CalendarX2 className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.excusedAbsences} {bundle.kpis.excusedAbsences === 1 ? 'Day' : 'Days'}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
            {unexcusedAbsences > 0
              ? `${unexcusedAbsences} unexcused`
              : `${approvedLeavesCount} approved ${approvedLeavesCount === 1 ? 'leave' : 'leaves'}`}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="truncate">Late Arrivals</span>
            <Clock className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.lateArrivals} {bundle.kpis.lateArrivals === 1 ? 'Day' : 'Days'}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            {bundle.kpis.lateArrivals === 0 ? 'Punctual record' : 'After 07:45 AM'}
          </p>
        </div>
      </div>

      {/* Month Filter + Scrollable Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 border-b border-slate-200 dark:border-slate-800">
        <select
          value={selectedMonth}
          onChange={(e) => {
            setSelectedMonth(e.target.value);
            setSelectedDay(null);
          }}
          aria-label="Select attendance month"
          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 w-full sm:w-auto sm:mb-2 shrink-0"
        >
          {availableMonths.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none text-xs font-semibold -mx-1 px-1">
          {[
            { id: 'calendar', label: 'Daily Log & Calendar' },
            { id: 'subjects', label: 'Subject Breakdown' },
            { id: 'leave', label: `Leave Requests (${leaveRequests.length})` },
            { id: 'policy', label: 'Attendance Policy' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id as AttendanceSubTab)}
              className={cn(
                'pb-2.5 sm:pb-3 border-b-2 transition-colors whitespace-nowrap shrink-0 tabular-nums',
                activeSubTab === tab.id
                  ? 'border-[#F5B700] text-slate-900 dark:text-white font-bold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
        <div className="xl:col-span-8 space-y-4 sm:space-y-6 min-w-0">
          {activeSubTab === 'calendar' && (
            <>
              {/* Monthly Attendance Calendar */}
              <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Monthly Attendance Calendar — {selectedMonth}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Tap any date to inspect check-in time, status, and recorded remarks
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="grid grid-cols-7 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-center text-[10px] sm:text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {[
                      { full: 'MON', short: 'M' },
                      { full: 'TUE', short: 'T' },
                      { full: 'WED', short: 'W' },
                      { full: 'THU', short: 'T' },
                      { full: 'FRI', short: 'F' },
                      { full: 'SAT', short: 'S' },
                      { full: 'SUN', short: 'S' },
                    ].map((d) => (
                      <div key={d.full} className="py-2">
                        <span className="hidden sm:inline">{d.full}</span>
                        <span className="sm:hidden">{d.short}</span>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7">
                    {calendarCells.map((cell, idx) => {
                      if (!cell) {
                        return (
                          <div
                            key={`empty-${idx}`}
                            className="h-11 sm:h-14 border-r border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/40 dark:bg-slate-900"
                          />
                        );
                      }

                      const dotColor =
                        cell.status === 'present'
                          ? 'bg-emerald-500'
                          : cell.status === 'excused'
                          ? 'bg-amber-400'
                          : cell.status === 'late'
                          ? 'bg-blue-500'
                          : cell.status === 'absent'
                          ? 'bg-rose-500'
                          : null;

                      return (
                        <button
                          key={cell.date}
                          type="button"
                          onClick={() => setSelectedDay(cell)}
                          className={cn(
                            'h-11 sm:h-14 p-1 sm:p-2 border-r border-b border-slate-100 dark:border-slate-800/70 flex flex-col items-center sm:items-start justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors',
                            cell.status === 'excused' && 'bg-amber-50/60 dark:bg-amber-950/20',
                            cell.status === 'absent' && 'bg-rose-50/60 dark:bg-rose-950/20',
                            cell.status === 'weekend' && 'bg-slate-50/50 dark:bg-slate-800/20',
                            selectedDay?.date === cell.date &&
                              'ring-2 ring-inset ring-[#0B2253] dark:ring-amber-400',
                          )}
                        >
                          <span className="text-[10px] sm:text-[11px] font-medium text-slate-700 dark:text-slate-300 tabular-nums leading-none">
                            {cell.dayNum}
                          </span>
                          {dotColor ? (
                            <span className={cn('w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full self-center', dotColor)} />
                          ) : (
                            <span className="h-2.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Day Quick Detail */}
                {selectedDay && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {selectedDay.date} ({selectedDay.weekday})
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {selectedDay.subjectOrNotes} · Check-in: {selectedDay.checkInTime}
                        {selectedDay.recordedBy && selectedDay.recordedBy !== '—'
                          ? ` · By ${selectedDay.recordedBy}`
                          : ''}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'self-start sm:self-center px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0',
                        statusPillClasses(selectedDay.status),
                      )}
                    >
                      {formatStatusLabel(selectedDay.status)}
                    </span>
                  </div>
                )}

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    Present
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    Excused
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                    Late
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                    Absent
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                    Weekend / Upcoming
                  </span>
                </div>
              </section>

              {/* Recent Attendance Log */}
              <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Recent Attendance Log
                  </h2>
                </div>

                {/* Mobile Card List */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {recentLogs.map((log) => (
                    <div key={log.date} className="p-4 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                          {log.date} ({log.weekday})
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold',
                            statusPillClasses(log.status),
                          )}
                        >
                          {formatStatusLabel(log.status)}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{log.subjectOrNotes}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        Check-in: {log.checkInTime} · {log.recordedBy}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Tablet & Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-3">Day</th>
                        <th className="py-2.5 px-3">Check-in</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Notes</th>
                        <th className="py-2.5 px-4">Recorded By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {recentLogs.map((log) => (
                        <tr key={log.date} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                            {log.date}
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {log.weekday}
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {log.checkInTime}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold',
                                statusPillClasses(log.status),
                              )}
                            >
                              {formatStatusLabel(log.status)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                            {log.subjectOrNotes}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {log.recordedBy}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {activeSubTab === 'subjects' && (
            <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Subject-Wise Attendance Breakdown
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {bundle.attendanceMeta?.isSynced
                    ? 'Derived from your daily school attendance register across enrolled subjects'
                    : 'Minimum required attendance per subject: 85%'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {bundle.subjectAttendance.map((item) => (
                  <div
                    key={item.subject}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {item.subject}
                      </p>
                      <span
                        className={cn(
                          'font-extrabold tabular-nums shrink-0',
                          item.pct >= 85
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400',
                        )}
                      >
                        {item.pct}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0B2253] dark:bg-[#F5B700]"
                        style={{ width: `${Math.max(4, Math.min(100, item.pct))}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {item.attended} of {item.total} days present
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeSubTab === 'leave' && (
            <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Leave &amp; Absence Requests
                </h2>
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Request
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {leaveRequests.map((lv) => (
                  <div key={lv.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">{lv.title}</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {lv.dateRange} · {lv.daysLabel}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 mt-1">{lv.reason}</p>
                    </div>
                    <span
                      className={cn(
                        'self-start px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0',
                        lv.status === 'Approved'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : lv.status === 'Declined'
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
                      )}
                    >
                      {lv.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeSubTab === 'policy' && (
            <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0B2253] dark:text-amber-400 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {bundle.school.name} Attendance Policy
                </h2>
              </div>
              <p>
                1. Minimum required termly attendance for examination eligibility is{' '}
                <strong>85%</strong> per subject.
              </p>
              <p>
                2. Morning assembly check-in closes at <strong>07:45 AM</strong>. Arrivals after
                07:45 AM are recorded as late.
              </p>
              <p>
                3. Medical or family absences must be accompanied by an approved Leave Request or
                clinic note within 48 hours.
              </p>
            </section>
          )}
        </div>

        {/* Right Summary Sidebar Cards */}
        <aside className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4 sm:gap-6">
          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Subject-Wise Attendance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Minimum required attendance: 85%
              </p>
            </div>

            <div className="space-y-3">
              {bundle.subjectAttendance.map((sub) => (
                <div key={sub.subject} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {sub.subject}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {sub.pct}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#F5B700]/30 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B2253] dark:bg-[#F5B700]"
                      style={{ width: `${Math.max(4, Math.min(100, sub.pct))}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 text-right tabular-nums">
                    {sub.attended}/{sub.total} {bundle.attendanceMeta?.isSynced ? 'days' : 'periods'}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Recent Leave Requests
              </h2>
              <button
                type="button"
                onClick={() => setActiveSubTab('leave')}
                className="text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:underline shrink-0"
              >
                View All
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaveRequests.slice(0, 3).map((lv) => (
                <div key={lv.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white truncate">{lv.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {lv.dateRange} · {lv.daysLabel}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{lv.reason}</p>
                  </div>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap shrink-0',
                      lv.status === 'Approved'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : lv.status === 'Declined'
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                        : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
                    )}
                  >
                    {lv.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>

      {/* Request Leave Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0B2253] text-white flex items-center justify-between shrink-0">
              <h3 className="text-sm sm:text-base font-bold">Request Leave / Excused Absence</h3>
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close leave modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleLeaveSubmit} className="p-5 space-y-4 text-xs overflow-y-auto">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Leave Category / Title
                </label>
                <input
                  type="text"
                  required
                  value={leaveTitle}
                  onChange={(e) => setLeaveTitle(e.target.value)}
                  placeholder="e.g. Medical Appointment"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Date(s)
                  </label>
                  <input
                    type="text"
                    required
                    value={leaveDateRange}
                    onChange={(e) => setLeaveDateRange(e.target.value)}
                    placeholder="e.g. Dec 22, 2026"
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Duration
                  </label>
                  <select
                    value={leaveDays}
                    onChange={(e) => setLeaveDays(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="1 Day">1 Day</option>
                    <option value="2 Days">2 Days</option>
                    <option value="3 Days">3 Days</option>
                    <option value="1 Week">1 Week</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reason &amp; Supporting Details
                </label>
                <textarea
                  rows={3}
                  required
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Provide details for your class teacher and admin office..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              {leaveFeedback && (
                <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {leaveFeedback}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] font-bold disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
