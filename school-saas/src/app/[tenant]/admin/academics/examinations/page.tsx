'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  FlaskConical,
  Clock,
  Edit2,
  ClipboardList,
  ShieldCheck,
  FileText,
  Award,
  ChevronRight,
  Loader2,
  UsersRound,
  BookOpen,
  Scale,
  Trophy,
  BarChart3,
  ScrollText,
  AlertTriangle,
} from 'lucide-react';
import {
  getExaminationDashboardOverview,
  type ExaminationDashboardOverview,
} from '@/app/actions/examinations';

export default function ExaminationsDashboardPage() {
  const params = useParams();
  const router = useRouter();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const [overview, setOverview] = useState<ExaminationDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    setError(null);
    const res = await getExaminationDashboardOverview(tenant);
    if (res.success && res.data) {
      setOverview(res.data);
    } else {
      setError(res.error || 'Failed to load examination overview.');
    }
    setLoading(false);
  }, [tenant]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOverview]);

  const base = tenant ? `/${tenant}/admin/academics/examinations` : '';

  const quickActions = [
    {
      label: 'Create Examination',
      desc: 'Manage exam terms & sessions',
      href: `${base}/list`,
      icon: FlaskConical,
      primary: true,
    },
    {
      label: 'Generate Timetable',
      desc: 'Manage exam schedule & rooms',
      href: `${base}/timetable`,
      icon: Clock,
    },
    {
      label: 'Open Marks Entry',
      desc: 'Secure CA & Exam score entry',
      href: `${base}/marks`,
      icon: Edit2,
    },
    {
      label: 'Moderate Results',
      desc: 'HOD review & malpractice logs',
      href: `${base}/moderation`,
      icon: ClipboardList,
    },
    {
      label: 'Approve Results',
      desc: 'Principal sign-off & clearance',
      href: `${base}/approval`,
      icon: ShieldCheck,
    },
    {
      label: 'Publish Results',
      desc: 'Enable student & parent portal visibility',
      href: `${base}/publish`,
      icon: FileText,
    },
    {
      label: 'Generate Report Cards',
      desc: 'Compile printable academic report cards',
      href: `${base}/report-cards`,
      icon: Award,
    },
  ];

  const subModuleLinks = [
    { label: 'Invigilation Roster', desc: 'Staff duties & shifts', href: `${base}/invigilation`, icon: UsersRound },
    { label: 'Digital Gradebooks', desc: 'Class mark completion', href: `${base}/gradebooks`, icon: BookOpen },
    { label: 'GPA & Grading Scales', desc: 'Active grading schemes', href: `${base}/gpa`, icon: Scale },
    { label: 'Merit Rankings', desc: 'Student class standings', href: `${base}/rankings`, icon: Trophy },
    { label: 'Exam Analytics', desc: 'Cohort & subject insights', href: `${base}/analytics`, icon: BarChart3 },
    { label: 'Summary Reports', desc: 'Exportable result sheets', href: `${base}/reports`, icon: FileText },
    { label: 'Official Transcripts', desc: 'Verified academic records', href: `${base}/transcripts`, icon: ScrollText },
  ];

  const activeSessionName = overview?.activeSession?.name || 'No Exam Session Yet';
  const marksPct = overview ? `${overview.marksCompletionPct}%` : '0%';
  const validationsTotal =
    (overview?.pendingModerationCount || 0) + (overview?.pendingPrincipalApprovalCount || 0);
  const avgGpaLabel =
    overview && overview.averageGpa !== null ? `${overview.averageGpa.toFixed(2)} GPA` : 'N/A';
  const passRateLabel =
    overview && overview.passRatePct !== null ? `${overview.passRatePct}%` : 'N/A';

  const distBuckets = overview?.distribution || [
    { label: 'Fail Range (<50%)', range: '<50%', count: 0, pct: 0 },
    { label: 'Credit / Pass (50%-69%)', range: '50-69%', count: 0, pct: 0 },
    { label: 'High Credit (70%-79%)', range: '70-79%', count: 0, pct: 0 },
    { label: 'Distinction (80%-100%)', range: '80-100%', count: 0, pct: 0 },
  ];
  const maxBucketPct = Math.max(1, ...distBuckets.map((b) => b.pct));

  const svgPoints = distBuckets.map((b, i) => {
    const x = Math.round((i / Math.max(1, distBuckets.length - 1)) * 460 + 20);
    const y = Math.round(170 - (b.pct / maxBucketPct) * 130);
    return { x, y, pct: b.pct, count: b.count };
  });
  const polylinePath =
    svgPoints.length >= 2
      ? `M ${svgPoints.map((p) => `${p.x} ${p.y}`).join(' L ')}`
      : 'M 20 170 L 480 170';
  const areaPath =
    svgPoints.length >= 2
      ? `${polylinePath} L ${svgPoints[svgPoints.length - 1].x} 185 L ${svgPoints[0].x} 185 Z`
      : '';

  return (
    <div className="space-y-8 max-w-[1600px] animate-fade-in px-4 sm:px-6 pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[hsl(var(--text-primary))]">
            Assessment &amp; Academic Records
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Configure assessment categories, digital gradebooks, multi-stage approvals, report cards, and verified transcripts.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {overview?.activeSession ? (
            <span className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Active: {overview.activeSession.name}
            </span>
          ) : (
            <Link
              href={`${base}/list`}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.25)] font-semibold"
            >
              Create First Exam Session
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="glass-card p-4 border-rose-500/30 bg-rose-500/5 flex items-center gap-2 text-rose-500 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--accent))]" />
        </div>
      ) : (
        <>
          {/* KPI Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                label: 'Active Session',
                value: activeSessionName,
                sub: `${overview?.totalSchedules || 0} exam schedules`,
                change: overview?.activeSession?.status || `${overview?.totalSessions || 0} total`,
                icon: FlaskConical,
                color: 'from-blue-500/15 to-blue-600/5 border-blue-500/30 text-blue-500',
              },
              {
                label: 'Marks Submitted',
                value: marksPct,
                sub: `${overview?.markedCount || 0} of ${overview?.totalMarksCount || 0} entries`,
                change: 'Progress',
                icon: Edit2,
                color: 'from-purple-500/15 to-purple-600/5 border-purple-500/30 text-purple-500',
              },
              {
                label: 'Validations Queue',
                value: `${validationsTotal} Pending`,
                sub: `${overview?.pendingPrincipalApprovalCount || 0} VP/Principal • ${overview?.openMalpracticeCount || 0} open cases`,
                change: validationsTotal > 0 ? 'Action Needed' : 'Clear',
                icon: ShieldCheck,
                color: 'from-amber-500/15 to-amber-600/5 border-amber-500/30 text-amber-500',
              },
              {
                label: 'Average GPA Result',
                value: avgGpaLabel,
                sub: passRateLabel !== 'N/A' ? `${passRateLabel} Pass Rate` : 'Awaiting finalized marks',
                change: overview?.gradingSchemeName || 'Active Scale',
                icon: Award,
                color: 'from-emerald-500/15 to-emerald-600/5 border-emerald-500/30 text-emerald-500',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br ${kpi.color} p-6 hover:-translate-y-0.5 transition-all duration-200 shadow-sm`}
              >
                <div className="flex justify-between items-start mb-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-secondary))]">
                    {kpi.label}
                  </span>
                  <div className="p-2 rounded-xl bg-white/10 border border-white/10">
                    <kpi.icon className="w-5 h-5" />
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="text-2xl font-black text-[hsl(var(--text-primary))] truncate" title={kpi.value}>
                    {kpi.value}
                  </p>
                  <div className="flex items-center justify-between text-xs text-[hsl(var(--text-secondary))] pt-2 border-t border-[hsl(var(--border)/0.4)]">
                    <span className="truncate">{kpi.sub}</span>
                    <span className="font-semibold text-emerald-500 shrink-0 ml-2">{kpi.change}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Main Insights Content Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
            {/* Score Distribution Panel */}
            <div className="xl:col-span-2 space-y-6">
              <div className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))] space-y-6 shadow-sm">
                <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-[hsl(var(--text-primary))]">
                      Grades &amp; Score Distributions
                    </h3>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">
                      Computed from live student marks recorded in {activeSessionName}
                    </p>
                  </div>
                  <Link
                    href={`${base}/analytics`}
                    className="text-xs text-[hsl(var(--accent))] font-semibold flex items-center gap-1 hover:underline"
                  >
                    {overview?.averageScore !== null && overview?.averageScore !== undefined
                      ? `Mean Score: ${overview.averageScore}%`
                      : 'View Analytics'}{' '}
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {/* Dynamic SVG Curve */}
                <div className="space-y-4">
                  <p className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
                    Performance Band Distribution Curve
                  </p>
                  <div className="h-56 w-full relative pt-2">
                    <svg className="w-full h-full overflow-visible" viewBox="0 0 500 200" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="examsCurveGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(var(--accent))" stopOpacity="0.35" />
                          <stop offset="100%" stopColor="hsl(var(--accent))" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <line x1="0" y1="50" x2="500" y2="50" stroke="hsl(var(--border)/0.4)" strokeWidth="1" strokeDasharray="4" />
                      <line x1="0" y1="100" x2="500" y2="100" stroke="hsl(var(--border)/0.4)" strokeWidth="1" strokeDasharray="4" />
                      <line x1="0" y1="150" x2="500" y2="150" stroke="hsl(var(--border)/0.4)" strokeWidth="1" strokeDasharray="4" />
                      {areaPath && <path d={areaPath} fill="url(#examsCurveGrad)" />}
                      <path d={polylinePath} fill="none" stroke="hsl(var(--accent))" strokeWidth="3" strokeLinejoin="round" />
                      {svgPoints.map((pt, i) => (
                        <g key={i}>
                          <circle cx={pt.x} cy={pt.y} r="5" fill="hsl(var(--accent))" stroke="white" strokeWidth="2" />
                          <text
                            x={pt.x}
                            y={Math.max(16, pt.y - 10)}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="700"
                            fill="currentColor"
                            className="text-[hsl(var(--text-primary))]"
                          >
                            {pt.pct}% ({pt.count})
                          </text>
                        </g>
                      ))}
                    </svg>
                    <div className="grid grid-cols-4 gap-2 text-center text-[10px] text-[hsl(var(--text-tertiary))] pt-1">
                      {distBuckets.map((b) => (
                        <span key={b.label}>{b.label}</span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Summary Progress Bars */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-[hsl(var(--border))]">
                  {[
                    {
                      label: 'Marks Submitted',
                      pct: overview?.marksCompletionPct || 0,
                      display: `${overview?.marksCompletionPct || 0}%`,
                      color: 'bg-blue-500',
                    },
                    {
                      label: 'Overall Pass Rate',
                      pct: overview?.passRatePct || 0,
                      display: overview?.passRatePct !== null && overview?.passRatePct !== undefined ? `${overview.passRatePct}%` : '0%',
                      color: 'bg-emerald-500',
                    },
                    {
                      label: 'Published Releases',
                      pct: overview && overview.totalSessions > 0
                        ? Math.min(100, Math.round((overview.publishedCount / overview.totalSessions) * 100))
                        : 0,
                      display: `${overview?.publishedCount || 0} released`,
                      color: 'bg-purple-500',
                    },
                  ].map((stat) => (
                    <div key={stat.label} className="space-y-2">
                      <span className="text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider block">
                        {stat.label}
                      </span>
                      <div className="flex items-center gap-3">
                        <div className="h-2 rounded-full bg-[hsl(var(--bg-tertiary))] flex-1 overflow-hidden">
                          <div className={`h-full rounded-full ${stat.color}`} style={{ width: `${stat.pct}%` }} />
                        </div>
                        <span className="text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums">
                          {stat.display}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sub-Modules Quick Navigation Grid */}
              <div className="glass-card p-5 rounded-2xl border border-[hsl(var(--border))]">
                <h3 className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-widest mb-4">
                  Assessment &amp; Records Modules
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {subModuleLinks.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="flex items-center gap-3 p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:border-[hsl(var(--accent))] transition-colors"
                    >
                      <div className="p-2 rounded-lg bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))]">
                        <item.icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[hsl(var(--text-primary))] truncate">{item.label}</p>
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">{item.desc}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {/* Quick Actions Panel */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-[hsl(var(--text-secondary))] uppercase tracking-widest">
                Assessment Operations
              </h3>
              <div className="grid grid-cols-1 gap-3">
                {quickActions.map((act) => (
                  <button
                    key={act.label}
                    onClick={() => router.push(act.href)}
                    className={`flex items-center justify-between p-4 rounded-2xl border text-left hover:-translate-y-0.5 hover:border-[hsl(var(--border-hover))] transition-all duration-200 ${
                      act.primary
                        ? 'bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white border-transparent shadow-md'
                        : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-primary))]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`p-2.5 rounded-xl ${
                          act.primary ? 'bg-white/10' : 'bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))]'
                        }`}
                      >
                        <act.icon className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold">{act.label}</p>
                        <p className={`text-[11px] mt-0.5 ${act.primary ? 'text-white/80' : 'text-[hsl(var(--text-tertiary))]'}`}>
                          {act.desc}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 ${act.primary ? 'text-white/85' : 'text-[hsl(var(--text-tertiary))]'}`} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
