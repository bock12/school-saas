'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  Download,
  Edit3,
  Eye,
  FileText,
  MapPin,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  isSafeCmsImageUrl,
  type SchoolCalendarEventSummary,
  type SchoolCmsMediaItem,
  type SchoolCmsNewsArticle,
  type SchoolCmsNewsFilterGroup,
  type SchoolNewsCmsConfig,
} from '@/lib/types/school-website-cms';
import {
  CmsField,
  CmsImagePickerField,
  CmsKpiCard,
  cmsCardClass,
  cmsInputClass,
  cmsOutlineBtnClass,
  cmsPrimaryBtnClass,
  cmsSecondaryBtnClass,
  cmsSelectClass,
  cmsTextareaClass,
} from './cms-ui-primitives';

interface NewsManagerTabProps {
  tenantSlug: string;
  value: SchoolNewsCmsConfig;
  media: SchoolCmsMediaItem[];
  calendarEvents: SchoolCalendarEventSummary[];
  saving: boolean;
  isDirty: boolean;
  globalSearch: string;
  onChange: (next: SchoolNewsCmsConfig) => void;
  onSave: (next?: SchoolNewsCmsConfig) => void;
}

type ManagerSubTab = 'articles' | 'calendar' | 'categories' | 'approvals';

const FILTER_GROUPS: SchoolCmsNewsFilterGroup[] = [
  'School News',
  'Academic Updates',
  'Sports News',
  'Upcoming Events',
  'Announcements',
];

function resolveStatus(article: SchoolCmsNewsArticle): 'published' | 'scheduled' | 'draft' {
  if (article.status === 'scheduled') return 'scheduled';
  if (article.status === 'draft' || !article.isPublished) return 'draft';
  return 'published';
}

