'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Clock, Plus, Calendar, Pencil, Trash2, Eye, CheckCircle2, AlertCircle,
  ArrowLeft, X, Lock, Unlock, FileCheck, ClipboardList, ShieldAlert, Check
} from 'lucide-react';
import {
  getAllTerms,
  getAcademicSessions,
  createSingleTerm,
  updateSingleTerm,
  deleteSingleTerm,
  setActiveSingleTerm,
  setTermLockStatus,
  type DetailedTermRecord,
  type AcademicSessionRecord,
  type TermStatus,
} from '@/app/actions/academic-sessions';

interface TermFormState {
  id?: string;
  academicYearId: string;
  name: string;
  sortOrder: number;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: TermStatus;
  midtermBreakStart: string;
  midtermBreakEnd: string;
  examWindowStart: string;
  examWindowEnd: string;
  markEntryOpenDate: string;
  markEntryDeadline: string;
  notes: string;
}

type BannerState = { type: 'success' | 'error' | 'warning'; text: string } | null;

function formatDateDisplay(d?: string | null): string {
  if (!d) return 'Not set';
  return d.split('T')[0];
}

function getDurationWeeks(startStr: string, endStr: string): number {
  const d1 = new Date(`${startStr}T00:00:00Z`);
  const d2 = new Date(`${endStr}T00:00:00Z`);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime()) || d2 < d1) return 0;
  const diffDays = Math.floor((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.round(diffDays / 7));
}

function getStatusBadge(status: TermStatus, isCurrent: boolean, isLocked: boolean): { label: string; className: string } {
  if (isLocked || status === 'locked') {
    return {
      label: 'Locked',
      className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
    };
  }
  if (isCurrent || status === 'active') {
    return {
      label: 'Active Term',
      className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    };
  }
  if (status === 'closed') {
    return {
      label: 'Closed',
      className: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]',
    };
  }
  return {
    label: 'Upcoming',
    className: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25',
  };
}

function countDeleteBlockers(term: DetailedTermRecord): number {
  const lr = term.linked_records;
  return lr.grades + lr.fee_invoices + lr.term_offerings + lr.exam_sessions;
}

function buildInitialCreateForm(sessions: AcademicSessionRecord[]): TermFormState {
  const activeSession = sessions.find(s => s.is_current) || sessions[0];
  const existingCount = activeSession?.terms?.length ?? 0;
  const defaultYear = new Date().getFullYear();
  return {
    academicYearId: activeSession?.id || '',
    name: existingCount === 0 ? 'First Term' : existingCount === 1 ? 'Second Term' : existingCount === 2 ? 'Third Term' : '',
    sortOrder: existingCount + 1,
    startDate: activeSession?.start_date || `${defaultYear}-09-01`,
    endDate: activeSession?.end_date || `${defaultYear}-12-20`,
    isCurrent: false,
    status: 'upcoming',
    midtermBreakStart: '',
    midtermBreakEnd: '',
    examWindowStart: '',
    examWindowEnd: '',
    markEntryOpenDate: '',
    markEntryDeadline: '',
    notes: '',
  };
}

