'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  HeartHandshake,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import {
  getAlumniOverview,
  type AlumniOverviewData,
} from '@/lib/actions/alumni';
import {
  formatCurrencyAmount,
  groupDonationsByCurrency,
} from '@/lib/alumni/validation';
import { AlumniDirectoryTab } from './_components/alumni-directory-tab';
import { AlumniRequestsTab } from './_components/alumni-requests-tab';
import { AlumniEventsTab } from './_components/alumni-events-tab';
import { AlumniDonationsTab } from './_components/alumni-donations-tab';
import { BTN_SECONDARY_CLS } from './_components/alumni-shared';

type AlumniTab = 'directory' | 'requests' | 'events' | 'donations';

const EMPTY_OVERVIEW: AlumniOverviewData = {
  profiles: [],
  requests: [],
  events: [],
  donations: [],
  unlinkedGraduatesCount: 0,
};

export default function AlumniPage() {
  const params = useParams<{ tenant: string }>();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [activeTab, setActiveTab] = useState<AlumniTab>('directory');
  const [data, setData] = useState<AlumniOverviewData>(EMPTY_OVERVIEW);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const loadOverview = useCallback(
    async (isBackground = false) => {
      if (!tenantSlug) return;
      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);

      const res = await getAlumniOverview(tenantSlug);
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setLoadError(res.error || 'Unable to load alumni network records.');
      }

      setLoading(false);
      setRefreshing(false);
    },
    [tenantSlug],
  );

  const [renderedAt] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadOverview(false);
    });
    return () => { active = false; };
  }, [loadOverview]);

  const handleFeedback = useCallback((type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
  }, []);

  const metrics = useMemo(() => {
    const activeAlumni = data.profiles.filter((p) => p.is_active).length;
    const openRequests = data.requests.filter((r) =>
      ['pending', 'in_progress', 'ready'].includes(r.status),
    ).length;
    const publishedOrUpcomingEvents = data.events.filter((ev) => {
      if (ev.status === 'published') return true;
      if (ev.status === 'draft') {
        const starts = new Date(ev.starts_at).getTime();
        return !Number.isNaN(starts) && starts >= renderedAt;
      }
      return false;
    }).length;
    const donationsByCurrency = groupDonationsByCurrency(data.donations);

    return {
      activeAlumni,
      openRequests,
      publishedOrUpcomingEvents,
      donationsByCurrency,
    };
  }, [data, renderedAt]);

  const tabs: Array<{
    id: AlumniTab;
    label: string;
    count: number;
    icon: typeof Users;
  }> = [
    { id: 'directory', label: 'Directory', count: data.profiles.length, icon: Users },
    { id: 'requests', label: 'Requests', count: metrics.openRequests, icon: ClipboardList },
    { id: 'events', label: 'Events & RSVPs', count: data.events.length, icon: Calendar },
    { id: 'donations', label: 'Donations', count: data.donations.length, icon: HeartHandshake },
  ];

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">Alumni Network</h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Manage graduate profiles, official document requests, reunions and RSVPs, and fundraising donations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview(true)}
          disabled={loading || refreshing}
          className={BTN_SECONDARY_CLS}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-white/10 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-card p-5 space-y-2">
          <div className="flex items-center justify-between text-[hsl(var(--text-tertiary))]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Total Alumni</span>
            <Users className="w-4 h-4 text-[hsl(var(--accent))]" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : metrics.activeAlumni}
          </div>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            {data.unlinkedGraduatesCount > 0
              ? `${data.unlinkedGraduatesCount} graduated student${data.unlinkedGraduatesCount === 1 ? '' : 's'} ready to sync`
              : 'All active profiles synced'}
          </p>
        </div>

        <div className="glass-card p-5 space-y-2">
          <div className="flex items-center justify-between text-[hsl(var(--text-tertiary))]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Open Requests</span>
            <ClipboardList className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : metrics.openRequests}
          </div>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            Pending, in progress, or ready
          </p>
        </div>

        <div className="glass-card p-5 space-y-2">
          <div className="flex items-center justify-between text-[hsl(var(--text-tertiary))]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Active Events</span>
            <Calendar className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            {loading ? '—' : metrics.publishedOrUpcomingEvents}
          </div>
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            Published or upcoming alumni events
          </p>
        </div>

        <div className="glass-card p-5 space-y-2">
          <div className="flex items-center justify-between text-[hsl(var(--text-tertiary))]">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              Completed Donations
            </span>
            <HeartHandshake className="w-4 h-4 text-emerald-400" />
          </div>
          {loading ? (
            <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">—</div>
          ) : metrics.donationsByCurrency.length === 0 ? (
            <div className="text-2xl font-bold text-[hsl(var(--text-primary))]">
              {formatCurrencyAmount(0, 'USD')}
            </div>
          ) : (
            <div className="space-y-0.5">
              {metrics.donationsByCurrency.slice(0, 2).map((entry) => (
                <div
                  key={entry.currency}
                  className="text-xl font-bold text-emerald-400 leading-tight"
                >
                  {formatCurrencyAmount(entry.total, entry.currency)}
                </div>
              ))}
              {metrics.donationsByCurrency.length > 2 && (
                <div className="text-[10px] text-[hsl(var(--text-tertiary))]">
                  +{metrics.donationsByCurrency.length - 2} more currencies
                </div>
              )}
            </div>
          )}
          <p className="text-[11px] text-[hsl(var(--text-secondary))]">
            Verified completed contributions
          </p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[hsl(var(--border))]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-t-lg text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))] bg-[hsl(var(--accent)/0.08)]'
                  : 'border-transparent text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary)/0.4)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  active
                    ? 'bg-[hsl(var(--accent)/0.2)] text-[hsl(var(--accent))]'
                    : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Body Content */}
      {loading ? (
        <div className="glass-card p-10 text-center space-y-2">
          <RefreshCw className="w-6 h-6 mx-auto animate-spin text-[hsl(var(--accent))]" />
          <p className="text-xs text-[hsl(var(--text-secondary))]">Loading alumni network…</p>
        </div>
      ) : loadError ? (
        <div className="glass-card p-8 text-center space-y-3 border border-rose-500/30">
          <AlertCircle className="w-8 h-8 mx-auto text-rose-400" />
          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
            Could not load Alumni Network
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            className={BTN_SECONDARY_CLS}
          >
            Try Again
          </button>
        </div>
      ) : activeTab === 'directory' ? (
        <AlumniDirectoryTab
          tenantSlug={tenantSlug}
          profiles={data.profiles}
          unlinkedGraduatesCount={data.unlinkedGraduatesCount}
          onRefresh={() => loadOverview(true)}
          onFeedback={handleFeedback}
        />
      ) : activeTab === 'requests' ? (
        <AlumniRequestsTab
          tenantSlug={tenantSlug}
          profiles={data.profiles}
          requests={data.requests}
          onRefresh={() => loadOverview(true)}
          onFeedback={handleFeedback}
        />
      ) : activeTab === 'events' ? (
        <AlumniEventsTab
          tenantSlug={tenantSlug}
          profiles={data.profiles}
          events={data.events}
          onRefresh={() => loadOverview(true)}
          onFeedback={handleFeedback}
        />
      ) : (
        <AlumniDonationsTab
          tenantSlug={tenantSlug}
          profiles={data.profiles}
          donations={data.donations}
          onRefresh={() => loadOverview(true)}
          onFeedback={handleFeedback}
        />
      )}
    </div>
  );
}
