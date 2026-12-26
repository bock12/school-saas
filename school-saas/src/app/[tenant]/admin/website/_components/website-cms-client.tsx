'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  FileText,
  Globe,
  Image as ImageIcon,
  ListTree,
  Search,
  Settings,
  TrendingUp,
  Users,
} from 'lucide-react';
import { tenantPath } from '@/lib/tenant-url';
import {
  deleteSchoolInquiryAction,
  getSchoolInquiriesAction,
  resetSchoolWebsiteSectionAction,
  revalidateSchoolWebsiteCacheAction,
  saveSchoolWebsitePublishStateAction,
  saveSchoolWebsiteSectionAction,
  updateSchoolInquiryStatusAction,
} from '@/app/actions/school-website-cms';
import type {
  SchoolApplicantSummary,
  SchoolCalendarEventSummary,
  SchoolInquiryRecord,
  SchoolWebsiteConfig,
  WebsiteCmsSectionKey,
  WebsiteCmsTab,
} from '@/lib/types/school-website-cms';
import { PagesManagerTab } from './pages-manager-tab';
import { NewsManagerTab } from './news-manager-tab';
import { MediaLibraryTab } from './media-library-tab';
import { NavigationMenusTab } from './navigation-menus-tab';
import { AdmissionsPortalTab } from './admissions-portal-tab';
import { SeoAnalyticsTab } from './seo-analytics-tab';
import { HomeEditor } from './home-editor';
import { AboutEditor } from './about-editor';
import { AcademicsEditor } from './academics-editor';
import { AdmissionsEditor } from './admissions-editor';
import { StudentLifeEditor } from './student-life-editor';
import { NewsEditor } from './news-editor';
import { ContactSettingsEditor } from './contact-settings-editor';
import { cmsCardClass, cmsOutlineBtnClass, cmsPrimaryBtnClass } from './cms-ui-primitives';

interface WebsiteCmsClientProps {
  tenantSlug: string;
  schoolName: string;
  schoolLogoUrl: string | null;
  adminName: string;
  adminRole: string;
  initialConfig: SchoolWebsiteConfig;
  initialInquiries: SchoolInquiryRecord[];
  initialApplicants: SchoolApplicantSummary[];
  initialCalendarEvents: SchoolCalendarEventSummary[];
  mapsApiKey?: string;
  initialTab?: string;
}

const VALID_TABS = new Set<WebsiteCmsTab>([
  'overview',
  'pages',
  'home',
  'about',
  'academics',
  'admissions',
  'student-life',
  'news',
  'news-manager',
  'contact',
  'media',
  'inquiries',
  'admissions-portal',
  'navigation',
  'seo',
  'settings',
]);

function normalizeTab(val?: string | null): WebsiteCmsTab {
  if (!val || !VALID_TABS.has(val as WebsiteCmsTab)) return 'pages';
  if (val === 'overview') return 'pages';
  if (val === 'inquiries') return 'admissions-portal';
  return val as WebsiteCmsTab;
}

const MODULE_LABELS: Record<WebsiteCmsTab, string> = {
  overview: 'Pages',
  pages: 'Pages',
  media: 'Media Library',
  'news-manager': 'News & Events',
  'admissions-portal': 'Admissions Portal',
  inquiries: 'Admissions Portal',
  navigation: 'Navigation & Menus',
  seo: 'SEO & Analytics',
  settings: 'Settings',
  home: 'Home Page Editor',
  about: 'About Us Editor',
  academics: 'Academics Editor',
  admissions: 'Admissions Editor',
  'student-life': 'Student Life Editor',
  news: 'News & Events Editor',
  contact: 'Contact Us Editor',
};

function computeAvgSeoScore(config: SchoolWebsiteConfig): number {
  const pages = config.seo?.pages ?? [];
  if (pages.length === 0) return 0;
  const total = pages.reduce((sum, p) => {
    let score = 40;
    const tLen = (p.metaTitle ?? '').trim().length;
    const dLen = (p.metaDescription ?? '').trim().length;
    if (tLen >= 25 && tLen <= 65) score += 25;
    else if (tLen > 0) score += 12;
    if (dLen >= 100 && dLen <= 165) score += 25;
    else if (dLen > 0) score += 12;
    if ((p.focusKeywords ?? '').trim().length > 5) score += 10;
    return sum + Math.min(100, score);
  }, 0);
  return Math.round(total / pages.length);
}

