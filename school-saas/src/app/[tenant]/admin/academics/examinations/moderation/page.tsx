'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import {
  ClipboardList,
  Search,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  getExamMalpractices,
  getExamSessions,
  resolveExamMalpractice,
  type ExamMalpracticeRecord,
  type ExamSessionRecord,
} from '@/app/actions/examinations';

export default function ModerationPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [malpractices, setMalpractices] = useState<ExamMalpracticeRecord[]>([]);
  const [sessions, setSessions] = useState<ExamSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<string>('');
  const [search, setSearch] = useState('');

  const [activeCase, setActiveCase] = useState<ExamMalpracticeRecord | null>(null);
  const [caseStatus, setCaseStatus] = useState('Resolved');
  const [caseResolution, setCaseResolution] = useState('');

  const fetchData = useCallback(async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const [sessRes, malRes] = await Promise.all([
      getExamSessions(tenant),
      getExamMalpractices(tenant),
    ]);
    if (sessRes.success) {
      setSessions(sessRes.data);
    }
    if (malRes.success) {
      setMalpractices(malRes.data);
    } else {
      setError(malRes.error || 'Failed to load malpractices');
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchData();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchData]);

  const openCaseModal = (row: ExamMalpracticeRecord, presetStatus: string) => {
    setActiveCase(row);
    setCaseStatus(presetStatus);
    setCaseResolution(row.resolution || '');
  };

  const handleSubmitCaseUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await resolveExamMalpractice(tenant, activeCase.id, {
      status: caseStatus,
      resolution: caseResolution,
      resolved: caseStatus === 'Resolved',
    });
    if (res.success) {
      setNotice(`Case for ${activeCase.student_name} updated to ${caseStatus}.`);
      setActiveCase(null);
      await fetchData();
    } else {
      setError(res.error || 'Failed to update case status.');
    }
    setSaving(false);
  };

  const filtered = malpractices.filter((m) => {
    if (selectedSession && m.session_id && m.session_id !== selectedSession) return false;
    const q = search.toLowerCase();
    return (
      m.student_name.toLowerCase().includes(q) ||
      m.subject_name.toLowerCase().includes(q) ||
      m.offense_type.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return (
      <div className="space-y-6 max-w-[1600px] animate-fade-in">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div>
        <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
          Head of Department (HOD) Moderation
        </h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
          Review examination incident reports, log moderation rulings, and clear departmental grade registers.
        </p>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-500 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> {error}
          </p>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="glass-card p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex items-center gap-2 flex-1">
            <label className="text-sm text-[hsl(var(--text-secondary))]">Exam Session:</label>
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
            >
              <option value="">All Exam Sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            <input
              type="text"
              placeholder="Search malpractices..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
            />
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <ClipboardList className="w-12 h-12 mx-auto text-[hsl(var(--text-tertiary))]" />
            <p className="mt-4 text-[hsl(var(--text-secondary))]">No malpractice cases found for this filter</p>
          </div>
        ) : (
          filtered.map((row) => (
            <div key={row.id} className="glass-card p-5 space-y-4">
              <div className="flex items-start justify-between pb-3 border-b border-[hsl(var(--border))]">
                <div>
                  <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">{row.subject_name}</h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1">
                    Student: {row.student_name}
                    {row.candidate_no ? ` • Candidate: ${row.candidate_no}` : ''}
                    {row.hall_name ? ` • Hall: ${row.hall_name}` : ''}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    row.status === 'Investigating'
                      ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                      : row.status === 'Resolved'
                        ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                  }`}
                >
                  {row.offense_type}: {row.status}
                </span>
              </div>

              <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                <span className="font-medium">Incident:</span> {row.description || 'No description provided'}
              </p>
              {row.resolution && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 leading-relaxed">
                  <span className="font-medium">Moderation Ruling:</span> {row.resolution}
                </p>
              )}
              <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                <span className="font-medium">Reported:</span>{' '}
                {row.reported_at ? new Date(row.reported_at).toLocaleDateString() : 'Unknown'} •{' '}
                <span className="font-medium">Status:</span> {row.status}
              </p>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => openCaseModal(row, 'Resolved')}
                  className="px-3.5 py-1.5 rounded bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  Review &amp; Resolve Case
                </button>
                <button
                  onClick={() => openCaseModal(row, 'Corrections Requested')}
                  className="px-3.5 py-1.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-xs font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.8)] transition-all"
                >
                  Request Corrections
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {activeCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Moderation Ruling</h2>
              <button onClick={() => setActiveCase(null)} className="p-1 rounded-lg hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              {activeCase.student_name} — {activeCase.subject_name} ({activeCase.offense_type})
            </p>
            <form onSubmit={handleSubmitCaseUpdate} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-[hsl(var(--text-secondary))] mb-1">
                  Case Status
                </label>
                <select
                  value={caseStatus}
                  onChange={(e) => setCaseStatus(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                >
                  <option value="Resolved">Resolved</option>
                  <option value="Corrections Requested">Corrections Requested</option>
                  <option value="Investigating">Investigating</option>
                  <option value="Escalated">Escalated</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-[hsl(var(--text-secondary))] mb-1">
                  Resolution Notes
                </label>
                <textarea
                  rows={3}
                  required
                  value={caseResolution}
                  onChange={(e) => setCaseResolution(e.target.value)}
                  placeholder="Enter HOD moderation decision or required grade correction..."
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveCase(null)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Decision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
