'use client';

import { useMemo, useState } from 'react';
import {
  Download,
  Printer,
  Calendar,
  Award,
  BarChart3,
  BookCheck,
  X,
  TrendingUp,
} from 'lucide-react';
import type {
  StudentGradeItem,
  StudentPortalBundle,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface GradesReportCardsTabProps {
  bundle: StudentPortalBundle;
  onDownloadDocument: (title: string, body: string) => void;
}

type GradesSubTab = 'current' | 'report_cards' | 'gpa_trend' | 'transcript';

function gradeBadgeTone(letter: string): string {
  const up = letter.toUpperCase();
  if (up.startsWith('A')) {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
  if (up.startsWith('B')) {
    return 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300';
  }
  if (up.startsWith('C')) {
    return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
  }
  if (up.startsWith('D') || up.startsWith('E')) {
    return 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300';
  }
  return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
}

export function GradesReportCardsTab({
  bundle,
  onDownloadDocument,
}: GradesReportCardsTabProps) {
  const availableTerms = useMemo(() => {
    const list =
      bundle.gradesMeta?.availableTerms && bundle.gradesMeta.availableTerms.length > 0
        ? bundle.gradesMeta.availableTerms
        : [bundle.student.currentTerm, 'Third Term 2025/2026', 'Second Term 2025/2026'];
    return Array.from(new Set(list));
  }, [bundle.gradesMeta, bundle.student.currentTerm]);

  const [selectedTerm, setSelectedTerm] = useState(availableTerms[0] || bundle.student.currentTerm);
  const [activeSubTab, setActiveSubTab] = useState<GradesSubTab>('current');
  const [detailGrade, setDetailGrade] = useState<StudentGradeItem | null>(null);

  // Filter subject grades when multiple terms are present in synced DB records
  const termGrades = useMemo(() => {
    const exact = bundle.grades.filter((g) => g.termLabel === selectedTerm);
    return exact.length > 0 ? exact : bundle.grades;
  }, [bundle.grades, selectedTerm]);

  const caMaxLabel =
    bundle.gradesMeta?.caMaxLabel ||
    (termGrades.length > 0 ? Math.max(...termGrades.map((g) => g.caMax)) : 30);
  const examMaxLabel =
    bundle.gradesMeta?.examMaxLabel ||
    (termGrades.length > 0 ? Math.max(...termGrades.map((g) => g.examMax)) : 70);

  const caAvg =
    termGrades.length > 0
      ? (termGrades.reduce((acc, g) => acc + g.caScore, 0) / termGrades.length).toFixed(1)
      : '0.0';
  const examAvg =
    termGrades.length > 0
      ? (termGrades.reduce((acc, g) => acc + g.examScore, 0) / termGrades.length).toFixed(1)
      : '0.0';

  const termAvgPct =
    termGrades.length > 0
      ? `${(termGrades.reduce((acc, g) => acc + g.totalPct, 0) / termGrades.length).toFixed(1)}%`
      : bundle.kpis.overallAveragePct;

  const standingLabel = bundle.gradesMeta?.standingLabel || 'Honors Standing';
  const standingShort =
    standingLabel.includes('First-Class')
      ? 'Promoted · Honors'
      : standingLabel.includes('Support')
      ? 'Needs Review'
      : 'Good Standing';

  const hasExactTermMatch = bundle.grades.some((g) => g.termLabel === selectedTerm);

  function handleExportReportCard() {
    onDownloadDocument(
      `${bundle.school.name} — Official Report Card (${selectedTerm})`,
      [
        `Student: ${bundle.student.fullName} (${bundle.student.admissionNumber})`,
        `Class: ${bundle.student.streamName} | Class Rank: ${bundle.kpis.classRank}`,
        `GPA: ${bundle.kpis.gpa}/4.0 | Term Average: ${termAvgPct} (${bundle.kpis.overallGradeLetter})`,
        bundle.gradesMeta?.gradingSchemeName
          ? `Grading Scheme: ${bundle.gradesMeta.gradingSchemeName}`
          : '',
        '',
        ...termGrades.map(
          (g) =>
            `${g.subject}: CA ${g.caScore}/${g.caMax} + Exam ${g.examScore}/${g.examMax} = ${g.totalPct}% (${g.gradeLetter}) — ${g.remarks}`,
        ),
        '',
        `Class Teacher Remark: "${bundle.teacherRemark.text}" — ${bundle.teacherRemark.author}`,
        `Principal Remark: "${bundle.principalRemark.text}" — ${bundle.principalRemark.author}`,
      ]
        .filter(Boolean)
        .join('\n'),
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
              Grades &amp; Report Cards
            </span>
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight mt-0.5 sm:mt-1">
            Grades &amp; Report Cards
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Continuous Assessment (CA), exam scores, report cards, and GPA analytics
            {bundle.gradesMeta?.isSynced
              ? ` · Synced with ${bundle.gradesMeta.sourceLabel}${
                  bundle.gradesMeta.gradingSchemeName
                    ? ` (${bundle.gradesMeta.gradingSchemeName})`
                    : ''
                }`
              : ''}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-2.5 shrink-0 no-print">
          <select
            value={selectedTerm}
            onChange={(e) => setSelectedTerm(e.target.value)}
            aria-label="Select academic term"
            className="h-9 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 w-full sm:w-auto"
          >
            {availableTerms.map((term) => (
              <option key={term} value={term}>
                {term}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={handleExportReportCard}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold shadow-xs transition-colors"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Download PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4 KPI Cards — 2 columns per row on mobile & tablet, 4 on desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Cumulative GPA</span>
            <Award className="w-4 h-4 text-[#F5B700] shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.gpa}{' '}
            <span className="text-xs sm:text-sm font-medium text-slate-400">/ 4.0</span>
          </p>
          <p className="text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-1 truncate">
            {standingLabel}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Overall Average</span>
            <BarChart3 className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {termAvgPct}{' '}
            <span className="text-sm sm:text-base text-slate-500 dark:text-slate-400">
              ({bundle.kpis.overallGradeLetter})
            </span>
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            Rank: {bundle.kpis.classRank}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">CA Average ({caMaxLabel}%)</span>
            <BookCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {caAvg}{' '}
            <span className="text-xs sm:text-sm font-medium text-slate-400">/ {caMaxLabel}</span>
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            Quizzes, Labs &amp; Homework
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Exam Avg ({examMaxLabel}%)</span>
            <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {examAvg}{' '}
            <span className="text-xs sm:text-sm font-medium text-slate-400">/ {examMaxLabel}</span>
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
            Written &amp; Practical Exams
          </p>
        </div>
      </div>

      {/* Scrollable Sub-Tabs */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none -mx-1 px-1">
        {(
          [
            { id: 'current', label: 'Current Term Grades' },
            { id: 'report_cards', label: 'Termly Report Cards' },
            { id: 'gpa_trend', label: 'GPA Trend & Analytics' },
            { id: 'transcript', label: 'Transcript History' },
          ] as Array<{ id: GradesSubTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id)}
            className={cn(
              'pb-2.5 sm:pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors shrink-0',
              activeSubTab === tab.id
                ? 'border-[#F5B700] text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {(activeSubTab === 'current' || activeSubTab === 'report_cards') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
          {/* Subject Grade Breakdown */}
          <div className="xl:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Subject Grade Breakdown ({selectedTerm})
              </h2>
              <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                CA {caMaxLabel}% + Exam {examMaxLabel}% = 100%
              </span>
            </div>

            {!hasExactTermMatch && (
              <div className="px-4 sm:px-5 py-2 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200/60 dark:border-amber-900/50 text-[11px] text-amber-800 dark:text-amber-300">
                Showing latest available subject breakdown for reference while {selectedTerm} records finalize.
              </div>
            )}

            {/* Mobile & Tablet Card View */}
            <div className="lg:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {termGrades.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setDetailGrade(g)}
                  className="w-full text-left p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {g.subject}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {g.teacher}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                        {g.totalPct}%
                      </span>
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-full text-[11px] font-bold',
                          gradeBadgeTone(g.gradeLetter),
                        )}
                      >
                        {g.gradeLetter}
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B2253] dark:bg-[#F5B700]"
                      style={{ width: `${Math.max(4, Math.min(100, g.totalPct))}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    <span>
                      CA: <strong>{g.caScore}</strong>/{g.caMax} · Exam: <strong>{g.examScore}</strong>/{g.examMax}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 truncate max-w-[55%]">
                      {g.remarks}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[660px] text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">CA ({caMaxLabel}%)</th>
                    <th className="py-3 px-4">Exam ({examMaxLabel}%)</th>
                    <th className="py-3 px-4">Total (100%)</th>
                    <th className="py-3 px-4">Grade</th>
                    <th className="py-3 px-4">Teacher Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {termGrades.map((g) => (
                    <tr
                      key={g.id}
                      onClick={() => setDetailGrade(g)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900 dark:text-white">{g.subject}</p>
                        <p className="text-[11px] text-slate-400">{g.teacher}</p>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums whitespace-nowrap">
                        {g.caScore} / {g.caMax}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums whitespace-nowrap">
                        {g.examScore} / {g.examMax}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {g.totalPct}%
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={cn(
                            'px-2.5 py-0.5 rounded-full font-bold',
                            gradeBadgeTone(g.gradeLetter),
                          )}
                        >
                          {g.gradeLetter}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                        {g.remarks}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Official Report Card Preview */}
          <div className="xl:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden h-fit">
            <div className="p-4 sm:p-5 bg-[#0B2253] text-white">
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#F5B700]">
                Official Academic Record
              </p>
              <h3 className="text-sm sm:text-base font-bold mt-0.5 truncate">
                {bundle.school.name}
              </h3>
              <p className="text-xs text-slate-300">{selectedTerm} Report Card</p>
            </div>
            <div className="p-4 sm:p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <div className="min-w-0">
                  <p className="text-slate-400">Student</p>
                  <p className="font-bold text-slate-900 dark:text-white truncate">
                    {bundle.student.fullName}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Class Rank</p>
                  <p className="font-bold text-slate-900 dark:text-white truncate">
                    {bundle.kpis.classRank}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">GPA</p>
                  <p className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {bundle.kpis.gpa} / 4.0
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Standing</p>
                  <p className="font-bold text-slate-900 dark:text-white truncate">
                    {standingShort}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <p className="font-bold text-slate-900 dark:text-white">
                    Class Teacher&apos;s Remark
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 italic leading-relaxed">
                    &ldquo;{bundle.teacherRemark.text}&rdquo;
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">— {bundle.teacherRemark.author}</p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <p className="font-bold text-slate-900 dark:text-white">
                    Principal&apos;s Remark
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 italic leading-relaxed">
                    &ldquo;{bundle.principalRemark.text}&rdquo;
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">— {bundle.principalRemark.author}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleExportReportCard}
                className="w-full py-2.5 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] font-bold transition-colors no-print"
              >
                Export Official PDF Summary
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GPA & Subject Distribution Comparison */}
      {(activeSubTab === 'gpa_trend' || activeSubTab === 'current') && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Subject Score vs Class Average
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tap any subject bar to inspect CA and exam breakdown
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0B2253]" />
                Your Score
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#F5B700]" />
                Class Average
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1 -mx-1 px-1">
            <div className="min-w-[420px] h-48 flex items-end justify-between gap-3 sm:gap-5 px-2 border-b border-slate-200 dark:border-slate-800">
              {termGrades.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setDetailGrade(g)}
                  className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group"
                >
                  <div className="w-full flex items-end justify-center gap-1 sm:gap-1.5 h-36">
                    <div
                      className="w-4 sm:w-6 rounded-t bg-[#0B2253] group-hover:opacity-90 transition-opacity"
                      style={{ height: `${Math.max(4, Math.min(100, g.totalPct))}%` }}
                      title={`${g.subject}: ${g.totalPct}%`}
                    />
                    <div
                      className="w-4 sm:w-6 rounded-t bg-[#F5B700] group-hover:opacity-90 transition-opacity"
                      style={{ height: `${Math.max(4, Math.min(100, g.classAvgPct))}%` }}
                      title={`Class Avg: ${g.classAvgPct}%`}
                    />
                  </div>
                  <div className="pb-1.5 text-center leading-tight">
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      {g.shortCode}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {g.totalPct}%
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Term-over-Term GPA Trend Card on Analytics tab */}
      {activeSubTab === 'gpa_trend' && bundle.termHistory.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Term-by-Term GPA Progression
            </h3>
          </div>
          <div className="space-y-3">
            {bundle.termHistory.map((h) => {
              const gpaNum = Math.max(0, Math.min(4, Number.parseFloat(h.gpa) || 0));
              const pctWidth = Math.max(8, Math.round((gpaNum / 4) * 100));
              return (
                <div key={h.term} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">{h.term}</span>
                    <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                      GPA <strong className="text-[#0B2253] dark:text-amber-400">{h.gpa}</strong> ·{' '}
                      {h.averagePct} · {h.rank}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0B2253] to-[#F5B700]"
                      style={{ width: `${pctWidth}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Transcript History */}
      {activeSubTab === 'transcript' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Official Term Transcript History
            </h3>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {bundle.termHistory.map((h) => (
              <div key={h.term} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{h.term}</p>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                    {h.status}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">GPA</p>
                    <p className="font-bold text-[#0B2253] dark:text-amber-400 mt-0.5">{h.gpa}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">Average</p>
                    <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {h.averagePct}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">Rank</p>
                    <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                      {h.rank}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Tablet & Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-400">
                  <th className="py-3.5 px-4">Academic Term</th>
                  <th className="py-3.5 px-4">Term GPA</th>
                  <th className="py-3.5 px-4">Overall Average</th>
                  <th className="py-3.5 px-4">Class Rank</th>
                  <th className="py-3.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {bundle.termHistory.map((h) => (
                  <tr key={h.term} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">
                      {h.term}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-[#0B2253] dark:text-amber-400 tabular-nums">
                      {h.gpa}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">{h.averagePct}</td>
                    <td className="py-3.5 px-4">{h.rank}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] font-bold">
                        {h.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Subject Breakdown Modal */}
      {detailGrade && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-sm max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0B2253] text-white flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] text-[#F5B700] font-bold">{detailGrade.termLabel}</p>
                <h3 className="text-sm sm:text-base font-bold leading-snug mt-0.5">
                  {detailGrade.subject} Breakdown
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailGrade(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close breakdown"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs overflow-y-auto">
              <div className="space-y-2.5 tabular-nums">
                <p className="flex justify-between gap-2">
                  <span className="text-slate-400">Instructor</span>
                  <span className="font-bold text-slate-900 dark:text-white text-right">
                    {detailGrade.teacher}
                  </span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-slate-400">Continuous Assessment</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {detailGrade.caScore} / {detailGrade.caMax}
                  </span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-slate-400">Terminal Examination</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {detailGrade.examScore} / {detailGrade.examMax}
                  </span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-slate-400">Class Average</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {detailGrade.classAvgPct}%
                  </span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-slate-400">Final Grade</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {detailGrade.totalPct}% ({detailGrade.gradeLetter})
                  </span>
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 space-y-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Your Score</span>
                    <span className="font-bold tabular-nums">{detailGrade.totalPct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B2253]"
                      style={{ width: `${Math.max(4, Math.min(100, detailGrade.totalPct))}%` }}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500">Class Average</span>
                    <span className="font-bold tabular-nums">{detailGrade.classAvgPct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#F5B700]"
                      style={{ width: `${Math.max(4, Math.min(100, detailGrade.classAvgPct))}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <p className="font-bold text-slate-900 dark:text-white mb-0.5">Remark</p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {detailGrade.remarks}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setDetailGrade(null)}
                className="w-full py-2.5 rounded-lg bg-[#0B2253] hover:bg-[#133273] text-white font-bold transition-colors"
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
