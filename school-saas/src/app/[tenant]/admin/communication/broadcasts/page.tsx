'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Megaphone, Plus, X, Loader2, CheckCircle2, Users } from 'lucide-react';
import {
  dispatchCommunication,
  getBroadcastsWorkspace,
  getCommunicationAudienceSummary,
  getTemplatesWorkspace,
  type AudienceSummary,
  type BroadcastItem,
  type CommAudience,
  type CommChannel,
  type CommunicationTemplateItem,
} from '@/lib/actions/communication';

export default function BroadcastsPage() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [broadcasts, setBroadcasts] = useState<BroadcastItem[]>([]);
  const [audience, setAudience] = useState<AudienceSummary | null>(null);
  const [templates, setTemplates] = useState<CommunicationTemplateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formBody, setFormBody] = useState('');
  const [formAudience, setFormAudience] = useState<CommAudience>('all_parents');
  const [formChannels, setFormChannels] = useState<CommChannel[]>(['in_app', 'email']);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  const loadData = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const [bRes, aRes, tRes] = await Promise.all([
      getBroadcastsWorkspace(tenant),
      getCommunicationAudienceSummary(tenant),
      getTemplatesWorkspace(tenant),
    ]);
    if (bRes.success) setBroadcasts(bRes.broadcasts);
    else setErrorMsg(bRes.error ?? 'Failed to load broadcasts.');
    if (aRes.success) setAudience(aRes.data);
    if (tRes.success) setTemplates(tRes.templates.filter((t) => t.isActive));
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
    setFormChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((c) => c !== ch) : prev) : [...prev, ch],
    );
  };

  const applyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const found = templates.find((t) => t.id === tplId);
    if (found) {
      setFormTitle(found.subject);
      setFormBody(found.body);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    const res = await dispatchCommunication(tenant, {
      mode: 'broadcast',
      title: formTitle,
      body: formBody,
      audienceType: formAudience,
      channels: formChannels,
      templateId: selectedTemplateId || undefined,
    });
    setSubmitting(false);

    if (res.success) {
      setModalOpen(false);
      setFormTitle('');
      setFormBody('');
      setSelectedTemplateId('');
      setFeedbackMsg(
        `Broadcast sent to ${res.recipientCount ?? 0} recipients (${res.deliveryCount ?? 0} channel deliveries queued/sent).`,
      );
      await loadData();
    } else {
      setErrorMsg(res.error ?? 'Failed to dispatch broadcast.');
    }
  };

  return (
    <div className="space-y-5 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight">
            Multi-Channel Broadcasts
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] mt-1">
            Send a single message across SMS, Email, Push, and In-App to targeted school groups.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-lg bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white text-sm font-semibold transition-colors w-full sm:w-auto shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Create Broadcast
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
              Loading broadcasts...
            </div>
          ) : broadcasts.length === 0 ? (
            <div className="p-6 text-center text-sm text-[hsl(var(--text-tertiary))]">
              No broadcasts dispatched yet. Tap &ldquo;Create Broadcast&rdquo; to send an announcement.
            </div>
          ) : (
            broadcasts.map((row) => (
              <div key={row.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 min-w-0">
                    <Megaphone className="w-4 h-4 text-[hsl(var(--accent))] shrink-0 mt-0.5" />
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] leading-snug">
                      {row.subject}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold uppercase text-emerald-400 shrink-0">
                    {row.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[hsl(var(--text-secondary))] tabular-nums">
                  <span>{row.target}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                    {row.reach} recipients
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[hsl(var(--text-tertiary))] pt-1">
                  <span className="uppercase font-medium text-[hsl(var(--text-secondary))]">
                    {row.channels.join(', ')}
                  </span>
                  <span>{row.sentAt}</span>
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
                {['Broadcast Subject', 'Audience', 'Total Reach', 'Channels Used', 'Sent Time', 'Status'].map((h) => (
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
                    Loading broadcasts...
                  </td>
                </tr>
              ) : broadcasts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    No broadcasts dispatched yet. Click &ldquo;Create Broadcast&rdquo; to send an announcement.
                  </td>
                </tr>
              ) : (
                broadcasts.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                  >
                    <td className="px-5 py-3.5 text-sm font-semibold text-[hsl(var(--text-primary))]">
                      <div className="flex items-center gap-2">
                        <Megaphone className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
                        <span>{row.subject}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">{row.target}</td>
                    <td className="px-5 py-3.5 text-sm text-[hsl(var(--text-secondary))] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                        {row.reach} Recipients
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] uppercase">
                      {row.channels.join(', ')}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-tertiary))] tabular-nums">{row.sentAt}</td>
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
              <h2 className="text-lg font-bold text-[hsl(var(--text-primary))]">New Multi-Channel Broadcast</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {templates.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                    Use Saved Template (Optional)
                  </label>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => applyTemplate(e.target.value)}
                    className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="">-- Compose manually --</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Target Audience
                </label>
                <select
                  value={formAudience}
                  onChange={(e) => setFormAudience(e.target.value as CommAudience)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                >
                  <option value="all_parents">
                    All Parents &amp; Guardians ({audience?.counts.all_parents ?? 0})
                  </option>
                  <option value="all_students">All Students ({audience?.counts.all_students ?? 0})</option>
                  <option value="all_teachers">Teaching Faculty ({audience?.counts.all_teachers ?? 0})</option>
                  <option value="all_staff">All Staff &amp; Admins ({audience?.counts.all_staff ?? 0})</option>
                  <option value="all_community">
                    Entire School Community ({audience?.counts.all_community ?? 0})
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Delivery Channels
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['in_app', 'email', 'sms', 'push'] as CommChannel[]).map((ch) => {
                    const active = formChannels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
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
                  Broadcast Subject
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g., Mid-Term Assembly Schedule"
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1.5">
                  Announcement Message
                </label>
                <textarea
                  required
                  rows={4}
                  value={formBody}
                  onChange={(e) => setFormBody(e.target.value)}
                  placeholder="Write the message to send across selected channels..."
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
                  Dispatch Broadcast
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