export function NewsManagerTab({
  tenantSlug,
  value,
  media,
  calendarEvents,
  saving,
  isDirty,
  globalSearch,
  onChange,
  onSave,
}: NewsManagerTabProps) {
  const [subTab, setSubTab] = useState<ManagerSubTab>('articles');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'scheduled' | 'draft'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'views'>('newest');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingArticle, setEditingArticle] = useState<SchoolCmsNewsArticle | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const articles = value.articles;

  const stats = useMemo(() => {
    const published = articles.filter((a) => resolveStatus(a) === 'published').length;
    const scheduled = articles.filter((a) => resolveStatus(a) === 'scheduled').length;
    const drafts = articles.filter((a) => resolveStatus(a) === 'draft').length;
    const totalViews = articles.reduce((sum, a) => sum + (Number(a.views) || 0), 0);
    const featured = articles.find((a) => a.isFeatured) ?? null;
    const upcoming = calendarEvents.filter((e) => e.is_published).length;
    return { published, scheduled, drafts, totalViews, featured, upcoming };
  }, [articles, calendarEvents]);

  const authors = useMemo(
    () => Array.from(new Set(articles.map((a) => a.author).filter(Boolean))),
    [articles]
  );

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredArticles = useMemo(() => {
    const list = articles.filter((a) => {
      const st = resolveStatus(a);
      if (subTab === 'approvals' && st === 'published') return false;
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (categoryFilter !== 'all' && a.filterGroup !== categoryFilter) return false;
      if (authorFilter !== 'all' && a.author !== authorFilter) return false;
      if (
        effectiveSearch &&
        !`${a.title} ${a.author} ${a.filterGroup} ${a.badge}`.toLowerCase().includes(effectiveSearch)
      ) {
        return false;
      }
      return true;
    });
    if (sortOrder === 'oldest') return [...list].reverse();
    if (sortOrder === 'views') return [...list].sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
    return list;
  }, [articles, subTab, statusFilter, categoryFilter, authorFilter, effectiveSearch, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredArticles.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredArticles.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const commitArticles = (nextArticles: SchoolCmsNewsArticle[], autoSave = false) => {
    const nextConfig: SchoolNewsCmsConfig = { ...value, articles: nextArticles };
    onChange(nextConfig);
    if (autoSave) onSave(nextConfig);
  };

  const handleToggleFeatured = (id: string) => {
    commitArticles(
      articles.map((a) => ({ ...a, isFeatured: a.id === id ? !a.isFeatured : false })),
      true
    );
  };

  const handlePublishArticle = (id: string) => {
    commitArticles(
      articles.map((a) =>
        a.id === id ? { ...a, isPublished: true, status: 'published' } : a
      ),
      true
    );
  };

  const handleDeleteArticle = (id: string) => {
    commitArticles(
      articles.filter((a) => a.id !== id),
      true
    );
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  const handleBulkAction = (action: 'publish' | 'draft' | 'delete') => {
    if (selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    let nextArticles = articles;
    if (action === 'publish') {
      nextArticles = articles.map((a) =>
        selectedSet.has(a.id) ? { ...a, isPublished: true, status: 'published' } : a
      );
    } else if (action === 'draft') {
      nextArticles = articles.map((a) =>
        selectedSet.has(a.id) ? { ...a, isPublished: false, status: 'draft' } : a
      );
    } else if (action === 'delete') {
      nextArticles = articles.filter((a) => !selectedSet.has(a.id));
    }
    commitArticles(nextArticles, true);
    setSelectedIds([]);
  };

  const handleOpenNewArticle = () => {
    const today = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
    setEditingArticle({
      id: `story-${Date.now()}`,
      dateLabel: today,
      badge: 'SCHOOL NEWS',
      filterGroup: 'School News',
      title: '',
      excerpt: '',
      fullText: [''],
      author: 'Admin Team',
      sectionLabel: 'School News',
      location: 'Main Campus',
      image: '/hero/campus.jpg',
      isFeatured: false,
      isPublished: false,
      status: 'draft',
    });
  };

  const handleSaveEditingArticle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingArticle || !editingArticle.title.trim()) return;
    const normalized: SchoolCmsNewsArticle = {
      ...editingArticle,
      title: editingArticle.title.trim(),
      isPublished: editingArticle.status === 'published',
    };
    const exists = articles.some((a) => a.id === normalized.id);
    const nextArticles = exists
      ? articles.map((a) => (a.id === normalized.id ? normalized : a))
      : [normalized, ...articles];
    commitArticles(nextArticles, true);
    setEditingArticle(null);
  };

  const handleExportCsv = () => {
    const headers = ['Title', 'Category', 'Author', 'Status', 'Date', 'Location'];
    const rows = filteredArticles.map((a) => [
      a.title,
      a.filterGroup,
      a.author,
      resolveStatus(a),
      a.dateLabel,
      a.location,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tenantSlug}-news-articles.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const allSelected =
    pageRows.length > 0 && pageRows.every((r) => selectedIds.includes(r.id));

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[hsl(var(--text-primary))]">
            News &amp; Events Manager
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Draft, publish, and schedule school news articles, announcements, and calendar events
          </p>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 shrink-0 w-full lg:w-auto">
          <button type="button" onClick={handleOpenNewArticle} className={cmsPrimaryBtnClass}>
            <Edit3 className="w-3.5 h-3.5" />
            New Article
          </button>
          <Link
            href={`/${tenantSlug}/admin/academics/calendar`}
            className={cmsSecondaryBtnClass}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Add Calendar Event
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <CmsKpiCard
          icon={FileText}
          label="Total Articles"
          value={articles.length}
          subtext={`${stats.published} Published, ${stats.drafts} Drafts, ${stats.scheduled} Scheduled`}
        />
        <CmsKpiCard
          icon={CalendarDays}
          label="Upcoming Events"
          value={`${stats.upcoming} Scheduled`}
          subtext="Synced from Academic Calendar"
        />
        <CmsKpiCard
          icon={Eye}
          label="Published Views"
          value={stats.totalViews > 0 ? stats.totalViews.toLocaleString() : '—'}
          subtext={stats.totalViews > 0 ? 'Tracked article reads' : 'Read tracking ready'}
        />
        <CmsKpiCard
          icon={Star}
          label="Featured Story"
          value={stats.featured ? stats.featured.title : 'None selected'}
          subtext={stats.featured ? 'Active featured banner' : 'Select a story to feature'}
        />
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-5 sm:gap-6 border-b border-[hsl(var(--border))] overflow-x-auto">
        {(
          [
            { id: 'articles', label: `Articles (${articles.length})` },
            { id: 'calendar', label: `Calendar Events (${calendarEvents.length})` },
            { id: 'categories', label: 'Categories & Tags' },
            {
              id: 'approvals',
              label: `Drafts & Approvals (${stats.drafts + stats.scheduled})`,
            },
          ] as Array<{ id: ManagerSubTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setPage(1);
            }}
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

      {(subTab === 'articles' || subTab === 'approvals') && (
        <>
          {/* Filter Bar */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as typeof statusFilter);
                  setPage(1);
                }}
                aria-label="Filter articles by status"
                className={cmsSelectClass}
              >
                <option value="all">Status: All</option>
                <option value="published">Status: Published</option>
                <option value="scheduled">Status: Scheduled</option>
                <option value="draft">Status: Draft</option>
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter articles by category"
                className={cmsSelectClass}
              >
                <option value="all">Category: All Categories</option>
                {FILTER_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <select
                value={authorFilter}
                onChange={(e) => {
                  setAuthorFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter articles by author"
                className={cmsSelectClass}
              >
                <option value="all">Author: All Authors</option>
                {authors.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as typeof sortOrder)}
                aria-label="Sort articles"
                className={cmsSelectClass}
              >
                <option value="newest">Sort: Newest First</option>
                <option value="oldest">Sort: Oldest First</option>
                <option value="views">Sort: Most Viewed</option>
              </select>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
              <div className="relative flex-1 sm:w-56 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search articles or events..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const val = e.target.value as 'publish' | 'draft' | 'delete' | '';
                    if (val) handleBulkAction(val);
                    e.target.value = '';
                  }}
                  disabled={selectedIds.length === 0}
                  aria-label="Bulk actions"
                  className={`${cmsSelectClass} flex-1 disabled:opacity-50`}
                >
                  <option value="">
                    Bulk Actions{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
                  </option>
                  <option value="publish">Publish Selected</option>
                  <option value="draft">Move to Draft</option>
                  <option value="delete">Delete Selected</option>
                </select>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className={cmsOutlineBtnClass}
                >
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
              </div>
            </div>
          </div>

          {/* Articles Table */}
          <div className={`${cmsCardClass} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.6)] text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                    <th className="py-3 pl-4 sm:pl-5 pr-2 w-10">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) =>
                          setSelectedIds(
                            e.target.checked ? pageRows.map((r) => r.id) : []
                          )
                        }
                        aria-label="Select all articles on page"
                      />
                    </th>
                    <th className="py-3 px-3">Title &amp; Cover</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Author</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Views</th>
                    <th className="py-3 px-4 sm:px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border)/0.7)] text-xs">
                  {pageRows.map((article) => {
                    const st = resolveStatus(article);
                    const checked = selectedIds.includes(article.id);
                    return (
                      <tr
                        key={article.id}
                        className="hover:bg-[hsl(var(--bg-tertiary)/0.45)] transition-colors"
                      >
                        <td className="py-3 pl-4 sm:pl-5 pr-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, article.id]
                                  : prev.filter((id) => id !== article.id)
                              )
                            }
                            aria-label={`Select ${article.title}`}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-3 min-w-[240px]">
                            <div className="w-12 h-9 rounded-md overflow-hidden bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] shrink-0">
                              {isSafeCmsImageUrl(article.image) ? (
                                <img
                                  src={article.image}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : null}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-[hsl(var(--text-primary))] truncate max-w-[280px]">
                                {article.title}
                              </p>
                              <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate max-w-[280px]">
                                {article.isFeatured
                                  ? 'Featured Story · homepage banner'
                                  : article.location || article.sectionLabel}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-medium text-[hsl(var(--text-secondary))]">
                            {article.filterGroup}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[hsl(var(--text-secondary))] whitespace-nowrap">
                          {article.author}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${
                              st === 'published'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : st === 'scheduled'
                                ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                st === 'published'
                                  ? 'bg-emerald-500'
                                  : st === 'scheduled'
                                  ? 'bg-purple-500'
                                  : 'bg-amber-500'
                              }`}
                            />
                            {st}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                          {st === 'scheduled' && article.scheduledFor
                            ? article.scheduledFor
                            : st === 'draft'
                            ? 'Draft'
                            : article.dateLabel}
                        </td>
                        <td className="py-3 px-3 text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                          {article.views ? `${article.views.toLocaleString()}` : '—'}
                        </td>
                        <td className="py-3 px-4 sm:px-5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingArticle({
                                  ...article,
                                  status: resolveStatus(article),
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-semibold text-[hsl(var(--text-primary))] cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            {st === 'published' ? (
                              <button
                                type="button"
                                onClick={() => handleToggleFeatured(article.id)}
                                className={`px-2.5 py-1.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                                  article.isFeatured
                                    ? 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))]'
                                }`}
                              >
                                {article.isFeatured ? 'Unfeature' : 'Feature'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handlePublishArticle(article.id)}
                                className="px-2.5 py-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                              >
                                {st === 'scheduled' ? 'Publish Now' : 'Publish'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteArticle(article.id)}
                              aria-label={`Delete ${article.title}`}
                              className="p-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {pageRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-10 text-center text-xs text-[hsl(var(--text-tertiary))]"
                      >
                        No articles match your current filter. Click &ldquo;New Article&rdquo; to create one.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 sm:px-5 py-3 border-t border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[hsl(var(--text-tertiary))]">
              <span className="tabular-nums">
                Showing {filteredArticles.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{' '}
                {Math.min(currentPage * pageSize, filteredArticles.length)} of{' '}
                {filteredArticles.length} articles
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <span className="px-2.5 py-1 rounded-md bg-[hsl(var(--accent))] text-white font-semibold tabular-nums">
                  {currentPage}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {subTab === 'calendar' && (
        <div className={`${cmsCardClass} overflow-hidden`}>
          <div className="px-4 sm:px-5 py-4 border-b border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                Synced Academic Calendar Events
              </h3>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Public events displayed automatically on the school website&apos;s News &amp; Events calendar.
              </p>
            </div>
            <Link href={`/${tenantSlug}/admin/academics/calendar`} className={cmsPrimaryBtnClass}>
              <Plus className="w-3.5 h-3.5" />
              Manage Calendar
            </Link>
          </div>
          <div className="divide-y divide-[hsl(var(--border)/0.7)]">
            {calendarEvents.length > 0 ? (
              calendarEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[hsl(var(--text-primary))]">{ev.title}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[hsl(var(--text-tertiary))]">
                      <span className="tabular-nums">
                        {ev.start_date}
                        {ev.end_date && ev.end_date !== ev.start_date ? ` – ${ev.end_date}` : ''}
                      </span>
                      {ev.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {ev.location}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-[11px] font-medium text-[hsl(var(--text-secondary))]">
                      {ev.category}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        ev.is_published
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {ev.is_published ? 'Public' : 'Hidden'}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-12 text-center text-xs text-[hsl(var(--text-tertiary))]">
                No calendar events recorded yet. Add events from the Academic Calendar to display them here.
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'categories' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {FILTER_GROUPS.map((group) => {
            const count = articles.filter((a) => a.filterGroup === group).length;
            return (
              <div key={group} className={`${cmsCardClass} p-4 sm:p-5 flex items-center justify-between gap-3`}>
                <div>
                  <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))]">{group}</h3>
                  <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                    {count} {count === 1 ? 'article' : 'articles'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter(group);
                    setSubTab('articles');
                  }}
                  className={cmsOutlineBtnClass}
                >
                  Filter
                </button>
              </div>
            );
          })}
        </div>
      )}

      {isDirty && (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => onSave()}
            disabled={saving}
            className={cmsPrimaryBtnClass}
          >
            {saving ? 'Saving...' : 'Save News Changes'}
          </button>
        </div>
      )}

      {/* Article Editor Modal */}
      {editingArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit news article"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
        >
          <form
            onSubmit={handleSaveEditingArticle}
            className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shadow-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-4 border-b border-[hsl(var(--border))] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                {articles.some((a) => a.id === editingArticle.id)
                  ? 'Edit Article'
                  : 'Create New Article'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingArticle(null)}
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              <CmsField label="Headline">
                <input
                  type="text"
                  required
                  value={editingArticle.title}
                  onChange={(e) =>
                    setEditingArticle({ ...editingArticle, title: e.target.value })
                  }
                  placeholder="Annual Speech and Prize Giving Day 2026"
                  className={cmsInputClass}
                />
              </CmsField>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <CmsField label="Category">
                  <select
                    value={editingArticle.filterGroup}
                    onChange={(e) =>
                      setEditingArticle({
                        ...editingArticle,
                        filterGroup: e.target.value as SchoolCmsNewsFilterGroup,
                      })
                    }
                    className={cmsInputClass}
                  >
                    {FILTER_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </CmsField>
                <CmsField label="Status">
                  <select
                    value={editingArticle.status ?? 'draft'}
                    onChange={(e) =>
                      setEditingArticle({
                        ...editingArticle,
                        status: e.target.value as 'published' | 'scheduled' | 'draft',
                      })
                    }
                    className={cmsInputClass}
                  >
                    <option value="published">Published</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="draft">Draft</option>
                  </select>
                </CmsField>
                <CmsField label="Date Label">
                  <input
                    type="text"
                    value={editingArticle.dateLabel}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, dateLabel: e.target.value })
                    }
                    placeholder="Dec 18, 2026"
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CmsField label="Author">
                  <input
                    type="text"
                    value={editingArticle.author}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, author: e.target.value })
                    }
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Location">
                  <input
                    type="text"
                    value={editingArticle.location}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, location: e.target.value })
                    }
                    className={cmsInputClass}
                  />
                </CmsField>
              </div>
              <CmsImagePickerField
                label="Cover Image"
                value={editingArticle.image}
                media={media}
                onChange={(url) => setEditingArticle({ ...editingArticle, image: url })}
              />
              <CmsField label="Summary Excerpt">
                <textarea
                  value={editingArticle.excerpt}
                  onChange={(e) =>
                    setEditingArticle({ ...editingArticle, excerpt: e.target.value })
                  }
                  className={cmsTextareaClass}
                />
              </CmsField>
              <CmsField label="Full Story Body" hint="Separate paragraphs with a blank line.">
                <textarea
                  value={(editingArticle.fullText ?? []).join('\n\n')}
                  onChange={(e) =>
                    setEditingArticle({
                      ...editingArticle,
                      fullText: e.target.value.split(/\n{2,}/),
                    })
                  }
                  className={`${cmsTextareaClass} min-h-[120px]`}
                />
              </CmsField>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[hsl(var(--text-primary))]">
                <input
                  type="checkbox"
                  checked={editingArticle.isFeatured}
                  onChange={(e) =>
                    setEditingArticle({
                      ...editingArticle,
                      isFeatured: e.target.checked,
                    })
                  }
                />
                Feature this article on the News &amp; Events hero banner
              </label>
            </div>
            <div className="px-4 sm:px-5 py-3.5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] flex flex-col-reverse sm:flex-row justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingArticle(null)}
                className={cmsOutlineBtnClass}
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className={cmsPrimaryBtnClass}>
                {saving ? 'Saving...' : 'Save & Publish Article'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
