'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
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
} from 'lucide-react';
import {
  getCommunicationDashboardData,
  type CommunicationDashboardData,
} from '@/lib/actions/communication';

export default function CommunicationDashboard() {
  const params = useParams();
  const router = useRouter();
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

  const quickActions = [
    {
      label: 'Direct Messaging & Chat',
      desc: 'Real-time DMs and group chats with staff, parents & students',
      href: `/${tenant}/admin/communication/internal`,
      icon: MessageSquare,
      primary: true,
    },
    {
      label: 'Send SMS',
      desc: 'Urgent mobile announcements',
      href: `/${tenant}/admin/communication/sms`,
      icon: Phone,
    },
    {
      label: 'Send Email',
      desc: 'Institutional newsletters & letters',
      href: `/${tenant}/admin/communication/email`,
      icon: Mail,
    },
    {
      label: 'Broadcast Announcement',
      desc: 'Multi-channel target audience groups',
      href: `/${tenant}/admin/communication/broadcasts`,
      icon: Megaphone,
    },
    {
      label: 'Create Notice',
      desc: 'Post to digital bulletin notice board',
      href: `/${tenant}/admin/communication/notice-board`,
      icon: ClipboardList,
    },
    {
      label: 'Schedule Message',
      desc: `Reminders & future queue (${data?.scheduledCount ?? 0} queued)`,
      href: `/${tenant}/admin/communication/scheduled`,
      icon: Clock,
    },
    {
      label: 'Send Emergency Alert',
      desc: 'High-priority urgent school notices',
      href: `/${tenant}/admin/communication/emergency`,
      icon: AlertTriangle,
      danger: true,
    },
    {
      label: 'Manage Templates',
      desc: `${data?.activeTemplatesCount ?? 0} active message templates`,
      href: `/${tenant}/admin/communication/templates`,
      icon: FileText,
    },
    {
      label: 'Automation Rules',
      desc: `${data?.activeRulesCount ?? 0}/${data?.totalRulesCount ?? 0} event-driven rules active`,
      href: `/${tenant}/admin/communication/automation`,
      icon: ClipboardList,
    },
    {
      label: 'Push Notifications',
      desc: 'Deep-linked mobile & portal push alerts',
      href: `/${tenant}/admin/communication/push`,
      icon: MessageSquare,
    },
    {
      label: 'View Delivery Reports',
      desc: 'Open rates, trends & CSV export',
      href: `/${tenant}/admin/communication/delivery-reports`,
      icon: BarChart3,
    },
    {
      label: 'Audit & Retry Logs',
      desc: 'Inspect delivery history & retry failures',
      href: `/${tenant}/admin/communication/logs`,
      icon: ClipboardList,
    },
    {
      label: 'Gateway & Quiet Hours',
      desc: 'Configure sender identity & dispatch policies',
      href: `/${tenant}/admin/communication/settings`,
      icon: Settings,
    },
  ];

  const trend = data?.weeklyTrend ?? [];
  const maxTrend = Math.max(1, ...trend.map((t) => t.total));
  const svgPoints = trend.map((pt, i) => {
    const x = trend.length > 1 ? Math.round((i / (trend.length - 1)) * 500) : 250;
    const y = Math.round(180 - (pt.total / maxTrend) * 145);
    return { x, y, ...pt };
  });
  const polylinePath =
    svgPoints.length > 0
      ? svgPoints.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
      : 'M 0 180 L 500 180';
  const areaPath =
    svgPoints.length > 0
      ? `${polylinePath} L ${svgPoints[svgPoints.length - 1].x} 200 L ${svgPoints[0].x} 200 Z`
      : 'M 0 180 L 500 180 L 500 200 L 0 200 Z';

  const activeRulesPct =
    data && data.totalRulesCount > 0
      ? Math.round((data.activeRulesCount / data.totalRulesCount) * 100)
      : 0;

  return (
    <div className="space-y-8 max-w-[1600px] animate-fade-in px-4 sm:px-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[hsl(var(--text-primary))]">
            Communication Hub
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Centralized hub for all inbound and outbound communication channels, automated event triggers, emergency alerts, and delivery logs.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <span className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {data?.gatewayOnline ? 'Gateways Ready' : 'Checking Gateways'}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
          {errorMsg}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          {
            label: 'Outbound Dispatches (Today)',
            value: loading ? '—' : `${data?.dispatchesToday ?? 0} Alerts`,
            sub: `${data?.totalDispatches ?? 0} total logged`,
            badge: 'SMS, Email, Push',
            icon: MessageSquare,
            color: 'from-blue-500/20 to-blue-600/5 border-blue-500/30 text-blue-400',
          },
          {
            label: 'Outbound SMS Costs',
            value: loading ? '—' : `$${(data?.smsEstimatedCostUsd ?? 0).toFixed(2)}`,
            sub: `${data?.smsDeliveredCount ?? 0} SMS sent`,
            badge: `$${(data?.smsUnitCostUsd ?? 0.02).toFixed(2)}/sms`,
            icon: Phone,
            color: 'from-purple-500/20 to-purple-600/5 border-purple-500/30 text-purple-400',
          },
          {
            label: 'Email Open Rate',
            value: loading ? '—' : `${data?.emailOpenRate ?? 0}%`,
            sub: `${data?.emailSentCount ?? 0} emails delivered`,
            badge: `${data?.portalReadRate ?? 0}% Portal Read`,
            icon: Mail,
            color: 'from-emerald-500/20 to-emerald-600/5 border-emerald-500/30 text-emerald-400',
          },
          {
            label: 'Failed Delivery Flags',
            value: loading ? '—' : `${data?.failedCount ?? 0} Failed`,
            sub: 'Missing contact or gateway retry',
            badge: (data?.failedCount ?? 0) > 0 ? 'Needs Review' : 'Healthy',
            icon: AlertTriangle,
            color: 'from-rose-500/20 to-rose-600/5 border-rose-500/30 text-rose-400',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br ${kpi.color} p-6 shadow-md`}
          >
            <div className="flex justify-between items-start mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-secondary))]">
                {kpi.label}
              </span>
              <div className="p-2 rounded-xl bg-white/5 border border-white/10">
                <kpi.icon className="w-5 h-5" />
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-3xl font-black text-[hsl(var(--text-primary))]">{kpi.value}</p>
              <div className="flex items-center justify-between text-xs text-[hsl(var(--text-secondary))] pt-2 border-t border-white/5">
                <span>{kpi.sub}</span>
                <span
                  className={`font-semibold ${
                    kpi.badge === 'Needs Review' ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {kpi.badge}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        <div className="xl:col-span-2 space-y-6">
          <div className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))] space-y-6 shadow-lg">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4">
              <div>
                <h3 className="text-lg font-bold text-[hsl(var(--text-primary))]">
                  Delivery &amp; Engagement Trends (Last 7 Days)
                </h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  Live daily volume across all tenant communication deliveries
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push(`/${tenant}/admin/communication/delivery-reports`)}
                className="text-xs text-[hsl(var(--accent))] font-medium flex items-center gap-1 hover:underline"
              >
                Success Rate: {data?.overallSuccessRate ?? 0}% <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-4">
              <p className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                7-Day Outbound Delivery Volume
              </p>
              <div className="h-60 w-full relative pt-4">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 500 200" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="commCurveGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--accent))" stopOpacity="0.4" />
                      <stop offset="100%" stopColor="hsl(var(--accent))" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="50" x2="500" y2="50" stroke="hsl(var(--border)/0.4)" strokeWidth="1" strokeDasharray="4" />
                  <line x1="0" y1="100" x2="500" y2="100" stroke="hsl(var(--border)/0.4)" strokeWidth="1" strokeDasharray="4" />
                  <line x1="0" y1="150" x2="500" y2="150" stroke="hsl(var(--border)/0.4)" strokeWidth="1" strokeDasharray="4" />
                  <path d={areaPath} fill="url(#commCurveGrad)" />
                  <path d={polylinePath} fill="none" stroke="hsl(var(--accent))" strokeWidth="3" />
                  {svgPoints.map((pt) => (
                    <circle key={pt.date} cx={pt.x} cy={pt.y} r="4" fill="hsl(var(--accent))" stroke="white" strokeWidth="1.5">
                      <title>{`${pt.label}: ${pt.total} deliveries`}</title>
                    </circle>
                  ))}
                </svg>
                <div className="absolute bottom-0 left-0 right-0 flex justify-between text-[10px] text-[hsl(var(--text-tertiary))] pt-2">
                  <span>SMS ({data?.channelBreakdown.smsPct ?? 0}%)</span>
                  <span>Email ({data?.channelBreakdown.emailPct ?? 0}%)</span>
                  <span>Push ({data?.channelBreakdown.pushPct ?? 0}%)</span>
                  <span>In-App ({data?.channelBreakdown.inAppPct ?? 0}%)</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-[hsl(var(--border))]">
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
                <div key={stat.label} className="space-y-2">
                  <span className="text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider block">
                    {stat.label}
                  </span>
                  <div className="flex items-center gap-3">
                    <div className="h-2 rounded-full bg-[hsl(var(--bg-tertiary))] flex-1 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${stat.color} transition-all duration-500`}
                        style={{ width: `${Math.min(100, Math.max(0, stat.pct))}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold text-[hsl(var(--text-primary))]">{stat.val}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Quick Actions Panel */}
        <div className="space-y-4">
          <h3 className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-widest">
            Hub Control Operations
          </h3>
          <div className="grid grid-cols-1 gap-3">
            {quickActions.map((act) => (
              <button
                key={act.label}
                type="button"
                onClick={() => router.push(act.href)}
                className={`flex items-center justify-between p-4 rounded-2xl border text-left hover:-translate-y-0.5 hover:border-[hsl(var(--border-hover))] transition-all duration-200 ${
                  act.primary
                    ? 'bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white border-transparent shadow-lg shadow-[hsl(var(--accent)/0.2)]'
                    : act.danger
                      ? 'bg-red-500/10 border-red-500/20 text-red-400 hover:bg-red-500 hover:text-white'
                      : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-primary))]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`p-2.5 rounded-xl ${
                      act.primary
                        ? 'bg-white/10'
                        : act.danger
                          ? 'bg-red-500/25 text-red-400'
                          : 'bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))]'
                    }`}
                  >
                    <act.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">{act.label}</p>
                    <p
                      className={`text-[11px] mt-0.5 ${
                        act.primary ? 'text-white/80' : 'text-[hsl(var(--text-tertiary))]'
                      }`}
                    >
                      {act.desc}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className={`w-4 h-4 ${act.primary ? 'text-white/85' : 'text-[hsl(var(--text-tertiary))]'}`}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
