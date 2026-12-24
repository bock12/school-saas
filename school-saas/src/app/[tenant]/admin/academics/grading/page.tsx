'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  BarChart3, Plus, Shield, ArrowLeft, Edit3, Trash2, X,
  Loader2, AlertCircle, CheckCircle2, Star
} from 'lucide-react';
import {
  getGradingSchemes,
  saveGradingScheme,
  deleteGradingScheme,
  type GradingSchemeRecord,
  type GradingBandInput,
} from '@/app/actions/academics-hub';

const WAEC_TEMPLATE: GradingBandInput[] = [
  { letter: 'A1', min_score: 75, max_score: 100, gpa_points: 4.0, remark: 'Excellent', is_pass: true },
  { letter: 'B2', min_score: 70, max_score: 74, gpa_points: 3.6, remark: 'Very Good', is_pass: true },
  { letter: 'B3', min_score: 65, max_score: 69, gpa_points: 3.2, remark: 'Good', is_pass: true },
  { letter: 'C4', min_score: 60, max_score: 64, gpa_points: 2.8, remark: 'Credit', is_pass: true },
  { letter: 'C5', min_score: 55, max_score: 59, gpa_points: 2.4, remark: 'Credit', is_pass: true },
  { letter: 'C6', min_score: 50, max_score: 54, gpa_points: 2.0, remark: 'Credit', is_pass: true },
  { letter: 'D7', min_score: 45, max_score: 49, gpa_points: 1.5, remark: 'Pass', is_pass: true },
  { letter: 'E8', min_score: 40, max_score: 44, gpa_points: 1.0, remark: 'Pass', is_pass: true },
  { letter: 'F9', min_score: 0, max_score: 39, gpa_points: 0.0, remark: 'Fail', is_pass: false },
];

const GPA4_TEMPLATE: GradingBandInput[] = [
  { letter: 'A', min_score: 90, max_score: 100, gpa_points: 4.0, remark: 'Excellent', is_pass: true },
  { letter: 'B', min_score: 80, max_score: 89, gpa_points: 3.0, remark: 'Good', is_pass: true },
  { letter: 'C', min_score: 70, max_score: 79, gpa_points: 2.0, remark: 'Satisfactory', is_pass: true },
  { letter: 'D', min_score: 60, max_score: 69, gpa_points: 1.0, remark: 'Pass', is_pass: true },
  { letter: 'F', min_score: 0, max_score: 59, gpa_points: 0.0, remark: 'Fail', is_pass: false },
];

