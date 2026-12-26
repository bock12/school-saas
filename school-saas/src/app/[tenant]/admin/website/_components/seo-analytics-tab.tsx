'use client';

import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSearch,
  Globe,
  MessageSquare,
  Plus,
  SearchCheck,
  Trash2,
} from 'lucide-react';
import type {
  SchoolApplicantSummary,
  SchoolInquiryRecord,
  SchoolSiteSeoConfig,
} from '@/lib/types/school-website-cms';
import {
  CmsField,
  CmsKpiCard,
  cmsCardClass,
  cmsInputClass,
  cmsOutlineBtnClass,
  cmsPrimaryBtnClass,
  cmsSecondaryBtnClass,
  cmsTextareaClass,
} from './cms-ui-primitives';

interface SeoAnalyticsTabProps {
  tenantSlug: string;
  schoolName: string;
  value: SchoolSiteSeoConfig;
  inquiries: SchoolInquiryRecord[];
  applicants: SchoolApplicantSummary[];
  saving: boolean;
  onChange: (next: SchoolSiteSeoConfig) => void;
  onSave: (next?: SchoolSiteSeoConfig) => void;
  onReset: () => void;
}

type SeoSubTab = 'overview' | 'editor' | 'keywords' | 'redirects';

function computePageSeoScore(title: string, desc: string, keywords: string): number {
  let score = 40;
  const tLen = title.trim().length;
  const dLen = desc.trim().length;
  if (tLen >= 25 && tLen <= 65) score += 25;
  else if (tLen > 0) score += 12;
  if (dLen >= 100 && dLen <= 165) score += 25;
  else if (dLen > 0) score += 12;
  if (keywords.trim().length > 5) score += 10;
  return Math.min(100, score);
}

