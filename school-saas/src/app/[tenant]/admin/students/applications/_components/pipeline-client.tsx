'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  DollarSign,
  Eye,
  FileText,
  Kanban,
  Link2,
  List,
  Search,
  X,
} from 'lucide-react';
import {
  allocateAndMatriculateApplicant,
  progressApplicantStage,
  rejectApplicant,
  saveApplicantEvaluation,
  scheduleApplicantAssessment,
  scheduleApplicantInterview,
  toggleApplicantDocsVerified,
  toggleApplicantFeeCleared,
} from '../../admissions/actions';
import type {
  Applicant,
  ApplicantHistoryItem,
  ApplicantStage,
  ClassArmOption,
} from '../../admissions/types';
import { ApplicantInspectModal, type ModalActionResult } from './applicant-inspect-modal';
import {
  CredentialsRevealModal,
  type CredentialCardItem,
} from '@/components/shared/credentials-reveal-modal';
import {
  DEFAULT_ASSESSMENT_LOCATION,
  DEFAULT_INTERVIEW_LOCATION,
  PIPELINE_STAGES,
  STAGE_REJECTION_PRESETS,
  extractLatestScheduleNote,
  flattenClassArmOptions,
  formatDisplayDate,
  formatDisplayDateTime,
  getInitials,
  getReferenceCode,
  getSmartDetectedMissingRequirements,
  getStageMeta,
  isImageDocumentUrl,
  isPdfDocumentUrl,
  isSafeDocumentUrl,
  toDateTimeLocalValue,
  toIsoTimestamp,
} from './pipeline-utils';

