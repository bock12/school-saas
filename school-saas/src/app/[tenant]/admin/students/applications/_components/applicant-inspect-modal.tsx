'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  Loader2,
  MapPin,
  Receipt,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Applicant, ApplicantStage, ClassArmOption } from '../../admissions/types';
import {
  DEFAULT_ASSESSMENT_LOCATION,
  DEFAULT_INTERVIEW_LOCATION,
  PIPELINE_STAGES,
  REQUIRED_DOCUMENTS,
  extractLatestScheduleNote,
  flattenClassArmOptions,
  formatDisplayDate,
  formatDisplayDateTime,
  getInitials,
  getReferenceCode,
  getSmartDetectedMissingRequirements,
  getStageMeta,
  isImageDocumentUrl,
  toDateTimeLocalValue,
  toIsoTimestamp,
} from './pipeline-utils';

export type ModalActionResult = { success: boolean; error?: string; message?: string };

interface ApplicantInspectModalProps {
  applicant: Applicant;
  tenantSlug: string;
  classOptions: ClassArmOption[];
  onClose: () => void;
  onPreviewDoc: (doc: { type: string; name: string; url: string }) => void;
  onRequestReject: (applicant: Applicant) => void;
  onToggleDocsVerified: (applicantId: string, verified: boolean) => Promise<ModalActionResult>;
  onScheduleInterview: (
    applicantId: string,
    isoDate: string,
    location: string,
    notes: string
  ) => Promise<ModalActionResult>;
  onScheduleAssessment: (
    applicantId: string,
    isoDate: string,
    location: string,
    notes: string
  ) => Promise<ModalActionResult>;
  onSaveEvaluation: (
    applicantId: string,
    payload: {
      interviewScore?: number | null;
      assessmentScore?: number | null;
      assessmentDetails?: {
        mathScore?: number;
        englishScore?: number;
        scienceScore?: number;
        overallScore?: number;
      } | null;
      notes?: string;
    }
  ) => Promise<ModalActionResult>;
  onToggleFeeCleared: (
    applicantId: string,
    cleared: boolean,
    receiptNumber?: string,
    paymentMethod?: string
  ) => Promise<ModalActionResult>;
  onAdvanceStage: (
    applicant: Applicant,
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
  ) => Promise<ModalActionResult>;
  onAllocateEnroll: (
    applicant: Applicant,
    classArm: string,
    studentIdNumber: string
  ) => Promise<ModalActionResult>;
}

type InspectTab = 'step' | 'profile' | 'history';

const inputCls =
  'w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors';

const textareaCls =
  'w-full min-h-[76px] p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors resize-y';

const labelCls = 'block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1.5';

function DetailRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="py-2 border-b border-[hsl(var(--border)/0.6)] flex flex-col gap-0.5 min-w-0">
      <dt className="text-xs text-[hsl(var(--text-tertiary))]">{label}</dt>
      <dd className="text-sm font-medium text-[hsl(var(--text-primary))] break-words">
        {value && value.trim() !== '' ? value : 'Not provided'}
      </dd>
    </div>
  );
}

