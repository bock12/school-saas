'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  ExternalLink,
  FileText,
  Folder,
  GripVertical,
  Link2,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  isSafeCmsLinkUrl,
  type SchoolCmsMenu,
  type SchoolCmsMenuItem,
  type SchoolCmsMenuLocation,
  type SchoolSiteNavigationConfig,
} from '@/lib/types/school-website-cms';
import {
  CmsField,
  cmsCardClass,
  cmsDangerBtnClass,
  cmsInputClass,
  cmsOutlineBtnClass,
  cmsPrimaryBtnClass,
  cmsSecondaryBtnClass,
  cmsSelectClass,
  moveArrayItem,
} from './cms-ui-primitives';

interface NavigationMenusTabProps {
  tenantSlug: string;
  value: SchoolSiteNavigationConfig;
  saving: boolean;
  isDirty: boolean;
  onChange: (next: SchoolSiteNavigationConfig) => void;
  onSave: (next?: SchoolSiteNavigationConfig) => void;
}

const PAGE_CHOICES = [
  { label: 'Home', href: '/' },
  { label: 'About Us', href: '/about' },
  { label: 'Academics', href: '/academics' },
  { label: 'Admissions', href: '/admissions' },
  { label: 'Student Life', href: '/student-life' },
  { label: 'News & Events', href: '/news' },
  { label: 'Contact Us', href: '/contact' },
  { label: "Principal's Welcome", href: '/about#principal' },
  { label: 'Fees & Scholarships', href: '/admissions#tuition' },
  { label: 'Apply Online', href: '/apply' },
];

const CATEGORY_CHOICES = [
  { label: 'School News', href: '/news' },
  { label: 'Sports', href: '/student-life#sports' },
  { label: 'Academics', href: '/academics' },
  { label: 'Announcements', href: '/news' },
];

const PORTAL_CHOICES = [
  { label: 'Student Portal', href: '/login?portal=student' },
  { label: 'Parent Portal', href: '/login?portal=parent' },
  { label: 'Staff Login', href: '/login?portal=staff' },
];