export default function GradingSystemsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [schemes, setSchemes] = useState<GradingSchemeRecord[]>([]);
  const [activeId, setActiveId] = useState('');
  const [loading, setLoading] = useState(true);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    id: string;
    name: string;
    scale_type: 'waec_9' | 'gpa_4' | 'gpa_5' | 'percentage' | 'custom';
    description: string;
    is_default: boolean;
    bands: GradingBandInput[];
  }>({
    id: '',
    name: '',
    scale_type: 'waec_9',
    description: '',
    is_default: false,
    bands: WAEC_TEMPLATE.map(b => ({ ...b })),
  });

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    const res = await getGradingSchemes(tenant);
    if (res.success) {
      setSchemes(res.data);
      setMigrationNotice(res.migrationNotice || null);
      setActiveId(prev => {
        if (prev && res.data.some(s => s.id === prev)) return prev;
        return res.data[0]?.id || '';
      });
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to load grading schemes.' });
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

  const activeScheme = schemes.find(s => s.id === activeId) || schemes[0] || null;

  const openCreate = () => {
    setForm({
      id: '',
      name: '',
      scale_type: 'waec_9',
      description: '',
      is_default: schemes.length === 0,
      bands: WAEC_TEMPLATE.map(b => ({ ...b })),
    });
    setIsModalOpen(true);
  };

  const openEdit = (s: GradingSchemeRecord) => {
    setForm({
      id: s.id,
      name: s.name,
      scale_type: s.scale_type,
      description: s.description || '',
      is_default: s.is_default,
      bands: s.bands.map(b => ({
        letter: b.letter,
        min_score: b.min_score,
        max_score: b.max_score,
        gpa_points: b.gpa_points,
        remark: b.remark,
        is_pass: b.is_pass,
      })),
    });
    setIsModalOpen(true);
  };

  const updateBand = <K extends keyof GradingBandInput>(idx: number, key: K, value: GradingBandInput[K]) => {
    setForm(prev => ({
      ...prev,
      bands: prev.bands.map((b, i) => (i === idx ? { ...b, [key]: value } : b)),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveGradingScheme(tenant, {
      id: form.id || undefined,
      name: form.name,
      scale_type: form.scale_type,
      description: form.description || undefined,
      is_default: form.is_default,
      bands: form.bands,
    });
    setSaving(false);
    if (res.success) {
      setIsModalOpen(false);
      if (res.id) setActiveId(res.id);
      setFeedback({ type: 'success', message: form.id ? 'Grading scheme updated.' : 'Grading scheme created.' });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to save grading scheme.' });
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const res = await deleteGradingScheme(tenant, deleteId);
    setDeleteId(null);
    if (res.success) {
      setFeedback({ type: 'success', message: 'Grading scheme deleted.' });
      await loadData();
    } else {
      setFeedback({ type: 'error', message: res.error || 'Failed to delete grading scheme.' });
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
            <BarChart3 className="w-6 h-6 sm:w-7 sm:h-7 text-[hsl(var(--accent))] shrink-0" />
            <span>Grading Schemes &amp; GPAs</span>
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))]">
            Configure WAEC 9-point, GPA 4.0, or custom grade boundaries and qualitative remarks.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Define Grading Scheme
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
          <Loader2 className="w-4 h-4 animate-spin" /> Loading grading schemes…
        </div>
      ) : schemes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] py-14 px-4 text-center space-y-2.5">
          <p className="text-sm font-bold text-[hsl(var(--text-primary))]">No grading schemes configured yet</p>
          <p className="text-xs text-[hsl(var(--text-secondary))]">
            Create a grading scheme using the WAEC 9-point template, GPA 4.0 template, or custom grade bands.
          </p>
          <button type="button" onClick={openCreate} className="mt-1 inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold">
            <Plus className="w-4 h-4" /> Define Grading Scheme
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {schemes.map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveId(s.id)}
                  className={`min-h-[40px] sm:min-h-[36px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 border transition-colors ${
                    activeScheme?.id === s.id
                      ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))]'
                      : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                  }`}
                >
                  {s.is_default && <Star className="w-3 h-3 shrink-0" />}
                  <span>{s.name}</span>
                </button>
              ))}
            </div>

            {activeScheme && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(activeScheme)}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--accent))]"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteId(activeScheme.id)}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            )}
          </div>

          {activeScheme && (
            <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)]">
                      {['Letter Grade', 'Percentage Range', 'GPA Points', 'Qualitative Remark', 'Outcome'].map(h => (
                        <th key={h} className="text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[hsl(var(--border)/0.6)]">
                    {activeScheme.bands.map(g => (
                      <tr key={g.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.3)] transition-colors">
                        <td className="px-5 py-3.5 text-sm font-black text-[hsl(var(--text-primary))] font-mono">{g.letter}</td>
                        <td className="px-5 py-3.5 text-xs font-semibold text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                          {g.min_score}% – {g.max_score}%
                        </td>
                        <td className="px-5 py-3.5 text-xs font-bold text-[hsl(var(--text-primary))] font-mono tabular-nums">{g.gpa_points.toFixed(1)}</td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                          <span className="inline-flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                            {g.remark || '—'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                              g.is_pass
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                                : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20'
                            }`}
                          >
                            {g.is_pass ? 'Pass' : 'Fail'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Create / Edit Grading Scheme Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm">
          <form onSubmit={handleSave} className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))]">
              <h3 className="text-base font-black text-[hsl(var(--text-primary))]">{form.id ? 'Edit Grading Scheme' : 'Define Grading Scheme'}</h3>
              <button type="button" onClick={() => setIsModalOpen(false)} aria-label="Close" className="p-1.5 text-[hsl(var(--text-tertiary))]"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setForm(p => ({ ...p, name: p.name || 'WAEC 9-Point Scale', scale_type: 'waec_9', bands: WAEC_TEMPLATE.map(b => ({ ...b })) }))} className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))]">
                  Load WAEC 9-Point Template
                </button>
                <button type="button" onClick={() => setForm(p => ({ ...p, name: p.name || 'GPA 4.0 Scale', scale_type: 'gpa_4', bands: GPA4_TEMPLATE.map(b => ({ ...b })) }))} className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-bold text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--accent))]">
                  Load GPA 4.0 Template
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Scheme Name *</label>
                  <input required type="text" placeholder="e.g. WAEC 9-Point Scale" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))]" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">Scale Type</label>
                  <select value={form.scale_type} onChange={e => setForm(p => ({ ...p, scale_type: e.target.value as typeof form.scale_type }))} className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))]">
                    <option value="waec_9">WAEC 9-Point (A1–F9)</option>
                    <option value="gpa_4">GPA 4.0 Scale</option>
                    <option value="gpa_5">GPA 5.0 Scale</option>
                    <option value="percentage">Percentage Only</option>
                    <option value="custom">Custom Scale</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-primary))] cursor-pointer">
                <input type="checkbox" checked={form.is_default} onChange={e => setForm(p => ({ ...p, is_default: e.target.checked }))} />
                Set as default school grading scheme
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Grade Bands ({form.bands.length})</span>
                  <button
                    type="button"
                    onClick={() => setForm(p => ({ ...p, bands: [...p.bands, { letter: '', min_score: 0, max_score: 0, gpa_points: 0, remark: '', is_pass: true }] }))}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[hsl(var(--accent))]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Band
                  </button>
                </div>

                <div className="space-y-2">
                  {form.bands.map((b, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center p-2 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border)/0.6)]">
                      <input type="text" placeholder="A1" value={b.letter} onChange={e => updateBand(idx, 'letter', e.target.value)} className="col-span-2 min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-mono font-bold text-[hsl(var(--text-primary))]" />
                      <input type="number" placeholder="Min" min={0} max={100} value={b.min_score} onChange={e => updateBand(idx, 'min_score', Number(e.target.value))} className="col-span-2 min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold tabular-nums text-[hsl(var(--text-primary))]" />
                      <input type="number" placeholder="Max" min={0} max={100} value={b.max_score} onChange={e => updateBand(idx, 'max_score', Number(e.target.value))} className="col-span-2 min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold tabular-nums text-[hsl(var(--text-primary))]" />
                      <input type="number" step="0.1" placeholder="GPA" value={b.gpa_points} onChange={e => updateBand(idx, 'gpa_points', Number(e.target.value))} className="col-span-2 min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-mono tabular-nums text-[hsl(var(--text-primary))]" />
                      <input type="text" placeholder="Remark" value={b.remark} onChange={e => updateBand(idx, 'remark', e.target.value)} className="col-span-3 min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))]" />
                      <button
                        type="button"
                        onClick={() => setForm(p => ({ ...p, bands: p.bands.filter((_, i) => i !== idx) }))}
                        aria-label="Remove band"
                        className="col-span-1 flex items-center justify-center p-1.5 text-[hsl(var(--text-tertiary))] hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-4 border-t border-[hsl(var(--border))]">
              <button type="button" onClick={() => setIsModalOpen(false)} className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]">Cancel</button>
              <button type="submit" disabled={saving || form.bands.length === 0} className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Save Scheme
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 space-y-4 shadow-2xl">
            <h3 className="text-base font-black text-[hsl(var(--text-primary))]">Delete Grading Scheme?</h3>
            <p className="text-xs text-[hsl(var(--text-secondary))]">This scheme and all its grade bands will be permanently removed.</p>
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
