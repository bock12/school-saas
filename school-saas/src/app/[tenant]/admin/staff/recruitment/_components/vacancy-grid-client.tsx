/**
 * Vacancy Grid Client Component
 * Handles search filtering and interactive elements
 */

'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Search, Edit2, MapPin, Users, Briefcase, X, ArrowUpRight
} from 'lucide-react';
import type { JobVacancy } from '@/lib/types/vacancy';

interface VacancyGridClientProps {
  vacancies: JobVacancy[];
  tenant: string;
}

export function VacancyGridClient({ vacancies, tenant }: VacancyGridClientProps) {
  const [search, setSearch] = useState('');

  const filteredVacancies = vacancies.filter(v =>
    v.title.toLowerCase().includes(search.toLowerCase()) ||
    (v.department?.name || '').toLowerCase().includes(search.toLowerCase()) ||
    (v.location || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <section className="space-y-4">
      {/* Filter toolbar */}
      <div className="glass-card p-4 rounded-2xl border border-[hsl(var(--border))] shadow-sm">
        <div className="relative">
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
              onClick={() => setSearch('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* No vacancies state */}
      {filteredVacancies.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-[hsl(var(--text-tertiary))] mb-4">
            {search ? 'No vacancies match your search' : 'No active vacancies found'}
          </p>
          {!search && (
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
            />
          ))}
        </div>
      )}
    </section>
  );
}

function VacancyCard({
  vacancy,
  tenant
}: {
  vacancy: JobVacancy;
  tenant: string;
}) {
  const applicantCount = vacancy._count?.applications ?? 0;
  const statusDisplay = vacancy.status === 'published' ? 'Active' : vacancy.status;
  const statusColor = vacancy.status === 'published'
    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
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
      <div className="flex items-center justify-between pt-2 border-t border-[hsl(var(--border))]">
        <Link
          href={`/${tenant}/admin/staff/recruitment/${vacancy.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--accent))] hover:underline"
        >
          <Edit2 className="w-3.5 h-3.5" />
          Edit
        </Link>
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