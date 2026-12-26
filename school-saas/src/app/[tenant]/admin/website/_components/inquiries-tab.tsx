'use client';

import React, { useMemo, useState } from 'react';
import {
  Inbox,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { SchoolInquiryRecord } from '@/lib/types/school-website-cms';
import { cmsInputClass } from './cms-ui-primitives';

interface InquiriesTabProps {
  inquiries: SchoolInquiryRecord[];
  loading: boolean;
  onRefresh: () => void;
  onUpdateStatus: (id: string, status: SchoolInquiryRecord['status']) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const STATUS_LABELS: Record<SchoolInquiryRecord['status'], string> = {
  new: 'New',
  in_review: 'In Review',
  resolved: 'Resolved',
};

export function InquiriesTab({
  inquiries,
  loading,
  onRefresh,
  onUpdateStatus,
  onDelete,
}: InquiriesTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SchoolInquiryRecord['status']>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inquiries.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.sender_name.toLowerCase().includes(q) ||
        item.sender_email.toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.reference_code.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q)
      );
    });
  }, [inquiries, search, statusFilter]);

  const handleStatusChange = async (id: string, status: SchoolInquiryRecord['status']) => {
    setBusyId(id);
    await onUpdateStatus(id, status);
    setBusyId(null);
  };

  const handleConfirmDelete = async (id: string) => {
    setBusyId(id);
    await onDelete(id);
    setConfirmDeleteId(null);
    setBusyId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[hsl(var(--border))]">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-[hsl(var(--text-primary))] tracking-tight">
            Website Inquiries Inbox
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Submissions received through your public Contact Us and Admissions inquiry forms.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[hsl(var(--bg-tertiary))] w-fit">
          {(['all', 'new', 'in_review', 'resolved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              {st === 'all' ? `All (${inquiries.length})` : STATUS_LABELS[st]}
            </button>
          ))}
        </div>

        <div className="relative md:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or ref..."
            className={`${cmsInputClass} pl-9`}
          />
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="p-12 text-center rounded-xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
          <Inbox className="w-7 h-7 mx-auto text-[hsl(var(--text-tertiary))]" />
          <p className="mt-3 text-sm font-medium text-[hsl(var(--text-primary))]">
            {inquiries.length === 0 ? 'No inquiries yet' : 'No matching inquiries'}
          </p>
          <p className="mt-1 text-xs text-[hsl(var(--text-tertiary))]">
            Messages sent from your public school website will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[hsl(var(--border))] border border-[hsl(var(--border))] rounded-xl bg-[hsl(var(--bg-secondary))]">
          {filtered.map((item) => (
            <div key={item.id} className="p-5 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                    <span className="font-mono tabular-nums">{item.reference_code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.topic}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {new Date(item.created_at).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                    {item.sender_name}
                  </h3>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[hsl(var(--text-secondary))]">
                    <a
                      href={`mailto:${encodeURIComponent(item.sender_email)}?subject=${encodeURIComponent(`Re: ${item.topic} (${item.reference_code})`)}`}
                      className="inline-flex items-center gap-1.5 hover:text-[hsl(var(--accent))]"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      {item.sender_email}
                    </a>
                    {item.sender_phone && (
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Phone className="w-3.5 h-3.5" />
                        {item.sender_phone}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={item.status}
                    disabled={busyId === item.id}
                    onChange={(e) =>
                      void handleStatusChange(
                        item.id,
                        e.target.value as SchoolInquiryRecord['status']
                      )
                    }
                    className="h-9 px-2.5 rounded-lg bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  >
                    <option value="new">New</option>
                    <option value="in_review">In Review</option>
                    <option value="resolved">Resolved</option>
                  </select>

                  {confirmDeleteId === item.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleConfirmDelete(item.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-50"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-secondary))]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      aria-label="Delete inquiry"
                      className="p-2 rounded-lg border border-[hsl(var(--border))] text-red-500 hover:bg-red-500/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[hsl(var(--text-secondary))] whitespace-pre-line">
                {item.message}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
