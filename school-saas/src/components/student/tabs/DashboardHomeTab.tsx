'use client';

import {
  TrendingUp,
  CalendarCheck2,
  ClipboardList,
  Award,
  Download,
  Mail,
  BookOpen,
  Calendar,
  Receipt,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Clock,
} from 'lucide-react';
import type {
  StudentAssignmentItem,
  StudentPortalBundle,
  StudentPortalTab,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface DashboardHomeTabProps {
  bundle: StudentPortalBundle;
  assignments: StudentAssignmentItem[];
  onNavigateTab: (tab: StudentPortalTab) => void;
  onOpenAssignmentAction: (assignment: StudentAssignmentItem) => void;
  onDownloadDocument: (title: string, body: string) => void;
}

export function DashboardHomeTab({
  bundle,
  assignments,
  onNavigateTab,
  onOpenAssignmentAction,
  onDownloadDocument,
}: DashboardHomeTabProps) {
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;
  const jsDay = new Date().getDay();
  const activeDayName = jsDay >= 1 && jsDay <= 5 ? WEEKDAYS[jsDay - 1] : 'Monday';
  const todaysSlots = bundle.timetable.filter((slot) => slot.day === activeDayName);
  const recentGrades = bundle.grades.slice(0, 3);
  const upcomingDeadlines = assignments.slice(0, 4);
  const pendingAssignments = assignments.filter(
    (a) => a.status === 'Pending' || a.status === 'Due Tomorrow' || a.status === 'Draft Saved',
  );
  const nextDueAssignment = pendingAssignments[0] || null;

  const initials = bundle.student.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const statusPill = (st: StudentAssignmentItem['status']) => {
    switch (st) {
      case 'Due Tomorrow':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
      case 'Draft Saved':
        return 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300';
      case 'Submitted':
        return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
      case 'Graded':
        return 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300';
      default:
        return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
    }
  };

  const slotAccent = (tone: string) => {
    if (tone === 'indigo') return 'border-l-indigo-600';
    if (tone === 'amber') return 'border-l-amber-500';
    if (tone === 'emerald') return 'border-l-emerald-600';
    if (tone === 'purple') return 'border-l-purple-600';
    return 'border-l-blue-600';
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Breadcrumb */}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Student Portal / <span className="font-semibold text-slate-800 dark:text-slate-200">Dashboard Overview</span>
      </p>

      {/* Deep Royal Navy Welcome Hero Banner */}
      <section className="relative rounded-2xl bg-[#0B2253] text-white overflow-hidden shadow-sm">
        <svg
          viewBox="0 0 1100 220"
          className="absolute inset-0 w-full h-full opacity-20 pointer-events-none"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polygon points="740,0 880,0 880,220 740,220" fill="#1D4ED8" />
          <polygon points="880,0 1000,0 1000,220" fill="#F5B700" />
          <circle cx="980" cy="110" r="85" fill="#1E3A8A" />
          <circle cx="810" cy="180" r="55" fill="#F5B700" fillOpacity="0.45" />
        </svg>

        <div className="relative p-4 sm:p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-5 min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 lg:w-20 lg:h-20 rounded-full bg-white/15 border-2 border-[#F5B700] flex items-center justify-center text-lg sm:text-xl font-bold overflow-hidden flex-shrink-0">
              {bundle.student.avatarUrl ? (
                <img
                  src={bundle.student.avatarUrl}
                  alt={bundle.student.fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs text-amber-300 font-semibold">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {bundle.student.currentTerm} · {bundle.student.weekLabel}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight leading-tight mt-1">
                Welcome back, {bundle.student.firstName}!
              </h1>
              <p className="text-xs sm:text-sm text-slate-200 mt-1 break-words">
                {bundle.student.streamName} · Student ID: {bundle.student.admissionNumber}
              </p>
              <div className="mt-2.5 sm:mt-3 flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="px-2.5 py-0.5 sm:py-1 rounded-full bg-white/12 text-[11px] sm:text-xs font-semibold">
                  Goal: {bundle.student.academicGoal}
                </span>
                <span className="px-2.5 py-0.5 sm:py-1 rounded-full bg-[#F5B700]/20 text-[#F5B700] text-[11px] sm:text-xs font-semibold">
                  Next: {bundle.student.nextExamLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('timetable')}
              className="px-3 sm:px-4 py-2.5 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors shadow-xs text-center whitespace-nowrap"
            >
              View Full Timetable
            </button>
            <button
              type="button"
              onClick={() =>
                onDownloadDocument(
                  `${bundle.school.name} — ${bundle.student.currentTerm} Report Card`,
                  bundle.grades
                    .map(
                      (g) =>
                        `${g.subject}: CA ${g.caScore}/${g.caMax} + Exam ${g.examScore}/${g.examMax} = ${g.totalPct}% (${g.gradeLetter})`,
                    )
                    .join('\n'),
                )
              }
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-lg bg-white/12 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Report Card</span>
              <span className="hidden sm:inline">Download Report Card</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4 KPI Cards — 2 columns per row on mobile & tablet, 4 columns on desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Current GPA</span>
            <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.gpa} <span className="text-xs sm:text-sm font-medium text-slate-400">/ 4.0</span>
          </p>
          <p className="text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-1 leading-snug">
            Rank: {bundle.kpis.classRank} · Honors Standing
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Attendance Rate</span>
            <CalendarCheck2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0B2253] dark:text-amber-400 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.attendanceRatePct}%
          </p>
          <div className="mt-1.5 sm:mt-2">
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${bundle.kpis.attendanceRatePct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 sm:mt-1.5 leading-snug">
              {bundle.kpis.daysPresent} / {bundle.kpis.totalSchoolDays} days attended
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Pending Assignments</span>
            <ClipboardList className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {pendingAssignments.length} Due
          </p>
          <p className="text-[11px] sm:text-xs text-amber-600 dark:text-amber-400 font-semibold mt-1 leading-snug line-clamp-1">
            {nextDueAssignment
              ? `${nextDueAssignment.subject} · ${nextDueAssignment.dueDate}`
              : 'All coursework submitted'}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">House Points</span>
            <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.student.housePoints} pts
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
            {bundle.student.houseName} · {bundle.student.houseRank}
          </p>
        </div>
      </div>

      {/* Row 1: Today's Class Timetable & Upcoming Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <div className="flex items-start sm:items-center justify-between gap-2 mb-3.5 sm:mb-4">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Today&apos;s Class Timetable
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeDayName} Schedule · {bundle.student.className}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('timetable')}
              className="text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
            >
              Full Schedule
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {todaysSlots.map((slot) => (
              <div
                key={slot.id}
                className={cn(
                  'p-2.5 sm:p-3 rounded-lg border border-slate-200 dark:border-slate-800 border-l-4 flex items-center justify-between gap-2.5 sm:gap-3 min-w-0',
                  slotAccent(slot.tone),
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {slot.subject}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span className="whitespace-nowrap">{slot.timeRange}</span>
                    <span className="truncate">· {slot.room}</span>
                  </p>
                </div>
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 whitespace-nowrap',
                    slot.status === 'Ongoing'
                      ? 'bg-[#F5B700] text-[#0B2253]'
                      : slot.status === 'Completed'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                  )}
                >
                  {slot.status || 'Scheduled'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <div className="flex items-start sm:items-center justify-between gap-2 mb-3.5 sm:mb-4">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Upcoming Assignments &amp; Deadlines
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Coursework requiring submission or review
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('assignments')}
              className="text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
            >
              All Assignments
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {upcomingDeadlines.map((asg) => (
              <div
                key={asg.id}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      {asg.subject}
                    </span>
                    <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap', statusPill(asg.status))}>
                      {asg.status}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 line-clamp-2 sm:truncate">
                    {asg.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Due {asg.dueDate} · {asg.teacherName}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenAssignmentAction(asg)}
                  className={cn(
                    'w-full sm:w-auto px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold shrink-0 text-center transition-colors',
                    asg.status === 'Submitted' || asg.status === 'Graded'
                      ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      : 'bg-[#F5B700] hover:bg-amber-400 text-[#0B2253]',
                  )}
                >
                  {asg.status === 'Submitted' || asg.status === 'Graded'
                    ? 'View Details'
                    : asg.status === 'Draft Saved'
                    ? 'Resume & Submit'
                    : 'Submit Work'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Academic Performance Chart & Recent Grades */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 mb-4 sm:mb-5">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Academic Performance Overview
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your score vs class average across enrolled subjects
              </p>
            </div>
            <div className="flex items-center gap-3 sm:gap-4 text-[11px] sm:text-xs shrink-0">
              <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0B2253] shrink-0" />
                Your Score
              </span>
              <span className="flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#F5B700] shrink-0" />
                Class Average
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="h-48 sm:h-52 min-w-[300px] flex items-end justify-between gap-1.5 sm:gap-3 px-1 sm:px-2 pt-4 border-b border-slate-200 dark:border-slate-800">
              {bundle.grades.map((g) => (
                <div key={g.id} className="flex-1 min-w-0 flex flex-col items-center gap-1.5 sm:gap-2 h-full justify-end">
                  <div className="w-full flex items-end justify-center gap-1 sm:gap-1.5 h-36 sm:h-40">
                    <div
                      className="w-3 sm:w-4 md:w-5 rounded-t bg-[#0B2253] dark:bg-blue-500 transition-all"
                      style={{ height: `${g.totalPct}%` }}
                      title={`${g.subject}: ${g.totalPct}%`}
                    />
                    <div
                      className="w-3 sm:w-4 md:w-5 rounded-t bg-[#F5B700] transition-all"
                      style={{ height: `${g.classAvgPct}%` }}
                      title={`Class Avg: ${g.classAvgPct}%`}
                    />
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-bold text-slate-600 dark:text-slate-300 pb-1 truncate max-w-full">
                    {g.shortCode}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <div className="flex items-start sm:items-center justify-between gap-2 mb-3.5 sm:mb-4">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Recent Grades &amp; Teacher Feedback
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest Continuous Assessment &amp; Exam marks
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('grades')}
              className="text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:underline shrink-0 whitespace-nowrap"
            >
              View All
            </button>
          </div>

          <div className="space-y-2.5 sm:space-y-3">
            {recentGrades.map((g) => (
              <div
                key={g.id}
                className="p-3 sm:p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2.5 sm:gap-3 min-w-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {g.subject}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                    {g.teacher} · {g.remarks}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] sm:text-xs font-bold tabular-nums whitespace-nowrap">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    {g.totalPct}% ({g.gradeLetter})
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: School Announcements & Quick Links */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <div className="flex items-start sm:items-center justify-between gap-2 mb-3.5 sm:mb-4">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              School Announcements &amp; Upcoming Events
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('messages')}
              className="text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:underline shrink-0 whitespace-nowrap"
            >
              View Circulars
            </button>
          </div>

          <div className="space-y-2.5 sm:space-y-3">
            {bundle.upcomingEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center gap-3 sm:gap-4 p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800 min-w-0"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#0B2253] text-white flex flex-col items-center justify-center flex-shrink-0">
                  <span className="text-[10px] font-bold text-[#F5B700]">{ev.monthShort}</span>
                  <span className="text-sm sm:text-base font-extrabold leading-none">{ev.dayNum}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {ev.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{ev.meta}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-3.5 sm:mb-4">
            Quick Links &amp; Resources
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {[
              { label: 'My Courses', icon: BookOpen, tab: 'courses' as StudentPortalTab },
              { label: 'School Library', icon: Calendar, tab: 'library' as StudentPortalTab },
              { label: 'Fee Receipts', icon: Receipt, tab: 'fees' as StudentPortalTab },
              { label: 'Messages', icon: Mail, tab: 'messages' as StudentPortalTab },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onNavigateTab(item.tab)}
                  className="p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#0B2253] dark:hover:border-amber-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-left transition-colors flex flex-col gap-2 min-w-0"
                >
                  <Icon className="w-5 h-5 text-[#0B2253] dark:text-amber-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
