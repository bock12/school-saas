'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Download } from 'lucide-react';
import {
  getDeliveryReportsWorkspace,
  type DeliveryReportsWorkspace,
} from '@/lib/actions/communication';

export default function DeliveryReportsPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [data, setData] = useState<DeliveryReportsWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getDeliveryReportsWorkspace(tenant);
    if (res.success) setData(res.data);
    else {
      setErrorMsg(res.error ?? 'Failed to load delivery reports.');
      setData(res.data);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const handleExportCsv = () => {
    if (!data || data.daily.length === 0) return;
    const rows = [
      ['Date', 'Total Sent', 'Delivered', 'Failed', 'Success Rate (%)', 'SMS Rate (%)', 'Email Open (%)'],
      ...data.daily.map((d) => [
        d.date,
        String(d.totalSent),
        String(d.delivered),
        String(d.failed),
        String(d.successRate),
        String(d.smsDeliveredRate),
        String(d.emailOpenRate),
      ]),
    ];
    const csvSafe = (val: string) => {
      const s = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const csv = rows.map((r) => r.map(csvSafe).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `delivery-reports-${tenant}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const dailyBars = [...(data?.daily ?? [])].slice(0, 7).reverse();

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Delivery &amp; Open Rate Reports
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
            Review real-time success trends, SMS delivery speeds, email open rates, and channel breakdown metrics.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={!data || data.daily.length === 0}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-sm font-semibold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--border-hover))] disabled:opacity-50 w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Download className="w-4 h-4" /> Export CSV
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        <div className="lg:col-span-2 glass-card p-4 sm:p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">Delivery Success Trends</h3>
              <p className="text-xs text-[hsl(var(--text-tertiary))] tabular-nums">
                Overall success rate: {data?.overallRate ?? 0}% across {data?.totalDeliveries ?? 0} deliveries
              </p>
            </div>
          </div>

          {loading ? (
            <div className="h-56 sm:h-64 flex items-center justify-center text-sm text-[hsl(var(--text-tertiary))]">
              Loading delivery trend analytics...
            </div>
          ) : dailyBars.length === 0 ? (
            <div className="h-56 sm:h-64 flex items-center justify-center text-sm text-[hsl(var(--text-tertiary))]">
              No delivery metrics recorded yet.
            </div>
          ) : (
            <div className="h-56 sm:h-64 flex items-end justify-around gap-1.5 sm:gap-3 px-1 sm:px-4 pt-8 relative">
              {dailyBars.map((item) => {
                const heightPct = Math.max(8, Math.round(item.successRate));
                return (
                  <div key={item.date} className="flex flex-col items-center gap-1.5 sm:gap-2 flex-1 min-w-0 max-w-20 group">
                    <div className="text-[10px] font-bold text-[hsl(var(--text-secondary))] tabular-nums">
                      {item.successRate}%
                    </div>
                    <div className="w-full h-36 sm:h-44 flex items-end">
                      <div
                        className="w-full rounded-t bg-gradient-to-t from-[hsl(var(--accent)/0.6)] to-[hsl(var(--accent))] transition-all duration-500"
                        style={{ height: `${heightPct}%` }}
                        title={`${item.label}: ${item.delivered}/${item.totalSent} delivered`}
                      />
                    </div>
                    <span className="text-[10px] text-[hsl(var(--text-tertiary))] text-center truncate w-full">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {data && data.channelSummary.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[hsl(var(--border))]">
              {data.channelSummary.map((ch) => (
                <div
                  key={ch.channel}
                  className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]"
                >
                  <p className="text-[10px] font-bold uppercase text-[hsl(var(--text-tertiary))]">{ch.channel}</p>
                  <p className="text-base font-bold text-[hsl(var(--text-primary))] mt-0.5 tabular-nums">{ch.rate}%</p>
                  <p className="text-[11px] text-[hsl(var(--text-secondary))] tabular-nums">
                    {ch.sent}/{ch.total} ok · {ch.failed} failed
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card p-4 sm:p-5 space-y-4 h-fit text-xs text-[hsl(var(--text-secondary))]">
          <h3 className="text-base font-semibold text-[hsl(var(--text-primary))] pb-2 border-b border-[hsl(var(--border))]">
            Daily Breakdown
          </h3>
          {loading ? (
            <p className="text-[hsl(var(--text-tertiary))]">Loading...</p>
          ) : !data || data.daily.length === 0 ? (
            <p className="text-[hsl(var(--text-tertiary))]">No daily delivery history recorded yet.</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto pr-1 tabular-nums">
              {data.daily.map((r) => (
                <div
                  key={r.date}
                  className="p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] space-y-1"
                >
                  <p className="font-bold text-[hsl(var(--text-primary))]">{r.date}</p>
                  <p>
                    Total sent: {r.totalSent} ({r.failed} failed)
                  </p>
                  <p className="text-emerald-400">SMS delivery rate: {r.smsDeliveredRate}%</p>
                  <p className="text-purple-400">Email open rate: {r.emailOpenRate}%</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
