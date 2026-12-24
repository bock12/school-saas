'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  BarChart3,
  TrendingUp,
  Users,
  Award,
  Download,
  RefreshCw,
  AlertCircle,
  BookOpen,
} from 'lucide-react';
import { csvCell } from '@/lib/academics/assessment-scoring';
import {
  getAcademicReportsData,
  type AcademicReportsData,
} from '@/lib/actions/academics-hub';

type ReportTab = 'workload' | 'curriculum' | 'promotion';

export default function AcademicReportsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [activeReport, setActiveReport] = useState<ReportTab>('workload');
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [data, setData] = useState<AcademicReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReports = useCallback(
    async (yearId?: string) => {
      if (!tenant) return;
      setLoading(true);
      setError('');
      const res = await getAcademicReportsData(tenant, yearId || undefined);
      if (res.success && res.data) {
        setData(res.data);
        if (!yearId && res.data.selectedYearId) {
          setSelectedYearId(res.data.selectedYearId);
        }
      } else {
        setError(res.error || 'Failed to load academic reports.');
      }
      setLoading(false);
    },
    [tenant]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadReports(selectedYearId || undefined);
    });
    return () => {
      active = false;
    };
  }, [loadReports, selectedYearId]);

  const handleExportCsv = () => {
    if (!data) return;
    let rows: string[][] = [];
    const filename = `academic_${activeReport}_report.csv`;

    if (activeReport === 'workload') {
      rows = [
        ['Teacher', 'Active Offerings', 'Weekly Periods'],
        ...data.teacherWorkload.map(t => [
          t.teacher_name,
          String(t.offering_count),
          String(t.total_periods),
        ]),
      ];
    } else if (activeReport === 'curriculum') {
      rows = [
        ['Department', 'Subjects', 'Active Offerings', 'Topics Completed', 'Total Topics', 'Coverage %'],
        ...data.curriculumCoverage.map(d => [
          d.department_name,
          String(d.subject_count),
          String(d.offering_count),
          String(d.completed_topics),
          String(d.total_topics),
          `${d.coverage_pct}%`,
        ]),
      ];
    } else {
      rows = [
        ['Outcome', 'Students', 'Percentage'],
        ...data.promotionOutcomes.map(p => [
          p.label,
          String(p.count),
          `${p.percentage}%`,
        ]),
      ];
    }

    const csv = rows
      .map(r => r.map(csvCell).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const maxWorkloadPeriods = Math.max(
    1,
    ...(data?.teacherWorkload.map(t => t.total_periods) || [1])
  );

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Academic Analytics &amp; Reports
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Review subject allocations, teacher workload volume, curriculum completion coverage, and promotion outcomes.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {data?.academicYears && data.academicYears.length > 0 && (
            <select
              value={selectedYearId}
              onChange={e => setSelectedYearId(e.target.value)}
              aria-label="Academic Year"
              className="h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            >
              {data.academicYears.map(y => (
                <option key={y.id} value={y.id}>
                  {y.name} {y.is_current ? '(Current)' : ''}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => loadReports(selectedYearId || undefined)}
            disabled={loading}
            className="h-10 px-3.5 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--accent))] flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs font-semibold text-red-400">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="glass-card p-1 flex gap-1 overflow-x-auto whitespace-nowrap scrollbar-none">
        {[
          { id: 'workload' as const, label: 'Teacher Workload Distribution', icon: Users },
          { id: 'curriculum' as const, label: 'Curriculum Completion Coverage', icon: Award },
          { id: 'promotion' as const, label: 'Promotion Ratios', icon: TrendingUp },
        ].map(rep => (
          <button
            key={rep.id}
            onClick={() => setActiveReport(rep.id)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-all ${
              activeReport === rep.id
                ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.1)]'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            <rep.icon className="w-3.5 h-3.5" /> {rep.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card p-5 space-y-6">
          <div className="flex items-center justify-between gap-3 border-b border-[hsl(var(--border))] pb-3 flex-wrap">
            <div>
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                {activeReport === 'workload' && 'Teacher Workload Distribution (Periods/Week)'}
                {activeReport === 'curriculum' && 'Department Curriculum Completion Coverage'}
                {activeReport === 'promotion' && 'Student Promotion Outcomes'}
              </h3>
              <p className="text-xs text-[hsl(var(--text-tertiary))]">
                Live metrics{data?.selectedYearName ? ` for ${data.selectedYearName}` : ''}
              </p>
            </div>
            <button
              onClick={handleExportCsv}
              disabled={!data || loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--accent)/0.1)] text-xs text-[hsl(var(--accent))] font-semibold hover:bg-[hsl(var(--accent)/0.18)] transition-colors disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>

          {loading ? (
            <div className="h-64 flex flex-col items-center justify-center gap-3 text-xs text-[hsl(var(--text-tertiary))]">
              <div className="w-7 h-7 border-2 border-[hsl(var(--accent))] border-t-transparent rounded-full animate-spin" />
              Computing live analytics…
            </div>
          ) : activeReport === 'workload' ? (
            data && data.teacherWorkload.length > 0 ? (
              <div className="space-y-5">
                <div className="h-64 flex items-end gap-3 px-2 pt-8 overflow-x-auto border-b border-[hsl(var(--border)/0.5)]">
                  {data.teacherWorkload.slice(0, 12).map(item => {
                    const heightPct = Math.max(8, Math.round((item.total_periods / maxWorkloadPeriods) * 100));
                    return (
                      <div
                        key={item.teacher_id}
                        className="flex flex-col items-center justify-end gap-2 min-w-[64px] flex-1 h-full group"
                        title={`${item.teacher_name}: ${item.total_periods} periods/week across ${item.offering_count} offerings`}
                      >
                        <div className="text-[10px] font-bold text-[hsl(var(--text-secondary))]">
                          {item.total_periods}p
                        </div>
                        <div
                          className="w-full max-w-[44px] rounded-t-lg bg-gradient-to-t from-[hsl(var(--accent)/0.6)] to-[hsl(var(--accent))] transition-all"
                          style={{ height: `${heightPct}%` }}
                        />
                        <span className="text-[10px] text-[hsl(var(--text-tertiary))] text-center truncate w-full pb-1">
                          {item.teacher_name}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))] uppercase text-[10px]">
                        <th className="py-2 pr-3">Teacher</th>
                        <th className="py-2 px-3">Assigned Offerings</th>
                        <th className="py-2 pl-3 text-right">Weekly Periods</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border)/0.4)]">
                      {data.teacherWorkload.map(t => (
                        <tr key={t.teacher_id}>
                          <td className="py-2.5 pr-3 font-semibold text-[hsl(var(--text-primary))]">{t.teacher_name}</td>
                          <td className="py-2.5 px-3 text-[hsl(var(--text-secondary))]">{t.offering_count}</td>
                          <td className="py-2.5 pl-3 text-right font-bold text-[hsl(var(--accent))]">{t.total_periods} periods</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="h-64 flex flex-col items-center justify-center text-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                <Users className="w-8 h-8 opacity-40" />
                <p>No active teacher subject allocations found for this academic year.</p>
                <Link
                  href={`/${tenant}/admin/academics/teacher-allocation`}
                  className="text-[hsl(var(--accent))] font-semibold hover:underline"
                >
                  Open Teacher Allocation →
                </Link>
              </div>
            )
          ) : activeReport === 'curriculum' ? (
            data && data.curriculumCoverage.length > 0 ? (
              <div className="space-y-5">
                <div className="h-64 flex items-end gap-4 px-2 pt-8 overflow-x-auto border-b border-[hsl(var(--border)/0.5)]">
                  {data.curriculumCoverage.map(dept => {
                    const heightPct = Math.max(6, dept.coverage_pct);
                    return (
                      <div
                        key={dept.department_id}
                        className="flex flex-col items-center justify-end gap-2 min-w-[72px] flex-1 h-full"
                        title={`${dept.department_name}: ${dept.coverage_pct}% (${dept.completed_topics}/${dept.total_topics} topic completions)`}
                      >
                        <div className="text-[10px] font-bold text-emerald-400">
                          {dept.coverage_pct}%
                        </div>
                        <div
                          className="w-full max-w-[48px] rounded-t-lg bg-gradient-to-t from-emerald-500/50 to-emerald-500 transition-all"
                          style={{ height: `${heightPct}%` }}
                        />
                        <span className="text-[10px] text-[hsl(var(--text-tertiary))] text-center truncate w-full pb-1">
                          {dept.department_name}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))] uppercase text-[10px]">
                        <th className="py-2 pr-3">Department</th>
                        <th className="py-2 px-3">Subjects</th>
                        <th className="py-2 px-3">Offerings</th>
                        <th className="py-2 px-3">Completed / Total Topics</th>
                        <th className="py-2 pl-3 text-right">Avg Coverage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border)/0.4)]">
                      {data.curriculumCoverage.map(d => (
                        <tr key={d.department_id}>
                          <td className="py-2.5 pr-3 font-semibold text-[hsl(var(--text-primary))]">{d.department_name}</td>
                          <td className="py-2.5 px-3 text-[hsl(var(--text-secondary))]">{d.subject_count}</td>
                          <td className="py-2.5 px-3 text-[hsl(var(--text-secondary))]">{d.offering_count}</td>
                          <td className="py-2.5 px-3 text-[hsl(var(--text-secondary))]">
                            {d.completed_topics} / {d.total_topics}
                          </td>
                          <td className="py-2.5 pl-3 text-right font-bold text-emerald-400">{d.coverage_pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="h-64 flex flex-col items-center justify-center text-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                <BookOpen className="w-8 h-8 opacity-40" />
                <p>No department curriculum coverage data available yet.</p>
                <Link
                  href={`/${tenant}/admin/academics/coverage`}
                  className="text-[hsl(var(--accent))] font-semibold hover:underline"
                >
                  View Curriculum Coverage →
                </Link>
              </div>
            )
          ) : data && data.promotionOutcomes.length > 0 ? (
            <div className="space-y-5">
              <div className="h-64 flex items-end justify-around gap-6 px-4 pt-8 border-b border-[hsl(var(--border)/0.5)]">
                {data.promotionOutcomes.map(item => {
                  const heightPct = Math.max(6, Math.round(item.percentage));
                  const barTone =
                    item.key === 'promoted'
                      ? 'from-emerald-500/50 to-emerald-500'
                      : item.key === 'deferred'
                      ? 'from-amber-500/50 to-amber-500'
                      : 'from-rose-500/50 to-rose-500';
                  return (
                    <div
                      key={item.key}
                      className="flex flex-col items-center justify-end gap-2 w-28 h-full"
                    >
                      <div className="text-xs font-bold text-[hsl(var(--text-secondary))]">
                        {item.percentage}% ({item.count})
                      </div>
                      <div
                        className={`w-full max-w-[64px] rounded-t-lg bg-gradient-to-t ${barTone} transition-all`}
                        style={{ height: `${heightPct}%` }}
                      />
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] text-center pb-1">
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
              <BarChart3 className="w-8 h-8 opacity-40" />
              <p>No executed promotion runs recorded yet.</p>
              <Link
                href={`/${tenant}/admin/promotions`}
                className="text-[hsl(var(--accent))] font-semibold hover:underline"
              >
                Open Student Promotions →
              </Link>
            </div>
          )}
        </div>

        <div className="glass-card p-5 space-y-4 h-fit text-xs text-[hsl(var(--text-secondary))]">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
            Summary KPIs
          </h3>
          <div className="space-y-4">
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-1">
                Curriculum Completion Coverage
              </span>
              <p className="text-lg font-bold text-emerald-400">
                {loading ? '—' : `${data?.summary.overall_coverage_pct ?? 0}%`}
              </p>
            </div>
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-1">
                Weekly Periods Allocated
              </span>
              <p className="text-lg font-bold text-[hsl(var(--accent))]">
                {loading ? '—' : `${data?.summary.total_weekly_periods ?? 0} Periods`}
              </p>
            </div>
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-1">
                Teachers With Active Load
              </span>
              <p className="text-lg font-bold text-[hsl(var(--text-primary))]">
                {loading ? '—' : data?.summary.active_teachers_with_load ?? 0}
              </p>
            </div>
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-1">
                Active Subject Offerings
              </span>
              <p className="text-lg font-bold text-[hsl(var(--text-primary))]">
                {loading ? '—' : data?.summary.tracked_offerings_count ?? 0}
              </p>
            </div>
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-1">
                Recorded Promotion Decisions
              </span>
              <p className="text-lg font-bold text-[hsl(var(--text-primary))]">
                {loading ? '—' : data?.summary.total_promotion_decisions ?? 0}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
