'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ClipboardList, Plus, ArrowLeft, Edit3, Trash2, X, Loader2,
  AlertCircle, CheckCircle2, Star, ArrowUp, ArrowDown, Lock, GitBranch, FileSpreadsheet
} from 'lucide-react';
import {
  getAssessmentRules,
  saveAssessmentRule,
  deleteAssessmentRule,
  saveCassMappings,
  type AssessmentRuleRecord,
  type AssessmentScopeOption,
} from '@/app/actions/academics-hub';
import {
  ASSESSMENT_COMPONENT_CATEGORIES,
  ASSESSMENT_PRESETS,
  OFFICIAL_CASS_SLOTS,
  type AssessmentComponentCategory,
  type AssessmentComponentInput,
  type CassTargetSlot,
  deriveSummaryWeights,
  normalizeComponentCode,
  round2,
  validateCassMapping,
} from '@/lib/academics/assessment-scoring';

interface EditableComponent {
  localKey: string;
  id?: string;
  code: string;
  label: string;
  category: AssessmentComponentCategory;
  max_score: number;
  weight: number;
  is_exam: boolean;
  is_required: boolean;
}

function makeKey(): string {
  return `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function toEditable(items: AssessmentComponentInput[]): EditableComponent[] {
  return items.map((c, idx) => ({
    localKey: c.id || `${makeKey()}-${idx}`,
    id: c.id,
    code: c.code,
    label: c.label,
    category: c.category,
    max_score: Number(c.max_score) || 10,
    weight: Number(c.weight) || 0,
    is_exam: c.is_exam !== undefined ? Boolean(c.is_exam) : c.category === 'exam',
    is_required: c.is_required !== false,
  }));
}

export default function AssessmentRulesPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [rules, setRules] = useState<AssessmentRuleRecord[]>([]);
  const [classLevels, setClassLevels] = useState<string[]>([]);
  const [subjectNames, setSubjectNames] = useState<string[]>([]);
  const [academicYears, setAcademicYears] = useState<AssessmentScopeOption[]>([]);
  const [terms, setTerms] = useState<AssessmentScopeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingRuleMeta, setEditingRuleMeta] = useState<{
    version: number;
    is_locked: boolean;
    recorded_marks_count: number;
  } | null>(null);

  // Explicit CASS Export Mapping modal state
  const [mappingRule, setMappingRule] = useState<AssessmentRuleRecord | null>(null);
  const [mappingDraft, setMappingDraft] = useState<Record<CassTargetSlot, string[]>>({
    CA1: [],
    CA2: [],
    CA3: [],
    EXAM: [],
  });
  const [mappingError, setMappingError] = useState<string | null>(null);
  const [savingMapping, setSavingMapping] = useState(false);

  const [form, setForm] = useState<{
    id: string;
    name: string;
    description: string;
    academic_year_id: string;
    term_id: string;
    pass_mark: number;
    applicable_class_levels: string[];
    applicable_subject_names: string[];
    is_default: boolean;
    is_active: boolean;
    components: EditableComponent[];
  }>({
    id: '',
    name: '',
    description: '',
    academic_year_id: '',
    term_id: '',
    pass_mark: 50,
    applicable_class_levels: [],
    applicable_subject_names: [],
    is_default: false,
    is_active: true,
    components: [],
  });

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    const res = await getAssessmentRules(tenant);
    if (res.success) {
      setRules(res.data);
      setClassLevels(res.classLevels);
      setSubjectNames(res.subjectNames);
      setAcademicYears(res.academicYears);
      setTerms(res.terms);
      setMigrationNotice(res.migrationNotice || null);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to load assessment rules.' });
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const totalWeight = round2(
    form.components.reduce((sum, c) => sum + (Number(c.weight) || 0), 0)
  );
  const caWeightTotal = round2(
    form.components
      .filter((c) => !c.is_exam && c.category !== 'exam')
      .reduce((sum, c) => sum + (Number(c.weight) || 0), 0)
  );
  const examWeightTotal = round2(
    form.components
      .filter((c) => c.is_exam || c.category === 'exam')
      .reduce((sum, c) => sum + (Number(c.weight) || 0), 0)
  );
  const isWeightValid = Math.abs(totalWeight - 100) <= 0.01 && form.components.length > 0;

  const filteredTerms = form.academic_year_id
    ? terms.filter((t) => !t.academic_year_id || t.academic_year_id === form.academic_year_id)
    : terms;

  const openCreate = () => {
    setModalError(null);
    setEditingRuleMeta(null);
    setForm({
      id: '',
      name: '',
      description: '',
      academic_year_id: academicYears[0]?.id || '',
      term_id: '',
      pass_mark: 50,
      applicable_class_levels: [],
      applicable_subject_names: [],
      is_default: rules.length === 0,
      is_active: true,
      components: [],
    });
    setIsModalOpen(true);
  };

  const openEdit = (rule: AssessmentRuleRecord) => {
    setModalError(null);
    setEditingRuleMeta({
      version: rule.version || 1,
      is_locked: Boolean(rule.is_locked),
      recorded_marks_count: rule.recorded_marks_count || 0,
    });
    setForm({
      id: rule.id,
      name: rule.name,
      description: rule.description || '',
      academic_year_id: rule.academic_year_id || '',
      term_id: rule.term_id || '',
      pass_mark: rule.pass_mark,
      applicable_class_levels: rule.applicable_class_levels,
      applicable_subject_names: rule.applicable_subject_names || [],
      is_default: rule.is_default,
      is_active: rule.is_active,
      components:
        rule.components && rule.components.length > 0
          ? toEditable(rule.components)
          : toEditable(ASSESSMENT_PRESETS[0].components),
    });
    setIsModalOpen(true);
  };

  const openMappingModal = (rule: AssessmentRuleRecord) => {
    setMappingError(null);
    const nextDraft: Record<CassTargetSlot, string[]> = {
      CA1: [],
      CA2: [],
      CA3: [],
      EXAM: [],
    };
    for (const m of rule.cass_mappings || []) {
      nextDraft[m.target_slot] = [...m.source_component_codes];
    }
    setMappingDraft(nextDraft);
    setMappingRule(rule);
  };

  const toggleMappingCode = (slot: CassTargetSlot, code: string) => {
    setMappingDraft((prev) => {
      const current = prev[slot] || [];
      const exists = current.includes(code);
      return {
        ...prev,
        [slot]: exists ? current.filter((c) => c !== code) : [...current, code],
      };
    });
  };

  const handleSaveMapping = async () => {
    if (!mappingRule) return;
    setMappingError(null);
    const payload = OFFICIAL_CASS_SLOTS.map((s) => ({
      target_slot: s.slot,
      source_component_codes: mappingDraft[s.slot] || [],
      target_max_score: s.targetMaxScore,
    }));

    const check = validateCassMapping(mappingRule.components, payload);
    if (!check.valid) {
      setMappingError(check.errors.join(' '));
      return;
    }

    setSavingMapping(true);
    const res = await saveCassMappings(tenant, mappingRule.id, payload);
    setSavingMapping(false);
    if (res.success) {
      setMappingRule(null);
      setFeedback({ type: 'success', message: 'CASS export mapping saved and validated.' });
      await loadData();
    } else {
      setMappingError(res.error || 'Could not save CASS mapping.');
    }
  };

  const handleClearMapping = async () => {
    if (!mappingRule) return;
    setSavingMapping(true);
    const res = await saveCassMappings(tenant, mappingRule.id, []);
    setSavingMapping(false);
    if (res.success) {
      setMappingRule(null);
      setFeedback({ type: 'success', message: 'CASS export mapping cleared.' });
      await loadData();
    } else {
      setMappingError(res.error || 'Could not clear CASS mapping.');
    }
  };

  const applyPreset = (presetId: string) => {
    const preset = ASSESSMENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setModalError(null);
    setForm((p) => ({
      ...p,
      name: p.name.trim() ? p.name : preset.ruleName,
      description: p.description.trim() ? p.description : preset.description,
      pass_mark: preset.passMark,
      components: toEditable(preset.components),
    }));
  };

  const addComponent = () => {
    const existingCodes = new Set(form.components.map((c) => normalizeComponentCode(c.code)));
    let nextNum = form.components.length + 1;
    while (existingCodes.has(`COMPONENT_${nextNum}`)) {
      nextNum += 1;
    }
    setForm((p) => ({
      ...p,
      components: [
        ...p.components,
        {
          localKey: makeKey(),
          code: `COMPONENT_${nextNum}`,
          label: `Assessment ${nextNum}`,
          category: 'test',
          max_score: 100,
          weight: 0,
          is_exam: false,
          is_required: true,
        },
      ],
    }));
  };

  const removeComponent = (localKey: string) => {
    setForm((p) => ({
      ...p,
      components: p.components.filter((c) => c.localKey !== localKey),
    }));
  };

  const moveComponent = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= form.components.length) return;
    setForm((p) => {
      const next = [...p.components];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...p, components: next };
    });
  };

  const updateComponent = (localKey: string, patch: Partial<EditableComponent>) => {
    setForm((p) => ({
      ...p,
      components: p.components.map((c) => {
        if (c.localKey !== localKey) return c;
        const updated = { ...c, ...patch };
        if (patch.category) {
          updated.is_exam = patch.category === 'exam';
        }
        return updated;
      }),
    }));
  };

  const toggleLevel = (lvl: string) => {
    setForm((prev) => ({
      ...prev,
      applicable_class_levels: prev.applicable_class_levels.includes(lvl)
        ? prev.applicable_class_levels.filter((l) => l !== lvl)
        : [...prev.applicable_class_levels, lvl],
    }));
  };

  const toggleSubject = (subj: string) => {
    setForm((prev) => ({
      ...prev,
      applicable_subject_names: prev.applicable_subject_names.includes(subj)
        ? prev.applicable_subject_names.filter((s) => s !== subj)
        : [...prev.applicable_subject_names, subj],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!form.name.trim()) {
      setModalError('Rule name is required.');
      return;
    }
    if (form.components.length === 0) {
      setModalError('Add at least one assessment component.');
      return;
    }
    if (!isWeightValid) {
      setModalError(`Component weights must total exactly 100% (currently ${totalWeight}%).`);
      return;
    }

    const componentsPayload = form.components.map((c, idx) => ({
      id: c.id,
      code: normalizeComponentCode(c.code || c.label),
      label: c.label.trim(),
      category: c.category,
      max_score: Number(c.max_score),
      weight: Number(c.weight),
      is_exam: Boolean(c.is_exam || c.category === 'exam'),
      is_required: c.is_required,
      sort_order: idx + 1,
    }));

    const summary = deriveSummaryWeights(componentsPayload);

    setSaving(true);
    setFeedback(null);
    const res = await saveAssessmentRule(tenant, {
      id: form.id || undefined,
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      academic_year_id: form.academic_year_id || null,
      term_id: form.term_id || null,
      ...summary,
      pass_mark: form.pass_mark,
      applicable_class_levels: form.applicable_class_levels,
      applicable_subject_names: form.applicable_subject_names,
      is_default: form.is_default,
      is_active: form.is_active,
      components: componentsPayload,
    });
    setSaving(false);

    if (res.success) {
      setIsModalOpen(false);
      setFeedback({
        type: 'success',
        message: res.revisedFromId
          ? `Created new revision (v${res.version}) while locking the previous version so historical marks remain unchanged.`
          : form.id
            ? 'Assessment scheme updated.'
            : 'Assessment scheme created.',
      });
      await loadData();
    } else {
      setModalError(res.error || 'Could not save assessment scheme.');
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const res = await deleteAssessmentRule(tenant, deleteId);
    setDeleteId(null);
    if (res.success) {
      setFeedback({ type: 'success', message: 'Assessment scheme deleted.' });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to delete assessment scheme.' });
    }
  };

  const mappingLiveCheck = mappingRule
    ? validateCassMapping(
        mappingRule.components,
        OFFICIAL_CASS_SLOTS.map((s) => ({
          target_slot: s.slot,
          source_component_codes: mappingDraft[s.slot] || [],
          target_max_score: s.targetMaxScore,
        }))
      )
    : null;

  return (
    <div className="space-y-5 sm:space-y-6 max-w-[1600px] mx-auto animate-fade-in pb-10 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div className="space-y-1 min-w-0">
          <Link
            href={`/${tenant}/admin/academics`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Academic Hub
          </Link>
          <h1 className="text-xl sm:text-2xl lg:text-[28px] font-black text-[hsl(var(--text-primary))] flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 sm:w-7 sm:h-7 text-[hsl(var(--accent))] shrink-0" />
            <span>Configurable Assessment Schemes</span>
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Configure custom CA, test, assignment, project, practical, and examination components by term, class, or subject, with explicit CASS export mapping.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Create Assessment Scheme
        </button>
      </div>

      {migrationNotice && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{migrationNotice}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-300'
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
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-16 flex items-center justify-center gap-2 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading assessment schemes…
        </div>
      ) : rules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-14 px-4 text-center space-y-2.5">
          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">
            No assessment schemes configured yet
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Create a custom scheme for your school — e.g. Tests &amp; Exam (20/20/60), Assignments + Tests + Exam (20/30/50), or MBSSE 3×10 + 70.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-1 inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" /> Create Assessment Scheme
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {rules.map((rule) => {
            const comps = rule.components || [];
            const caTotal = round2(
              comps.filter((c) => !c.is_exam && c.category !== 'exam').reduce((s, c) => s + c.weight, 0)
            );
            const examTotal = round2(
              comps.filter((c) => c.is_exam || c.category === 'exam').reduce((s, c) => s + c.weight, 0)
            );
            return (
              <div
                key={rule.id}
                className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ClipboardList className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                      <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">{rule.name}</h3>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]">
                        <GitBranch className="w-3 h-3" /> v{rule.version || 1}
                      </span>
                      {rule.is_default && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]">
                          <Star className="w-3 h-3" /> Default
                        </span>
                      )}
                      {(rule.is_locked || rule.recorded_marks_count > 0) && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300">
                          <Lock className="w-3 h-3" />{' '}
                          {rule.is_locked ? 'Archived Version' : `${rule.recorded_marks_count} marks`}
                        </span>
                      )}
                    </div>
                    {rule.description && (
                      <p className="text-xs text-[hsl(var(--text-secondary))]">{rule.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[hsl(var(--text-tertiary))]">
                      <span>Year: {rule.academic_year_name || 'All years'}</span>
                      <span>Term: {rule.term_name || 'All terms'}</span>
                      <span
                        className={`font-semibold ${
                          rule.cass_mapping_status === 'mapped'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : rule.cass_mapping_status === 'invalid'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        CASS:{' '}
                        {rule.cass_mapping_status === 'mapped'
                          ? 'Mapped'
                          : rule.cass_mapping_status === 'invalid'
                            ? 'Invalid Mapping'
                            : 'Not Mapped'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openMappingModal(rule)}
                      title="Configure CASS Export Mapping"
                      aria-label={`Map ${rule.name} to CASS`}
                      className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--accent))]"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(rule)}
                      title={rule.is_locked || rule.recorded_marks_count > 0 ? 'Create New Revision' : 'Edit Scheme'}
                      aria-label={`Edit ${rule.name}`}
                      className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--accent))]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(rule.id)}
                      disabled={Boolean(rule.is_locked || rule.recorded_marks_count > 0)}
                      title={
                        rule.is_locked || rule.recorded_marks_count > 0
                          ? 'Historical assessment schemes cannot be deleted. Deactivate them instead.'
                          : 'Delete assessment scheme'
                      }
                      aria-label={`Delete ${rule.name}`}
                      className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {comps.map((c) => (
                    <div
                      key={c.id || c.code}
                      className="p-2.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold text-[hsl(var(--text-primary))] truncate">
                          {c.label}
                        </span>
                        <span className="text-[10px] font-semibold uppercase text-[hsl(var(--text-tertiary))] shrink-0">
                          {c.is_exam ? 'Exam' : c.category}
                        </span>
                      </div>
                      <p className="text-base font-black text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                        {c.weight}%
                      </p>
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] tabular-nums">
                        Out of {c.max_score} pts
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-[hsl(var(--border)/0.6)] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="font-semibold text-[hsl(var(--text-tertiary))]">Scope:</span>
                    {rule.applicable_class_levels.length > 0 ? (
                      rule.applicable_class_levels.map((cls) => (
                        <span
                          key={cls}
                          className="px-2 py-0.5 rounded-md bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[10px] font-bold text-[hsl(var(--text-secondary))]"
                        >
                          {cls}
                        </span>
                      ))
                    ) : (
                      <span className="text-[hsl(var(--text-secondary))] font-medium">All classes</span>
                    )}
                    {rule.applicable_subject_names.length > 0 &&
                      rule.applicable_subject_names.map((sub) => (
                        <span
                          key={sub}
                          className="px-2 py-0.5 rounded-md bg-[hsl(var(--accent)/0.1)] text-[10px] font-bold text-[hsl(var(--accent))]"
                        >
                          {sub}
                        </span>
                      ))}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-bold tabular-nums whitespace-nowrap">
                    <span className="text-[hsl(var(--text-secondary))]">
                      CA {caTotal}% / Exam {examTotal}%
                    </span>
                    <span className="text-[hsl(var(--text-primary))]">
                      Pass: {rule.pass_mark}%
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit / Revise Scheme Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <form
            onSubmit={handleSave}
            className="w-full sm:max-w-3xl max-h-[94dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
                {!form.id
                  ? 'Create Assessment Scheme'
                  : editingRuleMeta && (editingRuleMeta.is_locked || editingRuleMeta.recorded_marks_count > 0)
                    ? `Create New Revision (v${editingRuleMeta.version + 1})`
                    : 'Edit Assessment Scheme'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close"
                className="p-1.5 text-[hsl(var(--text-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {editingRuleMeta && (editingRuleMeta.is_locked || editingRuleMeta.recorded_marks_count > 0) && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    This scheme already has recorded student marks (or is archived). Saving will lock v{editingRuleMeta.version} to protect historical accuracy and create v{editingRuleMeta.version + 1}.
                  </span>
                </div>
              )}

              {modalError && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 flex items-start gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <span className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1.5">
                  Start from an editable preset
                </span>
                <div className="flex flex-wrap gap-2">
                  {ASSESSMENT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--text-primary))] transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Scheme Name *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. Term 1 Assessment"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-primary))]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    placeholder="Optional note for teachers & exam officers"
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Academic Year (optional)
                  </label>
                  <select
                    value={form.academic_year_id}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, academic_year_id: e.target.value, term_id: '' }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">All academic years</option>
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Academic Term (optional)
                  </label>
                  <select
                    value={form.term_id}
                    onChange={(e) => setForm((p) => ({ ...p, term_id: e.target.value }))}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">All terms</option>
                    {filteredTerms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      Assessment Components
                    </span>
                    <span className="ml-2 text-[11px] text-[hsl(var(--text-secondary))] tabular-nums">
                      (Coursework/CA: {caWeightTotal}% • Exam: {examWeightTotal}%)
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-black tabular-nums ${
                        isWeightValid
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      Total: {totalWeight}% / 100%
                    </span>
                    <button
                      type="button"
                      onClick={addComponent}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] text-[11px] font-bold hover:bg-[hsl(var(--accent))] hover:text-white transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Component
                    </button>
                  </div>
                </div>

                {form.components.length === 0 && (
                  <p className="rounded-lg border border-dashed border-[hsl(var(--border))] p-3 text-xs text-[hsl(var(--text-secondary))]">
                    Start with an empty scheme: add the assessment components your school uses, or choose an optional preset above. No CA structure is assumed.
                  </p>
                )}

                <div className="space-y-2">
                  {form.components.map((comp, idx) => (
                    <div
                      key={comp.localKey}
                      className="grid grid-cols-12 gap-2 items-end p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]"
                    >
                      <div className="col-span-6 sm:col-span-3">
                        <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] mb-1">
                          Label
                        </label>
                        <input
                          required
                          type="text"
                          value={comp.label}
                          onChange={(e) => {
                            const label = e.target.value;
                            updateComponent(comp.localKey, {
                              label,
                              code:
                                comp.id || comp.code
                                  ? comp.code
                                  : normalizeComponentCode(label),
                            });
                          }}
                          className="w-full min-h-[38px] px-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] mb-1">
                          Code
                        </label>
                        <input
                          required
                          type="text"
                          value={comp.code}
                          onChange={(e) =>
                            updateComponent(comp.localKey, {
                              code: normalizeComponentCode(e.target.value),
                            })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-mono font-bold text-[hsl(var(--text-primary))]"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] mb-1">
                          Category
                        </label>
                        <select
                          value={comp.category}
                          onChange={(e) =>
                            updateComponent(comp.localKey, {
                              category: e.target.value as AssessmentComponentCategory,
                            })
                          }
                          className="w-full min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                        >
                          {ASSESSMENT_COMPONENT_CATEGORIES.map((cat) => (
                            <option key={cat.value} value={cat.value}>
                              {cat.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-3 sm:col-span-2">
                        <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] mb-1">
                          Max Score
                        </label>
                        <input
                          type="number"
                          min={0.5}
                          max={1000}
                          step="0.5"
                          value={comp.max_score}
                          onChange={(e) =>
                            updateComponent(comp.localKey, {
                              max_score: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums text-center"
                        />
                      </div>

                      <div className="col-span-3 sm:col-span-1">
                        <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] mb-1">
                          Weight %
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={comp.weight}
                          onChange={(e) =>
                            updateComponent(comp.localKey, {
                              weight: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full min-h-[38px] px-1.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums text-center"
                        />
                      </div>

                      <div className="col-span-12 sm:col-span-2 flex items-center justify-end gap-1 pb-0.5">
                        <button
                          type="button"
                          onClick={() => moveComponent(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move ${comp.label} up`}
                          className="p-2 rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] disabled:opacity-30 hover:bg-[hsl(var(--bg-secondary))]"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveComponent(idx, 1)}
                          disabled={idx === form.components.length - 1}
                          aria-label={`Move ${comp.label} down`}
                          className="p-2 rounded-lg border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] disabled:opacity-30 hover:bg-[hsl(var(--bg-secondary))]"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeComponent(comp.localKey)}
                          aria-label={`Remove ${comp.label}`}
                          className="p-2 rounded-lg border border-[hsl(var(--border))] text-rose-500 disabled:opacity-30 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Pass Mark (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={form.pass_mark}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        pass_mark: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm font-bold text-[hsl(var(--text-primary))] tabular-nums"
                  />
                </div>
                <label className="flex items-center gap-2 min-h-[42px] px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] cursor-pointer text-xs font-bold text-[hsl(var(--text-primary))]">
                  <input
                    type="checkbox"
                    checked={form.is_default}
                    onChange={(e) => setForm((p) => ({ ...p, is_default: e.target.checked }))}
                    className="rounded"
                  />
                  <span>Set as Default Scheme</span>
                </label>
              </div>

              {classLevels.length > 0 && (
                <div>
                  <span className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1.5">
                    Applicable Classes (leave empty for all)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {classLevels.map((lvl) => {
                      const active = form.applicable_class_levels.includes(lvl);
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => toggleLevel(lvl)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                            active
                              ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))]'
                              : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]'
                          }`}
                        >
                          {lvl}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {subjectNames.length > 0 && (
                <div>
                  <span className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1.5">
                    Applicable Subjects (leave empty for all)
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {subjectNames.map((subj) => {
                      const active = form.applicable_subject_names.includes(subj);
                      return (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => toggleSubject(subj)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                            active
                              ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))]'
                              : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]'
                          }`}
                        >
                          {subj}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !isWeightValid}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingRuleMeta && (editingRuleMeta.is_locked || editingRuleMeta.recorded_marks_count > 0)
                  ? `Save as v${editingRuleMeta.version + 1}`
                  : 'Save Scheme'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit CASS Format Mapping Modal */}
      {mappingRule && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full sm:max-w-xl max-h-[90dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <div>
                <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
                  CASS Export Mapping
                </h3>
                <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                  Map <span className="font-bold">{mappingRule.name}</span> to official CASS slots (10 / 10 / 10 / 70).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMappingRule(null)}
                aria-label="Close"
                className="p-1.5 text-[hsl(var(--text-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {(mappingError || (mappingLiveCheck && !mappingLiveCheck.valid)) && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-1 text-xs text-amber-800 dark:text-amber-300">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {mappingError || 'Mapping does not yet match official CASS requirements:'}
                  </p>
                  {!mappingError &&
                    mappingLiveCheck?.errors.map((err, i) => (
                      <p key={i} className="pl-5">• {err}</p>
                    ))}
                </div>
              )}

              {OFFICIAL_CASS_SLOTS.map((slot) => {
                const selectedCodes = mappingDraft[slot.slot] || [];
                const eligibleComps = mappingRule.components.filter((c) =>
                  slot.isExam ? c.is_exam || c.category === 'exam' : !(c.is_exam || c.category === 'exam')
                );
                return (
                  <div
                    key={slot.slot}
                    className="p-3.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))] space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black text-[hsl(var(--text-primary))]">{slot.label}</span>
                      <span className="text-[11px] font-semibold text-[hsl(var(--text-tertiary))] tabular-nums">
                        Required weight: {slot.targetMaxScore}%
                      </span>
                    </div>
                    {eligibleComps.length === 0 ? (
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        No eligible components in this scheme for {slot.slot}.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {eligibleComps.map((c) => {
                          const checked = selectedCodes.includes(c.code);
                          return (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => toggleMappingCode(slot.slot, c.code)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                checked
                                  ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))]'
                                  : 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]'
                              }`}
                            >
                              {c.label} ({c.weight}%)
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={handleClearMapping}
                disabled={savingMapping}
                className="min-h-[40px] px-3 rounded-xl text-xs font-bold text-rose-500 hover:bg-rose-500/10"
              >
                Clear Mapping
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMappingRule(null)}
                  className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveMapping}
                  disabled={savingMapping || !mappingLiveCheck?.valid}
                  className="inline-flex items-center gap-2 min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingMapping && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save CASS Mapping
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-[hsl(var(--text-primary))]">
              Delete Assessment Scheme?
            </h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              This scheme will be removed. Historical student component marks keep their saved snapshots.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteId(null)}
                className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="min-h-[40px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
