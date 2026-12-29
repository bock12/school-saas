'use client';

import { useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  Users,
  ClipboardList,
  Calendar,
  Download,
  FileText,
  FlaskConical,
  ExternalLink,
  Play,
  X,
  CheckCircle2,
  Clock,
  MessageSquare,
} from 'lucide-react';
import type {
  StudentCourseItem,
  StudentLearningResource,
  StudentPortalBundle,
  StudentPortalTab,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface CoursesTabProps {
  bundle: StudentPortalBundle;
  onNavigateTab: (tab: StudentPortalTab) => void;
  onDownloadDocument: (title: string, body: string) => void;
}

const ACCENT_TOP_BORDER: Record<StudentCourseItem['accentColor'], string> = {
  blue: 'border-t-blue-600',
  indigo: 'border-t-indigo-600',
  purple: 'border-t-purple-600',
  emerald: 'border-t-emerald-600',
  amber: 'border-t-amber-500',
  teal: 'border-t-teal-600',
};

const PROGRESS_COLOR: Record<StudentCourseItem['accentColor'], string> = {
  blue: 'bg-blue-600',
  indigo: 'bg-indigo-600',
  purple: 'bg-purple-600',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  teal: 'bg-teal-600',
};

export function CoursesTab({
  bundle,
  onNavigateTab,
  onDownloadDocument,
}: CoursesTabProps) {
  const [selectedCourse, setSelectedCourse] = useState<StudentCourseItem | null>(null);
  const [previewVideo, setPreviewVideo] = useState<StudentLearningResource | null>(null);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Student Portal / <span className="font-semibold text-slate-800 dark:text-slate-200">My Courses &amp; Subjects</span>
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight mt-1">
            My Courses &amp; Subjects
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Enrolled subjects, syllabi, learning materials, and subject instructors for {bundle.student.currentTerm}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('timetable')}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2.5 sm:py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Timetable</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onDownloadDocument(
                `${bundle.school.name} — ${bundle.student.currentTerm} Course Syllabi`,
                bundle.courses
                  .map(
                    (c) =>
                      `${c.courseCode} ${c.subjectName} (${c.teacherName})\n${c.description}\n${c.syllabusUnits.map((u) => `  - ${u.title} [${u.weeks}]`).join('\n')}\n`,
                  )
                  .join('\n'),
              )
            }
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold shadow-xs whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="sm:hidden">Syllabi Pack</span>
            <span className="hidden sm:inline">Download Syllabi Pack</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards — 2 columns per row on mobile & tablet, 4 columns on desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Enrolled Courses</span>
            <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 leading-tight">
            {bundle.kpis.enrolledCourses} Active
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug truncate">
            {bundle.student.streamName}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Syllabus Progress</span>
            <CheckSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 tabular-nums leading-tight">
            {bundle.kpis.overallSyllabusPct}%
          </p>
          <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${bundle.kpis.overallSyllabusPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Assigned Faculty</span>
            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0B2253] dark:text-amber-400 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 leading-tight">
            {bundle.kpis.instructorsCount} Faculty
          </p>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug">
            Science &amp; Humanities Depts
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium truncate">Core Credits</span>
            <ClipboardList className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500 shrink-0" />
          </div>
          <p className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5 sm:mt-2 leading-tight">
            {bundle.kpis.creditsEarnedLabel}
          </p>
          <p className="text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-1 leading-snug">
            On track for promotion
          </p>
        </div>
      </div>

      {/* 2x3 Course Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-5">
        {bundle.courses.map((course) => (
          <article
            key={course.id}
            className={cn(
              'rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-4 p-4 sm:p-5 flex flex-col justify-between shadow-2xs hover:shadow-md transition-shadow min-w-0',
              ACCENT_TOP_BORDER[course.accentColor],
            )}
          >
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 font-mono shrink-0">
                  {course.courseCode}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {course.room}
                </span>
              </div>

              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-2.5 sm:mt-3 leading-snug">
                {course.subjectName}
              </h3>

              <div className="flex items-center gap-2.5 mt-2.5 sm:mt-3 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#0B2253] text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                  {course.teacherInitials}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                    {course.teacherName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {course.category}
                  </p>
                </div>
              </div>

              <div className="mt-3.5 sm:mt-4">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-500 dark:text-slate-400">Syllabus Progress</span>
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {course.progressPct}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={cn('h-full rounded-full', PROGRESS_COLOR[course.accentColor])}
                    style={{ width: `${course.progressPct}%` }}
                  />
                </div>
              </div>

              <div className="mt-3.5 sm:mt-4 grid grid-cols-3 gap-1.5 sm:gap-2 text-center py-2 sm:py-2.5 px-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-[11px] sm:text-xs">
                <div className="min-w-0">
                  <p className="text-[10px] text-slate-400 uppercase truncate">Attendance</p>
                  <p className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {course.attendedPeriods}/{course.totalPeriods}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] text-slate-400 uppercase truncate">Tasks</p>
                  <p className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {course.assignmentsCount}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] text-slate-400 uppercase truncate">Grade</p>
                  <p className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                    {course.gradeLetter} ({course.gradePct}%)
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-3.5 sm:mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <button
                  type="button"
                  onClick={() => setSelectedCourse(course)}
                  className="inline-flex items-center gap-1 hover:text-[#0B2253] dark:hover:text-amber-400 whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  Syllabus
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('assignments')}
                  className="inline-flex items-center gap-1 hover:text-[#0B2253] dark:hover:text-amber-400 whitespace-nowrap"
                >
                  <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                  {course.secondaryLinkLabel}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCourse(course)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B2253] hover:bg-[#133273] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                Enter Class
                <ExternalLink className="w-3 h-3 shrink-0" />
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Bottom 2 Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Recent Learning Materials &amp; Resources
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3.5 sm:mb-4">
            Download lecture slides, solved problem sets, and video recordings
          </p>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {bundle.resources.map((res) => (
              <div
                key={res.id}
                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                  <div
                    className={cn(
                      'w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0',
                      res.fileType === 'video'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300',
                    )}
                  >
                    {res.fileType === 'video' ? (
                      <Play className="w-4 h-4" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 sm:truncate">
                      {res.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                      {res.subject} · {res.uploadedBy} · {res.uploadedDate} · {res.fileSize}
                    </p>
                  </div>
                </div>
                {res.fileType === 'video' ? (
                  <button
                    type="button"
                    onClick={() => setPreviewVideo(res)}
                    className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg bg-[#0B2253] text-white text-xs font-semibold shrink-0 text-center whitespace-nowrap"
                  >
                    Watch Lecture
                  </button>
                ) : res.url ? (
                  <a
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    Open Resource
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onDownloadDocument(
                        res.title,
                        `Course Material: ${res.title}\nSubject: ${res.subject}\nInstructor: ${res.uploadedBy}\nFile Size: ${res.fileSize}`,
                      )
                    }
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    Download
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
            Academic Notifications &amp; Office Hours
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3.5 sm:mb-4">
            Weekly instructor availability for 1-on-1 consultations
          </p>

          <div className="space-y-2.5 sm:space-y-3">
            {bundle.courses.slice(0, 4).map((c) => (
              <div
                key={c.id}
                className="p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2.5 sm:gap-3 min-w-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {c.teacherName} · {c.subjectName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span className="truncate">{c.teacherOfficeHours}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('messages')}
                  className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#0B2253] dark:text-amber-400 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                  aria-label={`Message ${c.teacherName}`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Course Workspace / Syllabus Modal */}
      {selectedCourse && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl">
            <div className="sticky top-0 px-4 sm:px-6 py-3.5 sm:py-4 bg-[#0B2253] text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-[#F5B700] font-bold font-mono truncate">
                  {selectedCourse.courseCode} · {selectedCourse.room}
                </p>
                <h3 className="text-sm sm:text-base font-bold truncate">{selectedCourse.subjectName} Workspace</h3>
              </div>
              <button type="button" onClick={() => setSelectedCourse(null)} className="shrink-0 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {selectedCourse.description}
              </p>
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Syllabus Units
                </p>
                {selectedCourse.syllabusUnits.map((u) => (
                  <div
                    key={u.title}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2
                        className={cn(
                          'w-4 h-4 shrink-0',
                          u.status === 'completed'
                            ? 'text-emerald-600'
                            : u.status === 'in_progress'
                            ? 'text-amber-500'
                            : 'text-slate-300',
                        )}
                      />
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {u.title}
                      </span>
                    </div>
                    <span className="text-slate-500 shrink-0 whitespace-nowrap">{u.weeks}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedCourse(null)}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigateTab('assignments');
                    setSelectedCourse(null);
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg bg-[#F5B700] text-[#0B2253] text-xs font-bold"
                >
                  Open Course Assignments
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lecture Video Preview Modal */}
      {previewVideo && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl">
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#0B2253] text-white flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold truncate">{previewVideo.title}</h3>
              <button type="button" onClick={() => setPreviewVideo(null)} className="shrink-0 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-4">
              <div className="aspect-video rounded-xl bg-[#0B2253] text-white flex flex-col items-center justify-center gap-2 p-4 sm:p-6 text-center">
                <Play className="w-9 h-9 sm:w-10 sm:h-10 text-[#F5B700]" />
                <p className="text-xs sm:text-sm font-bold">{previewVideo.title}</p>
                <p className="text-[11px] sm:text-xs text-slate-300">
                  Recorded by {previewVideo.uploadedBy} · Duration {previewVideo.fileSize}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="w-full py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Close Player
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
