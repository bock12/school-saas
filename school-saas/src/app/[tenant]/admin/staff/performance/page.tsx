'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { Search, Plus, Award, X, Loader2, AlertCircle } from 'lucide-react';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffAppraisalsWorkspace,
  createStaffAppraisal,
  type StaffAppraisalRow,
} from '@/lib/actions/staff-hcm';

export default function PerformancePage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [appraisals, setAppraisals] = useState<StaffAppraisalRow[]>([]);
  const [avgScore, setAvgScore] = useState(0);
  const [staffOptions, setStaffOptions] = useState<Array<{ id: string; name: string; position: string; dept: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [staffId, setStaffId] = useState('');
  const [score, setScore] = useState('90');
  const [rating, setRating] = useState('Exceeds Expectations');
  const [cycle, setCycle] = useState('Annual 2025/2026');
  const [feedback, setFeedback] = useState('');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getStaffAppraisalsWorkspace(tenant);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to load performance evaluations.');
    } else {
      setAppraisals(res.appraisals);
      setAvgScore(res.avgScore);
      setStaffOptions(res.staffOptions);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appraisals.filter(
      (a) =>
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.position.toLowerCase().includes(q) ||
        a.dept.toLowerCase().includes(q) ||
        a.rating.toLowerCase().includes(q),
    );
  }, [appraisals, search]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await createStaffAppraisal(tenant, {
      staffId,
      score: Number(score),
      rating,
      cycle,
      feedback,
    });
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to record evaluation.');
      setSaving(false);
      return;
    }
    setIsAddOpen(false);
    setFeedback('');
    setSaving(false);
    await loadData();
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <HCMHeader
        title="Performance & Appraisals"
        subtitle="Staff evaluations, classroom observation scores, promotion benchmarks, and professional feedback."
        badge={appraisals.length > 0 ? `${avgScore}% Average Score` : `${appraisals.length} Evaluations`}
        actionButton={
          <button
            type="button"
            onClick={() => {
              setStaffId(staffOptions[0]?.id || '');
              setIsAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Start Evaluation</span>
          </button>
        }
      />

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] shadow-sm">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search performance records by staff name, department, or rating..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12 rounded-2xl border border-[hsl(var(--border))] flex flex-col items-center justify-center gap-3 text-[hsl(var(--text-tertiary))]">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs font-semibold">Loading appraisals...</p>
        </div>
      ) : (
        <div className="glass-card overflow-hidden rounded-2xl border border-[hsl(var(--border))] shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.4)]">
                  {['Staff Member', 'Position & Dept', 'Score', 'Rating Band', 'Review Cycle', 'Reviewed By', 'Date'].map((h) => (
                    <th key={h} className="text-left text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3.5 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-xs text-[hsl(var(--text-tertiary))]">
                      No performance evaluations recorded yet. Click &quot;Start Evaluation&quot; to add one.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors">
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <p className="text-sm font-bold text-[hsl(var(--text-primary))]">{row.name}</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                        <p className="font-semibold text-[hsl(var(--text-primary))]">{row.position}</p>
                        <p className="text-[10px] text-[hsl(var(--text-tertiary))]">{row.dept}</p>
                      </td>
                      <td className="px-5 py-3.5 text-sm font-black text-[hsl(var(--accent))] whitespace-nowrap">
                        <span className="flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-amber-400" /> {row.score}%
                        </span>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                          {row.rating}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">{row.cycle}</td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">{row.reviewer}</td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-tertiary))] whitespace-nowrap">{row.date}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Record Staff Evaluation</h3>
              <button type="button" onClick={() => setIsAddOpen(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Staff Member *</label>
                <select required value={staffId} onChange={(e) => setStaffId(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">
                  <option value="">Select staff...</option>
                  {staffOptions.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.dept})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Score (0-100) *</label>
                  <input required type="number" min={0} max={100} value={score} onChange={(e) => setScore(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Rating Band</label>
                  <select value={rating} onChange={(e) => setRating(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">
                    <option value="Outstanding">Outstanding</option>
                    <option value="Exceeds Expectations">Exceeds Expectations</option>
                    <option value="Meets Expectations">Meets Expectations</option>
                    <option value="Needs Improvement">Needs Improvement</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Review Cycle *</label>
                <input required value={cycle} onChange={(e) => setCycle(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[hsl(var(--text-secondary))]">Observation Notes</label>
                <textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs" />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[hsl(var(--border))]">
                <button type="button" onClick={() => setIsAddOpen(false)} className="px-4 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-bold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Evaluation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
