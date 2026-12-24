/**
 * Vacancy Grid Client Component
 * Handles search filtering and interactive elements
 */

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search, Edit2, MapPin, Users, Briefcase, X, ArrowUpRight, AlertCircle
} from 'lucide-react';
import { publishVacancy, closeVacancy } from '@/lib/actions/vacancies';
import type { JobVacancy } from '@/lib/types/vacancy';

interface VacancyGridClientProps {
  vacancies: JobVacancy[];
  tenant: string;
  tenantId: string;
}

export function VacancyGridClient({ vacancies, tenant, tenantId }: VacancyGridClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'closed'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredVacancies = vacancies.filter(v => {
    const matchesStatus = statusFilter === 'all' || v.status === statusFilter;
    const q = search.toLowerCase();
    const matchesSearch =
      v.title.toLowerCase().includes(q) ||
      (v.department?.name || '').toLowerCase().includes(q) ||
      (v.location || '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const handleStatusChange = async (vacancy: JobVacancy, action: 'publish' | 'close') => {
    setBusyId(vacancy.id);
    setErrorMsg(null);
    const res =
      action === 'publish'
        ? await publishVacancy(vacancy.id, tenantId)
        : await closeVacancy(vacancy.id, tenantId);
    if (res.error) {
      setErrorMsg(res.error);
    } else {
      router.refresh();
    }
    setBusyId(null);
  };

  return (
    <section className="space-y-4">
      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter toolbar */}
      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          <input
            type="text"
            placeholder="Search job vacancies by title, department, or location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 bg-[hsl(var(--bg-tertiary))] p-1 rounded-xl border border-[hsl(var(--border))] w-fit">
          {([
            { id: 'all', label: 'All' },
            { id: 'published', label: 'Active' },
            { id: 'draft', label: 'Draft' },
            { id: 'closed', label: 'Closed' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[hsl(var(--accent))] text-white'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* No vacancies state */}
      {filteredVacancies.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-[hsl(var(--text-tertiary))] mb-4">
            {search || statusFilter !== 'all' ? 'No vacancies match your filters' : 'No vacancies found'}
          </p>
          {!search && statusFilter === 'all' && (
            <p className="text-xs text-[hsl(var(--text-secondary))]">
              Create a new vacancy to get started
            </p>
          )}
        </div>
      ) : (
        /* Vacancy Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {filteredVacancies.map(v => (
            <VacancyCard
              key={v.id}
              vacancy={v}
              tenant={tenant}
              busy={busyId === v.id}
              onStatusAction={(action) => handleStatusChange(v, action)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function VacancyCard({
  vacancy,
  tenant,
  busy,
  onStatusAction,
}: {
  vacancy: JobVacancy;
  tenant: string;
  busy: boolean;
  onStatusAction: (action: 'publish' | 'close') => void;
}) {
  const applicantCount = vacancy._count?.applications ?? 0;
  const statusDisplay =
    vacancy.status === 'published'
      ? 'Active'
      : vacancy.status === 'draft'
        ? 'Draft'
        : vacancy.status.charAt(0).toUpperCase() + vacancy.status.slice(1);
  const statusColor =
    vacancy.status === 'published'
      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
      : vacancy.status === 'draft'
        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
        : 'bg-zinc-500/15 text-zinc-400 border border-zinc-500/20';

  return (
    <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-4 hover:-translate-y-1 hover:border-[hsl(var(--accent)/0.5)] transition-all duration-300 shadow-sm flex flex-col justify-between">
      <div className="space-y-3">
        {/* Header with status badge */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-[hsl(var(--text-primary))] truncate">
              {vacancy.title}
            </h3>
            {vacancy.department?.name && (
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-1 flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5" />
                {vacancy.department.name}
              </p>
            )}
          </div>
          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${statusColor}`}>
            {statusDisplay}
          </span>
        </div>

        {/* Details row */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-[hsl(var(--text-secondary))]">
          {vacancy.location && (
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {vacancy.location}
            </span>
          )}
          <span>•</span>
          <span className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            {applicantCount} applicants
          </span>
        </div>

        {/* Type badge */}
        <div className="flex items-center gap-2 flex-wrap">
          {vacancy.employment_type && (
            <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
              {vacancy.employment_type.replace('_', ' ')}
            </span>
          )}
          {vacancy.application_deadline && (
            <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
              Deadline: {new Date(vacancy.application_deadline).toLocaleDateString()}
            </span>
          )}
        </div>
      </div>

      {/* Footer with action buttons */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[hsl(var(--border))]">
        <div className="flex items-center gap-3">
          <Link
            href={`/${tenant}/admin/staff/recruitment/${vacancy.id}`}
            className="inline-flex items-center gap-1 text-xs font-bold text-[hsl(var(--accent))] hover:underline"
          >
            <Edit2 className="w-3.5 h-3.5" />
            View
          </Link>
          {vacancy.status === 'draft' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatusAction('publish')}
              className="text-xs font-bold text-emerald-400 hover:underline disabled:opacity-50 cursor-pointer"
            >
              {busy ? '...' : 'Publish'}
            </button>
          )}
          {vacancy.status === 'published' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStatusAction('close')}
              className="text-xs font-bold text-rose-400 hover:underline disabled:opacity-50 cursor-pointer"
            >
              {busy ? '...' : 'Close'}
            </button>
          )}
        </div>
        <Link
          href={`/${tenant}/admin/staff/applicants?vacancy=${vacancy.id}`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[hsl(var(--accent))] text-white hover:opacity-90 transition-all"
        >
          Review Applicants
          <ArrowUpRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}