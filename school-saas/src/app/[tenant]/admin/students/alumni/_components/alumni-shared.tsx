'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { formatEnumLabel } from '@/lib/alumni/validation';

export const INPUT_CLS =
  'w-full px-3 py-2 rounded-lg text-sm bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--accent)/0.45)]';

export const LABEL_CLS =
  'block text-[11px] font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))] mb-1';

export const BTN_PRIMARY_CLS =
  'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 whitespace-nowrap';

export const BTN_SECONDARY_CLS =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors disabled:opacity-50 whitespace-nowrap';

const BADGE_STYLES: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-400 border border-amber-500/25',
  pledged: 'bg-amber-500/15 text-amber-400 border border-amber-500/25',
  invited: 'bg-sky-500/15 text-sky-400 border border-sky-500/25',
  in_progress: 'bg-sky-500/15 text-sky-400 border border-sky-500/25',
  ready: 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25',
  published: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25',
  attending: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25',
  checked_in: 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25',
  fulfilled: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25',
  completed: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25',
  rejected: 'bg-rose-500/15 text-rose-400 border border-rose-500/25',
  cancelled: 'bg-rose-500/15 text-rose-400 border border-rose-500/25',
  declined: 'bg-rose-500/15 text-rose-400 border border-rose-500/25',
  no_show: 'bg-rose-500/15 text-rose-400 border border-rose-500/25',
  refunded: 'bg-rose-500/15 text-rose-400 border border-rose-500/25',
  draft: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))]',
  urgent: 'bg-rose-500/15 text-rose-400 border border-rose-500/25',
  high: 'bg-amber-500/15 text-amber-400 border border-amber-500/25',
  normal: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))]',
  low: 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border border-[hsl(var(--border))]',
};

export function AlumniStatusBadge({ value }: { value: string }) {
  const cls =
    BADGE_STYLES[value] ||
    'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))]';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold capitalize whitespace-nowrap ${cls}`}
    >
      {formatEnumLabel(value)}
    </span>
  );
}

export function AlumniModal({
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto glass-card border border-[hsl(var(--border))] rounded-2xl shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[hsl(var(--border))]">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">{title}</h3>
            {subtitle && (
              <p className="text-xs text-[hsl(var(--text-secondary))] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
