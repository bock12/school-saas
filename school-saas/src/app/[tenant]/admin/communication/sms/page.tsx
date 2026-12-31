'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Phone, Plus, Search, DollarSign, X, Loader2, CheckCircle2 } from 'lucide-react';
import {
  dispatchCommunication,
  getChannelLogsWorkspace,
  getCommunicationAudienceSummary,
  type AudienceSummary,
  type ChannelLogItem,
  type CommAudience,
} from '@/lib/actions/communication';

export default function SMSPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [logs, setLogs] = useState<ChannelLogItem[]>([]);
  const [unitCostUsd, setUnitCostUsd] = useState(0.02);
  const [audience, setAudience] = useState<AudienceSummary | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audienceType, setAudienceType] = useState<CommAudience>('all_parents');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const [logsRes, audRes] = await Promise.all([
      getChannelLogsWorkspace(tenant, 'sms'),
      getCommunicationAudienceSummary(tenant),
    ]);
    if (logsRes.success) {
      setLogs(logsRes.items);
      setUnitCostUsd(logsRes.unitCostUsd);
    } else {
      setErrorMsg(logsRes.error ?? 'Failed to load SMS logs.');
    }
    if (audRes.success) setAudience(audRes.data);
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

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    const res = await dispatchCommunication(tenant, {
      mode: 'sms',
      title: title.trim() || 'SMS Alert',
      body: message,
      audienceType,
      channels: ['sms'],
    });
    setSending(false);
    if (res.success) {
      setModalOpen(false);
      setTitle('');
      setMessage('');
      setFeedbackMsg(`Bulk SMS processed for ${res.recipientCount ?? 0} recipients.`);
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to dispatch SMS.');
    }
  };

  const filtered = logs.filter((l) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      l.recipientName.toLowerCase().includes(q) ||
      l.recipientContact.toLowerCase().includes(q) ||
      l.message.toLowerCase().includes(q)
    );
  });

  const totalCost = logs.reduce((acc, item) => acc + item.costUsd, 0);

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Outbound SMS Gateway Logs
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1 tabular-nums">
            Urgent alert delivery statuses, bulk dispatch summaries, and SMS usage (${unitCostUsd.toFixed(2)}/msg).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
          <div className="min-h-[40px] flex items-center px-3 py-2 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-secondary))] tabular-nums">
            Cumulative Cost:{' '}
            <span className="font-bold text-[hsl(var(--text-primary))] ml-1">${totalCost.toFixed(2)}</span>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold transition-colors flex-1 sm:flex-initial whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Send Bulk SMS
          </button>
        </div>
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

      <div className="glass-card p-3 sm:p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search SMS logs by recipient, phone, or message..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-11 sm:h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
          />
        </div>
      </div>

      <div className="glass-card overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[hsl(var(--border)/0.5)]">
          {loading ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              Loading SMS gateway logs...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              No SMS deliveries recorded yet.
            </div>
          ) : (
            filtered.map((row) => (
              <div key={row.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Phone className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                        {row.recipientName}
                      </p>
                      <p className="text-xs font-mono text-[hsl(var(--text-tertiary))] truncate">
                        {row.recipientContact}
                      </p>
                    </div>
                  </div>
                  <span
                    title={row.failureReason ?? undefined}
                    className={`text-[11px] font-bold uppercase shrink-0 ${
                      row.status === 'failed' ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
                <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2">{row.message}</p>
                <div className="flex items-center justify-between text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                  <span>{row.date}</span>
                  <span className="font-mono font-semibold text-[hsl(var(--text-secondary))]">
                    ${row.costUsd.toFixed(2)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop & tablet table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Recipient', 'Phone', 'Message Snippet', 'Dispatch Date', 'SMS Charge', 'Status'].map((h) => (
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
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    Loading SMS gateway logs...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    No SMS deliveries recorded yet.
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
                        <Phone className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                        <span>{row.recipientName}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-mono">
                      {row.recipientContact}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))] max-w-xs truncate" title={row.message}>
                      {row.message}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] tabular-nums">{row.date}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-mono tabular-nums">
                      <span className="inline-flex items-center gap-0.5">
                        <DollarSign className="w-3 h-3 text-[hsl(var(--text-tertiary))]" />
                        {row.costUsd.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        title={row.failureReason ?? undefined}
                        className={`text-[11px] font-bold uppercase ${
                          row.status === 'failed' ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-2 sm:p-4">
          <div className="glass-card w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-[hsl(var(--border))] p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Dispatch Bulk SMS</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSend} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Recipient Group
                </label>
                <select
                  value={audienceType}
                  onChange={(e) => setAudienceType(e.target.value as CommAudience)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  <option value="all_parents">All Parents ({audience?.counts.all_parents ?? 0})</option>
                  <option value="all_teachers">Teaching Faculty ({audience?.counts.all_teachers ?? 0})</option>
                  <option value="all_staff">All Staff ({audience?.counts.all_staff ?? 0})</option>
                  <option value="all_students">All Students ({audience?.counts.all_students ?? 0})</option>
                  <option value="all_community">All Profiles ({audience?.counts.all_community ?? 0})</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Campaign Reference Label
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Early Dismissal Notice"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5 tabular-nums">
                  <label>SMS Message Text</label>
                  <span>{message.length}/320 chars</span>
                </div>
                <textarea
                  required
                  maxLength={320}
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Type concise SMS notice..."
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))] w-full sm:w-auto"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold disabled:opacity-50 w-full sm:w-auto"
                >
                  {sending && <Loader2 className="w-4 h-4 animate-spin" />}
                  Send SMS Batch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
