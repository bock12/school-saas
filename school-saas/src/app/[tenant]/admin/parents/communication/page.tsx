'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import {
  MessageSquare,
  Search,
  Plus,
  Mail,
  Send,
  X,
  ShieldAlert,
  CheckCircle2,
  Users,
  RefreshCw,
} from 'lucide-react';
import {
  getParentCommunicationsWorkspace,
  dispatchParentAnnouncement,
  type ParentCommunicationRecord,
} from '@/lib/actions/parents';

export default function CommunicationPage() {
  const params = useParams();
  const tenant = String(params.tenant || '');

  const [logs, setLogs] = useState<ParentCommunicationRecord[]>([]);
  const [parentsWithPortalCount, setParentsWithPortalCount] = useState(0);
  const [totalParentsCount, setTotalParentsCount] = useState(0);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Compose modal state
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [channel, setChannel] = useState<'in_app' | 'email' | 'sms'>('in_app');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [audienceLabel, setAudienceLabel] = useState('All Registered Parents');
  const [sending, setSending] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getParentCommunicationsWorkspace(tenant);
    if (!res.success) {
      setError(res.error || 'Failed to load communication logs.');
      setLogs([]);
    } else {
      setLogs(res.data.logs);
      setParentsWithPortalCount(res.data.parentsWithPortalCount);
      setTotalParentsCount(res.data.totalParentsCount);
      setCanManage(res.data.canManage);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace]);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    setFeedback(null);
    const res = await dispatchParentAnnouncement(tenant, {
      title,
      body,
      channel,
      priority,
      audienceLabel,
    });
    setSending(false);
    if (!res.success) {
      setError(res.error || 'Failed to dispatch announcement.');
      return;
    }
    setFeedback(
      `Announcement published and queued for ${res.recipientCount ?? 0} linked parent portal account(s).`,
    );
    setTitle('');
    setBody('');
    setShowComposeModal(false);
    await loadWorkspace();
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.body.toLowerCase().includes(q) ||
        r.recipientsLabel.toLowerCase().includes(q) ||
        r.channel.toLowerCase().includes(q),
    );
  }, [logs, search]);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Communication Logs</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Dispatch parent announcements and review verified broadcast logs across portal, email, and SMS channels.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => void loadWorkspace()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canManage && (
            <button
              onClick={() => setShowComposeModal(true)}
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-sm font-semibold hover:opacity-90 transition-opacity flex-1 sm:flex-initial"
            >
              <Plus className="w-4 h-4" /> New Announcement
            </button>
          )}
        </div>
      </div>

      {/* Reach Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Total Parent Contacts</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] tabular-nums mt-1">{totalParentsCount}</p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Active Portal Reach</p>
          <p className="text-2xl font-bold text-emerald-500 tabular-nums mt-1">{parentsWithPortalCount}</p>
        </div>
        <div className="glass-card p-4 border border-[hsl(var(--border))]">
          <p className="text-xs font-medium text-[hsl(var(--text-tertiary))]">Logged Broadcasts</p>
          <p className="text-2xl font-bold text-[hsl(var(--accent))] tabular-nums mt-1">{logs.length}</p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Search */}
      <div className="glass-card p-4 border border-[hsl(var(--border))]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search broadcasts by subject, body, audience, or channel..."
            className="w-full h-10 pl-10 pr-4 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="glass-card overflow-hidden border border-[hsl(var(--border))]">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[hsl(var(--border))]">
                {['Sent Date', 'Subject & Summary', 'Audience', 'Channel', 'Priority', 'Status'].map((h) => (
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
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    Loading parent communication logs...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-[hsl(var(--text-tertiary))]">
                    No parent broadcasts recorded yet. Use &ldquo;New Announcement&rdquo; to send your first message.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[hsl(var(--border)/0.5)] table-row-hover transition-colors"
                  >
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-tertiary))] whitespace-nowrap tabular-nums">
                      {new Date(row.sentAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3.5 max-w-md">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">{row.title}</p>
                      <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2 mt-0.5">{row.body}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))]">
                      <div className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                        <span>{row.recipientsLabel}</span>
                      </div>
                      <span className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                        {row.recipientCount} delivered recipient{row.recipientCount === 1 ? '' : 's'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[hsl(var(--text-secondary))] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                        {row.channel}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs capitalize text-[hsl(var(--text-secondary))]">
                      {row.priority}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 capitalize">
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

      {/* Compose Announcement Modal */}
      {showComposeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="glass-card w-full max-w-lg p-6 space-y-5 border border-[hsl(var(--border))] rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[hsl(var(--border))]">
              <h2 className="text-base font-bold text-[hsl(var(--text-primary))] flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[hsl(var(--accent))]" />
                Send Parent Announcement
              </h2>
              <button
                onClick={() => setShowComposeModal(false)}
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDispatch} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Announcement Subject *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Term 2 PTA Consultation Schedule"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Delivery Channel
                  </label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as 'in_app' | 'email' | 'sms')}
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="in_app">In-App Portal</option>
                    <option value="email">Email Digest</option>
                    <option value="sms">SMS Alert</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as 'low' | 'normal' | 'high' | 'urgent')
                    }
                    className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Target Audience Label
                </label>
                <input
                  type="text"
                  value={audienceLabel}
                  onChange={(e) => setAudienceLabel(e.target.value)}
                  placeholder="Registered Parents"
                  className="w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))]"
                />
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-1 tabular-nums">
                  Will notify {parentsWithPortalCount} active parent portal account(s) immediately.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--text-secondary))] mb-1">
                  Message Content *
                </label>
                <textarea
                  required
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write the official notice for parents..."
                  className="w-full p-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowComposeModal(false)}
                  className="px-4 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[hsl(var(--accent))] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Dispatching...' : 'Dispatch Announcement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
