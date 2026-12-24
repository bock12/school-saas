'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Award,
  Search,
  ArrowUpRight,
  Download,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import {
  getStudentMeritRankings,
  type StudentMeritRankingRow,
  type ExamSessionRecord,
} from '@/app/actions/examinations';
import { csvCell } from '@/lib/academics/assessment-scoring';

export default function RankingsPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [rankings, setRankings] = useState<StudentMeritRankingRow[]>([]);
  const [sessions, setSessions] = useState<ExamSessionRecord[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [schemeName, setSchemeName] = useState('');

  const [selectedSession, setSelectedSession] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRankings = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getStudentMeritRankings(tenant, {
      sessionId: selectedSession || undefined,
      className: selectedClass || undefined,
    });
    if (res.success) {
      setRankings(res.data);
      setSessions(res.sessions);
      setClasses(res.classes);
      setSchemeName(res.schemeName);
    } else {
      setError(res.error || 'Failed to compute merit rankings.');
    }
    setLoading(false);
  }, [tenant, selectedSession, selectedClass]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRankings();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadRankings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rankings;
    return rankings.filter(
      (r) =>
        r.student_name.toLowerCase().includes(q) ||
        r.class_name.toLowerCase().includes(q) ||
        (r.admission_number || '').toLowerCase().includes(q)
    );
  }, [rankings, search]);

  const exportCsv = () => {
    const headers = ['Rank', 'Student Name', 'Admission No', 'Class Level', 'Subjects', 'Average %', 'GPA', 'Grade'];
    const lines = [
      headers.map(csvCell).join(','),
      ...filtered.map((r) =>
        [
          r.rank,
          r.student_name,
          r.admission_number || '',
          r.class_name,
          r.subjects_count,
          r.average_score,
          r.gpa.toFixed(2),
          r.top_grade,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `merit-rankings-${selectedClass || 'all-classes'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Student Merit Lists &amp; Rankings
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Rankings computed directly from recorded examination marks using {schemeName || 'your active grading scale'}.
          </p>
        </div>
        <button
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent))] disabled:opacity-50 shrink-0"
        >
          <Download className="w-4 h-4" /> Export Merit CSV
        </button>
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
            placeholder="Search student name, admission number, or class..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          />
        </div>
        <select
          value={selectedSession}
          onChange={(e) => setSelectedSession(e.target.value)}
          className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
        >
          <option value="">All Exam Sessions</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.term})
            </option>
          ))}
        </select>
        <select
          value={selectedClass}
          onChange={(e) => setSelectedClass(e.target.value)}
          className="h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
        >
          <option value="">All Classes</option>
          {classes.map((cls) => (
            <option key={cls} value={cls}>
              {cls}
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
                  {['Rank', 'Student Name', 'Admission No', 'Class Level', 'Subjects', 'Academic Average', 'GPA', 'Grade'].map((h) => (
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
                      No student marks found for the selected filters yet.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr
                      key={row.student_key}
                      className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                    >
                      <td className="px-5 py-3.5 text-sm font-bold text-[hsl(var(--accent))]">
                        <span className="inline-flex items-center gap-1.5">
                          <Award className="w-4 h-4" /> #{row.rank}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                        {row.student_name}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-mono">
                        {row.admission_number || '—'}
                      </td>
                      <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">
                        {row.class_name}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] tabular-nums">
                        {row.subjects_count}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-primary))] font-semibold tabular-nums">
                        {row.average_score}%
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-primary))] font-bold tabular-nums">
                        <span className="inline-flex items-center gap-0.5">
                          <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500" />
                          {row.gpa.toFixed(2)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]">
                          {row.top_grade}
                        </span>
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
