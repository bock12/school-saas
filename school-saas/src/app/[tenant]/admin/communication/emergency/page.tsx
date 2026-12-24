'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { AlertTriangle, X, Loader2, CheckCircle2 } from 'lucide-react';
import {
  dispatchCommunication,
  getEmergencyAlertsWorkspace,
  type CommAudience,
  type CommChannel,
  type EmergencyAlertItem,
} from '@/lib/actions/communication';

export default function EmergencyAlertsPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [alerts, setAlerts] = useState<EmergencyAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audienceType, setAudienceType] = useState<CommAudience>('all_community');
  const [channels, setChannels] = useState<CommChannel[]>(['sms', 'email', 'push', 'in_app']);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getEmergencyAlertsWorkspace(tenant);
    if (res.success) {
      setAlerts(res.alerts);
    } else {
      setErrorMsg(res.error ?? 'Failed to load emergency alerts.');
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

  const toggleChannel = (ch: CommChannel) => {
    setChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((c) => c !== ch) : prev) : [...prev, ch],
    );
  };

  const handleTrigger = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    const res = await dispatchCommunication(tenant, {
      mode: 'emergency',
      priority: 'urgent',
      title,
      body,
      audienceType,
      channels,
    });
    setSending(false);
    if (res.success) {
      setModalOpen(false);
      setTitle('');
      setBody('');
      setFeedbackMsg(
        `Emergency alert triggered immediately to ${res.recipientCount ?? 0} community members across ${channels.join(', ').toUpperCase()}.`,
      );
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to trigger emergency alert.');
    }
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Emergency Alerts Desk</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Dispatch high-priority safety and closure notices simultaneously across SMS, Email, Push, and Portal banners.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white text-sm font-semibold transition-colors w-full sm:w-auto"
        >
          <AlertTriangle className="w-4 h-4" /> Trigger Emergency Alert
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

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Alert Title', 'Triggered Date', 'Channels Dispatched', 'Read Confirmations'].map((h) => (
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
                  <td colSpan={4} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    Loading emergency alert history...
                  </td>
                </tr>
              ) : alerts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    No emergency alerts have been triggered for this school.
                  </td>
                </tr>
              ) : (
                alerts.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                  >
                    <td className="px-5 py-3.5 text-sm font-semibold text-red-400">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                        <span>{row.title}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">{row.date}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] uppercase">
                      {row.channels.join(', ')}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-emerald-400 font-bold">
                      {row.confirmedPct}% confirmed ({row.readRecipients}/{row.totalRecipients})
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="glass-card w-full max-w-lg rounded-2xl border border-red-500/30 p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-3">
              <div className="flex items-center gap-2 text-red-400">
                <AlertTriangle className="w-5 h-5" />
                <h2 className="text-lg font-bold">Trigger Emergency Broadcast</h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleTrigger} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Affected Audience
                </label>
                <select
                  value={audienceType}
                  onChange={(e) => setAudienceType(e.target.value as CommAudience)}
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  <option value="all_community">Entire School Community</option>
                  <option value="all_parents">All Parents &amp; Guardians</option>
                  <option value="all_staff">All Staff &amp; Faculty</option>
                  <option value="all_students">All Students</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Escalation Channels
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['sms', 'email', 'push', 'in_app'] as CommChannel[]).map((ch) => {
                    const active = channels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          active
                            ? 'bg-red-500/20 border-red-500 text-red-300'
                            : 'bg-[hsl(var(--bg-tertiary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'
                        }`}
                      >
                        {ch === 'in_app' ? 'In-App Banner' : ch.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Emergency Headline
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Immediate Campus Closure Notice"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Instructions &amp; Safety Guidance
                </label>
                <textarea
                  required
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Provide clear instructions for parents, students, and staff..."
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-secondary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="flex items-center gap-2 px-5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {sending && <Loader2 className="w-4 h-4 animate-spin" />}
                  Broadcast Urgent Alert
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
