'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Clock, Plus, Send, XCircle, X, Loader2, CheckCircle2 } from 'lucide-react';
import {
  cancelScheduledMessage,
  dispatchCommunication,
  dispatchScheduledNow,
  getScheduledMessagesWorkspace,
  type CommAudience,
  type CommChannel,
  type ScheduledMessageItem,
} from '@/lib/actions/communication';

export default function ScheduledMessagesPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [items, setItems] = useState<ScheduledMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [audienceType, setAudienceType] = useState<CommAudience>('all_parents');
  const [channels, setChannels] = useState<CommChannel[]>(['email', 'in_app']);

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getScheduledMessagesWorkspace(tenant);
    if (res.success) setItems(res.items);
    else setErrorMsg(res.error ?? 'Failed to load scheduled queue.');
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

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    const res = await dispatchCommunication(tenant, {
      mode: 'scheduled',
      title: subject,
      body,
      audienceType,
      channels,
      scheduledAt,
    });
    setSubmitting(false);
    if (res.success) {
      setModalOpen(false);
      setSubject('');
      setBody('');
      setScheduledAt('');
      setFeedbackMsg('Announcement queued for scheduled dispatch.');
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to schedule announcement.');
    }
  };

  const handleSendNow = async (id: string) => {
    setBusyId(id);
    setErrorMsg(null);
    const res = await dispatchScheduledNow(tenant, id);
    setBusyId(null);
    if (res.success) {
      setFeedbackMsg(`Scheduled item dispatched now to ${res.recipientCount ?? 0} recipients.`);
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to dispatch scheduled item.');
    }
  };

  const handleCancel = async (id: string) => {
    setBusyId(id);
    setErrorMsg(null);
    const res = await cancelScheduledMessage(tenant, id);
    setBusyId(null);
    if (res.success) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      setFeedbackMsg('Scheduled announcement cancelled.');
    } else {
      setErrorMsg(res.error ?? 'Failed to cancel scheduled item.');
    }
  };

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Scheduled Announcements
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
            Schedule PTA reminders, fee invoice notices, or event countdowns for future delivery.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold transition-colors w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Schedule Message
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
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-[hsl(var(--border)/0.5)]">
          {loading ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              Loading scheduled timeline...
            </div>
          ) : items.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              No pending scheduled announcements in queue.
            </div>
          ) : (
            items.map((row) => (
              <div key={row.id} className="p-4 space-y-3">
                <div className="flex items-start gap-2 min-w-0">
                  <Clock className="w-4 h-4 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] leading-snug">
                      {row.subject}
                    </p>
                    <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                      {row.target} · <span className="uppercase font-semibold">{row.channels.join(' + ')}</span>
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                      {row.scheduledAt}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void handleSendNow(row.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-semibold hover:bg-emerald-500/20 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" /> Send Now
                  </button>
                  <button
                    type="button"
                    disabled={busyId === row.id}
                    onClick={() => void handleCancel(row.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20 text-xs font-semibold hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancel
                  </button>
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
                {['Scheduled Subject', 'Target Group', 'Target Time Slot', 'Channel', 'Actions'].map((h) => (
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
                    Loading scheduled timeline...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    No pending scheduled announcements in queue.
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                  >
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                        <span>{row.subject}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))]">{row.target}</td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] tabular-nums">
                      {row.scheduledAt}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] font-bold uppercase">
                      {row.channels.join(' + ')}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => void handleSendNow(row.id)}
                          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-semibold hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap"
                        >
                          <Send className="w-3 h-3" /> Send Now
                        </button>
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => void handleCancel(row.id)}
                          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 text-xs font-semibold hover:bg-rose-500/20 disabled:opacity-50 whitespace-nowrap"
                        >
                          <XCircle className="w-3 h-3" /> Cancel
                        </button>
                      </div>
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
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">Schedule Future Announcement</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSchedule} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Target Audience
                  </label>
                  <select
                    value={audienceType}
                    onChange={(e) => setAudienceType(e.target.value as CommAudience)}
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="all_parents">All Parents</option>
                    <option value="all_students">All Students</option>
                    <option value="all_teachers">Teaching Faculty</option>
                    <option value="all_staff">All Staff</option>
                    <option value="all_community">All Community</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Target Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Channels
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['email', 'sms', 'push', 'in_app'] as CommChannel[]).map((ch) => {
                    const active = channels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          active
                            ? 'bg-[hsl(var(--accent)/0.15)] border-[hsl(var(--accent))] text-[hsl(var(--accent))]'
                            : 'bg-[hsl(var(--bg-tertiary))] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))]'
                        }`}
                      >
                        {ch === 'in_app' ? 'In-App Portal' : ch.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Term Fee Reminder Notice"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Message Content
                </label>
                <textarea
                  required
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write message content to be sent at the scheduled slot..."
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
                  disabled={submitting}
                  className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold disabled:opacity-50 w-full sm:w-auto"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Queue Announcement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
