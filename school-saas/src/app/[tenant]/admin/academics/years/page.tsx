'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Calendar, Plus, Pencil, Trash2, Eye, CheckCircle2, AlertCircle,
  ArrowLeft, Clock, Users, X, Check
} from 'lucide-react';
import {
  getAcademicSessions,
  createAcademicSession,
  updateAcademicSession,
  deleteAcademicSession,
  setActiveAcademicSession,
  type AcademicSessionRecord,
  type TermPayload,
} from '@/app/actions/academic-sessions';

type BannerState = { type: 'success' | 'error'; text: string } | null;

function formatDateDisplay(d?: string | null): string {
  if (!d) return '';
  return d.split('T')[0];
}

function buildDefaultTerms(startYear: number): TermPayload[] {
  return [
    { name: 'First Term', startDate: `${startYear}-09-01`, endDate: `${startYear}-12-20`, isCurrent: true, sortOrder: 1 },
    { name: 'Second Term', startDate: `${startYear + 1}-01-05`, endDate: `${startYear + 1}-04-10`, isCurrent: false, sortOrder: 2 },
    { name: 'Third Term', startDate: `${startYear + 1}-04-25`, endDate: `${startYear + 1}-07-20`, isCurrent: false, sortOrder: 3 },
  ];
}

export default function AcademicYearsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [sessions, setSessions] = useState<AcademicSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<BannerState>(null);

  // Modals
  const [isAddingSession, setIsAddingSession] = useState(false);
  const [viewingSession, setViewingSession] = useState<AcademicSessionRecord | null>(null);
  const [editingSession, setEditingSession] = useState<AcademicSessionRecord | null>(null);
  const [deletingSession, setDeletingSession] = useState<AcademicSessionRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const currentYear = new Date().getFullYear();
  const [newSessionForm, setNewSessionForm] = useState({
    name: `${currentYear}/${currentYear + 1}`,
    startDate: `${currentYear}-09-01`,
    endDate: `${currentYear + 1}-07-31`,
    isCurrent: false,
    terms: buildDefaultTerms(currentYear),
  });

  const [editSessionForm, setEditSessionForm] = useState<{
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
    terms: TermPayload[];
  }>({
    id: '',
    name: '',
    startDate: '',
    endDate: '',
    isCurrent: false,
    terms: [],
  });

  const loadSessions = useCallback(async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getAcademicSessions(tenant);
      if (res.success) {
        setSessions(res.data);
      } else {
        setBanner({ type: 'error', text: res.error || 'Failed to fetch academic sessions.' });
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to fetch academic sessions.',
      });
    } finally {
      setLoading(false);
    }
  }, [tenant]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadSessions();
    });
    return () => {
      active = false;
    };
  }, [loadSessions]);

  const openAddModal = () => {
    setFormError(null);
    setNewSessionForm({
      name: `${currentYear}/${currentYear + 1}`,
      startDate: `${currentYear}-09-01`,
      endDate: `${currentYear + 1}-07-31`,
      isCurrent: sessions.length === 0,
      terms: buildDefaultTerms(currentYear),
    });
    setIsAddingSession(true);
  };

  const openEditModal = (session: AcademicSessionRecord) => {
    setFormError(null);
    const startYear = parseInt(session.start_date.slice(0, 4), 10) || currentYear;
    setEditingSession(session);
    setEditSessionForm({
      id: session.id,
      name: session.name,
      startDate: session.start_date,
      endDate: session.end_date,
      isCurrent: session.is_current,
      terms:
        session.terms && session.terms.length > 0
          ? session.terms.map((t, idx) => ({
              id: t.id,
              name: t.name,
              startDate: t.start_date,
              endDate: t.end_date,
              isCurrent: t.is_current,
              sortOrder: t.sort_order || idx + 1,
            }))
          : buildDefaultTerms(startYear),
    });
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newSessionForm.name.trim()) {
      setFormError('Session name is required.');
      return;
    }

    setSaving(true);
    const res = await createAcademicSession(tenant, {
      name: newSessionForm.name.trim(),
      startDate: newSessionForm.startDate,
      endDate: newSessionForm.endDate,
      isCurrent: newSessionForm.isCurrent,
      terms: newSessionForm.terms,
    });
    setSaving(false);

    if (res.success) {
      setIsAddingSession(false);
      setBanner({ type: 'success', text: `Created academic session "${newSessionForm.name.trim()}".` });
      loadSessions();
    } else {
      setFormError(res.error || 'Failed to create academic session.');
    }
  };

  const handleUpdateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!editingSession || !editSessionForm.name.trim()) return;

    setSaving(true);
    const res = await updateAcademicSession(tenant, editSessionForm.id, {
      name: editSessionForm.name.trim(),
      startDate: editSessionForm.startDate,
      endDate: editSessionForm.endDate,
      isCurrent: editSessionForm.isCurrent,
      terms: editSessionForm.terms,
    });
    setSaving(false);

    if (res.success) {
      setEditingSession(null);
      setBanner({ type: 'success', text: `Updated academic session "${editSessionForm.name.trim()}".` });
      loadSessions();
    } else {
      setFormError(res.error || 'Failed to update academic session.');
    }
  };

  const handleDeleteSession = async () => {
    if (!deletingSession) return;
    setSaving(true);
    const res = await deleteAcademicSession(tenant, deletingSession.id);
    setSaving(false);

    if (res.success) {
      setBanner({ type: 'success', text: `Deleted academic session "${deletingSession.name}".` });
      setDeletingSession(null);
      loadSessions();
    } else {
      setBanner({ type: 'error', text: res.error || 'Failed to delete academic session.' });
      setDeletingSession(null);
    }
  };

  const handleToggleActive = async (session: AcademicSessionRecord) => {
    if (session.is_current) return;
    setSaving(true);
    const res = await setActiveAcademicSession(tenant, session.id);
    setSaving(false);

    if (res.success) {
      setBanner({ type: 'success', text: `"${session.name}" is now the active academic session.` });
      loadSessions();
    } else {
      setBanner({ type: 'error', text: res.error || 'Failed to switch active academic session.' });
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-[1600px] mx-auto animate-fade-in w-full min-w-0 pb-12">
      {/* ── Header ── */}
      <header className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <Link
              href={`/${tenant}/admin/academics`}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Academic Hub
            </Link>
            <h1 className="text-xl sm:text-2xl lg:text-[28px] font-black tracking-tight text-[hsl(var(--text-primary))] flex items-center gap-2.5">
              <Calendar className="w-6 h-6 sm:w-7 sm:h-7 text-[hsl(var(--accent))] shrink-0" />
              <span>Academic Sessions</span>
            </h1>
            <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] max-w-2xl">
              Manage school year containers, term date windows, active session rollover, and real student enrollment counts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href={`/${tenant}/admin/academics/terms`}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] hover:border-[hsl(var(--accent)/0.5)] text-xs font-bold text-[hsl(var(--text-primary))] transition-colors whitespace-nowrap"
            >
              Manage Terms
            </Link>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" /> New Academic Session
            </button>
          </div>
        </div>
      </header>

      {/* ── Inline Banner ── */}
      {banner && (
        <div
          role="status"
          className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 text-xs ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-500/10 border-red-500/25 text-red-800 dark:text-red-200'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="font-semibold break-words">{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ── Sync Callout ── */}
      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="font-semibold">
            Synced live with <strong>Terms &amp; Semesters</strong> and <strong>Settings → Academic Structure</strong>.
          </span>
        </div>
        <Link
          href={`/${tenant}/admin/settings`}
          className="font-bold text-[hsl(var(--accent))] hover:underline whitespace-nowrap shrink-0"
        >
          Open Settings →
        </Link>
      </div>

      {/* ── Sessions Grid ── */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-4 border-[hsl(var(--accent)/0.2)] border-t-[hsl(var(--accent))] rounded-full animate-spin" />
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 text-center space-y-3">
          <Calendar className="w-9 h-9 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">No Academic Sessions Created Yet</h2>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            Create your first school year (for example, 2026/2027) to schedule terms, enroll students, and configure timetables.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center min-h-[42px] px-5 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold transition-colors"
          >
            New Academic Session
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
          {sessions.map(session => {
            const enrollmentCount = session.enrollment_count ?? 0;
            return (
              <article
                key={session.id}
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col gap-4 min-w-0 transition-colors ${
                  session.is_current
                    ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.04)]'
                    : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]'
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))]">{session.name} Session</h2>
                      {session.is_current ? (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 flex items-center gap-1 whitespace-nowrap">
                          <Check className="w-3 h-3" /> Active Session
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] whitespace-nowrap">
                          Historical / Planned
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[hsl(var(--text-secondary))] flex items-center gap-1.5 tabular-nums">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatDateDisplay(session.start_date)} → {formatDateDisplay(session.end_date)}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewingSession(session)}
                      aria-label={`View ${session.name}`}
                      title="View Details"
                      className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(session)}
                      aria-label={`Edit ${session.name}`}
                      title="Edit Session"
                      className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingSession(session)}
                      aria-label={`Delete ${session.name}`}
                      title="Delete Session"
                      className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-red-500 hover:bg-red-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Term Windows */}
                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Configured Terms ({session.terms?.length || 0})
                  </span>
                  {(!session.terms || session.terms.length === 0) ? (
                    <p className="text-xs text-[hsl(var(--text-tertiary))] italic">No terms defined yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {session.terms.map(term => (
                        <div
                          key={term.id}
                          className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)] text-xs space-y-1 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[hsl(var(--text-primary))] truncate">{term.name}</span>
                            {term.is_current && (
                              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Active term" />
                            )}
                          </div>
                          <p className="text-[11px] text-[hsl(var(--text-secondary))] tabular-nums truncate">
                            {formatDateDisplay(term.start_date)} → {formatDateDisplay(term.end_date)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="pt-2 border-t border-[hsl(var(--border)/0.6)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <div className="flex items-center gap-2 text-[hsl(var(--text-secondary))] tabular-nums">
                    <Users className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                    <span>
                      Enrollments: <strong className="text-[hsl(var(--text-primary))]">{enrollmentCount.toLocaleString()} {enrollmentCount === 1 ? 'Student' : 'Students'}</strong>
                    </span>
                  </div>

                  {!session.is_current && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleToggleActive(session)}
                      className="inline-flex items-center justify-center min-h-[36px] px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] text-[11px] font-bold text-[hsl(var(--text-primary))] transition-colors self-start sm:self-auto whitespace-nowrap disabled:opacity-50"
                    >
                      Make Active Session
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ── Create / Edit Session Modal ── */}
      {(isAddingSession || editingSession) && (() => {
        const isEdit = Boolean(editingSession);
        const form = isEdit ? editSessionForm : newSessionForm;
        const setForm = (updater: (prev: typeof editSessionForm) => typeof editSessionForm) => {
          if (isEdit) setEditSessionForm(updater);
          else setNewSessionForm(prev => updater({ id: '', ...prev }));
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full sm:max-w-xl max-h-[92dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] shadow-2xl border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))]">
                    {isEdit ? 'Edit Academic Session' : 'Create Academic Session'}
                  </h2>
                  <p className="text-xs text-[hsl(var(--text-secondary))]">
                    Configure session dates and its term schedule boundaries.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setIsAddingSession(false); setEditingSession(null); }}
                  aria-label="Close modal"
                  className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={isEdit ? handleUpdateSession : handleCreateSession} className="flex flex-col flex-1 min-h-0">
                <div className="p-5 space-y-4 overflow-y-auto flex-1">
                  {formError && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs font-semibold text-red-700 dark:text-red-300 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Session Name *
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. 2026/2027"
                      value={form.name}
                      onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-sm font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                        Start Date *
                      </label>
                      <input
                        required
                        type="date"
                        value={form.startDate}
                        onChange={e => setForm(p => ({ ...p, startDate: e.target.value }))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                        End Date *
                      </label>
                      <input
                        required
                        type="date"
                        value={form.endDate}
                        onChange={e => setForm(p => ({ ...p, endDate: e.target.value }))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isCurrent}
                      onChange={e => setForm(p => ({ ...p, isCurrent: e.target.checked }))}
                      className="w-4 h-4 accent-[hsl(var(--accent))] rounded"
                    />
                    <span className="text-xs font-bold text-[hsl(var(--text-primary))]">
                      Set as current active academic session
                    </span>
                  </label>

                  <div className="space-y-2.5 pt-2 border-t border-[hsl(var(--border))]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      Term Boundaries
                    </p>
                    {form.terms.map((term, idx) => (
                      <div
                        key={term.id || idx}
                        className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                      >
                        <div>
                          <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase mb-1">Term Name</label>
                          <input
                            required
                            type="text"
                            value={term.name}
                            onChange={e => {
                              const nextTerms = form.terms.map((item, i) =>
                                i === idx ? { ...item, name: e.target.value } : item
                              );
                              setForm(p => ({ ...p, terms: nextTerms }));
                            }}
                            className="w-full min-h-[38px] px-2.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase mb-1">Start</label>
                          <input
                            required
                            type="date"
                            value={term.startDate}
                            onChange={e => {
                              const nextTerms = form.terms.map((item, i) =>
                                i === idx ? { ...item, startDate: e.target.value } : item
                              );
                              setForm(p => ({ ...p, terms: nextTerms }));
                            }}
                            className="w-full min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase mb-1">End</label>
                          <input
                            required
                            type="date"
                            value={term.endDate}
                            onChange={e => {
                              const nextTerms = form.terms.map((item, i) =>
                                i === idx ? { ...item, endDate: e.target.value } : item
                              );
                              setForm(p => ({ ...p, terms: nextTerms }));
                            }}
                            className="w-full min-h-[38px] px-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 px-5 py-4 border-t border-[hsl(var(--border))] shrink-0">
                  <button
                    type="button"
                    onClick={() => { setIsAddingSession(false); setEditingSession(null); }}
                    className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Session'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ── View Session Modal ── */}
      {viewingSession && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] shadow-2xl border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
              <div>
                <h2 className="text-base font-black text-[hsl(var(--text-primary))]">{viewingSession.name} Session</h2>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  {viewingSession.is_current ? 'Currently Active Session' : 'Historical / Planned Session'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSession(null)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))] block">Start Date</span>
                  <span className="font-bold text-[hsl(var(--text-primary))] tabular-nums">{formatDateDisplay(viewingSession.start_date)}</span>
                </div>
                <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))] block">End Date</span>
                  <span className="font-bold text-[hsl(var(--text-primary))] tabular-nums">{formatDateDisplay(viewingSession.end_date)}</span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Terms</p>
                {(viewingSession.terms || []).map(term => (
                  <div
                    key={term.id}
                    className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-bold text-[hsl(var(--text-primary))]">{term.name}</p>
                      <p className="text-[11px] text-[hsl(var(--text-secondary))] tabular-nums">
                        {formatDateDisplay(term.start_date)} → {formatDateDisplay(term.end_date)}
                      </p>
                    </div>
                    {term.is_current && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                        Active
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end px-5 py-4 border-t border-[hsl(var(--border))] shrink-0">
              <button
                type="button"
                onClick={() => setViewingSession(null)}
                className="min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete Session Modal ── */}
      {deletingSession && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-red-500/10 text-red-500 shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-black text-[hsl(var(--text-primary))]">Delete Academic Session?</h2>
                <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                  Are you sure you want to delete <strong className="text-[hsl(var(--text-primary))]">&ldquo;{deletingSession.name}&rdquo;</strong>? The system automatically blocks deletion if any term has linked grades, fee invoices, offerings, or exam sessions.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingSession(null)}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteSession}
                disabled={saving}
                className="min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'Deleting…' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
