'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  Award,
  Ban,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  FileText,
  GraduationCap,
  Layers,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  bulkApproveOrFinalizeCandidates,
  bulkIssueGraduationCertificates,
  bulkVerifyGraduationCandidates,
  createGraduationSession,
  enrollAndAssessGraduationCandidates,
  finalizeAcademicCycleCompletion,
  finalizeGraduationCandidate,
  getAcademicCycleCompletions,
  getCandidateClearances,
  getGraduationCandidates,
  getGraduationCeremonies,
  getGraduationCertificates,
  getGraduationSessions,
  getGraduationWorkspaceMeta,
  issueGraduationCertificate,
  reissueGraduationCertificate,
  revokeGraduationCertificate,
  runStageCompletionAssessment,
  syncSessionCeremonyRoster,
  transitionGraduationSessionStatus,
  updateGraduationClearance,
  upsertGraduationCeremonyRecord,
  verifyGraduationCandidate,
  verifyGraduationCertificateCode,
  type CeremonyAttendanceStatus,
  type CycleCompletionRecord,
  type GraduationCandidateRecord,
  type GraduationCeremonyRecord,
  type GraduationCertificateRecord,
  type GraduationClearanceRecord,
  type GraduationSessionRecord,
  type GraduationWorkspaceMeta,
} from '@/lib/actions/graduation';
import { syncGraduatedStudentsToAlumni } from '@/lib/actions/alumni';
import {
  SESSION_STATUS_TRANSITIONS,
  type ClearanceStatus,
  type CompletionOutcome,
  type GraduationSessionStatus,
} from '@/lib/graduation/eligibility-engine';
import { getOfficerSignaturesAction } from '@/lib/actions/officer-signatures';
import {
  inferOfficerSignatureRole,
  sanitizeSignatureDataUrl,
  type OfficerSignatureRecord,
} from '@/lib/types/officer-signatures';

type ActiveTab = 'formal' | 'completion' | 'ceremonies' | 'certificates';
type ClearanceCategory = 'financial' | 'library' | 'laboratory' | 'administrative' | 'custom';

const BADGE_STYLES: Record<string, string> = {
  eligible: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  cleared: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  waived: 'bg-sky-500/15 text-sky-400 border border-sky-500/20',
  approved: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  finalized: 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25',
  completed: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  issued: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  reissued: 'bg-sky-500/15 text-sky-400 border border-sky-500/20',
  verified: 'bg-sky-500/15 text-sky-400 border border-sky-500/20',
  open: 'bg-sky-500/15 text-sky-400 border border-sky-500/20',
  assessment: 'bg-violet-500/15 text-violet-300 border border-violet-500/25',
  verification: 'bg-amber-500/15 text-amber-400 border border-amber-500/20',
  approval: 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25',
  draft: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))]',
  incomplete: 'bg-amber-500/15 text-amber-400 border border-amber-500/20',
  pending: 'bg-amber-500/15 text-amber-400 border border-amber-500/20',
  deferred: 'bg-amber-500/15 text-amber-400 border border-amber-500/20',
  exception_recommended: 'bg-violet-500/15 text-violet-300 border border-violet-500/25',
  hold: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  ineligible: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  rejected: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  repeating: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  revoked: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  cancelled: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
};

const DEFAULT_CLEARANCE_ITEMS: Array<{ category: ClearanceCategory; label: string }> = [
  { category: 'financial', label: 'Tuition & Fees' },
  { category: 'library', label: 'Library Books & Fines' },
  { category: 'laboratory', label: 'Laboratory & Equipment' },
  { category: 'administrative', label: 'Discipline & Records' },
];

const INPUT_CLS =
  'w-full px-3 py-2 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]';
const LABEL_CLS = 'block text-[11px] font-medium text-[hsl(var(--text-tertiary))] mb-1';
const BTN_SECONDARY_CLS =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors disabled:opacity-50';
const BTN_PRIMARY_CLS =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50';

