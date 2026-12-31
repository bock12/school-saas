'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  MessageSquare,
  Mail,
  AlertTriangle,
  Phone,
  ChevronRight,
  Clock,
  FileText,
  BarChart3,
  ClipboardList,
  Megaphone,
  Settings,
  RefreshCw,
  CheckCircle2,
  Bell,
  Zap,
  History,
  Send,
} from 'lucide-react';
import {
  getCommunicationDashboardData,
  type CommunicationDashboardData,
} from '@/lib/actions/communication';
import { CommunicationTrendChart } from './_components/communication-trend-chart';

export default function CommunicationDashboard() {
  const params = useParams();
  const tenant = params.tenant as string;

  const [data, setData] = useState<CommunicationDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await getCommunicationDashboardData(tenant);
    if (res.success) {
      setData(res.data);
    } else {
      setErrorMsg(res.error ?? 'Unable to load communication metrics.');
      setData(res.data);
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadDashboard();
    });
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  const basePath = `/${tenant}/admin/communication`;

  // Priority channels sit directly beside the trend chart for immediate mobile/desktop balance
  const priorityChannels = [
    {
      label: 'Direct Messaging',
      desc: 'Real-time 1:1 & group chats with staff, parents, and students',
      href: `${basePath}/internal`,
      icon: MessageSquare,
      primary: true,
    },
    {
      label: 'Broadcast Announcement',
      desc: 'Send across SMS, Email, Push, and Portal simultaneously',
      href: `${basePath}/broadcasts`,
      icon: Megaphone,
    },
    {
      label: 'Send Bulk SMS',
      desc: 'Urgent mobile announcements & fee reminders',
      href: `${basePath}/sms`,
      icon: Phone,
    },
    {
      label: 'Compose Email',
      desc: 'Institutional newsletters, letters & circulars',
      href: `${basePath}/email`,
      icon: Mail,
    },
    {
      label: 'Emergency Alert',
      desc: 'High-priority urgent school closure & safety notices',
      href: `${basePath}/emergency`,
      icon: AlertTriangle,
      danger: true,
    },
  ];

  // Remaining 8 hub operations arranged in a balanced 4x2 desktop / 2x4 tablet grid
  const operations = [
    {
      label: 'Notice Board',
      desc: 'Digital community bulletins',
      href: `${basePath}/notice-board`,
      icon: ClipboardList,
    },
    {
      label: 'Scheduled Queue',
      desc: `${data?.scheduledCount ?? 0} queued for dispatch`,
      href: `${basePath}/scheduled`,
      icon: Clock,
    },
    {
      label: 'Push Alerts',
      desc: 'Mobile & portal deep links',
      href: `${basePath}/push`,
      icon: Bell,
    },
    {
      label: 'Templates Library',
      desc: `${data?.activeTemplatesCount ?? 0} active templates`,
      href: `${basePath}/templates`,
      icon: FileText,
    },
    {
      label: 'Automation Rules',
      desc: `${data?.activeRulesCount ?? 0}/${data?.totalRulesCount ?? 0} rules active`,
      href: `${basePath}/automation`,
      icon: Zap,
    },
    {
      label: 'Delivery Reports',
      desc: 'Channel rates & CSV export',
      href: `${basePath}/delivery-reports`,
      icon: BarChart3,
    },
    {
      label: 'Audit & Retry Logs',
      desc: 'Inspect history & retry failures',
      href: `${basePath}/logs`,
      icon: History,
    },
    {
      label: 'Gateway & Quiet Hours',
      desc: 'Sender identity & dispatch policy',
      href: `${basePath}/settings`,
      icon: Settings,
    },
  ];

  const activeRulesPct =
    data && data.totalRulesCount > 0
      ? Math.round((data.activeRulesCount / data.totalRulesCount) * 100)
      : 0;

  const kpiCards = [
    {
      label: 'Outbound Today',
      value: loading ? '—' : (data?.dispatchesToday ?? 0).toLocaleString(),
      meta: `${(data?.totalDispatches ?? 0).toLocaleString()} total logged · SMS, Email, Push`,
      icon: Send,
      accent: 'text-blue-400 bg-blue-500/10',
    },
    {
      label: 'SMS Spend',
      value: loading ? '—' : `$${(data?.smsEstimatedCostUsd ?? 0).toFixed(2)}`,
      meta: `${(data?.smsDeliveredCount ?? 0).toLocaleString()} SMS sent · $${(data?.smsUnitCostUsd ?? 0.02).toFixed(2)}/sms`,
      icon: Phone,
      accent: 'text-purple-400 bg-purple-500/10',
    },
    {
      label: 'Email Open Rate',
      value: loading ? '—' : `${data?.emailOpenRate ?? 0}%`,
      meta: `${(data?.emailSentCount ?? 0).toLocaleString()} emails · ${data?.portalReadRate ?? 0}% portal read`,
      icon: Mail,
      accent: 'text-emerald-400 bg-emerald-500/10',
    },
    {
      label: 'Failed Deliveries',
      value: loading ? '—' : (data?.failedCount ?? 0).toLocaleString(),
      meta: (data?.failedCount ?? 0) > 0 ? 'Needs review & retry' : 'All deliveries healthy',
      metaTone: (data?.failedCount ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-400',
      icon: AlertTriangle,
      accent: 'text-rose-400 bg-rose-500/10',
    },
  ];

  return (
    <div className="space-y-6 max-w-[1600px] min-w-0 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[hsl(var(--text-primary))]">
              Communication Hub
            </h1>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              {data?.gatewayOnline ? 'Gateways Ready' : 'Checking Gateways'}
            </span>
          </div>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Manage real-time messaging, multi-channel broadcasts, automated alerts, and delivery diagnostics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 text-sm font-medium px-3.5 min-h-[44px] sm:min-h-[40px] rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <Link
            href={`${basePath}/broadcasts`}
            className="inline-flex items-center justify-center gap-2 text-sm font-medium px-4 min-h-[44px] sm:min-h-[40px] rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Megaphone className="w-4 h-4 shrink-0" />
            <span>New Broadcast</span>
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm"
        >
          {errorMsg}
        </div>
      )}

      {/* KPI Cards: 2 cols mobile/tablet, 4 cols desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="glass-card p-4 sm:p-5 min-w-0 flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${kpi.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] tracking-tight tabular-nums truncate">
                  {kpi.value}
                </p>
                <p className="text-sm text-[hsl(var(--text-secondary))] mt-0.5 truncate">
                  {kpi.label}
                </p>
                <p className={`text-xs mt-1 truncate tabular-nums ${kpi.metaTone ?? 'text-[hsl(var(--text-tertiary))]'}`}>
                  {kpi.meta}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Split: 7-Day Trend + Priority Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {/* Analytics Card */}
        <div className="lg:col-span-2 glass-card p-4 sm:p-5 min-w-0 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[hsl(var(--border))]">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                7-Day Delivery &amp; Engagement Trends
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                Daily outbound volume across SMS, Email, Push, and In-App channels
              </p>
            </div>
            <Link
              href={`${basePath}/delivery-reports`}
              className="inline-flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline py-1 shrink-0 tabular-nums"
            >
              Success Rate: {data?.overallSuccessRate ?? 0}% <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <CommunicationTrendChart
            trend={data?.weeklyTrend ?? []}
            loading={loading}
            broadcastHref={`${basePath}/broadcasts`}
          />

          {/* Channel Mix Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-[hsl(var(--border))]">
            {[
              { label: 'SMS', pct: data?.channelBreakdown.smsPct ?? 0 },
              { label: 'Email', pct: data?.channelBreakdown.emailPct ?? 0 },
              { label: 'Push', pct: data?.channelBreakdown.pushPct ?? 0 },
              { label: 'In-App', pct: data?.channelBreakdown.inAppPct ?? 0 },
            ].map((ch) => (
              <div
                key={ch.label}
                className="px-3 py-2 rounded-lg bg-[hsl(var(--bg-tertiary)/0.6)] border border-[hsl(var(--border)/0.7)] flex items-center justify-between gap-2"
              >
                <span className="text-xs text-[hsl(var(--text-secondary))]">{ch.label}</span>
                <span className="text-xs font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                  {ch.pct}%
                </span>
              </div>
            ))}
          </div>

          {/* Engagement Rates */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[hsl(var(--border))]">
            {[
              {
                label: 'Portal Read Rate',
                val: `${data?.portalReadRate ?? 0}%`,
                pct: data?.portalReadRate ?? 0,
                color: 'bg-blue-500',
              },
              {
                label: 'Email Open Rate',
                val: `${data?.emailOpenRate ?? 0}%`,
                pct: data?.emailOpenRate ?? 0,
                color: 'bg-emerald-500',
              },
              {
                label: `Active Rules (${data?.activeRulesCount ?? 0}/${data?.totalRulesCount ?? 0})`,
                val: `${activeRulesPct}%`,
                pct: activeRulesPct,
                color: 'bg-purple-500',
              },
            ].map((stat) => (
              <div key={stat.label} className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[hsl(var(--text-tertiary))] truncate">{stat.label}</span>
                  <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums shrink-0">
                    {stat.val}
                  </span>
                </div>
                <div className="h-2 rounded-sm bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                  <div
                    className={`h-full rounded-sm ${stat.color} transition-all duration-500`}
                    style={{ width: `${Math.min(100, Math.max(0, stat.pct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Priority Channels Column */}
        <div className="lg:col-span-1 flex flex-col gap-3 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
              Priority Channels
            </h2>
          </div>
          <div className="flex-1 flex flex-col justify-between gap-2.5">
            {priorityChannels.map((act) => {
              const Icon = act.icon;
              return (
                <Link
                  key={act.label}
                  href={act.href}
                  className={`flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-xl border transition-all min-h-[64px] ${
                    act.primary
                      ? 'bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white border-transparent shadow-md shadow-[hsl(var(--accent)/0.2)] hover:opacity-95'
                      : act.danger
                        ? 'bg-red-500/10 border-red-500/25 text-red-400 hover:bg-red-500/15'
                        : 'glass-card hover:border-[hsl(var(--border-hover))] text-[hsl(var(--text-primary))]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        act.primary
                          ? 'bg-white/15'
                          : act.danger
                            ? 'bg-red-500/20 text-red-400'
                            : 'bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{act.label}</p>
                      <p
                        className={`text-xs mt-0.5 line-clamp-1 ${
                          act.primary ? 'text-white/85' : 'text-[hsl(var(--text-tertiary))]'
                        }`}
                      >
                        {act.desc}
                      </p>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 ${
                      act.primary ? 'text-white/85' : 'text-[hsl(var(--text-tertiary))]'
                    }`}
                  />
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Operations & Diagnostics Grid */}
      <div>
        <h2 className="text-xs font-semibold text-[hsl(var(--text-secondary))] uppercase tracking-wider mb-3">
          Campaigns, Automation &amp; Diagnostics
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {operations.map((op) => {
            const Icon = op.icon;
            return (
              <Link
                key={op.label}
                href={op.href}
                className="glass-card p-3.5 sm:p-4 flex items-center justify-between gap-3 group hover:border-[hsl(var(--border-hover))] transition-colors min-h-[60px] min-w-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[hsl(var(--text-primary))] group-hover:text-[hsl(var(--accent))] transition-colors truncate">
                      {op.label}
                    </p>
                    <p className="text-xs text-[hsl(var(--text-tertiary))] truncate tabular-nums">
                      {op.desc}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0" />
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
