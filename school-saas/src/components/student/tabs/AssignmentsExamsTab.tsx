'use client';

import { useMemo, useState } from 'react';
import {
  Upload,
  Download,
  CalendarClock,
  CheckCircle2,
  Calendar,
  TrendingUp,
  Search,
  MapPin,
  Clock,
  Users,
  AlertTriangle,
  X,
  FileText,
  ExternalLink,
  RotateCcw,
  UserCheck,
  Paperclip,
} from 'lucide-react';
import type {
  StudentAssignmentItem,
  StudentPortalBundle,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface AssignmentsExamsTabProps {
  bundle: StudentPortalBundle;
  assignments: StudentAssignmentItem[];
  onOpenSubmitModal: (assignment?: StudentAssignmentItem) => void;
  onDownloadDocument: (title: string, body: string) => void;
}

type FilterTab = 'all' | 'pending' | 'submitted' | 'graded' | 'schedule';

const SUBJECT_PILL: Record<StudentAssignmentItem['subjectTone'], string> = {
  purple: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300',
  amber: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
  cyan: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300',
  indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
};

function isPendingStatus(st: StudentAssignmentItem['status']): boolean {
  return st === 'Pending' || st === 'Due Tomorrow' || st === 'Draft Saved';
}

export function AssignmentsExamsTab({
  bundle,
  assignments,
  onOpenSubmitModal,
  onDownloadDocument,
}: AssignmentsExamsTabProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [subjectFilter, setSubjectFilter] = useState('All Subjects');
  const [typeFilter, setTypeFilter] = useState('All Types');
  const [searchQuery, setSearchQuery] = useState('');
  const [detailAssignment, setDetailAssignment] =
    useState<StudentAssignmentItem | null>(null);

  const pendingCount = useMemo(
    () => assignments.filter((a) => isPendingStatus(a.status)).length,
    [assignments],
  );
  const dueTomorrowCount = useMemo(
    () => assignments.filter((a) => a.status === 'Due Tomorrow').length,
    [assignments],
  );
  const submittedCount = useMemo(
    () => assignments.filter((a) => a.status === 'Submitted').length,
    [assignments],
  );
  const gradedCount = useMemo(
    () => assignments.filter((a) => a.status === 'Graded').length,
    [assignments],
  );
  const completedCount = submittedCount + gradedCount;
  const completionPct =
    assignments.length > 0
      ? Math.round((completedCount / assignments.length) * 100)
      : 0;

  const subjectOptions = useMemo(
    () => Array.from(new Set(assignments.map((a) => a.subject))).sort(),
    [assignments],
  );
  const typeOptions = useMemo(() => {
    const base = ['Lab Report', 'Essay', 'Problem Set', 'Test', 'Assignment', 'Homework'];
    const dynamic = assignments.map((a) => a.type);
    return Array.from(new Set([...dynamic, ...base]));
  }, [assignments]);

  const hasActiveFilters =
    subjectFilter !== 'All Subjects' ||
    typeFilter !== 'All Types' ||
    searchQuery.trim().length > 0;

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (filterTab === 'pending' && !isPendingStatus(a.status)) return false;
      if (filterTab === 'submitted' && a.status !== 'Submitted') return false;
      if (filterTab === 'graded' && a.status !== 'Graded') return false;
      if (subjectFilter !== 'All Subjects' && a.subject !== subjectFilter) return false;
      if (typeFilter !== 'All Types' && a.type !== typeFilter) return false;
      if (
        q &&
        !a.title.toLowerCase().includes(q) &&
        !a.subject.toLowerCase().includes(q) &&
        !a.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [assignments, filterTab, subjectFilter, typeFilter, searchQuery]);

  const examTitleLabel =
    bundle.assignmentsMeta?.examSessionLabel || bundle.student.currentTerm;
  const nextExamDate = bundle.examSchedule[0]?.dateLabel;

  const statusBadge = (st: StudentAssignmentItem['status']) => {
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

  function handleResetFilters() {
    setSubjectFilter('All Subjects');
    setTypeFilter('All Types');
    setSearchQuery('');
  }

  function renderActionButton(a: StudentAssignmentItem, fullWidth?: boolean) {
    const baseWidth = fullWidth ? 'w-full justify-center' : '';
    if (a.status === 'Submitted' || a.status === 'Graded') {
      return (
        <button
          type="button"
          onClick={() => setDetailAssignment(a)}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap',
            baseWidth,
          )}
        >
          {a.status === 'Graded' ? 'View Feedback' : 'View Submission'}
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onOpenSubmitModal(a)}
        className={cn(
          'inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors whitespace-nowrap',
          baseWidth,
        )}
      >
        <Upload className="w-3.5 h-3.5" />
        {a.status === 'Draft Saved' ? 'Resume' : 'Submit'}
      </button>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            Student Portal /{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Assignments &amp; Exams
            </span>
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight mt-0.5 sm:mt-1">
            Assignments &amp; Exams
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track coursework submissions, graded feedback, and upcoming examinations for{' '}
            {bundle.student.currentTerm}
            {bundle.assignmentsMeta?.isSynced
              ? ` · Synced with ${bundle.assignmentsMeta.sourceLabel}`
              : ''}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 shrink-0 no-print">
          <button
            type="button"
            onClick={() => onOpenSubmitModal()}
            disabled={assignments.every((a) => a.status === 'Graded')}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Submit Work</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onDownloadDocument(
                `${bundle.school.name} — Exam Timetable & Rules`,
                bundle.examSchedule
                  .map(
                    (e) =>
                      `${e.dateLabel} | ${e.timeRange} | ${e.title} | ${e.venue} (${e.seatLabel})${
                        e.invigilatorName ? ` | Invigilator: ${e.invigilatorName}` : ''
                      }`,
                  )
                  .join('\n'),
              )
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">Exam Timetable</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards — 2 columns per row on mobile & tablet, 4 on desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Pending Submission</span>
            <CalendarClock className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {pendingCount} {pendingCount === 1 ? 'Task' : 'Tasks'}
          </p>
          <p className="text-[11px] sm:text-xs text-amber-600 dark:text-amber-400 font-semibold mt-1 truncate">
            {dueTomorrowCount > 0
              ? `${dueTomorrowCount} due soon`
              : pendingCount === 0
              ? 'All caught up'
              : 'Ready to submit'}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Completed Work</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {completedCount} Done
          </p>
          <p className="text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-1 truncate">
            {assignments.length > 0 ? `${completionPct}% Completion` : 'No tasks yet'}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Upcoming Exams</span>
            <Calendar className="w-4 h-4 text-[#0B2253] dark:text-amber-400 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.examSchedule.length} Scheduled
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            {nextExamDate ? `Next: ${nextExamDate}` : 'Dates pending'}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Avg Score</span>
            <TrendingUp className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.avgAssignmentScore}
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            {bundle.student.className}
          </p>
        </div>
      </div>

      {/* Scrollable Filter Sub-Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none -mx-1 px-1">
        {(
          [
            { id: 'all', label: `All (${assignments.length})` },
            { id: 'pending', label: `Pending (${pendingCount})` },
            { id: 'submitted', label: `Submitted (${submittedCount})` },
            { id: 'graded', label: `Graded (${gradedCount})` },
            { id: 'schedule', label: `Exam Schedule (${bundle.examSchedule.length})` },
          ] as Array<{ id: FilterTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterTab(tab.id)}
            className={cn(
              'pb-2.5 sm:pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors tabular-nums shrink-0',
              filterTab === tab.id
                ? 'border-[#F5B700] text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Assignments List & Filters */}
      {filterTab !== 'schedule' ? (
        <div className="space-y-3 sm:space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
            <div className="relative w-full sm:w-64 sm:order-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assignment title..."
                className="w-full h-9 pl-8 pr-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0B2253] dark:focus:border-amber-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:order-1">
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="h-9 px-2.5 sm:px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-0"
              >
                <option>All Subjects</option>
                {subjectOptions.map((sub) => (
                  <option key={sub}>{sub}</option>
                ))}
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 px-2.5 sm:px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-0"
              >
                <option>All Types</option>
                {typeOptions.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {filteredAssignments.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center">
              <FileText className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2.5" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No assignments match your filter
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Try switching status tabs or clearing your subject and search filters.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B2253] text-white text-xs font-semibold"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile & Tablet Card List */}
              <div className="lg:hidden space-y-3">
                {filteredAssignments.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-md text-[11px] font-semibold truncate max-w-[65%]',
                          SUBJECT_PILL[a.subjectTone],
                        )}
                      >
                        {a.subject}
                      </span>
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0',
                          statusBadge(a.status),
                        )}
                      >
                        {a.status}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {a.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                        {a.description}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                          Type
                        </p>
                        <p className="font-medium text-slate-700 dark:text-slate-200 mt-0.5">
                          {a.type}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                          {a.status === 'Graded' ? 'Recorded' : 'Due Date'}
                        </p>
                        <p className="font-medium text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                          {a.dueDate}
                        </p>
                      </div>
                      {a.scoreLabel && (
                        <div className="col-span-2 flex items-center justify-between pt-1">
                          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                            Score
                          </span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {a.scoreLabel}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {renderActionButton(a, true)}
                      {a.resourceUrl && (
                        <a
                          href={a.resourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                          aria-label={`Open resource for ${a.title}`}
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View */}
              <div className="hidden lg:block rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full min-w-[780px] text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="py-3.5 px-4">Subject</th>
                      <th className="py-3.5 px-4">Assignment Title &amp; Details</th>
                      <th className="py-3.5 px-4">Type</th>
                      <th className="py-3.5 px-4">Due Date</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Score / Feedback</th>
                      <th className="py-3.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {filteredAssignments.map((a) => (
                      <tr
                        key={a.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <span
                            className={cn(
                              'px-2.5 py-1 rounded-md font-semibold whitespace-nowrap inline-block',
                              SUBJECT_PILL[a.subjectTone],
                            )}
                          >
                            {a.subject}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 max-w-[300px]">
                          <p className="font-bold text-slate-900 dark:text-white leading-snug">
                            {a.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                            {a.description}
                          </p>
                          {a.resourceUrl && (
                            <a
                              href={a.resourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B2253] dark:text-amber-400 hover:underline mt-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Open Coursework
                            </a>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {a.type}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {a.dueDate}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={cn(
                              'px-2.5 py-0.5 rounded-full text-[10px] font-bold',
                              statusBadge(a.status),
                            )}
                          >
                            {a.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                          {a.scoreLabel ? (
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {a.scoreLabel}
                            </span>
                          ) : a.submittedAtLabel ? (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Sent {a.submittedAtLabel}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {renderActionButton(a)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : null}

      {/* Exam Schedule + Rules */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
        <div className="xl:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {examTitleLabel} Examinations Schedule
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Hall allocation, start times, invigilators, and assigned examination seats
                {bundle.assignmentsMeta?.examsSynced ? ' · Synced with Exam Office' : ''}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-semibold tabular-nums">
              {bundle.examSchedule.length} {bundle.examSchedule.length === 1 ? 'Paper' : 'Papers'}
            </span>
          </div>

          {bundle.examSchedule.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
              No examination papers have been scheduled yet for your class.
            </div>
          ) : (
            <div className="space-y-2.5 sm:space-y-3">
              {bundle.examSchedule.map((ex) => (
                <div
                  key={ex.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {ex.title}
                      </p>
                      {ex.status && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 text-[10px] font-semibold">
                          {ex.status}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        {ex.dateLabel}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        {ex.timeRange}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        {ex.venue}
                      </span>
                      {ex.invigilatorName && (
                        <span className="inline-flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5 shrink-0" />
                          {ex.invigilatorName}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#0B2253] text-white text-xs font-bold self-start sm:self-center shrink-0 whitespace-nowrap">
                    {ex.seatLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="xl:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 h-fit">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Examination Rules &amp; Conduct
            </h3>
          </div>
          <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <li className="flex items-start gap-2.5">
              <Users className="w-3.5 h-3.5 text-[#0B2253] dark:text-amber-400 mt-0.5 flex-shrink-0" />
              <span>
                Arrive at the examination hall 20 minutes before the scheduled start time with your
                Student ID.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <FileText className="w-3.5 h-3.5 text-[#0B2253] dark:text-amber-400 mt-0.5 flex-shrink-0" />
              <span>
                Only non-programmable scientific calculators and transparent stationery pouches are
                permitted.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500 mt-0.5 flex-shrink-0" />
              <span>
                Mobile phones, smartwatches, and unauthorized notes are strictly prohibited inside
                exam venues.
              </span>
            </li>
          </ul>
        </div>
      </div>

      {/* Feedback / Submission Details Modal */}
      {detailAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0B2253] text-white flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] text-[#F5B700] font-bold">
                  {detailAssignment.subject} · {detailAssignment.status}
                </p>
                <h3 className="text-sm sm:text-base font-bold leading-snug mt-0.5">
                  {detailAssignment.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailAssignment(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm overflow-y-auto">
              {detailAssignment.scoreLabel && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    Recorded Score
                  </span>
                  <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {detailAssignment.scoreLabel}
                  </span>
                </div>
              )}
              {detailAssignment.submittedAtLabel && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Submitted on <strong className="text-slate-800 dark:text-slate-200">{detailAssignment.submittedAtLabel}</strong>
                </p>
              )}
              {detailAssignment.teacherFeedback && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-xs">
                  <p className="font-bold text-slate-900 dark:text-white mb-1">
                    Teacher Feedback ({detailAssignment.teacherName})
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {detailAssignment.teacherFeedback}
                  </p>
                </div>
              )}
              {detailAssignment.submissionText && (
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                  <p className="font-bold text-slate-900 dark:text-white mb-1">Your Submission</p>
                  <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {detailAssignment.submissionText}
                  </p>
                </div>
              )}
              {detailAssignment.attachmentName && (
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <Paperclip className="w-3.5 h-3.5 text-[#0B2253] dark:text-amber-400 shrink-0" />
                  <span className="truncate font-medium">{detailAssignment.attachmentName}</span>
                </div>
              )}
              {detailAssignment.resourceUrl && (
                <a
                  href={detailAssignment.resourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-1.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0B2253] dark:text-amber-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Attached Resource
                </a>
              )}
              <button
                type="button"
                onClick={() => setDetailAssignment(null)}
                className="w-full py-2.5 rounded-lg bg-[#0B2253] hover:bg-[#133273] text-white text-xs font-bold transition-colors"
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
