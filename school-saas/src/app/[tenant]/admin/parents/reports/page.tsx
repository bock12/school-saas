'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { TrendingUp, Users, Download, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  getParentsDashboardSummary,
  type ParentsDashboardSummary,
} from '@/lib/actions/parents';

export default function ReportsPage() {
  const params = useParams();
  const tenant = String(params.tenant || '');

  const [activeReport, setActiveReport] = useState<'engagement' | 'links'>('engagement');
  const [summary, setSummary] = useState<ParentsDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getParentsDashboardSummary(tenant);
    if (!res.success) {
      setError(res.error || 'Failed to load parent analytics.');
      setSummary(null);
    } else {
      setSummary(res.data);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadReports();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadReports]);

  const handleExportCsv = () => {
    if (!summary) return;
    const lines: string[] = [
      'Metric,Value',
      `Total Parent Contacts,${summary.totalParents}`,
      `Portal Registered Accounts,${summary.portalRegisteredCount}`,
      `Portal Activation Rate,${summary.portalActivationRate}%`,
      `Active Student-Parent Relationships,${summary.activeRelations}`,
      `Financial Sponsors,${summary.financialSponsors}`,
      `Students Missing Guardian Link,${summary.missingGuardianStudents}`,
      `Students Missing Emergency Contact,${summary.missingEmergencyStudents}`,
      `Broadcasts Dispatched,${summary.totalNotificationsSent}`,
      `Delivery Success Rate,${summary.deliverySuccessRate}%`,
      '',
      'Monthly Onboarding,Count',
      ...summary.monthlyRegistrations.map((m) => `${m.label},${m.count}`),
      '',
      'Household Size,Count',
      ...summary.siblingDistribution.map((s) => `${s.label},${s.count}`),
      '',
      'Relationship Type,Count',
      ...summary.relationshipBreakdown.map((r) => `${r.relationship},${r.count}`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `parent_analytics_summary_${tenant}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const monthlyMax = Math.max(
    1,
    ...(summary?.monthlyRegistrations.map((m) => m.count) || [1]),
  );
  const siblingMax = Math.max(
    1,
    ...(summary?.siblingDistribution.map((s) => s.count) || [1]),
  );

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Parent RMS Analytics &amp; Reports
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Live parent portal activation rates, onboarding volume, communication delivery, and sibling link coverage.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void loadReports()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={handleExportCsv}
            disabled={!summary}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV Summary
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="glass-card p-1 flex gap-1 w-fit overflow-x-auto whitespace-nowrap">
        {[
          { id: 'engagement' as const, label: 'Parent Onboarding & Comms', icon: TrendingUp },
          { id: 'links' as const, label: 'Sibling & Relationship Coverage', icon: Users },
        ].map((rep) => (
          <button
            key={rep.id}
            onClick={() => setActiveReport(rep.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeReport === rep.id
                ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.2)]'
                : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
            }`}
          >
            <rep.icon className="w-3.5 h-3.5" /> {rep.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card p-5 space-y-6 border border-[hsl(var(--border))]">
          <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
            <div>
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                {activeReport === 'engagement'
                  ? 'Parent Contact Onboarding (Last 6 Months)'
                  : 'Household Sibling Distribution'}
              </h3>
              <p className="text-xs text-[hsl(var(--text-tertiary))]">
                Computed directly from school parent and enrollment tables
              </p>
            </div>
          </div>

          {loading ? (
            <div className="h-64 flex items-center justify-center text-sm text-[hsl(var(--text-tertiary))]">
              Computing live analytics...
            </div>
          ) : activeReport === 'engagement' ? (
            <div className="h-64 flex items-end justify-around gap-3 px-4 pt-8 border-b border-[hsl(var(--border)/0.6)] pb-4">
              {(summary?.monthlyRegistrations || []).map((item) => {
                const heightPct = Math.max(6, Math.round((item.count / monthlyMax) * 100));
                return (
                  <div key={item.label} className="flex flex-col items-center gap-2 flex-1 max-w-[68px]">
                    <span className="text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums">
                      {item.count}
                    </span>
                    <div className="w-full h-40 flex items-end">
                      <div
                        className="w-full rounded-t-md bg-gradient-to-t from-[hsl(var(--accent)/0.65)] to-[hsl(var(--accent))] transition-all"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-[hsl(var(--text-tertiary))]">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-6">
              <div className="h-56 flex items-end justify-around gap-6 px-4 pt-6 border-b border-[hsl(var(--border)/0.6)] pb-4">
                {(summary?.siblingDistribution || []).map((item) => {
                  const heightPct = Math.max(6, Math.round((item.count / siblingMax) * 100));
                  return (
                    <div key={item.label} className="flex flex-col items-center gap-2 flex-1 max-w-[120px]">
                      <span className="text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums">
                        {item.count}
                      </span>
                      <div className="w-full h-36 flex items-end">
                        <div
                          className="w-full rounded-t-md bg-gradient-to-t from-blue-500/55 to-blue-500 transition-all"
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-[hsl(var(--text-tertiary))] text-center">
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {summary && summary.relationshipBreakdown.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    Relationship Types Breakdown
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {summary.relationshipBreakdown.map((rel) => (
                      <div
                        key={rel.relationship}
                        className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary)/0.5)] border border-[hsl(var(--border))]"
                      >
                        <p className="text-xs text-[hsl(var(--text-tertiary))] capitalize">
                          {rel.relationship}
                        </p>
                        <p className="text-lg font-bold text-[hsl(var(--text-primary))] tabular-nums mt-0.5">
                          {rel.count}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="glass-card p-5 space-y-4 h-fit text-xs text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))]">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
            Live Summary Indicators
          </h3>
          <div className="space-y-4">
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-0.5">Portal Activation Rate</span>
              <p className="text-xl font-bold text-emerald-500 tabular-nums">
                {summary ? `${summary.portalActivationRate}%` : '—'}
              </p>
              <span className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                {summary?.portalRegisteredCount ?? 0} of {summary?.totalParents ?? 0} parent contacts linked
              </span>
            </div>
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-0.5">Active Student Links</span>
              <p className="text-xl font-bold text-[hsl(var(--accent))] tabular-nums">
                {summary?.activeRelations ?? 0}
              </p>
            </div>
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-0.5">Primary Financial Sponsors</span>
              <p className="text-xl font-bold text-[hsl(var(--text-primary))] tabular-nums">
                {summary?.financialSponsors ?? 0}
              </p>
            </div>
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-0.5">
                Broadcasts &amp; Delivery Success
              </span>
              <p className="text-sm font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                {summary?.totalNotificationsSent ?? 0} broadcasts ({summary?.deliverySuccessRate ?? 0}% delivered)
              </p>
            </div>
            <div>
              <span className="text-[hsl(var(--text-tertiary))] block mb-0.5">
                Compliance Gaps
              </span>
              <p className="text-xs font-semibold text-amber-500 tabular-nums">
                {summary?.missingGuardianStudents ?? 0} student(s) missing guardian link ·{' '}
                {summary?.missingEmergencyStudents ?? 0} missing emergency flag
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