function StatusBadge({ value }: { value: string }) {
  const cls =
    BADGE_STYLES[value] ||
    'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))]';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize whitespace-nowrap ${cls}`}>
      {value.replace(/_/g, ' ')}
    </span>
  );
}

function ModalShell({
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  onClose,
  error,
  children,
}: {
  title: string;
  subtitle?: string;
  maxWidth?: string;
  onClose: () => void;
  error?: string | null;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`glass-card w-full ${maxWidth} max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
          <div>
            <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">{title}</h3>
            {subtitle && (
              <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

const EMPTY_META: GraduationWorkspaceMeta = {
  actorId: null,
  academicYears: [],
  classes: [],
  formalPolicies: [],
  stagePolicies: [],
  alumniStudentIds: [],
  permissions: {
    canManagePolicies: false,
    canManageSessions: false,
    canVerifyEligibility: false,
    canManageClearance: false,
    canApproveDecisions: false,
    canIssueCertificates: false,
    canManageAlumni: false,
  },
};

export default function GraduationPage() {
  const params = useParams();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [tab, setTab] = useState<ActiveTab>('formal');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [meta, setMeta] = useState<GraduationWorkspaceMeta>(EMPTY_META);
  const [sessions, setSessions] = useState<GraduationSessionRecord[]>([]);
  const [candidates, setCandidates] = useState<GraduationCandidateRecord[]>([]);
  const [completions, setCompletions] = useState<CycleCompletionRecord[]>([]);
  const [ceremonies, setCeremonies] = useState<GraduationCeremonyRecord[]>([]);
  const [certificates, setCertificates] = useState<GraduationCertificateRecord[]>([]);
  const [officerSignatures, setOfficerSignatures] = useState<OfficerSignatureRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [copiedCertId, setCopiedCertId] = useState<string | null>(null);

  // Create Session Modal
  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessionForm, setSessionForm] = useState({
    name: '',
    academic_year_id: '',
    policy_id: '',
    stage_code: 'SSS3',
    graduation_date: '',
    venue: '',
    eligible_class_ids: [] as string[],
  });

  // Session Transition / Cancel Modal
  const [cancelTarget, setCancelTarget] = useState<GraduationSessionRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Candidate Detail / Reasons Modal
  const [detailCandidate, setDetailCandidate] = useState<GraduationCandidateRecord | null>(null);

  // Verify / Exception / Defer Modal
  const [verifyTarget, setVerifyTarget] = useState<GraduationCandidateRecord | null>(null);
  const [verifyOutcome, setVerifyOutcome] = useState<'verified' | 'exception_recommended' | 'deferred'>('verified');
  const [verifyReason, setVerifyReason] = useState('');

  // Multi-Department Clearance Modal
  const [clearanceTarget, setClearanceTarget] = useState<GraduationCandidateRecord | null>(null);
  const [clearanceRows, setClearanceRows] = useState<GraduationClearanceRecord[]>([]);
  const [clearanceLoading, setClearanceLoading] = useState(false);
  const [customClearance, setCustomClearance] = useState<{
    category: ClearanceCategory;
    label: string;
    status: ClearanceStatus;
    notes: string;
  }>({ category: 'custom', label: '', status: 'cleared', notes: '' });

  // Approval / Finalize / Reject / Defer Modal
  const [decisionTarget, setDecisionTarget] = useState<GraduationCandidateRecord | null>(null);
  const [decisionAction, setDecisionAction] = useState<'approve' | 'defer' | 'reject' | 'finalize'>('finalize');
  const [decisionReason, setDecisionReason] = useState('');

  // Issue Certificate Modal
  const [issueCertTarget, setIssueCertTarget] = useState<GraduationCandidateRecord | null>(null);
  const [issueCertForm, setIssueCertForm] = useState({
    programme_name: '',
    graduation_date: new Date().toISOString().split('T')[0],
    template_key: 'standard_graduation',
    signatories: [{ name: '', title: 'Principal' }],
  });

  // Stage Completion Assessment Modal
  const [stageRunOpen, setStageRunOpen] = useState(false);
  const [stageRunForm, setStageRunForm] = useState({
    academic_year_id: '',
    class_id: '',
    policy_id: '',
    stage_code: 'JSS3',
  });

  // Stage Finalize Modal
  const [stageFinalizeTarget, setStageFinalizeTarget] = useState<CycleCompletionRecord | null>(null);
  const [stageOutcome, setStageOutcome] = useState<CompletionOutcome>('completed');
  const [stageReason, setStageReason] = useState('');

  // Certificate Verify / Reissue / Revoke / Print
  const [lookupInput, setLookupInput] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    searched: boolean;
    found: boolean;
    certificate?: GraduationCertificateRecord;
    error?: string;
  } | null>(null);
  const [certActionTarget, setCertActionTarget] = useState<{
    cert: GraduationCertificateRecord;
    mode: 'reissue' | 'revoke';
  } | null>(null);
  const [certActionReason, setCertActionReason] = useState('');
  const [printCert, setPrintCert] = useState<GraduationCertificateRecord | null>(null);

  // Bulk Issue Certificates Modal
  const [bulkIssueOpen, setBulkIssueOpen] = useState(false);
  const [bulkIssueForm, setBulkIssueForm] = useState({
    programme_name: '',
    graduation_date: new Date().toISOString().split('T')[0],
    template_key: 'standard_graduation',
    signatories: [{ name: '', title: 'Principal' }],
  });

  // Ceremony Attendance / Award Note Modal
  const [ceremonyEditTarget, setCeremonyEditTarget] = useState<GraduationCeremonyRecord | null>(null);
  const [ceremonyForm, setCeremonyForm] = useState<{
    attendance_status: CeremonyAttendanceStatus;
    award_notes: string;
  }>({ attendance_status: 'invited', award_notes: '' });

  const loadData = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    const [metaRes, sessionsRes, candidatesRes, completionsRes, ceremoniesRes, certsRes, sigsRes] = await Promise.all([
      getGraduationWorkspaceMeta(tenantSlug),
      getGraduationSessions(tenantSlug),
      getGraduationCandidates(tenantSlug, selectedSessionId || undefined),
      getAcademicCycleCompletions(tenantSlug),
      getGraduationCeremonies(tenantSlug, selectedSessionId || undefined),
      getGraduationCertificates(tenantSlug),
      getOfficerSignaturesAction(tenantSlug),
    ]);

    if (metaRes.success) setMeta(metaRes.data);
    if (sessionsRes.success) setSessions(sessionsRes.data);
    if (candidatesRes.success) {
      setCandidates(candidatesRes.data);
      setSelectedCandidateIds(new Set());
    }
    if (completionsRes.success) setCompletions(completionsRes.data);
    if (ceremoniesRes.success) setCeremonies(ceremoniesRes.data);
    if (certsRes.success) setCertificates(certsRes.data);
    if (sigsRes.success) setOfficerSignatures(sigsRes.signatures);

    const firstErr =
      sessionsRes.error ||
      candidatesRes.error ||
      completionsRes.error ||
      ceremoniesRes.error ||
      certsRes.error;
    if (firstErr) {
      setFeedback({ type: 'error', message: firstErr });
    }
    setLoading(false);
  }, [tenantSlug, selectedSessionId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => { active = false; };
  }, [loadData]);

  const alumniSet = useMemo(() => new Set(meta.alumniStudentIds), [meta.alumniStudentIds]);
  const finalizedNotInAlumni = useMemo(
    () =>
      candidates.filter(
        (c) => c.is_finalized && c.approval_status === 'finalized' && !alumniSet.has(c.student_id),
      ),
    [candidates, alumniSet],
  );

  const hasAnyWritePerm =
    meta.permissions.canManageSessions ||
    meta.permissions.canVerifyEligibility ||
    meta.permissions.canManageClearance ||
    meta.permissions.canApproveDecisions ||
    meta.permissions.canIssueCertificates;

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId],
  );

  const openCreateSession = () => {
    setModalError(null);
    setSessionForm({
      name: '',
      academic_year_id: meta.academicYears.find((y) => y.is_current)?.id || meta.academicYears[0]?.id || '',
      policy_id: meta.formalPolicies[0]?.id || '',
      stage_code: 'SSS3',
      graduation_date: '',
      venue: '',
      eligible_class_ids: [],
    });
    setSessionModalOpen(true);
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSaving(true);
    try {
      const res = await createGraduationSession(tenantSlug, {
        name: sessionForm.name,
        academic_year_id: sessionForm.academic_year_id,
        policy_id: sessionForm.policy_id,
        stage_code: sessionForm.stage_code,
        graduation_date: sessionForm.graduation_date || null,
        venue: sessionForm.venue || null,
        eligible_class_ids: sessionForm.eligible_class_ids,
      });
      if (res.success && res.session) {
        setSessionModalOpen(false);
        setSelectedSessionId(res.session.id);
        setFeedback({ type: 'success', message: `Session "${res.session.name}" created in draft mode.` });
        await loadData();
      } else {
        setModalError(res.error || 'Could not create graduation session.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected error creating session.');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionSession = async (session: GraduationSessionRecord, nextStatus: GraduationSessionStatus) => {
    if (nextStatus === 'cancelled') {
      setCancelTarget(session);
      setCancelReason('');
      setModalError(null);
      return;
    }
    setBusyId(session.id);
    const res = await transitionGraduationSessionStatus(tenantSlug, session.id, nextStatus);
    setBusyId(null);
    if (res.success) {
      setFeedback({ type: 'success', message: `Session "${session.name}" moved to ${nextStatus}.` });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not advance session status.' });
    }
  };

  const handleConfirmCancelSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await transitionGraduationSessionStatus(
        tenantSlug,
        cancelTarget.id,
        'cancelled',
        cancelReason.trim(),
      );
      if (res.success) {
        setCancelTarget(null);
        setFeedback({ type: 'success', message: 'Graduation session cancelled.' });
        await loadData();
      } else {
        setModalError(res.error || 'Could not cancel session.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Could not cancel session.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssessSession = async (session: GraduationSessionRecord) => {
    setBusyId(session.id);
    const res = await enrollAndAssessGraduationCandidates(tenantSlug, session.id);
    setBusyId(null);
    if (res.success) {
      setSelectedSessionId(session.id);
      setFeedback({
        type: 'success',
        message: `Assessed ${res.assessed} student(s): ${res.eligible} eligible, ${res.incomplete} incomplete, ${res.ineligible} ineligible.`,
      });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not assess candidates.' });
    }
  };

  const openClearanceModal = async (candidate: GraduationCandidateRecord) => {
    setClearanceTarget(candidate);
    setClearanceRows([]);
    setModalError(null);
    setClearanceLoading(true);
    const res = await getCandidateClearances(tenantSlug, candidate.id);
    setClearanceLoading(false);
    if (res.success) {
      setClearanceRows(res.data);
    } else {
      setModalError(res.error || 'Could not load clearance items.');
    }
  };

  const handleSaveClearanceItem = async (item: {
    category: ClearanceCategory;
    label: string;
    status: ClearanceStatus;
    notes?: string;
  }) => {
    if (!clearanceTarget || !item.label.trim()) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await updateGraduationClearance(tenantSlug, {
        candidate_id: clearanceTarget.id,
        category: item.category,
        label: item.label.trim(),
        status: item.status,
        notes: item.notes,
      });
      if (res.success) {
        const refreshed = await getCandidateClearances(tenantSlug, clearanceTarget.id);
        if (refreshed.success) setClearanceRows(refreshed.data);
        setCustomClearance({ category: 'custom', label: '', status: 'cleared', notes: '' });
        await loadData();
      } else {
        setModalError(res.error || 'Could not update clearance item.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected error updating clearance.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await verifyGraduationCandidate(tenantSlug, verifyTarget.id, {
        outcome: verifyOutcome,
        override_reason: verifyReason.trim() || undefined,
      });
      if (res.success) {
        setVerifyTarget(null);
        setFeedback({ type: 'success', message: `Eligibility recorded as ${verifyOutcome.replace(/_/g, ' ')}.` });
        await loadData();
      } else {
        setModalError(res.error || 'Could not record verification.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected verification error.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTarget) return;
    if ((decisionAction === 'reject' || decisionAction === 'defer') && !decisionReason.trim()) {
      setModalError('A written reason is required when rejecting or deferring a candidate.');
      return;
    }
    setModalError(null);
    setSaving(true);
    try {
      const res = await finalizeGraduationCandidate(
        tenantSlug,
        decisionTarget.id,
        decisionAction,
        decisionReason.trim() || undefined,
      );
      if (res.success) {
        setDecisionTarget(null);
        setFeedback({
          type: 'success',
          message:
            decisionAction === 'finalize'
              ? 'Formal graduation finalized. Student record permanently preserved.'
              : `Decision updated to ${decisionAction}.`,
        });
        await loadData();
      } else {
        setModalError(res.error || 'Decision could not be recorded.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected decision error.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmIssueCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueCertTarget) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await issueGraduationCertificate(tenantSlug, {
        candidate_id: issueCertTarget.id,
        programme_name: issueCertForm.programme_name.trim(),
        graduation_date: issueCertForm.graduation_date,
        template_key: issueCertForm.template_key,
        signatories: issueCertForm.signatories.filter((s) => s.name.trim() && s.title.trim()),
      });
      if (res.success) {
        setIssueCertTarget(null);
        setFeedback({
          type: 'success',
          message: `Certificate ${res.certificate?.certificate_number} issued.`,
        });
        await loadData();
      } else {
        setModalError(res.error || 'Could not issue certificate.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected issuance error.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunStageAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSaving(true);
    try {
      const res = await runStageCompletionAssessment(tenantSlug, stageRunForm);
      if (res.success) {
        setStageRunOpen(false);
        setFeedback({
          type: 'success',
          message: `Assessed ${res.assessed} student(s): ${res.completed} completed, ${res.incomplete} incomplete, ${res.repeating} repeating.`,
        });
        await loadData();
      } else {
        setModalError(res.error || 'Could not run stage assessment.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected assessment error.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmStageFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stageFinalizeTarget) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await finalizeAcademicCycleCompletion(
        tenantSlug,
        stageFinalizeTarget.id,
        stageOutcome,
        stageReason.trim() || undefined,
      );
      if (res.success) {
        setStageFinalizeTarget(null);
        setFeedback({
          type: 'success',
          message: 'Stage completion finalized. Student remains active for next-stage progression.',
        });
        await loadData();
      } else {
        setModalError(res.error || 'Failed to finalize stage completion.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected error finalizing stage.');
    } finally {
      setSaving(false);
    }
  };

  const handleLookupCert = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await verifyGraduationCertificateCode(tenantSlug, lookupInput);
    if (!res.success) {
      setLookupResult({ searched: true, found: false, error: res.error });
      return;
    }
    setLookupResult({ searched: true, found: Boolean(res.found), certificate: res.certificate });
  };

  const handleConfirmCertAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certActionTarget) return;
    setModalError(null);
    setSaving(true);
    try {
      if (certActionTarget.mode === 'revoke') {
        const res = await revokeGraduationCertificate(tenantSlug, certActionTarget.cert.id, certActionReason);
        if (res.success) {
          setCertActionTarget(null);
          setCertActionReason('');
          setFeedback({ type: 'success', message: 'Certificate revoked.' });
          await loadData();
        } else {
          setModalError(res.error || 'Could not revoke certificate.');
        }
      } else {
        const res = await reissueGraduationCertificate(tenantSlug, certActionTarget.cert.id, certActionReason);
        if (res.success) {
          setCertActionTarget(null);
          setCertActionReason('');
          setFeedback({
            type: 'success',
            message: `Certificate reissued as ${res.certificate?.certificate_number}.`,
          });
          await loadData();
        } else {
          setModalError(res.error || 'Could not reissue certificate.');
        }
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected certificate error.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncToAlumni = async () => {
    setBusyId('alumni-sync');
    const res = await syncGraduatedStudentsToAlumni(tenantSlug);
    setBusyId(null);
    if (res.success) {
      setFeedback({
        type: 'success',
        message: `Synced ${res.created} newly graduated student(s) into the Alumni Network directory.`,
      });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not sync graduated students to Alumni.' });
    }
  };

  const toggleCandidateSelect = (id: string) => {
    setSelectedCandidateIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllCandidates = () => {
    if (candidates.length === 0) return;
    if (selectedCandidateIds.size === candidates.length) {
      setSelectedCandidateIds(new Set());
    } else {
      setSelectedCandidateIds(new Set(candidates.map((c) => c.id)));
    }
  };

  const handleBulkVerify = async () => {
    const ids = [...selectedCandidateIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    const res = await bulkVerifyGraduationCandidates(tenantSlug, ids, 'verified');
    setBulkBusy(false);
    if (res.success) {
      const skipNote = res.skipped.length > 0 ? ` (${res.skipped.length} skipped: ${res.skipped[0].reason})` : '';
      setFeedback({
        type: 'success',
        message: `Bulk verified ${res.succeeded} candidate(s).${skipNote}`,
      });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Bulk verification failed.' });
    }
  };

  const handleBulkApproveOrFinalize = async (action: 'approve' | 'finalize') => {
    const ids = [...selectedCandidateIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    const res = await bulkApproveOrFinalizeCandidates(tenantSlug, ids, action);
    setBulkBusy(false);
    if (res.success) {
      const skipNote = res.skipped.length > 0 ? ` (${res.skipped.length} skipped: ${res.skipped[0].reason})` : '';
      setFeedback({
        type: 'success',
        message: `Bulk ${action === 'finalize' ? 'finalized' : 'approved'} ${res.succeeded} candidate(s).${skipNote}`,
      });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || `Bulk ${action} failed.` });
    }
  };

  const handleConfirmBulkIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = [...selectedCandidateIds];
    if (ids.length === 0) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await bulkIssueGraduationCertificates(tenantSlug, {
        candidate_ids: ids,
        programme_name: bulkIssueForm.programme_name.trim(),
        graduation_date: bulkIssueForm.graduation_date,
        template_key: bulkIssueForm.template_key,
        signatories: bulkIssueForm.signatories.filter((s) => s.name.trim() && s.title.trim()),
      });
      if (res.success) {
        setBulkIssueOpen(false);
        const skipNote = res.skipped.length > 0 ? ` (${res.skipped.length} skipped: ${res.skipped[0].reason})` : '';
        setFeedback({
          type: 'success',
          message: `Issued ${res.issued} certificate(s).${skipNote}`,
        });
        await loadData();
      } else {
        setModalError(res.error || 'Bulk certificate issuance failed.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected bulk issuance error.');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncCeremonyRoster = async () => {
    if (!selectedSessionId) {
      setFeedback({ type: 'error', message: 'Select a specific graduation session to sync its ceremony roster.' });
      return;
    }
    setBusyId('ceremony-sync');
    const res = await syncSessionCeremonyRoster(tenantSlug, selectedSessionId);
    setBusyId(null);
    if (res.success) {
      setFeedback({
        type: 'success',
        message: `Synced ceremony roster (${res.added ?? 0} newly invited approved/finalized graduate(s)).`,
      });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not sync ceremony roster.' });
    }
  };

  const handleQuickCeremonyStatus = async (
    row: GraduationCeremonyRecord,
    attendance_status: CeremonyAttendanceStatus,
  ) => {
    setBusyId(row.id);
    const res = await upsertGraduationCeremonyRecord(tenantSlug, {
      graduation_session_id: row.graduation_session_id,
      candidate_id: row.candidate_id,
      attendance_status,
      award_notes: row.award_notes,
    });
    setBusyId(null);
    if (res.success) {
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not update ceremony attendance.' });
    }
  };

  const handleSaveCeremonyModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ceremonyEditTarget) return;
    setModalError(null);
    setSaving(true);
    try {
      const res = await upsertGraduationCeremonyRecord(tenantSlug, {
        graduation_session_id: ceremonyEditTarget.graduation_session_id,
        candidate_id: ceremonyEditTarget.candidate_id,
        attendance_status: ceremonyForm.attendance_status,
        award_notes: ceremonyForm.award_notes,
      });
      if (res.success) {
        setCeremonyEditTarget(null);
        setFeedback({ type: 'success', message: 'Ceremony attendance & award notes updated.' });
        await loadData();
      } else {
        setModalError(res.error || 'Could not save ceremony details.');
      }
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unexpected error updating ceremony record.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyVerifyLink = async (cert: GraduationCertificateRecord) => {
    try {
      const url = `${window.location.origin}/${tenantSlug}/verify?code=${encodeURIComponent(cert.verification_code)}`;
      await navigator.clipboard.writeText(url);
      setCopiedCertId(cert.id);
      setTimeout(() => {
        setCopiedCertId((curr) => (curr === cert.id ? null : curr));
      }, 2200);
    } catch {
      setFeedback({ type: 'error', message: 'Could not copy verification link to clipboard.' });
    }
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className={printCert ? 'no-print space-y-6' : 'space-y-6'}>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Academic Completion &amp; Graduation
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Manage intermediate cycle completions (such as Primary 6 and JSS 3) separately from terminal formal graduation, multi-department clearances, and certificates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/${tenantSlug}/admin/academics/graduation-rules`} className={BTN_SECONDARY_CLS}>
            <SlidersHorizontal className="w-3.5 h-3.5" /> Configure Policies
          </Link>
          {meta.permissions.canManageAlumni && finalizedNotInAlumni.length > 0 && (
            <button
              type="button"
              disabled={busyId === 'alumni-sync'}
              onClick={() => void handleSyncToAlumni()}
              className={BTN_SECONDARY_CLS}
            >
              <Users className="w-3.5 h-3.5" />
              {busyId === 'alumni-sync'
                ? 'Syncing…'
                : `Sync ${finalizedNotInAlumni.length} to Alumni`}
            </button>
          )}
          <button type="button" onClick={() => void loadData()} disabled={loading} className={BTN_PRIMARY_CLS}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {!hasAnyWritePerm && !loading && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-300 text-xs">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Read-only access: your current role can view graduation records and certificates but cannot modify sessions, clearances, approvals, or certificates.</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Graduation Sessions</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{sessions.length}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Graduation Candidates</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{candidates.length}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Stage Completions</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{completions.length}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Certificates Issued</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{certificates.length}</p>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2 px-4 py-3 rounded-lg border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          <span>{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Workflow Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[hsl(var(--border))] pb-2">
        {[
          { id: 'formal' as ActiveTab, label: 'Formal Graduation', icon: GraduationCap },
          { id: 'completion' as ActiveTab, label: 'Stage Completion', icon: Layers },
          { id: 'ceremonies' as ActiveTab, label: `Ceremony (${ceremonies.length})`, icon: Sparkles },
          { id: 'certificates' as ActiveTab, label: 'Certificate Register', icon: Award },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[hsl(var(--accent))] text-white'
                  : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {/* FORMAL GRADUATION TAB */}
      {tab === 'formal' && (
        <div className="space-y-6">
          {/* Sessions Manager Panel */}
          <div className="glass-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
              <div>
                <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  Graduation Sessions
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Create a formal graduation session, advance its workflow stage, and assess enrolled candidates from live exam results.
                </p>
              </div>
              {meta.permissions.canManageSessions && (
                <button type="button" onClick={openCreateSession} className={BTN_PRIMARY_CLS}>
                  <CalendarPlus className="w-3.5 h-3.5" /> New Session
                </button>
              )}
            </div>

            {sessions.length === 0 ? (
              <p className="text-xs text-[hsl(var(--text-tertiary))] py-4 text-center">
                No graduation sessions created yet. Create a formal graduation policy first, then open a session.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {sessions.map((session) => {
                  const allowedNext = SESSION_STATUS_TRANSITIONS[session.status] || [];
                  const isSelected = selectedSessionId === session.id;
                  return (
                    <div
                      key={session.id}
                      className={`p-4 rounded-xl border space-y-3 transition-colors ${
                        isSelected
                          ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.07)]'
                          : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.35)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedSessionId(isSelected ? '' : session.id)}
                          className="text-left"
                        >
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                            {session.name}
                          </p>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                            Stage: {session.stage_code}
                            {session.graduation_date ? ` · ${session.graduation_date}` : ''}
                            {session.venue ? ` · ${session.venue}` : ''}
                          </p>
                        </button>
                        <StatusBadge value={session.status} />
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {meta.permissions.canManageSessions &&
                          !['finalized', 'completed', 'cancelled'].includes(session.status) && (
                            <button
                              type="button"
                              disabled={busyId === session.id}
                              onClick={() => void handleAssessSession(session)}
                              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
                            >
                              {busyId === session.id ? 'Assessing…' : 'Enroll & Assess'}
                            </button>
                          )}
                        {allowedNext
                          .filter((next) =>
                            next === 'finalized' || next === 'completed'
                              ? meta.permissions.canApproveDecisions
                              : meta.permissions.canManageSessions,
                          )
                          .map((next) => (
                            <button
                              key={next}
                              type="button"
                              disabled={busyId === session.id}
                              onClick={() => void handleTransitionSession(session, next)}
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold capitalize disabled:opacity-50 ${
                                next === 'cancelled'
                                  ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                                  : 'bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]'
                              }`}
                            >
                              → {next}
                            </button>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Candidates + Safeguards */}
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
            <div className="xl:col-span-3 glass-card p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                <div>
                  <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                    Formal Graduation Candidates
                    {selectedSession ? ` — ${selectedSession.name}` : ''}
                  </h2>
                </div>
                {sessions.length > 0 && (
                  <select
                    value={selectedSessionId}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  >
                    <option value="">All graduation sessions</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.status})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedCandidateIds.size > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border border-[hsl(var(--accent)/0.35)] bg-[hsl(var(--accent)/0.08)]">
                  <span className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                    {selectedCandidateIds.size} candidate(s) selected
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {meta.permissions.canVerifyEligibility && (
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => void handleBulkVerify()}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 disabled:opacity-50"
                      >
                        Bulk Verify
                      </button>
                    )}
                    {meta.permissions.canApproveDecisions && (
                      <>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => void handleBulkApproveOrFinalize('approve')}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
                        >
                          Bulk Approve
                        </button>
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => void handleBulkApproveOrFinalize('finalize')}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 disabled:opacity-50"
                        >
                          Bulk Finalize
                        </button>
                      </>
                    )}
                    {meta.permissions.canIssueCertificates && (
                      <button
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => {
                          setModalError(null);
                          setBulkIssueForm({
                            programme_name: selectedSession?.stage_code || 'Senior Secondary Graduation',
                            graduation_date:
                              selectedSession?.graduation_date || new Date().toISOString().split('T')[0],
                            template_key: 'standard_graduation',
                            signatories: [{ name: '', title: 'Principal' }],
                          });
                          setBulkIssueOpen(true);
                        }}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold bg-[hsl(var(--accent)/0.25)] text-[hsl(var(--accent))] hover:opacity-90 disabled:opacity-50"
                      >
                        Bulk Issue Certificates
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => setSelectedCandidateIds(new Set())}
                      className="px-2 py-1 rounded text-[11px] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              {candidates.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <GraduationCap className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
                  <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                    No graduation candidates yet
                  </p>
                  <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
                    Use <strong>Enroll &amp; Assess</strong> on a graduation session to pull live students and evaluate them against the session&apos;s policy rules.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px]">
                    <thead>
                      <tr className="border-b border-[hsl(var(--border))]">
                        <th className="w-10 px-3 py-2.5 text-left">
                          <input
                            type="checkbox"
                            checked={candidates.length > 0 && selectedCandidateIds.size === candidates.length}
                            onChange={toggleSelectAllCandidates}
                            aria-label="Select all candidates"
                          />
                        </th>
                        {['Student', 'Class / Stage', 'Academic', 'Clearance', 'Approval', 'Actions'].map((h) => (
                          <th
                            key={h}
                            className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {candidates.map((c) => {
                        const dualControlEnabled = Boolean(c.policy_snapshot?.dual_control);
                        const selfVerified =
                          dualControlEnabled && meta.actorId && c.verified_by === meta.actorId;
                        return (
                          <tr
                            key={c.id}
                            className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.3)]"
                          >
                            <td className="px-3 py-3">
                              <input
                                type="checkbox"
                                checked={selectedCandidateIds.has(c.id)}
                                onChange={() => toggleCandidateSelect(c.id)}
                                aria-label={`Select ${c.student_name || c.student_id}`}
                              />
                            </td>
                            <td className="px-3 py-3">
                              <div className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                                {c.student_name || c.student_id}
                              </div>
                              <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                                {c.admission_number || 'No admission #'}
                                {alumniSet.has(c.student_id) && (
                                  <span className="ml-2 text-emerald-400">• In Alumni</span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                              {c.class_name || c.stage_code}
                            </td>
                            <td className="px-3 py-3">
                              <StatusBadge value={c.academic_eligibility} />
                              {selfVerified && !c.is_finalized && (
                                <p className="text-[10px] text-amber-400 mt-1 flex items-center gap-1">
                                  <UserCheck className="w-3 h-3" /> Verified by you (dual control)
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <StatusBadge value={c.clearance_summary} />
                            </td>
                            <td className="px-3 py-3">
                              <StatusBadge value={c.is_finalized ? 'finalized' : c.approval_status} />
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDetailCandidate(c)}
                                  className="px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                                >
                                  <Eye className="w-3 h-3 inline mr-1" />
                                  Reasons
                                </button>
                                {!c.is_finalized && (
                                  <>
                                    {meta.permissions.canVerifyEligibility && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setVerifyTarget(c);
                                          setVerifyOutcome('verified');
                                          setVerifyReason(c.override_reason || '');
                                          setModalError(null);
                                        }}
                                        className="px-2.5 py-1 rounded text-[11px] font-semibold bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
                                      >
                                        Verify
                                      </button>
                                    )}
                                    {meta.permissions.canManageClearance && (
                                      <button
                                        type="button"
                                        onClick={() => void openClearanceModal(c)}
                                        className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                                      >
                                        Clearances
                                      </button>
                                    )}
                                    {meta.permissions.canApproveDecisions && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDecisionTarget(c);
                                          setDecisionAction('finalize');
                                          setDecisionReason('');
                                          setModalError(null);
                                        }}
                                        className="px-2.5 py-1 rounded text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25"
                                      >
                                        Decide
                                      </button>
                                    )}
                                  </>
                                )}
                                {c.is_finalized &&
                                  c.approval_status === 'finalized' &&
                                  meta.permissions.canIssueCertificates && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setIssueCertTarget(c);
                                        setIssueCertForm({
                                          programme_name: c.class_name || c.stage_code,
                                          graduation_date:
                                            selectedSession?.graduation_date ||
                                            new Date().toISOString().split('T')[0],
                                          template_key: 'standard_graduation',
                                          signatories: [{ name: '', title: 'Principal' }],
                                        });
                                        setModalError(null);
                                      }}
                                      className="px-2.5 py-1 rounded text-[11px] font-semibold bg-[hsl(var(--accent)/0.2)] text-[hsl(var(--accent))] hover:opacity-90"
                                    >
                                      Issue Certificate
                                    </button>
                                  )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="glass-card p-5 space-y-4 h-fit">
              <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2 pb-2 border-b border-[hsl(var(--border))]">
                <ShieldCheck className="w-4 h-4 text-[hsl(var(--accent))]" /> Lifecycle Safeguards
              </h3>
              <ul className="space-y-2.5 text-xs text-[hsl(var(--text-secondary))]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  Missing or unapproved marks remain marked <strong className="text-[hsl(var(--text-primary))]">Incomplete</strong>.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  Academic eligibility, multi-department clearance, and approval are tracked separately.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  Dual control requires a different approver than the verifier when enabled.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  Finalized graduation preserves the original student record permanently.
                </li>
              </ul>
              <div className="pt-3 border-t border-[hsl(var(--border))] space-y-2">
                <p className="text-[11px] font-semibold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[hsl(var(--accent))]" /> Academic Transcripts
                </p>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                  Transcripts are academic history records and remain separate from formal graduation certificates.
                </p>
                <Link
                  href={`/${tenantSlug}/admin/academics/examinations/transcripts`}
                  className="inline-flex text-[11px] font-semibold text-[hsl(var(--accent))] hover:underline"
                >
                  Open Official Transcripts →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STAGE COMPLETION TAB */}
      {tab === 'completion' && (
        <div className="glass-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
            <div>
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Intermediate Academic Cycle Completions
              </h2>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
                Finalizing Primary 6, JSS 3, or other intermediate stages records completion history while keeping the student active for progression.
              </p>
            </div>
            {meta.permissions.canManageSessions && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setStageRunForm({
                    academic_year_id:
                      meta.academicYears.find((y) => y.is_current)?.id || meta.academicYears[0]?.id || '',
                    class_id: meta.classes[0]?.id || '',
                    policy_id: meta.stagePolicies[0]?.id || '',
                    stage_code: 'JSS3',
                  });
                  setStageRunOpen(true);
                }}
                className={BTN_PRIMARY_CLS}
              >
                <ClipboardCheck className="w-3.5 h-3.5" /> Run Stage Assessment
              </button>
            )}
          </div>
          {completions.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <ClipboardCheck className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
              <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                No stage completion records yet
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Run a stage assessment against an active stage completion policy to populate completion records.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px]">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Student', 'Class / Stage', 'Automated', 'Final Outcome', 'Status', 'Action'].map((h) => (
                      <th
                        key={h}
                        className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {completions.map((item) => (
                    <tr key={item.id} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                      <td className="px-3 py-3 text-sm font-semibold text-[hsl(var(--text-primary))]">
                        {item.student_name || item.student_id}
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                        {item.class_name || item.stage_code}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge value={item.automated_outcome} />
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge value={item.final_outcome} />
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge value={item.is_finalized ? 'finalized' : 'pending'} />
                      </td>
                      <td className="px-3 py-3">
                        {item.is_finalized ? (
                          <span className="text-[11px] text-[hsl(var(--text-tertiary))]">Locked</span>
                        ) : meta.permissions.canApproveDecisions ? (
                          <button
                            type="button"
                            onClick={() => {
                              setStageFinalizeTarget(item);
                              setStageOutcome(item.final_outcome || item.automated_outcome);
                              setStageReason(item.override_reason || '');
                              setModalError(null);
                            }}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                          >
                            Finalize Stage
                          </button>
                        ) : (
                          <span className="text-[11px] text-[hsl(var(--text-tertiary))]">Read-only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CEREMONY TAB */}
      {tab === 'ceremonies' && (
        <div className="glass-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
            <div>
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Graduation Ceremony Attendance &amp; Honours
              </h2>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
                Track ceremony RSVPs, attendance, in-absentia status, and stage awards separately from formal academic graduation approval.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sessions.length > 0 && (
                <select
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                >
                  <option value="">All graduation sessions</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              {meta.permissions.canManageSessions && (
                <button
                  type="button"
                  disabled={!selectedSessionId || busyId === 'ceremony-sync'}
                  onClick={() => void handleSyncCeremonyRoster()}
                  className={BTN_PRIMARY_CLS}
                >
                  <Users className="w-3.5 h-3.5" />
                  {busyId === 'ceremony-sync' ? 'Syncing…' : 'Sync Approved Roster'}
                </button>
              )}
            </div>
          </div>

          {ceremonies.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Sparkles className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
              <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                No ceremony roster entries yet
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
                Select a graduation session above and click <strong>Sync Approved Roster</strong> to invite approved and finalized graduates.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px]">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Graduate', 'Class', 'Academic Approval', 'Ceremony Attendance', 'Award / Honours Notes', 'Actions'].map((h) => (
                      <th
                        key={h}
                        className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ceremonies.map((cer) => (
                    <tr key={cer.id} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                      <td className="px-3 py-3">
                        <div className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                          {cer.student_name || cer.student_id}
                        </div>
                        <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                          {cer.admission_number || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                        {cer.class_name || '—'}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge value={cer.approval_status || 'approved'} />
                      </td>
                      <td className="px-3 py-3">
                        {meta.permissions.canManageSessions ? (
                          <select
                            value={cer.attendance_status}
                            disabled={busyId === cer.id}
                            onChange={(e) =>
                              void handleQuickCeremonyStatus(cer, e.target.value as CeremonyAttendanceStatus)
                            }
                            className="px-2.5 py-1 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                          >
                            <option value="invited">Invited</option>
                            <option value="confirmed">Confirmed RSVP</option>
                            <option value="attended">Attended</option>
                            <option value="absent">Absent</option>
                            <option value="in_absentia">Graduated In Absentia</option>
                          </select>
                        ) : (
                          <StatusBadge value={cer.attendance_status} />
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))] max-w-[240px]">
                        {cer.award_notes || <span className="text-[hsl(var(--text-tertiary))]">No award note</span>}
                      </td>
                      <td className="px-3 py-3">
                        {meta.permissions.canManageSessions && (
                          <button
                            type="button"
                            onClick={() => {
                              setCeremonyEditTarget(cer);
                              setCeremonyForm({
                                attendance_status: cer.attendance_status,
                                award_notes: cer.award_notes || '',
                              });
                              setModalError(null);
                            }}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                          >
                            Edit Award / Status
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CERTIFICATES TAB */}
      {tab === 'certificates' && (
        <div className="space-y-6">
          {/* Verification Lookup Bar */}
          <div className="glass-card p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
              Certificate Verification Lookup
            </h2>
            <form onSubmit={(e) => void handleLookupCert(e)} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
                <input
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  placeholder="Enter certificate number (CERT-…) or verification code"
                  className="w-full pl-8 pr-3 py-2 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                />
              </div>
              <button type="submit" className={BTN_PRIMARY_CLS}>
                Verify Code
              </button>
            </form>
            {lookupResult?.searched && (
              <div
                className={`px-3.5 py-2.5 rounded-lg border text-xs ${
                  lookupResult.found && lookupResult.certificate?.status !== 'revoked'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                }`}
              >
                {lookupResult.error ? (
                  lookupResult.error
                ) : !lookupResult.found || !lookupResult.certificate ? (
                  'No certificate matched that number or verification code.'
                ) : lookupResult.certificate.status === 'revoked' ? (
                  `REVOKED — ${lookupResult.certificate.certificate_number} (${lookupResult.certificate.student_name || 'Graduate'}). Reason: ${lookupResult.certificate.revocation_reason || 'None recorded.'}`
                ) : (
                  `VALID (${lookupResult.certificate.status.toUpperCase()}) — ${lookupResult.certificate.certificate_number} issued to ${lookupResult.certificate.student_name || 'Graduate'} for ${lookupResult.certificate.programme_name} (${lookupResult.certificate.graduation_date}).`
                )}
              </div>
            )}
          </div>

          <div className="glass-card p-5 space-y-4">
            <div className="pb-3 border-b border-[hsl(var(--border))]">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Official Certificate Register
              </h2>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
                Certificates are issued strictly after formal graduation is finalized and each carries a unique cryptographically generated verification code.
              </p>
            </div>
            {certificates.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Award className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
                <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                  No certificates issued yet
                </p>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Finalize a formal graduation candidate to enable official certificate issuance.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px]">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))]">
                      {['Certificate #', 'Graduate', 'Programme', 'Graduation Date', 'Verification Code', 'Status', 'Actions'].map((h) => (
                        <th
                          key={h}
                          className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {certificates.map((cert) => (
                      <tr key={cert.id} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                        <td className="px-3 py-3 text-sm font-semibold text-[hsl(var(--text-primary))]">
                          {cert.certificate_number}
                        </td>
                        <td className="px-3 py-3 text-xs text-[hsl(var(--text-primary))]">
                          {cert.student_name || '—'}
                        </td>
                        <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                          {cert.programme_name}
                        </td>
                        <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                          {cert.graduation_date}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-[hsl(var(--accent))]">
                          {cert.verification_code}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge value={cert.status} />
                          {cert.revocation_reason && (
                            <p className="text-[10px] text-rose-400 mt-1 max-w-[180px] truncate" title={cert.revocation_reason}>
                              {cert.revocation_reason}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPrintCert(cert)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                            >
                              <Printer className="w-3 h-3" /> Print
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyVerifyLink(cert)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                            >
                              {copiedCertId === cert.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" /> Verify Link
                                </>
                              )}
                            </button>
                            {meta.permissions.canIssueCertificates && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCertActionTarget({ cert, mode: 'reissue' });
                                    setCertActionReason('');
                                    setModalError(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
                                >
                                  <RotateCcw className="w-3 h-3" /> Reissue
                                </button>
                                {cert.status !== 'revoked' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCertActionTarget({ cert, mode: 'revoke' });
                                      setCertActionReason('');
                                      setModalError(null);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                                  >
                                    <Ban className="w-3 h-3" /> Revoke
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE SESSION MODAL */}
      {sessionModalOpen && (
        <ModalShell
          title="Create Graduation Session"
          subtitle="Link a formal graduation policy, academic year, and eligible graduating classes."
          onClose={() => setSessionModalOpen(false)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleCreateSession(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Session Name *</label>
              <input
                required
                value={sessionForm.name}
                onChange={(e) => setSessionForm({ ...sessionForm, name: e.target.value })}
                placeholder="e.g., Class of 2026 Formal Graduation"
                className={INPUT_CLS}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Academic Year *</label>
                <select
                  required
                  value={sessionForm.academic_year_id}
                  onChange={(e) => setSessionForm({ ...sessionForm, academic_year_id: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Select year…</option>
                  {meta.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Formal Graduation Policy *</label>
                <select
                  required
                  value={sessionForm.policy_id}
                  onChange={(e) => setSessionForm({ ...sessionForm, policy_id: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Select policy…</option>
                  {meta.formalPolicies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (v{p.version})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Stage Code *</label>
                <input
                  required
                  value={sessionForm.stage_code}
                  onChange={(e) => setSessionForm({ ...sessionForm, stage_code: e.target.value })}
                  placeholder="SSS3"
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Ceremony Date</label>
                <input
                  type="date"
                  value={sessionForm.graduation_date}
                  onChange={(e) => setSessionForm({ ...sessionForm, graduation_date: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Venue (optional)</label>
              <input
                value={sessionForm.venue}
                onChange={(e) => setSessionForm({ ...sessionForm, venue: e.target.value })}
                placeholder="Main Assembly Hall"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Eligible Graduating Classes</label>
              <div className="max-h-36 overflow-y-auto grid grid-cols-2 gap-1.5 p-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                {meta.classes.map((cls) => {
                  const checked = sessionForm.eligible_class_ids.includes(cls.id);
                  return (
                    <label key={cls.id} className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSessionForm((prev) => ({
                            ...prev,
                            eligible_class_ids: checked
                              ? prev.eligible_class_ids.filter((id) => id !== cls.id)
                              : [...prev.eligible_class_ids, cls.id],
                          }))
                        }
                      />
                      {cls.name}
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setSessionModalOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Creating…' : 'Create Session'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* CANCEL SESSION MODAL */}
      {cancelTarget && (
        <ModalShell
          title={`Cancel Session — ${cancelTarget.name}`}
          subtitle="Provide a reason for cancelling this graduation session."
          onClose={() => setCancelTarget(null)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleConfirmCancelSession(e)} className="space-y-3">
            <textarea
              rows={3}
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation…"
              className={INPUT_CLS}
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setCancelTarget(null)} className={BTN_SECONDARY_CLS}>
                Keep Session
              </button>
              <button
                type="submit"
                disabled={saving || !cancelReason.trim()}
                className="px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-50"
              >
                {saving ? 'Cancelling…' : 'Cancel Session'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* CANDIDATE DETAILS / REASONS MODAL */}
      {detailCandidate && (
        <ModalShell
          title={detailCandidate.student_name || 'Candidate Assessment'}
          subtitle={`${detailCandidate.class_name || detailCandidate.stage_code} · Eligibility snapshot`}
          onClose={() => setDetailCandidate(null)}
        >
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <StatusBadge value={detailCandidate.academic_eligibility} />
              <StatusBadge value={detailCandidate.clearance_summary} />
              <StatusBadge value={detailCandidate.is_finalized ? 'finalized' : detailCandidate.approval_status} />
            </div>
            <div>
              <p className="font-semibold text-[hsl(var(--text-primary))] mb-1">Assessment Reasons</p>
              {Array.isArray(detailCandidate.eligibility_reasons) && detailCandidate.eligibility_reasons.length > 0 ? (
                <ul className="list-disc pl-4 space-y-1 text-[hsl(var(--text-secondary))]">
                  {detailCandidate.eligibility_reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[hsl(var(--text-tertiary))]">No assessment reasons recorded.</p>
              )}
            </div>
            {detailCandidate.override_reason && (
              <div className="p-3 rounded-lg bg-violet-500/10 border border-violet-500/20 text-violet-200">
                <p className="font-semibold mb-0.5">Override / Decision Note</p>
                <p>{detailCandidate.override_reason}</p>
              </div>
            )}
          </div>
        </ModalShell>
      )}

      {/* VERIFY / EXCEPTION / DEFER MODAL */}
      {verifyTarget && (
        <ModalShell
          title={`Verify Eligibility — ${verifyTarget.student_name || 'Student'}`}
          subtitle="Never alters source examination marks."
          onClose={() => setVerifyTarget(null)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleConfirmVerify(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Verification Outcome</label>
              <select
                value={verifyOutcome}
                onChange={(e) => setVerifyOutcome(e.target.value as 'verified' | 'exception_recommended' | 'deferred')}
                className={INPUT_CLS}
              >
                <option value="verified">Verify Automated Eligibility</option>
                <option value="exception_recommended">Recommend Exception (reason required)</option>
                <option value="deferred">Defer Verification</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>
                Notes / Justification {verifyOutcome === 'exception_recommended' ? '*' : '(optional)'}
              </label>
              <textarea
                rows={3}
                required={verifyOutcome === 'exception_recommended'}
                value={verifyReason}
                onChange={(e) => setVerifyReason(e.target.value)}
                placeholder="Document any verification observations or exception justification…"
                className={INPUT_CLS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setVerifyTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : 'Save Verification'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* MULTI-DEPARTMENT CLEARANCE MODAL */}
      {clearanceTarget && (
        <ModalShell
          title={`Clearances — ${clearanceTarget.student_name || 'Student'}`}
          subtitle="Track financial, library, laboratory, administrative, and custom clearances independently."
          maxWidth="max-w-2xl"
          onClose={() => setClearanceTarget(null)}
          error={modalError}
        >
          {clearanceLoading ? (
            <p className="text-xs text-[hsl(var(--text-tertiary))] py-6 text-center">Loading clearances…</p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                {DEFAULT_CLEARANCE_ITEMS.map((preset) => {
                  const existing = clearanceRows.find(
                    (r) => r.category === preset.category && r.label === preset.label,
                  );
                  return (
                    <div
                      key={`${preset.category}-${preset.label}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.35)]"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">{preset.label}</p>
                        <p className="text-[10px] text-[hsl(var(--text-tertiary))] capitalize">
                          {preset.category} · Current: {existing?.status || 'pending'}
                          {existing?.notes ? ` — ${existing.notes}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {(['cleared', 'pending', 'hold', 'waived'] as ClearanceStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              void handleSaveClearanceItem({
                                category: preset.category,
                                label: preset.label,
                                status: st,
                                notes: existing?.notes || undefined,
                              })
                            }
                            className={`px-2 py-1 rounded text-[10px] font-semibold capitalize border transition-colors ${
                              existing?.status === st
                                ? 'bg-[hsl(var(--accent))] text-white border-transparent'
                                : 'border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {clearanceRows
                  .filter(
                    (r) =>
                      !DEFAULT_CLEARANCE_ITEMS.some(
                        (p) => p.category === r.category && p.label === r.label,
                      ),
                  )
                  .map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.25)]"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">{r.label}</p>
                        <p className="text-[10px] text-[hsl(var(--text-tertiary))] capitalize">
                          {r.category} {r.notes ? `— ${r.notes}` : ''}
                        </p>
                      </div>
                      <StatusBadge value={r.status} />
                    </div>
                  ))}
              </div>

              <div className="pt-3 border-t border-[hsl(var(--border))] space-y-2.5">
                <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">
                  Add / Update Custom Clearance or Note
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={customClearance.category}
                    onChange={(e) =>
                      setCustomClearance({ ...customClearance, category: e.target.value as ClearanceCategory })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="custom">Custom</option>
                    <option value="financial">Financial</option>
                    <option value="library">Library</option>
                    <option value="laboratory">Laboratory</option>
                    <option value="administrative">Administrative</option>
                  </select>
                  <input
                    value={customClearance.label}
                    onChange={(e) => setCustomClearance({ ...customClearance, label: e.target.value })}
                    placeholder="e.g., Hostel Key Return"
                    className={INPUT_CLS}
                  />
                  <select
                    value={customClearance.status}
                    onChange={(e) =>
                      setCustomClearance({ ...customClearance, status: e.target.value as ClearanceStatus })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="cleared">Cleared</option>
                    <option value="pending">Pending</option>
                    <option value="hold">Hold</option>
                    <option value="waived">Waived</option>
                  </select>
                </div>
                <input
                  value={customClearance.notes}
                  onChange={(e) => setCustomClearance({ ...customClearance, notes: e.target.value })}
                  placeholder="Optional clearance note…"
                  className={INPUT_CLS}
                />
                <button
                  type="button"
                  disabled={saving || !customClearance.label.trim()}
                  onClick={() => void handleSaveClearanceItem(customClearance)}
                  className={BTN_PRIMARY_CLS}
                >
                  Save Clearance Item
                </button>
              </div>
            </div>
          )}
        </ModalShell>
      )}

      {/* APPROVAL / FINALIZE / REJECT / DEFER MODAL */}
      {decisionTarget && (
        <ModalShell
          title={`Approval Decision — ${decisionTarget.student_name || 'Student'}`}
          subtitle="Finalizing locks the graduation record and updates lifecycle status permanently."
          onClose={() => setDecisionTarget(null)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleConfirmDecision(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Decision Action</label>
              <select
                value={decisionAction}
                onChange={(e) =>
                  setDecisionAction(e.target.value as 'approve' | 'defer' | 'reject' | 'finalize')
                }
                className={INPUT_CLS}
              >
                <option value="approve">Approve (not yet locked)</option>
                <option value="finalize">Finalize Formal Graduation (permanent)</option>
                <option value="defer">Defer Decision (reason required)</option>
                <option value="reject">Reject Candidate (reason required)</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>
                Reason / Approval Note{' '}
                {decisionAction === 'reject' || decisionAction === 'defer' ? '*' : '(optional)'}
              </label>
              <textarea
                rows={3}
                required={decisionAction === 'reject' || decisionAction === 'defer'}
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
                placeholder="Record decision rationale…"
                className={INPUT_CLS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setDecisionTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Submitting…' : 'Confirm Decision'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* ISSUE CERTIFICATE MODAL */}
      {issueCertTarget && (
        <ModalShell
          title={`Issue Official Certificate — ${issueCertTarget.student_name || 'Graduate'}`}
          onClose={() => setIssueCertTarget(null)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleConfirmIssueCert(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Programme / Award Name *</label>
              <input
                required
                value={issueCertForm.programme_name}
                onChange={(e) => setIssueCertForm({ ...issueCertForm, programme_name: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Graduation Date *</label>
                <input
                  type="date"
                  required
                  value={issueCertForm.graduation_date}
                  onChange={(e) => setIssueCertForm({ ...issueCertForm, graduation_date: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Template</label>
                <select
                  value={issueCertForm.template_key}
                  onChange={(e) => setIssueCertForm({ ...issueCertForm, template_key: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="standard_graduation">Standard Graduation</option>
                  <option value="honours_graduation">Honours Distinction</option>
                  <option value="completion_diploma">Completion Diploma</option>
                </select>
              </div>
            </div>
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className={LABEL_CLS}>Authorized Signatories (optional)</label>
                <button
                  type="button"
                  onClick={() =>
                    setIssueCertForm({
                      ...issueCertForm,
                      signatories: [...issueCertForm.signatories, { name: '', title: '' }],
                    })
                  }
                  className="text-[11px] font-semibold text-[hsl(var(--accent))] hover:underline"
                >
                  + Add Signatory
                </button>
              </div>
              {issueCertForm.signatories.map((sig, idx) => {
                const matchedRole = inferOfficerSignatureRole(sig.title);
                const matchedSig = officerSignatures.find(
                  (s) =>
                    s.isActive &&
                    ((matchedRole && s.roleDesignation === matchedRole) ||
                      (sig.name.trim() && s.officerName.toLowerCase() === sig.name.trim().toLowerCase())),
                );
                const sigImageUrl = sanitizeSignatureDataUrl(matchedSig?.signatureDataUrl);
                return (
                  <div key={idx} className="space-y-1">
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
                      <input
                        value={sig.name}
                        onChange={(e) => {
                          const next = [...issueCertForm.signatories];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setIssueCertForm({ ...issueCertForm, signatories: next });
                        }}
                        placeholder="Signer full name"
                        className={INPUT_CLS}
                      />
                      <input
                        value={sig.title}
                        onChange={(e) => {
                          const next = [...issueCertForm.signatories];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setIssueCertForm({ ...issueCertForm, signatories: next });
                        }}
                        placeholder="Role / Title (e.g., Principal)"
                        className={INPUT_CLS}
                      />
                      {issueCertForm.signatories.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setIssueCertForm({
                              ...issueCertForm,
                              signatories: issueCertForm.signatories.filter((_, i) => i !== idx),
                            })
                          }
                          aria-label="Remove signatory"
                          className="p-1.5 text-[hsl(var(--text-tertiary))] hover:text-rose-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {sigImageUrl && (
                      <div className="inline-flex items-center gap-2 rounded-lg bg-white border border-slate-200 px-2 py-1">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={sigImageUrl} alt={`${sig.title || 'Officer'} signature`} className="h-5 max-w-[100px] object-contain" />
                        <span className="text-[10px] font-semibold text-emerald-700">Saved signature matched</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setIssueCertTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Issuing…' : 'Issue Certificate'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* RUN STAGE COMPLETION ASSESSMENT MODAL */}
      {stageRunOpen && (
        <ModalShell
          title="Run Intermediate Stage Assessment"
          subtitle="Evaluates enrolled students against a stage completion policy without marking them graduated."
          onClose={() => setStageRunOpen(false)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleRunStageAssessment(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Academic Year *</label>
                <select
                  required
                  value={stageRunForm.academic_year_id}
                  onChange={(e) => setStageRunForm({ ...stageRunForm, academic_year_id: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Select year…</option>
                  {meta.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Class *</label>
                <select
                  required
                  value={stageRunForm.class_id}
                  onChange={(e) => setStageRunForm({ ...stageRunForm, class_id: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Select class…</option>
                  {meta.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Stage Completion Policy *</label>
                <select
                  required
                  value={stageRunForm.policy_id}
                  onChange={(e) => setStageRunForm({ ...stageRunForm, policy_id: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">Select policy…</option>
                  {meta.stagePolicies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (v{p.version})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Stage Code *</label>
                <input
                  required
                  value={stageRunForm.stage_code}
                  onChange={(e) => setStageRunForm({ ...stageRunForm, stage_code: e.target.value })}
                  placeholder="e.g., P6, JSS3"
                  className={INPUT_CLS}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setStageRunOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Assessing…' : 'Run Assessment'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* FINALIZE STAGE COMPLETION MODAL */}
      {stageFinalizeTarget && (
        <ModalShell
          title={`Finalize Stage — ${stageFinalizeTarget.student_name || 'Student'}`}
          subtitle="Finalizing locks this stage outcome while keeping the student active."
          onClose={() => setStageFinalizeTarget(null)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleConfirmStageFinalize(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Final Outcome</label>
              <select
                value={stageOutcome}
                onChange={(e) => setStageOutcome(e.target.value as CompletionOutcome)}
                className={INPUT_CLS}
              >
                <option value="completed">Completed</option>
                <option value="incomplete">Incomplete</option>
                <option value="repeating">Repeating</option>
                <option value="deferred">Deferred</option>
                <option value="withdrawn">Withdrawn</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Notes / Override Reason (optional)</label>
              <textarea
                rows={2}
                value={stageReason}
                onChange={(e) => setStageReason(e.target.value)}
                className={INPUT_CLS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setStageFinalizeTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Finalizing…' : 'Finalize Stage'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* CERTIFICATE REISSUE / REVOKE MODAL */}
      {certActionTarget && (
        <ModalShell
          title={`${certActionTarget.mode === 'revoke' ? 'Revoke' : 'Reissue'} Certificate — ${certActionTarget.cert.certificate_number}`}
          subtitle={
            certActionTarget.mode === 'revoke'
              ? 'Marks this certificate invalid in verification lookups.'
              : 'Supersedes the old certificate and issues a fresh verification code.'
          }
          onClose={() => setCertActionTarget(null)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleConfirmCertAction(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Reason *</label>
              <textarea
                rows={3}
                required
                value={certActionReason}
                onChange={(e) => setCertActionReason(e.target.value)}
                placeholder={
                  certActionTarget.mode === 'revoke'
                    ? 'e.g., Issued with incorrect graduation date'
                    : 'e.g., Name spelling correction requested'
                }
                className={INPUT_CLS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setCertActionTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !certActionReason.trim()}
                className={
                  certActionTarget.mode === 'revoke'
                    ? 'px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 disabled:opacity-50'
                    : BTN_PRIMARY_CLS
                }
              >
                {saving
                  ? 'Saving…'
                  : certActionTarget.mode === 'revoke'
                    ? 'Confirm Revocation'
                    : 'Reissue Certificate'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      </div>

      {/* BULK ISSUE CERTIFICATES MODAL */}
      {bulkIssueOpen && (
        <ModalShell
          title={`Bulk Issue Certificates (${selectedCandidateIds.size} selected)`}
          subtitle="Only finalized graduates without an existing active certificate will receive a new certificate."
          onClose={() => setBulkIssueOpen(false)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleConfirmBulkIssue(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Programme / Award Name *</label>
              <input
                required
                value={bulkIssueForm.programme_name}
                onChange={(e) => setBulkIssueForm({ ...bulkIssueForm, programme_name: e.target.value })}
                placeholder="e.g., Senior Secondary Certificate"
                className={INPUT_CLS}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLS}>Graduation Date *</label>
                <input
                  type="date"
                  required
                  value={bulkIssueForm.graduation_date}
                  onChange={(e) => setBulkIssueForm({ ...bulkIssueForm, graduation_date: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className={LABEL_CLS}>Template</label>
                <select
                  value={bulkIssueForm.template_key}
                  onChange={(e) => setBulkIssueForm({ ...bulkIssueForm, template_key: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="standard_graduation">Standard Graduation</option>
                  <option value="honours_graduation">Honours Distinction</option>
                  <option value="completion_diploma">Completion Diploma</option>
                </select>
              </div>
            </div>
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className={LABEL_CLS}>Authorized Signatories (optional)</label>
                <button
                  type="button"
                  onClick={() =>
                    setBulkIssueForm({
                      ...bulkIssueForm,
                      signatories: [...bulkIssueForm.signatories, { name: '', title: '' }],
                    })
                  }
                  className="text-[11px] font-semibold text-[hsl(var(--accent))] hover:underline"
                >
                  + Add Signatory
                </button>
              </div>
              {bulkIssueForm.signatories.map((sig, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
                  <input
                    value={sig.name}
                    onChange={(e) => {
                      const next = [...bulkIssueForm.signatories];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setBulkIssueForm({ ...bulkIssueForm, signatories: next });
                    }}
                    placeholder="Signer full name"
                    className={INPUT_CLS}
                  />
                  <input
                    value={sig.title}
                    onChange={(e) => {
                      const next = [...bulkIssueForm.signatories];
                      next[idx] = { ...next[idx], title: e.target.value };
                      setBulkIssueForm({ ...bulkIssueForm, signatories: next });
                    }}
                    placeholder="Role / Title (e.g., Principal)"
                    className={INPUT_CLS}
                  />
                  {bulkIssueForm.signatories.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setBulkIssueForm({
                          ...bulkIssueForm,
                          signatories: bulkIssueForm.signatories.filter((_, i) => i !== idx),
                        })
                      }
                      aria-label="Remove signatory"
                      className="p-1.5 text-[hsl(var(--text-tertiary))] hover:text-rose-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setBulkIssueOpen(false)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Issuing…' : 'Issue Selected Certificates'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* CEREMONY ATTENDANCE & AWARD NOTE MODAL */}
      {ceremonyEditTarget && (
        <ModalShell
          title={`Ceremony Record — ${ceremonyEditTarget.student_name || 'Graduate'}`}
          subtitle="Ceremony participation never changes academic graduation status."
          onClose={() => setCeremonyEditTarget(null)}
          error={modalError}
        >
          <form onSubmit={(e) => void handleSaveCeremonyModal(e)} className="space-y-3">
            <div>
              <label className={LABEL_CLS}>Attendance Status</label>
              <select
                value={ceremonyForm.attendance_status}
                onChange={(e) =>
                  setCeremonyForm({
                    ...ceremonyForm,
                    attendance_status: e.target.value as CeremonyAttendanceStatus,
                  })
                }
                className={INPUT_CLS}
              >
                <option value="invited">Invited</option>
                <option value="confirmed">Confirmed RSVP</option>
                <option value="attended">Attended</option>
                <option value="absent">Absent</option>
                <option value="in_absentia">Graduated In Absentia</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Award / Honours Citation (optional)</label>
              <textarea
                rows={3}
                value={ceremonyForm.award_notes}
                onChange={(e) => setCeremonyForm({ ...ceremonyForm, award_notes: e.target.value })}
                placeholder="e.g., Valedictorian, Best in Mathematics"
                className={INPUT_CLS}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setCeremonyEditTarget(null)} className={BTN_SECONDARY_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY_CLS}>
                {saving ? 'Saving…' : 'Save Ceremony Record'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* IN-APP PRINTABLE CERTIFICATE PREVIEW */}
      {printCert && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-2 sm:p-4"
          onClick={() => setPrintCert(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="glass-card w-full max-w-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print flex items-start justify-between gap-3 px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
              <div>
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                  Certificate Preview — {printCert.certificate_number}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPrintCert(null)}
                aria-label="Close modal"
                className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="printable-certificate border-2 border-[hsl(var(--accent)/0.5)] rounded-xl p-8 text-center space-y-4 bg-[hsl(var(--bg-primary))]">
                <Award className="w-10 h-10 mx-auto text-[hsl(var(--accent))]" />
                <p className="text-[11px] uppercase tracking-[0.25em] text-[hsl(var(--text-tertiary))]">
                  Official Certificate of Graduation
                </p>
                <h4 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
                  {printCert.student_name || 'Graduate'}
                </h4>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  has fulfilled all academic and institutional requirements for
                </p>
                <p className="text-lg font-semibold text-[hsl(var(--accent))]">
                  {printCert.programme_name}
                </p>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Awarded on {printCert.graduation_date}
                </p>
                <div className="pt-4 border-t border-[hsl(var(--border))] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[hsl(var(--text-tertiary))]">
                  <span>Certificate #: {printCert.certificate_number}</span>
                  <span className="font-mono">Verify: {printCert.verification_code}</span>
                  <StatusBadge value={printCert.status} />
                </div>
                {Array.isArray(printCert.signatories) && printCert.signatories.length > 0 && (
                  <div className="pt-5 border-t border-[hsl(var(--border))] grid grid-cols-1 sm:grid-cols-2 gap-6 text-center">
                    {printCert.signatories.map((sig, idx) => (
                      <div key={`${sig.name}-${idx}`} className="pt-3">
                        <div className="border-t border-[hsl(var(--text-tertiary))] w-40 mx-auto pt-1">
                          <p className="text-xs font-semibold text-[hsl(var(--text-primary))]">{sig.name}</p>
                          <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{sig.title}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="no-print flex justify-end gap-2">
                <button type="button" onClick={() => setPrintCert(null)} className={BTN_SECONDARY_CLS}>
                  Close
                </button>
                <button type="button" onClick={() => window.print()} className={BTN_PRIMARY_CLS}>
                  <Printer className="w-3.5 h-3.5" /> Print Certificate
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}