export function WebsiteCmsClient({
  tenantSlug,
  schoolName,
  initialConfig,
  initialInquiries,
  initialApplicants,
  initialCalendarEvents,
  mapsApiKey = '',
  initialTab,
}: WebsiteCmsClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramTab = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<WebsiteCmsTab>(
    normalizeTab(paramTab ?? initialTab)
  );
  const [config, setConfig] = useState<SchoolWebsiteConfig>(initialConfig);
  const [dirtyMap, setDirtyMap] = useState<Partial<Record<WebsiteCmsSectionKey, boolean>>>({});
  const [savingSection, setSavingSection] = useState<WebsiteCmsSectionKey | 'publish' | null>(null);
  const [flushingCache, setFlushingCache] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');

  const [inquiries, setInquiries] = useState<SchoolInquiryRecord[]>(initialInquiries);
  const [loadingInquiries, setLoadingInquiries] = useState(false);

  useEffect(() => {
    const nextTab = normalizeTab(paramTab);
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setActiveTab(nextTab);
    });
    return () => {
      active = false;
    };
  }, [paramTab]);

  const showNotice = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  }, []);

  const handleSelectTab = (tab: WebsiteCmsTab) => {
    setActiveTab(tab);
    const nextUrl =
      tab === 'pages'
        ? `/${tenantSlug}/admin/website`
        : `/${tenantSlug}/admin/website?tab=${tab}`;
    router.replace(nextUrl, { scroll: false });
  };

  const markDirty = (key: WebsiteCmsSectionKey) => {
    setDirtyMap((prev) => ({ ...prev, [key]: true }));
  };

  const handleSaveSection = async <K extends WebsiteCmsSectionKey>(
    key: K,
    overrideValue?: SchoolWebsiteConfig[K]
  ) => {
    setSavingSection(key);
    const payload = overrideValue ?? config[key];
    const res = await saveSchoolWebsiteSectionAction(tenantSlug, key, payload);
    setSavingSection(null);
    if (res.success) {
      setConfig((prev) => ({
        ...prev,
        [key]: payload,
        updatedAt: res.updatedAt ?? prev.updatedAt,
      }));
      setDirtyMap((prev) => ({ ...prev, [key]: false }));
      showNotice('success', 'Changes saved and synced to the live school website.');
    } else {
      showNotice('error', res.error || 'Unable to save changes.');
    }
  };

  const handleSaveContactAndGeneral = async () => {
    setSavingSection('contact');
    const [genRes, conRes] = await Promise.all([
      saveSchoolWebsiteSectionAction(tenantSlug, 'general', config.general),
      saveSchoolWebsiteSectionAction(tenantSlug, 'contact', config.contact),
    ]);
    setSavingSection(null);
    if (genRes.success && conRes.success) {
      setConfig((prev) => ({
        ...prev,
        updatedAt: conRes.updatedAt ?? genRes.updatedAt ?? prev.updatedAt,
      }));
      setDirtyMap((prev) => ({ ...prev, general: false, contact: false }));
      showNotice('success', 'Site settings, contact details, and header/footer saved.');
    } else {
      showNotice('error', genRes.error || conRes.error || 'Unable to save settings.');
    }
  };

  const handleResetSection = async (key: WebsiteCmsSectionKey) => {
    setSavingSection(key);
    const res = await resetSchoolWebsiteSectionAction(tenantSlug, key);
    setSavingSection(null);
    if (res.success && res.data) {
      setConfig(res.data);
      setDirtyMap((prev) => ({ ...prev, [key]: false }));
      showNotice('success', 'Section restored to default school content.');
    } else {
      showNotice('error', res.error || 'Unable to reset section.');
    }
  };

  const handleResetContactAndGeneral = async () => {
    setSavingSection('contact');
    await resetSchoolWebsiteSectionAction(tenantSlug, 'general');
    const conRes = await resetSchoolWebsiteSectionAction(tenantSlug, 'contact');
    setSavingSection(null);
    if (conRes.success && conRes.data) {
      setConfig(conRes.data);
      setDirtyMap((prev) => ({ ...prev, general: false, contact: false }));
      showNotice('success', 'Contact, header, and footer restored to defaults.');
    } else {
      showNotice('error', conRes.error || 'Unable to reset settings.');
    }
  };

  const handlePublishAll = async () => {
    setSavingSection('publish');
    const dirtyKeys = (Object.keys(dirtyMap) as WebsiteCmsSectionKey[]).filter(
      (k) => dirtyMap[k]
    );
    for (const k of dirtyKeys) {
      await saveSchoolWebsiteSectionAction(tenantSlug, k, config[k]);
    }
    const pubRes = await saveSchoolWebsitePublishStateAction(tenantSlug, true);
    setSavingSection(null);
    if (pubRes.success) {
      setDirtyMap({});
      setConfig((prev) => ({
        ...prev,
        isPublished: true,
        updatedAt: pubRes.updatedAt ?? prev.updatedAt,
      }));
      showNotice('success', 'All website changes are published live.');
    } else {
      showNotice('error', pubRes.error || 'Unable to publish changes.');
    }
  };

  const handleFlushCache = async () => {
    setFlushingCache(true);
    const res = await revalidateSchoolWebsiteCacheAction(tenantSlug);
    setFlushingCache(false);
    if (res.success) {
      showNotice('success', 'Live school website cache refreshed.');
    } else {
      showNotice('error', res.error || 'Unable to refresh cache.');
    }
  };

  const handleRefreshInquiries = async () => {
    setLoadingInquiries(true);
    const res = await getSchoolInquiriesAction(tenantSlug);
    setLoadingInquiries(false);
    if (res.success && res.data) {
      setInquiries(res.data);
    } else {
      showNotice('error', res.error || 'Unable to refresh inquiries.');
    }
  };

  const handleUpdateInquiryStatus = async (
    id: string,
    status: SchoolInquiryRecord['status']
  ) => {
    const res = await updateSchoolInquiryStatusAction(tenantSlug, id, status);
    if (res.success) {
      setInquiries((prev) => prev.map((i) => (i.id === id ? { ...i, status } : i)));
      showNotice('success', 'Inquiry status updated.');
    } else {
      showNotice('error', res.error || 'Failed to update inquiry status.');
    }
  };

  const handleDeleteInquiry = async (id: string) => {
    const res = await deleteSchoolInquiryAction(tenantSlug, id);
    if (res.success) {
      setInquiries((prev) => prev.filter((i) => i.id !== id));
      showNotice('success', 'Inquiry deleted.');
    } else {
      showNotice('error', res.error || 'Failed to delete inquiry.');
    }
  };

  const publishedPrimaryCount = useMemo(
    () =>
      (config.pages?.items ?? []).filter(
        (p) => p.isPrimary && p.status === 'published'
      ).length,
    [config.pages]
  );
  const seoScore = useMemo(() => computeAvgSeoScore(config), [config]);
  const newInquiryCount = inquiries.filter((i) => i.status === 'new').length;
  const hasPendingChanges = Object.values(dirtyMap).some(Boolean);

  const moduleTabs: Array<{
    id: WebsiteCmsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: string;
    matches: WebsiteCmsTab[];
  }> = [
    {
      id: 'pages',
      label: 'Pages',
      icon: FileText,
      count: `${publishedPrimaryCount}`,
      matches: ['pages', 'overview', 'home', 'about', 'academics', 'admissions', 'student-life', 'news', 'contact'],
    },
    {
      id: 'media',
      label: 'Media Library',
      icon: ImageIcon,
      count: `${config.media.length}`,
      matches: ['media'],
    },
    {
      id: 'news-manager',
      label: 'News & Events',
      icon: CalendarDays,
      count: `${config.news.articles.length}`,
      matches: ['news-manager'],
    },
    {
      id: 'admissions-portal',
      label: 'Admissions Portal',
      icon: Users,
      count: newInquiryCount > 0 ? `${newInquiryCount} new` : undefined,
      matches: ['admissions-portal', 'inquiries'],
    },
    {
      id: 'navigation',
      label: 'Navigation & Menus',
      icon: ListTree,
      matches: ['navigation'],
    },
    {
      id: 'seo',
      label: 'SEO & Analytics',
      icon: TrendingUp,
      count: `${seoScore}%`,
      matches: ['seo'],
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: Settings,
      matches: ['settings'],
    },
  ];

  const isSinglePageEditor =
    activeTab === 'home' ||
    activeTab === 'about' ||
    activeTab === 'academics' ||
    activeTab === 'admissions' ||
    activeTab === 'student-life' ||
    activeTab === 'news' ||
    activeTab === 'contact';

  return (
    <div className="space-y-5 sm:space-y-6 w-full max-w-[1600px] mx-auto min-w-0">
      {/* Inline Workspace Header inside Main Admin Dashboard */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[hsl(var(--text-tertiary))]">
          <div className="flex items-center gap-2 min-w-0">
            <Link href={`/${tenantSlug}/admin`} className="hover:text-[hsl(var(--text-primary))] truncate">
              {schoolName}
            </Link>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              onClick={() => handleSelectTab('pages')}
              className="hover:text-[hsl(var(--text-primary))] cursor-pointer"
            >
              Website CMS
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-[hsl(var(--text-primary))] truncate">
              {MODULE_LABELS[activeTab]}
            </span>
          </div>

          <div className="inline-flex items-center gap-2 text-xs font-medium text-[hsl(var(--text-secondary))] shrink-0">
            <span
              className={`w-2 h-2 rounded-full ${
                config.isPublished ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span>
              Live Site:{' '}
              <strong
                className={
                  config.isPublished
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }
              >
                {config.isPublished ? 'Online' : 'Default Copy'}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Globe className="w-6 h-6 text-[hsl(var(--accent))] shrink-0" />
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[hsl(var(--text-primary))] truncate">
              School Website CMS
            </h1>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-60 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search pages, media, articles..."
                aria-label="Search Website CMS"
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
            <Link
              href={tenantPath(tenantSlug, '/')}
              target="_blank"
              rel="noopener noreferrer"
              className={`${cmsOutlineBtnClass} h-9 w-full sm:w-auto`}
            >
              View Live Site
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Horizontal Module Navigation Bar (uses Admin Dashboard theme, scrolls cleanly on mobile/tablet) */}
      <div className="flex items-center gap-1 border-b border-[hsl(var(--border))] overflow-x-auto pb-px -mx-4 px-4 sm:mx-0 sm:px-0">
        {moduleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.matches.includes(activeTab);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSelectTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
                  : 'border-transparent text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[hsl(var(--accent))]' : ''}`} />
              <span>{tab.label}</span>
              {tab.count && (
                <span
                  className={`text-[10.5px] font-semibold tabular-nums ${
                    active
                      ? 'text-[hsl(var(--accent))]'
                      : 'text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Feedback Notice */}
      {notice && (
        <div
          role="status"
          className={`flex items-center gap-2.5 px-4 py-3 rounded-lg border text-xs font-medium ${
            notice.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Back link when inside a single page content editor */}
      {isSinglePageEditor && (
        <button
          type="button"
          onClick={() => handleSelectTab('pages')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--accent))] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Website Pages
        </button>
      )}

      {/* Active Module View */}
      <div className="min-w-0">
        {(activeTab === 'pages' || activeTab === 'overview') && (
          <PagesManagerTab
            tenantSlug={tenantSlug}
            schoolName={schoolName}
            config={config}
            saving={savingSection === 'pages' || savingSection === 'publish'}
            hasPendingChanges={hasPendingChanges}
            flushingCache={flushingCache}
            globalSearch={globalSearch}
            onUpdatePages={(next) => {
              setConfig((prev) => ({ ...prev, pages: next }));
              markDirty('pages');
            }}
            onSavePages={(next) => void handleSaveSection('pages', next)}
            onPublishAll={() => void handlePublishAll()}
            onFlushCache={() => void handleFlushCache()}
            onOpenEditor={handleSelectTab}
          />
        )}

        {activeTab === 'media' && (
          <MediaLibraryTab
            media={config.media}
            saving={savingSection === 'media'}
            isDirty={Boolean(dirtyMap.media)}
            globalSearch={globalSearch}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, media: next }));
              markDirty('media');
            }}
            onSave={(next) => void handleSaveSection('media', next)}
            onReset={() => void handleResetSection('media')}
          />
        )}

        {activeTab === 'news-manager' && (
          <NewsManagerTab
            tenantSlug={tenantSlug}
            value={config.news}
            media={config.media}
            calendarEvents={initialCalendarEvents}
            saving={savingSection === 'news'}
            isDirty={Boolean(dirtyMap.news)}
            globalSearch={globalSearch}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, news: next }));
              markDirty('news');
            }}
            onSave={(next) => void handleSaveSection('news', next)}
          />
        )}

        {(activeTab === 'admissions-portal' || activeTab === 'inquiries') && (
          <AdmissionsPortalTab
            tenantSlug={tenantSlug}
            inquiries={inquiries}
            applicants={initialApplicants}
            admissionsConfig={config.admissions}
            loading={loadingInquiries}
            globalSearch={globalSearch}
            onRefreshInquiries={() => void handleRefreshInquiries()}
            onUpdateInquiryStatus={handleUpdateInquiryStatus}
            onDeleteInquiry={handleDeleteInquiry}
            onOpenSettings={handleSelectTab}
          />
        )}

        {activeTab === 'navigation' && (
          <NavigationMenusTab
            tenantSlug={tenantSlug}
            value={config.navigation}
            saving={savingSection === 'navigation'}
            isDirty={Boolean(dirtyMap.navigation)}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, navigation: next }));
              markDirty('navigation');
            }}
            onSave={(next) => void handleSaveSection('navigation', next)}
          />
        )}

        {activeTab === 'seo' && (
          <SeoAnalyticsTab
            tenantSlug={tenantSlug}
            schoolName={schoolName}
            value={config.seo}
            inquiries={inquiries}
            applicants={initialApplicants}
            saving={savingSection === 'seo'}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, seo: next }));
              markDirty('seo');
            }}
            onSave={(next) => void handleSaveSection('seo', next)}
            onReset={() => void handleResetSection('seo')}
          />
        )}

        {(activeTab === 'settings' || activeTab === 'contact') && (
          <div className="space-y-6">
            <div className={`${cmsCardClass} p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                  Live Website Publishing State
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  Control whether customized CMS edits are shown to visitors or paused back to default school copy.
                </p>
              </div>
              <button
                type="button"
                disabled={savingSection === 'publish'}
                onClick={async () => {
                  const next = !config.isPublished;
                  setSavingSection('publish');
                  const res = await saveSchoolWebsitePublishStateAction(tenantSlug, next);
                  setSavingSection(null);
                  if (res.success) {
                    setConfig((prev) => ({
                      ...prev,
                      isPublished: next,
                      updatedAt: res.updatedAt ?? prev.updatedAt,
                    }));
                    showNotice(
                      'success',
                      next ? 'Custom website content is live.' : 'Website switched to default school copy.'
                    );
                  } else {
                    showNotice('error', res.error || 'Unable to update publish state.');
                  }
                }}
                className={config.isPublished ? cmsPrimaryBtnClass : cmsOutlineBtnClass}
              >
                {config.isPublished ? 'Site is Live (Click to Pause)' : 'Publish Live Site'}
              </button>
            </div>

            <ContactSettingsEditor
              tenantSlug={tenantSlug}
              schoolName={schoolName}
              mapsApiKey={mapsApiKey}
              general={config.general}
              contact={config.contact}
              media={config.media}
              saving={savingSection === 'contact' || savingSection === 'general'}
              isDirty={Boolean(dirtyMap.contact || dirtyMap.general)}
              onChangeGeneral={(next) => {
                setConfig((prev) => ({ ...prev, general: next }));
                markDirty('general');
              }}
              onChangeContact={(next) => {
                setConfig((prev) => ({ ...prev, contact: next }));
                markDirty('contact');
              }}
              onSave={() => void handleSaveContactAndGeneral()}
              onReset={() => void handleResetContactAndGeneral()}
            />
          </div>
        )}

        {activeTab === 'home' && (
          <HomeEditor
            value={config.home}
            media={config.media}
            saving={savingSection === 'home'}
            isDirty={Boolean(dirtyMap.home)}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, home: next }));
              markDirty('home');
            }}
            onSave={() => void handleSaveSection('home')}
            onReset={() => void handleResetSection('home')}
          />
        )}

        {activeTab === 'about' && (
          <AboutEditor
            value={config.about}
            media={config.media}
            saving={savingSection === 'about'}
            isDirty={Boolean(dirtyMap.about)}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, about: next }));
              markDirty('about');
            }}
            onSave={() => void handleSaveSection('about')}
            onReset={() => void handleResetSection('about')}
          />
        )}

        {activeTab === 'academics' && (
          <AcademicsEditor
            value={config.academics}
            media={config.media}
            saving={savingSection === 'academics'}
            isDirty={Boolean(dirtyMap.academics)}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, academics: next }));
              markDirty('academics');
            }}
            onSave={() => void handleSaveSection('academics')}
            onReset={() => void handleResetSection('academics')}
          />
        )}

        {activeTab === 'admissions' && (
          <AdmissionsEditor
            value={config.admissions}
            media={config.media}
            saving={savingSection === 'admissions'}
            isDirty={Boolean(dirtyMap.admissions)}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, admissions: next }));
              markDirty('admissions');
            }}
            onSave={() => void handleSaveSection('admissions')}
            onReset={() => void handleResetSection('admissions')}
          />
        )}

        {activeTab === 'student-life' && (
          <StudentLifeEditor
            value={config.studentLife}
            media={config.media}
            saving={savingSection === 'studentLife'}
            isDirty={Boolean(dirtyMap.studentLife)}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, studentLife: next }));
              markDirty('studentLife');
            }}
            onSave={() => void handleSaveSection('studentLife')}
            onReset={() => void handleResetSection('studentLife')}
          />
        )}

        {activeTab === 'news' && (
          <NewsEditor
            value={config.news}
            media={config.media}
            saving={savingSection === 'news'}
            isDirty={Boolean(dirtyMap.news)}
            onChange={(next) => {
              setConfig((prev) => ({ ...prev, news: next }));
              markDirty('news');
            }}
            onSave={() => void handleSaveSection('news')}
            onReset={() => void handleResetSection('news')}
          />
        )}
      </div>
    </div>
  );
}
