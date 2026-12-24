'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  GraduationCap,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  createLifecyclePolicy,
  deleteLifecyclePolicy,
  deleteLifecycleStageConfig,
  getGraduationWorkspaceMeta,
  getLifecyclePolicies,
  getLifecycleStageConfigs,
  updateLifecyclePolicy,
  upsertLifecycleStageConfig,
  type LifecyclePolicyRecord,
  type LifecycleStageConfigRecord,
} from '@/lib/actions/graduation';
import type { LifecyclePolicyType, ThresholdMode } from '@/lib/graduation/eligibility-engine';

const TYPE_META: Record<LifecyclePolicyType, { label: string; icon: typeof GraduationCap }> = {
  formal_graduation: { label: 'Formal Graduation', icon: GraduationCap },
  stage_completion: { label: 'Stage Completion', icon: Layers },
  promotion: { label: 'Promotion', icon: TrendingUp },
};

type PolicyForm = {
  policy_type: LifecyclePolicyType;
  name: string;
  stage_code: string;
  thresholdMode: ThresholdMode;
  minPercentage: string;
  minGpa: string;
  minAttendance: string;
  minCredits: string;
  maxFailedSubjects: string;
  compulsorySubjects: string;
  requireFeeClearance: boolean;
  blockOnMalpracticeHold: boolean;
  dualControl: boolean;
};

const EMPTY_POLICY_FORM: PolicyForm = {
  policy_type: 'formal_graduation',
  name: '',
  stage_code: 'SSS3',
  thresholdMode: 'combined',
  minPercentage: '50',
  minGpa: '2.0',
  minAttendance: '75',
  minCredits: '24',
  maxFailedSubjects: '1',
  compulsorySubjects: 'English, Mathematics',
  requireFeeClearance: true,
  blockOnMalpracticeHold: true,
  dualControl: true,
};

type TabFilter = LifecyclePolicyType | 'all' | 'stage_map';

type StageForm = {
  class_id: string;
  stage_code: string;
  school_level_code: string;
  display_name: string;
  is_completion_point: boolean;
  is_terminal: boolean;
  next_class_id: string;
  is_active: boolean;
};

const EMPTY_STAGE_FORM: StageForm = {
  class_id: '',
  stage_code: '',
  school_level_code: 'secondary',
  display_name: '',
  is_completion_point: false,
  is_terminal: false,
  next_class_id: '',
  is_active: true,
};

