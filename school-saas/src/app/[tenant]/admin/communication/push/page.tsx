'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Bell, Plus, Search, X, Loader2, CheckCircle2 } from 'lucide-react';
import {
  dispatchCommunication,
  getChannelLogsWorkspace,
  getCommunicationAudienceSummary,
  type AudienceSummary,
  type ChannelLogItem,
  type CommAudience,
} from '@/lib/actions/communication';

export default function PushNotificationsPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [pushes, setPushes] = useState<ChannelLogItem[]>([]);
  const [audience, setAudience] = useState<AudienceSummary | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [deepLink, setDeepLink] = useState('');
  const [audienceType, setAudienceType] = useState<CommAudience>('all_students');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const [logsRes, audRes] = await Promise.all([
      getChannelLogsWorkspace(tenant, 'push'),
      getCommunicationAudienceSummary(tenant),
    ]);
    if (logsRes.success) setPushes(logsRes.items);
    else setErrorMsg(logsRes.error ?? 'Failed to load push notifications.');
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
      mode: 'push',
      title,
      body,
      audienceType,
      channels: ['push', 'in_app'],
      deepLink: deepLink.trim() || undefined,
    });
    setSending(false);
    if (res.success) {
      setModalOpen(false);
      setTitle('');
      setBody('');
      setDeepLink('');
      setFeedbackMsg(`Push alert dispatched to ${res.recipientCount ?? 0} recipients.`);
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to send push notification.');
    }
  };

  const filtered = pushes.filter((row) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      row.title.toLowerCase().includes(q) ||
      row.recipientName.toLowerCase().includes(q) ||
      row.targetGroup.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Push Notifications Dispatcher
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
            Configure deep-linked mobile and portal push alerts and track live delivery statuses.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold transition-colors w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Send Push Alert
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

      <div className="glass-card p-3 sm:p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search push alerts by title or target..."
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
              Loading push notifications...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              No push notifications sent yet.
            </div>
          ) : (
            filtered.map((row) => (
              <div key={row.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <Bell className="w-4 h-4 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] leading-snug">
                      {row.title}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold uppercase text-emerald-400 shrink-0">
                    {row.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[hsl(var(--text-secondary))]">
                  <span>{row.recipientName}</span>
                  <span>·</span>
                  <span>{row.targetGroup}</span>
                </div>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">{row.date}</p>
              </div>
            ))
          )}
        </div>

        {/* Desktop & tablet table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Notification Title', 'Recipient', 'Target Group', 'Sent Date', 'Status'].map((h) => (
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
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    Loading push notifications...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    No push notifications sent yet.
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
                        <Bell className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                        <span>{row.title}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">{row.recipientName}</td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">{row.targetGroup}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] tabular-nums">{row.date}</td>
                    <td className="px-5 py-3.5">
                      <span className="text-[11px] font-bold uppercase text-emerald-400">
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
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Send Push Notification</h2>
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
                  Target Audience
                </label>
                <select
                  value={audienceType}
                  onChange={(e) => setAudienceType(e.target.value as CommAudience)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  <option value="all_students">All Students ({audience?.counts.all_students ?? 0})</option>
                  <option value="all_parents">All Parents ({audience?.counts.all_parents ?? 0})</option>
                  <option value="all_teachers">Teaching Faculty ({audience?.counts.all_teachers ?? 0})</option>
                  <option value="all_staff">All Staff ({audience?.counts.all_staff ?? 0})</option>
                  <option value="all_community">
                    Entire School Community ({audience?.counts.all_community ?? 0})
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Alert Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., New Assignment Materials Available"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Notification Body
                </label>
                <textarea
                  required
                  rows={3}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Brief push notification text..."
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Deep Link Path (Optional)
                </label>
                <input
                  type="text"
                  value={deepLink}
                  onChange={(e) => setDeepLink(e.target.value)}
                  placeholder={`/${tenant}/student`}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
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
                  Dispatch Push
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
