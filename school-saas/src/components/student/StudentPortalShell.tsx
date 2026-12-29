'use client';

import { useEffect, useState, useTransition } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Upload, X, Loader2, CheckCircle2, FileText } from 'lucide-react';
import { submitStudentAssignmentAction } from '@/lib/actions/student-portal';
import type {
  StudentAssignmentItem,
  StudentNotificationItem,
  StudentPortalBundle,
  StudentPortalTab,
} from '@/lib/types/student-portal';
import { StudentPortalTopbar } from './StudentPortalTopbar';
import { DashboardHomeTab } from './tabs/DashboardHomeTab';
import { CoursesTab } from './tabs/CoursesTab';
import { TimetableTab } from './tabs/TimetableTab';
import { AssignmentsExamsTab } from './tabs/AssignmentsExamsTab';
import { GradesReportCardsTab } from './tabs/GradesReportCardsTab';
import { AttendanceTab } from './tabs/AttendanceTab';
import { LibraryTab } from './tabs/LibraryTab';
import { FeesReceiptsTab } from './tabs/FeesReceiptsTab';
import { MessagesAnnouncementsTab } from './tabs/MessagesAnnouncementsTab';
import { StudentProfileTab } from './tabs/StudentProfileTab';

const VALID_TABS = new Set<StudentPortalTab>([
  'dashboard',
  'courses',
  'timetable',
  'assignments',
  'grades',
  'attendance',
  'library',
  'fees',
  'messages',
  'profile',
]);

interface StudentPortalShellProps {
  bundle: StudentPortalBundle;
}

