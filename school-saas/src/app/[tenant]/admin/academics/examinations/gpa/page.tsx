'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Plus,
  Shield,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Star,
  Trash2,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  getGradingSchemes,
  saveGradingScheme,
  deleteGradingScheme,
  type GradingSchemeRecord,
  type GradingBandInput,
} from '@/app/actions/academics-hub';
import { activateDefaultGradingScheme } from '@/app/actions/examinations';

const PRESET_GPA_4: GradingBandInput[] = [
  { letter: 'A', min_score: 80, max_score: 100, gpa_points: 4.0, remark: 'Excellent', is_pass: true },
  { letter: 'B', min_score: 70, max_score: 79.99, gpa_points: 3.3, remark: 'Very Good', is_pass: true },
  { letter: 'C', min_score: 60, max_score: 69.99, gpa_points: 2.7, remark: 'Credit', is_pass: true },
  { letter: 'D', min_score: 50, max_score: 59.99, gpa_points: 2.0, remark: 'Pass', is_pass: true },
  { letter: 'F', min_score: 0, max_score: 49.99, gpa_points: 0.0, remark: 'Fail', is_pass: false },
];

const PRESET_WAEC_9: GradingBandInput[] = [
  { letter: 'A1', min_score: 75, max_score: 100, gpa_points: 4.0, remark: 'Excellent', is_pass: true },
  { letter: 'B2', min_score: 70, max_score: 74.99, gpa_points: 3.6, remark: 'Very Good', is_pass: true },
  { letter: 'B3', min_score: 65, max_score: 69.99, gpa_points: 3.2, remark: 'Good', is_pass: true },
  { letter: 'C4', min_score: 60, max_score: 64.99, gpa_points: 2.8, remark: 'Credit', is_pass: true },
  { letter: 'C5', min_score: 55, max_score: 59.99, gpa_points: 2.4, remark: 'Credit', is_pass: true },
  { letter: 'C6', min_score: 50, max_score: 54.99, gpa_points: 2.0, remark: 'Credit', is_pass: true },
  { letter: 'D7', min_score: 45, max_score: 49.99, gpa_points: 1.5, remark: 'Pass', is_pass: true },
  { letter: 'E8', min_score: 40, max_score: 44.99, gpa_points: 1.0, remark: 'Pass', is_pass: true },
  { letter: 'F9', min_score: 0, max_score: 39.99, gpa_points: 0.0, remark: 'Fail', is_pass: false },
];

