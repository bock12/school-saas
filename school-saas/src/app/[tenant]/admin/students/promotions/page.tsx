'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  GraduationCap,
  History,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  TrendingUp,
  Undo2,
  X,
} from 'lucide-react';
import {
  executePromotionRun,
  getPromotionRunDetails,
  getPromotionWorkspace,
  reversePromotionRun,
  type PromotionCandidateRow,
  type PromotionRunDetailRow,
  type PromotionRunSummary,
  type PromotionWorkspaceData,
} from '@/lib/actions/promotions';
import {
  csvEscapeCell,
  DEFAULT_PROMOTION_RULES,
  evaluatePromotionCandidate,
  validatePromotionDecisionOverride,
  type LetterGrade,
  type PromotionDecisionAction,
  type PromotionEvaluation,
  type PromotionOutcome,
  type PromotionRulesConfig,
  type PromotionThresholdMode,
} from '@/lib/promotions/evaluator';

type ActiveTab = 'evaluate' | 'history';
type OutcomeFilter = 'all' | PromotionOutcome;

interface ManualOverrideState {
  action: PromotionDecisionAction;
  reason: string;
}

const OUTCOME_BADGE: Record<PromotionOutcome, { label: string; cls: string; icon: typeof CheckCircle2 }> = {
  promote: {
    label: 'Promote',
    cls: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25',
    icon: CheckCircle2,
  },
  repeat: {
    label: 'Repeat',
    cls: 'bg-amber-500/15 text-amber-400 border border-amber-500/25',
    icon: RotateCcw,
  },
  hold_incomplete: {
    label: 'Incomplete / Hold',
    cls: 'bg-rose-500/15 text-rose-400 border border-rose-500/25',
    icon: AlertTriangle,
  },
  defer: {
    label: 'Defer',
    cls: 'bg-violet-500/15 text-violet-300 border border-violet-500/25',
    icon: Clock,
  },
};

