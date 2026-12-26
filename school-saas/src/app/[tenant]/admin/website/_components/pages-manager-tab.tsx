'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  Clock,
  Code2,
  FileText,
  Globe,
  Layers,
  ListTree,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { tenantPath } from '@/lib/tenant-url';
import type {
  SchoolCmsPageRecord,
  SchoolWebsiteConfig,
  WebsiteCmsTab,
} from '@/lib/types/school-website-cms';
import {
  CmsField,
  CmsKpiCard,
  cmsCardClass,
  cmsInputClass,
  cmsOutlineBtnClass,
  cmsPrimaryBtnClass,
  cmsSecondaryBtnClass,
  cmsSelectClass,
} from './cms-ui-primitives';

interface PagesManagerTabProps {
  tenantSlug: string;
  schoolName: string;
  config: SchoolWebsiteConfig;
  saving: boolean;
  hasPendingChanges: boolean;
  flushingCache: boolean;
  globalSearch: string;
  onUpdatePages: (next: SchoolWebsiteConfig['pages']) => void;
  onSavePages: (nextPages?: SchoolWebsiteConfig['pages']) => void;
  onPublishAll: () => void;
  onFlushCache: () => void;
  onOpenEditor: (tab: WebsiteCmsTab) => void;
}

type StatusFilter = 'all' | 'published' | 'draft' | 'archived';

const STATUS_BADGE: Record<SchoolCmsPageRecord['status'], string> = {
  published:
    'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  draft: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  archived:
    'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border-[hsl(var(--border))]',
};