export function ApplicationsPipeline({
  serverApplicants,
  tenantSlug,
  classOptions = [],
}: {
  serverApplicants: Applicant[];
  tenantSlug: string;
  classOptions?: ClassArmOption[];
}) {
  const router = useRouter();
  const [applicants, setApplicants] = useState<Applicant[]>(serverApplicants);
  const [selectedStage, setSelectedStage] = useState<ApplicantStage>('Application');
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [search, setSearch] = useState('');

  // Store ID so the open Inspect dialog always reflects live applicant updates
  const [selectedAuditApplicantId, setSelectedAuditApplicantId] = useState<string | null>(null);

  // Toast feedback (replaces window.alert)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Approve modal state (quick row action)
  const [showApproveModal, setShowApproveModal] = useState<Applicant | null>(null);
  const [approveComment, setApproveComment] = useState('');
  const [interviewScoreInput, setInterviewScoreInput] = useState<string>('');
  const [mathScoreInput, setMathScoreInput] = useState<string>('');
  const [englishScoreInput, setEnglishScoreInput] = useState<string>('');
  const [scienceScoreInput, setScienceScoreInput] = useState<string>('');
  const [receiptNumberInput, setReceiptNumberInput] = useState('');
  const [paymentMethodInput, setPaymentMethodInput] = useState('Bank Transfer');

  // Standalone schedule modals (quick row actions)
  const [showScheduleModal, setShowScheduleModal] = useState<Applicant | null>(null);
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleLocation, setScheduleLocation] = useState(DEFAULT_INTERVIEW_LOCATION);
  const [scheduleNotes, setScheduleNotes] = useState('');

  const [showScheduleAssessmentModal, setShowScheduleAssessmentModal] = useState<Applicant | null>(
    null
  );
  const [scheduleAssessmentDate, setScheduleAssessmentDate] = useState('');
  const [scheduleAssessmentLocation, setScheduleAssessmentLocation] = useState(
    DEFAULT_ASSESSMENT_LOCATION
  );
  const [scheduleAssessmentNotes, setScheduleAssessmentNotes] = useState('');

  // Reject modal state
  const [showRejectModal, setShowRejectModal] = useState<Applicant | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('');

  // Allocation modal state
  const [showAllocationModal, setShowAllocationModal] = useState<Applicant | null>(null);
  const [allocationClassArm, setAllocationClassArm] = useState('');
  const [allocationStudentId, setAllocationStudentId] = useState('');
  const [isAllocating, setIsAllocating] = useState(false);

  // Document preview modal
  const [previewingDoc, setPreviewingDoc] = useState<{
    type: string;
    name: string;
    url: string;
  } | null>(null);

  const [revealedCredentials, setRevealedCredentials] = useState<CredentialCardItem[] | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync with fresh server props ONLY when serverApplicants actually changes
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setApplicants(serverApplicants);
    });
    return () => { active = false; };
  }, [serverApplicants]);

  // Auto-dismiss toast notifications
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  };

  const selectedAuditApplicant = useMemo(
    () => applicants.find((a) => a.id === selectedAuditApplicantId) ?? null,
    [applicants, selectedAuditApplicantId]
  );

  const flatClassArms = useMemo(() => flattenClassArmOptions(classOptions), [classOptions]);

  const filteredApplicants = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return applicants;
    return applicants.filter((app) => {
      const ref = getReferenceCode(app.id).toLowerCase();
      return (
        app.name.toLowerCase().includes(q) ||
        app.parentName.toLowerCase().includes(q) ||
        app.grade.toLowerCase().includes(q) ||
        ref.includes(q) ||
        (app.email && app.email.toLowerCase().includes(q))
      );
    });
  }, [applicants, search]);

  const stageApplicants = useMemo(
    () => filteredApplicants.filter((a) => getStageMeta(a.stage).name === selectedStage),
    [filteredApplicants, selectedStage]
  );

  const applyApplicantUpdate = (
    appId: string,
    patch: Partial<Applicant>,
    historyEntry?: ApplicantHistoryItem,
    nextComment?: string
  ) => {
    setApplicants((prev) =>
      prev.map((a) => {
        if (a.id !== appId) return a;
        const existingHistory = a.history || [];
        const updatedHistory =
          historyEntry && !existingHistory.some((h) => h.id === historyEntry.id)
            ? [historyEntry, ...existingHistory]
            : existingHistory;
        return {
          ...a,
          ...patch,
          ...(nextComment ? { comment: nextComment } : {}),
          history: updatedHistory,
        };
      })
    );
    router.refresh();
  };

  const openApproveModalFor = (app: Applicant) => {
    setShowApproveModal(app);
    setApproveComment('');
    setInterviewScoreInput(
      app.interviewScore !== null && app.interviewScore !== undefined
        ? String(app.interviewScore)
        : ''
    );
    setMathScoreInput(
      app.assessmentDetails?.mathScore != null ? String(app.assessmentDetails.mathScore) : ''
    );
    setEnglishScoreInput(
      app.assessmentDetails?.englishScore != null ? String(app.assessmentDetails.englishScore) : ''
    );
    setScienceScoreInput(
      app.assessmentDetails?.scienceScore != null ? String(app.assessmentDetails.scienceScore) : ''
    );
    setReceiptNumberInput(app.receiptNumber || '');
    setPaymentMethodInput(app.paymentMethod || 'Bank Transfer');
  };

  const openScheduleInterviewFor = (app: Applicant) => {
    setShowScheduleModal(app);
    setScheduleDate(toDateTimeLocalValue(app.interviewDate));
    setScheduleLocation(app.interviewLocation || DEFAULT_INTERVIEW_LOCATION);
    setScheduleNotes(
      extractLatestScheduleNote(app.history, 'interview') ||
        'Please ensure the candidate is accompanied by a parent or guardian and arrives 15 minutes early.'
    );
  };

  const openScheduleAssessmentFor = (app: Applicant) => {
    setShowScheduleAssessmentModal(app);
    setScheduleAssessmentDate(toDateTimeLocalValue(app.assessmentDate));
    setScheduleAssessmentLocation(app.assessmentLocation || DEFAULT_ASSESSMENT_LOCATION);
    setScheduleAssessmentNotes(
      extractLatestScheduleNote(app.history, 'assessment') ||
        `Candidate must present reference code ${getReferenceCode(app.id)}.`
    );
  };

  const openAllocationModalFor = (app: Applicant) => {
    setShowAllocationModal(app);
    setAllocationClassArm(app.classArm || '');
    setAllocationStudentId(app.studentIdNumber || '');
  };

  const toUnexpectedError = (err: unknown, fallback: string) =>
    err instanceof Error && err.message ? err.message : fallback;

  // Shared action handlers used by both row modals and ApplicantInspectModal
  const handleToggleDocsVerified = async (
    applicantId: string,
    verified: boolean
  ): Promise<ModalActionResult> => {
    try {
      const res = await toggleApplicantDocsVerified(tenantSlug, applicantId, verified);
      if (res.success) {
        applyApplicantUpdate(
          applicantId,
          { docsVerified: res.docsVerified ?? verified },
          res.historyEntry,
          res.comment
        );
        const message = verified
          ? 'Documents verified and tracking updated.'
          : 'Document verification reverted to pending.';
        showToast('success', message);
        return { success: true, message };
      }
      showToast('error', res.error || 'Failed to update document verification.');
      return { success: false, error: res.error };
    } catch (err) {
      const error = toUnexpectedError(err, 'Failed to update document verification.');
      showToast('error', error);
      return { success: false, error };
    }
  };

  const handleScheduleInterview = async (
    applicantId: string,
    isoDate: string,
    location: string,
    notes: string
  ): Promise<ModalActionResult> => {
    try {
      const res = await scheduleApplicantInterview(tenantSlug, applicantId, isoDate, location, notes);
      if (res.success) {
        applyApplicantUpdate(
          applicantId,
          {
            interviewDate: res.interviewDate || isoDate,
            interviewLocation: res.interviewLocation || location,
          },
          res.historyEntry,
          res.comment
        );
        const message = 'Interview scheduled and admission tracking updated.';
        showToast('success', message);
        return { success: true, message };
      }
      showToast('error', res.error || 'Failed to schedule interview.');
      return { success: false, error: res.error };
    } catch (err) {
      const error = toUnexpectedError(err, 'Failed to schedule interview.');
      showToast('error', error);
      return { success: false, error };
    }
  };

  const handleScheduleAssessment = async (
    applicantId: string,
    isoDate: string,
    location: string,
    notes: string
  ): Promise<ModalActionResult> => {
    try {
      const res = await scheduleApplicantAssessment(
        tenantSlug,
        applicantId,
        isoDate,
        location,
        notes
      );
      if (res.success) {
        applyApplicantUpdate(
          applicantId,
          {
            assessmentDate: res.assessmentDate || isoDate,
            assessmentLocation: res.assessmentLocation || location,
          },
          res.historyEntry,
          res.comment
        );
        const message = 'Entrance exam scheduled and admission tracking updated.';
        showToast('success', message);
        return { success: true, message };
      }
      showToast('error', res.error || 'Failed to schedule entrance exam.');
      return { success: false, error: res.error };
    } catch (err) {
      const error = toUnexpectedError(err, 'Failed to schedule entrance exam.');
      showToast('error', error);
      return { success: false, error };
    }
  };

  const handleSaveEvaluation = async (
    applicantId: string,
    payload: Parameters<typeof saveApplicantEvaluation>[2]
  ): Promise<ModalActionResult> => {
    try {
      const res = await saveApplicantEvaluation(tenantSlug, applicantId, payload);
      if (res.success) {
        applyApplicantUpdate(
          applicantId,
          {
            ...(res.interviewScore !== undefined ? { interviewScore: res.interviewScore } : {}),
            ...(res.assessmentScore !== undefined ? { assessmentScore: res.assessmentScore } : {}),
            ...(res.assessmentDetails !== undefined
              ? { assessmentDetails: res.assessmentDetails }
              : {}),
          },
          res.historyEntry,
          res.comment
        );
        const message = 'Evaluation score saved and tracking updated.';
        showToast('success', message);
        return { success: true, message };
      }
      showToast('error', res.error || 'Failed to save evaluation score.');
      return { success: false, error: res.error };
    } catch (err) {
      const error = toUnexpectedError(err, 'Failed to save evaluation score.');
      showToast('error', error);
      return { success: false, error };
    }
  };

  const handleToggleFeeCleared = async (
    applicantId: string,
    cleared: boolean,
    receiptNumber?: string,
    paymentMethod?: string
  ): Promise<ModalActionResult> => {
    try {
      const res = await toggleApplicantFeeCleared(
        tenantSlug,
        applicantId,
        cleared,
        receiptNumber,
        paymentMethod
      );
      if (res.success) {
        applyApplicantUpdate(
          applicantId,
          {
            paymentCleared: res.paymentCleared ?? cleared,
            ...(res.receiptNumber !== undefined ? { receiptNumber: res.receiptNumber } : {}),
            ...(res.paymentMethod !== undefined ? { paymentMethod: res.paymentMethod } : {}),
          },
          res.historyEntry,
          res.comment
        );
        const message = cleared
          ? 'Fee clearance confirmed and tracking updated.'
          : 'Fee clearance reverted to pending.';
        showToast('success', message);
        return { success: true, message };
      }
      showToast('error', res.error || 'Failed to update fee clearance.');
      return { success: false, error: res.error };
    } catch (err) {
      const error = toUnexpectedError(err, 'Failed to update fee clearance.');
      showToast('error', error);
      return { success: false, error };
    }
  };

  const handleAdvanceStage = async (
    app: Applicant,
    options: {
      comment: string;
      interviewScore?: number | null;
      assessmentScore?: number | null;
      assessmentDetails?: {
        mathScore?: number;
        englishScore?: number;
        scienceScore?: number;
        overallScore?: number;
      } | null;
      docsVerified?: boolean;
      paymentCleared?: boolean;
      receiptNumber?: string;
      paymentMethod?: string;
    }
  ): Promise<ModalActionResult> => {
    const meta = getStageMeta(app.stage);
    if (!meta.nextStage) return { success: false, error: 'Already at the final stage.' };

    try {
      const res = await progressApplicantStage(
        tenantSlug,
        app.id,
        meta.name,
        meta.nextStage,
        options.comment,
        {
          interviewScore: options.interviewScore,
          assessmentScore: options.assessmentScore,
          assessmentDetails: options.assessmentDetails,
          docsVerified: options.docsVerified,
          paymentCleared: options.paymentCleared,
          receiptNumber: options.receiptNumber,
          paymentMethod: options.paymentMethod,
        }
      );

      if (res.success) {
        const nextStage = getStageMeta(res.stage || meta.nextStage).name;
        applyApplicantUpdate(
          app.id,
          {
            stage: nextStage,
            status: res.status || 'active',
            rejectionReason: undefined,
            docsVerified: res.docsVerified ?? app.docsVerified,
            paymentCleared: res.paymentCleared ?? app.paymentCleared,
            receiptNumber: res.receiptNumber ?? app.receiptNumber,
            paymentMethod: res.paymentMethod ?? app.paymentMethod,
            interviewScore: res.interviewScore ?? app.interviewScore,
            assessmentScore: res.assessmentScore ?? app.assessmentScore,
            assessmentDetails: res.assessmentDetails ?? app.assessmentDetails,
          },
          res.historyEntry,
          res.comment
        );
        if (selectedAuditApplicantId === app.id) {
          setSelectedStage(nextStage);
        }
        const message = `${app.name} moved to ${nextStage}.`;
        showToast('success', message);
        return { success: true, message };
      }
      showToast('error', res.error || 'Failed to advance stage.');
      return { success: false, error: res.error };
    } catch (err) {
      const error = toUnexpectedError(err, 'Failed to advance stage.');
      showToast('error', error);
      return { success: false, error };
    }
  };

  const handleAllocateEnroll = async (
    app: Applicant,
    classArm: string,
    studentIdNumber: string
  ): Promise<ModalActionResult> => {
    try {
      const res = await allocateAndMatriculateApplicant(
        tenantSlug,
        app.id,
        classArm,
        studentIdNumber
      );
      if (res.success) {
        const successResult = res as {
          success: true;
          classArm: string | undefined;
          matriculationNo: string;
          studentUsername: string;
          parentUsername: string;
          comment: string;
          historyEntry: ApplicantHistoryItem;
          credentials?: {
            student: CredentialCardItem;
            parent: CredentialCardItem;
          };
        };
        applyApplicantUpdate(
          app.id,
          {
            stage: 'Allocation',
            status: 'enrolled',
            docsVerified: true,
            classArm: successResult.classArm,
            studentIdNumber: successResult.matriculationNo,
            accountProvisioned: true,
          },
          successResult.historyEntry,
          successResult.comment
        );
        const message = `${app.name} enrolled (${successResult.matriculationNo}).`;
        showToast('success', message);
        if (successResult.credentials) {
          setRevealedCredentials([
            successResult.credentials.student,
            successResult.credentials.parent,
          ]);
        }
        return { success: true, message };
      }
      const errorResult = res as { success: false; error: string };
      showToast('error', errorResult.error || 'Allocation failed. Please try again.');
      return { success: false, error: errorResult.error };
    } catch (err) {
      const error = toUnexpectedError(err, 'Allocation failed. Please try again.');
      showToast('error', error);
      return { success: false, error };
    }
  };

  // Standalone Approve Modal submit
  const handleQuickApproveSubmit = async () => {
    if (!showApproveModal) return;
    const app = showApproveModal;
    setIsSubmitting(true);

    let options: Parameters<typeof handleAdvanceStage>[1] = {
      comment: approveComment.trim(),
    };

    if (app.stage === 'Verification') {
      options = {
        comment: approveComment.trim() || 'Documents verified and approved for interview.',
        docsVerified: true,
      };
    } else if (app.stage === 'Interview') {
      const score = interviewScoreInput.trim() === '' ? null : Number(interviewScoreInput);
      if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) {
        setIsSubmitting(false);
        showToast('error', 'Interview score must be between 0 and 100.');
        return;
      }
      options = {
        interviewScore: score,
        comment:
          score !== null
            ? `Interview Score: ${score}%. ${approveComment.trim()}`.trim()
            : approveComment.trim() || 'Interview approved.',
      };
    } else if (app.stage === 'Assessment') {
      const parseOpt = (v: string) => (v.trim() === '' ? undefined : Number(v));
      const m = parseOpt(mathScoreInput);
      const e = parseOpt(englishScoreInput);
      const s = parseOpt(scienceScoreInput);
      const validNums = [m, e, s].filter((n): n is number => n !== undefined);
      if (validNums.some((n) => !Number.isFinite(n) || n < 0 || n > 100)) {
        setIsSubmitting(false);
        showToast('error', 'Each exam score must be between 0 and 100.');
        return;
      }
      const avg =
        validNums.length > 0
          ? Math.round(validNums.reduce((sum, n) => sum + n, 0) / validNums.length)
          : app.assessmentScore;
      options = {
        assessmentScore: avg,
        assessmentDetails:
          validNums.length > 0
            ? {
                ...(m !== undefined ? { mathScore: m } : {}),
                ...(e !== undefined ? { englishScore: e } : {}),
                ...(s !== undefined ? { scienceScore: s } : {}),
                ...(avg !== null ? { overallScore: avg } : {}),
              }
            : undefined,
        comment:
          avg !== null
            ? `Assessment aggregate: ${avg}%. ${approveComment.trim()}`.trim()
            : approveComment.trim() || 'Assessment approved and offer issued.',
      };
    } else if (app.stage === 'Enrollment') {
      const receipt = receiptNumberInput.trim();
      const method = paymentMethodInput || 'Bank Transfer';
      options = {
        paymentCleared: true,
        receiptNumber: receipt || undefined,
        paymentMethod: method,
        comment:
          `Fee clearance approved.${receipt ? ` Receipt: ${receipt}` : ''} (${method}). ${approveComment.trim()}`.trim(),
      };
    }

    const res = await handleAdvanceStage(app, options);
    setIsSubmitting(false);
    if (res.success) {
      setShowApproveModal(null);
      setApproveComment('');
    }
  };

  const renderStepStatusCell = (app: Applicant) => {
    switch (selectedStage) {
      case 'Application': {
        const docCount = app.documents?.length || 0;
        const missing = getSmartDetectedMissingRequirements(app).length;
        return (
          <div className="text-xs space-y-0.5 tabular-nums">
            <p className="text-[hsl(var(--text-primary))] font-medium">
              {docCount} {docCount === 1 ? 'document' : 'documents'}
            </p>
            <p className={missing > 0 ? 'text-amber-400' : 'text-emerald-400'}>
              {missing > 0 ? `${missing} missing` : 'Complete'}
            </p>
          </div>
        );
      }
      case 'Verification': {
        const docCount = app.documents?.length || 0;
        return (
          <div className="text-xs space-y-0.5 tabular-nums">
            <p className={app.docsVerified ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {app.docsVerified ? 'Verified' : 'Needs audit'}
            </p>
            <p className="text-[hsl(var(--text-tertiary))]">{docCount} uploaded</p>
          </div>
        );
      }
      case 'Interview':
        return (
          <div className="text-xs space-y-0.5 tabular-nums">
            <p className={app.interviewDate ? 'text-[hsl(var(--text-primary))] font-medium' : 'text-[hsl(var(--text-tertiary))]'}>
              {app.interviewDate ? formatDisplayDateTime(app.interviewDate) : 'Not scheduled'}
            </p>
            <p className="text-[hsl(var(--text-secondary))]">
              {app.interviewLocation ? `${app.interviewLocation} · ` : ''}
              {app.interviewScore !== null && app.interviewScore !== undefined
                ? `Score ${app.interviewScore}%`
                : 'Not graded'}
            </p>
          </div>
        );
      case 'Assessment':
        return (
          <div className="text-xs space-y-0.5 tabular-nums">
            <p className={app.assessmentDate ? 'text-[hsl(var(--text-primary))] font-medium' : 'text-[hsl(var(--text-tertiary))]'}>
              {app.assessmentDate ? formatDisplayDateTime(app.assessmentDate) : 'Not scheduled'}
            </p>
            <p className="text-[hsl(var(--text-secondary))]">
              {app.assessmentLocation ? `${app.assessmentLocation} · ` : ''}
              {app.assessmentScore !== null && app.assessmentScore !== undefined
                ? `Score ${app.assessmentScore}%`
                : 'Not graded'}
            </p>
          </div>
        );
      case 'Acceptance':
        return (
          <div className="text-xs space-y-0.5 tabular-nums">
            <p className={app.offerAccepted ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {app.offerAccepted ? 'Offer accepted' : 'Awaiting signature'}
            </p>
            {app.offerAccepted && app.acceptedAt && (
              <p className="text-[hsl(var(--text-tertiary))]">{formatDisplayDate(app.acceptedAt)}</p>
            )}
          </div>
        );
      case 'Enrollment':
        return (
          <div className="text-xs space-y-0.5 tabular-nums">
            <p className={app.paymentCleared ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {app.paymentCleared
                ? 'Fee cleared'
                : app.paymentReceiptUrl
                ? 'Receipt uploaded'
                : 'Awaiting payment'}
            </p>
            {app.receiptNumber && (
              <p className="text-[hsl(var(--text-tertiary))] font-mono">{app.receiptNumber}</p>
            )}
          </div>
        );
      case 'Allocation':
        return (
          <div className="text-xs space-y-0.5 tabular-nums">
            <p className={app.status === 'enrolled' ? 'text-emerald-400 font-medium' : 'text-[hsl(var(--text-primary))] font-medium'}>
              {app.status === 'enrolled' ? 'Enrolled' : 'Ready to enroll'}
            </p>
            <p className="text-[hsl(var(--text-tertiary))]">
              {app.classArm || (app.studentIdNumber ? app.studentIdNumber : 'No class arm set')}
            </p>
          </div>
        );
    }
  };

  const quickApproveMeta = showApproveModal ? getStageMeta(showApproveModal.stage) : null;
  const rejectMissingHints = showRejectModal
    ? getSmartDetectedMissingRequirements(showRejectModal)
    : [];

  return (
    <>
      <div className="space-y-4 sm:space-y-6 max-w-[1600px] animate-fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))]">
              Online Applications Pipeline
            </h1>
            <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
              Review online student applications submitted via the public portal across the 7-stage pipeline.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 w-full sm:w-auto shrink-0">
            <div className="flex w-full sm:w-auto bg-[hsl(var(--bg-tertiary))] p-1 rounded-lg border border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`flex-1 sm:flex-initial justify-center min-h-[40px] sm:min-h-0 px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-2 whitespace-nowrap ${
                  viewMode === 'kanban'
                    ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm'
                    : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
                }`}
              >
                <Kanban className="w-4 h-4" /> Stages
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`flex-1 sm:flex-initial justify-center min-h-[40px] sm:min-h-0 px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-2 whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm'
                    : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
                }`}
              >
                <List className="w-4 h-4" /> All
              </button>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  const url = `${window.location.origin}/${tenantSlug}/apply`;
                  await navigator.clipboard.writeText(url);
                  showToast('success', 'Public application portal link copied.');
                } catch {
                  showToast('error', 'Unable to copy link in this browser context.');
                }
              }}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[40px] flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-sm font-semibold hover:bg-[hsl(var(--border))] transition-colors whitespace-nowrap shrink-0"
            >
              <Link2 className="w-4 h-4" /> Copy Portal Link
            </button>
          </div>
        </div>

        {viewMode === 'kanban' ? (
          <>
            {/* Stage tabs */}
            <div className="flex lg:grid lg:grid-cols-7 gap-2.5 sm:gap-3 overflow-x-auto pb-1 -mx-1 px-1 snap-x snap-mandatory lg:overflow-visible lg:mx-0 lg:px-0 lg:pb-0">
              {PIPELINE_STAGES.map((stg) => {
                const count = applicants.filter((a) => getStageMeta(a.stage).name === stg.name).length;
                const isActive = selectedStage === stg.name;
                const Icon = stg.icon;
                return (
                  <button
                    key={stg.name}
                    type="button"
                    onClick={() => setSelectedStage(stg.name)}
                    aria-pressed={isActive}
                    className={`min-w-[132px] sm:min-w-[144px] lg:min-w-0 shrink-0 snap-start rounded-xl border p-3 sm:p-4 text-center cursor-pointer transition-colors select-none ${
                      isActive
                        ? 'bg-[hsl(var(--accent)/0.12)] border-[hsl(var(--accent))] shadow-sm'
                        : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] hover:border-[hsl(var(--border-hover))]'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg ${stg.bg} flex items-center justify-center mx-auto mb-2`}
                    >
                      <Icon className={`w-4 h-4 ${stg.color}`} />
                    </div>
                    <p className="text-xs font-semibold text-[hsl(var(--text-primary))] truncate">
                      {stg.name}
                    </p>
                    <p className="hidden sm:block text-xs text-[hsl(var(--text-tertiary))] mt-0.5 truncate">
                      {stg.desc}
                    </p>
                    <p
                      className={`text-xs sm:text-sm font-semibold mt-1.5 sm:mt-2 tabular-nums whitespace-nowrap ${
                        isActive ? 'text-[hsl(var(--accent))]' : 'text-[hsl(var(--text-secondary))]'
                      }`}
                    >
                      {count} {count === 1 ? 'applicant' : 'applicants'}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Applicants list for current stage */}
            <div className="glass-card">
              <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                    Stage: {selectedStage}
                  </h2>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                    {stageApplicants.length}{' '}
                    {stageApplicants.length === 1 ? 'applicant' : 'applicants'} shown
                    {search.trim() ? ` matching "${search.trim()}"` : ''}
                  </p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, parent, ref code..."
                    aria-label="Search applicants"
                    className="w-full h-10 sm:h-9 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>
              </div>

              {/* Mobile & Tablet Card Grid */}
              <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-3 sm:p-4">
                {stageApplicants.length === 0 ? (
                  <div className="col-span-full py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    {search.trim()
                      ? 'No applicants match your search in this stage.'
                      : 'No applicants in this stage currently.'}
                  </div>
                ) : (
                  stageApplicants.map((app) => {
                    const appStageName = getStageMeta(app.stage).name;
                    return (
                      <div
                        key={app.id}
                        className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.5)] p-4 flex flex-col gap-3 min-w-0"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {app.photoUrl && isImageDocumentUrl(app.photoUrl) ? (
                            <img
                              src={app.photoUrl}
                              alt={app.name}
                              className="w-10 h-10 rounded-full object-cover border border-[hsl(var(--border))] shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-[hsl(var(--accent)/0.1)] flex items-center justify-center text-[hsl(var(--accent))] text-xs font-semibold shrink-0">
                              {getInitials(app.name)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                              {app.name}
                            </p>
                            <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums truncate mt-0.5">
                              <span className="font-mono">{getReferenceCode(app.id)}</span>
                              {' · '}
                              {app.appliedDate}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-2.5 border-t border-[hsl(var(--border)/0.6)] text-xs">
                          <div className="min-w-0">
                            <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Grade</p>
                            <p className="text-[hsl(var(--text-secondary))] font-medium truncate">
                              {app.grade}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Parent / Guardian</p>
                            <p className="text-[hsl(var(--text-secondary))] font-medium truncate">
                              {app.parentName}
                            </p>
                          </div>
                          <div className="col-span-2 min-w-0">
                            <p className="text-[hsl(var(--text-tertiary))] mb-1">Step Status</p>
                            {renderStepStatusCell(app)}
                          </div>
                          {app.comment && (
                            <div className="col-span-2 min-w-0">
                              <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Latest Update</p>
                              <p className="text-[hsl(var(--text-secondary))] line-clamp-2 leading-relaxed">
                                {app.comment}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="mt-auto pt-3 border-t border-[hsl(var(--border)/0.6)] flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedAuditApplicantId(app.id)}
                            className="flex-1 sm:flex-initial min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors text-xs font-semibold whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" /> Inspect
                          </button>
                          {appStageName === 'Interview' && (
                            <button
                              type="button"
                              onClick={() => openScheduleInterviewFor(app)}
                              className="flex-1 sm:flex-initial min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400 hover:bg-purple-500 hover:text-white transition-colors text-xs font-semibold whitespace-nowrap"
                            >
                              <Calendar className="w-3.5 h-3.5" />
                              {app.interviewDate ? 'Reschedule' : 'Schedule'}
                            </button>
                          )}
                          {appStageName === 'Assessment' && (
                            <button
                              type="button"
                              onClick={() => openScheduleAssessmentFor(app)}
                              className="flex-1 sm:flex-initial min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-pink-500/10 border border-pink-500/20 text-pink-400 hover:bg-pink-500 hover:text-white transition-colors text-xs font-semibold whitespace-nowrap"
                            >
                              <Calendar className="w-3.5 h-3.5" />
                              {app.assessmentDate ? 'Reschedule Exam' : 'Schedule Exam'}
                            </button>
                          )}
                          {app.status === 'rejected' ? (
                            <span className="w-full sm:w-auto sm:ml-auto text-center text-xs font-medium px-2.5 py-2 rounded-md bg-rose-500/10 text-rose-400 whitespace-nowrap">
                              Revision requested
                            </span>
                          ) : app.status === 'enrolled' ? (
                            <span className="w-full sm:w-auto sm:ml-auto text-center text-xs font-medium px-2.5 py-2 rounded-md bg-emerald-500/10 text-emerald-400 whitespace-nowrap">
                              Enrolled
                            </span>
                          ) : selectedStage !== 'Allocation' ? (
                            <button
                              type="button"
                              onClick={() => openApproveModalFor(app)}
                              className="w-full sm:w-auto sm:ml-auto min-h-[42px] sm:min-h-[40px] flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent))] hover:text-white transition-colors text-xs font-semibold whitespace-nowrap"
                            >
                              Approve Step <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openAllocationModalFor(app)}
                              className="w-full sm:w-auto sm:ml-auto min-h-[42px] sm:min-h-[40px] flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500 hover:text-white transition-colors text-xs font-semibold whitespace-nowrap"
                            >
                              Complete Allocation &amp; Enroll{' '}
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))]">
                      {[
                        'Applicant',
                        'Grade',
                        'Parent / Guardian',
                        'Step Status',
                        'Latest Tracking Update',
                        '',
                      ].map((h) => (
                        <th
                          key={h}
                          className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] px-5 py-3 whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {stageApplicants.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]"
                        >
                          {search.trim()
                            ? 'No applicants match your search in this stage.'
                            : 'No applicants in this stage currently.'}
                        </td>
                      </tr>
                    ) : (
                      stageApplicants.map((app) => (
                        <tr
                          key={app.id}
                          className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              {app.photoUrl && isImageDocumentUrl(app.photoUrl) ? (
                                <img
                                  src={app.photoUrl}
                                  alt={app.name}
                                  className="w-9 h-9 rounded-full object-cover border border-[hsl(var(--border))] shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-[hsl(var(--accent)/0.1)] flex items-center justify-center text-[hsl(var(--accent))] text-xs font-semibold shrink-0">
                                  {getInitials(app.name)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                                  {app.name}
                                </p>
                                <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                                  <span className="font-mono">{getReferenceCode(app.id)}</span>
                                  {' · '}
                                  {app.appliedDate}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))] whitespace-nowrap">
                            {app.grade}
                          </td>
                          <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                            {app.parentName}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            {renderStepStatusCell(app)}
                          </td>
                          <td
                            className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] max-w-[260px] truncate"
                            title={app.comment}
                          >
                            {app.comment}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {getStageMeta(app.stage).name === 'Interview' && (
                                <button
                                  type="button"
                                  onClick={() => openScheduleInterviewFor(app)}
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400 hover:bg-purple-500 hover:text-white transition-colors text-xs font-semibold whitespace-nowrap shrink-0"
                                >
                                  <Calendar className="w-3.5 h-3.5" />
                                  {app.interviewDate ? 'Reschedule' : 'Schedule'}
                                </button>
                              )}
                              {getStageMeta(app.stage).name === 'Assessment' && (
                                <button
                                  type="button"
                                  onClick={() => openScheduleAssessmentFor(app)}
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-pink-500/10 border border-pink-500/20 text-pink-400 hover:bg-pink-500 hover:text-white transition-colors text-xs font-semibold whitespace-nowrap shrink-0"
                                >
                                  <Calendar className="w-3.5 h-3.5" />
                                  {app.assessmentDate ? 'Reschedule Exam' : 'Schedule Exam'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedAuditApplicantId(app.id)}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors text-xs font-semibold whitespace-nowrap shrink-0"
                              >
                                <Eye className="w-3.5 h-3.5" /> Inspect
                              </button>
                              {app.status === 'rejected' ? (
                                <span className="text-xs font-medium px-2.5 py-1 rounded-md bg-rose-500/10 text-rose-400 whitespace-nowrap">
                                  Revision requested
                                </span>
                              ) : app.status === 'enrolled' ? (
                                <span className="text-xs font-medium px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-400 whitespace-nowrap">
                                  Enrolled
                                </span>
                              ) : selectedStage !== 'Allocation' ? (
                                <button
                                  type="button"
                                  onClick={() => openApproveModalFor(app)}
                                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent))] hover:text-white transition-colors text-xs font-semibold whitespace-nowrap shrink-0"
                                >
                                  Approve Step <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openAllocationModalFor(app)}
                                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500 hover:text-white transition-colors text-xs font-semibold whitespace-nowrap shrink-0"
                                >
                                  Complete Allocation &amp; Enroll{' '}
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="glass-card overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  All online applications
                </h2>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                  {filteredApplicants.length}{' '}
                  {filteredApplicants.length === 1 ? 'application' : 'applications'}
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, parent, ref code..."
                  aria-label="Search all applicants"
                  className="w-full h-10 sm:h-9 pl-9 pr-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
            </div>

            {/* Mobile & Tablet Card Grid */}
            <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-3 sm:p-4">
              {filteredApplicants.length === 0 ? (
                <div className="col-span-full py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                  No online applications found.
                </div>
              ) : (
                filteredApplicants.map((app) => {
                  const meta = getStageMeta(app.stage);
                  return (
                    <div
                      key={app.id}
                      className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.5)] p-4 flex flex-col gap-3 min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2.5 min-w-0">
                        <div className="flex items-center gap-3 min-w-0">
                          {app.photoUrl && isImageDocumentUrl(app.photoUrl) ? (
                            <img
                              src={app.photoUrl}
                              alt={app.name}
                              className="w-10 h-10 rounded-full object-cover border border-[hsl(var(--border))] shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-[hsl(var(--accent)/0.1)] flex items-center justify-center text-[hsl(var(--accent))] text-xs font-semibold shrink-0">
                              {getInitials(app.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                              {app.name}
                            </p>
                            <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums truncate">
                              {getReferenceCode(app.id)}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${
                            app.status === 'rejected'
                              ? 'bg-rose-500/10 text-rose-400'
                              : app.status === 'enrolled'
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : `${meta.bg} ${meta.color}`
                          }`}
                        >
                          {app.status === 'rejected'
                            ? `${app.stage} · Revision`
                            : app.status === 'enrolled'
                            ? 'Enrolled'
                            : app.stage}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-2.5 border-t border-[hsl(var(--border)/0.6)] text-xs">
                        <div className="min-w-0">
                          <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Grade</p>
                          <p className="text-[hsl(var(--text-secondary))] font-medium truncate">
                            {app.grade}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Applied</p>
                          <p className="text-[hsl(var(--text-secondary))] tabular-nums truncate">
                            {formatDisplayDate(app.appliedDate)}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Parent / Guardian</p>
                          <p className="text-[hsl(var(--text-secondary))] truncate">
                            {app.parentName}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[hsl(var(--text-tertiary))] mb-0.5">Documents</p>
                          <p className="text-[hsl(var(--text-secondary))] font-medium truncate">
                            {app.docsVerified ? 'Verified' : 'Pending'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedAuditApplicantId(app.id)}
                        className="mt-auto w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors text-xs font-semibold whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" /> Inspect
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {[
                      'Applicant',
                      'Grade',
                      'Parent / Guardian',
                      'Applied',
                      'Stage',
                      'Documents',
                      '',
                    ].map((h) => (
                      <th
                        key={h}
                        className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] px-5 py-3 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredApplicants.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]"
                      >
                        No online applications found.
                      </td>
                    </tr>
                  ) : (
                    filteredApplicants.map((app) => {
                      const meta = getStageMeta(app.stage);
                      return (
                        <tr
                          key={app.id}
                          className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              {app.photoUrl && isImageDocumentUrl(app.photoUrl) ? (
                                <img
                                  src={app.photoUrl}
                                  alt={app.name}
                                  className="w-9 h-9 rounded-full object-cover border border-[hsl(var(--border))] shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-[hsl(var(--accent)/0.1)] flex items-center justify-center text-[hsl(var(--accent))] text-xs font-semibold shrink-0">
                                  {getInitials(app.name)}
                                </div>
                              )}
                              <div>
                                <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                                  {app.name}
                                </p>
                                <p className="text-xs text-[hsl(var(--text-tertiary))] font-mono tabular-nums">
                                  {getReferenceCode(app.id)}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))] whitespace-nowrap">
                            {app.grade}
                          </td>
                          <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                            {app.parentName}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-tertiary))] tabular-nums whitespace-nowrap">
                            {formatDisplayDate(app.appliedDate)}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-md ${
                                app.status === 'rejected'
                                  ? 'bg-rose-500/10 text-rose-400'
                                  : app.status === 'enrolled'
                                  ? 'bg-emerald-500/10 text-emerald-400'
                                  : `${meta.bg} ${meta.color}`
                              }`}
                            >
                              {app.status === 'rejected'
                                ? `${app.stage} · Revision`
                                : app.status === 'enrolled'
                                ? 'Enrolled'
                                : app.stage}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                            {app.docsVerified ? 'Verified' : 'Pending'}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedAuditApplicantId(app.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--border))] transition-colors text-xs font-semibold whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" /> Inspect
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Step-Adaptive Inspect Modal */}
      {selectedAuditApplicant && (
        <ApplicantInspectModal
          applicant={selectedAuditApplicant}
          tenantSlug={tenantSlug}
          classOptions={classOptions}
          onClose={() => setSelectedAuditApplicantId(null)}
          onPreviewDoc={(doc) => setPreviewingDoc(doc)}
          onRequestReject={(app) => {
            setSelectedAuditApplicantId(null);
            setShowRejectModal(app);
            setRejectionReasonInput('');
          }}
          onToggleDocsVerified={handleToggleDocsVerified}
          onScheduleInterview={handleScheduleInterview}
          onScheduleAssessment={handleScheduleAssessment}
          onSaveEvaluation={handleSaveEvaluation}
          onToggleFeeCleared={handleToggleFeeCleared}
          onAdvanceStage={handleAdvanceStage}
          onAllocateEnroll={handleAllocateEnroll}
        />
      )}

      {/* Quick Approve Modal */}
      {showApproveModal && quickApproveMeta && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in"
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  {quickApproveMeta.approveLabel}
                </h3>
                <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
                  Move <strong>{showApproveModal.name}</strong> from{' '}
                  <strong>{showApproveModal.stage}</strong> to{' '}
                  <strong>{quickApproveMeta.nextStage}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowApproveModal(null)}
                disabled={isSubmitting}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {showApproveModal.stage === 'Verification' && !showApproveModal.docsVerified && (
              <p className="text-xs text-amber-400">
                Confirming will also mark submitted documents as verified.
              </p>
            )}

            {showApproveModal.stage === 'Interview' && (
              <div className="pt-3 border-t border-[hsl(var(--border))] space-y-2">
                <p className="text-xs font-semibold text-purple-400 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5" /> Interview evaluation
                </p>
                <div>
                  <label className="block text-xs text-[hsl(var(--text-secondary))] mb-1">
                    Interview score (0–100%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={interviewScoreInput}
                    onChange={(e) => setInterviewScoreInput(e.target.value)}
                    placeholder="e.g. 85"
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>
              </div>
            )}

            {showApproveModal.stage === 'Assessment' && (
              <div className="pt-3 border-t border-[hsl(var(--border))] space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-pink-400 flex items-center gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5" /> Exam scores
                  </p>
                  {(() => {
                    const nums = [mathScoreInput, englishScoreInput, scienceScoreInput]
                      .map((v) => (v.trim() === '' ? null : Number(v)))
                      .filter((n): n is number => n !== null && Number.isFinite(n));
                    return nums.length > 0 ? (
                      <span className="text-xs font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                        Aggregate: {Math.round(nums.reduce((a, b) => a + b, 0) / nums.length)}%
                      </span>
                    ) : null;
                  })()}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['Math', mathScoreInput, setMathScoreInput],
                      ['English', englishScoreInput, setEnglishScoreInput],
                      ['Science', scienceScoreInput, setScienceScoreInput],
                    ] as const
                  ).map(([label, val, setter]) => (
                    <div key={label} className="min-w-0">
                      <label className="block text-xs text-[hsl(var(--text-secondary))] mb-1 truncate">
                        {label} (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={val}
                        onChange={(e) => setter(e.target.value)}
                        placeholder="—"
                        className="w-full h-10 sm:h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showApproveModal.stage === 'Enrollment' && (
              <div className="pt-3 border-t border-[hsl(var(--border))] space-y-2.5">
                <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5" /> Fee clearance
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-[hsl(var(--text-secondary))] mb-1">
                      Receipt ref
                    </label>
                    <input
                      type="text"
                      value={receiptNumberInput}
                      onChange={(e) => setReceiptNumberInput(e.target.value)}
                      placeholder="REC-2026-..."
                      className="w-full h-10 sm:h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-mono text-[hsl(var(--text-primary))]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[hsl(var(--text-secondary))] mb-1">
                      Payment method
                    </label>
                    <select
                      value={paymentMethodInput}
                      onChange={(e) => setPaymentMethodInput(e.target.value)}
                      className="w-full h-10 sm:h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]"
                    >
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Mobile Money">Mobile Money</option>
                      <option value="Cash Deposit">Cash Deposit</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))]">
                Workflow note (optional)
              </label>
              <textarea
                value={approveComment}
                onChange={(e) => setApproveComment(e.target.value)}
                placeholder="Add approval details or feedback..."
                className="w-full min-h-[76px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowApproveModal(null)}
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleQuickApproveSubmit}
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 flex items-center justify-center"
              >
                {isSubmitting ? 'Approving...' : 'Confirm Approval'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Allocation & Enroll Modal */}
      {showAllocationModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in"
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" /> Complete Allocation &amp; Enroll
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Enrolling <strong>{showAllocationModal.name}</strong> creates an active student record
              and updates their admission tracker. Class assignment is optional.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[hsl(var(--text-secondary))] mb-1">
                  Class / section arm (optional)
                </label>
                {flatClassArms.length > 0 ? (
                  <select
                    value={allocationClassArm}
                    onChange={(e) => setAllocationClassArm(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">Assign later</option>
                    {allocationClassArm && !flatClassArms.includes(allocationClassArm) && (
                      <option value={allocationClassArm}>{allocationClassArm}</option>
                    )}
                    {flatClassArms.map((arm) => (
                      <option key={arm} value={arm}>
                        {arm}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={allocationClassArm}
                    onChange={(e) => setAllocationClassArm(e.target.value)}
                    placeholder={`e.g. ${showAllocationModal.grade} — A`}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs text-[hsl(var(--text-secondary))] mb-1">
                  Student ID (auto-generated if blank)
                </label>
                <input
                  type="text"
                  value={allocationStudentId}
                  onChange={(e) => setAllocationStudentId(e.target.value)}
                  placeholder={`STU-${new Date().getFullYear()}-...`}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-mono text-[hsl(var(--text-primary))]"
                />
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAllocationModal(null)}
                disabled={isAllocating}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isAllocating}
                onClick={async () => {
                  setIsAllocating(true);
                  const res = await handleAllocateEnroll(
                    showAllocationModal,
                    allocationClassArm.trim(),
                    allocationStudentId.trim()
                  );
                  setIsAllocating(false);
                  if (res.success) setShowAllocationModal(null);
                }}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {isAllocating ? (
                  'Enrolling...'
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Enrollment
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject / Request Revision Modal */}
      {showRejectModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in"
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <h3 className="text-base font-semibold text-rose-400 flex items-center gap-2">
              <AlertCircle className="w-5 h-5" /> Request Revision / Reject
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Specify why <strong>{showRejectModal.name}</strong>&apos;s application at{' '}
              <strong>{showRejectModal.stage}</strong> needs revision or is declined.
            </p>

            {rejectMissingHints.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-amber-400">Detected missing items</p>
                <div className="flex flex-col gap-1.5">
                  {rejectMissingHints.map((hint, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setRejectionReasonInput(hint)}
                      className="min-h-[40px] text-left text-xs px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:border-amber-400/50 transition-colors"
                    >
                      {hint}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {STAGE_REJECTION_PRESETS[showRejectModal.stage] && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Quick presets</p>
                <div className="flex flex-col gap-1.5">
                  {STAGE_REJECTION_PRESETS[showRejectModal.stage].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setRejectionReasonInput(preset)}
                      className="min-h-[40px] text-left text-xs px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:border-rose-400/50 transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[hsl(var(--text-secondary))]">
                Reason *
              </label>
              <textarea
                value={rejectionReasonInput}
                onChange={(e) => setRejectionReasonInput(e.target.value)}
                placeholder="Describe the required correction or reason..."
                className="w-full min-h-[96px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRejectModal(null)}
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const reason = rejectionReasonInput.trim();
                  if (!reason) return;
                  setIsSubmitting(true);
                  try {
                    const res = await rejectApplicant(tenantSlug, showRejectModal.id, reason);
                    if (res.success) {
                      applyApplicantUpdate(
                        showRejectModal.id,
                        { status: 'rejected', rejectionReason: res.rejectionReason || reason },
                        res.historyEntry,
                        res.comment
                      );
                      showToast('success', 'Revision requested and admission tracking updated.');
                      setShowRejectModal(null);
                    } else {
                      showToast('error', res.error || 'Failed to reject application.');
                    }
                  } catch (err) {
                    showToast('error', toUnexpectedError(err, 'Failed to reject application.'));
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                disabled={isSubmitting || !rejectionReasonInput.trim()}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-50 flex items-center justify-center"
              >
                {isSubmitting ? 'Submitting...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Standalone Interview Schedule Modal */}
      {showScheduleModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in"
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <h3 className="text-base font-semibold text-purple-400 flex items-center gap-2">
              <Calendar className="w-5 h-5" />
              {showScheduleModal.interviewDate ? 'Reschedule Interview' : 'Schedule Interview'}
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Set the interview date and venue for <strong>{showScheduleModal.name}</strong>.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Date &amp; time *
                </label>
                <input
                  type="datetime-local"
                  step={60}
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Venue / location
                </label>
                <input
                  type="text"
                  value={scheduleLocation}
                  onChange={(e) => setScheduleLocation(e.target.value)}
                  placeholder={DEFAULT_INTERVIEW_LOCATION}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Instructions / notes
                </label>
                <textarea
                  value={scheduleNotes}
                  onChange={(e) => setScheduleNotes(e.target.value)}
                  placeholder="Optional instructions for the family..."
                  className="w-full min-h-[76px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowScheduleModal(null)}
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const iso = toIsoTimestamp(scheduleDate);
                  if (!iso) {
                    showToast('error', 'Please select a valid interview date and time.');
                    return;
                  }
                  setIsSubmitting(true);
                  const res = await handleScheduleInterview(
                    showScheduleModal.id,
                    iso,
                    scheduleLocation.trim() || DEFAULT_INTERVIEW_LOCATION,
                    scheduleNotes.trim()
                  );
                  setIsSubmitting(false);
                  if (res.success) setShowScheduleModal(null);
                }}
                disabled={isSubmitting || !scheduleDate}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-purple-600 text-white text-xs font-semibold hover:bg-purple-500 disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {isSubmitting ? (
                  'Saving...'
                ) : (
                  <>
                    <Calendar className="w-3.5 h-3.5" /> Confirm Schedule
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Standalone Assessment Exam Schedule Modal */}
      {showScheduleAssessmentModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in"
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <h3 className="text-base font-semibold text-pink-400 flex items-center gap-2">
              <Calendar className="w-5 h-5" />
              {showScheduleAssessmentModal.assessmentDate
                ? 'Reschedule Assessment Exam'
                : 'Schedule Assessment Exam'}
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Set the entrance exam date and venue for{' '}
              <strong>{showScheduleAssessmentModal.name}</strong>.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Exam date &amp; time *
                </label>
                <input
                  type="datetime-local"
                  step={60}
                  value={scheduleAssessmentDate}
                  onChange={(e) => setScheduleAssessmentDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Exam center / room
                </label>
                <input
                  type="text"
                  value={scheduleAssessmentLocation}
                  onChange={(e) => setScheduleAssessmentLocation(e.target.value)}
                  placeholder={DEFAULT_ASSESSMENT_LOCATION}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Candidate instructions / notes
                </label>
                <textarea
                  value={scheduleAssessmentNotes}
                  onChange={(e) => setScheduleAssessmentNotes(e.target.value)}
                  placeholder="Optional instructions for the candidate..."
                  className="w-full min-h-[76px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowScheduleAssessmentModal(null)}
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const iso = toIsoTimestamp(scheduleAssessmentDate);
                  if (!iso) {
                    showToast('error', 'Please select a valid entrance exam date and time.');
                    return;
                  }
                  setIsSubmitting(true);
                  const res = await handleScheduleAssessment(
                    showScheduleAssessmentModal.id,
                    iso,
                    scheduleAssessmentLocation.trim() || DEFAULT_ASSESSMENT_LOCATION,
                    scheduleAssessmentNotes.trim()
                  );
                  setIsSubmitting(false);
                  if (res.success) setShowScheduleAssessmentModal(null);
                }}
                disabled={isSubmitting || !scheduleAssessmentDate}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-pink-600 text-white text-xs font-semibold hover:bg-pink-500 disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {isSubmitting ? (
                  'Saving...'
                ) : (
                  <>
                    <Calendar className="w-3.5 h-3.5" /> Confirm Exam
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      {previewingDoc && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-[60] animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewingDoc(null);
          }}
        >
          <div className="bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-w-2xl w-full p-3.5 sm:p-5 space-y-3 sm:space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate min-w-0">
                {previewingDoc.type}: {previewingDoc.name}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewingDoc(null)}
                aria-label="Close document preview"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-xl overflow-hidden bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] max-h-[70vh] sm:max-h-[65vh] flex items-center justify-center">
              {!isSafeDocumentUrl(previewingDoc.url) ? (
                <div className="p-8 text-center text-sm text-rose-400">
                  <AlertCircle className="w-10 h-10 mx-auto mb-2 opacity-70" />
                  This file link uses an unsupported address format and cannot be opened.
                </div>
              ) : isImageDocumentUrl(previewingDoc.url) ? (
                <img
                  src={previewingDoc.url}
                  alt={previewingDoc.name}
                  className="max-w-full max-h-[70vh] sm:max-h-[65vh] object-contain"
                />
              ) : isPdfDocumentUrl(previewingDoc.url) ? (
                <iframe
                  src={previewingDoc.url}
                  title={previewingDoc.name}
                  className="w-full h-[60vh] sm:h-[65vh] border-0"
                />
              ) : (
                <div className="p-8 text-center text-sm text-[hsl(var(--text-tertiary))]">
                  <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <a
                    href={previewingDoc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[hsl(var(--accent))] hover:underline font-medium"
                  >
                    Open document in new tab →
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-[70] sm:max-w-sm px-4 py-3 rounded-xl border shadow-xl text-xs font-medium flex items-center gap-3 animate-fade-in ${
            toast.type === 'success'
              ? 'bg-[hsl(var(--bg-secondary))] border-emerald-500/40 text-emerald-400'
              : 'bg-[hsl(var(--bg-secondary))] border-rose-500/40 text-rose-400'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1 text-[hsl(var(--text-primary))]">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {revealedCredentials && (
        <CredentialsRevealModal
          items={revealedCredentials}
          tenantSlug={tenantSlug}
          title="Student & Parent Portal Credentials"
          subtitle="Enrollment succeeded. Share these one-time portal login credentials securely with the student and family."
          onClose={() => setRevealedCredentials(null)}
        />
      )}
    </>
  );
}