export function StudentPortalShell({ bundle }: StudentPortalShellProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlTab = searchParams.get('tab') as StudentPortalTab | null;
  const activeTab: StudentPortalTab =
    urlTab && VALID_TABS.has(urlTab) ? urlTab : 'dashboard';

  const [assignments, setAssignments] = useState<StudentAssignmentItem[]>(
    bundle.assignments,
  );
  const [notifications, setNotifications] = useState<StudentNotificationItem[]>(
    bundle.notifications,
  );

  // Shared Assignment Submission Modal
  const [submitTarget, setSubmitTarget] = useState<StudentAssignmentItem | null>(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>(
    bundle.assignments[0]?.id || '',
  );
  const [responseText, setResponseText] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [submitFeedback, setSubmitFeedback] = useState<string | null>(null);
  const [isSubmitting, startSubmitTransition] = useTransition();

  // Toast notice for document downloads
  const [downloadToast, setDownloadToast] = useState<string | null>(null);

  useEffect(() => {
    if (!downloadToast) return;
    const t = setTimeout(() => setDownloadToast(null), 2800);
    return () => clearTimeout(t);
  }, [downloadToast]);

  function handleSelectTab(tab: StudentPortalTab) {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', tab);
    const nextUrl = `${pathname}?${params.toString()}`;
    window.history.pushState(null, '', nextUrl);
    window.scrollTo({ top: 0 });
  }

  function handleMarkAllNotificationsRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  function handleDownloadDocument(title: string, body: string) {
    const safeFilename = title
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64);

    const content = [
      '====================================================================',
      title,
      `Issued by: ${bundle.school.name} (${bundle.school.location})`,
      `Student: ${bundle.student.fullName} | ID: ${bundle.student.admissionNumber}`,
      `Class: ${bundle.student.streamName} | Term: ${bundle.student.currentTerm}`,
      '====================================================================',
      '',
      body,
      '',
      'Generated via Student Portal Official Document Service.',
    ].join('\n');

    try {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${safeFilename || 'student_portal_document'}.txt`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownloadToast(`Downloaded: ${title}`);
    } catch {
      setDownloadToast(`Prepared document: ${title}`);
    }
  }

  function handleOpenSubmitModal(assignment?: StudentAssignmentItem) {
    if (assignment && (assignment.status === 'Submitted' || assignment.status === 'Graded')) {
      handleSelectTab('assignments');
      return;
    }
    const target =
      assignment ||
      assignments.find(
        (a) => a.status === 'Pending' || a.status === 'Due Tomorrow' || a.status === 'Draft Saved',
      ) ||
      assignments[0] ||
      null;
    setSubmitTarget(target);
    setSelectedAssignmentId(target?.id || '');
    setResponseText(target?.submissionText || '');
    setAttachmentName(target?.attachmentName || '');
    setSubmitFeedback(null);
    setShowSubmitModal(true);
  }

  function handleSubmitAssignment(e: React.FormEvent) {
    e.preventDefault();
    const targetId = submitTarget?.id || selectedAssignmentId;
    startSubmitTransition(async () => {
      const res = await submitStudentAssignmentAction(bundle.school.slug, {
        assignmentId: targetId,
        responseText,
        attachmentName: attachmentName || undefined,
      });
      setSubmitFeedback(res.message);
      if (res.success) {
        setAssignments((prev) =>
          prev.map((a) =>
            a.id === targetId
              ? {
                  ...a,
                  status: 'Submitted',
                  submissionText: responseText,
                  attachmentName: attachmentName || a.attachmentName,
                  submittedAtLabel: res.submittedAtLabel || a.submittedAtLabel,
                }
              : a,
          ),
        );
        setTimeout(() => {
          setShowSubmitModal(false);
          setSubmitFeedback(null);
        }, 900);
      }
    });
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] dark:bg-slate-950">
      <StudentPortalTopbar
        bundle={bundle}
        notifications={notifications}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onSelectTab={handleSelectTab}
      />

      {bundle.isPreviewMode && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800/60 px-4 sm:px-6 py-2 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2 no-print">
          <span>
            Administrator Preview Mode — Viewing Student Portal for{' '}
            <strong>{bundle.student.fullName}</strong> ({bundle.student.admissionNumber})
          </span>
        </div>
      )}

      {downloadToast && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 px-4 py-2.5 rounded-xl bg-[#0B2253] text-white text-xs font-semibold shadow-xl flex items-center gap-2 border border-amber-400/40 no-print">
          <CheckCircle2 className="w-4 h-4 text-[#F5B700] shrink-0" />
          <span className="truncate">{downloadToast}</span>
        </div>
      )}

      <main className="flex-1 p-3 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
        {activeTab === 'dashboard' && (
          <DashboardHomeTab
            bundle={bundle}
            assignments={assignments}
            onNavigateTab={handleSelectTab}
            onOpenAssignmentAction={handleOpenSubmitModal}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'courses' && (
          <CoursesTab
            bundle={bundle}
            onNavigateTab={handleSelectTab}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'timetable' && (
          <TimetableTab
            bundle={bundle}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'assignments' && (
          <AssignmentsExamsTab
            bundle={bundle}
            assignments={assignments}
            onOpenSubmitModal={handleOpenSubmitModal}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'grades' && (
          <GradesReportCardsTab
            bundle={bundle}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'attendance' && (
          <AttendanceTab
            bundle={bundle}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'library' && (
          <LibraryTab
            bundle={bundle}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'fees' && (
          <FeesReceiptsTab
            bundle={bundle}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'messages' && (
          <MessagesAnnouncementsTab
            bundle={bundle}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
        {activeTab === 'profile' && (
          <StudentProfileTab
            bundle={bundle}
            onDownloadDocument={handleDownloadDocument}
          />
        )}
      </main>

      {/* Shared Assignment Submission Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 no-print">
          <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0B2253] text-white flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold">Submit Coursework / Assignment</h3>
                <p className="text-xs text-slate-300 mt-0.5 truncate">
                  {bundle.student.fullName} · {bundle.student.admissionNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 shrink-0"
                aria-label="Close submission modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAssignment} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Select Assignment
                </label>
                <select
                  value={submitTarget?.id || selectedAssignmentId}
                  onChange={(e) => {
                    const hit = assignments.find((a) => a.id === e.target.value) || null;
                    setSubmitTarget(hit);
                    setSelectedAssignmentId(e.target.value);
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                >
                  {assignments
                    .filter((a) => a.status !== 'Graded')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.subject} — {a.title} ({a.dueDate})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Submission Notes / Written Response
                </label>
                <textarea
                  rows={4}
                  required={!attachmentName}
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder="Enter your solution summary or attach your PDF report below..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Attach File (PDF / DOCX)
                </label>
                <label className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 cursor-pointer hover:border-[#0B2253]">
                  <span className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 truncate">
                    <FileText className="w-4 h-4 text-[#0B2253] dark:text-amber-400" />
                    {attachmentName || 'Choose PDF or document file...'}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold">
                    Browse
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setAttachmentName(f.name);
                    }}
                  />
                </label>
              </div>

              {submitFeedback && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {submitFeedback}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  Submit Work
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
