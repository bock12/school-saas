'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Printer, Download, Loader2, AlertTriangle } from 'lucide-react';
import {
  getExaminationAnalytics,
  type ExaminationAnalyticsData,
} from '@/app/actions/examinations';
import { csvCell } from '@/lib/academics/assessment-scoring';

export default function AnalyticsPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [data, setData] = useState<ExaminationAnalyticsData | null>(null);
  const [selectedSession, setSelectedSession] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getExaminationAnalytics(tenant, selectedSession || undefined);
    if (res.success && res.data) {
      setData(res.data);
    } else {
      setError(res.error || 'Failed to compute examination analytics.');
    }
    setLoading(false);
  }, [tenant, selectedSession]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAnalytics();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAnalytics]);

  const exportCsv = () => {
    if (!data) return;
    const headers = ['Subject', 'Total Entries', 'Marked Entries', 'Completion %', 'Pass Count', 'Pass Rate %', 'Mean Score %'];
    const lines = [
      headers.map(csvCell).join(','),
      ...data.subjectStats.map((s) =>
        [
          s.subject_name,
          s.total_entries,
          s.marked_entries,
          s.completion_pct,
          s.pass_count,
          s.pass_rate_pct,
          s.average_score,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'examination-analytics-summary.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const maxBucketPct = data
    ? Math.max(1, ...data.gpaBuckets.map((b) => b.pct))
    : 1;

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Assessment Analytics &amp; Trends
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Live student performance distributions, subject pass rates, and cohort comparisons.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))]"
          >
            <option value="">All Exam Sessions</option>
            {(data?.sessions || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            onClick={exportCsv}
            disabled={!data || data.subjectStats.length === 0}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold hover:border-[hsl(var(--accent))] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" /> Print Summary
          </button>
        </div>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center gap-2 text-rose-500 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading || !data ? (
        <div className="flex items-center justify-center py-14">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* GPA Distribution Chart */}
            <div className="lg:col-span-2 glass-card p-5 space-y-6">
              <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
                <div>
                  <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                    GPA Distribution ({data.schemeName})
                  </h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))]">
                    Computed across {data.assessedStudentsCount} assessed student records
                  </p>
                </div>
                <span className="text-xs font-semibold text-[hsl(var(--accent))]">
                  Pass Threshold: {data.passThreshold}%
                </span>
              </div>

              <div className="h-64 flex items-end justify-between gap-4 px-4 pt-8">
                {data.gpaBuckets.map((item) => {
                  const barHeightPct = Math.max(4, Math.round((item.pct / maxBucketPct) * 100));
                  return (
                    <div key={item.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                      <span className="text-[11px] font-bold text-[hsl(var(--text-primary))] tabular-nums">
                        {item.pct}% ({item.count})
                      </span>
                      <div className="w-full max-w-[72px] flex-1 flex items-end">
                        <div
                          className="w-full rounded-t-lg bg-gradient-to-t from-[hsl(var(--accent)/0.65)] to-[hsl(var(--accent))] transition-all duration-300"
                          style={{ height: `${barHeightPct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] text-center truncate w-full">
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Summary KPIs */}
            <div className="glass-card p-5 space-y-4 h-fit text-xs text-[hsl(var(--text-secondary))]">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
                Summary Indicators
              </h3>
              <div className="space-y-3">
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block mb-1">Average School GPA</span>
                  <p className="text-lg font-bold text-emerald-500">
                    {data.averageGpa !== null ? `${data.averageGpa.toFixed(2)} GPA` : 'No marks yet'}
                  </p>
                </div>
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block mb-1">Overall Mean Score</span>
                  <p className="text-lg font-bold text-[hsl(var(--text-primary))]">
                    {data.averageScore !== null ? `${data.averageScore}%` : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block mb-1">Total Assessed Subjects</span>
                  <p className="text-lg font-bold text-[hsl(var(--accent))]">
                    {data.assessedSubjectsCount} Courses
                  </p>
                </div>
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block mb-1">Overall Pass Rate</span>
                  <p className="text-lg font-bold text-[hsl(var(--text-primary))]">
                    {data.overallPassRate !== null ? `${data.overallPassRate}%` : '—'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Subject breakdown */}
          <div className="glass-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[hsl(var(--border))]">
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">Subject Performance Breakdown</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Subject', 'Marked / Total', 'Completion', 'Pass Rate', 'Mean Score'].map((h) => (
                      <th
                        key={h}
                        className="text-left text-xs font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-5 py-3"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.subjectStats.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-secondary))]">
                        No subject marks recorded yet.
                      </td>
                    </tr>
                  ) : (
                    data.subjectStats.map((s) => (
                      <tr key={s.subject_name} className="border-b border-[hsl(var(--border)/0.5)]">
                        <td className="px-5 py-3 text-sm font-semibold text-[hsl(var(--text-primary))]">
                          {s.subject_name}
                        </td>
                        <td className="px-5 py-3 text-xs text-[hsl(var(--text-secondary))] tabular-nums">
                          {s.marked_entries} / {s.total_entries}
                        </td>
                        <td className="px-5 py-3 text-xs font-semibold tabular-nums">{s.completion_pct}%</td>
                        <td className="px-5 py-3 text-xs font-semibold text-emerald-500 tabular-nums">
                          {s.pass_rate_pct}%
                        </td>
                        <td className="px-5 py-3 text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums">
                          {s.average_score}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