export default function GraduationRulesPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';
  const queryType = searchParams.get('type');
  const initialType: TabFilter =
    queryType === 'promotion' ||
    queryType === 'stage_completion' ||
    queryType === 'formal_graduation' ||
    queryType === 'stage_map'
      ? queryType
      : 'all';

  const [activeType, setActiveType] = useState<TabFilter>(initialType);
  const [policies, setPolicies] = useState<LifecyclePolicyRecord[]>([]);
  const [stageConfigs, setStageConfigs] = useState<LifecycleStageConfigRecord[]>([]);
  const [classes, setClasses] = useState<Array<{ id: string; name: string; sort_order: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState<LifecyclePolicyRecord | null>(null);
  const [showStageModal, setShowStageModal] = useState(false);
  const [stageForm, setStageForm] = useState<StageForm>(EMPTY_STAGE_FORM);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'policy'; policy: LifecyclePolicyRecord }
    | { kind: 'stage'; stage: LifecycleStageConfigRecord }
    | null
  >(null);

  const [form, setForm] = useState<PolicyForm>(EMPTY_POLICY_FORM);

  const loadPolicies = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    const policyFilter =
      activeType === 'all' || activeType === 'stage_map' ? undefined : activeType;
    const [polRes, stageRes, metaRes] = await Promise.all([
      getLifecyclePolicies(tenantSlug, policyFilter),
      getLifecycleStageConfigs(tenantSlug),
      getGraduationWorkspaceMeta(tenantSlug),
    ]);

    if (polRes.success) {
      setPolicies(polRes.data);
    } else if (polRes.error) {
      setFeedback({ type: 'error', message: polRes.error });
    }
    if (stageRes.success) {
      setStageConfigs(stageRes.data);
    }
    if (metaRes.success) {
      setClasses(metaRes.data.classes);
    }
    setLoading(false);
  }, [tenantSlug, activeType]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadPolicies();
    });
    return () => {
      active = false;
    };
  }, [loadPolicies]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const payload = {
      policy_type: form.policy_type,
      name: form.name,
      stage_code: form.stage_code || null,
      rule_payload: {
        thresholdMode: form.thresholdMode,
        minPercentage: form.minPercentage ? Number(form.minPercentage) : undefined,
        minGpa: form.minGpa ? Number(form.minGpa) : undefined,
        minAttendance: form.minAttendance ? Number(form.minAttendance) : undefined,
        minCredits: form.minCredits ? Number(form.minCredits) : undefined,
        maxFailedSubjects: form.maxFailedSubjects ? Number(form.maxFailedSubjects) : undefined,
        compulsorySubjects: form.compulsorySubjects
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        requireFeeClearance: form.requireFeeClearance,
        blockOnMalpracticeHold: form.blockOnMalpracticeHold,
        dualControl: form.dualControl,
      },
    };
    const res = editingPolicy
      ? await updateLifecyclePolicy(tenantSlug, editingPolicy.id, payload)
      : await createLifecyclePolicy(tenantSlug, payload);

    setSaving(false);
    if (res.success) {
      setShowModal(false);
      setEditingPolicy(null);
      setForm((prev) => ({ ...prev, name: '' }));
      setFeedback({
        type: 'success',
        message: `Policy "${res.policy?.name}" (v${res.policy?.version}) created.`,
      });
      await loadPolicies();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not save policy.' });
    }
  };

  const openCreate = () => {
    setEditingPolicy(null);
    setForm({
      ...EMPTY_POLICY_FORM,
      policy_type:
        activeType === 'all' || activeType === 'stage_map'
          ? 'formal_graduation'
          : activeType,
    });
    setShowModal(true);
  };

  const openEdit = (policy: LifecyclePolicyRecord) => {
    const rules = policy.rule_payload;
    setEditingPolicy(policy);
    setForm({
      policy_type: policy.policy_type,
      name: policy.name,
      stage_code: policy.stage_code || '',
      thresholdMode: rules.thresholdMode || 'combined',
      minPercentage: rules.minPercentage === undefined ? '' : String(rules.minPercentage),
      minGpa: rules.minGpa === undefined ? '' : String(rules.minGpa),
      minAttendance: rules.minAttendance === undefined ? '' : String(rules.minAttendance),
      minCredits: rules.minCredits === undefined ? '' : String(rules.minCredits),
      maxFailedSubjects: rules.maxFailedSubjects === undefined ? '' : String(rules.maxFailedSubjects),
      compulsorySubjects: (rules.compulsorySubjects || []).join(', '),
      requireFeeClearance: Boolean(rules.requireFeeClearance),
      blockOnMalpracticeHold: Boolean(rules.blockOnMalpracticeHold),
      dualControl: Boolean(rules.dualControl),
    });
    setShowModal(true);
  };

  const openCreateStage = () => {
    const defaultClassId = classes[0]?.id || '';
    setStageForm({
      ...EMPTY_STAGE_FORM,
      class_id: defaultClassId,
      stage_code: classes[0]?.name ? classes[0].name.replace(/\s+/g, '').toUpperCase() : '',
      display_name: classes[0]?.name || '',
    });
    setShowStageModal(true);
  };

  const openEditStage = (stage: LifecycleStageConfigRecord) => {
    setStageForm({
      class_id: stage.class_id,
      stage_code: stage.stage_code,
      school_level_code: stage.school_level_code,
      display_name: stage.display_name,
      is_completion_point: stage.is_completion_point,
      is_terminal: stage.is_terminal,
      next_class_id: stage.next_class_id || '',
      is_active: stage.is_active,
    });
    setShowStageModal(true);
  };

  const handleSaveStage = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await upsertLifecycleStageConfig(tenantSlug, {
      class_id: stageForm.class_id,
      stage_code: stageForm.stage_code,
      school_level_code: stageForm.school_level_code,
      display_name: stageForm.display_name,
      is_completion_point: stageForm.is_completion_point,
      is_terminal: stageForm.is_terminal,
      next_class_id: stageForm.is_terminal ? null : stageForm.next_class_id || null,
      is_active: stageForm.is_active,
    });
    setSaving(false);
    if (res.success) {
      setShowStageModal(false);
      setFeedback({ type: 'success', message: `Stage mapping "${stageForm.display_name}" saved.` });
      await loadPolicies();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not save stage mapping.' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setFeedback(null);
    if (deleteTarget.kind === 'policy') {
      const res = await deleteLifecyclePolicy(tenantSlug, deleteTarget.policy.id);
      setSaving(false);
      setDeleteTarget(null);
      if (res.success) {
        setFeedback({ type: 'success', message: `Policy "${deleteTarget.policy.name}" was deleted.` });
        await loadPolicies();
      } else {
        setFeedback({ type: 'error', message: res.error || 'Could not delete policy.' });
      }
      return;
    }

    const res = await deleteLifecycleStageConfig(tenantSlug, deleteTarget.stage.id);
    setSaving(false);
    setDeleteTarget(null);
    if (res.success) {
      setFeedback({ type: 'success', message: `Stage mapping "${deleteTarget.stage.display_name}" deleted.` });
      await loadPolicies();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not delete stage mapping.' });
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 animate-fade-in sm:space-y-6">
      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.45)] p-4 sm:p-5 lg:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 max-w-4xl">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[hsl(var(--accent))]">Academic lifecycle</p>
          <h1 className="text-xl font-bold leading-tight text-[hsl(var(--text-primary))] sm:text-2xl lg:text-3xl">
            Completion &amp; Graduation Policies
          </h1>
          <p className="mt-2 max-w-3xl text-xs leading-relaxed text-[hsl(var(--text-secondary))] sm:text-sm">
            Configure versioned academic thresholds, compulsory subjects, clearances, stage progression routes, and dual-control approval rules shared across promotion, stage completion, and graduation.
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap lg:shrink-0">
          <button
            onClick={() => void loadPolicies()}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[hsl(var(--border))] px-3 py-2.5 text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] sm:py-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {activeType === 'stage_map' ? (
            <button
              onClick={openCreateStage}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] px-3 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 sm:px-4 sm:py-2"
            >
              <Plus className="w-4 h-4" /> Map Class Stage
            </button>
          ) : (
            <button
              onClick={openCreate}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] px-3 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 sm:px-4 sm:py-2"
            >
              <Plus className="w-4 h-4" /> New Policy Version
            </button>
          )}
        </div>
      </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="-mx-1 overflow-x-auto border-b border-[hsl(var(--border))] pb-2">
        <div className="flex min-w-max gap-1.5 px-1 sm:gap-2">
        {(['all', 'formal_graduation', 'stage_completion', 'promotion', 'stage_map'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setActiveType(t)}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-colors sm:px-3.5 ${
              activeType === t
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            {t === 'all'
              ? 'All Policies'
              : t === 'stage_map'
                ? 'Stage Progression Map'
                : TYPE_META[t].label}
          </button>
        ))}
        </div>
      </div>

      {loading ? (
        <div className="glass-card flex min-h-[260px] flex-col items-center justify-center gap-3 p-6 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-[hsl(var(--accent))]" />
          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">Loading configuration…</p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">Fetching the latest lifecycle policies and stage routes.</p>
        </div>
      ) : activeType === 'stage_map' ? (
        <div className="glass-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[hsl(var(--border))]">
            <div>
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Stage Progression Map
              </h2>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                Define how each class progresses to its next class, which milestones require intermediate stage completion, and which classes are terminal graduation points.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateStage}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[hsl(var(--accent))] px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" /> Add Class Mapping
            </button>
          </div>

          {stageConfigs.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Layers className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
              <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                No stage progression mappings configured yet
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
                Map each class (e.g., Primary 6 → JSS 1, JSS 3 → SSS 1, SSS 3 → Terminal Graduation) so Promotion Engine and Graduation Console route cohorts automatically.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px]">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Class', 'Stage Code', 'Level', 'Milestone / Terminal', 'Next Class Route', 'Status', 'Actions'].map((h) => (
                      <th key={h} className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stageConfigs.map((st) => (
                    <tr key={st.id} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                      <td className="px-3 py-3 text-sm font-semibold text-[hsl(var(--text-primary))]">
                        {st.display_name}
                        <span className="block text-[11px] font-normal text-[hsl(var(--text-tertiary))]">
                          {st.class_name || st.class_id}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-xs font-mono text-[hsl(var(--text-primary))]">{st.stage_code}</td>
                      <td className="px-3 py-3 text-xs capitalize text-[hsl(var(--text-secondary))]">{st.school_level_code}</td>
                      <td className="px-3 py-3 text-xs">
                        <div className="flex flex-wrap gap-1">
                          {st.is_terminal ? (
                            <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-300 border border-violet-500/25">
                              Terminal Graduation
                            </span>
                          ) : st.is_completion_point ? (
                            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300 border border-sky-500/25">
                              Completion Point
                            </span>
                          ) : (
                            <span className="text-[hsl(var(--text-tertiary))]">Standard Step</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-primary))]">
                        {st.is_terminal ? (
                          <span className="text-violet-300 font-medium">Graduation Console</span>
                        ) : st.next_class_name ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-300">
                            <ArrowRight className="w-3 h-3" /> {st.next_class_name}
                          </span>
                        ) : (
                          <span className="text-[hsl(var(--text-tertiary))]">Unmapped</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            st.is_active
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]'
                          }`}
                        >
                          {st.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditStage(st)}
                            aria-label={`Edit ${st.display_name}`}
                            className="rounded-lg p-1.5 text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--accent))]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ kind: 'stage', stage: st })}
                            aria-label={`Delete ${st.display_name}`}
                            className="rounded-lg p-1.5 text-[hsl(var(--text-tertiary))] hover:bg-rose-500/10 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : policies.length === 0 ? (
        <div className="glass-card p-6 text-center sm:p-10">
          <GraduationCap className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="mt-3 text-sm font-semibold text-[hsl(var(--text-primary))]">
            No lifecycle policies configured yet
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            Create versioned policies for formal graduation, intermediate stage completions (Primary 6 / JSS 3), or class promotions. Existing finalized records keep their own policy snapshot.
          </p>
          <div className="mx-auto flex w-full max-w-sm flex-col gap-2 pt-2 sm:flex-row sm:justify-center">
            <button
              onClick={openCreate}
              className="rounded-lg bg-[hsl(var(--accent))] px-4 py-2.5 text-xs font-semibold text-white"
            >
              Create First Policy
            </button>
            <Link
              href={`/${tenantSlug}/admin/students/graduation`}
              className="rounded-lg border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-semibold text-[hsl(var(--text-primary))]"
            >
              Graduation Workspace
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3 sm:gap-5">
          {policies.map((policy) => {
            const meta = TYPE_META[policy.policy_type];
            const Icon = meta.icon;
            const rules = policy.rule_payload;
            return (
              <div key={policy.id} className="glass-card flex min-w-0 flex-col gap-4 p-4 sm:p-5">
                <div className="flex min-w-0 items-start justify-between gap-3 border-b border-[hsl(var(--border))] pb-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--accent)/0.1)]">
                      <Icon className="h-5 w-5 text-[hsl(var(--accent))]" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-bold text-[hsl(var(--text-primary))]">
                        {policy.name}
                      </h3>
                      <p className="mt-1 text-[11px] leading-relaxed text-[hsl(var(--text-tertiary))]">
                        {meta.label} · Version {policy.version}
                        {policy.stage_code ? ` · ${policy.stage_code}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                      {policy.is_active ? 'Active' : 'Archived'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEdit(policy)}
                      aria-label={`Edit ${policy.name}`}
                      className="rounded-lg p-1.5 text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--accent))]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: 'policy', policy })}
                      aria-label={`Delete ${policy.name}`}
                      className="rounded-lg p-1.5 text-[hsl(var(--text-tertiary))] hover:bg-rose-500/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs sm:gap-3 lg:grid-cols-3">
                  <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Threshold</span>
                    <p className="font-semibold text-[hsl(var(--text-primary))] capitalize">
                      {rules.thresholdMode}
                    </p>
                  </div>
                  {rules.minPercentage !== undefined && (
                    <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Min Average</span>
                      <p className="font-semibold text-[hsl(var(--text-primary))]">&ge; {rules.minPercentage}%</p>
                    </div>
                  )}
                  {rules.minGpa !== undefined && (
                    <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Min GPA</span>
                      <p className="font-semibold text-[hsl(var(--text-primary))]">&ge; {rules.minGpa}</p>
                    </div>
                  )}
                  {rules.minAttendance !== undefined && (
                    <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Attendance</span>
                      <p className="font-semibold text-[hsl(var(--text-primary))]">&ge; {rules.minAttendance}%</p>
                    </div>
                  )}
                  {rules.minCredits !== undefined && (
                    <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Min Credits</span>
                      <p className="font-semibold text-[hsl(var(--text-primary))]">{rules.minCredits}</p>
                    </div>
                  )}
                  <div className="p-2.5 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">Fee Clearance</span>
                    <p className="font-semibold text-[hsl(var(--text-primary))]">
                      {rules.requireFeeClearance ? 'Required' : 'Optional'}
                    </p>
                  </div>
                </div>

                {rules.compulsorySubjects && rules.compulsorySubjects.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[hsl(var(--border)/0.5)]">
                    {rules.compulsorySubjects.map((sub) => (
                      <span
                        key={sub}
                        className="px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[10px] text-[hsl(var(--text-secondary))]"
                      >
                        {sub}
                      </span>
                    ))}
                  </div>
                )}

                {rules.dualControl && (
                  <p className="text-[11px] text-emerald-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" /> Separation of duties enforced (verifier &ne; approver)
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* New Policy Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-2 sm:p-4">
          <form
            onSubmit={handleSubmit}
            className="glass-card mx-auto my-2 flex w-full max-w-full flex-col overflow-hidden rounded-2xl p-0 sm:my-4 sm:max-w-3xl sm:max-h-[calc(100dvh-2rem)] md:max-w-[700px]"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.92)] px-4 py-4 backdrop-blur sm:px-6">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[hsl(var(--text-primary))] sm:text-lg">
                  {editingPolicy ? 'Edit Graduation Policy' : 'Define Versioned Lifecycle Policy'}
                </h2>
                <p className="mt-1 text-[11px] leading-relaxed text-[hsl(var(--text-tertiary))] sm:text-xs">
                  Set the academic thresholds and approval controls for this policy version.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close new policy form"
                className="shrink-0 rounded-lg p-1 text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--text-primary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <div className="space-y-5">
              {/* Header Fields - Two columns on tablet, stacked on mobile */}
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Policy Name</span>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. SSS 3 Graduation Standard"
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Policy Type</span>
                  <select
                    value={form.policy_type}
                    onChange={(e) =>
                      setForm({ ...form, policy_type: e.target.value as LifecyclePolicyType })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  >
                    <option value="formal_graduation">Formal Graduation</option>
                    <option value="stage_completion">Stage Completion</option>
                    <option value="promotion">Promotion</option>
                  </select>
                </label>
              </div>

              {/* Secondary Fields - Three columns on desktop */}
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Stage Code</span>
                  <input
                    value={form.stage_code}
                    onChange={(e) => setForm({ ...form, stage_code: e.target.value })}
                    placeholder="e.g. P6, JSS3, SSS3"
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Threshold Mode</span>
                  <select
                    value={form.thresholdMode}
                    onChange={(e) =>
                      setForm({ ...form, thresholdMode: e.target.value as ThresholdMode })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  >
                    <option value="combined">Combined (GPA + %)</option>
                    <option value="percentage">Percentage Only</option>
                    <option value="gpa">GPA Only</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Min Average (%)</span>
                  <input
                    type="number"
                    step="0.1"
                    value={form.minPercentage}
                    onChange={(e) => setForm({ ...form, minPercentage: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Min GPA</span>
                  <input
                    type="number"
                    step="0.1"
                    value={form.minGpa}
                    onChange={(e) => setForm({ ...form, minGpa: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Min Attendance (%)</span>
                  <input
                    type="number"
                    value={form.minAttendance}
                    onChange={(e) => setForm({ ...form, minAttendance: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Min Credits</span>
                  <input
                    type="number"
                    value={form.minCredits}
                    onChange={(e) => setForm({ ...form, minCredits: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
              </div>

              {/* Additional Fields - Two columns on tablet, one on mobile */}
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">Max Failed Subjects</span>
                  <input
                    type="number"
                    value={form.maxFailedSubjects}
                    onChange={(e) => setForm({ ...form, maxFailedSubjects: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[hsl(var(--text-secondary))] font-medium">
                    Compulsory Subjects (comma-separated)
                  </span>
                  <input
                    value={form.compulsorySubjects}
                    onChange={(e) => setForm({ ...form, compulsorySubjects: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
              </div>

              {/* Checkboxes - Stack on mobile, up to 3 columns on large screens */}
              <div className="grid grid-cols-1 gap-2 pt-2 text-xs text-[hsl(var(--text-secondary))] sm:grid-cols-2 lg:grid-cols-3">
                <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-3 leading-relaxed">
                  <input
                    type="checkbox"
                    checked={form.requireFeeClearance}
                    onChange={(e) => setForm({ ...form, requireFeeClearance: e.target.checked })}
                  />
                  Require financial clearance separately from academic eligibility
                </label>
                <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-3 leading-relaxed">
                  <input
                    type="checkbox"
                    checked={form.blockOnMalpracticeHold}
                    onChange={(e) => setForm({ ...form, blockOnMalpracticeHold: e.target.checked })}
                  />
                  Hold eligibility when an open malpractice case exists
                </label>
                <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-3 leading-relaxed">
                  <input
                    type="checkbox"
                    checked={form.dualControl}
                    onChange={(e) => setForm({ ...form, dualControl: e.target.checked })}
                  />
                  Enforce dual control (verifier and approver must be different staff)
                </label>
              </div>
            </div>
            </div>

            <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.92)] px-4 py-3 backdrop-blur sm:flex-row sm:justify-end sm:px-6">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-full rounded-lg border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-lg bg-[hsl(var(--accent))] px-4 py-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {saving ? 'Saving...' : editingPolicy ? 'Save Changes' : 'Save Policy Version'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stage Mapping Modal */}
      {showStageModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-2 sm:p-4" onClick={() => setShowStageModal(false)}>
          <form
            onSubmit={(e) => void handleSaveStage(e)}
            onClick={(e) => e.stopPropagation()}
            className="glass-card mx-auto my-2 flex w-full max-w-lg flex-col overflow-hidden rounded-2xl p-0 sm:my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[hsl(var(--border))] px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
                  Configure Class Stage Route
                </h2>
                <p className="mt-0.5 text-[11px] text-[hsl(var(--text-tertiary))]">
                  Link a class to its stage code, completion milestone, and next promotion class.
                </p>
              </div>
              <button type="button" onClick={() => setShowStageModal(false)} aria-label="Close stage modal">
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-[hsl(var(--text-secondary))]">Class *</span>
                <select
                  required
                  value={stageForm.class_id}
                  onChange={(e) => {
                    const cls = classes.find((c) => c.id === e.target.value);
                    setStageForm((prev) => ({
                      ...prev,
                      class_id: e.target.value,
                      display_name: prev.display_name || cls?.name || '',
                      stage_code: prev.stage_code || (cls?.name ? cls.name.replace(/\s+/g, '').toUpperCase() : ''),
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                >
                  <option value="">Select class…</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-[hsl(var(--text-secondary))]">Stage Code *</span>
                  <input
                    required
                    value={stageForm.stage_code}
                    onChange={(e) => setStageForm({ ...stageForm, stage_code: e.target.value })}
                    placeholder="e.g., P6, JSS3, SSS3"
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-[hsl(var(--text-secondary))]">School Level *</span>
                  <input
                    required
                    value={stageForm.school_level_code}
                    onChange={(e) => setStageForm({ ...stageForm, school_level_code: e.target.value })}
                    placeholder="primary, junior_secondary, senior_secondary"
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium text-[hsl(var(--text-secondary))]">Display Name *</span>
                <input
                  required
                  value={stageForm.display_name}
                  onChange={(e) => setStageForm({ ...stageForm, display_name: e.target.value })}
                  placeholder="e.g., Senior Secondary 3"
                  className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                />
              </label>
              {!stageForm.is_terminal && (
                <label className="block space-y-1">
                  <span className="font-medium text-[hsl(var(--text-secondary))]">Suggested Next Class</span>
                  <select
                    value={stageForm.next_class_id}
                    onChange={(e) => setStageForm({ ...stageForm, next_class_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                  >
                    <option value="">None</option>
                    {classes
                      .filter((c) => c.id !== stageForm.class_id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <div className="space-y-2 pt-1 text-[hsl(var(--text-secondary))]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stageForm.is_completion_point}
                    onChange={(e) =>
                      setStageForm((prev) => ({
                        ...prev,
                        is_completion_point: e.target.checked,
                        is_terminal: e.target.checked ? prev.is_terminal : false,
                      }))
                    }
                  />
                  Mark as cycle completion milestone (e.g., Primary 6, JSS 3)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stageForm.is_terminal}
                    onChange={(e) =>
                      setStageForm((prev) => ({
                        ...prev,
                        is_terminal: e.target.checked,
                        is_completion_point: e.target.checked ? true : prev.is_completion_point,
                        next_class_id: e.target.checked ? '' : prev.next_class_id,
                      }))
                    }
                  />
                  Terminal graduation stage (completers graduate rather than promote)
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stageForm.is_active}
                    onChange={(e) => setStageForm({ ...stageForm, is_active: e.target.checked })}
                  />
                  Active route
                </label>
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-[hsl(var(--border))] px-5 py-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowStageModal(false)}
                className="rounded-lg border border-[hsl(var(--border))] px-4 py-2 text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[hsl(var(--accent))] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Stage Mapping'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => !saving && setDeleteTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="glass-card w-full max-w-md space-y-4 p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                  {deleteTarget.kind === 'policy'
                    ? `Delete Policy "${deleteTarget.policy.name}"?`
                    : `Remove Stage Mapping "${deleteTarget.stage.display_name}"?`}
                </h3>
                <p className="mt-1 text-xs text-[hsl(var(--text-secondary))]">
                  {deleteTarget.kind === 'policy'
                    ? `Version ${deleteTarget.policy.version} will be permanently deleted. Existing finalized graduation records retain their saved snapshot.`
                    : `Stage code ${deleteTarget.stage.stage_code} route will be removed.`}
                </p>
              </div>
              <button type="button" disabled={saving} onClick={() => setDeleteTarget(null)}>
                <X className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
              </button>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[hsl(var(--border))] px-4 py-2 text-xs font-semibold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {saving ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