function formatRelativeTime(iso?: string): string {
  if (!iso) return 'Just now';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const diffMs = Date.now() - parsed.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateStamp(iso?: string): string {
  if (!iso || iso === 'Default') return 'Default';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
}

export function PagesManagerTab({
  tenantSlug,
  schoolName,
  config,
  saving,
  hasPendingChanges,
  flushingCache,
  globalSearch,
  onUpdatePages,
  onSavePages,
  onPublishAll,
  onFlushCache,
  onOpenEditor,
}: PagesManagerTabProps) {
  const [statusTab, setStatusTab] = useState<StatusFilter>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newAuthor, setNewAuthor] = useState('Administration');
  const [newStatus, setNewStatus] = useState<SchoolCmsPageRecord['status']>('draft');
  const [formError, setFormError] = useState<string | null>(null);

  const pages = config.pages?.items ?? [];
  const activityLog = config.pages?.activityLog ?? [];

  const counts = useMemo(() => {
    return {
      all: pages.length,
      published: pages.filter((p) => p.status === 'published').length,
      draft: pages.filter((p) => p.status === 'draft').length,
      archived: pages.filter((p) => p.status === 'archived').length,
      primary: pages.filter((p) => p.isPrimary).length,
    };
  }, [pages]);

  const authors = useMemo(() => {
    const set = new Set<string>(pages.map((p) => p.author).filter(Boolean));
    return Array.from(set);
  }, [pages]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredPages = useMemo(() => {
    return pages.filter((p) => {
      if (statusTab !== 'all' && p.status !== statusTab) return false;
      if (authorFilter !== 'all' && p.author !== authorFilter) return false;
      if (
        effectiveSearch &&
        !`${p.title} ${p.slug} ${p.author}`.toLowerCase().includes(effectiveSearch)
      ) {
        return false;
      }
      return true;
    });
  }, [pages, statusTab, authorFilter, effectiveSearch]);

  const handleSetPageStatus = (id: string, nextStatus: SchoolCmsPageRecord['status']) => {
    const nextPages: SchoolWebsiteConfig['pages'] = {
      ...config.pages,
      items: pages.map((p) =>
        p.id === id
          ? { ...p, status: nextStatus, lastModified: new Date().toISOString() }
          : p
      ),
    };
    onUpdatePages(nextPages);
    onSavePages(nextPages);
    setOpenMenuId(null);
  };

  const handleDeleteCustomPage = (id: string) => {
    const nextPages: SchoolWebsiteConfig['pages'] = {
      ...config.pages,
      items: pages.filter((p) => p.id !== id),
    };
    onUpdatePages(nextPages);
    onSavePages(nextPages);
    setOpenMenuId(null);
  };

  const handleCreatePage = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanTitle = newTitle.trim();
    if (!cleanTitle) {
      setFormError('Please enter a page title.');
      return;
    }
    const rawSlug =
      newSlug.trim() ||
      `/${cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}`;
    const normalizedSlug = rawSlug.startsWith('/') ? rawSlug : `/${rawSlug}`;
    if (pages.some((p) => p.slug === normalizedSlug)) {
      setFormError('A page with that URL slug already exists.');
      return;
    }

    const record: SchoolCmsPageRecord = {
      id: `page-${Date.now()}`,
      title: cleanTitle,
      slug: normalizedSlug,
      status: newStatus,
      author: newAuthor.trim() || 'Administration',
      lastModified: new Date().toISOString(),
      isPrimary: false,
    };
    const nextPages: SchoolWebsiteConfig['pages'] = {
      ...config.pages,
      items: [...pages, record],
    };
    onUpdatePages(nextPages);
    onSavePages(nextPages);
    setNewTitle('');
    setNewSlug('');
    setCreateOpen(false);
  };

  const liveDomain =
    config.general.email?.includes('@')
      ? config.general.email.split('@')[1]
      : `${tenantSlug}.sl`;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[hsl(var(--text-primary))]">
            Website Pages
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Manage, edit, publish, and track updates for pages on {liveDomain}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 shrink-0 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className={cmsPrimaryBtnClass}
          >
            <Plus className="w-3.5 h-3.5" />
            Create New Page
          </button>
          <button
            type="button"
            onClick={onPublishAll}
            disabled={saving}
            className={cmsSecondaryBtnClass}
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {hasPendingChanges ? 'Publish Pending Changes' : 'Publish Website'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <CmsKpiCard
          icon={FileText}
          label="Total Pages"
          value={counts.all}
          subtext={`${counts.published} Published, ${counts.draft} Drafts`}
        />
        <CmsKpiCard
          icon={Globe}
          label="Live Pages"
          value={`${counts.primary} Primary`}
          subtext="Home, About, Academics, Admissions, Life, News, Contact"
          accent="emerald"
        />
        <CmsKpiCard
          icon={Clock}
          label="Recent Updates"
          value={formatRelativeTime(config.updatedAt)}
          subtext={activityLog[0]?.actor ? `by ${activityLog[0].actor}` : 'Synced with live site'}
        />
        <CmsKpiCard
          icon={AlertTriangle}
          label="Pending Review"
          value={counts.draft}
          subtext={counts.draft === 0 ? 'All pages published' : 'Draft pages awaiting publish'}
          accent={counts.draft > 0 ? 'amber' : 'default'}
        />
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-5 sm:gap-6 border-b border-[hsl(var(--border))] overflow-x-auto">
        {(
          [
            { id: 'all', label: `All Pages (${counts.all})` },
            { id: 'published', label: `Published (${counts.published})` },
            { id: 'draft', label: `Drafts (${counts.draft})` },
            { id: 'archived', label: `Archived (${counts.archived})` },
          ] as Array<{ id: StatusFilter; label: string }>
        ).map((tab) => {
          const active = statusTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusTab(tab.id)}
              className={`pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
                  : 'border-transparent text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
          <select
            value={statusTab}
            onChange={(e) => setStatusTab(e.target.value as StatusFilter)}
            aria-label="Filter pages by status"
            className={cmsSelectClass}
          >
            <option value="all">Status: All</option>
            <option value="published">Status: Published</option>
            <option value="draft">Status: Draft</option>
            <option value="archived">Status: Archived</option>
          </select>
          <select
            value={authorFilter}
            onChange={(e) => setAuthorFilter(e.target.value)}
            aria-label="Filter pages by author"
            className={cmsSelectClass}
          >
            <option value="all">Author: All</option>
            {authors.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter pages by name..."
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
          />
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px] gap-4 sm:gap-5 items-start">
        {/* Pages Table */}
        <div className={`${cmsCardClass} overflow-hidden min-w-0`}>
          <div className="px-4 sm:px-5 py-3.5 border-b border-[hsl(var(--border))]">
            <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
              Pages Table
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.6)] text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  <th className="py-3 px-4 sm:px-5">Page Name</th>
                  <th className="py-3 px-3">URL / Slug</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Last Modified</th>
                  <th className="py-3 px-3">Author</th>
                  <th className="py-3 px-4 sm:px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border)/0.7)] text-xs">
                {filteredPages.map((page) => {
                  const previewHref = tenantPath(tenantSlug, page.slug);
                  const isMenuOpen = openMenuId === page.id;
                  return (
                    <tr
                      key={page.id}
                      className="hover:bg-[hsl(var(--bg-tertiary)/0.45)] transition-colors"
                    >
                      <td className="py-3.5 px-4 sm:px-5 font-semibold text-[hsl(var(--text-primary))] whitespace-nowrap">
                        {page.title}
                      </td>
                      <td className="py-3.5 px-3 text-[hsl(var(--text-tertiary))] font-mono text-[11px] whitespace-nowrap">
                        {page.slug}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${
                            STATUS_BADGE[page.status]
                          }`}
                        >
                          {page.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                        {formatDateStamp(
                          page.lastModified !== 'Default'
                            ? page.lastModified
                            : config.updatedAt
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-[hsl(var(--text-secondary))] whitespace-nowrap">
                        {page.author}
                      </td>
                      <td className="py-3.5 px-4 sm:px-5 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5 relative">
                          {page.editorTab ? (
                            <button
                              type="button"
                              onClick={() => onOpenEditor(page.editorTab!)}
                              className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-semibold text-[hsl(var(--text-primary))] cursor-pointer"
                            >
                              Edit Content
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenEditor('seo')}
                              className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-semibold text-[hsl(var(--text-primary))] cursor-pointer"
                            >
                              Edit SEO
                            </button>
                          )}
                          <Link
                            href={previewHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-medium text-[hsl(var(--text-secondary))]"
                          >
                            Preview
                            <ArrowUpRight className="w-3 h-3" />
                          </Link>
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMenuId((prev) => (prev === page.id ? null : page.id))
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-medium text-[hsl(var(--text-secondary))] cursor-pointer"
                            >
                              Settings
                              <ChevronDown className="w-3 h-3" />
                            </button>
                            {isMenuOpen && (
                              <div className="absolute right-0 top-full mt-1 w-40 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-elevated))] shadow-xl py-1 z-20 text-left">
                                {page.status !== 'published' && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetPageStatus(page.id, 'published')}
                                    className="w-full px-3 py-1.5 text-left text-xs text-emerald-600 dark:text-emerald-400 hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
                                  >
                                    Mark Published
                                  </button>
                                )}
                                {page.status !== 'draft' && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetPageStatus(page.id, 'draft')}
                                    className="w-full px-3 py-1.5 text-left text-xs text-amber-600 dark:text-amber-400 hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
                                  >
                                    Move to Draft
                                  </button>
                                )}
                                {page.status !== 'archived' && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetPageStatus(page.id, 'archived')}
                                    className="w-full px-3 py-1.5 text-left text-xs text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
                                  >
                                    Archive Page
                                  </button>
                                )}
                                {!page.isPrimary && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCustomPage(page.id)}
                                    className="w-full px-3 py-1.5 text-left text-xs text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                                  >
                                    Delete Page
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredPages.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-xs text-[hsl(var(--text-tertiary))]"
                    >
                      No pages match your current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Utility Stack (stacks neatly in 2-col on tablets, 1-col sidebar on xl) */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-4">
          <div className={cmsCardClass}>
            <div className="px-4 py-3 border-b border-[hsl(var(--border))]">
              <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                Recent Activity
              </h3>
            </div>
            <div className="p-4 space-y-3.5">
              {activityLog.length > 0 ? (
                activityLog.slice(0, 5).map((entry) => (
                  <div key={entry.id} className="flex items-start gap-2.5">
                    <FileText className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[hsl(var(--text-primary))] leading-snug">
                        {entry.action}
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                        {entry.actor} &middot; {formatRelativeTime(entry.timestamp)}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex items-start gap-2.5">
                  <FileText className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[hsl(var(--text-primary))] leading-snug">
                      {schoolName} site initialized with {counts.primary} live pages
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5">
                      Save any edit to record live activity here.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className={`${cmsCardClass} divide-y divide-[hsl(var(--border)/0.7)] overflow-hidden self-start`}>
            <button
              type="button"
              onClick={() => onOpenEditor('navigation')}
              className="w-full px-4 py-3.5 flex items-center gap-2.5 text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors text-left cursor-pointer"
            >
              <ListTree className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0" />
              <span>Site Navigation Menu Builder</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenEditor('seo')}
              className="w-full px-4 py-3.5 flex items-center gap-2.5 text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors text-left cursor-pointer"
            >
              <Code2 className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0" />
              <span>SEO Meta Tag Status</span>
            </button>
            <button
              type="button"
              onClick={onFlushCache}
              disabled={flushingCache}
              className="w-full px-4 py-3.5 flex items-center gap-2.5 text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors text-left disabled:opacity-50 cursor-pointer"
            >
              {flushingCache ? (
                <Loader2 className="w-4 h-4 text-[hsl(var(--text-tertiary))] animate-spin shrink-0" />
              ) : (
                <Layers className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0" />
              )}
              <span>
                {flushingCache ? 'Refreshing Live Cache...' : 'Cache Clear / Refresh Live Site'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Create New Page Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create new page entry"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
        >
          <form
            onSubmit={handleCreatePage}
            className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shadow-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-4 border-b border-[hsl(var(--border))] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Create New Page
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              {formError && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}
              <CmsField label="Page Title">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Fees & Scholarships"
                  className={cmsInputClass}
                />
              </CmsField>
              <CmsField label="URL Slug" hint="Optional. Generated automatically if left blank.">
                <input
                  type="text"
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder="/admissions/fees"
                  className={cmsInputClass}
                />
              </CmsField>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CmsField label="Author">
                  <input
                    type="text"
                    value={newAuthor}
                    onChange={(e) => setNewAuthor(e.target.value)}
                    className={cmsInputClass}
                  />
                </CmsField>
                <CmsField label="Initial Status">
                  <select
                    value={newStatus}
                    onChange={(e) =>
                      setNewStatus(e.target.value as SchoolCmsPageRecord['status'])
                    }
                    className={cmsInputClass}
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                  </select>
                </CmsField>
              </div>
            </div>
            <div className="px-4 sm:px-5 py-3.5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.5)] flex flex-col-reverse sm:flex-row justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className={cmsOutlineBtnClass}
              >
                Cancel
              </button>
              <button type="submit" className={cmsPrimaryBtnClass}>
                Create Page
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