export function NavigationMenusTab({
  tenantSlug,
  value,
  saving,
  isDirty,
  onChange,
  onSave,
}: NavigationMenusTabProps) {
  const menus = value.menus;
  const [selectedMenuId, setSelectedMenuId] = useState<string>(menus[0]?.id ?? '');
  const [openAccordion, setOpenAccordion] = useState<'pages' | 'custom' | 'categories' | 'portals'>('pages');
  const [pageSearch, setPageSearch] = useState('');
  const [checkedPages, setCheckedPages] = useState<string[]>([]);
  const [customUrl, setCustomUrl] = useState('');
  const [customLabel, setCustomLabel] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [newMenuName, setNewMenuName] = useState('');
  const [newMenuLocation, setNewMenuLocation] = useState<SchoolCmsMenuLocation>('footer');

  const activeMenu = menus.find((m) => m.id === selectedMenuId) ?? menus[0];

  const updateActiveMenu = (updater: (menu: SchoolCmsMenu) => SchoolCmsMenu) => {
    if (!activeMenu) return;
    onChange({
      menus: menus.map((m) => (m.id === activeMenu.id ? updater(m) : m)),
    });
  };

  const addItemsToMenu = (items: SchoolCmsMenuItem[]) => {
    updateActiveMenu((menu) => ({
      ...menu,
      items: [...menu.items, ...items],
    }));
  };

  const handleAddCheckedPages = () => {
    if (checkedPages.length === 0) return;
    const toAdd = PAGE_CHOICES.filter((p) => checkedPages.includes(p.href)).map((p, idx) => ({
      id: `nav-${Date.now()}-${idx}`,
      label: p.label,
      type: 'page' as const,
      href: p.href,
      children: [],
    }));
    addItemsToMenu(toAdd);
    setCheckedPages([]);
  };

  const handleAddCustomLink = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    if (!customLabel.trim()) {
      setCustomError('Enter link text.');
      return;
    }
    if (!isSafeCmsLinkUrl(customUrl)) {
      setCustomError('Enter a valid path (/...) or https:// URL.');
      return;
    }
    addItemsToMenu([
      {
        id: `nav-${Date.now()}`,
        label: customLabel.trim(),
        type: 'custom',
        href: customUrl.trim(),
        children: [],
      },
    ]);
    setCustomUrl('');
    setCustomLabel('');
  };

  const handleUpdateItem = (itemId: string, patch: Partial<SchoolCmsMenuItem>) => {
    updateActiveMenu((menu) => ({
      ...menu,
      items: menu.items.map((item) => {
        if (item.id === itemId) return { ...item, ...patch };
        if (item.children?.some((c) => c.id === itemId)) {
          return {
            ...item,
            children: item.children.map((c) => (c.id === itemId ? { ...c, ...patch } : c)),
          };
        }
        return item;
      }),
    }));
  };

  const handleDeleteItem = (itemId: string) => {
    updateActiveMenu((menu) => ({
      ...menu,
      items: menu.items
        .filter((item) => item.id !== itemId)
        .map((item) => ({
          ...item,
          children: (item.children ?? []).filter((c) => c.id !== itemId),
        })),
    }));
    if (expandedItemId === itemId) setExpandedItemId(null);
  };

  const handleAddSubItem = (parentId: string) => {
    updateActiveMenu((menu) => ({
      ...menu,
      items: menu.items.map((item) =>
        item.id === parentId
          ? {
              ...item,
              children: [
                ...(item.children ?? []),
                {
                  id: `sub-${Date.now()}`,
                  label: 'New Submenu Link',
                  type: 'page',
                  href: '/',
                },
              ],
            }
          : item
      ),
    }));
  };

  const handleCreateMenu = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMenuName.trim()) return;
    const created: SchoolCmsMenu = {
      id: `menu-${Date.now()}`,
      name: newMenuName.trim(),
      location: newMenuLocation,
      autoAddPages: false,
      items: [],
    };
    const nextConfig: SchoolSiteNavigationConfig = { menus: [...menus, created] };
    onChange(nextConfig);
    setSelectedMenuId(created.id);
    setNewMenuName('');
    setCreateMenuOpen(false);
  };

  const handleDeleteMenu = () => {
    if (!activeMenu || menus.length <= 1) return;
    const nextMenus = menus.filter((m) => m.id !== activeMenu.id);
    onChange({ menus: nextMenus });
    setSelectedMenuId(nextMenus[0]?.id ?? '');
  };

  const filteredPages = PAGE_CHOICES.filter((p) =>
    p.label.toLowerCase().includes(pageSearch.trim().toLowerCase())
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[hsl(var(--text-primary))]">
            Navigation &amp; Menus
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Manage site navigation, header and footer menus, dropdown structures, and quick links for {tenantSlug}.sl
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() =>
              addItemsToMenu([
                {
                  id: `nav-${Date.now()}`,
                  label: 'New Link',
                  type: 'custom',
                  href: '/',
                  children: [],
                },
              ])
            }
            className={`${cmsSecondaryBtnClass} flex-1 sm:flex-initial`}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Menu Item
          </button>
          <button
            type="button"
            onClick={() => onSave()}
            disabled={saving}
            className={`${cmsPrimaryBtnClass} flex-1 sm:flex-initial`}
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : isDirty ? 'Save Changes' : 'Save Menu Structure'}
          </button>
        </div>
      </div>

      {/* Menu Selector Bar */}
      <div className={`${cmsCardClass} px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 min-w-0">
          <span className="text-xs font-medium text-[hsl(var(--text-secondary))] shrink-0">
            Select menu:
          </span>
          <select
            value={activeMenu?.id ?? ''}
            onChange={(e) => setSelectedMenuId(e.target.value)}
            aria-label="Select menu to edit"
            className={`${cmsSelectClass} font-semibold`}
          >
            {menus.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {activeMenu && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 capitalize whitespace-nowrap">
              Active · {activeMenu.location}
            </span>
          )}
          <div className="hidden md:flex items-center gap-3 pl-2 text-xs">
            {menus
              .filter((m) => m.id !== activeMenu?.id)
              .slice(0, 3)
              .map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMenuId(m.id)}
                  className="text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] font-medium cursor-pointer whitespace-nowrap"
                >
                  {m.name.split(' (')[0]}
                </button>
              ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCreateMenuOpen(true)}
          className={`${cmsOutlineBtnClass} w-full sm:w-auto`}
        >
          Create New Menu
        </button>
      </div>

      {/* Split Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] gap-5 items-start">
        {/* Left: Add Menu Items */}
        <div className={`${cmsCardClass} p-4 space-y-3`}>
          <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">Add Menu Items</h3>

          {/* Pages Accordion */}
          <div className="rounded-lg border border-[hsl(var(--border))] overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenAccordion('pages')}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[hsl(var(--text-primary))] bg-[hsl(var(--bg-tertiary)/0.55)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                Pages
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] transition-transform ${
                  openAccordion === 'pages' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openAccordion === 'pages' && (
              <div className="p-3 space-y-2.5 border-t border-[hsl(var(--border))]">
                <input
                  type="text"
                  value={pageSearch}
                  onChange={(e) => setPageSearch(e.target.value)}
                  placeholder="Search pages..."
                  className="w-full h-9 px-2.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
                <div className="max-h-52 overflow-y-auto space-y-2">
                  {filteredPages.map((p) => (
                    <label
                      key={p.href}
                      className="flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checkedPages.includes(p.href)}
                        onChange={(e) =>
                          setCheckedPages((prev) =>
                            e.target.checked
                              ? [...prev, p.href]
                              : prev.filter((item) => item !== p.href)
                          )
                        }
                        className="accent-[hsl(var(--accent))]"
                      />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={checkedPages.length === 0}
                    onClick={handleAddCheckedPages}
                    className={`${cmsOutlineBtnClass} w-full sm:w-auto`}
                  >
                    Add to Menu
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Custom Links */}
          <div className="rounded-lg border border-[hsl(var(--border))] overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenAccordion('custom')}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[hsl(var(--text-primary))] bg-[hsl(var(--bg-tertiary)/0.55)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Link2 className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                Custom Links
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] transition-transform ${
                  openAccordion === 'custom' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openAccordion === 'custom' && (
              <form
                onSubmit={handleAddCustomLink}
                className="p-3 space-y-2.5 border-t border-[hsl(var(--border))]"
              >
                {customError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">{customError}</p>
                )}
                <input
                  type="text"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="URL (/about or https://...)"
                  className="w-full h-9 px-2.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="Link Text"
                  className="w-full h-9 px-2.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                />
                <div className="flex justify-end">
                  <button type="submit" className={`${cmsOutlineBtnClass} w-full sm:w-auto`}>
                    Add to Menu
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Categories */}
          <div className="rounded-lg border border-[hsl(var(--border))] overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenAccordion('categories')}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[hsl(var(--text-primary))] bg-[hsl(var(--bg-tertiary)/0.55)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Folder className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                Categories &amp; Sections
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] transition-transform ${
                  openAccordion === 'categories' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openAccordion === 'categories' && (
              <div className="p-3 flex flex-wrap gap-1.5 border-t border-[hsl(var(--border))]">
                {CATEGORY_CHOICES.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() =>
                      addItemsToMenu([
                        {
                          id: `nav-${Date.now()}`,
                          label: c.label,
                          type: 'category',
                          href: c.href,
                          children: [],
                        },
                      ])
                    }
                    className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-medium text-[hsl(var(--text-primary))] cursor-pointer transition-colors"
                  >
                    + {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Portals */}
          <div className="rounded-lg border border-[hsl(var(--border))] overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenAccordion('portals')}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[hsl(var(--text-primary))] bg-[hsl(var(--bg-tertiary)/0.55)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <ExternalLink className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                External &amp; Portals
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] transition-transform ${
                  openAccordion === 'portals' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openAccordion === 'portals' && (
              <div className="p-3 flex flex-wrap gap-1.5 border-t border-[hsl(var(--border))]">
                {PORTAL_CHOICES.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() =>
                      addItemsToMenu([
                        {
                          id: `nav-${Date.now()}`,
                          label: p.label,
                          type: 'portal',
                          href: p.href,
                          children: [],
                        },
                      ])
                    }
                    className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-medium text-[hsl(var(--text-primary))] cursor-pointer transition-colors"
                  >
                    + {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Menu Structure + Settings */}
        <div className="space-y-4 min-w-0">
          <div className={`${cmsCardClass} p-4 sm:p-5 space-y-4`}>
            <div>
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">
                Menu Structure &mdash; {activeMenu?.name}
              </h3>
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">
                Reorder links, nest dropdown submenu items, and expand any item to edit its label or URL.
              </p>
            </div>

            <div className="space-y-2.5">
              {(activeMenu?.items ?? []).map((item, idx) => {
                const expanded = expandedItemId === item.id;
                const children = item.children ?? [];
                return (
                  <div
                    key={item.id}
                    className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] overflow-hidden"
                  >
                    <div className="px-3 sm:px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <GripVertical className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0" />
                        <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-xs font-semibold text-[hsl(var(--text-primary))] truncate">
                            {item.label}
                          </span>
                          <span
                            className={`text-[11px] font-mono truncate max-w-[200px] sm:max-w-none ${
                              item.isButton
                                ? 'text-amber-600 dark:text-amber-400 font-sans font-medium'
                                : 'text-[hsl(var(--text-tertiary))]'
                            }`}
                          >
                            {item.isButton ? 'CTA button' : item.type} · {item.href}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            updateActiveMenu((m) => ({
                              ...m,
                              items: moveArrayItem(m.items, idx, -1),
                            }))
                          }
                          aria-label="Move link up"
                          className="p-1.5 rounded border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-30 cursor-pointer transition-colors"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === (activeMenu?.items.length ?? 0) - 1}
                          onClick={() =>
                            updateActiveMenu((m) => ({
                              ...m,
                              items: moveArrayItem(m.items, idx, 1),
                            }))
                          }
                          aria-label="Move link down"
                          className="p-1.5 rounded border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-30 cursor-pointer transition-colors"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedItemId(expanded ? null : item.id)}
                          aria-label="Edit menu link"
                          className="p-1.5 rounded text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer transition-colors"
                        >
                          {expanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="px-3.5 sm:px-4 py-3 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <CmsField label="Navigation Label">
                            <input
                              type="text"
                              value={item.label}
                              onChange={(e) =>
                                handleUpdateItem(item.id, { label: e.target.value })
                              }
                              className={cmsInputClass}
                            />
                          </CmsField>
                          <CmsField label="Target URL / Path">
                            <input
                              type="text"
                              value={item.href}
                              onChange={(e) =>
                                handleUpdateItem(item.id, { href: e.target.value })
                              }
                              className={cmsInputClass}
                            />
                          </CmsField>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-4 text-xs text-[hsl(var(--text-secondary))]">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(item.isButton)}
                                onChange={(e) =>
                                  handleUpdateItem(item.id, { isButton: e.target.checked })
                                }
                                className="accent-[hsl(var(--accent))]"
                              />
                              Style as CTA button
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(item.openInNewTab)}
                                onChange={(e) =>
                                  handleUpdateItem(item.id, {
                                    openInNewTab: e.target.checked,
                                  })
                                }
                                className="accent-[hsl(var(--accent))]"
                              />
                              Open in new tab
                            </label>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {activeMenu?.location === 'header' && (
                              <button
                                type="button"
                                onClick={() => handleAddSubItem(item.id)}
                                className={`${cmsOutlineBtnClass} flex-1 sm:flex-initial`}
                              >
                                <Plus className="w-3 h-3" />
                                Add Submenu
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item.id)}
                              className={`${cmsDangerBtnClass} flex-1 sm:flex-initial`}
                            >
                              <Trash2 className="w-3 h-3" />
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Nested Submenu Links */}
                    {children.length > 0 && (
                      <div className="px-3.5 sm:px-4 py-2.5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.35)] space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <CornerDownRight className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] shrink-0" />
                          {children.map((sub) => (
                            <div
                              key={sub.id}
                              className="inline-flex items-center gap-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-2.5 py-1 text-[11px] max-w-full"
                            >
                              <span className="font-semibold text-[hsl(var(--text-primary))] truncate">
                                {sub.label}
                              </span>
                              <span className="hidden sm:inline text-[hsl(var(--text-tertiary))] font-mono truncate max-w-[140px]">
                                {sub.href}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedItemId(
                                    expandedItemId === sub.id ? null : sub.id
                                  )
                                }
                                className="text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] cursor-pointer"
                                aria-label={`Edit ${sub.label}`}
                              >
                                <ChevronDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(sub.id)}
                                className="text-[hsl(var(--text-tertiary))] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                aria-label={`Remove ${sub.label}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                        {children.some((sub) => sub.id === expandedItemId) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[hsl(var(--border))]">
                            {(() => {
                              const activeSub = children.find(
                                (s) => s.id === expandedItemId
                              );
                              if (!activeSub) return null;
                              return (
                                <>
                                  <input
                                    type="text"
                                    value={activeSub.label}
                                    onChange={(e) =>
                                      handleUpdateItem(activeSub.id, {
                                        label: e.target.value,
                                      })
                                    }
                                    className="h-9 px-2.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                                    placeholder="Submenu label"
                                  />
                                  <input
                                    type="text"
                                    value={activeSub.href}
                                    onChange={(e) =>
                                      handleUpdateItem(activeSub.id, {
                                        href: e.target.value,
                                      })
                                    }
                                    className="h-9 px-2.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                                    placeholder="/path"
                                  />
                                </>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {(activeMenu?.items ?? []).length === 0 && (
                <div className="py-8 text-center text-xs text-[hsl(var(--text-tertiary))] border border-dashed border-[hsl(var(--border))] rounded-lg">
                  This menu is empty. Add items from the panel on the left.
                </div>
              )}
            </div>
          </div>

          {/* Menu Settings Card */}
          <div className={`${cmsCardClass} p-4 sm:p-5 space-y-4`}>
            <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">Menu Settings</h3>
            <div className="space-y-2">
              <span className="text-xs font-medium text-[hsl(var(--text-secondary))] block">
                Display location:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[hsl(var(--text-secondary))]">
                {(
                  [
                    { id: 'header', label: 'Primary Header Navigation' },
                    { id: 'utility', label: 'Top Utility Bar' },
                    { id: 'footer', label: 'Footer Quick Links' },
                    { id: 'mobile', label: 'Mobile Navigation Menu' },
                  ] as Array<{ id: SchoolCmsMenuLocation; label: string }>
                ).map((loc) => (
                  <label
                    key={loc.id}
                    className="inline-flex items-center gap-2 cursor-pointer hover:text-[hsl(var(--text-primary))]"
                  >
                    <input
                      type="radio"
                      name="menu-location"
                      checked={activeMenu?.location === loc.id}
                      onChange={() =>
                        updateActiveMenu((m) => ({ ...m, location: loc.id }))
                      }
                      className="accent-[hsl(var(--accent))]"
                    />
                    {loc.label}
                  </label>
                ))}
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[hsl(var(--text-secondary))] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(activeMenu?.autoAddPages)}
                onChange={(e) =>
                  updateActiveMenu((m) => ({ ...m, autoAddPages: e.target.checked }))
                }
                className="accent-[hsl(var(--accent))]"
              />
              Automatically add new top-level pages to this menu
            </label>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                disabled={menus.length <= 1}
                onClick={handleDeleteMenu}
                className={`${cmsDangerBtnClass} w-full sm:w-auto`}
              >
                Delete Menu
              </button>
              <button
                type="button"
                onClick={() => onSave()}
                disabled={saving}
                className={`${cmsPrimaryBtnClass} w-full sm:w-auto`}
              >
                {saving ? 'Saving...' : 'Save Menu'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Create Menu Modal */}
      {createMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create new menu"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
        >
          <form
            onSubmit={handleCreateMenu}
            className="w-full max-w-sm rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shadow-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-[hsl(var(--border))] flex items-center justify-between">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Create New Menu
              </h3>
              <button
                type="button"
                onClick={() => setCreateMenuOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4">
              <CmsField label="Menu Name">
                <input
                  type="text"
                  autoFocus
                  value={newMenuName}
                  onChange={(e) => setNewMenuName(e.target.value)}
                  placeholder="e.g., Admissions Quick Links"
                  className={cmsInputClass}
                />
              </CmsField>
              <CmsField label="Display Location">
                <select
                  value={newMenuLocation}
                  onChange={(e) =>
                    setNewMenuLocation(e.target.value as SchoolCmsMenuLocation)
                  }
                  className={cmsInputClass}
                >
                  <option value="header">Primary Header</option>
                  <option value="utility">Utility Top Bar</option>
                  <option value="footer">Footer Quick Links</option>
                  <option value="mobile">Mobile Drawer</option>
                </select>
              </CmsField>
            </div>
            <div className="px-4 sm:px-5 py-3.5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] flex flex-col-reverse sm:flex-row justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateMenuOpen(false)}
                className={cmsOutlineBtnClass}
              >
                Cancel
              </button>
              <button type="submit" className={cmsPrimaryBtnClass}>
                Create Menu
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