export default function AcademicTermsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [terms, setTerms] = useState<DetailedTermRecord[]>([]);
  const [sessions, setSessions] = useState<AcademicSessionRecord[]>([]);
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<BannerState>(null);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);

  // Modals
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [formState, setFormState] = useState<TermFormState>(() => buildInitialCreateForm([]));
  const [formError, setFormError] = useState<string | null>(null);
  const [viewingTerm, setViewingTerm] = useState<DetailedTermRecord | null>(null);
  const [deletingTerm, setDeletingTerm] = useState<DetailedTermRecord | null>(null);
  const [lockTarget, setLockTarget] = useState<{ term: DetailedTermRecord; lock: boolean } | null>(null);

  const loadData = useCallback(async () => {
    if (!tenant) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [termsRes, sessRes] = await Promise.all([
        getAllTerms(tenant, selectedYearFilter === 'all' ? undefined : selectedYearFilter),
        getAcademicSessions(tenant),
      ]);

      if (termsRes.success) {
        setTerms(termsRes.data);
        setMigrationNotice(termsRes.migrationNotice || null);
      } else if (termsRes.error) {
        setBanner({ type: 'error', text: termsRes.error });
      }

      if (sessRes.success) {
        setSessions(sessRes.data);
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load academic terms.',
      });
    } finally {
      setLoading(false);
    }
  }, [tenant, selectedYearFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const filteredTerms = useMemo(() => {
    return terms.filter(t => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'active') return t.is_current || t.status === 'active';
      if (statusFilter === 'locked') return t.is_locked || t.status === 'locked';
      return t.status === statusFilter;
    });
  }, [terms, statusFilter]);

  const summary = useMemo(() => {
    const activeTerm = terms.find(t => t.is_current);
    const lockedCount = terms.filter(t => t.is_locked).length;
    const withDeadlines = terms.filter(t => Boolean(t.mark_entry_deadline)).length;
    return {
      total: terms.length,
      activeLabel: activeTerm ? `${activeTerm.name}` : 'None',
      activeSub: activeTerm ? activeTerm.academic_year_name : 'Set an active term',
      lockedCount,
      withDeadlines,
    };
  }, [terms]);

  const selectedSessionBounds = useMemo(() => {
    const match = sessions.find(s => s.id === formState.academicYearId);
    return match ? { start: match.start_date, end: match.end_date, name: match.name } : null;
  }, [sessions, formState.academicYearId]);

  const openCreateModal = () => {
    setFormError(null);
    const preferredYearId = selectedYearFilter !== 'all' ? selectedYearFilter : undefined;
    const base = buildInitialCreateForm(sessions);
    if (preferredYearId) {
      const targetSession = sessions.find(s => s.id === preferredYearId);
      if (targetSession) {
        const count = targetSession.terms?.length ?? 0;
        base.academicYearId = targetSession.id;
        base.sortOrder = count + 1;
        base.startDate = targetSession.start_date;
        base.endDate = targetSession.end_date;
      }
    }
    setFormState(base);
    setFormMode('create');
  };

  const openEditModal = (term: DetailedTermRecord) => {
    setFormError(null);
    setFormState({
      id: term.id,
      academicYearId: term.academic_year_id,
      name: term.name,
      sortOrder: term.sort_order,
      startDate: term.start_date,
      endDate: term.end_date,
      isCurrent: term.is_current,
      status: term.status,
      midtermBreakStart: term.midterm_break_start || '',
      midtermBreakEnd: term.midterm_break_end || '',
      examWindowStart: term.exam_window_start || '',
      examWindowEnd: term.exam_window_end || '',
      markEntryOpenDate: term.mark_entry_open_date || '',
      markEntryDeadline: term.mark_entry_deadline || '',
      notes: term.notes || '',
    });
    setFormMode('edit');
  };

  const handleSaveTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formState.academicYearId || !formState.name.trim()) {
      setFormError('Please select a parent academic session and enter a term name.');
      return;
    }

    setSaving(true);
    const payload = {
      name: formState.name.trim(),
      sortOrder: Number(formState.sortOrder) || 1,
      startDate: formState.startDate,
      endDate: formState.endDate,
      isCurrent: formState.isCurrent,
      status: formState.isCurrent ? ('active' as TermStatus) : formState.status,
      midtermBreakStart: formState.midtermBreakStart || null,
      midtermBreakEnd: formState.midtermBreakEnd || null,
      examWindowStart: formState.examWindowStart || null,
      examWindowEnd: formState.examWindowEnd || null,
      markEntryOpenDate: formState.markEntryOpenDate || null,
      markEntryDeadline: formState.markEntryDeadline || null,
      notes: formState.notes.trim() || null,
    };

    const res =
      formMode === 'edit' && formState.id
        ? await updateSingleTerm(tenant, formState.id, payload)
        : await createSingleTerm(tenant, {
            academicYearId: formState.academicYearId,
            ...payload,
          });
    setSaving(false);

    if (res.success) {
      setFormMode(null);
      if (res.migrationNotice) setMigrationNotice(res.migrationNotice);
      setBanner({
        type: 'success',
        text: formMode === 'edit' ? `Updated "${payload.name}".` : `Created "${payload.name}".`,
      });
      loadData();
    } else {
      setFormError(res.error || 'Failed to save term schedule.');
    }
  };

  const handleActivate = async (term: DetailedTermRecord) => {
    if (term.is_current) return;
    setSaving(true);
    const res = await setActiveSingleTerm(tenant, term.id);
    setSaving(false);
    if (res.success) {
      setBanner({
        type: 'success',
        text: `"${term.name}" (${term.academic_year_name}) is now the active term across the school.`,
      });
      loadData();
    } else {
      setBanner({ type: 'error', text: res.error || 'Failed to activate term.' });
    }
  };

  const handleConfirmLock = async () => {
    if (!lockTarget) return;
    setSaving(true);
    const res = await setTermLockStatus(tenant, lockTarget.term.id, lockTarget.lock);
    setSaving(false);
    if (res.success) {
      setBanner({
        type: 'success',
        text: lockTarget.lock
          ? `Locked "${lockTarget.term.name}" to freeze mark entry and schedule edits.`
          : `Unlocked "${lockTarget.term.name}".`,
      });
      setLockTarget(null);
      loadData();
    } else {
      setBanner({ type: 'error', text: res.error || 'Failed to update lock status.' });
      setLockTarget(null);
    }
  };

  const handleDeleteTerm = async () => {
    if (!deletingTerm) return;
    setSaving(true);
    const res = await deleteSingleTerm(tenant, deletingTerm.id);
    setSaving(false);
    if (res.success) {
      setBanner({ type: 'success', text: `Deleted "${deletingTerm.name}".` });
      setDeletingTerm(null);
      loadData();
    } else {
      setBanner({ type: 'error', text: res.error || 'Failed to delete term.' });
      setDeletingTerm(null);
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
              <Clock className="w-6 h-6 sm:w-7 sm:h-7 text-[hsl(var(--accent))] shrink-0" />
              <span>Terms &amp; Semesters</span>
            </h1>
            <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] max-w-2xl">
              Define term boundaries, midterm breaks, examination windows, mark-entry deadlines, and term locking rules.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href={`/${tenant}/admin/academics/years`}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] hover:border-[hsl(var(--accent)/0.5)] text-xs font-bold text-[hsl(var(--text-primary))] transition-colors whitespace-nowrap"
            >
              Academic Sessions
            </Link>
            <button
              type="button"
              onClick={openCreateModal}
              disabled={sessions.length === 0}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Define New Term</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── Migration Notice / Action Banner ── */}
      {migrationNotice && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 sm:p-4 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{migrationNotice}</p>
        </div>
      )}

      {banner && (
        <div
          role="status"
          className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 text-xs ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
              : banner.type === 'warning'
                ? 'bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-200'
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

      {/* ── Summary KPIs (2-col mobile & tablet, 4-col desktop) ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3.5 sm:p-5 space-y-1">
          <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Total Terms</p>
          <p className="text-xl sm:text-2xl font-black text-[hsl(var(--text-primary))] tabular-nums">{summary.total}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))] truncate">{sessions.length} academic {sessions.length === 1 ? 'session' : 'sessions'}</p>
        </div>
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3.5 sm:p-5 space-y-1 min-w-0">
          <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Current Active</p>
          <p className="text-lg sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 truncate">{summary.activeLabel}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))] truncate">{summary.activeSub}</p>
        </div>
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3.5 sm:p-5 space-y-1">
          <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Locked Terms</p>
          <p className="text-xl sm:text-2xl font-black text-amber-700 dark:text-amber-400 tabular-nums">{summary.lockedCount}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))] truncate">Marks &amp; dates frozen</p>
        </div>
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3.5 sm:p-5 space-y-1">
          <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Deadlines Set</p>
          <p className="text-xl sm:text-2xl font-black text-[hsl(var(--accent))] tabular-nums">{summary.withDeadlines}</p>
          <p className="text-[11px] text-[hsl(var(--text-secondary))] truncate">With mark-entry cutoff</p>
        </div>
      </div>

      {/* ── Filter Bar ── */}
      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-row items-center gap-2 w-full sm:w-auto min-w-0">
          <label className="flex-1 sm:flex-none flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs min-w-0">
            <span className="hidden sm:inline font-semibold text-[hsl(var(--text-tertiary))] shrink-0">Session</span>
            <select
              value={selectedYearFilter}
              onChange={e => setSelectedYearFilter(e.target.value)}
              aria-label="Filter by academic session"
              className="bg-transparent font-bold text-[hsl(var(--text-primary))] focus:outline-none w-full sm:w-auto min-w-0 truncate"
            >
              <option value="all">All Sessions</option>
              {sessions.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}{s.is_current ? ' (Active)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="flex-1 sm:flex-none flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs min-w-0">
            <span className="hidden sm:inline font-semibold text-[hsl(var(--text-tertiary))] shrink-0">Status</span>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              aria-label="Filter by term status"
              className="bg-transparent font-bold text-[hsl(var(--text-primary))] focus:outline-none w-full sm:w-auto min-w-0 truncate"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="upcoming">Upcoming</option>
              <option value="closed">Closed</option>
              <option value="locked">Locked</option>
            </select>
          </label>
        </div>

        <span className="text-xs font-semibold text-[hsl(var(--text-secondary))] tabular-nums">
          Showing <strong className="text-[hsl(var(--text-primary))]">{filteredTerms.length}</strong> of {terms.length} terms
        </span>
      </div>

      {/* ── Empty Session Guard ── */}
      {!loading && sessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 text-center space-y-3">
          <Calendar className="w-9 h-9 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">Create an Academic Session First</h2>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
            Every term must belong to a parent academic year (for example, 2026/2027). Set up an academic session first, then schedule its terms here.
          </p>
          <Link
            href={`/${tenant}/admin/academics/years`}
            className="inline-flex items-center justify-center min-h-[42px] px-5 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold transition-colors"
          >
            Go to Academic Sessions
          </Link>
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-4 border-[hsl(var(--accent)/0.2)] border-t-[hsl(var(--accent))] rounded-full animate-spin" />
        </div>
      ) : filteredTerms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 text-center space-y-3">
          <Clock className="w-9 h-9 text-[hsl(var(--text-tertiary))] mx-auto" />
          <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">
            {terms.length === 0 ? 'No Terms Scheduled Yet' : 'No terms match the active filters'}
          </h2>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-sm mx-auto">
            {terms.length === 0
              ? 'Define your first term schedule with midterm breaks, exam dates, and mark-entry cutoffs.'
              : 'Try changing the selected session or status filter.'}
          </p>
          {terms.length === 0 ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center justify-center min-h-[42px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:bg-[hsl(var(--accent-hover))] transition-colors"
            >
              Define New Term
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { setSelectedYearFilter('all'); setStatusFilter('all'); }}
              className="inline-flex items-center justify-center min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        /* ── Term Cards Grid ── */
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
          {filteredTerms.map(t => {
            const weeks = getDurationWeeks(t.start_date, t.end_date);
            const badge = getStatusBadge(t.status, t.is_current, t.is_locked);
            const totalLinked =
              t.linked_records.grades +
              t.linked_records.fee_invoices +
              t.linked_records.term_offerings +
              t.linked_records.exam_sessions +
              t.linked_records.calendar_events +
              t.linked_records.timetables;

            return (
              <article
                key={t.id}
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col gap-4 min-w-0 transition-colors ${
                  t.is_current
                    ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.04)]'
                    : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]'
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-black text-[hsl(var(--text-primary))]">{t.name}</h2>
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border whitespace-nowrap ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-[hsl(var(--text-secondary))]">
                      Session: <strong className="text-[hsl(var(--text-primary))]">{t.academic_year_name}</strong> · Order #{t.sort_order} · {weeks} {weeks === 1 ? 'week' : 'weeks'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewingTerm(t)}
                      aria-label={`View ${t.name} details`}
                      title="View details"
                      className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(t)}
                      disabled={t.is_locked}
                      aria-label={`Edit ${t.name}`}
                      title={t.is_locked ? 'Unlock term before editing' : 'Edit term'}
                      className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLockTarget({ term: t, lock: !t.is_locked })}
                      aria-label={t.is_locked ? `Unlock ${t.name}` : `Lock ${t.name}`}
                      title={t.is_locked ? 'Unlock term' : 'Lock term for mark entry'}
                      className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/10 transition-colors"
                    >
                      {t.is_locked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingTerm(t)}
                      aria-label={`Delete ${t.name}`}
                      title="Delete term"
                      className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-red-500 hover:bg-red-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Key Date Windows (2x2 clean grid) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)]">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] block mb-1">Term Window</span>
                    <p className="font-bold text-[hsl(var(--text-primary))] tabular-nums flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[hsl(var(--accent))] shrink-0" />
                      <span className="truncate">{formatDateDisplay(t.start_date)} → {formatDateDisplay(t.end_date)}</span>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)]">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] block mb-1">Midterm Break</span>
                    <p className={`font-bold tabular-nums truncate ${t.midterm_break_start ? 'text-[hsl(var(--text-primary))]' : 'text-[hsl(var(--text-tertiary))] font-medium'}`}>
                      {t.midterm_break_start && t.midterm_break_end
                        ? `${formatDateDisplay(t.midterm_break_start)} → ${formatDateDisplay(t.midterm_break_end)}`
                        : 'Not scheduled'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)]">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] block mb-1">Examination Window</span>
                    <p className={`font-bold tabular-nums flex items-center gap-1.5 truncate ${t.exam_window_start ? 'text-[hsl(var(--text-primary))]' : 'text-[hsl(var(--text-tertiary))] font-medium'}`}>
                      <FileCheck className="w-3.5 h-3.5 text-[hsl(var(--accent))] shrink-0" />
                      <span className="truncate">
                        {t.exam_window_start && t.exam_window_end
                          ? `${formatDateDisplay(t.exam_window_start)} → ${formatDateDisplay(t.exam_window_end)}`
                          : 'Not scheduled'}
                      </span>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border)/0.6)]">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))] block mb-1">Mark Entry Cutoff</span>
                    <p className={`font-bold tabular-nums flex items-center gap-1.5 truncate ${t.mark_entry_deadline ? 'text-[hsl(var(--text-primary))]' : 'text-[hsl(var(--text-tertiary))] font-medium'}`}>
                      <ClipboardList className="w-3.5 h-3.5 text-[hsl(var(--accent))] shrink-0" />
                      <span className="truncate">
                        {t.mark_entry_deadline
                          ? t.mark_entry_open_date
                            ? `${formatDateDisplay(t.mark_entry_open_date)} → ${formatDateDisplay(t.mark_entry_deadline)}`
                            : `Due ${formatDateDisplay(t.mark_entry_deadline)}`
                          : 'No deadline set'}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Footer: Linked Record Counts & Primary Toggle */}
                <div className="pt-2 border-t border-[hsl(var(--border)/0.6)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[hsl(var(--text-secondary))] tabular-nums">
                    {totalLinked === 0 ? (
                      <span>No linked records yet</span>
                    ) : (
                      <>
                        {t.linked_records.grades > 0 && <span>{t.linked_records.grades} grades</span>}
                        {t.linked_records.fee_invoices > 0 && <span>{t.linked_records.fee_invoices} invoices</span>}
                        {t.linked_records.term_offerings > 0 && <span>{t.linked_records.term_offerings} offerings</span>}
                        {t.linked_records.exam_sessions > 0 && <span>{t.linked_records.exam_sessions} exams</span>}
                        {t.linked_records.calendar_events > 0 && <span>{t.linked_records.calendar_events} events</span>}
                        {t.linked_records.timetables > 0 && <span>{t.linked_records.timetables} timetables</span>}
                      </>
                    )}
                  </div>

                  {!t.is_current && !t.is_locked && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleActivate(t)}
                      className="inline-flex items-center justify-center gap-1 min-h-[36px] px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] hover:border-[hsl(var(--accent))] hover:text-[hsl(var(--accent))] text-[11px] font-bold text-[hsl(var(--text-primary))] transition-colors self-start sm:self-auto whitespace-nowrap disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" /> Set as Active Term
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ── Create / Edit Term Modal (Mobile Bottom Sheet / Desktop Dialog) ── */}
      {formMode && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="term-form-title"
        >
          <div className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] shadow-2xl border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
              <div>
                <h2 id="term-form-title" className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))]">
                  {formMode === 'edit' ? 'Edit Term Schedule' : 'Define New Academic Term'}
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  {selectedSessionBounds
                    ? `Session window: ${selectedSessionBounds.start} to ${selectedSessionBounds.end}`
                    : 'Set term boundaries, breaks, exams, and mark-entry cutoffs.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormMode(null)}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] min-w-[40px] min-h-[40px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTerm} className="flex flex-col flex-1 min-h-0">
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {formError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs font-semibold text-red-700 dark:text-red-300 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Parent Academic Session *
                    </label>
                    <select
                      required
                      disabled={formMode === 'edit'}
                      value={formState.academicYearId}
                      onChange={e => setFormState(p => ({ ...p, academicYearId: e.target.value }))}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] disabled:opacity-60"
                    >
                      {sessions.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.start_date} – {s.end_date})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Sequence # *
                    </label>
                    <input
                      required
                      type="number"
                      min={1}
                      max={12}
                      value={formState.sortOrder}
                      onChange={e => setFormState(p => ({ ...p, sortOrder: parseInt(e.target.value, 10) || 1 }))}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Term Name *
                    </label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. First Term"
                      value={formState.name}
                      onChange={e => setFormState(p => ({ ...p, name: e.target.value }))}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-sm font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Lifecycle Status
                    </label>
                    <select
                      value={formState.isCurrent ? 'active' : formState.status === 'locked' ? 'closed' : formState.status}
                      disabled={formState.isCurrent}
                      onChange={e => setFormState(p => ({ ...p, status: e.target.value as TermStatus }))}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] disabled:opacity-60"
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="active">Active</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>

                {/* Term Dates */}
                <fieldset className="rounded-xl border border-[hsl(var(--border))] p-3.5 space-y-3">
                  <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--accent))]">
                    Term Dates *
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[hsl(var(--text-secondary))] mb-1">Start Date</label>
                      <input
                        required
                        type="date"
                        value={formState.startDate}
                        onChange={e => setFormState(p => ({ ...p, startDate: e.target.value }))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[hsl(var(--text-secondary))] mb-1">End Date</label>
                      <input
                        required
                        type="date"
                        value={formState.endDate}
                        onChange={e => setFormState(p => ({ ...p, endDate: e.target.value }))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                  </div>
                </fieldset>

                {/* Midterm & Exam Windows */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <fieldset className="rounded-xl border border-[hsl(var(--border))] p-3.5 space-y-2.5">
                    <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      Midterm Break (Optional)
                    </legend>
                    <input
                      type="date"
                      aria-label="Midterm break start date"
                      value={formState.midtermBreakStart}
                      onChange={e => setFormState(p => ({ ...p, midtermBreakStart: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                    <input
                      type="date"
                      aria-label="Midterm break end date"
                      value={formState.midtermBreakEnd}
                      onChange={e => setFormState(p => ({ ...p, midtermBreakEnd: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </fieldset>

                  <fieldset className="rounded-xl border border-[hsl(var(--border))] p-3.5 space-y-2.5">
                    <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                      Exam Window (Optional)
                    </legend>
                    <input
                      type="date"
                      aria-label="Exam window start date"
                      value={formState.examWindowStart}
                      onChange={e => setFormState(p => ({ ...p, examWindowStart: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                    <input
                      type="date"
                      aria-label="Exam window end date"
                      value={formState.examWindowEnd}
                      onChange={e => setFormState(p => ({ ...p, examWindowEnd: e.target.value }))}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </fieldset>
                </div>

                {/* Mark Entry Window */}
                <fieldset className="rounded-xl border border-[hsl(var(--border))] p-3.5 space-y-2.5">
                  <legend className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Mark Entry Window (Optional)
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[hsl(var(--text-secondary))] mb-1">Opens On</label>
                      <input
                        type="date"
                        value={formState.markEntryOpenDate}
                        onChange={e => setFormState(p => ({ ...p, markEntryOpenDate: e.target.value }))}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[hsl(var(--text-secondary))] mb-1">Deadline</label>
                      <input
                        type="date"
                        value={formState.markEntryDeadline}
                        onChange={e => setFormState(p => ({ ...p, markEntryDeadline: e.target.value }))}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                  </div>
                </fieldset>

                <div>
                  <label className="block text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Report card distribution date or special school instructions"
                    value={formState.notes}
                    onChange={e => setFormState(p => ({ ...p, notes: e.target.value }))}
                    className="w-full p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-base sm:text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>

                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isCurrent}
                    onChange={e =>
                      setFormState(p => ({
                        ...p,
                        isCurrent: e.target.checked,
                        status: e.target.checked ? 'active' : p.status === 'active' ? 'upcoming' : p.status,
                      }))
                    }
                    className="w-4 h-4 accent-[hsl(var(--accent))] rounded"
                  />
                  <span className="text-xs font-bold text-[hsl(var(--text-primary))]">
                    Set as active term across the school (also activates its parent session)
                  </span>
                </label>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 px-5 py-4 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shrink-0">
                <button
                  type="button"
                  onClick={() => setFormMode(null)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {saving ? 'Saving…' : formMode === 'edit' ? 'Save Changes' : 'Save Term Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── View Details Modal ── */}
      {viewingTerm && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden bg-[hsl(var(--bg-secondary))] shadow-2xl border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between px-5 py-4 border-b border-[hsl(var(--border))] shrink-0">
              <div>
                <h2 className="text-base font-black text-[hsl(var(--text-primary))]">{viewingTerm.name}</h2>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  {viewingTerm.academic_year_name} · Sequence #{viewingTerm.sort_order}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingTerm(null)}
                aria-label="Close details"
                className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))] block">Term Dates</span>
                  <span className="font-bold text-[hsl(var(--text-primary))] tabular-nums">
                    {formatDateDisplay(viewingTerm.start_date)} → {formatDateDisplay(viewingTerm.end_date)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))] block">Midterm Break</span>
                  <span className="font-bold text-[hsl(var(--text-primary))] tabular-nums">
                    {viewingTerm.midterm_break_start && viewingTerm.midterm_break_end
                      ? `${formatDateDisplay(viewingTerm.midterm_break_start)} → ${formatDateDisplay(viewingTerm.midterm_break_end)}`
                      : 'Not set'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))] block">Exam Window</span>
                  <span className="font-bold text-[hsl(var(--text-primary))] tabular-nums">
                    {viewingTerm.exam_window_start && viewingTerm.exam_window_end
                      ? `${formatDateDisplay(viewingTerm.exam_window_start)} → ${formatDateDisplay(viewingTerm.exam_window_end)}`
                      : 'Not set'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]">
                  <span className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))] block">Mark Entry Cutoff</span>
                  <span className="font-bold text-[hsl(var(--text-primary))] tabular-nums">
                    {viewingTerm.mark_entry_deadline ? formatDateDisplay(viewingTerm.mark_entry_deadline) : 'Not set'}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[hsl(var(--border))] p-3.5 space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Linked Records</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 tabular-nums">
                  <span>Grades: <strong>{viewingTerm.linked_records.grades}</strong></span>
                  <span>Invoices: <strong>{viewingTerm.linked_records.fee_invoices}</strong></span>
                  <span>Offerings: <strong>{viewingTerm.linked_records.term_offerings}</strong></span>
                  <span>Exams: <strong>{viewingTerm.linked_records.exam_sessions}</strong></span>
                  <span>Events: <strong>{viewingTerm.linked_records.calendar_events}</strong></span>
                  <span>Timetables: <strong>{viewingTerm.linked_records.timetables}</strong></span>
                </div>
              </div>

              {viewingTerm.notes && (
                <div className="rounded-xl border border-[hsl(var(--border))] p-3.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">Notes</p>
                  <p className="text-[hsl(var(--text-secondary))] whitespace-pre-wrap">{viewingTerm.notes}</p>
                </div>
              )}

              {viewingTerm.is_locked && viewingTerm.locked_at && (
                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Locked on {new Date(viewingTerm.locked_at).toLocaleString()}
                </p>
              )}
            </div>

            <div className="flex justify-end px-5 py-4 border-t border-[hsl(var(--border))] shrink-0">
              <button
                type="button"
                onClick={() => setViewingTerm(null)}
                className="min-h-[40px] px-5 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Lock / Unlock Confirmation Modal ── */}
      {lockTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                {lockTarget.lock ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-black text-[hsl(var(--text-primary))]">
                  {lockTarget.lock ? 'Lock Term Schedule?' : 'Unlock Term Schedule?'}
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                  {lockTarget.lock
                    ? `Locking "${lockTarget.term.name}" prevents edits and deletions and signals that mark entry for this term is closed.`
                    : `Unlocking "${lockTarget.term.name}" restores edit access for school administrators.`}
                </p>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setLockTarget(null)}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmLock}
                className="min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? 'Updating…' : lockTarget.lock ? 'Lock Term' : 'Unlock Term'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Safe Delete Term Modal ── */}
      {deletingTerm && (() => {
        const blockerCount = countDeleteBlockers(deletingTerm);
        const lr = deletingTerm.linked_records;
        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full sm:max-w-md bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className={`p-2.5 rounded-xl shrink-0 ${blockerCount > 0 || deletingTerm.is_locked ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-red-500/10 text-red-500'}`}>
                  {blockerCount > 0 || deletingTerm.is_locked ? <ShieldAlert className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-black text-[hsl(var(--text-primary))]">
                    {blockerCount > 0 || deletingTerm.is_locked ? 'Deletion Protected' : 'Delete Term Schedule?'}
                  </h2>
                  <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                    {deletingTerm.is_locked
                      ? `"${deletingTerm.name}" is locked. Unlock it first if you need to remove it.`
                      : blockerCount > 0
                        ? `"${deletingTerm.name}" cannot be deleted because historical records depend on it. Close or lock the term instead to protect school data.`
                        : `Delete "${deletingTerm.name}" (${deletingTerm.academic_year_name})? Any linked calendar events or timetables will have their term reference cleared.`}
                  </p>
                </div>
              </div>

              {(blockerCount > 0 || lr.calendar_events > 0 || lr.timetables > 0) && (
                <div className="rounded-xl bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))] p-3 text-xs grid grid-cols-2 gap-1.5 tabular-nums">
                  {lr.grades > 0 && <span className="text-red-600 dark:text-red-400 font-semibold">{lr.grades} grades (protected)</span>}
                  {lr.fee_invoices > 0 && <span className="text-red-600 dark:text-red-400 font-semibold">{lr.fee_invoices} invoices (protected)</span>}
                  {lr.term_offerings > 0 && <span className="text-red-600 dark:text-red-400 font-semibold">{lr.term_offerings} offerings (protected)</span>}
                  {lr.exam_sessions > 0 && <span className="text-red-600 dark:text-red-400 font-semibold">{lr.exam_sessions} exams (protected)</span>}
                  {lr.calendar_events > 0 && <span className="text-[hsl(var(--text-secondary))]">{lr.calendar_events} calendar events</span>}
                  {lr.timetables > 0 && <span className="text-[hsl(var(--text-secondary))]">{lr.timetables} timetables</span>}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingTerm(null)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))]"
                >
                  {blockerCount > 0 || deletingTerm.is_locked ? 'Close' : 'Cancel'}
                </button>
                {blockerCount === 0 && !deletingTerm.is_locked && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDeleteTerm}
                    className="min-h-[44px] sm:min-h-[40px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
                  >
                    {saving ? 'Deleting…' : 'Yes, Delete Term'}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
