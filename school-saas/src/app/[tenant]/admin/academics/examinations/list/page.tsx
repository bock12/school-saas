'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import {
  FlaskConical,
  Plus,
  Search,
  Calendar,
  Loader2,
  AlertCircle,
  X,
  Layers,
  Trash2,
} from 'lucide-react';
import {
  getExamSessions,
  createExamSession,
  updateExamSession,
  deleteExamSession,
  type ExamSessionRecord,
} from '@/app/actions/examinations';
import {
  getAssessmentRules,
  type AssessmentRuleRecord,
} from '@/app/actions/academics-hub';

const INITIAL_SESSION_FORM = {
  name: '',
  academic_year: '',
  term: '',
  type: 'EXAM',
  mode: 'OFFLINE',
  weightage: '-',
  start_date: '',
  end_date: '',
  status: 'Draft',
  clearance_required: true,
  assessment_rule_id: '',
};

export default function ExaminationsListPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [search, setSearch] = useState('');
  const [sessions, setSessions] = useState<ExamSessionRecord[]>([]);
  const [schemes, setSchemes] = useState<AssessmentRuleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newSession, setNewSession] = useState(INITIAL_SESSION_FORM);
  const [deleteTarget, setDeleteTarget] = useState<ExamSessionRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingSchemeId, setUpdatingSchemeId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const [sessionsRes, schemesRes] = await Promise.all([
      getExamSessions(tenant),
      getAssessmentRules(tenant),
    ]);

    if (sessionsRes.success) {
      setSessions(sessionsRes.data);
    } else {
      setError(sessionsRes.error || 'Failed to load sessions');
    }
    if (schemesRes.success) {
      setSchemes(schemesRes.data);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchData();
    });
    return () => {
      active = false;
    };
  }, [fetchData]);

  const activeSchemes = schemes.filter((s) => s.is_active);
  const schemeById = new Map(schemes.map((s) => [s.id, s]));

  const filtered = sessions.filter((ex) =>
    ex.name.toLowerCase().includes(search.toLowerCase())
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    const result = await createExamSession(tenant, {
      name: newSession.name,
      academic_year: newSession.academic_year,
      term: newSession.term,
      type: newSession.type,
      mode: newSession.mode,
      start_date: newSession.start_date || null,
      end_date: newSession.end_date || null,
      mark_deadline: null,
      status: newSession.status,
      assessment_rule_id: newSession.assessment_rule_id || null,
    });
    setCreating(false);
    if (result.success) {
      setNewSession(INITIAL_SESSION_FORM);
      setIsCreateOpen(false);
      fetchData();
    } else {
      setError(result.error || 'Failed to create session');
    }
  };

  const handleUpdateScheme = async (sessionId: string, ruleId: string) => {
    setUpdatingSchemeId(sessionId);
    setError(null);
    const res = await updateExamSession(tenant, sessionId, {
      assessment_rule_id: ruleId || null,
    });
    setUpdatingSchemeId(null);
    if (res.success) {
      fetchData();
    } else {
      setError(res.error || 'Failed to update assessment scheme');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    const result = await deleteExamSession(tenant, deleteTarget.id);
    setDeleting(false);
    if (result.success) {
      setDeleteTarget(null);
      fetchData();
    } else {
      setError(result.error || 'Failed to delete session');
    }
  };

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
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Examinations Session Registry
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Create examinations, link a configurable assessment scheme, and set session windows.
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" /> Create Examination
        </button>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center justify-between">
          <p className="text-rose-400 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </p>
          <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="glass-card p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search examinations..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <FlaskConical className="w-12 h-12 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="mt-4 text-[hsl(var(--text-secondary))]">No examination sessions found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((ex) => {
            const linkedScheme = ex.assessment_rule_id
              ? schemeById.get(ex.assessment_rule_id)
              : undefined;

            return (
              <div
                key={ex.id}
                className="glass-card p-5 space-y-4 hover:border-[hsl(var(--accent)/0.4)] transition-colors"
              >
                <div className="flex items-center justify-between pb-3 border-b border-[hsl(var(--border))]">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="w-5 h-5 text-[hsl(var(--accent))]" />
                    <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">{ex.name}</h3>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      ex.status === 'Active'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : ex.status === 'Completed'
                        ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                        : 'bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'
                    }`}
                  >
                    {ex.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs text-[hsl(var(--text-secondary))]">
                  <div>
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">
                      Session / Term
                    </span>
                    <p className="font-semibold text-[hsl(var(--text-primary))] mt-1">
                      {ex.academic_year} • {ex.term}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))] block">
                      Timeline Window
                    </span>
                    <p className="font-semibold text-[hsl(var(--text-primary))] mt-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                      {ex.start_date || 'TBD'} to {ex.end_date || 'TBD'}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-[hsl(var(--border)/0.6)]">
                  <label className="text-[10px] text-[hsl(var(--text-tertiary))] flex items-center gap-1.5 mb-1.5">
                    <Layers className="w-3 h-3 text-[hsl(var(--accent))]" />
                    Assessment Scheme
                    {linkedScheme?.is_locked && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        Locked v{linkedScheme.version ?? 1}
                      </span>
                    )}
                  </label>
                  <select
                    value={ex.assessment_rule_id || ''}
                    disabled={updatingSchemeId === ex.id}
                    onChange={(e) => handleUpdateScheme(ex.id, e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] disabled:opacity-60"
                  >
                    <option value="">Auto-resolve by term / class / subject</option>
                    {linkedScheme && !linkedScheme.is_active && (
                      <option value={linkedScheme.id}>
                        {linkedScheme.name} (v{linkedScheme.version ?? 1} • Archived/Locked)
                      </option>
                    )}
                    {activeSchemes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (v{s.version ?? 1}
                        {s.is_default ? ' • Default' : ''})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    onClick={() => setDeleteTarget(ex)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500 hover:text-white transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setIsCreateOpen(false)}
        >
          <div
            className="glass-card w-full max-w-md p-6 rounded-2xl border border-[hsl(var(--border))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[hsl(var(--text-primary))]">
                Create Examination Session
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Examination Name *
                </label>
                <input
                  type="text"
                  value={newSession.name}
                  onChange={(e) => setNewSession({ ...newSession, name: e.target.value })}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  placeholder="e.g., First Term Final Examinations"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Academic Year *
                  </label>
                  <input
                    type="text"
                    value={newSession.academic_year}
                    onChange={(e) => setNewSession({ ...newSession, academic_year: e.target.value })}
                    required
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    placeholder="e.g., 2026/2027"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Term *
                  </label>
                  <input
                    type="text"
                    value={newSession.term}
                    onChange={(e) => setNewSession({ ...newSession, term: e.target.value })}
                    required
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    placeholder="e.g., First Term"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                  Assessment Scheme (optional)
                </label>
                <select
                  value={newSession.assessment_rule_id}
                  onChange={(e) =>
                    setNewSession({ ...newSession, assessment_rule_id: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                >
                  <option value="">Auto-resolve by term / class / subject</option>
                  {activeSchemes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (v{s.version ?? 1}
                      {s.is_default ? ' • Default' : ''})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-1">
                  Leave blank to automatically pick the best matching scheme when entering marks.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    value={newSession.start_date}
                    onChange={(e) => setNewSession({ ...newSession, start_date: e.target.value })}
                    required
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    value={newSession.end_date}
                    onChange={(e) => setNewSession({ ...newSession, end_date: e.target.value })}
                    required
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="flex-1 px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-sm font-semibold hover:bg-[hsl(var(--bg-tertiary)/0.8)] transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="glass-card w-full max-w-sm p-6 rounded-2xl border border-rose-500/30 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
              Delete Examination Session?
            </h3>
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              Remove <span className="font-semibold text-[hsl(var(--text-primary))]">{deleteTarget.name}</span>? This cannot be undone.
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 px-4 py-2 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] text-sm font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="flex-1 px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-500 transition-colors disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
