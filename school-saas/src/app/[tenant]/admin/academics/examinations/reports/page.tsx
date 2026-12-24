'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { BarChart3, Users, Award, Printer, Download, Loader2, AlertTriangle } from 'lucide-react';
import {
  getExaminationAnalytics,
  type ExaminationAnalyticsData,
} from '@/app/actions/examinations';
import { csvCell } from '@/lib/academics/assessment-scoring';

export default function ReportsPage() {
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [activeReport, setActiveReport] = useState<'performance' | 'progress' | 'gpa'>('performance');
  const [selectedSession, setSelectedSession] = useState('');
  const [data, setData] = useState<ExaminationAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getExaminationAnalytics(tenant, selectedSession || undefined);
    if (res.success && res.data) {
      setData(res.data);
    } else {
      setError(res.error || 'Failed to load examination reports.');
    }
    setLoading(false);
  }, [tenant, selectedSession]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadReports();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadReports]);

  const bars = (() => {
    if (!data) return [];
    if (activeReport === 'performance') {
      return data.subjectStats.slice(0, 8).map((s) => ({
        label: s.subject_name,
        pct: s.pass_rate_pct,
        display: `${s.pass_rate_pct}% pass`,
        barClass: 'from-[hsl(var(--accent)/0.6)] to-[hsl(var(--accent))]',
      }));
    }
    if (activeReport === 'progress') {
      return data.subjectStats.slice(0, 8).map((s) => ({
        label: s.subject_name,
        pct: s.completion_pct,
        display: `${s.completion_pct}%`,
        barClass: 'from-emerald-500/50 to-emerald-500',
      }));
    }
    return data.gpaBuckets.map((b) => ({
      label: b.label,
      pct: b.pct,
      display: `${b.pct}% (${b.count})`,
      barClass: 'from-blue-500/50 to-blue-500',
    }));
  })();

  const exportCsv = () => {
    if (!data) return;
    const headers = ['Subject', 'Total Entries', 'Marked Entries', 'Completion %', 'Pass Rate %', 'Mean Score'];
    const lines = [
      headers.map(csvCell).join(','),
      ...data.subjectStats.map((s) =>
        [s.subject_name, s.total_entries, s.marked_entries, s.completion_pct, s.pass_rate_pct, s.average_score]
          .map(csvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `exam-report-${activeReport}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Examinations Reports</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Live subject passing ratios, marking completion registers, and cohort GPA breakdowns.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold"
          >
            <Printer className="w-3.5 h-3.5" /> Print Report
          </button>
        </div>
      </div>

      <div className="glass-card p-1 flex gap-1 overflow-x-auto whitespace-nowrap scrollbar-none print:hidden">
        {[
          { id: 'performance' as const, label: 'Subject Performance Ratios', icon: Award },
          { id: 'progress' as const, label: 'Marking Progress', icon: Users },
          { id: 'gpa' as const, label: 'GPA Statistics', icon: BarChart3 },
        ].map((rep) => (
          <button
            key={rep.id}
            onClick={() => setActiveReport(rep.id)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-all ${
              activeReport === rep.id
                ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.2)]'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            <rep.icon className="w-3.5 h-3.5" /> {rep.label}
          </button>
        ))}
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
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 glass-card p-5 space-y-6">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <div>
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  {activeReport === 'performance' && 'Subject Passing Ratios'}
                  {activeReport === 'progress' && 'Marking Completion Check'}
                  {activeReport === 'gpa' && 'GPA Distribution Indicators'}
                </h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  Computed from {data.assessedStudentsCount} student records ({data.schemeName})
                </p>
              </div>
              <span className="text-xs text-[hsl(var(--accent))] font-medium">
                {data.markingCompletionPct}% Marked Overall
              </span>
            </div>

            {bars.length === 0 ? (
              <div className="py-16 text-center text-sm text-[hsl(var(--text-secondary))]">
                No recorded marks match the current filter.
              </div>
            ) : (
              <div className="h-64 flex items-end justify-between gap-3 px-4 pt-8">
                {bars.map((item) => (
                  <div key={item.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                    <span className="text-[10px] font-bold text-[hsl(var(--text-primary))] tabular-nums">
                      {item.display}
                    </span>
                    <div className="w-full max-w-[68px] flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t bg-gradient-to-t ${item.barClass}`}
                        style={{ height: `${Math.max(4, item.pct)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))] text-center truncate w-full">
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-card p-5 space-y-4 h-fit text-xs text-[hsl(var(--text-secondary))]">
            <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
              Summary KPIs
            </h3>
            <div className="space-y-3">
              <div>
                <span className="text-[hsl(var(--text-tertiary))] block mb-1">Average School GPA</span>
                <p className="text-lg font-bold text-emerald-500">
                  {data.averageGpa !== null ? `${data.averageGpa.toFixed(2)} GPA` : 'N/A'}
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
                  {data.overallPassRate !== null ? `${data.overallPassRate}%` : 'N/A'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
