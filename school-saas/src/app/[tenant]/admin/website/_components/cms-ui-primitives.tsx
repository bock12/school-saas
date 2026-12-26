'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  isSafeCmsImageUrl,
  type SchoolCmsMediaItem,
} from '@/lib/types/school-website-cms';

export const cmsInputClass =
  'w-full h-10 px-3 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] focus:ring-2 focus:ring-[hsl(var(--accent)/0.18)] transition-colors';

export const cmsSelectClass =
  'h-9 px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors w-full sm:w-auto';

export const cmsTextareaClass =
  'w-full px-3 py-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] focus:ring-2 focus:ring-[hsl(var(--accent)/0.18)] transition-colors resize-y min-h-[84px] leading-relaxed';

export const cmsLabelClass =
  'block text-xs font-medium text-[hsl(var(--text-secondary))] mb-1.5';

export const cmsCardClass =
  'rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]';

export const cmsPrimaryBtnClass =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-semibold transition-opacity disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const cmsSecondaryBtnClass =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-[hsl(var(--bg-tertiary))] hover:bg-[hsl(var(--bg-tertiary)/0.75)] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const cmsOutlineBtnClass =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-primary))] text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const cmsDangerBtnClass =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export function CmsKpiCard({
  icon: Icon,
  label,
  value,
  subtext,
  accent,
  progressPercent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  subtext: string;
  accent?: 'emerald' | 'amber' | 'accent' | 'default';
  progressPercent?: number;
}) {
  const subClass =
    accent === 'emerald'
      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
      : accent === 'amber'
      ? 'text-amber-600 dark:text-amber-400 font-medium'
      : accent === 'accent'
      ? 'text-[hsl(var(--accent))] font-medium'
      : 'text-[hsl(var(--text-tertiary))]';

  return (
    <div className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col justify-between min-w-0">
      <div className="flex items-center gap-2 text-xs font-medium text-[hsl(var(--text-secondary))]">
        <Icon className="w-4 h-4 text-[hsl(var(--text-tertiary))] shrink-0" />
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-[hsl(var(--text-primary))] tabular-nums truncate">
        {value}
      </div>
      {typeof progressPercent === 'number' && (
        <div className="mt-2 h-1.5 w-full rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden">
          <div
            className="h-full rounded-full bg-[hsl(var(--accent))]"
            style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
          />
        </div>
      )}
      <p className={`mt-1.5 text-xs truncate ${subClass}`}>{subtext}</p>
    </div>
  );
}

export function CmsSectionHeader({
  title,
  description,
  saving,
  isDirty,
  onSave,
  onReset,
  extraActions,
}: {
  title: string;
  description: string;
  saving: boolean;
  isDirty?: boolean;
  onSave: () => void;
  onReset?: () => void;
  extraActions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[hsl(var(--border))]">
      <div className="space-y-1 min-w-0">
        <h2 className="text-xl sm:text-2xl font-semibold text-[hsl(var(--text-primary))] tracking-tight">
          {title}
        </h2>
        <p className="text-sm text-[hsl(var(--text-secondary))]">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
        {extraActions}
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            disabled={saving}
            className={`${cmsOutlineBtnClass} flex-1 sm:flex-initial`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        )}
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className={`${cmsPrimaryBtnClass} flex-1 sm:flex-initial`}
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          {saving ? 'Saving...' : isDirty ? 'Save Changes' : 'Save Section'}
        </button>
      </div>
    </div>
  );
}

export function CmsField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className={cmsLabelClass}>{label}</label>
      {children}
      {hint && (
        <p className="mt-1 text-[11px] text-[hsl(var(--text-tertiary))]">{hint}</p>
      )}
    </div>
  );
}

export function CmsItemActions({
  index,
  total,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={onMoveUp}
        disabled={index === 0}
        aria-label="Move item up"
        className="p-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-30 transition-colors cursor-pointer"
      >
        <ArrowUp className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onMoveDown}
        disabled={index === total - 1}
        aria-label="Move item down"
        className="p-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-30 transition-colors cursor-pointer"
      >
        <ArrowDown className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        aria-label="Remove item"
        className="p-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function CmsImagePickerField({
  label,
  value,
  onChange,
  media,
  hint,
}: {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  media: SchoolCmsMediaItem[];
  hint?: string;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const validPreview = isSafeCmsImageUrl(value);

  return (
    <div>
      <label className={cmsLabelClass}>{label}</label>
      <div className="flex flex-col sm:flex-row sm:items-start gap-3">
        <div className="w-24 h-16 sm:w-20 sm:h-14 rounded-lg overflow-hidden border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] flex items-center justify-center shrink-0">
          {validPreview ? (
            <img
              src={value}
              alt={label}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <ImageIcon className="w-5 h-5 text-[hsl(var(--text-tertiary))]" />
          )}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder="/school-site/hero-students.jpg or https://..."
              className={cmsInputClass}
            />
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className={`${cmsOutlineBtnClass} h-10`}
            >
              Choose Photo
            </button>
          </div>
          {hint && (
            <p className="text-[11px] text-[hsl(var(--text-tertiary))]">{hint}</p>
          )}
          {value && !validPreview && (
            <p className="text-[11px] text-red-600 dark:text-red-400">
              Use a relative path starting with / or a valid http(s) image URL.
            </p>
          )}
        </div>
      </div>

      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Choose image from Media Library"
        >
          <div className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-[hsl(var(--border))]">
              <div>
                <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  Choose Image from Media Library
                </h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  Select a school photo or add more in the Media Library module.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close image picker"
                className="p-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 bg-[hsl(var(--bg-primary))]">
              {media
                .filter((m) => (m.mediaType ?? 'image') === 'image' && isSafeCmsImageUrl(m.url))
                .map((item) => {
                  const selected = item.url === value;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onChange(item.url);
                        setPickerOpen(false);
                      }}
                      className={`group text-left rounded-xl overflow-hidden border bg-[hsl(var(--bg-secondary))] transition-colors cursor-pointer ${
                        selected
                          ? 'border-[hsl(var(--accent))] ring-2 ring-[hsl(var(--accent)/0.35)]'
                          : 'border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.5)]'
                      }`}
                    >
                      <div className="relative aspect-[4/3] bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                        <img
                          src={item.url}
                          alt={item.altText || item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                        />
                        {selected && (
                          <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[hsl(var(--accent))] text-white flex items-center justify-center">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="p-2.5">
                        <p className="text-xs font-semibold text-[hsl(var(--text-primary))] truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] capitalize">
                          {item.folder || item.category}
                        </p>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function moveArrayItem<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const nextIndex = index + direction;
  if (nextIndex < 0 || nextIndex >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(nextIndex, 0, item);
  return copy;
}