const ACTION_BADGE: Record<PromotionDecisionAction, { label: string; cls: string }> = {
  promote: { label: 'Promote', cls: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25' },
  repeat: { label: 'Repeat', cls: 'bg-amber-500/15 text-amber-400 border border-amber-500/25' },
  defer: { label: 'Defer', cls: 'bg-violet-500/15 text-violet-300 border border-violet-500/25' },
};

const INPUT_CLS =
  'w-full px-3 py-2 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]';
const LABEL_CLS = 'block text-[11px] font-medium text-[hsl(var(--text-tertiary))] mb-1';
const BTN_SECONDARY_CLS =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors disabled:opacity-50';
const BTN_PRIMARY_CLS =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50';

function triggerCsvDownload(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function PromotionsPage() {
  const params = useParams();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [tab, setTab] = useState<ActiveTab>('evaluate');
  const [workspace, setWorkspace] = useState<PromotionWorkspaceData>({
    academicYears: [],
    classes: [],
    sections: [],
    policies: [],
    stageConfigs: [],
    candidates: [],
    runs: [],
    permissions: { canManage: false, canManagePolicies: false },
    migrationNotice: null,
  });

  const [sourceYearId, setSourceYearId] = useState('');
  const [sourceClassId, setSourceClassId] = useState('');
  const [sourceSectionId, setSourceSectionId] = useState('');
  const [targetYearId, setTargetYearId] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [selectedPolicyId, setSelectedPolicyId] = useState('');

  const [rules, setRules] = useState<PromotionRulesConfig>(DEFAULT_PROMOTION_RULES);
  const [compulsoryInput, setCompulsoryInput] = useState(DEFAULT_PROMOTION_RULES.compulsorySubjects.join(', '));
  const [showRulePanel, setShowRulePanel] = useState(true);

  const [search, setSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [overrides, setOverrides] = useState<Record<string, ManualOverrideState>>({});

  const [loading, setLoading] = useState(true);
  const [executing, setExecuting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [detailTarget, setDetailTarget] = useState<{
    row: PromotionCandidateRow;
    evaluation: PromotionEvaluation;
  } | null>(null);
  const [overrideTarget, setOverrideTarget] = useState<{
    row: PromotionCandidateRow;
    evaluation: PromotionEvaluation;
  } | null>(null);
  const [overrideDraft, setOverrideDraft] = useState<ManualOverrideState>({ action: 'promote', reason: '' });
  const [overrideError, setOverrideError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const [runDetailTarget, setRunDetailTarget] = useState<PromotionRunSummary | null>(null);
  const [runDetailRows, setRunDetailRows] = useState<PromotionRunDetailRow[]>([]);
  const [runDetailLoading, setRunDetailLoading] = useState(false);
  const [runDetailError, setRunDetailError] = useState<string | null>(null);

  const [reverseTarget, setReverseTarget] = useState<PromotionRunSummary | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);

  const loadWorkspace = useCallback(
    async (opts?: { yearId?: string; classId?: string; sectionId?: string }) => {
      if (!tenantSlug) return;
      setLoading(true);
      const res = await getPromotionWorkspace(tenantSlug, {
        sourceYearId: opts?.yearId ?? (sourceYearId || undefined),
        sourceClassId: opts?.classId ?? (sourceClassId || undefined),
        sourceSectionId: opts?.sectionId ?? (sourceSectionId || undefined),
      });

      if (res.success) {
        setWorkspace(res.data);

        // Initialize default selectors on first load
        const yrs = res.data.academicYears;
        const cls = res.data.classes;
        if (!opts?.yearId && !sourceYearId && yrs.length > 0) {
          const currentYr = yrs.find((y) => y.is_current) || yrs[0];
          setSourceYearId(currentYr.id);
          const nextYr = yrs.find((y) => y.id !== currentYr.id) || currentYr;
          setTargetYearId((prev) => prev || nextYr.id);
        }
        if (!opts?.classId && !sourceClassId && cls.length > 0) {
          const firstClass = cls[0];
          setSourceClassId(firstClass.id);
          const mappedStage = res.data.stageConfigs.find((sc) => sc.class_id === firstClass.id);
          const suggestedClassId =
            mappedStage && !mappedStage.is_terminal && mappedStage.next_class_id
              ? mappedStage.next_class_id
              : (cls[1] || cls[0]).id;
          setTargetClassId((prev) => prev || suggestedClassId);
        }

        // Apply latest active promotion policy automatically if none chosen yet
        if (!selectedPolicyId && res.data.policies.length > 0) {
          const pol = res.data.policies[0];
          setSelectedPolicyId(pol.id);
          const rp = pol.rule_payload;
          const comp = rp.compulsorySubjects || [];
          setRules((prev) => ({
            ...prev,
            thresholdMode: rp.thresholdMode === 'gpa' || rp.thresholdMode === 'combined' ? rp.thresholdMode : 'percentage',
            minPercentage: rp.minPercentage ?? prev.minPercentage,
            minGpa: rp.minGpa ?? prev.minGpa,
            minAttendance: rp.minAttendance ?? prev.minAttendance,
            maxFailedSubjects: rp.maxFailedSubjects ?? prev.maxFailedSubjects,
            compulsorySubjects: comp,
            requireFeeClearance: Boolean(rp.requireFeeClearance),
            blockOnMalpracticeHold: rp.blockOnMalpracticeHold !== false,
          }));
          setCompulsoryInput(comp.join(', '));
        }

        setSelectedIds(new Set());
        setOverrides({});
      } else {
        setFeedback({ type: 'error', message: res.error || 'Could not load promotion workspace.' });
      }
      setLoading(false);
    },
    [tenantSlug, sourceYearId, sourceClassId, sourceSectionId, selectedPolicyId],
  );

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadWorkspace();
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantSlug]);

  const handleApplyPolicy = (policyId: string) => {
    setSelectedPolicyId(policyId);
    const pol = workspace.policies.find((p) => p.id === policyId);
    if (!pol) return;
    const rp = pol.rule_payload;
    const comp = rp.compulsorySubjects || [];
    setRules((prev) => ({
      ...prev,
      thresholdMode: rp.thresholdMode === 'gpa' || rp.thresholdMode === 'combined' ? rp.thresholdMode : 'percentage',
      minPercentage: rp.minPercentage ?? prev.minPercentage,
      minGpa: rp.minGpa ?? prev.minGpa,
      minAttendance: rp.minAttendance ?? prev.minAttendance,
      maxFailedSubjects: rp.maxFailedSubjects ?? prev.maxFailedSubjects,
      compulsorySubjects: comp,
      requireFeeClearance: Boolean(rp.requireFeeClearance),
      blockOnMalpracticeHold: rp.blockOnMalpracticeHold !== false,
    }));
    setCompulsoryInput(comp.join(', '));
  };

  const sourceSections = useMemo(
    () => workspace.sections.filter((s) => s.class_id === sourceClassId),
    [workspace.sections, sourceClassId],
  );
  const targetSections = useMemo(
    () => workspace.sections.filter((s) => s.class_id === targetClassId),
    [workspace.sections, targetClassId],
  );
  const currentStageConfig = useMemo(
    () => workspace.stageConfigs.find((sc) => sc.class_id === sourceClassId) || null,
    [workspace.stageConfigs, sourceClassId],
  );

  const evaluatedRows = useMemo(() => {
    return workspace.candidates.map((row) => {
      const evaluation = evaluatePromotionCandidate(row.metrics, rules);
      const override = overrides[row.studentId] || null;
      const effectiveAction: PromotionDecisionAction | null =
        override?.action ||
        (evaluation.outcome === 'promote'
          ? 'promote'
          : evaluation.outcome === 'repeat'
            ? 'repeat'
            : evaluation.outcome === 'defer'
              ? 'defer'
              : null);
      return { row, evaluation, override, effectiveAction };
    });
  }, [workspace.candidates, rules, overrides]);

  const counts = useMemo(() => {
    const c = { total: evaluatedRows.length, promote: 0, repeat: 0, hold_incomplete: 0, defer: 0 };
    for (const item of evaluatedRows) {
      c[item.evaluation.outcome] += 1;
    }
    return c;
  }, [evaluatedRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluatedRows.filter(({ row, evaluation }) => {
      if (outcomeFilter !== 'all' && evaluation.outcome !== outcomeFilter) return false;
      if (!q) return true;
      return (
        row.fullName.toLowerCase().includes(q) ||
        (row.admissionNumber || '').toLowerCase().includes(q) ||
        row.sectionName.toLowerCase().includes(q)
      );
    });
  }, [evaluatedRows, outcomeFilter, search]);

  const toggleSelect = (studentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const selectAllReady = () => {
    const ready = evaluatedRows
      .filter((item) => item.effectiveAction !== null)
      .map((item) => item.row.studentId);
    setSelectedIds(new Set(ready));
  };

  const openOverrideModal = (row: PromotionCandidateRow, evaluation: PromotionEvaluation) => {
    const current = overrides[row.studentId];
    setOverrideTarget({ row, evaluation });
    setOverrideDraft({
      action:
        current?.action ||
        (evaluation.outcome === 'promote'
          ? 'repeat'
          : evaluation.outcome === 'repeat'
            ? 'promote'
            : 'promote'),
      reason: current?.reason || '',
    });
    setOverrideError(null);
  };

  const handleSaveOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    const check = validatePromotionDecisionOverride({
      automatedOutcome: overrideTarget.evaluation.outcome,
      finalAction: overrideDraft.action,
      overrideReason: overrideDraft.reason,
    });
    if (!check.ok) {
      setOverrideError(check.error || 'Reason is required.');
      return;
    }
    setOverrides((prev) => ({
      ...prev,
      [overrideTarget.row.studentId]: {
        action: overrideDraft.action,
        reason: overrideDraft.reason.trim(),
      },
    }));
    setSelectedIds((prev) => new Set(prev).add(overrideTarget.row.studentId));
    setOverrideTarget(null);
    setOverrideError(null);
  };

  const selectedDecisionSummary = useMemo(() => {
    const readyDecisions: Array<{
      studentId: string;
      currentSectionId: string;
      automatedOutcome: PromotionOutcome;
      finalAction: PromotionDecisionAction;
      overrideReason: string | null;
    }> = [];
    let blockedCount = 0;

    for (const item of evaluatedRows) {
      if (!selectedIds.has(item.row.studentId)) continue;
      if (!item.effectiveAction) {
        blockedCount += 1;
        continue;
      }
      readyDecisions.push({
        studentId: item.row.studentId,
        currentSectionId: item.row.sectionId,
        automatedOutcome: item.evaluation.outcome,
        finalAction: item.effectiveAction,
        overrideReason: item.override?.reason || null,
      });
    }

    return {
      readyDecisions,
      blockedCount,
      promoteCount: readyDecisions.filter((d) => d.finalAction === 'promote').length,
      repeatCount: readyDecisions.filter((d) => d.finalAction === 'repeat').length,
      deferCount: readyDecisions.filter((d) => d.finalAction === 'defer').length,
    };
  }, [evaluatedRows, selectedIds]);

  const handleExecuteRun = async () => {
    setConfirmError(null);
    if (selectedDecisionSummary.readyDecisions.length === 0) {
      setConfirmError('No actionable students selected. Resolve incomplete holds or record a justified override first.');
      return;
    }
    if (selectedDecisionSummary.blockedCount > 0) {
      setConfirmError(
        `${selectedDecisionSummary.blockedCount} selected student(s) are still Incomplete/Hold without a justified override. Deselect them or override with a reason first.`,
      );
      return;
    }

    setExecuting(true);
    try {
      const res = await executePromotionRun(tenantSlug, {
        sourceYearId,
        sourceClassId,
        targetYearId,
        targetClassId,
        targetSectionId: targetSectionId || null,
        decisions: selectedDecisionSummary.readyDecisions,
      });

      if (res.success) {
        setConfirmOpen(false);
        setFeedback({
          type: 'success',
          message: `Promotion run saved — ${res.summary?.promoted ?? 0} promoted, ${res.summary?.repeated ?? 0} repeating, ${res.summary?.deferred ?? 0} deferred. History permanently preserved.`,
        });
        await loadWorkspace({ yearId: sourceYearId, classId: sourceClassId, sectionId: sourceSectionId });
      } else {
        setConfirmError(res.error || 'Could not execute promotion run.');
      }
    } catch (err: unknown) {
      setConfirmError(err instanceof Error ? err.message : 'Unexpected error while executing promotion run.');
    } finally {
      setExecuting(false);
    }
  };

  const openRunDetails = async (run: PromotionRunSummary) => {
    setRunDetailTarget(run);
    setRunDetailRows([]);
    setRunDetailError(null);
    setRunDetailLoading(true);
    try {
      const res = await getPromotionRunDetails(tenantSlug, run.runId);
      if (res.success) {
        setRunDetailRows(res.data);
      } else {
        setRunDetailError(res.error || 'Could not load promotion run details.');
      }
    } catch (err: unknown) {
      setRunDetailError(err instanceof Error ? err.message : 'Unexpected error loading run details.');
    } finally {
      setRunDetailLoading(false);
    }
  };

  const openReverseModal = (run: PromotionRunSummary) => {
    setReverseTarget(run);
    setReverseReason('');
    setReverseError(null);
  };

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    if (!reverseReason.trim()) {
      setReverseError('Please enter a written justification reason.');
      return;
    }
    setReversing(true);
    setReverseError(null);
    try {
      const res = await reversePromotionRun(tenantSlug, reverseTarget.runId, reverseReason.trim());
      if (res.success) {
        setReverseTarget(null);
        setReverseReason('');
        setFeedback({
          type: 'success',
          message: `Promotion run reversed for ${res.reversedCount ?? 0} student(s). Original audit history remains preserved.`,
        });
        await loadWorkspace({ yearId: sourceYearId, classId: sourceClassId, sectionId: sourceSectionId });
      } else {
        setReverseError(res.error || 'Could not reverse promotion run.');
      }
    } catch (err: unknown) {
      setReverseError(err instanceof Error ? err.message : 'Unexpected error reversing promotion run.');
    } finally {
      setReversing(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Admission #',
      'Student',
      'Section',
      'Average %',
      'GPA',
      'Grade',
      'Attendance %',
      'Fees Cleared',
      'Auto Outcome',
      'Final Decision',
      'Reasons',
      'Override Note',
    ];
    const rows = filteredRows.map(({ row, evaluation, override, effectiveAction }) => [
      csvEscapeCell(row.admissionNumber || ''),
      csvEscapeCell(row.fullName),
      csvEscapeCell(row.sectionName),
      csvEscapeCell(row.metrics.averagePercentage ?? ''),
      csvEscapeCell(row.metrics.gpa ?? ''),
      csvEscapeCell(evaluation.letterGrade ?? ''),
      csvEscapeCell(row.metrics.attendanceRate ?? ''),
      csvEscapeCell(row.metrics.feesCleared === null ? 'No Invoice' : row.metrics.feesCleared ? 'Yes' : 'No'),
      csvEscapeCell(evaluation.outcome),
      csvEscapeCell(effectiveAction || 'Hold'),
      csvEscapeCell(evaluation.reasons.join(' ')),
      csvEscapeCell(override?.reason || ''),
    ]);
    triggerCsvDownload(`promotion-evaluation-${tenantSlug}.csv`, [headers.map(csvEscapeCell).join(','), ...rows.map((r) => r.join(','))].join('\n'));
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Promotion Engine</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Evaluate live enrolled students against approved examination marks, attendance, and fee clearance before committing next-year placements.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/${tenantSlug}/admin/academics/promotion-rules`} className={BTN_SECONDARY_CLS}>
            <SlidersHorizontal className="w-3.5 h-3.5" /> Promotion Rules
          </Link>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className={BTN_SECONDARY_CLS}
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => void loadWorkspace({ yearId: sourceYearId, classId: sourceClassId, sectionId: sourceSectionId })}
            disabled={loading}
            className={BTN_SECONDARY_CLS}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {workspace.permissions.canManage && tab === 'evaluate' && (
            <button
              type="button"
              onClick={() => {
                setConfirmError(null);
                setConfirmOpen(true);
              }}
              disabled={selectedIds.size === 0 || executing}
              className={BTN_PRIMARY_CLS}
            >
              <Play className="w-3.5 h-3.5" /> Execute Selected ({selectedIds.size})
            </button>
          )}
        </div>
      </div>

      {/* Notices */}
      {!workspace.permissions.canManage && !loading && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-amber-500/25 bg-amber-500/10 text-amber-300 text-xs">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Read-only view: managing promotions requires the <strong>students.records.manage</strong> permission.</span>
        </div>
      )}

      {workspace.migrationNotice && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-sky-500/25 bg-sky-500/10 text-sky-300 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{workspace.migrationNotice}</span>
        </div>
      )}

      {feedback && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-3 px-4 py-3 rounded-lg border text-xs font-medium ${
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[hsl(var(--border))] pb-2">
        {[
          { id: 'evaluate' as ActiveTab, label: 'Candidate Evaluation', icon: TrendingUp },
          { id: 'history' as ActiveTab, label: `Promotion History (${workspace.runs.length})`, icon: History },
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

      {tab === 'evaluate' ? (
        <>
          {/* Source / Target Class Selector Bar */}
          <div className="glass-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[hsl(var(--border))]">
              <h2 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                Cohort &amp; Destination
              </h2>
              <button
                type="button"
                onClick={() => setShowRulePanel((p) => !p)}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[hsl(var(--accent))] hover:underline"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {showRulePanel ? 'Hide Criteria Controls' : 'Show Criteria Controls'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className={LABEL_CLS}>Source Academic Year</label>
                <select
                  value={sourceYearId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSourceYearId(v);
                    void loadWorkspace({ yearId: v, classId: sourceClassId, sectionId: '' });
                    setSourceSectionId('');
                  }}
                  className={INPUT_CLS}
                >
                  <option value="">Select year…</option>
                  {workspace.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                      {y.is_current ? ' (Current)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Source Class</label>
                <select
                  value={sourceClassId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSourceClassId(v);
                    setSourceSectionId('');
                    const mapped = workspace.stageConfigs.find((sc) => sc.class_id === v);
                    if (mapped && !mapped.is_terminal && mapped.next_class_id) {
                      setTargetClassId(mapped.next_class_id);
                      setTargetSectionId('');
                    }
                    void loadWorkspace({ yearId: sourceYearId, classId: v, sectionId: '' });
                  }}
                  className={INPUT_CLS}
                >
                  <option value="">Select class…</option>
                  {workspace.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Source Section (optional)</label>
                <select
                  value={sourceSectionId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSourceSectionId(v);
                    void loadWorkspace({ yearId: sourceYearId, classId: sourceClassId, sectionId: v });
                  }}
                  className={INPUT_CLS}
                >
                  <option value="">All sections</option>
                  {sourceSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Target Academic Year</label>
                <select
                  value={targetYearId}
                  onChange={(e) => setTargetYearId(e.target.value)}
                  className={INPUT_CLS}
                >
                  <option value="">Select year…</option>
                  {workspace.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Target Class (Promoted)</label>
                <select
                  value={targetClassId}
                  onChange={(e) => {
                    setTargetClassId(e.target.value);
                    setTargetSectionId('');
                  }}
                  className={INPUT_CLS}
                >
                  <option value="">Select class…</option>
                  {workspace.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Target Section</label>
                <select
                  value={targetSectionId}
                  onChange={(e) => setTargetSectionId(e.target.value)}
                  className={INPUT_CLS}
                >
                  <option value="">First available section</option>
                  {targetSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {currentStageConfig && (
              <div
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border text-xs ${
                  currentStageConfig.is_terminal
                    ? 'border-violet-500/30 bg-violet-500/10 text-violet-200'
                    : 'border-sky-500/25 bg-sky-500/10 text-sky-200'
                }`}
              >
                <div className="flex items-start sm:items-center gap-2">
                  <GraduationCap className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
                  {currentStageConfig.is_terminal ? (
                    <span>
                      <strong>{currentStageConfig.display_name}</strong> ({currentStageConfig.stage_code}) is configured as a{' '}
                      <strong>terminal graduation stage</strong>. Graduating students should be finalized in Graduation Sessions rather than promoted to another class.
                    </span>
                  ) : (
                    <span>
                      Stage Map: <strong>{currentStageConfig.display_name}</strong> ({currentStageConfig.stage_code})
                      {currentStageConfig.next_class_name ? (
                        <>
                          {' '}→ suggested next class: <strong>{currentStageConfig.next_class_name}</strong>
                        </>
                      ) : (
                        ' · No next class mapped yet.'
                      )}
                      {currentStageConfig.is_completion_point ? ' · Milestone completion point' : ''}
                    </span>
                  )}
                </div>
                {currentStageConfig.is_terminal && (
                  <Link
                    href={`/${tenantSlug}/admin/students/graduation`}
                    className="inline-flex items-center gap-1 font-semibold text-violet-200 hover:underline whitespace-nowrap"
                  >
                    Open Graduation Console <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            )}

            {showRulePanel && (
              <div className="pt-3 border-t border-[hsl(var(--border))] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Saved Policy Preset</label>
                    <select
                      value={selectedPolicyId}
                      onChange={(e) => handleApplyPolicy(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">Custom criteria</option>
                      {workspace.policies.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (v{p.version})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Threshold Mode</label>
                    <select
                      value={rules.thresholdMode}
                      onChange={(e) =>
                        setRules((prev) => ({
                          ...prev,
                          thresholdMode: e.target.value as PromotionThresholdMode,
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="percentage">Percentage (%)</option>
                      <option value="gpa">GPA (4.0)</option>
                      <option value="letter">Letter Grade</option>
                      <option value="combined">GPA + Percentage</option>
                    </select>
                  </div>
                  {(rules.thresholdMode === 'percentage' || rules.thresholdMode === 'combined') && (
                    <div>
                      <label className={LABEL_CLS}>Min Average (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={rules.minPercentage}
                        onChange={(e) =>
                          setRules((prev) => ({ ...prev, minPercentage: Number(e.target.value) || 0 }))
                        }
                        className={INPUT_CLS}
                      />
                    </div>
                  )}
                  {(rules.thresholdMode === 'gpa' || rules.thresholdMode === 'combined') && (
                    <div>
                      <label className={LABEL_CLS}>Min GPA</label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={4}
                        value={rules.minGpa}
                        onChange={(e) =>
                          setRules((prev) => ({ ...prev, minGpa: Number(e.target.value) || 0 }))
                        }
                        className={INPUT_CLS}
                      />
                    </div>
                  )}
                  {rules.thresholdMode === 'letter' && (
                    <div>
                      <label className={LABEL_CLS}>Min Letter Grade</label>
                      <select
                        value={rules.minLetterGrade}
                        onChange={(e) =>
                          setRules((prev) => ({ ...prev, minLetterGrade: e.target.value as LetterGrade }))
                        }
                        className={INPUT_CLS}
                      >
                        {(['A', 'B', 'C', 'D', 'E'] as LetterGrade[]).map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className={LABEL_CLS}>Min Attendance (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={rules.minAttendance}
                      onChange={(e) =>
                        setRules((prev) => ({ ...prev, minAttendance: Number(e.target.value) || 0 }))
                      }
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Max Failed Subjects</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={rules.maxFailedSubjects}
                      onChange={(e) =>
                        setRules((prev) => ({ ...prev, maxFailedSubjects: Number(e.target.value) || 0 }))
                      }
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                <div className="flex flex-col md:flex-row md:items-center gap-3">
                  <div className="flex-1">
                    <label className={LABEL_CLS}>Compulsory Subjects (comma-separated)</label>
                    <input
                      value={compulsoryInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCompulsoryInput(raw);
                        setRules((prev) => ({
                          ...prev,
                          compulsorySubjects: raw
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        }));
                      }}
                      placeholder="English, Mathematics"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-2 md:pt-4 text-xs text-[hsl(var(--text-secondary))]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rules.requireFeeClearance}
                        onChange={(e) => setRules((prev) => ({ ...prev, requireFeeClearance: e.target.checked }))}
                      />
                      Require Fee Clearance
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rules.blockOnMalpracticeHold}
                        onChange={(e) => setRules((prev) => ({ ...prev, blockOnMalpracticeHold: e.target.checked }))}
                      />
                      Hold on Malpractice
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rules.blockOnSuspension}
                        onChange={(e) => setRules((prev) => ({ ...prev, blockOnSuspension: e.target.checked }))}
                      />
                      Hold on Suspension
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="glass-card p-4">
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Total Enrolled</p>
              <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{counts.total}</p>
            </div>
            <div className="glass-card p-4">
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Ready to Promote</p>
              <p className="text-2xl font-bold text-emerald-400 mt-1">{counts.promote}</p>
            </div>
            <div className="glass-card p-4">
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Recommended Repeat</p>
              <p className="text-2xl font-bold text-amber-400 mt-1">{counts.repeat}</p>
            </div>
            <div className="glass-card p-4">
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Incomplete / Hold</p>
              <p className="text-2xl font-bold text-rose-400 mt-1">{counts.hold_incomplete}</p>
            </div>
            <div className="glass-card p-4">
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Selected for Run</p>
              <p className="text-2xl font-bold text-[hsl(var(--accent))] mt-1">{selectedIds.size}</p>
            </div>
          </div>

          {/* Filter & Table */}
          <div className="glass-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${counts.total})` },
                    { id: 'promote', label: `Promote (${counts.promote})` },
                    { id: 'repeat', label: `Repeat (${counts.repeat})` },
                    { id: 'hold_incomplete', label: `Incomplete (${counts.hold_incomplete})` },
                  ] as Array<{ id: OutcomeFilter; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setOutcomeFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                      outcomeFilter === f.id
                        ? 'bg-[hsl(var(--accent))] text-white'
                        : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search student…"
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </div>
                {workspace.permissions.canManage && (
                  <>
                    <button type="button" onClick={selectAllReady} className={BTN_SECONDARY_CLS}>
                      Select Ready
                    </button>
                    {selectedIds.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedIds(new Set())}
                        className={BTN_SECONDARY_CLS}
                      >
                        Clear
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-[hsl(var(--text-tertiary))]">
                Loading live class roster and examination metrics…
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <TrendingUp className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
                <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  No enrolled students match this cohort
                </p>
                <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
                  Select an academic year and class with active enrollments, or clear the search/outcome filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px]">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))]">
                      {workspace.permissions.canManage && (
                        <th className="w-10 px-3 py-2.5 text-left" />
                      )}
                      {['Student', 'Section', 'Average / GPA', 'Attendance', 'Fees', 'Automated', 'Final Decision', 'Actions'].map(
                        (h) => (
                          <th
                            key={h}
                            className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map(({ row, evaluation, override, effectiveAction }) => {
                      const autoMeta = OUTCOME_BADGE[evaluation.outcome];
                      const AutoIcon = autoMeta.icon;
                      const isSelected = selectedIds.has(row.studentId);
                      return (
                        <tr
                          key={row.studentId}
                          className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.3)]"
                        >
                          {workspace.permissions.canManage && (
                            <td className="px-3 py-3">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelect(row.studentId)}
                                aria-label={`Select ${row.fullName}`}
                              />
                            </td>
                          )}
                          <td className="px-3 py-3">
                            <div className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                              {row.fullName}
                            </div>
                            <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                              {row.admissionNumber || 'No admission #'}
                              {row.metrics.hasMalpracticeHold && (
                                <span className="ml-2 text-rose-400 font-semibold">• Malpractice Hold</span>
                              )}
                              {row.metrics.isSuspended && (
                                <span className="ml-2 text-rose-400 font-semibold">• Suspended</span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                            {row.sectionName}
                          </td>
                          <td className="px-3 py-3 text-xs">
                            {row.metrics.averagePercentage === null ? (
                              <span className="text-amber-400 font-medium">No approved marks</span>
                            ) : (
                              <div>
                                <span className="font-semibold text-[hsl(var(--text-primary))]">
                                  {row.metrics.averagePercentage.toFixed(1)}% ({evaluation.letterGrade})
                                </span>
                                <span className="block text-[11px] text-[hsl(var(--text-tertiary))]">
                                  GPA {row.metrics.gpa?.toFixed(2) ?? '—'} · {row.metrics.subjects.length} subj
                                  {evaluation.failedSubjects.length > 0 && ` · ${evaluation.failedSubjects.length} failed`}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                            {row.metrics.attendanceRate === null
                              ? 'N/A'
                              : `${row.metrics.attendanceRate.toFixed(1)}%`}
                          </td>
                          <td className="px-3 py-3 text-xs">
                            {row.metrics.feesCleared === null ? (
                              <span className="text-[hsl(var(--text-tertiary))]">No invoice</span>
                            ) : row.metrics.feesCleared ? (
                              <span className="text-emerald-400 font-medium">Cleared</span>
                            ) : (
                              <span className="text-rose-400 font-medium">
                                Due {row.metrics.outstandingFeeBalance.toFixed(2)}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${autoMeta.cls}`}>
                              <AutoIcon className="w-3 h-3" /> {autoMeta.label}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {effectiveAction ? (
                              <div className="space-y-0.5">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${ACTION_BADGE[effectiveAction].cls}`}>
                                  {ACTION_BADGE[effectiveAction].label}
                                  {override ? ' (Override)' : ''}
                                </span>
                                {override?.reason && (
                                  <p className="text-[10px] text-[hsl(var(--text-tertiary))] max-w-[180px] truncate" title={override.reason}>
                                    {override.reason}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-rose-400">Needs review</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailTarget({ row, evaluation })}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                              >
                                <Eye className="w-3 h-3" /> Details
                              </button>
                              {workspace.permissions.canManage && (
                                <button
                                  type="button"
                                  onClick={() => openOverrideModal(row, evaluation)}
                                  className="px-2 py-1 rounded text-[11px] font-semibold bg-[hsl(var(--accent)/0.15)] text-[hsl(var(--accent))] hover:opacity-90"
                                >
                                  Override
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
        </>
      ) : (
        <div className="glass-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[hsl(var(--border))]">
            <div>
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Executed Promotion Runs
              </h2>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                Audit log sourced directly from immutable student lifecycle events.
              </p>
            </div>
            <Link
              href={`/${tenantSlug}/admin/academics/examinations/promotion`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--accent))] hover:underline"
            >
              Exam Readiness Check <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {workspace.runs.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <History className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
              <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                No promotion runs recorded yet
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Once you execute a promotion batch, the full audit breakdown will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px]">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Executed', 'Target Year', 'Route', 'Total', 'Promoted', 'Repeated', 'Deferred', 'Status', 'Executed By', 'Actions'].map((h) => (
                      <th key={h} className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {workspace.runs.map((run) => (
                    <tr key={run.runId} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                        {new Date(run.executedAt).toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-xs font-medium text-[hsl(var(--text-primary))]">
                        {run.targetYear}
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-primary))]">
                        {run.sourceClass} → {run.targetClass}
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold text-[hsl(var(--text-primary))]">
                        {run.total}
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold text-emerald-400">
                        {run.promoted}
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold text-amber-400">
                        {run.repeated}
                      </td>
                      <td className="px-3 py-3 text-xs font-semibold text-violet-300">
                        {run.deferred}
                      </td>
                      <td className="px-3 py-3">
                        {run.isReversed ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/25">
                            Reversed
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                            Committed
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-tertiary))]">
                        {run.actorName || 'Administrator'}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openRunDetails(run)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                          >
                            <Eye className="w-3 h-3" /> Details
                          </button>
                          {workspace.permissions.canManage && !run.isReversed && (
                            <button
                              type="button"
                              onClick={() => openReverseModal(run)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                            >
                              <Undo2 className="w-3 h-3" /> Reverse
                            </button>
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
      )}

      {/* Details Modal */}
      {detailTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-2 sm:p-4"
          onClick={() => setDetailTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="glass-card w-full max-w-xl max-h-[calc(100dvh-1rem)] sm:max-h-[85dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
              <div>
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                  {detailTarget.row.fullName}
                </h3>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                  {detailTarget.row.className} · Section {detailTarget.row.sectionName}
                </p>
              </div>
              <button type="button" onClick={() => setDetailTarget(null)}>
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="space-y-1.5">
                <p className="font-semibold text-[hsl(var(--text-primary))]">Evaluation Summary</p>
                <ul className="space-y-1 text-[hsl(var(--text-secondary))] list-disc pl-4">
                  {detailTarget.evaluation.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5">
                <p className="font-semibold text-[hsl(var(--text-primary))]">Subject Results</p>
                {detailTarget.row.metrics.subjects.length === 0 ? (
                  <p className="text-[hsl(var(--text-tertiary))]">No exam marks recorded for this student yet.</p>
                ) : (
                  <div className="border border-[hsl(var(--border))] rounded-lg overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-[hsl(var(--bg-tertiary))] border-b border-[hsl(var(--border))]">
                          <th className="text-left px-3 py-2 text-[10px] uppercase text-[hsl(var(--text-tertiary))]">Subject</th>
                          <th className="text-left px-3 py-2 text-[10px] uppercase text-[hsl(var(--text-tertiary))]">Score</th>
                          <th className="text-left px-3 py-2 text-[10px] uppercase text-[hsl(var(--text-tertiary))]">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailTarget.row.metrics.subjects.map((subj) => (
                          <tr key={subj.subjectName} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                            <td className="px-3 py-2 text-[hsl(var(--text-primary))]">{subj.subjectName}</td>
                            <td className="px-3 py-2 text-[hsl(var(--text-secondary))]">
                              {subj.score === null ? 'Missing' : `${subj.score}/${subj.maxScore}`}
                            </td>
                            <td className="px-3 py-2">
                              <span className={subj.isApproved ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                                {subj.isApproved ? 'Approved' : 'Unapproved'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Override Modal */}
      {overrideTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-2 sm:p-4"
          onClick={() => setOverrideTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="glass-card w-full max-w-md max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <div>
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                  Manual Override — {overrideTarget.row.fullName}
                </h3>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                  Automated outcome: {OUTCOME_BADGE[overrideTarget.evaluation.outcome].label}
                </p>
              </div>
              <button type="button" onClick={() => setOverrideTarget(null)}>
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <form onSubmit={handleSaveOverride} className="p-5 space-y-4 overflow-y-auto">
              {overrideError && (
                <div role="alert" className="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{overrideError}</span>
                </div>
              )}
              <div>
                <label className={LABEL_CLS}>Final Decision *</label>
                <select
                  value={overrideDraft.action}
                  onChange={(e) => setOverrideDraft((p) => ({ ...p, action: e.target.value as PromotionDecisionAction }))}
                  className={INPUT_CLS}
                >
                  <option value="promote">Promote to target class</option>
                  <option value="repeat">Repeat current class</option>
                  <option value="defer">Defer enrollment</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Justification Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={overrideDraft.reason}
                  onChange={(e) => setOverrideDraft((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Document why this override is approved (saved to permanent lifecycle audit log)."
                  className={INPUT_CLS}
                />
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setOverrideTarget(null)} className={BTN_SECONDARY_CLS}>
                  Cancel
                </button>
                <button type="submit" className={BTN_PRIMARY_CLS}>
                  Save Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Execute Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-2 sm:p-4"
          onClick={() => !executing && setConfirmOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="glass-card w-full max-w-md max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Confirm Promotion Run
              </h3>
              <button type="button" disabled={executing} onClick={() => setConfirmOpen(false)}>
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              {confirmError && (
                <div role="alert" className="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{confirmError}</span>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                  <p className="text-[10px] text-emerald-300">Promote</p>
                  <p className="text-lg font-bold text-emerald-400">{selectedDecisionSummary.promoteCount}</p>
                </div>
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
                  <p className="text-[10px] text-amber-300">Repeat</p>
                  <p className="text-lg font-bold text-amber-400">{selectedDecisionSummary.repeatCount}</p>
                </div>
                <div className="p-3 rounded-lg bg-violet-500/10 border border-violet-500/20">
                  <p className="text-[10px] text-violet-300">Defer</p>
                  <p className="text-lg font-bold text-violet-300">{selectedDecisionSummary.deferCount}</p>
                </div>
              </div>
              {selectedDecisionSummary.blockedCount > 0 && (
                <p className="text-rose-400">
                  {selectedDecisionSummary.blockedCount} selected student(s) are Incomplete/Hold without an override reason and must be resolved before execution.
                </p>
              )}
              <p className="text-[hsl(var(--text-secondary))]">
                Previous class enrollments and marks are permanently retained. All transitions are logged in the append-only student lifecycle audit trail.
              </p>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button type="button" disabled={executing} onClick={() => setConfirmOpen(false)} className={BTN_SECONDARY_CLS}>
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={executing || selectedDecisionSummary.readyDecisions.length === 0}
                  onClick={() => void handleExecuteRun()}
                  className={BTN_PRIMARY_CLS}
                >
                  {executing ? 'Executing…' : 'Commit Promotion Run'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Run Drill-Down Modal */}
      {runDetailTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-2 sm:p-4"
          onClick={() => setRunDetailTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="glass-card w-full max-w-3xl max-h-[calc(100dvh-1rem)] sm:max-h-[85dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
              <div>
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                  Promotion Run Details — {runDetailTarget.sourceClass} → {runDetailTarget.targetClass}
                </h3>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                  Target Year: {runDetailTarget.targetYear} · {new Date(runDetailTarget.executedAt).toLocaleString()}
                  {runDetailTarget.isReversed ? ' · Reversed' : ''}
                </p>
              </div>
              <button type="button" onClick={() => setRunDetailTarget(null)}>
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              {runDetailLoading ? (
                <p className="py-8 text-center text-[hsl(var(--text-tertiary))]">Loading student transition log…</p>
              ) : runDetailError ? (
                <div role="alert" className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
                  {runDetailError}
                </div>
              ) : runDetailRows.length === 0 ? (
                <p className="py-8 text-center text-[hsl(var(--text-tertiary))]">No lifecycle events recorded for this run.</p>
              ) : (
                <div className="overflow-x-auto border border-[hsl(var(--border))] rounded-lg">
                  <table className="w-full min-w-[640px] text-xs">
                    <thead>
                      <tr className="bg-[hsl(var(--bg-tertiary))] border-b border-[hsl(var(--border))]">
                        {['Student', 'Event', 'Status Change', 'Action / Outcome', 'Note', 'Recorded'].map((h) => (
                          <th key={h} className="text-left px-3 py-2 text-[10px] uppercase text-[hsl(var(--text-tertiary))] whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {runDetailRows.map((ev) => (
                        <tr key={ev.eventId} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                          <td className="px-3 py-2">
                            <div className="font-semibold text-[hsl(var(--text-primary))]">{ev.studentName}</div>
                            <div className="text-[10px] text-[hsl(var(--text-tertiary))]">{ev.admissionNumber || '—'}</div>
                          </td>
                          <td className="px-3 py-2 text-[hsl(var(--text-secondary))] whitespace-nowrap">{ev.eventType}</td>
                          <td className="px-3 py-2 text-[hsl(var(--text-secondary))] whitespace-nowrap">
                            {ev.fromStatus} → {ev.toStatus}
                          </td>
                          <td className="px-3 py-2 text-[hsl(var(--text-primary))] whitespace-nowrap">
                            {ev.finalAction} ({ev.automatedOutcome})
                          </td>
                          <td className="px-3 py-2 text-[hsl(var(--text-tertiary))] max-w-[200px] truncate" title={ev.note || ''}>
                            {ev.note || '—'}
                          </td>
                          <td className="px-3 py-2 text-[hsl(var(--text-tertiary))] whitespace-nowrap">
                            {new Date(ev.occurredAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reverse Promotion Run Modal */}
      {reverseTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-2 sm:p-4"
          onClick={() => !reversing && setReverseTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="glass-card w-full max-w-md max-h-[calc(100dvh-1rem)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <div>
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                  Reverse Promotion Run
                </h3>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                  {reverseTarget.sourceClass} → {reverseTarget.targetClass} ({reverseTarget.total} students)
                </p>
              </div>
              <button type="button" disabled={reversing} onClick={() => setReverseTarget(null)}>
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <form onSubmit={(e) => void handleConfirmReverse(e)} className="p-5 space-y-4 overflow-y-auto text-xs">
              {reverseError && (
                <div role="alert" className="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{reverseError}</span>
                </div>
              )}
              <p className="text-[hsl(var(--text-secondary))]">
                This restores students&apos; prior enrollments and lifecycle statuses while appending an immutable{' '}
                <strong>promotion_reversed</strong> entry to the audit trail. Original marks and history are never deleted.
              </p>
              <div>
                <label className={LABEL_CLS}>Reversal Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="Explain why this promotion batch is being reversed (required for audit log)."
                  className={INPUT_CLS}
                />
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button type="button" disabled={reversing} onClick={() => setReverseTarget(null)} className={BTN_SECONDARY_CLS}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reversing}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 transition-colors disabled:opacity-50"
                >
                  {reversing ? 'Reversing…' : 'Confirm Reversal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
