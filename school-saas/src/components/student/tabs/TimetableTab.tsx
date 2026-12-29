'use client';

import { Fragment, useMemo, useState } from 'react';
import {
  Printer,
  Download,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  User,
  X,
  CalendarDays,
  FlaskConical,
  BookOpen,
  Layers,
} from 'lucide-react';
import type {
  StudentPortalBundle,
  StudentTimetablePeriodRow,
  StudentTimetableSlot,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface TimetableTabProps {
  bundle: StudentPortalBundle;
  onDownloadDocument: (title: string, body: string) => void;
}

const WEEKDAYS: Array<'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday'> = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
];

const FALLBACK_PERIOD_ROWS: StudentTimetablePeriodRow[] = [
  { key: 'Period 1', label: 'Period 1', time: '08:00 - 09:15 AM' },
  { key: 'Period 2', label: 'Period 2', time: '09:15 - 10:30 AM' },
  { key: 'break-recess', label: 'Short Recess & Morning Break', time: '10:30 - 11:00 AM', isBreak: true },
  { key: 'Period 3', label: 'Period 3', time: '11:00 - 12:15 PM' },
  { key: 'Period 4', label: 'Period 4', time: '12:15 - 01:30 PM' },
  { key: 'break-lunch', label: 'Lunch Break & Library Quiet Study', time: '01:30 - 02:00 PM', isBreak: true },
  { key: 'Period 5', label: 'Period 5', time: '02:00 - 03:15 PM' },
];

const SLOT_STYLE: Record<StudentTimetableSlot['tone'], string> = {
  blue: 'bg-blue-50/70 dark:bg-blue-950/30 border-l-blue-600 text-blue-900 dark:text-blue-200',
  indigo: 'bg-indigo-50/70 dark:bg-indigo-950/30 border-l-indigo-600 text-indigo-900 dark:text-indigo-200',
  cyan: 'bg-cyan-50/70 dark:bg-cyan-950/30 border-l-cyan-600 text-cyan-900 dark:text-cyan-200',
  amber: 'bg-amber-50/80 dark:bg-amber-950/30 border-l-amber-500 text-amber-900 dark:text-amber-200',
  emerald: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-l-emerald-600 text-emerald-900 dark:text-emerald-200',
  purple: 'bg-purple-50/70 dark:bg-purple-950/30 border-l-purple-600 text-purple-900 dark:text-purple-200',
  rose: 'bg-rose-50/70 dark:bg-rose-950/30 border-l-rose-600 text-rose-900 dark:text-rose-200',
  teal: 'bg-teal-50/70 dark:bg-teal-950/30 border-l-teal-600 text-teal-900 dark:text-teal-200',
};

function getInitialWeekday(): 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  if (jsDay >= 1 && jsDay <= 5) return WEEKDAYS[jsDay - 1];
  return 'Monday';
}

