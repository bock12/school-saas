/**
 * SchoolVacancyList - List view for school public jobs page
 * Uses native UI patterns
 */

'use client';

import { VacancyCard } from './vacancy-card';
import type { JobVacancy } from '@/lib/types/vacancy';

interface SchoolVacancyListProps {
  vacancies: JobVacancy[];
  tenantName: string;
  tenantSlug: string;
  isLoading?: boolean;
}

export function SchoolVacancyList({ vacancies, tenantName, tenantSlug, isLoading = false }: SchoolVacancyListProps) {
  if (isLoading) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading vacancies">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="glass-card p-6 animate-pulse" style={{ '--border': 'hsl(var(--border))' }}>
            <div className="h-4 bg-gray-200 rounded w-3/4 mb-4" style={{ backgroundColor: 'hsl(var(--bg-tertiary))' }} />
            <div className="h-4 bg-gray-200 rounded w-1/2" style={{ backgroundColor: 'hsl(var(--bg-tertiary))' }} />
          </div>
        ))}
      </div>
    );
  }

  if (vacancies.length === 0) {
    return (
      <div className="glass-card p-12 text-center" style={{ '--border': 'hsl(var(--border))' }}>
        <svg className="mx-auto h-16 w-16" style={{ color: 'hsl(var(--text-tertiary))' }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
        <h3 className="mt-4 text-lg font-medium" style={{ color: 'hsl(var(--text-primary))' }}>No Open Positions</h3>
        <p className="mt-2" style={{ color: 'hsl(var(--text-secondary))' }}>
          {tenantName} doesn't have any job openings at the moment. Check back later!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" role="list" aria-label={`${tenantName} job vacancies`}>
      {vacancies.map((vacancy) => (
        <article key={vacancy.id} role="listitem">
          <VacancyCard vacancy={vacancy} variant="default" showTenant={false} />
        </article>
      ))}
    </div>
  );
}