export function SeoAnalyticsTab({
  tenantSlug,
  schoolName,
  value,
  inquiries,
  applicants,
  saving,
  onChange,
  onSave,
  onReset,
}: SeoAnalyticsTabProps) {
  const [subTab, setSubTab] = useState<SeoSubTab>('overview');
  const [selectedSlug, setSelectedSlug] = useState<string>(
    value.pages[1]?.slug ?? value.pages[0]?.slug ?? '/'
  );
  const [auditMessage, setAuditMessage] = useState<string | null>(null);
  const [fromPath, setFromPath] = useState('');
  const [toPath, setToPath] = useState('');

  const domain = `${tenantSlug.toLowerCase()}.sl`;

  const scoredPages = useMemo(() => {
    return value.pages.map((p) => {
      const score = computePageSeoScore(p.metaTitle, p.metaDescription, p.focusKeywords);
      const keywordCount = p.focusKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean).length;
      return { ...p, score, keywordCount };
    });
  }, [value.pages]);

  const averageScore = useMemo(() => {
    if (scoredPages.length === 0) return 0;
    return Math.round(
      scoredPages.reduce((sum, p) => sum + p.score, 0) / scoredPages.length
    );
  }, [scoredPages]);

  const issueCount = useMemo(
    () => scoredPages.filter((p) => p.score < 85).length,
    [scoredPages]
  );

  // Real activity trend grouped by month over recent 6 months
  const trendData = useMemo(() => {
    const buckets = new Map<string, { label: string; inquiries: number; applications: number }>();
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      buckets.set(key, { label, inquiries: 0, applications: 0 });
    }
    inquiries.forEach((inq) => {
      const key = inq.created_at.slice(0, 7);
      const bucket = buckets.get(key);
      if (bucket) bucket.inquiries += 1;
    });
    applicants.forEach((app) => {
      const key = app.created_at.slice(0, 7);
      const bucket = buckets.get(key);
      if (bucket) bucket.applications += 1;
    });
    return Array.from(buckets.values());
  }, [inquiries, applicants]);

  const activePage =
    value.pages.find((p) => p.slug === selectedSlug) ?? value.pages[0];

  const updateActivePage = (patch: Partial<NonNullable<typeof activePage>>) => {
    if (!activePage) return;
    onChange({
      ...value,
      pages: value.pages.map((p) =>
        p.slug === activePage.slug ? { ...p, ...patch } : p
      ),
    });
  };

  const handleRunAudit = () => {
    const nowIso = new Date().toISOString();
    const nextConfig: SchoolSiteSeoConfig = { ...value, lastAuditAt: nowIso };
    onChange(nextConfig);
    onSave(nextConfig);
    setAuditMessage(
      issueCount === 0
        ? `Audit complete: all ${scoredPages.length} pages meet recommended metadata lengths.`
        : `Audit complete: ${issueCount} ${issueCount === 1 ? 'page needs' : 'pages need'} title or description refinement.`
    );
  };

  const handleExportReport = () => {
    const headers = [
      'Page Slug',
      'Label',
      'Meta Title',
      'Title Chars',
      'Meta Description',
      'Desc Chars',
      'SEO Score',
    ];
    const rows = scoredPages.map((p) => [
      p.slug,
      p.label,
      p.metaTitle,
      String(p.metaTitle.length),
      p.metaDescription,
      String(p.metaDescription.length),
      `${p.score}/100`,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tenantSlug}-seo-report.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleAddRedirect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromPath.trim().startsWith('/') || !toPath.trim().startsWith('/')) return;
    onChange({
      ...value,
      redirects: [
        ...value.redirects,
        {
          id: `red-${Date.now()}`,
          fromPath: fromPath.trim(),
          toPath: toPath.trim(),
          type: '301',
        },
      ],
    });
    setFromPath('');
    setToPath('');
  };

  const allKeywords = useMemo(() => {
    const map = new Map<string, string[]>();
    value.pages.forEach((p) => {
      p.focusKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((kw) => {
          const existing = map.get(kw) ?? [];
          map.set(kw, [...existing, p.slug]);
        });
    });
    return Array.from(map.entries());
  }, [value.pages]);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[hsl(var(--text-primary))]">
            SEO &amp; Analytics
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Monitor admissions inquiries, application trends, search metadata, and page readiness for {domain}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleExportReport}
            className={`${cmsSecondaryBtnClass} flex-1 sm:flex-initial`}
          >
            <Download className="w-3.5 h-3.5" />
            Export Report
          </button>
          <button
            type="button"
            onClick={handleRunAudit}
            disabled={saving}
            className={`${cmsPrimaryBtnClass} flex-1 sm:flex-initial`}
          >
            <SearchCheck className="w-3.5 h-3.5" />
            Run SEO Audit
          </button>
        </div>
      </div>

      {auditMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{auditMessage}</span>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <CmsKpiCard
          icon={MessageSquare}
          label="Website Inquiries"
          value={inquiries.length}
          subtext="Live contact form submissions"
          accent="emerald"
        />
        <CmsKpiCard
          icon={FileSearch}
          label="Applications Received"
          value={applicants.length}
          subtext="Admissions pipeline total"
          accent="emerald"
        />
        <CmsKpiCard
          icon={Globe}
          label="Indexed Pages"
          value={`${scoredPages.filter((p) => !p.noIndex).length} / ${scoredPages.length}`}
          subtext="Ready for search engines"
        />
        <CmsKpiCard
          icon={Clock}
          label="SEO Health Score"
          value={`${averageScore} / 100`}
          subtext={
            issueCount === 0
              ? 'All metadata optimized'
              : `${issueCount} ${issueCount === 1 ? 'recommendation' : 'recommendations'} remaining`
          }
        />
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center justify-between gap-4 border-b border-[hsl(var(--border))] overflow-x-auto">
        <div className="flex items-center gap-5 sm:gap-6">
          {(
            [
              { id: 'overview', label: 'Overview & Trends' },
              { id: 'editor', label: 'Page SEO Editor' },
              { id: 'keywords', label: 'Search Keywords' },
              { id: 'redirects', label: `Redirects & Sitemap (${value.redirects.length})` },
            ] as Array<{ id: SeoSubTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === tab.id
                  ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
                  : 'border-transparent text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="hidden md:inline-flex text-xs font-medium text-[hsl(var(--text-tertiary))] pb-3 whitespace-nowrap shrink-0">
          Last 6 Months
        </span>
      </div>

      {(subTab === 'overview' || subTab === 'editor') && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] gap-5 items-start">
          {/* Left Column */}
          <div className="space-y-5 min-w-0">
            {subTab === 'overview' && (
              <div className={`${cmsCardClass} p-4 sm:p-5`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                    Admissions Inquiries &amp; Applications Trend
                  </h3>
                  <div className="flex items-center gap-4 text-[11px] font-medium text-[hsl(var(--text-secondary))]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-[hsl(var(--accent))] inline-block" />
                      Applications
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-emerald-500 inline-block" />
                      Website Inquiries
                    </span>
                  </div>
                </div>
                <div className="h-[220px] sm:h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="cmsAccentGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="hsl(var(--accent))" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="hsl(var(--accent))" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="cmsEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="hsl(var(--border))"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: 'hsl(var(--text-tertiary))' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: 'hsl(var(--text-tertiary))' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '10px',
                          backgroundColor: 'hsl(var(--bg-elevated))',
                          borderColor: 'hsl(var(--border))',
                          color: 'hsl(var(--text-primary))',
                          fontSize: '12px',
                        }}
                        labelStyle={{
                          color: 'hsl(var(--text-primary))',
                          fontWeight: 600,
                          marginBottom: '2px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="applications"
                        name="Applications"
                        stroke="hsl(var(--accent))"
                        strokeWidth={2}
                        fill="url(#cmsAccentGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="inquiries"
                        name="Inquiries"
                        stroke="#10b981"
                        strokeWidth={2}
                        fill="url(#cmsEmeraldGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Page SEO Readiness Table */}
            <div className={`${cmsCardClass} overflow-hidden`}>
              <div className="px-4 sm:px-5 py-3.5 border-b border-[hsl(var(--border))]">
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                  Page SEO Readiness
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.55)] text-[11px] font-semibold text-[hsl(var(--text-secondary))]">
                      <th className="py-3 px-4 sm:px-5">Page URL</th>
                      <th className="py-3 px-3">Title Length</th>
                      <th className="py-3 px-3">Desc Length</th>
                      <th className="py-3 px-3">Keywords</th>
                      <th className="py-3 px-4 sm:px-5 text-right">SEO Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[hsl(var(--border))] text-xs">
                    {scoredPages.map((p) => {
                      const active = activePage?.slug === p.slug;
                      return (
                        <tr
                          key={p.slug}
                          onClick={() => setSelectedSlug(p.slug)}
                          className={`cursor-pointer transition-colors ${
                            active
                              ? 'bg-[hsl(var(--accent)/0.08)]'
                              : 'hover:bg-[hsl(var(--bg-tertiary)/0.45)]'
                          }`}
                        >
                          <td className="py-3 px-4 sm:px-5 font-mono text-[11px] font-semibold text-[hsl(var(--text-primary))]">
                            {p.slug}
                          </td>
                          <td className="py-3 px-3 text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                            {p.metaTitle.length} chars
                          </td>
                          <td className="py-3 px-3 text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                            {p.metaDescription.length} chars
                          </td>
                          <td className="py-3 px-3 text-[hsl(var(--text-secondary))] tabular-nums">
                            {p.keywordCount}
                          </td>
                          <td className="py-3 px-4 sm:px-5 text-right whitespace-nowrap">
                            <span
                              className={`text-xs font-bold tabular-nums ${
                                p.score >= 85
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {p.score}/100
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right / Stacked Column: Page Metadata Editor */}
          {activePage && (
            <div className={`${cmsCardClass} p-4 sm:p-5 space-y-4`}>
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Page Metadata Editor
              </h3>

              <CmsField label="Editing Page">
                <select
                  value={activePage.slug}
                  onChange={(e) => setSelectedSlug(e.target.value)}
                  className={cmsInputClass}
                >
                  {value.pages.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.slug} ({p.label})
                    </option>
                  ))}
                </select>
              </CmsField>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-medium text-[hsl(var(--text-secondary))]">
                    Meta Title{' '}
                    <span className="text-[hsl(var(--text-tertiary))]">(50–60 chars)</span>
                  </label>
                  <span
                    className={`text-[11px] font-medium tabular-nums shrink-0 ${
                      activePage.metaTitle.length > 65
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {activePage.metaTitle.length} / 60
                  </span>
                </div>
                <input
                  type="text"
                  value={activePage.metaTitle}
                  onChange={(e) => updateActivePage({ metaTitle: e.target.value })}
                  className={cmsInputClass}
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-medium text-[hsl(var(--text-secondary))]">
                    Meta Description{' '}
                    <span className="text-[hsl(var(--text-tertiary))]">(150–160 chars)</span>
                  </label>
                  <span
                    className={`text-[11px] font-medium tabular-nums shrink-0 ${
                      activePage.metaDescription.length > 165
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {activePage.metaDescription.length} / 160
                  </span>
                </div>
                <textarea
                  value={activePage.metaDescription}
                  onChange={(e) => updateActivePage({ metaDescription: e.target.value })}
                  className={`${cmsTextareaClass} min-h-[88px]`}
                />
              </div>

              <CmsField label="Focus Keywords" hint="Separate phrases with commas.">
                <input
                  type="text"
                  value={activePage.focusKeywords}
                  onChange={(e) => updateActivePage({ focusKeywords: e.target.value })}
                  className={cmsInputClass}
                />
              </CmsField>

              {/* Live Search Snippet Preview */}
              <div className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.6)] p-3.5 space-y-1">
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate">
                  https://{domain}{' '}
                  {activePage.slug !== '/' ? `› ${activePage.slug.replace('/', '')}` : ''}
                </p>
                <p className="text-sm font-semibold text-blue-600 dark:text-blue-400 leading-snug line-clamp-2">
                  {activePage.metaTitle || `${activePage.label} | ${schoolName}`}
                </p>
                <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed line-clamp-3">
                  {activePage.metaDescription ||
                    'Add a meta description to preview how this page appears in search results.'}
                </p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onReset}
                  disabled={saving}
                  className={cmsOutlineBtnClass}
                >
                  Reset to Default
                </button>
                <button
                  type="button"
                  onClick={() => onSave()}
                  disabled={saving}
                  className={cmsPrimaryBtnClass}
                >
                  {saving ? 'Saving...' : 'Save SEO Settings'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'keywords' && (
        <div className={`${cmsCardClass} p-4 sm:p-5`}>
          <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] mb-4">
            Tracked Focus Keywords ({allKeywords.length})
          </h3>
          <div className="divide-y divide-[hsl(var(--border))]">
            {allKeywords.map(([kw, slugs]) => (
              <div
                key={kw}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-1 sm:gap-4"
              >
                <span className="font-semibold text-[hsl(var(--text-primary))]">{kw}</span>
                <span className="font-mono text-[11px] text-[hsl(var(--text-tertiary))] break-all">
                  {slugs.join(', ')}
                </span>
              </div>
            ))}
            {allKeywords.length === 0 && (
              <p className="py-8 text-center text-xs text-[hsl(var(--text-tertiary))]">
                No focus keywords configured yet. Add keywords in the Page SEO Editor.
              </p>
            )}
          </div>
        </div>
      )}

      {subTab === 'redirects' && (
        <div className={`${cmsCardClass} p-4 sm:p-5 space-y-5`}>
          <form
            onSubmit={handleAddRedirect}
            className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3 items-end"
          >
            <CmsField label="Old Path">
              <input
                type="text"
                value={fromPath}
                onChange={(e) => setFromPath(e.target.value)}
                placeholder="/old-admissions"
                className={cmsInputClass}
              />
            </CmsField>
            <CmsField label="Destination Path">
              <input
                type="text"
                value={toPath}
                onChange={(e) => setToPath(e.target.value)}
                placeholder="/admissions"
                className={cmsInputClass}
              />
            </CmsField>
            <button type="submit" className={`${cmsPrimaryBtnClass} h-10 w-full md:w-auto`}>
              <Plus className="w-3.5 h-3.5" />
              Add 301 Redirect
            </button>
          </form>

          <div className="divide-y divide-[hsl(var(--border))] border-t border-[hsl(var(--border))]">
            {value.redirects.map((r) => (
              <div
                key={r.id}
                className="py-3 flex flex-wrap items-center justify-between text-xs gap-3"
              >
                <div className="font-mono text-[11px] text-[hsl(var(--text-primary))] break-all">
                  {r.fromPath}{' '}
                  <span className="text-[hsl(var(--text-tertiary))]">&rarr;</span> {r.toPath}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-semibold text-[hsl(var(--text-secondary))] tabular-nums">
                    {r.type}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove redirect ${r.fromPath}`}
                    onClick={() =>
                      onChange({
                        ...value,
                        redirects: value.redirects.filter((item) => item.id !== r.id),
                      })
                    }
                    className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {value.redirects.length === 0 && (
              <p className="py-8 text-center text-xs text-[hsl(var(--text-tertiary))]">
                No URL redirects configured.
              </p>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onSave()}
              disabled={saving}
              className={`${cmsPrimaryBtnClass} w-full sm:w-auto`}
            >
              {saving ? 'Saving...' : 'Save Redirects'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
