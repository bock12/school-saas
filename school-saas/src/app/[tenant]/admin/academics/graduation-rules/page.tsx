'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { GraduationCap, Layers, Plus, RefreshCw, ShieldCheck, TrendingUp, X } from 'lucide-react';
import {
  createLifecyclePolicy,
  getLifecyclePolicies,
  type LifecyclePolicyRecord,
} from '@/lib/actions/graduation';
import type { LifecyclePolicyType, ThresholdMode } from '@/lib/graduation/eligibility-engine';

const TYPE_META: Record<LifecyclePolicyType, { label: string; icon: typeof GraduationCap }> = {
  formal_graduation: { label: 'Formal Graduation', icon: GraduationCap },
  stage_completion: { label: 'Stage Completion', icon: Layers },
  promotion: { label: 'Promotion', icon: TrendingUp },
};

export default function GraduationRulesPage() {
  const params = useParams();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [activeType, setActiveType] = useState<LifecyclePolicyType | 'all'>('all');
  const [policies, setPolicies] = useState<LifecyclePolicyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [showModal, setShowModal] = useState(false);

  const [form, setForm] = useState<{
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
  }>({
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
  });

  const loadPolicies = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    const res = await getLifecyclePolicies(
      tenantSlug,
      activeType === 'all' ? undefined : activeType,
    );
    if (res.success) {
      setPolicies(res.data);
    } else if (res.error) {
      setFeedback({ type: 'error', message: res.error });
    }
    setLoading(false);
  }, [tenantSlug, activeType]);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const res = await createLifecyclePolicy(tenantSlug, {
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
    });

    setSaving(false);
    if (res.success) {
      setShowModal(false);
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

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Completion &amp; Graduation Policies
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Configure versioned academic thresholds, compulsory subjects, clearances, and dual-control approval rules shared across promotion, stage completion, and graduation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void loadPolicies()}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" /> New Policy Version
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[hsl(var(--border))] pb-2">
        {(['all', 'formal_graduation', 'stage_completion', 'promotion'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setActiveType(t)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeType === t
                ? 'bg-[hsl(var(--accent))] text-white'
                : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            {t === 'all' ? 'All Policies' : TYPE_META[t].label}
          </button>
        ))}
      </div>

      {policies.length === 0 ? (
        <div className="glass-card p-10 text-center space-y-3">
          <GraduationCap className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
            No lifecycle policies configured yet
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            Create versioned policies for formal graduation, intermediate stage completions (Primary 6 / JSS 3), or class promotions. Existing finalized records keep their own policy snapshot.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              onClick={() => setShowModal(true)}
              className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold"
            >
              Create First Policy
            </button>
            <Link
              href={`/${tenantSlug}/admin/students/graduation`}
              className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
            >
              Graduation Workspace
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {policies.map((policy) => {
            const meta = TYPE_META[policy.policy_type];
            const Icon = meta.icon;
            const rules = policy.rule_payload;
            return (
              <div key={policy.id} className="glass-card p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-5 h-5 text-[hsl(var(--accent))] shrink-0" />
                    <div>
                      <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                        {policy.name}
                      </h3>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        {meta.label} · Version {policy.version}
                        {policy.stage_code ? ` · ${policy.stage_code}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400">
                    {policy.is_active ? 'Active' : 'Archived'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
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
            className="glass-card mx-auto my-2 flex w-full max-w-3xl flex-col overflow-hidden rounded-2xl p-0 sm:my-4 sm:max-h-[calc(100dvh-2rem)]"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.92)] px-4 py-4 backdrop-blur sm:px-6">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[hsl(var(--text-primary))] sm:text-lg">
                  Define Versioned Lifecycle Policy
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
            <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
              <label className="min-w-0 space-y-1 md:col-span-2">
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

              <label className="space-y-1">
                <span className="text-[hsl(var(--text-secondary))] font-medium">Max Failed Subjects</span>
                <input
                  type="number"
                  value={form.maxFailedSubjects}
                  onChange={(e) => setForm({ ...form, maxFailedSubjects: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                />
              </label>

              <label className="min-w-0 space-y-1 md:col-span-2">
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

            <div className="grid grid-cols-1 gap-2 pt-2 text-xs text-[hsl(var(--text-secondary))] lg:grid-cols-3">
              <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-3 leading-relaxed lg:col-span-1">
                <input
                  type="checkbox"
                  checked={form.requireFeeClearance}
                  onChange={(e) => setForm({ ...form, requireFeeClearance: e.target.checked })}
                />
                Require financial clearance separately from academic eligibility
              </label>
              <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-3 leading-relaxed lg:col-span-1">
                <input
                  type="checkbox"
                  checked={form.blockOnMalpracticeHold}
                  onChange={(e) => setForm({ ...form, blockOnMalpracticeHold: e.target.checked })}
                />
                Hold eligibility when an open malpractice case exists
              </label>
              <label className="flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] p-3 leading-relaxed lg:col-span-1">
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
                {saving ? 'Saving...' : 'Save Policy Version'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