export default function GPAPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [schemes, setSchemes] = useState<GradingSchemeRecord[]>([]);
  const [selectedSchemeId, setSelectedSchemeId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);

  // Modal state for creating or adding a GPA band/scheme
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [schemeName, setSchemeName] = useState('Standard 4.0 GPA Scale');
  const [scaleType, setScaleType] = useState<'gpa_4' | 'waec_9' | 'gpa_5' | 'percentage' | 'custom'>('gpa_4');
  const [schemeDesc, setSchemeDesc] = useState('School-wide GPA & grade point calculation bands');
  const [isDefault, setIsDefault] = useState(true);
  const [draftBands, setDraftBands] = useState<GradingBandInput[]>(PRESET_GPA_4);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const loadSchemes = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getGradingSchemes(tenant);
    if (res.success) {
      setSchemes(res.data);
      setMigrationNotice(res.migrationNotice || null);
      if (res.data.length > 0) {
        setSelectedSchemeId((prev) => {
          if (prev && res.data.some((s) => s.id === prev)) return prev;
          const def = res.data.find((s) => s.is_default) || res.data[0];
          return def.id;
        });
      }
    } else {
      setError(res.error || 'Failed to load GPA grading schemes.');
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSchemes();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSchemes]);

  const activeScheme = schemes.find((s) => s.id === selectedSchemeId) || schemes[0] || null;

  const openModalForNew = () => {
    setSchemeName('Standard 4.0 GPA Scale');
    setScaleType('gpa_4');
    setSchemeDesc('School-wide GPA & grade point calculation bands');
    setIsDefault(schemes.length === 0);
    setDraftBands([...PRESET_GPA_4]);
    setShowCreateModal(true);
  };

  const openModalToAddBand = () => {
    if (!activeScheme) {
      openModalForNew();
      return;
    }
    setSchemeName(activeScheme.name);
    setScaleType(activeScheme.scale_type);
    setSchemeDesc(activeScheme.description || '');
    setIsDefault(activeScheme.is_default);
    setDraftBands([
      ...activeScheme.bands.map((b) => ({
        letter: b.letter,
        min_score: b.min_score,
        max_score: b.max_score,
        gpa_points: b.gpa_points,
        remark: b.remark,
        is_pass: b.is_pass,
      })),
      { letter: '', min_score: 0, max_score: 0, gpa_points: 0, remark: '', is_pass: true },
    ]);
    setShowCreateModal(true);
  };

  const handleSaveScheme = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const editExisting =
      activeScheme && activeScheme.name.trim().toLowerCase() === schemeName.trim().toLowerCase()
        ? activeScheme.id
        : undefined;

    const res = await saveGradingScheme(tenant, {
      id: editExisting,
      name: schemeName,
      scale_type: scaleType,
      description: schemeDesc,
      is_default: isDefault,
      bands: draftBands,
    });
    if (res.success) {
      setNotice('GPA grading configuration saved to database.');
      setShowCreateModal(false);
      await loadSchemes();
      if (res.id) setSelectedSchemeId(res.id);
    } else {
      setError(res.error || 'Failed to save GPA scheme.');
    }
    setSaving(false);
  };

  const handleSetDefault = async (schemeId: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await activateDefaultGradingScheme(tenant, schemeId);
    if (res.success) {
      setNotice('Default GPA grading scale updated across examinations.');
      await loadSchemes();
    } else {
      setError(res.error || 'Failed to activate grading scheme.');
    }
    setSaving(false);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteId) return;
    setSaving(true);
    const res = await deleteGradingScheme(tenant, pendingDeleteId);
    if (res.success) {
      setNotice('Grading scheme deleted.');
      setPendingDeleteId(null);
      setSelectedSchemeId('');
      await loadSchemes();
    } else {
      setError(res.error || 'Failed to delete grading scheme.');
    }
    setSaving(false);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            GPA Weight Configurations
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Manage letter grades, percentage cutoffs, GPA weights, and qualitative remarks used in report cards and transcripts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${tenant}/admin/academics/grading`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent))]"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Full Grading Console
          </Link>
          <button
            onClick={activeScheme ? openModalToAddBand : openModalForNew}
            className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" /> {activeScheme ? 'Add / Edit GPA Grade' : 'Create GPA Scale'}
          </button>
        </div>
      </div>

      {migrationNotice && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300">
          {migrationNotice}
        </div>
      )}

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center gap-2 text-rose-500 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-14">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      ) : schemes.length === 0 ? (
        <div className="glass-card p-10 text-center space-y-4">
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            No GPA grading schemes configured yet. Initialize a 4.0 GPA or 9-point WAEC scale to compute live GPA rankings and transcripts.
          </p>
          <button
            onClick={openModalForNew}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Create Initial GPA Scale
          </button>
        </div>
      ) : (
        <>
          {/* Scheme selector tabs */}
          <div className="glass-card p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {schemes.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedSchemeId(s.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 ${
                    activeScheme?.id === s.id
                      ? 'bg-[hsl(var(--accent)/0.12)] border-[hsl(var(--accent))] text-[hsl(var(--accent))]'
                      : 'border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
                  }`}
                >
                  {s.is_default && <Star className="w-3.5 h-3.5 fill-current text-amber-400" />}
                  <span>{s.name}</span>
                </button>
              ))}
            </div>
            {activeScheme && (
              <div className="flex items-center gap-2">
                {!activeScheme.is_default && (
                  <button
                    onClick={() => handleSetDefault(activeScheme.id)}
                    disabled={saving}
                    className="px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-semibold hover:bg-emerald-500/20"
                  >
                    Set as Active Default
                  </button>
                )}
                <button
                  onClick={openModalForNew}
                  className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                >
                  New Scale
                </button>
                <button
                  onClick={() => setPendingDeleteId(activeScheme.id)}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                  title="Delete scheme"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Active scheme table */}
          {activeScheme && (
            <div className="glass-card overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[hsl(var(--border))] flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[hsl(var(--text-primary))]">{activeScheme.name}</h2>
                  {activeScheme.description && (
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">{activeScheme.description}</p>
                  )}
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]">
                  {activeScheme.is_default ? 'Default Active Scale' : activeScheme.scale_type.toUpperCase()}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))]">
                      {['Letter Grade', 'Percentage Range', 'GPA Weighting', 'Qualitative Descriptor', 'Status'].map((h) => (
                        <th
                          key={h}
                          className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3 whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeScheme.bands.map((g) => (
                      <tr key={g.id} className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors">
                        <td className="px-5 py-3.5 text-sm font-bold text-[hsl(var(--text-primary))]">{g.letter}</td>
                        <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))] tabular-nums">
                          {g.min_score}% - {g.max_score}%
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-mono tabular-nums">
                          {Number(g.gpa_points).toFixed(2)} GPA
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                          <span className="inline-flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                            {g.remark || '—'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                              g.is_pass
                                ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                                : 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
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

      {/* Modal: Create / Edit GPA Scheme */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Configure GPA Grading Scale</h2>
              <button onClick={() => setShowCreateModal(false)} className="p-1 rounded-lg hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setSchemeName('Standard 4.0 GPA Scale');
                  setScaleType('gpa_4');
                  setDraftBands([...PRESET_GPA_4]);
                }}
                className="text-xs px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] hover:border-[hsl(var(--accent))]"
              >
                Load 4.0 GPA Preset
              </button>
              <button
                type="button"
                onClick={() => {
                  setSchemeName('WAEC 9-Point Scale');
                  setScaleType('waec_9');
                  setDraftBands([...PRESET_WAEC_9]);
                }}
                className="text-xs px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] hover:border-[hsl(var(--accent))]"
              >
                Load WAEC 9-Point Preset
              </button>
            </div>

            <form onSubmit={handleSaveScheme} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-[hsl(var(--text-secondary))] mb-1">
                    Scheme Name
                  </label>
                  <input
                    type="text"
                    required
                    value={schemeName}
                    onChange={(e) => setSchemeName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-[hsl(var(--text-secondary))] mb-1">
                    Scale Type
                  </label>
                  <select
                    value={scaleType}
                    onChange={(e) => setScaleType(e.target.value as typeof scaleType)}
                    className="w-full h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                  >
                    <option value="gpa_4">4.0 GPA Scale</option>
                    <option value="gpa_5">5.0 GPA Scale</option>
                    <option value="waec_9">WAEC 9-Point</option>
                    <option value="percentage">Percentage</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[hsl(var(--text-primary))]">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                />
                Use as default active grading scale for rankings, report cards, and transcripts
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-[hsl(var(--text-secondary))]">Grade Bands</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftBands((prev) => [
                        ...prev,
                        { letter: '', min_score: 0, max_score: 0, gpa_points: 0, remark: '', is_pass: true },
                      ])
                    }
                    className="text-xs text-[hsl(var(--accent))] font-semibold"
                  >
                    + Add Row
                  </button>
                </div>

                {draftBands.map((band, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Letter"
                      value={band.letter}
                      onChange={(e) =>
                        setDraftBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, letter: e.target.value } : b))
                        )
                      }
                      className="col-span-2 h-8 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Min"
                      value={band.min_score}
                      onChange={(e) =>
                        setDraftBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, min_score: Number(e.target.value) } : b))
                        )
                      }
                      className="col-span-2 h-8 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Max"
                      value={band.max_score}
                      onChange={(e) =>
                        setDraftBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, max_score: Number(e.target.value) } : b))
                        )
                      }
                      className="col-span-2 h-8 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="GPA"
                      value={band.gpa_points}
                      onChange={(e) =>
                        setDraftBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, gpa_points: Number(e.target.value) } : b))
                        )
                      }
                      className="col-span-2 h-8 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Remark"
                      value={band.remark}
                      onChange={(e) =>
                        setDraftBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, remark: e.target.value } : b))
                        )
                      }
                      className="col-span-3 h-8 px-2 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setDraftBands((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-rose-500 text-xs font-bold"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Grading Scale'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {pendingDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">Delete Grading Scheme?</h2>
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              This will permanently remove the selected grading scheme and its bands.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPendingDeleteId(null)}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold"
              >
                {saving ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
