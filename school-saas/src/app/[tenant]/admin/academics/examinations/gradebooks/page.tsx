'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { BookOpen, Search, Eye, Loader2, AlertTriangle } from 'lucide-react';
import {
  getExamGradebooks,
  type ExamGradebookRow,
  type ExamSessionRecord,
} from '@/app/actions/examinations';

export default function GradebooksPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [rows, setRows] = useState<ExamGradebookRow[]>([]);
  const [sessions, setSessions] = useState<ExamSessionRecord[]>([]);
  const [selectedSession, setSelectedSession] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadGradebooks = useCallback(
    async (sessionId?: string) => {
      if (!tenant) return;
      setLoading(true);
      setError(null);
      const res = await getExamGradebooks(tenant, sessionId || undefined);
      if (res.success) {
        setRows(res.data);
        setSessions(res.sessions);
      } else {
        setError(res.error || 'Failed to load digital gradebooks.');
      }
      setLoading(false);
    },
    [tenant]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadGradebooks(selectedSession);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadGradebooks, selectedSession]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (g) =>
        g.subject_name.toLowerCase().includes(q) ||
        g.class_name.toLowerCase().includes(q) ||
        g.teacher_name.toLowerCase().includes(q) ||
        g.session_name.toLowerCase().includes(q)
    );
  }, [rows, search]);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div>
        <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
          Teacher Digital Gradebooks
        </h1>
        <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
          Review live marks completion rates, class averages, and open individual schedules in the Marks Entry Desk.
        </p>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center gap-2 text-rose-500 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="glass-card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search gradebooks by subject, class, or teacher..."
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
                    'Subject Course',
                    'Class Level',
                    'Session',
                    'Assigned Staff',
                    'Completion Rate',
                    'Mean Score',
                    'Status',
                    '',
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
                    <td colSpan={8} className="px-5 py-12 text-center text-sm text-[hsl(var(--text-secondary))]">
                      No exam schedules or digital gradebooks found for this filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr
                      key={row.schedule_id}
                      className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                    >
                      <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                        <div className="flex items-center gap-2">
                          <BookOpen className="w-4 h-4 text-[hsl(var(--accent))]" />
                          <span>{row.subject_name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-medium">
                        {row.class_name}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-tertiary))]">
                        {row.session_name}
                      </td>
                      <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                        {row.teacher_name}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                            <div
                              className="h-full bg-[hsl(var(--accent))]"
                              style={{ width: `${row.completion_pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums">
                            {row.completion_pct}% ({row.marked_entries}/{row.total_entries})
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums">
                        {row.average_score !== null ? `${row.average_score}%` : '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                            row.status === 'Approved' || row.status === 'Submitted'
                              ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                              : row.status === 'In Progress'
                                ? 'bg-blue-500/10 text-blue-500 border-blue-500/20'
                                : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/${tenant}/admin/academics/examinations/marks?sessionId=${encodeURIComponent(
                            row.session_id
                          )}&scheduleId=${encodeURIComponent(row.schedule_id)}`}
                          className="text-xs text-[hsl(var(--accent))] hover:underline inline-flex items-center gap-1 font-semibold whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" /> Open Gradebook
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
