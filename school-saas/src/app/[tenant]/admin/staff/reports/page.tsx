'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { TrendingUp, Users, Award, Download, Loader2, AlertCircle } from 'lucide-react';
import { HCMHeader } from '../_components/hcm-header';
import {
  getStaffReportsWorkspace,
  type StaffReportsWorkspace,
} from '@/lib/actions/staff-hcm';

export default function ReportsPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || '';

  const [activeReport, setActiveReport] = useState<'dept' | 'qualifications' | 'attendance'>('dept');
  const [report, setReport] = useState<StaffReportsWorkspace>({
    totalActiveStaff: 0,
    qualifiedCount: 0,
    qualificationRate: 0,
    retentionRate: 0,
    punctualityRate: 0,
    byDepartment: [],
    byQualification: [],
    attendanceTrend: [],
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getStaffReportsWorkspace(tenant);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to load workforce reports.');
    } else {
      setReport(res.data);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const handleExportCsv = () => {
    const rows =
      activeReport === 'dept'
        ? report.byDepartment.map((d) => ['Department', d.label, String(d.count)])
        : activeReport === 'qualifications'
          ? report.byQualification.map((q) => ['Qualification', q.label, String(q.count)])
          : report.attendanceTrend.map((a) => ['Day', a.label, `${a.rate}%`]);

    const csvSafe = (val: unknown) => {
      const s = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = ['Category,Label,Value', ...rows.map((r) => r.map(csvSafe).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `staff-${activeReport}-report-${tenant}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <HCMHeader
        title="Workforce Analytics & Demographic Reports"
        subtitle="Explore department headcount distributions, academic credential tiers, active retention ratios, and attendance trends."
        badge={`${report.totalActiveStaff} Active Staff`}
        actionButton={
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all cursor-pointer print:hidden"
          >
            <Download className="w-4 h-4" />
            <span>Print / Export PDF</span>
          </button>
        }
      />

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex items-center gap-1 bg-[hsl(var(--bg-secondary))] p-1 rounded-2xl border border-[hsl(var(--border))] w-fit overflow-x-auto no-scrollbar print:hidden">
        {[
          { id: 'dept' as const, label: 'Department Headcount', icon: Users },
          { id: 'qualifications' as const, label: 'Academic Qualifications', icon: Award },
          { id: 'attendance' as const, label: 'Weekly Attendance Trends', icon: TrendingUp },
        ].map((rep) => (
          <button
            key={rep.id}
            type="button"
            onClick={() => setActiveReport(rep.id)}
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              activeReport === rep.id
                ? 'bg-[hsl(var(--accent))] text-white shadow-md shadow-[hsl(var(--accent)/0.25)]'
                : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            <rep.icon className="w-4 h-4" />
            <span>{rep.label}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4">
            <div>
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                {activeReport === 'dept' && 'Workforce Distribution by Department'}
                {activeReport === 'qualifications' && 'Academic Credential Demographics'}
                {activeReport === 'attendance' && 'Daily Attendance Percentages (Last 7 Days)'}
              </h3>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                Computed from live employee registries and verified attendance logs
              </p>
            </div>
            <button type="button" onClick={handleExportCsv} className="text-xs text-[hsl(var(--accent))] font-bold hover:underline flex items-center gap-1 cursor-pointer print:hidden">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          {loading ? (
            <div className="h-64 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--accent))]" />
            </div>
          ) : (
            <div className="h-64 flex items-end justify-around gap-3 px-2 sm:px-6 pt-10 relative">
              {activeReport === 'dept' && (
                report.byDepartment.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] self-center">No department distribution data yet.</p>
                ) : (
                  report.byDepartment.map((item) => (
                    <div key={item.label} className="flex flex-col items-center gap-2 w-14 sm:w-20 h-full justify-end group">
                      <span className="text-[10px] font-bold text-[hsl(var(--text-primary))]">{item.count}</span>
                      <div className="w-full rounded-t-xl bg-gradient-to-t from-[hsl(var(--accent)/0.4)] to-[hsl(var(--accent))]" style={{ height: `${Math.max(8, item.pct)}%` }} />
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] font-bold text-center truncate w-full" title={item.label}>{item.label}</span>
                    </div>
                  ))
                )
              )}

              {activeReport === 'qualifications' && (
                report.byQualification.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] self-center">No qualification records yet.</p>
                ) : (
                  report.byQualification.map((item) => (
                    <div key={item.label} className="flex flex-col items-center gap-2 w-14 sm:w-20 h-full justify-end group">
                      <span className="text-[10px] font-bold text-blue-400">{item.count}</span>
                      <div className="w-full rounded-t-xl bg-gradient-to-t from-blue-500/30 to-blue-500" style={{ height: `${Math.max(8, item.pct)}%` }} />
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] font-bold text-center truncate w-full" title={item.label}>{item.label}</span>
                    </div>
                  ))
                )
              )}

              {activeReport === 'attendance' && (
                report.attendanceTrend.length === 0 ? (
                  <p className="text-xs text-[hsl(var(--text-tertiary))] self-center">No attendance logs recorded over the last 7 days.</p>
                ) : (
                  report.attendanceTrend.map((item) => (
                    <div key={item.label} className="flex flex-col items-center gap-2 w-14 sm:w-20 h-full justify-end group">
                      <span className="text-[10px] font-bold text-emerald-400">{item.rate}%</span>
                      <div className="w-full rounded-t-xl bg-gradient-to-t from-emerald-500/30 to-emerald-500" style={{ height: `${Math.max(8, item.rate)}%` }} />
                      <span className="text-[10px] text-[hsl(var(--text-tertiary))] font-bold text-center truncate w-full">{item.label}</span>
                    </div>
                  ))
                )
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="glass-card p-5 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-4 shadow-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-secondary))] pb-2 border-b border-[hsl(var(--border))]">
              Key Metrics Summary
            </h3>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[hsl(var(--text-tertiary))]">Total Active Staff</span>
                <span className="font-bold text-[hsl(var(--text-primary))]">{report.totalActiveStaff}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[hsl(var(--text-tertiary))]">Recorded Qualifications</span>
                <span className="font-bold text-emerald-400">{report.qualificationRate}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[hsl(var(--text-tertiary))]">Active Staff Retention</span>
                <span className="font-bold text-[hsl(var(--accent))]">{report.retentionRate}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[hsl(var(--text-tertiary))]">Punctuality Index (7d)</span>
                <span className="font-bold text-emerald-400">{report.punctualityRate}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