export function ApplicantInspectModal({
  applicant,
  tenantSlug,
  classOptions,
  onClose,
  onPreviewDoc,
  onRequestReject,
  onToggleDocsVerified,
  onScheduleInterview,
  onScheduleAssessment,
  onSaveEvaluation,
  onToggleFeeCleared,
  onAdvanceStage,
  onAllocateEnroll,
}: ApplicantInspectModalProps) {
  const stageMeta = getStageMeta(applicant.stage);
  const currentStage = stageMeta.name;
  const currentStageIdx = PIPELINE_STAGES.findIndex((s) => s.name === currentStage);
  const refCode = getReferenceCode(applicant.id);
  const isEnrolled = applicant.status === 'enrolled';
  const isRejected = applicant.status === 'rejected';

  const [activeTab, setActiveTab] = useState<InspectTab>('step');
  const [viewedStage, setViewedStage] = useState<ApplicantStage>(currentStage);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const viewedMeta = getStageMeta(viewedStage);
  const isViewingCurrentStage = viewedMeta.name === currentStage;

  // Interview workspace state
  const [interviewDateInput, setInterviewDateInput] = useState(() =>
    toDateTimeLocalValue(applicant.interviewDate)
  );
  const [interviewLocationInput, setInterviewLocationInput] = useState(
    () => applicant.interviewLocation || DEFAULT_INTERVIEW_LOCATION
  );
  const [interviewNotesInput, setInterviewNotesInput] = useState(() =>
    extractLatestScheduleNote(applicant.history, 'interview') || ''
  );
  const [interviewScoreInput, setInterviewScoreInput] = useState<string>(() =>
    applicant.interviewScore !== null && applicant.interviewScore !== undefined
      ? String(applicant.interviewScore)
      : ''
  );

  // Assessment workspace state
  const [examDateInput, setExamDateInput] = useState(() =>
    toDateTimeLocalValue(applicant.assessmentDate)
  );
  const [examLocationInput, setExamLocationInput] = useState(
    () => applicant.assessmentLocation || DEFAULT_ASSESSMENT_LOCATION
  );
  const [examNotesInput, setExamNotesInput] = useState(() =>
    extractLatestScheduleNote(applicant.history, 'assessment') || ''
  );
  const [mathInput, setMathInput] = useState<string>(() =>
    applicant.assessmentDetails?.mathScore != null
      ? String(applicant.assessmentDetails.mathScore)
      : ''
  );
  const [englishInput, setEnglishInput] = useState<string>(() =>
    applicant.assessmentDetails?.englishScore != null
      ? String(applicant.assessmentDetails.englishScore)
      : ''
  );
  const [scienceInput, setScienceInput] = useState<string>(() =>
    applicant.assessmentDetails?.scienceScore != null
      ? String(applicant.assessmentDetails.scienceScore)
      : ''
  );

  // Enrollment / Fee clearance state
  const [receiptInput, setReceiptInput] = useState(() => applicant.receiptNumber || '');
  const [paymentMethodInput, setPaymentMethodInput] = useState(
    () => applicant.paymentMethod || 'Bank Transfer'
  );

  // Allocation workspace state
  const [classArmInput, setClassArmInput] = useState(() => applicant.classArm || '');
  const [studentIdInput, setStudentIdInput] = useState(() => applicant.studentIdNumber || '');

  // Shared step approval comment
  const [stepComment, setStepComment] = useState('');

  // Clear inline feedback only when opening a different applicant
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setFeedback(null);
    });
    return () => { active = false; };
  }, [applicant.id]);

  // Reset modal workspace inputs when switching to another applicant or stage
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setActiveTab('step');
      setViewedStage(currentStage);
      setStepComment('');
      setInterviewDateInput(toDateTimeLocalValue(applicant.interviewDate));
      setInterviewLocationInput(applicant.interviewLocation || DEFAULT_INTERVIEW_LOCATION);
      setInterviewNotesInput(extractLatestScheduleNote(applicant.history, 'interview') || '');
      setInterviewScoreInput(
        applicant.interviewScore !== null && applicant.interviewScore !== undefined
          ? String(applicant.interviewScore)
          : ''
      );
      setExamDateInput(toDateTimeLocalValue(applicant.assessmentDate));
      setExamLocationInput(applicant.assessmentLocation || DEFAULT_ASSESSMENT_LOCATION);
      setExamNotesInput(extractLatestScheduleNote(applicant.history, 'assessment') || '');
      setMathInput(
        applicant.assessmentDetails?.mathScore != null
          ? String(applicant.assessmentDetails.mathScore)
          : ''
      );
      setEnglishInput(
        applicant.assessmentDetails?.englishScore != null
          ? String(applicant.assessmentDetails.englishScore)
          : ''
      );
      setScienceInput(
        applicant.assessmentDetails?.scienceScore != null
          ? String(applicant.assessmentDetails.scienceScore)
          : ''
      );
      setReceiptInput(applicant.receiptNumber || '');
      setPaymentMethodInput(applicant.paymentMethod || 'Bank Transfer');
      setClassArmInput(applicant.classArm || '');
      setStudentIdInput(applicant.studentIdNumber || '');
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicant.id, currentStage]);

  // Keep schedule inputs synced if updated externally (e.g. from row modal or refresh)
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setInterviewDateInput(toDateTimeLocalValue(applicant.interviewDate));
      setInterviewLocationInput(applicant.interviewLocation || DEFAULT_INTERVIEW_LOCATION);
    });
    return () => { active = false; };
  }, [applicant.interviewDate, applicant.interviewLocation]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setExamDateInput(toDateTimeLocalValue(applicant.assessmentDate));
      setExamLocationInput(applicant.assessmentLocation || DEFAULT_ASSESSMENT_LOCATION);
    });
    return () => { active = false; };
  }, [applicant.assessmentDate, applicant.assessmentLocation]);

  // Escape key dismissal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busyAction, onClose]);

  const missingRequirements = useMemo(
    () => getSmartDetectedMissingRequirements(applicant),
    [applicant]
  );

  const generalMissing = useMemo(
    () =>
      missingRequirements.filter(
        (msg) => msg.startsWith('Missing required document') || msg.startsWith('Missing information')
      ),
    [missingRequirements]
  );

  const flatClassArms = useMemo(() => flattenClassArmOptions(classOptions), [classOptions]);

  const computedExamAggregate = useMemo(() => {
    const nums = [mathInput, englishInput, scienceInput]
      .map((v) => (v.trim() === '' ? null : Number(v)))
      .filter((n): n is number => n !== null && Number.isFinite(n));
    if (nums.length === 0) {
      return applicant.assessmentScore !== null && applicant.assessmentScore !== undefined
        ? applicant.assessmentScore
        : null;
    }
    return Math.round(nums.reduce((sum, n) => sum + n, 0) / nums.length);
  }, [mathInput, englishInput, scienceInput, applicant.assessmentScore]);

  const extraDocuments = useMemo(() => {
    const docs = applicant.documents || [];
    return docs.filter((doc) => !REQUIRED_DOCUMENTS.some((req) => req.match(doc.type || '')));
  }, [applicant.documents]);

  const runAction = async (
    key: string,
    fn: () => Promise<ModalActionResult>,
    defaultSuccess: string
  ): Promise<ModalActionResult> => {
    setBusyAction(key);
    setFeedback(null);
    try {
      const res = await fn();
      if (res.success) {
        setFeedback({ type: 'success', message: res.message || defaultSuccess });
      } else {
        setFeedback({ type: 'error', message: res.error || 'Action failed. Please try again.' });
      }
      return res;
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'An unexpected error occurred. Please try again.';
      setFeedback({ type: 'error', message });
      return { success: false, error: message };
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveInterviewSchedule = async () => {
    const iso = toIsoTimestamp(interviewDateInput);
    if (!iso) {
      setFeedback({ type: 'error', message: 'Please pick a valid interview date and time.' });
      return;
    }
    await runAction(
      'schedule-interview',
      () =>
        onScheduleInterview(
          applicant.id,
          iso,
          interviewLocationInput.trim() || DEFAULT_INTERVIEW_LOCATION,
          interviewNotesInput.trim()
        ),
      'Interview schedule saved and tracking history updated.'
    );
  };

  const handleSaveInterviewScore = async () => {
    const parsed = interviewScoreInput.trim() === '' ? null : Number(interviewScoreInput);
    if (parsed === null || !Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      setFeedback({ type: 'error', message: 'Enter an interview score between 0 and 100.' });
      return;
    }
    await runAction(
      'save-interview-score',
      () =>
        onSaveEvaluation(applicant.id, {
          interviewScore: parsed,
          notes: stepComment.trim() || undefined,
        }),
      'Interview score saved and tracking updated.'
    );
  };

  const handleSaveExamSchedule = async () => {
    const iso = toIsoTimestamp(examDateInput);
    if (!iso) {
      setFeedback({ type: 'error', message: 'Please pick a valid entrance exam date and time.' });
      return;
    }
    await runAction(
      'schedule-exam',
      () =>
        onScheduleAssessment(
          applicant.id,
          iso,
          examLocationInput.trim() || DEFAULT_ASSESSMENT_LOCATION,
          examNotesInput.trim()
        ),
      'Entrance exam schedule saved and tracking history updated.'
    );
  };

  const handleSaveExamScores = async () => {
    const parseOpt = (val: string) => {
      if (val.trim() === '') return undefined;
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 && n <= 100 ? n : NaN;
    };
    const math = parseOpt(mathInput);
    const english = parseOpt(englishInput);
    const science = parseOpt(scienceInput);
    if (Number.isNaN(math) || Number.isNaN(english) || Number.isNaN(science)) {
      setFeedback({ type: 'error', message: 'Each subject score must be between 0 and 100.' });
      return;
    }
    if (math === undefined && english === undefined && science === undefined) {
      setFeedback({ type: 'error', message: 'Enter at least one subject score before saving.' });
      return;
    }
    await runAction(
      'save-exam-scores',
      () =>
        onSaveEvaluation(applicant.id, {
          assessmentScore: computedExamAggregate,
          assessmentDetails: {
            ...(math !== undefined ? { mathScore: math } : {}),
            ...(english !== undefined ? { englishScore: english } : {}),
            ...(science !== undefined ? { scienceScore: science } : {}),
            ...(computedExamAggregate !== null ? { overallScore: computedExamAggregate } : {}),
          },
          notes: stepComment.trim() || undefined,
        }),
      'Entrance exam scores saved and tracking updated.'
    );
  };

  const handlePrimaryAdvance = async () => {
    if (currentStage === 'Allocation') {
      await runAction(
        'allocate',
        () => onAllocateEnroll(applicant, classArmInput.trim(), studentIdInput.trim()),
        `${applicant.name} has been enrolled and tracking updated.`
      );
      return;
    }

    if (currentStage === 'Interview') {
      let scoreVal: number | null = applicant.interviewScore;
      if (interviewScoreInput.trim() !== '') {
        const parsed = Number(interviewScoreInput);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
          setFeedback({ type: 'error', message: 'Interview score must be between 0 and 100.' });
          return;
        }
        scoreVal = parsed;
      }

      const savedLocal = toDateTimeLocalValue(applicant.interviewDate);
      const savedLoc = applicant.interviewLocation || DEFAULT_INTERVIEW_LOCATION;
      const nextLoc = interviewLocationInput.trim() || DEFAULT_INTERVIEW_LOCATION;
      const hasUnsavedInterview =
        interviewDateInput.trim() !== '' &&
        (interviewDateInput !== savedLocal || nextLoc !== savedLoc);

      let unsavedInterviewIso: string | null = null;
      if (hasUnsavedInterview) {
        unsavedInterviewIso = toIsoTimestamp(interviewDateInput);
        if (!unsavedInterviewIso) {
          setFeedback({ type: 'error', message: 'Please pick a valid interview date and time.' });
          return;
        }
      }

      const comment =
        scoreVal !== null
          ? `Interview score: ${scoreVal}%. ${stepComment.trim()}`.trim()
          : stepComment.trim() || 'Interview stage approved.';
      const res = await runAction(
        'advance',
        async () => {
          if (unsavedInterviewIso) {
            const schedRes = await onScheduleInterview(
              applicant.id,
              unsavedInterviewIso,
              nextLoc,
              interviewNotesInput.trim()
            );
            if (!schedRes.success) return schedRes;
          }
          return onAdvanceStage(applicant, { comment, interviewScore: scoreVal });
        },
        'Moved applicant to Assessment.'
      );
      if (res.success) setStepComment('');
      return;
    }

    if (currentStage === 'Assessment') {
      const parseOpt = (val: string) => {
        if (val.trim() === '') return undefined;
        const n = Number(val);
        return Number.isFinite(n) && n >= 0 && n <= 100 ? n : NaN;
      };
      const math = parseOpt(mathInput);
      const english = parseOpt(englishInput);
      const science = parseOpt(scienceInput);
      if (Number.isNaN(math) || Number.isNaN(english) || Number.isNaN(science)) {
        setFeedback({ type: 'error', message: 'Each subject score must be between 0 and 100.' });
        return;
      }

      const savedExamLocal = toDateTimeLocalValue(applicant.assessmentDate);
      const savedExamLoc = applicant.assessmentLocation || DEFAULT_ASSESSMENT_LOCATION;
      const nextExamLoc = examLocationInput.trim() || DEFAULT_ASSESSMENT_LOCATION;
      const hasUnsavedExam =
        examDateInput.trim() !== '' &&
        (examDateInput !== savedExamLocal || nextExamLoc !== savedExamLoc);

      let unsavedExamIso: string | null = null;
      if (hasUnsavedExam) {
        unsavedExamIso = toIsoTimestamp(examDateInput);
        if (!unsavedExamIso) {
          setFeedback({ type: 'error', message: 'Please pick a valid entrance exam date and time.' });
          return;
        }
      }

      const hasSubjectScores = math !== undefined || english !== undefined || science !== undefined;
      const details = hasSubjectScores
        ? {
            ...(math !== undefined ? { mathScore: math } : {}),
            ...(english !== undefined ? { englishScore: english } : {}),
            ...(science !== undefined ? { scienceScore: science } : {}),
            ...(computedExamAggregate !== null ? { overallScore: computedExamAggregate } : {}),
          }
        : undefined;
      const comment =
        computedExamAggregate !== null
          ? `Assessment aggregate: ${computedExamAggregate}%. ${stepComment.trim()}`.trim()
          : stepComment.trim() || 'Assessment approved and offer issued.';
      const res = await runAction(
        'advance',
        async () => {
          if (unsavedExamIso) {
            const schedRes = await onScheduleAssessment(
              applicant.id,
              unsavedExamIso,
              nextExamLoc,
              examNotesInput.trim()
            );
            if (!schedRes.success) return schedRes;
          }
          return onAdvanceStage(applicant, {
            comment,
            assessmentScore: computedExamAggregate,
            assessmentDetails: details,
          });
        },
        'Approved and moved applicant to Acceptance.'
      );
      if (res.success) setStepComment('');
      return;
    }

    if (currentStage === 'Verification') {
      const comment =
        stepComment.trim() || 'Documents verified and approved to proceed to interview.';
      const res = await runAction(
        'advance',
        () => onAdvanceStage(applicant, { comment, docsVerified: true }),
        'Moved applicant to Interview.'
      );
      if (res.success) setStepComment('');
      return;
    }

    if (currentStage === 'Enrollment') {
      const receipt = receiptInput.trim();
      const method = paymentMethodInput.trim() || 'Bank Transfer';
      const comment =
        `Fee clearance approved.${receipt ? ` Receipt: ${receipt}` : ''} (${method}). ${stepComment.trim()}`.trim();
      const res = await runAction(
        'advance',
        () =>
          onAdvanceStage(applicant, {
            comment,
            paymentCleared: true,
            receiptNumber: receipt || undefined,
            paymentMethod: method,
          }),
        'Moved applicant to Allocation.'
      );
      if (res.success) setStepComment('');
      return;
    }

    const res = await runAction(
      'advance',
      () =>
        onAdvanceStage(applicant, {
          comment:
            stepComment.trim() ||
            `Approved and moved from ${currentStage} to ${stageMeta.nextStage}.`,
        }),
      `Moved applicant to ${stageMeta.nextStage}.`
    );
    if (res.success) setStepComment('');
  };

  const handleCopyStatusLink = async () => {
    try {
      const url = `${window.location.origin}/${tenantSlug}/apply/status`;
      await navigator.clipboard.writeText(url);
      setFeedback({ type: 'success', message: `Status portal link copied (${refCode}).` });
    } catch {
      setFeedback({ type: 'error', message: 'Unable to copy link in this browser context.' });
    }
  };

  const latestInterviewNote = extractLatestScheduleNote(applicant.history, 'interview');
  const latestExamNote = extractLatestScheduleNote(applicant.history, 'assessment');

  const renderStepWorkspace = (stage: ApplicantStage) => {
    switch (stage) {
      case 'Application':
        return (
          <div className="space-y-6">
            {/* Completeness check */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Submission completeness
                </h4>
                <span
                  className={`text-xs font-medium ${
                    generalMissing.length === 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {generalMissing.length === 0
                    ? 'All core items supplied'
                    : `${generalMissing.length} item${generalMissing.length === 1 ? '' : 's'} missing`}
                </span>
              </div>
              {generalMissing.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-secondary))] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  Required documents and previous school information are present. Ready for document audit.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs text-amber-300/90">
                  {generalMissing.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Key details */}
            <section className="pt-4 border-t border-[hsl(var(--border))]">
              <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))] mb-1">
                Applicant &amp; guardian summary
              </h4>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                <DetailRow label="Date of birth" value={formatDisplayDate(applicant.dob)} />
                <DetailRow label="Gender" value={applicant.gender} />
                <DetailRow label="Previous school" value={applicant.prevSchool} />
                <DetailRow
                  label="Academic level / stream"
                  value={[
                    applicant.schoolLevel,
                    applicant.targetStream
                      ? `${applicant.targetStream}${applicant.streamAutoPlaced ? ' (auto-placed)' : ''}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || applicant.grade}
                />
                <DetailRow
                  label="Parent / guardian"
                  value={[applicant.parentName, applicant.parentRelation].filter(Boolean).join(' · ')}
                />
                <DetailRow
                  label="Guardian contact"
                  value={[applicant.parentPhone || applicant.phone, applicant.parentEmail || applicant.email]
                    .filter(Boolean)
                    .join(' · ')}
                />
                <DetailRow
                  label="Home address"
                  value={[applicant.address, applicant.city].filter(Boolean).join(', ')}
                />
                {applicant.beceAggregate != null && (
                  <DetailRow label="BECE aggregate" value={String(applicant.beceAggregate)} />
                )}
              </dl>
            </section>

            {/* Quick document strip */}
            <section className="pt-4 border-t border-[hsl(var(--border))] space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Attached documents ({applicant.documents?.length || 0})
                </h4>
                {(applicant.documents?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className="text-xs font-medium text-[hsl(var(--accent))] hover:underline"
                  >
                    View all
                  </button>
                )}
              </div>
              {applicant.documents && applicant.documents.length > 0 ? (
                <div className="divide-y divide-[hsl(var(--border)/0.6)]">
                  {applicant.documents.map((doc, idx) => (
                    <div
                      key={`${doc.type}-${idx}`}
                      className="py-2 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[hsl(var(--text-primary))] truncate">
                          {doc.type}
                        </p>
                        <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                          {doc.name || 'Unnamed file'}
                        </p>
                      </div>
                      {doc.url && (
                        <button
                          type="button"
                          onClick={() => onPreviewDoc(doc)}
                          className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  No documents attached with this submission.
                </p>
              )}
            </section>
          </div>
        );

      case 'Verification':
        return (
          <div className="space-y-6">
            {/* Live verification toggle */}
            <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className={`w-4 h-4 ${
                      applicant.docsVerified ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                    {applicant.docsVerified
                      ? 'Documents verified'
                      : 'Document verification pending'}
                  </h4>
                </div>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  {applicant.docsVerified
                    ? 'This applicant’s certificates have been audited and cleared for interview.'
                    : 'Review each required file below, then confirm verification to log the check in admission tracking.'}
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction !== null || isEnrolled}
                onClick={() =>
                  runAction(
                    'toggle-docs',
                    () => onToggleDocsVerified(applicant.id, !applicant.docsVerified),
                    !applicant.docsVerified
                      ? 'Documents marked as verified.'
                      : 'Document verification reverted to pending.'
                  )
                }
                className={`w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 ${
                  applicant.docsVerified
                    ? 'border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                }`}
              >
                {busyAction === 'toggle-docs' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                {applicant.docsVerified ? 'Revert to Pending' : 'Mark Documents Verified'}
              </button>
            </section>

            {/* Required documents checklist */}
            <section className="space-y-2">
              <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                Required documents checklist
              </h4>
              <div className="divide-y divide-[hsl(var(--border)/0.6)]">
                {REQUIRED_DOCUMENTS.map((req) => {
                  const uploaded = (applicant.documents || []).find(
                    (d) => d.type && req.match(d.type) && d.url
                  );
                  return (
                    <div
                      key={req.key}
                      className="py-3 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                            uploaded
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-amber-500/15 text-amber-400'
                          }`}
                        >
                          {uploaded ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <AlertCircle className="w-3 h-3" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                            {req.label}
                          </p>
                          <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                            {uploaded ? uploaded.name || 'Uploaded file' : `Missing · ${req.description}`}
                          </p>
                        </div>
                      </div>
                      {uploaded ? (
                        <button
                          type="button"
                          onClick={() => onPreviewDoc(uploaded)}
                          className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-amber-400 whitespace-nowrap shrink-0">
                          Not uploaded
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Additional uploaded documents */}
            {extraDocuments.length > 0 && (
              <section className="pt-4 border-t border-[hsl(var(--border))] space-y-2">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Additional uploaded files
                </h4>
                <div className="divide-y divide-[hsl(var(--border)/0.6)]">
                  {extraDocuments.map((doc, idx) => (
                    <div
                      key={`${doc.type}-${idx}`}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[hsl(var(--text-primary))] truncate">
                          {doc.type}
                        </p>
                        <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                          {doc.name}
                        </p>
                      </div>
                      {doc.url && (
                        <button
                          type="button"
                          onClick={() => onPreviewDoc(doc)}
                          className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!applicant.docsVerified && (
              <p className="text-xs text-amber-300/90 flex items-center gap-2 pt-1">
                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                Approving for Interview will also mark submitted documents as verified.
              </p>
            )}
          </div>
        );

      case 'Interview':
        return (
          <div className="space-y-6">
            {/* Current schedule readout */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Interview schedule
                </h4>
                <span
                  className={`text-xs font-medium ${
                    applicant.interviewDate ? 'text-purple-400' : 'text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  {applicant.interviewDate ? 'Scheduled' : 'Not scheduled yet'}
                </span>
              </div>

              {applicant.interviewDate && (
                <div className="py-2.5 px-3.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex flex-col gap-1 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[hsl(var(--text-primary))]">
                    <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-purple-400" />
                      {formatDisplayDateTime(applicant.interviewDate)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[hsl(var(--text-secondary))]">
                      <MapPin className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                      {applicant.interviewLocation || DEFAULT_INTERVIEW_LOCATION}
                    </span>
                  </div>
                  {latestInterviewNote && (
                    <p className="text-[hsl(var(--text-secondary))] pt-0.5">
                      Note: {latestInterviewNote}
                    </p>
                  )}
                </div>
              )}

              {/* Inline scheduling form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="inspect-interview-date" className={labelCls}>
                    Date &amp; time *
                  </label>
                  <input
                    id="inspect-interview-date"
                    type="datetime-local"
                    step={60}
                    value={interviewDateInput}
                    onChange={(e) => setInterviewDateInput(e.target.value)}
                    disabled={busyAction !== null || isEnrolled}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="inspect-interview-location" className={labelCls}>
                    Venue / location
                  </label>
                  <input
                    id="inspect-interview-location"
                    type="text"
                    value={interviewLocationInput}
                    onChange={(e) => setInterviewLocationInput(e.target.value)}
                    placeholder={DEFAULT_INTERVIEW_LOCATION}
                    disabled={busyAction !== null || isEnrolled}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="inspect-interview-notes" className={labelCls}>
                    Instructions / notes (shown in tracking history)
                  </label>
                  <textarea
                    id="inspect-interview-notes"
                    value={interviewNotesInput}
                    onChange={(e) => setInterviewNotesInput(e.target.value)}
                    placeholder="e.g. Please arrive 15 minutes early with a parent or guardian."
                    disabled={busyAction !== null || isEnrolled}
                    className={textareaCls}
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveInterviewSchedule}
                  disabled={busyAction !== null || !interviewDateInput || isEnrolled}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-purple-600 text-white text-xs font-semibold hover:bg-purple-500 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {busyAction === 'schedule-interview' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Calendar className="w-3.5 h-3.5" />
                  )}
                  {applicant.interviewDate ? 'Update Interview Schedule' : 'Save Interview Schedule'}
                </button>
              </div>
            </section>

            {/* Evaluation score */}
            <section className="pt-4 border-t border-[hsl(var(--border))] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Interview evaluation
                </h4>
                <span className="text-xs text-[hsl(var(--text-secondary))] tabular-nums">
                  Current:{' '}
                  <strong className="text-[hsl(var(--text-primary))]">
                    {applicant.interviewScore !== null && applicant.interviewScore !== undefined
                      ? `${applicant.interviewScore}%`
                      : 'Not graded'}
                  </strong>
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="sm:w-44">
                  <label htmlFor="inspect-interview-score" className={labelCls}>
                    Interview score (0–100%)
                  </label>
                  <input
                    id="inspect-interview-score"
                    type="number"
                    min={0}
                    max={100}
                    value={interviewScoreInput}
                    onChange={(e) => setInterviewScoreInput(e.target.value)}
                    placeholder="e.g. 85"
                    disabled={busyAction !== null || isEnrolled || isRejected}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveInterviewScore}
                  disabled={
                    busyAction !== null ||
                    interviewScoreInput.trim() === '' ||
                    isEnrolled ||
                    isRejected
                  }
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[40px] px-4 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {busyAction === 'save-interview-score' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Save Score
                </button>
              </div>
            </section>
          </div>
        );

      case 'Assessment':
        return (
          <div className="space-y-6">
            {/* Exam schedule */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Entrance exam schedule
                </h4>
                <span
                  className={`text-xs font-medium ${
                    applicant.assessmentDate ? 'text-pink-400' : 'text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  {applicant.assessmentDate ? 'Scheduled' : 'Not scheduled yet'}
                </span>
              </div>

              {applicant.assessmentDate && (
                <div className="py-2.5 px-3.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] flex flex-col gap-1 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[hsl(var(--text-primary))]">
                    <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-pink-400" />
                      {formatDisplayDateTime(applicant.assessmentDate)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[hsl(var(--text-secondary))]">
                      <MapPin className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                      {applicant.assessmentLocation || DEFAULT_ASSESSMENT_LOCATION}
                    </span>
                  </div>
                  {latestExamNote && (
                    <p className="text-[hsl(var(--text-secondary))] pt-0.5">
                      Note: {latestExamNote}
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="inspect-exam-date" className={labelCls}>
                    Exam date &amp; time *
                  </label>
                  <input
                    id="inspect-exam-date"
                    type="datetime-local"
                    step={60}
                    value={examDateInput}
                    onChange={(e) => setExamDateInput(e.target.value)}
                    disabled={busyAction !== null || isEnrolled}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="inspect-exam-location" className={labelCls}>
                    Exam center / room
                  </label>
                  <input
                    id="inspect-exam-location"
                    type="text"
                    value={examLocationInput}
                    onChange={(e) => setExamLocationInput(e.target.value)}
                    placeholder={DEFAULT_ASSESSMENT_LOCATION}
                    disabled={busyAction !== null || isEnrolled}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="inspect-exam-notes" className={labelCls}>
                    Candidate instructions (shown in tracking history)
                  </label>
                  <textarea
                    id="inspect-exam-notes"
                    value={examNotesInput}
                    onChange={(e) => setExamNotesInput(e.target.value)}
                    placeholder={`e.g. Candidate must present reference code ${refCode} and bring writing materials.`}
                    disabled={busyAction !== null || isEnrolled}
                    className={textareaCls}
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveExamSchedule}
                  disabled={busyAction !== null || !examDateInput || isEnrolled}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-pink-600 text-white text-xs font-semibold hover:bg-pink-500 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {busyAction === 'schedule-exam' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Calendar className="w-3.5 h-3.5" />
                  )}
                  {applicant.assessmentDate ? 'Update Exam Schedule' : 'Save Exam Schedule'}
                </button>
              </div>
            </section>

            {/* Subject grading */}
            <section className="pt-4 border-t border-[hsl(var(--border))] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Subject scores
                </h4>
                <span className="text-xs text-[hsl(var(--text-secondary))] tabular-nums">
                  Aggregate:{' '}
                  <strong className="text-[hsl(var(--text-primary))]">
                    {computedExamAggregate !== null ? `${computedExamAggregate}%` : 'Not graded'}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div>
                  <label htmlFor="inspect-score-math" className={labelCls}>
                    Math (%)
                  </label>
                  <input
                    id="inspect-score-math"
                    type="number"
                    min={0}
                    max={100}
                    value={mathInput}
                    onChange={(e) => setMathInput(e.target.value)}
                    placeholder="—"
                    disabled={busyAction !== null || isEnrolled || isRejected}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="inspect-score-english" className={labelCls}>
                    English (%)
                  </label>
                  <input
                    id="inspect-score-english"
                    type="number"
                    min={0}
                    max={100}
                    value={englishInput}
                    onChange={(e) => setEnglishInput(e.target.value)}
                    placeholder="—"
                    disabled={busyAction !== null || isEnrolled || isRejected}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="inspect-score-science" className={labelCls}>
                    Science (%)
                  </label>
                  <input
                    id="inspect-score-science"
                    type="number"
                    min={0}
                    max={100}
                    value={scienceInput}
                    onChange={(e) => setScienceInput(e.target.value)}
                    placeholder="—"
                    disabled={busyAction !== null || isEnrolled || isRejected}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[hsl(var(--text-tertiary))]">
                  {applicant.targetStream
                    ? `Target stream: ${applicant.targetStream}${applicant.beceAggregate != null ? ` · BECE agg. ${applicant.beceAggregate}` : ''}`
                    : applicant.interviewScore != null
                    ? `Interview score: ${applicant.interviewScore}%`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={handleSaveExamScores}
                  disabled={
                    busyAction !== null ||
                    (!mathInput.trim() && !englishInput.trim() && !scienceInput.trim()) ||
                    isEnrolled ||
                    isRejected
                  }
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {busyAction === 'save-exam-scores' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Save Scores
                </button>
              </div>
            </section>
          </div>
        );

      case 'Acceptance':
        return (
          <div className="space-y-6">
            <section className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {applicant.offerAccepted ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Clock className="w-4 h-4 text-amber-400" />
                  )}
                  <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                    {applicant.offerAccepted
                      ? 'Provisional offer accepted'
                      : 'Awaiting parent acceptance'}
                  </h4>
                </div>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  {applicant.offerAccepted
                    ? `Signed by "${applicant.parentSignature || applicant.parentName}" on ${formatDisplayDateTime(applicant.acceptedAt)}.`
                    : 'Share the status portal link so the parent or guardian can review the offer and sign digitally.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyStatusLink}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" /> Copy Status Link
              </button>
            </section>

            <section>
              <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))] mb-1">
                Offer details
              </h4>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                <DetailRow label="Reference code" value={refCode} />
                <DetailRow label="Offered grade" value={applicant.grade} />
                <DetailRow label="Target stream" value={applicant.targetStream || 'General'} />
                <DetailRow
                  label="Offer expiration"
                  value={formatDisplayDate(applicant.offerExpirationDate, 'No expiry set')}
                />
                <DetailRow
                  label="Interview score"
                  value={applicant.interviewScore != null ? `${applicant.interviewScore}%` : 'Not recorded'}
                />
                <DetailRow
                  label="Assessment score"
                  value={applicant.assessmentScore != null ? `${applicant.assessmentScore}%` : 'Not recorded'}
                />
                <DetailRow
                  label="Admission letter"
                  value={
                    applicant.admissionLetterSent
                      ? `Sent ${formatDisplayDate(applicant.admissionLetterSentAt, '')}`.trim()
                      : 'Not marked sent'
                  }
                />
                <DetailRow
                  label="Guardian signature"
                  value={applicant.offerAccepted ? applicant.parentSignature || applicant.parentName : 'Pending'}
                />
              </dl>
            </section>

            {!applicant.offerAccepted && (
              <p className="text-xs text-amber-300/90 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                The parent has not signed digitally yet. You can still advance to Enrollment if acceptance was received offline.
              </p>
            )}
          </div>
        );

      case 'Enrollment':
        return (
          <div className="space-y-6">
            {/* Clearance status */}
            <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {applicant.paymentCleared ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Receipt className="w-4 h-4 text-amber-400" />
                  )}
                  <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                    {applicant.paymentCleared ? 'Fee clearance confirmed' : 'Awaiting bursary clearance'}
                  </h4>
                </div>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  {applicant.paymentCleared
                    ? `Receipt ${applicant.receiptNumber || 'recorded'} · ${applicant.paymentMethod || 'Payment verified'}.`
                    : 'Verify the submitted payment proof below, enter the receipt reference, and confirm clearance.'}
                </p>
              </div>
              {applicant.paymentReceiptUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onPreviewDoc({
                      type: 'Payment Receipt',
                      name: applicant.receiptNumber || `Receipt-${refCode}`,
                      url: applicant.paymentReceiptUrl!,
                    })
                  }
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" /> View Uploaded Receipt
                </button>
              )}
            </section>

            {/* Parent-submitted proof details */}
            <section>
              <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))] mb-1">
                Submitted payment details
              </h4>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                <DetailRow
                  label="Receipt file"
                  value={applicant.paymentReceiptUrl ? 'Uploaded by parent' : 'Not uploaded yet'}
                />
                <DetailRow label="Method reported" value={applicant.paymentMethod} />
                <DetailRow label="Transaction ID" value={applicant.transactionId} />
                <DetailRow label="Payer phone" value={applicant.paymentPhone} />
              </dl>
            </section>

            {/* Bursary clearance form */}
            <section className="pt-4 border-t border-[hsl(var(--border))] space-y-3">
              <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                Bursary verification
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inspect-receipt-no" className={labelCls}>
                    Receipt reference
                  </label>
                  <input
                    id="inspect-receipt-no"
                    type="text"
                    value={receiptInput}
                    onChange={(e) => setReceiptInput(e.target.value)}
                    placeholder="e.g. REC-2026-1042"
                    disabled={busyAction !== null || isEnrolled}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="inspect-payment-method" className={labelCls}>
                    Payment method
                  </label>
                  <select
                    id="inspect-payment-method"
                    value={paymentMethodInput}
                    onChange={(e) => setPaymentMethodInput(e.target.value)}
                    disabled={busyAction !== null || isEnrolled}
                    className={inputCls}
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Mobile Money">Mobile Money</option>
                    <option value="Cash Deposit">Cash Deposit</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busyAction !== null || isEnrolled}
                  onClick={() =>
                    runAction(
                      'toggle-fee',
                      () =>
                        onToggleFeeCleared(
                          applicant.id,
                          !applicant.paymentCleared,
                          receiptInput.trim() || undefined,
                          paymentMethodInput
                        ),
                      !applicant.paymentCleared
                        ? 'Fee clearance confirmed and logged.'
                        : 'Fee clearance reverted to pending.'
                    )
                  }
                  className={`w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 ${
                    applicant.paymentCleared
                      ? 'border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
                      : 'bg-emerald-600 text-white hover:bg-emerald-500'
                  }`}
                >
                  {busyAction === 'toggle-fee' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {applicant.paymentCleared ? 'Revert to Pending' : 'Confirm Fee Clearance'}
                </button>
              </div>
            </section>
          </div>
        );

      case 'Allocation':
        return (
          <div className="space-y-6">
            {/* Readiness checklist */}
            <section className="space-y-2">
              <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                Enrollment readiness
              </h4>
              <div className="divide-y divide-[hsl(var(--border)/0.6)]">
                {[
                  {
                    label: 'Documents verified',
                    done: applicant.docsVerified,
                    detail: applicant.docsVerified ? 'Verified' : 'Pending',
                  },
                  {
                    label: 'Interview score',
                    done: applicant.interviewScore !== null && applicant.interviewScore !== undefined,
                    detail:
                      applicant.interviewScore !== null && applicant.interviewScore !== undefined
                        ? `${applicant.interviewScore}%`
                        : 'Not recorded',
                  },
                  {
                    label: 'Entrance exam score',
                    done: applicant.assessmentScore !== null && applicant.assessmentScore !== undefined,
                    detail:
                      applicant.assessmentScore !== null && applicant.assessmentScore !== undefined
                        ? `${applicant.assessmentScore}%`
                        : 'Not recorded',
                  },
                  {
                    label: 'Offer accepted by parent',
                    done: Boolean(applicant.offerAccepted),
                    detail: applicant.offerAccepted
                      ? formatDisplayDate(applicant.acceptedAt, 'Accepted')
                      : 'Pending signature',
                  },
                  {
                    label: 'Admission fee cleared',
                    done: Boolean(applicant.paymentCleared),
                    detail: applicant.paymentCleared
                      ? applicant.receiptNumber || 'Cleared'
                      : 'Pending clearance',
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs"
                  >
                    <span className="inline-flex items-center gap-2 text-[hsl(var(--text-primary))] font-medium min-w-0">
                      {row.done ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0" />
                      )}
                      {row.label}
                    </span>
                    <span
                      className={`tabular-nums shrink-0 ${
                        row.done ? 'text-emerald-400 font-medium' : 'text-[hsl(var(--text-tertiary))]'
                      }`}
                    >
                      {row.detail}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Placement or enrolled summary */}
            <section className="pt-4 border-t border-[hsl(var(--border))] space-y-3">
              {isEnrolled ? (
                <>
                  <div className="flex items-center gap-2 text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <h4 className="text-sm font-semibold">Student enrolled in active registry</h4>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                    <DetailRow
                      label="Student ID / matriculation"
                      value={applicant.studentIdNumber || refCode}
                    />
                    <DetailRow
                      label="Assigned class arm"
                      value={applicant.classArm || 'Unassigned (assign from student profile)'}
                    />
                    <DetailRow label="Target grade" value={applicant.grade} />
                    <DetailRow
                      label="Portal accounts"
                      value={applicant.accountProvisioned ? 'Provisioned' : 'Pending'}
                    />
                  </dl>
                </>
              ) : (
                <>
                  <div>
                    <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                      Placement details (optional)
                    </h4>
                    <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                      You can enroll now and assign a class later from the student profile.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="inspect-class-arm" className={labelCls}>
                        Class / section arm
                      </label>
                      {flatClassArms.length > 0 ? (
                        <select
                          id="inspect-class-arm"
                          value={classArmInput}
                          onChange={(e) => setClassArmInput(e.target.value)}
                          disabled={busyAction !== null}
                          className={inputCls}
                        >
                          <option value="">Assign later</option>
                          {classArmInput && !flatClassArms.includes(classArmInput) && (
                            <option value={classArmInput}>{classArmInput}</option>
                          )}
                          {flatClassArms.map((arm) => (
                            <option key={arm} value={arm}>
                              {arm}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id="inspect-class-arm"
                          type="text"
                          value={classArmInput}
                          onChange={(e) => setClassArmInput(e.target.value)}
                          placeholder={`e.g. ${applicant.grade} — A (optional)`}
                          disabled={busyAction !== null}
                          className={inputCls}
                        />
                      )}
                    </div>
                    <div>
                      <label htmlFor="inspect-student-id" className={labelCls}>
                        Student ID (auto-generated if blank)
                      </label>
                      <input
                        id="inspect-student-id"
                        type="text"
                        value={studentIdInput}
                        onChange={(e) => setStudentIdInput(e.target.value)}
                        placeholder={`STU-${new Date().getFullYear()}-...`}
                        disabled={busyAction !== null}
                        className={`${inputCls} font-mono tabular-nums`}
                      />
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspect-applicant-title"
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 z-50 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyAction) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] sm:max-h-[90vh] flex flex-col rounded-2xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3 sm:pb-4 border-b border-[hsl(var(--border))] space-y-3 sm:space-y-4 shrink-0">
          <div className="flex items-start justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
              {applicant.photoUrl && isImageDocumentUrl(applicant.photoUrl) ? (
                <img
                  src={applicant.photoUrl}
                  alt={applicant.name}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover border border-[hsl(var(--border))] shrink-0"
                />
              ) : (
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] flex items-center justify-center font-semibold text-sm shrink-0">
                  {getInitials(applicant.name)}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    id="inspect-applicant-title"
                    className="text-base sm:text-lg font-semibold text-[hsl(var(--text-primary))] truncate"
                  >
                    {applicant.name}
                  </h3>
                  {isRejected ? (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 whitespace-nowrap">
                      Revision requested
                    </span>
                  ) : isEnrolled ? (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 whitespace-nowrap">
                      Enrolled
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[hsl(var(--text-tertiary))] tabular-nums whitespace-nowrap">
                      Step {stageMeta.stepNumber} of {PIPELINE_STAGES.length}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5 truncate tabular-nums">
                  <span className="font-mono text-[hsl(var(--text-primary))]">{refCode}</span>
                  {' · '}
                  {applicant.grade}
                  {applicant.targetStream ? ` · ${applicant.targetStream}` : ''}
                  {' · Applied '}
                  {formatDisplayDate(applicant.appliedDate)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={busyAction !== null}
              aria-label="Close inspection dialog"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors disabled:opacity-50 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Interactive 7-step progress indicator */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5" aria-label="Application pipeline progress">
            {PIPELINE_STAGES.map((stg, idx) => {
              const isCompleted = isEnrolled ? true : idx < currentStageIdx;
              const isCurrent = !isEnrolled && idx === currentStageIdx;
              const isViewing = activeTab === 'step' && viewedMeta.name === stg.name;
              return (
                <div key={stg.name} className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => {
                      setViewedStage(stg.name);
                      setActiveTab('step');
                    }}
                    title={`Inspect ${stg.name} step`}
                    aria-current={isViewing ? 'step' : undefined}
                    className={`min-h-[34px] inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-md transition-colors disabled:opacity-60 ${
                      isViewing
                        ? 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] font-semibold'
                        : isCurrent
                        ? isRejected
                          ? 'text-rose-400 font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.6)]'
                          : 'text-[hsl(var(--accent))] font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.6)]'
                        : isCompleted
                        ? 'text-emerald-400 font-medium hover:bg-[hsl(var(--bg-tertiary)/0.6)]'
                        : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary)/0.6)]'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-semibold tabular-nums ${
                        isCurrent
                          ? isRejected
                            ? 'bg-rose-500 text-white'
                            : 'bg-[hsl(var(--accent))] text-white'
                          : isCompleted
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : isViewing
                          ? `${stg.bg} ${stg.color}`
                          : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]'
                      }`}
                    >
                      {isCompleted ? <Check className="w-2.5 h-2.5" /> : stg.stepNumber}
                    </span>
                    <span className="hidden sm:inline">{stg.name}</span>
                  </button>
                  {idx < PIPELINE_STAGES.length - 1 && (
                    <span
                      className={`w-2.5 h-px ${
                        isCompleted ? 'bg-emerald-500/50' : 'bg-[hsl(var(--border))]'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Sub-tabs */}
        <div
          role="tablist"
          aria-label="Applicant details views"
          className="px-4 sm:px-6 border-b border-[hsl(var(--border))] flex items-center gap-4 sm:gap-6 overflow-x-auto shrink-0"
        >
          {(
            [
              { id: 'step', label: `${viewedMeta.name} · ${viewedMeta.stepTitle}` },
              { id: 'profile', label: 'Profile & Docs' },
              { id: 'history', label: `Tracking History (${applicant.history?.length || 0})` },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] py-3 text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
                    : 'border-transparent text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable body */}
        <div className="px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto flex-1 space-y-5">
          {feedback && (
            <div
              role="status"
              className={`px-3.5 py-2.5 rounded-lg text-xs font-medium flex items-center justify-between gap-3 border ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/25 text-rose-400'
              }`}
            >
              <span className="flex items-center gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                {feedback.message}
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Dismiss notice"
                className="opacity-70 hover:opacity-100 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isRejected && (
            <div className="px-3.5 py-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs space-y-1">
              <p className="font-semibold text-rose-400 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" /> Revision requested — awaiting parent resubmission
              </p>
              <p className="text-[hsl(var(--text-secondary))]">
                {applicant.rejectionReason || 'No reason provided.'}
              </p>
            </div>
          )}

          {activeTab === 'step' && (() => {
            const ViewedIcon = viewedMeta.icon;
            return (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border)/0.7)]">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`w-8 h-8 rounded-lg ${viewedMeta.bg} flex items-center justify-center shrink-0 mt-0.5`}>
                      <ViewedIcon className={`w-4 h-4 ${viewedMeta.color}`} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                        Step {viewedMeta.stepNumber}: {viewedMeta.name} — {viewedMeta.stepTitle}
                      </h4>
                      <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                        {viewedMeta.stepSubtitle}
                      </p>
                    </div>
                  </div>
                  {!isViewingCurrentStage && !isEnrolled && (
                    <button
                      type="button"
                      onClick={() => setViewedStage(currentStage)}
                      className="text-xs font-medium text-[hsl(var(--accent))] hover:underline whitespace-nowrap shrink-0"
                    >
                      Back to {currentStage}
                    </button>
                  )}
                </div>

                {!isViewingCurrentStage && !isEnrolled && (
                  <p className="text-xs text-[hsl(var(--text-secondary))] bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))] rounded-lg px-3 py-2">
                    Viewing <strong>{viewedMeta.name}</strong> workspace. This applicant is currently in{' '}
                    <strong>{currentStage}</strong>; saving schedules, scores, or verification checks here still updates admission tracking immediately.
                  </p>
                )}

                {renderStepWorkspace(viewedMeta.name)}

                {!isRejected && !isEnrolled && currentStage !== 'Allocation' && isViewingCurrentStage && (
                  <div className="pt-4 border-t border-[hsl(var(--border))]">
                    <label htmlFor="inspect-step-comment" className={labelCls}>
                      Approval note (optional — recorded in admission tracking)
                    </label>
                    <input
                      id="inspect-step-comment"
                      type="text"
                      value={stepComment}
                      onChange={(e) => setStepComment(e.target.value)}
                      placeholder={`Add a note when moving to ${stageMeta.nextStage}...`}
                      disabled={busyAction !== null}
                      className={inputCls}
                    />
                  </div>
                )}
              </>
            );
          })()}

          {activeTab === 'profile' && (
            <div className="space-y-6">
              <section>
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))] mb-1">
                  Student profile
                </h4>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                  <DetailRow label="Full name" value={applicant.name} />
                  <DetailRow label="Reference code" value={refCode} />
                  <DetailRow label="Date of birth" value={formatDisplayDate(applicant.dob)} />
                  <DetailRow label="Gender" value={applicant.gender} />
                  <DetailRow label="Target grade" value={applicant.grade} />
                  <DetailRow label="School level" value={applicant.schoolLevel} />
                  <DetailRow label="Student email" value={applicant.email} />
                  <DetailRow label="Student phone" value={applicant.phone} />
                  <DetailRow label="Previous school" value={applicant.prevSchool} />
                  <DetailRow
                    label="Address"
                    value={[applicant.address, applicant.city].filter(Boolean).join(', ')}
                  />
                </dl>
              </section>

              <section className="pt-4 border-t border-[hsl(var(--border))]">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))] mb-1">
                  Parent / guardian
                </h4>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                  <DetailRow label="Full name" value={applicant.parentName} />
                  <DetailRow label="Relationship" value={applicant.parentRelation} />
                  <DetailRow label="Phone" value={applicant.parentPhone} />
                  <DetailRow label="Email" value={applicant.parentEmail} />
                </dl>
              </section>

              <section className="pt-4 border-t border-[hsl(var(--border))] space-y-2">
                <h4 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  All submitted documents ({applicant.documents?.length || 0})
                </h4>
                {applicant.documents && applicant.documents.length > 0 ? (
                  <div className="divide-y divide-[hsl(var(--border)/0.6)]">
                    {applicant.documents.map((doc, idx) => (
                      <div
                        key={`${doc.type}-${idx}`}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[hsl(var(--text-primary))] truncate">
                              {doc.type}
                            </p>
                            <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                              {doc.name || 'Unnamed file'}
                            </p>
                          </div>
                        </div>
                        {doc.url && (
                          <button
                            type="button"
                            onClick={() => onPreviewDoc(doc)}
                            className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">
                    No documents uploaded yet.
                  </p>
                )}

                {applicant.paymentReceiptUrl && (
                  <div className="pt-2 border-t border-[hsl(var(--border)/0.6)] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                          Payment receipt
                        </p>
                        <p className="text-xs text-[hsl(var(--text-tertiary))]">
                          {applicant.paymentMethod || 'Uploaded proof'}
                          {applicant.receiptNumber ? ` · ${applicant.receiptNumber}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewDoc({
                          type: 'Payment Receipt',
                          name: applicant.receiptNumber || `Receipt-${refCode}`,
                          url: applicant.paymentReceiptUrl!,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" /> View
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'history' && (
            <div className="space-y-2">
              {applicant.history && applicant.history.length > 0 ? (
                <ol className="divide-y divide-[hsl(var(--border)/0.6)]">
                  {applicant.history.map((item) => {
                    const transition =
                      item.fromStage && item.fromStage !== item.toStage
                        ? `${item.fromStage} → ${item.toStage}`
                        : item.toStage;
                    return (
                      <li key={item.id} className="py-3 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[hsl(var(--text-primary))]">
                            {transition}
                          </span>
                          <time className="text-[hsl(var(--text-tertiary))] tabular-nums">
                            {formatDisplayDateTime(item.createdAt, '')}
                          </time>
                        </div>
                        <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                          {item.comment}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">
                  No tracking updates recorded yet for this applicant.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-[hsl(var(--border))] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 shrink-0 bg-[hsl(var(--bg-secondary))]">
          <div className="w-full sm:w-auto">
            {!isEnrolled && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => onRequestReject(applicant)}
                className="w-full sm:w-auto min-h-[40px] px-3.5 py-2 rounded-lg text-rose-400 hover:bg-rose-500/10 transition-colors text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <AlertCircle className="w-3.5 h-3.5" />
                Request Revision / Reject
              </button>
            )}
          </div>
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onClose}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors inline-flex items-center justify-center whitespace-nowrap disabled:opacity-50"
            >
              Close
            </button>
            {!isRejected && !isEnrolled && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handlePrimaryAdvance}
                className={`w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-lg text-white text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 ${
                  currentStage === 'Allocation'
                    ? 'bg-emerald-600'
                    : 'bg-[hsl(var(--accent))]'
                }`}
              >
                {busyAction === 'advance' || busyAction === 'allocate' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {currentStage === 'Allocation' ? 'Enrolling...' : 'Updating...'}
                  </>
                ) : currentStage === 'Allocation' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {stageMeta.approveLabel}
                  </>
                ) : (
                  <>
                    {stageMeta.approveLabel}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
