'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  UsersRound,
  Search,
  Plus,
  Trash2,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  getInvigilationWorkspace,
  assignInvigilator,
  removeInvigilationAssignment,
  type InvigilationRecord,
  type ExamScheduleRecord,
  type ExamSessionRecord,
} from '@/app/actions/examinations';

export default function InvigilationPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [assignments, setAssignments] = useState<InvigilationRecord[]>([]);
  const [schedules, setSchedules] = useState<ExamScheduleRecord[]>([]);
  const [sessions, setSessions] = useState<ExamSessionRecord[]>([]);
  const [teachers, setTeachers] = useState<Array<{ id: string; full_name: string; department_name?: string | null }>>([]);

  const [selectedSession, setSelectedSession] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showAssignModal, setShowAssignModal] = useState(false);
  const [formScheduleId, setFormScheduleId] = useState('');
  const [formTeacherId, setFormTeacherId] = useState('');
  const [pendingDelete, setPendingDelete] = useState<InvigilationRecord | null>(null);

  const loadWorkspace = useCallback(
    async (sessionId?: string) => {
      if (!tenant) return;
      setLoading(true);
      setError(null);
      const res = await getInvigilationWorkspace(tenant, sessionId || undefined);
      if (res.success) {
        setAssignments(res.assignments);
        setSchedules(res.schedules);
        setSessions(res.sessions);
        setTeachers(res.teachers);
        if (res.schedules.length > 0 && !formScheduleId) {
          setFormScheduleId(res.schedules[0].id);
        }
        if (res.teachers.length > 0 && !formTeacherId) {
          setFormTeacherId(res.teachers[0].id);
        }
      } else {
        setError(res.error || 'Failed to load invigilation assignments.');
      }
      setLoading(false);
    },
    [tenant, formScheduleId, formTeacherId]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace(selectedSession);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace, selectedSession]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return assignments;
    return assignments.filter(
      (i) =>
        i.teacher_name.toLowerCase().includes(q) ||
        (i.subject_name || '').toLowerCase().includes(q) ||
        (i.class_name || '').toLowerCase().includes(q) ||
        (i.room_number || '').toLowerCase().includes(q)
    );
  }, [assignments, search]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formScheduleId || !formTeacherId) return;
    const pickedTeacher = teachers.find((t) => t.id === formTeacherId);
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const res = await assignInvigilator(
      tenant,
      formScheduleId,
      formTeacherId,
      pickedTeacher?.full_name || ''
    );
    if (res.success) {
      setNotice('Invigilator assigned to examination schedule.');
      setShowAssignModal(false);
      await loadWorkspace(selectedSession);
    } else {
      setError(res.error || 'Failed to assign invigilator.');
    }
    setSubmitting(false);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const res = await removeInvigilationAssignment(tenant, pendingDelete.id);
    if (res.success) {
      setNotice('Invigilation assignment removed.');
      setPendingDelete(null);
      await loadWorkspace(selectedSession);
    } else {
      setError(res.error || 'Failed to remove assignment.');
    }
    setSubmitting(false);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Teacher Invigilation Assignments
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Assign invigilators to exam rooms, verify schedules, and monitor shift distribution across staff.
          </p>
        </div>
        <button
          onClick={() => setShowAssignModal(true)}
          disabled={schedules.length === 0 || teachers.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold transition-colors disabled:opacity-50 shrink-0"
        >
          <Plus className="w-4 h-4" /> Assign Invigilator
        </button>
      </div>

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

      <div className="glass-card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search invigilators, subjects, classes, or rooms..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          />
        </div>
        <select
          value={selectedSession}
          onChange={(e) => setSelectedSession(e.target.value)}
          className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
        >
          <option value="">All Exam Sessions</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.term})
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-14">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      ) : (
        <div className="glass-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[hsl(var(--border))]">
                  {[
                    'Invigilator',
                    'Subject & Class',
                    'Exam Date',
                    'Time Slot',
                    'Room',
                    'Workload',
                    'Action',
                  ].map((h) => (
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
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-sm text-[hsl(var(--text-secondary))]">
                      No invigilation assignments found. Click &quot;Assign Invigilator&quot; to allocate staff to a scheduled exam.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr key={row.id} className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors">
                      <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                        <div className="flex items-center gap-2">
                          <UsersRound className="w-4 h-4 text-[hsl(var(--accent))]" />
                          <span>{row.teacher_name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                        <span className="font-medium text-[hsl(var(--text-primary))]">{row.subject_name || 'Subject'}</span>
                        {row.class_name && <span className="text-xs ml-1.5 text-[hsl(var(--text-tertiary))]">({row.class_name})</span>}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                        {row.exam_date || 'TBD'}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                        {row.start_time && row.end_time ? `${row.start_time} - ${row.end_time}` : row.session_name || 'Scheduled'}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-primary))] font-bold whitespace-nowrap">
                        {row.room_number || 'Unassigned'}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]">
                          {row.workload_count ?? 1} {(row.workload_count ?? 1) === 1 ? 'shift' : 'shifts'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <button
                          onClick={() => setPendingDelete(row)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Assign Invigilator Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Assign Exam Invigilator</h2>
              <button onClick={() => setShowAssignModal(false)} className="p-1 rounded-lg hover:bg-[hsl(var(--bg-tertiary))]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAssignSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-secondary))] mb-1.5">
                  Exam Schedule
                </label>
                <select
                  value={formScheduleId}
                  onChange={(e) => setFormScheduleId(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  {schedules.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subject_name} — {s.class_name} ({s.exam_date || 'TBD'}{s.room_number ? `, ${s.room_number}` : ''})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-secondary))] mb-1.5">
                  Teacher / Invigilator
                </label>
                <select
                  value={formTeacherId}
                  onChange={(e) => setFormTeacherId(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name}{t.department_name ? ` (${t.department_name})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAssignModal(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-sm font-semibold disabled:opacity-50"
                >
                  {submitting ? 'Assigning...' : 'Confirm Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-6 shadow-2xl space-y-4">
            <h2 className="text-base font-bold text-[hsl(var(--text-primary))]">Remove Invigilation Duty?</h2>
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              Unassign <span className="font-semibold text-[hsl(var(--text-primary))]">{pendingDelete.teacher_name}</span> from{' '}
              <span className="font-semibold text-[hsl(var(--text-primary))]">{pendingDelete.subject_name}</span>?
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold disabled:opacity-50"
              >
                {submitting ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
