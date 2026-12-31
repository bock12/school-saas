'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ClipboardList, Search, RefreshCw, CheckCircle2 } from 'lucide-react';
import {
  getCommunicationAuditLogs,
  retryFailedDelivery,
  type CommunicationAuditLogItem,
} from '@/lib/actions/communication';

export default function CommunicationLogsPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [logs, setLogs] = useState<CommunicationAuditLogItem[]>([]);
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getCommunicationAuditLogs(tenant);
    if (res.success) setLogs(res.logs);
    else setErrorMsg(res.error ?? 'Failed to load audit logs.');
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

  const handleRetry = async (deliveryId: string) => {
    setRetryingId(deliveryId);
    setErrorMsg(null);
    setFeedbackMsg(null);
    const res = await retryFailedDelivery(tenant, deliveryId);
    setRetryingId(null);
    if (res.success) {
      setFeedbackMsg('Delivery re-dispatched successfully.');
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Retry failed.');
    }
  };

  const filtered = logs.filter((l) => {
    if (channelFilter !== 'ALL' && l.channel !== channelFilter) return false;
    if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.recipient.toLowerCase().includes(q) ||
      l.sender.toLowerCase().includes(q) ||
      l.title.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Communication Audit Logs
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
            Audit trail of every outbound delivery, failure diagnostics, and retry controls.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-sm sm:text-xs font-semibold text-[hsl(var(--text-primary))] w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <RefreshCw className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {feedbackMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
          {errorMsg}
        </div>
      )}

      <div className="glass-card p-3 sm:p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search logs by sender, recipient, or subject..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-11 sm:h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
          />
        </div>
        <div className="grid grid-cols-2 md:flex gap-2.5">
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] w-full md:w-auto"
          >
            <option value="ALL">All Channels</option>
            <option value="SMS">SMS</option>
            <option value="EMAIL">Email</option>
            <option value="PUSH">Push</option>
            <option value="IN_APP">In-App</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] w-full md:w-auto"
          >
            <option value="ALL">All Statuses</option>
            <option value="Sent">Sent</option>
            <option value="Delivered">Delivered</option>
            <option value="Failed">Failed</option>
          </select>
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[hsl(var(--border)/0.5)]">
          {loading ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              Loading delivery audit logs...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              No communication audit logs match your criteria.
            </div>
          ) : (
            filtered.map((row) => (
              <div key={row.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <ClipboardList className="w-4 h-4 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                        {row.title}
                      </p>
                      <p className="text-xs text-[hsl(var(--text-secondary))] truncate">
                        From {row.sender} · To {row.recipient}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold uppercase shrink-0 ${
                      row.status === 'Failed' ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                  <span className="uppercase font-medium text-[hsl(var(--text-secondary))]">{row.channel}</span>
                  <span>{row.time}</span>
                </div>
                {row.reason && row.reason !== '—' && (
                  <p className="text-xs text-rose-400">{row.reason}</p>
                )}
                {row.status === 'Failed' && (
                  <button
                    type="button"
                    disabled={retryingId === row.id}
                    onClick={() => void handleRetry(row.id)}
                    className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[hsl(var(--accent)/0.12)] border border-[hsl(var(--accent)/0.3)] text-xs text-[hsl(var(--accent))] font-semibold disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${retryingId === row.id ? 'animate-spin' : ''}`} />
                    Re-send
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {/* Desktop & tablet table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Sender / Subject', 'Recipient', 'Channel', 'Timestamp', 'Status', 'Failure Reason', ''].map((h) => (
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
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    Loading delivery audit logs...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    No communication audit logs match your criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                  >
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                      <div className="flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                        <div>
                          <p>{row.sender}</p>
                          <p className="text-[11px] font-normal text-[hsl(var(--text-tertiary))] truncate max-w-xs">
                            {row.title}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">{row.recipient}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] uppercase">{row.channel}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] tabular-nums">{row.time}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-[11px] font-semibold uppercase ${
                          row.status === 'Failed' ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-rose-400">{row.reason}</td>
                    <td className="px-5 py-3.5 text-right">
                      {row.status === 'Failed' && (
                        <button
                          type="button"
                          disabled={retryingId === row.id}
                          onClick={() => void handleRetry(row.id)}
                          className="min-h-[36px] text-xs text-[hsl(var(--accent))] hover:underline font-semibold inline-flex items-center gap-1.5 ml-auto disabled:opacity-50 whitespace-nowrap"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${retryingId === row.id ? 'animate-spin' : ''}`} />
                          Re-send
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
