'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ClipboardList, Plus, ArrowLeft, Edit3, Trash2, X, Loader2,
  AlertCircle, CheckCircle2, Star
} from 'lucide-react';
import {
  getAssessmentRules,
  saveAssessmentRule,
  deleteAssessmentRule,
  type AssessmentRuleRecord,
} from '@/app/actions/academics-hub';

export default function AssessmentRulesPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [rules, setRules] = useState<AssessmentRuleRecord[]>([]);
  const [classLevels, setClassLevels] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({
    id: '',
    name: '',
    description: '',
    assignments_weight: 10,
    project_weight: 10,
    ca_weight: 20,
    final_exam_weight: 60,
    pass_mark: 50,
    applicable_class_levels: [] as string[],
    is_default: false,
    is_active: true,
  });

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    const res = await getAssessmentRules(tenant);
    if (res.success) {
      setRules(res.data);
      setClassLevels(res.classLevels);
      setMigrationNotice(res.migrationNotice || null);
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to load assessment rules.' });
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalWeight =
    (Number(form.assignments_weight) || 0) +
    (Number(form.project_weight) || 0) +
    (Number(form.ca_weight) || 0) +
    (Number(form.final_exam_weight) || 0);

  const openCreate = () => {
    setForm({
      id: '',
      name: '',
      description: '',
      assignments_weight: 0,
      project_weight: 0,
      ca_weight: 40,
      final_exam_weight: 60,
      pass_mark: 50,
      applicable_class_levels: [],
      is_default: rules.length === 0,
      is_active: true,
    });
    setIsModalOpen(true);
  };

  const openEdit = (rule: AssessmentRuleRecord) => {
    setForm({
      id: rule.id,
      name: rule.name,
      description: rule.description || '',
      assignments_weight: rule.assignments_weight,
      project_weight: rule.project_weight,
      ca_weight: rule.ca_weight,
      final_exam_weight: rule.final_exam_weight,
      pass_mark: rule.pass_mark,
      applicable_class_levels: rule.applicable_class_levels,
      is_default: rule.is_default,
      is_active: rule.is_active,
    });
    setIsModalOpen(true);
  };

  const toggleLevel = (lvl: string) => {
    setForm(prev => ({
      ...prev,
      applicable_class_levels: prev.applicable_class_levels.includes(lvl)
        ? prev.applicable_class_levels.filter(l => l !== lvl)
        : [...prev.applicable_class_levels, lvl],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totalWeight !== 100) {
      setFeedback({ type: 'error', message: `Weightings must sum to 100% (currently ${totalWeight}%).` });
      return;
    }
    setSaving(true);
    setFeedback(null);
    const res = await saveAssessmentRule(tenant, {
      ...form,
      id: form.id || undefined,
    });
    setSaving(false);
    if (res.success) {
      setIsModalOpen(false);
      setFeedback({ type: 'success', message: form.id ? 'Assessment rule updated.' : 'Assessment rule created.' });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Could not save assessment rule.' });
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const res = await deleteAssessmentRule(tenant, deleteId);
    setDeleteId(null);
    if (res.success) {
      setFeedback({ type: 'success', message: 'Assessment rule deleted.' });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to delete assessment rule.' });
    }
  };

  const applyPreset = (preset: 'mbsse' | 'detailed') => {
    if (preset === 'mbsse') {
      setForm(p => ({ ...p, name: p.name || 'MBSSE Standard (40% CA / 60% Exam)', assignments_weight: 0, project_weight: 0, ca_weight: 40, final_exam_weight: 60, pass_mark: 50 }));
    } else {
      setForm(p => ({ ...p, name: p.name || 'Detailed Term Assessment', assignments_weight: 10, project_weight: 10, ca_weight: 20, final_exam_weight: 60, pass_mark: 50 }));
    }
  };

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
            <span>Assessment Weighting Rules</span>
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Configure how assignments, projects, continuous assessment tests, and final exams combine into final scores.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Define Assessment Rule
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
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {feedback.message}
          </span>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-16 flex items-center justify-center gap-2 text-sm text-[hsl(var(--text-secondary))]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading assessment rules…
        </div>
      ) : rules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-14 px-4 text-center space-y-2.5">
          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No assessment weighting rules configured</p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Create a rule (such as MBSSE 40% CA / 60% Exam) so final grades calculate consistently.
          </p>
          <button type="button" onClick={openCreate} className="mt-1 inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold">
            <Plus className="w-4 h-4" /> Define Assessment Rule
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {rules.map(rule => (
            <div key={rule.id} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                    <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">{rule.name}</h3>
                    {rule.is_default && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]">
                        <Star className="w-3 h-3" /> Default
                      </span>
                    )}
                  </div>
                  {rule.description && (
                    <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">{rule.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => openEdit(rule)} aria-label={`Edit ${rule.name}`} className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--accent))]">
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => setDeleteId(rule.id)} aria-label={`Delete ${rule.name}`} className="p-2 rounded-lg text-[hsl(var(--text-secondary))] hover:bg-rose-500/10 hover:text-rose-500">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                {[
                  { label: 'Assignments', val: rule.assignments_weight },
                  { label: 'Projects', val: rule.project_weight },
                  { label: 'CA Tests', val: rule.ca_weight },
                  { label: 'Final Exam', val: rule.final_exam_weight },
                ].map(item => (
                  <div key={item.label} className="p-2.5 rounded-xl bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border))]">
                    <span className="text-[10px] font-semibold text-[hsl(var(--text-tertiary))] block">{item.label}</span>
                    <p className="text-base font-black text-[hsl(var(--text-primary))] tabular-nums mt-0.5">{item.val}%</p>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-[hsl(var(--border)/0.6)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-semibold text-[hsl(var(--text-tertiary))]">Applies to:</span>
                  {rule.applicable_class_levels.length > 0 ? (
                    rule.applicable_class_levels.map(cls => (
                      <span key={cls} className="px-2 py-0.5 rounded-md bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[10px] font-bold text-[hsl(var(--text-secondary))]">
                        {cls}
                      </span>
                    ))
                  ) : (
                    <span className="text-[hsl(var(--text-secondary))] font-medium">All grades</span>
                  )}
                </div>
                <span className="text-[11px] font-bold text-[hsl(var(--text-primary))] tabular-nums whitespace-nowrap">
                  Pass Mark: {rule.pass_mark}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <form onSubmit={handleSave} className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">{form.id ? 'Edit Assessment Rule' : 'Define Assessment Rule'}</h3>
              <button type="button" onClick={() => setIsModalOpen(false)} aria-label="Close" className="p-1.5 text-[hsl(var(--text-tertiary))]"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => applyPreset('mbsse')} className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))]">
                  Use MBSSE Preset (40/60)
                </button>
                <button type="button" onClick={() => applyPreset('detailed')} className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))]">
                  Use Detailed (10/10/20/60)
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Rule Name *</label>
                <input required type="text" placeholder="e.g. Senior Secondary Standard" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))]" />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Description</label>
                <input type="text" placeholder="Optional note for teachers & exam officers" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))]" />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Component Weights</span>
                  <span className={`font-black tabular-nums ${totalWeight === 100 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    Total: {totalWeight}% / 100%
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { key: 'assignments_weight' as const, label: 'Assignments %' },
                    { key: 'project_weight' as const, label: 'Projects %' },
                    { key: 'ca_weight' as const, label: 'CA Tests %' },
                    { key: 'final_exam_weight' as const, label: 'Final Exam %' },
                  ].map(field => (
                    <div key={field.key}>
                      <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] mb-1">{field.label}</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={form[field.key]}
                        onChange={e => setForm(p => ({ ...p, [field.key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))}
                        className="w-full min-h-[44px] px-2.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums text-center"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Pass Mark (%)</label>
                  <input type="number" min={0} max={100} value={form.pass_mark} onChange={e => setForm(p => ({ ...p, pass_mark: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums" />
                </div>
                <label className="flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] cursor-pointer text-xs font-bold text-[hsl(var(--text-primary))]">
                  <input type="checkbox" checked={form.is_default} onChange={e => setForm(p => ({ ...p, is_default: e.target.checked }))} className="rounded" />
                  <span>Set as Default Rule</span>
                </label>
              </div>

              {classLevels.length > 0 && (
                <div>
                  <span className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1.5">Applicable Grades (leave empty for all)</span>
                  <div className="flex flex-wrap gap-1.5">
                    {classLevels.map(lvl => {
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
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setIsModalOpen(false)} className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">Cancel</button>
              <button type="submit" disabled={saving || totalWeight !== 100} className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save Rule
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Delete Assessment Rule?</h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">This weighting rule will be permanently removed.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteId(null)} className="min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">Cancel</button>
              <button type="button" onClick={handleDelete} className="min-h-[40px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
