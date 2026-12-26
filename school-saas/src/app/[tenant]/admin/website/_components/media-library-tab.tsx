'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  FolderPlus,
  Grid3X3,
  HardDrive,
  Image as ImageIcon,
  List,
  Search,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  isSafeCmsImageUrl,
  isSafeCmsLinkUrl,
  type SchoolCmsMediaItem,
} from '@/lib/types/school-website-cms';
import {
  CmsField,
  CmsKpiCard,
  cmsCardClass,
  cmsDangerBtnClass,
  cmsInputClass,
  cmsOutlineBtnClass,
  cmsPrimaryBtnClass,
  cmsSecondaryBtnClass,
  cmsSelectClass,
  cmsTextareaClass,
} from './cms-ui-primitives';

interface MediaLibraryTabProps {
  media: SchoolCmsMediaItem[];
  saving: boolean;
  isDirty: boolean;
  globalSearch: string;
  onChange: (next: SchoolCmsMediaItem[]) => void;
  onSave: (next?: SchoolCmsMediaItem[]) => void;
  onReset: () => void;
}

type TypeFilter = 'all' | 'image' | 'document' | 'video';

function inferType(item: SchoolCmsMediaItem): 'image' | 'document' | 'video' {
  if (item.mediaType) return item.mediaType;
  if (/\.pdf($|\?)/i.test(item.url)) return 'document';
  if (/\.(mp4|webm|mov)($|\?)/i.test(item.url)) return 'video';
  return 'image';
}