export function TimetableTab({ bundle, onDownloadDocument }: TimetableTabProps) {
  const [viewMode, setViewMode] = useState<'weekly' | 'daily'>('weekly');
  const [selectedDay, setSelectedDay] =
    useState<'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday'>(getInitialWeekday);
  const [weekNum, setWeekNum] = useState(10);
  const [scheduleType, setScheduleType] = useState(
    bundle.timetableMeta?.timetableName || 'Regular Academic Schedule',
  );
  const [selectedSlot, setSelectedSlot] = useState<StudentTimetableSlot | null>(null);

  const periodRows = useMemo<StudentTimetablePeriodRow[]>(() => {
    if (bundle.timetablePeriods && bundle.timetablePeriods.length > 0) {
      return bundle.timetablePeriods;
    }
    return FALLBACK_PERIOD_ROWS;
  }, [bundle.timetablePeriods]);

  const scheduleStats = useMemo(() => {
    const totalPeriods = bundle.timetable.length;
    const labPracticals = bundle.timetable.filter(
      (s) =>
        s.badge === 'Lab' ||
        s.badge === 'Practical' ||
        s.subject.toLowerCase().includes('lab') ||
        s.room.toLowerCase().includes('lab'),
    ).length;
    const distinctSubjects = new Set(bundle.timetable.map((s) => s.subject)).size;
    const activeDays = new Set(bundle.timetable.map((s) => s.day)).size;
    const estHours = Math.max(1, Math.round(totalPeriods * 0.75));
    return { totalPeriods, labPracticals, distinctSubjects, activeDays, estHours };
  }, [bundle.timetable]);

  const findSlot = (
    day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday',
    period: StudentTimetablePeriodRow,
  ) =>
    bundle.timetable.find(
      (s) =>
        s.day === day &&
        ((s.slotKey && s.slotKey === period.key) ||
          s.periodLabel === period.label ||
          s.periodLabel === period.key),
    );

  const dailySlots = bundle.timetable.filter((s) => s.day === selectedDay);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Student Portal /{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Class Timetable
            </span>
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight mt-1">
            Class Timetable
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Weekly period schedule and laboratory blocks for {bundle.student.streamName}
            {bundle.timetableMeta?.isSynced ? ` · ${bundle.timetableMeta.timetableName}` : ''}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="sm:hidden">Print</span>
            <span className="hidden sm:inline">Print Timetable</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onDownloadDocument(
                `${bundle.school.name} — Weekly Timetable`,
                bundle.timetable
                  .map(
                    (s) =>
                      `${s.day} | ${s.periodLabel} (${s.timeRange}) | ${s.subject} | ${s.teacher} | ${s.room}`,
                  )
                  .join('\n'),
              )
            }
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold shadow-xs whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* 4 Schedule KPI Cards — 2 columns per row on mobile & tablet, 4 on desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Weekly Periods</span>
            <CalendarDays className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0B2253] dark:text-amber-400 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {scheduleStats.totalPeriods}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
            Across {scheduleStats.activeDays || 5} school days
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Lab &amp; Practicals</span>
            <FlaskConical className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {scheduleStats.labPracticals}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
            Scheduled practical blocks
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Contact Hours</span>
            <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {scheduleStats.estHours}h
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
            Weekly instructional time
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Subjects Scheduled</span>
            <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {scheduleStats.distinctSubjects}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug truncate">
            {bundle.student.className}
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
        <div className="grid grid-cols-2 sm:inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setViewMode('weekly')}
            className={cn(
              'px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors text-center',
              viewMode === 'weekly'
                ? 'bg-[#0B2253] text-white'
                : 'text-slate-600 dark:text-slate-300',
            )}
          >
            Weekly View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('daily')}
            className={cn(
              'px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors text-center',
              viewMode === 'daily'
                ? 'bg-[#0B2253] text-white'
                : 'text-slate-600 dark:text-slate-300',
            )}
          >
            Daily View
          </button>
        </div>

        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setWeekNum((w) => Math.max(1, w - 1))}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Previous week"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-bold text-slate-900 dark:text-white px-2 text-center truncate">
            Week {weekNum} · {bundle.student.currentTerm}
          </span>
          <button
            type="button"
            onClick={() => setWeekNum((w) => Math.min(14, w + 1))}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            aria-label="Next week"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <select
          value={scheduleType}
          onChange={(e) => setScheduleType(e.target.value)}
          className="h-9 w-full md:w-auto px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          {bundle.timetableMeta?.timetableName && (
            <option value={bundle.timetableMeta.timetableName}>
              {bundle.timetableMeta.timetableName}
            </option>
          )}
          <option value="Regular Academic Schedule">Regular Academic Schedule</option>
          <option value="Science Lab Rotation Week">Science Lab Rotation Week</option>
          <option value="Pre-Exam Revision Schedule">Pre-Exam Revision Schedule</option>
        </select>
      </div>

      {/* Weekly Timetable Grid */}
      {viewMode === 'weekly' ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left border-collapse">
            <thead>
              <tr className="bg-[#0B2253] text-white text-xs">
                <th className="sticky left-0 z-10 bg-[#0B2253] py-3 px-3 sm:px-4 font-bold w-32 sm:w-40">
                  Period / Time
                </th>
                {WEEKDAYS.map((day) => (
                  <th key={day} className="py-3 px-2.5 sm:px-3 font-bold">
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              <tr className="bg-amber-50/70 dark:bg-amber-950/20">
                <td className="sticky left-0 z-10 bg-amber-50 dark:bg-amber-950/40 py-2 px-3 sm:px-4 font-bold text-slate-800 dark:text-amber-200 whitespace-nowrap">
                  07:45 - 08:00 AM
                </td>
                <td
                  colSpan={5}
                  className="py-2 px-3 sm:px-4 text-center font-semibold text-amber-900 dark:text-amber-200 tracking-wide"
                >
                  Morning Assembly, Roll Call &amp; Devotion
                </td>
              </tr>

              {periodRows.map((row) => {
                if (row.isBreak) {
                  return (
                    <tr key={row.key} className="bg-slate-100/80 dark:bg-slate-800/50">
                      <td className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 py-2 px-3 sm:px-4 font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.time}
                      </td>
                      <td
                        colSpan={5}
                        className="py-2 px-3 sm:px-4 text-center font-semibold text-slate-600 dark:text-slate-300"
                      >
                        {row.label}
                      </td>
                    </tr>
                  );
                }

                return (
                  <Fragment key={row.key}>
                    <tr>
                      <td className="sticky left-0 z-10 py-3 px-3 sm:px-4 align-top bg-slate-50 dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800">
                        <p className="font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {row.label}
                        </p>
                        <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
                          {row.time}
                        </p>
                      </td>
                      {WEEKDAYS.map((day) => {
                        const slot = findSlot(day, row);
                        if (!slot) {
                          return (
                            <td key={day} className="p-2 text-slate-400 text-center">
                              —
                            </td>
                          );
                        }
                        return (
                          <td key={day} className="p-1.5 sm:p-2 align-top">
                            <button
                              type="button"
                              onClick={() => setSelectedSlot(slot)}
                              className={cn(
                                'w-full text-left p-2 sm:p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 border-l-4 hover:shadow-sm transition-shadow',
                                SLOT_STYLE[slot.tone],
                              )}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold truncate">{slot.subject}</span>
                                {slot.badge && (
                                  <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/70 text-[9px] font-extrabold uppercase shrink-0">
                                    {slot.badge}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] opacity-80 mt-1 truncate">
                                {slot.teacher}
                              </p>
                              <p className="text-[10px] opacity-75 truncate">{slot.room}</p>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-3.5 sm:space-y-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {WEEKDAYS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDay(d)}
                className={cn(
                  'px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold border shrink-0 whitespace-nowrap transition-colors',
                  selectedDay === d
                    ? 'bg-[#0B2253] text-white border-[#0B2253]'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800',
                )}
              >
                {d}
              </button>
            ))}
          </div>

          {dailySlots.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No classes scheduled for {selectedDay}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {dailySlots.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setSelectedSlot(slot)}
                  className={cn(
                    'text-left p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-700 border-l-4 hover:shadow-sm transition-shadow min-w-0',
                    SLOT_STYLE[slot.tone],
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase opacity-75 truncate">
                      {slot.periodLabel} · {slot.timeRange}
                    </p>
                    {slot.badge && (
                      <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900/70 text-[9px] font-extrabold uppercase shrink-0">
                        {slot.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-sm sm:text-base font-bold mt-1 truncate">{slot.subject}</p>
                  <p className="text-xs mt-1 truncate">{slot.teacher}</p>
                  <p className="text-xs opacity-80 truncate">{slot.room}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bottom Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mb-2.5 sm:mb-3">
            Important Schedule Notes &amp; Notices
          </h3>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
            <li>Science laboratory coats and goggles are mandatory for Physics &amp; Chemistry Lab blocks.</li>
            <li>Wednesday afternoon periods include co-curricular debates, clubs, and athletics trials.</li>
            <li>Students arriving after 07:55 AM must check in with the Gate Duty Officer.</li>
          </ul>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Schedule Summary
            </h3>
            {bundle.timetableMeta?.status && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                <Layers className="w-3 h-3" />
                {bundle.timetableMeta.status}
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 text-center">
            <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {scheduleStats.totalPeriods}
              </p>
              <p className="text-[10px] sm:text-[11px] text-slate-500">Weekly Periods</p>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {scheduleStats.labPracticals}
              </p>
              <p className="text-[10px] sm:text-[11px] text-slate-500">Lab Practicals</p>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70">
              <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {scheduleStats.estHours}h
              </p>
              <p className="text-[10px] sm:text-[11px] text-slate-500">Contact Hours</p>
            </div>
          </div>
        </div>
      </div>

      {/* Period Detail Modal */}
      {selectedSlot && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl">
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#0B2253] text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-[#F5B700] font-bold truncate">
                  {selectedSlot.day} · {selectedSlot.periodLabel}
                </p>
                <h3 className="text-sm sm:text-base font-bold truncate">{selectedSlot.subject}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="shrink-0 p-1"
                aria-label="Close period details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-3 text-sm">
              <p className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{selectedSlot.timeRange}</span>
              </p>
              <p className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <User className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{selectedSlot.teacher}</span>
              </p>
              <p className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{selectedSlot.room}</span>
              </p>
              <button
                type="button"
                onClick={() => setSelectedSlot(null)}
                className="mt-4 w-full py-2.5 sm:py-2 rounded-lg bg-[#0B2253] text-white text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