export function MediaLibraryTab({
  media,
  saving,
  isDirty,
  globalSearch,
  onChange,
  onSave,
}: MediaLibraryTabProps) {
  const [typeTab, setTypeTab] = useState<TypeFilter>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'name'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(media[0]?.id ?? null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newAlt, setNewAlt] = useState('');
  const [newFolder, setNewFolder] = useState('Campus');
  const [newType, setNewType] = useState<'image' | 'document' | 'video'>('image');
  const [formError, setFormError] = useState<string | null>(null);

  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [folderOpen, setFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const allFolders = useMemo(() => {
    const set = new Set<string>([
      'Campus',
      'Leadership',
      'Academics',
      'Sports',
      'Events',
      'Documents',
      ...customFolders,
    ]);
    media.forEach((m) => {
      if (m.folder) set.add(m.folder);
    });
    return Array.from(set);
  }, [media, customFolders]);

  const counts = useMemo(() => {
    const images = media.filter((m) => inferType(m) === 'image').length;
    const documents = media.filter((m) => inferType(m) === 'document').length;
    const videos = media.filter((m) => inferType(m) === 'video').length;
    return { all: media.length, images, documents, videos };
  }, [media]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    const list = media.filter((m) => {
      const mType = inferType(m);
      if (typeTab !== 'all' && mType !== typeTab) return false;
      if (folderFilter !== 'all' && (m.folder || m.category) !== folderFilter) return false;
      if (
        effectiveSearch &&
        !`${m.title} ${m.altText} ${m.folder || m.category} ${m.url}`
          .toLowerCase()
          .includes(effectiveSearch)
      ) {
        return false;
      }
      return true;
    });
    if (sortOrder === 'name') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }, [media, typeTab, folderFilter, effectiveSearch, sortOrder]);

  const selectedAsset = useMemo(
    () => media.find((m) => m.id === selectedId) ?? filtered[0] ?? null,
    [media, selectedId, filtered]
  );

  const handleUpdateAsset = (id: string, patch: Partial<SchoolCmsMediaItem>) => {
    onChange(media.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const handleDeleteAsset = (id: string) => {
    const next = media.filter((m) => m.id !== id);
    onChange(next);
    onSave(next);
    setCheckedIds((prev) => prev.filter((item) => item !== id));
    if (selectedId === id) setSelectedId(next[0]?.id ?? null);
  };

  const handleBulkDelete = () => {
    if (checkedIds.length === 0) return;
    const set = new Set(checkedIds);
    const next = media.filter((m) => !set.has(m.id));
    onChange(next);
    onSave(next);
    setCheckedIds([]);
    if (selectedId && set.has(selectedId)) setSelectedId(next[0]?.id ?? null);
  };

  const handleAddMedia = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newTitle.trim()) {
      setFormError('Please enter a file name or title.');
      return;
    }
    const valid =
      newType === 'image' ? isSafeCmsImageUrl(newUrl) : isSafeCmsLinkUrl(newUrl);
    if (!valid) {
      setFormError('Enter a valid relative path (/...) or https:// URL.');
      return;
    }
    const today = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
    const nextItem: SchoolCmsMediaItem = {
      id: `media-${Date.now()}`,
      title: newTitle.trim(),
      url: newUrl.trim(),
      altText: newAlt.trim() || newTitle.trim(),
      category:
        newFolder.toLowerCase() === 'sports'
          ? 'sports'
          : newFolder.toLowerCase() === 'leadership'
          ? 'leadership'
          : newFolder.toLowerCase() === 'academics'
          ? 'academics'
          : newFolder.toLowerCase() === 'events'
          ? 'events'
          : 'campus',
      folder: newFolder,
      mediaType: newType,
      dimensions: newType === 'image' ? 'External / Custom' : undefined,
      fileSizeLabel: 'URL Asset',
      uploadedBy: 'Admin Team',
      uploadedAt: today,
      isBuiltIn: false,
      usedOn: [],
    };
    const nextMedia = [nextItem, ...media];
    onChange(nextMedia);
    onSave(nextMedia);
    setSelectedId(nextItem.id);
    setNewTitle('');
    setNewUrl('');
    setNewAlt('');
    setUploadOpen(false);
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    if (!allFolders.includes(clean)) {
      setCustomFolders((prev) => [...prev, clean]);
    }
    setFolderFilter(clean);
    setNewFolderName('');
    setFolderOpen(false);
  };

  const handleCopy = async (item: SchoolCmsMediaItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  const storagePercent = Math.min(100, Math.round((media.length / 40) * 100));

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[hsl(var(--text-primary))]">
            Media Library
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Manage, organize, and reuse images, documents, and videos across your school website.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className={`${cmsPrimaryBtnClass} flex-1 sm:flex-initial`}
          >
            <Upload className="w-3.5 h-3.5" />
            Add Media Asset
          </button>
          <button
            type="button"
            onClick={() => setFolderOpen(true)}
            className={`${cmsSecondaryBtnClass} flex-1 sm:flex-initial`}
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Create Folder
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <CmsKpiCard
          icon={FileText}
          label="Total Files"
          value={counts.all}
          subtext={`${counts.images} Images · ${counts.documents} Docs · ${counts.videos} Videos`}
        />
        <CmsKpiCard
          icon={ImageIcon}
          label="Images"
          value={counts.images}
          subtext="Available in all page editors"
        />
        <CmsKpiCard
          icon={FileText}
          label="Documents & PDFs"
          value={counts.documents}
          subtext="Prospectus, forms & guides"
        />
        <CmsKpiCard
          icon={HardDrive}
          label="Library Capacity"
          value={`${counts.all} / 40 slots`}
          subtext={`${storagePercent}% of recommended CMS slots`}
          progressPercent={storagePercent}
        />
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-5 sm:gap-6 border-b border-[hsl(var(--border))] overflow-x-auto">
        {(
          [
            { id: 'all', label: `All Media (${counts.all})` },
            { id: 'image', label: `Images (${counts.images})` },
            { id: 'document', label: `Documents (${counts.documents})` },
            { id: 'video', label: `Videos (${counts.videos})` },
          ] as Array<{ id: TypeFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTypeTab(tab.id)}
            className={`pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              typeTab === tab.id
                ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
                : 'border-transparent text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            aria-label="Filter by folder"
            className={cmsSelectClass}
          >
            <option value="all">Folder: All</option>
            {allFolders.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'newest' | 'name')}
            aria-label="Sort media"
            className={cmsSelectClass}
          >
            <option value="newest">Sort: Newest</option>
            <option value="name">Sort: Name</option>
          </select>
          <div className="col-span-2 sm:col-span-1 inline-flex w-fit rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`px-2.5 py-2 cursor-pointer transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))]'
                  : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`px-2.5 py-2 cursor-pointer transition-colors ${
                viewMode === 'list'
                  ? 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))]'
                  : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search media files..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setCheckedIds(
                  checkedIds.length === filtered.length ? [] : filtered.map((m) => m.id)
                )
              }
              className={`${cmsOutlineBtnClass} flex-1 sm:flex-initial`}
            >
              {checkedIds.length === filtered.length && filtered.length > 0
                ? 'Clear Selection'
                : 'Select All'}
            </button>
            {checkedIds.length > 0 && (
              <button
                type="button"
                onClick={handleBulkDelete}
                className={`${cmsDangerBtnClass} flex-1 sm:flex-initial`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete ({checkedIds.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Split: Grid/List + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_310px] gap-5 items-start">
        {viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-3 2xl:grid-cols-4 gap-3 sm:gap-4 min-w-0">
            {filtered.map((item) => {
              const isSelected = selectedAsset?.id === item.id;
              const isChecked = checkedIds.includes(item.id);
              const mType = inferType(item);
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`group rounded-xl border bg-[hsl(var(--bg-secondary))] overflow-hidden transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[hsl(var(--accent))] ring-2 ring-[hsl(var(--accent)/0.3)]'
                      : 'border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)]'
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-[hsl(var(--bg-tertiary))] overflow-hidden flex items-center justify-center">
                    {mType === 'image' && isSafeCmsImageUrl(item.url) ? (
                      <img
                        src={item.url}
                        alt={item.altText || item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : mType === 'video' ? (
                      <Video className="w-10 h-10 text-[hsl(var(--text-tertiary))]" />
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-[hsl(var(--text-secondary))]">
                        <FileText className="w-9 h-9 text-[hsl(var(--accent))]" />
                        <span className="text-[11px] font-semibold">PDF</span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCheckedIds((prev) =>
                          prev.includes(item.id)
                            ? prev.filter((id) => id !== item.id)
                            : [...prev, item.id]
                        );
                      }}
                      aria-label={`Select ${item.title}`}
                      className={`absolute top-2 left-2 w-6 h-6 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                        isChecked || isSelected
                          ? 'bg-[hsl(var(--accent))] border-[hsl(var(--accent))] text-white'
                          : 'bg-black/45 border-white/60 text-transparent group-hover:border-white'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="p-3">
                    <p className="text-xs font-semibold text-[hsl(var(--text-primary))] truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))] truncate mt-0.5 tabular-nums">
                      {item.dimensions ? `${item.dimensions} · ` : ''}
                      {item.fileSizeLabel || item.folder || item.category}
                    </p>
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="col-span-full py-12 text-center text-xs text-[hsl(var(--text-tertiary))] border border-dashed border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
                No media files match your filter.
              </div>
            )}
          </div>
        ) : (
          <div className={`${cmsCardClass} overflow-hidden min-w-0`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.55)] text-[11px] font-semibold text-[hsl(var(--text-secondary))]">
                    <th className="py-3 px-4">File</th>
                    <th className="py-3 px-4">Folder</th>
                    <th className="py-3 px-4">Dimensions</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))] text-xs">
                  {filtered.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={`cursor-pointer transition-colors ${
                        selectedAsset?.id === item.id
                          ? 'bg-[hsl(var(--accent)/0.08)]'
                          : 'hover:bg-[hsl(var(--bg-tertiary)/0.45)]'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-semibold text-[hsl(var(--text-primary))]">
                        {item.title}
                      </td>
                      <td className="py-2.5 px-4 text-[hsl(var(--text-secondary))]">
                        {item.folder || item.category}
                      </td>
                      <td className="py-2.5 px-4 text-[hsl(var(--text-secondary))] tabular-nums">
                        {item.dimensions || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-[hsl(var(--text-secondary))] tabular-nums">
                        {item.fileSizeLabel || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCopy(item);
                          }}
                          className="text-[11px] font-semibold text-[hsl(var(--accent))] hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {copiedId === item.id ? 'Copied' : 'Copy URL'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-xs text-[hsl(var(--text-tertiary))]"
                      >
                        No media files match your filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Right / Stacked Inspector Panel */}
        <aside className={`${cmsCardClass} p-4 sm:p-5 space-y-4`}>
          {selectedAsset ? (
            <>
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-[hsl(var(--text-primary))] break-all">
                  {selectedAsset.title}
                </h3>
                <p className="text-[11px] text-[hsl(var(--text-tertiary))]">Asset Details</p>
              </div>

              <CmsField label="File Name">
                <input
                  type="text"
                  value={selectedAsset.title}
                  onChange={(e) =>
                    handleUpdateAsset(selectedAsset.id, { title: e.target.value })
                  }
                  className={cmsInputClass}
                />
              </CmsField>

              <dl className="grid grid-cols-[96px_1fr] gap-y-2 text-xs py-2.5 border-y border-[hsl(var(--border))]">
                <dt className="text-[hsl(var(--text-tertiary))] font-medium">File Type</dt>
                <dd className="text-[hsl(var(--text-primary))] capitalize">
                  {inferType(selectedAsset)}
                </dd>
                <dt className="text-[hsl(var(--text-tertiary))] font-medium">Dimensions</dt>
                <dd className="text-[hsl(var(--text-primary))] tabular-nums">
                  {selectedAsset.dimensions || '—'}
                </dd>
                <dt className="text-[hsl(var(--text-tertiary))] font-medium">File Size</dt>
                <dd className="text-[hsl(var(--text-primary))] tabular-nums">
                  {selectedAsset.fileSizeLabel || '—'}
                </dd>
                <dt className="text-[hsl(var(--text-tertiary))] font-medium">Folder</dt>
                <dd className="text-[hsl(var(--text-primary))]">
                  {selectedAsset.folder || selectedAsset.category}
                </dd>
                <dt className="text-[hsl(var(--text-tertiary))] font-medium">Uploaded By</dt>
                <dd className="text-[hsl(var(--text-primary))]">
                  {selectedAsset.uploadedBy || 'Admin Team'}
                </dd>
                <dt className="text-[hsl(var(--text-tertiary))] font-medium">Uploaded On</dt>
                <dd className="text-[hsl(var(--text-primary))] tabular-nums">
                  {selectedAsset.uploadedAt || 'Built-in'}
                </dd>
              </dl>

              <CmsField label="Alt Text">
                <textarea
                  value={selectedAsset.altText}
                  onChange={(e) =>
                    handleUpdateAsset(selectedAsset.id, { altText: e.target.value })
                  }
                  className={`${cmsTextareaClass} min-h-[70px]`}
                />
              </CmsField>

              <CmsField label="File URL">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={selectedAsset.url}
                    className={`${cmsInputClass} text-xs font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy(selectedAsset)}
                    aria-label="Copy asset URL"
                    className="px-2.5 h-10 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] shrink-0 cursor-pointer transition-colors"
                  >
                    {copiedId === selectedAsset.id ? (
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </CmsField>

              {selectedAsset.usedOn && selectedAsset.usedOn.length > 0 && (
                <p className="text-[11px] text-[hsl(var(--text-secondary))]">
                  <span className="font-semibold text-[hsl(var(--text-primary))]">Used on:</span>{' '}
                  {selectedAsset.usedOn.join(', ')}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-2 gap-2 pt-1">
                {isSafeCmsLinkUrl(selectedAsset.url) && (
                  <a
                    href={selectedAsset.url}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cmsOutlineBtnClass}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Open Original
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onSave()}
                  disabled={saving}
                  className={cmsPrimaryBtnClass}
                >
                  {saving ? 'Saving...' : isDirty ? 'Save Changes' : 'Save Details'}
                </button>
              </div>

              {!selectedAsset.isBuiltIn ? (
                <button
                  type="button"
                  onClick={() => handleDeleteAsset(selectedAsset.id)}
                  className={`${cmsDangerBtnClass} w-full`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Asset
                </button>
              ) : (
                <p className="text-[11px] text-[hsl(var(--text-tertiary))] text-center">
                  Built-in school photography cannot be removed.
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-[hsl(var(--text-tertiary))] py-8 text-center">
              Select a media asset to inspect details, edit alt text, or copy its URL.
            </p>
          )}
        </aside>
      </div>

      {/* Add Media Modal */}
      {uploadOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add media asset"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
        >
          <form
            onSubmit={handleAddMedia}
            className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shadow-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-[hsl(var(--border))] flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Add Media Asset
              </h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {formError && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}
              <CmsField label="File Name / Title">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="campus-courtyard.jpg"
                  className={cmsInputClass}
                />
              </CmsField>
              <CmsField label="Asset URL" hint="Relative path (/school-site/...) or https:// URL">
                <input
                  type="text"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://..."
                  className={cmsInputClass}
                />
              </CmsField>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CmsField label="Type">
                  <select
                    value={newType}
                    onChange={(e) =>
                      setNewType(e.target.value as 'image' | 'document' | 'video')
                    }
                    className={cmsInputClass}
                  >
                    <option value="image">Image</option>
                    <option value="document">Document / PDF</option>
                    <option value="video">Video</option>
                  </select>
                </CmsField>
                <CmsField label="Folder">
                  <select
                    value={newFolder}
                    onChange={(e) => setNewFolder(e.target.value)}
                    className={cmsInputClass}
                  >
                    {allFolders.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </CmsField>
              </div>
              <CmsField label="Alt Text">
                <input
                  type="text"
                  value={newAlt}
                  onChange={(e) => setNewAlt(e.target.value)}
                  placeholder="Short description for accessibility"
                  className={cmsInputClass}
                />
              </CmsField>
            </div>
            <div className="px-4 sm:px-5 py-3.5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] flex flex-col-reverse sm:flex-row justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className={cmsOutlineBtnClass}
              >
                Cancel
              </button>
              <button type="submit" className={cmsPrimaryBtnClass}>
                Save Asset
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Folder Modal */}
      {folderOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create folder"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
        >
          <form
            onSubmit={handleCreateFolder}
            className="w-full max-w-sm rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shadow-2xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-[hsl(var(--border))] flex items-center justify-between">
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">
                Create Folder
              </h3>
              <button
                type="button"
                onClick={() => setFolderOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5">
              <CmsField label="Folder Name">
                <input
                  type="text"
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="e.g., Graduation 2026"
                  className={cmsInputClass}
                />
              </CmsField>
            </div>
            <div className="px-4 sm:px-5 py-3.5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] flex flex-col-reverse sm:flex-row justify-end gap-2">
              <button
                type="button"
                onClick={() => setFolderOpen(false)}
                className={cmsOutlineBtnClass}
              >
                Cancel
              </button>
              <button type="submit" className={cmsPrimaryBtnClass}>
                Create Folder
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
