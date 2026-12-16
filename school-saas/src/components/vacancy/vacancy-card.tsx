/**
 * VacancyCard - Reusable vacancy display card
 * Uses native UI patterns: glass-card, CSS variables, animate-fade-in
 */

'use client';

import Link from 'next/link';
import type { JobVacancy } from '@/lib/types/vacancy';

interface VacancyCardProps {
  vacancy: JobVacancy;
  variant?: 'default' | 'featured' | 'compact';
  showTenant?: boolean;
  onClick?: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  teaching: 'Teaching',
  non_teaching: 'Non-Teaching',
  leadership: 'Leadership',
  support: 'Support',
};

const TYPE_COLORS: Record<string, string> = {
  teaching: 'emerald',
  non_teaching: 'indigo',
  leadership: 'amber',
  support: 'slate',
};

const STATUS_COLORS: Record<string, string> = {
  published: 'emerald',
  draft: 'slate',
  closed: 'rose',
  filled: 'amber',
  cancelled: 'rose',
};

export function VacancyCard({
  vacancy,
  variant = 'default',
  showTenant = false,
  onClick,
}: VacancyCardProps) {
  const typeColor = TYPE_COLORS[vacancy.type] || 'slate';
  const statusColor = STATUS_COLORS[vacancy.status] || 'slate';
  const salaryText = vacancy.salary_range_min || vacancy.salary_range_max
    ? `${vacancy.salary_range_min ? `Le${vacancy.salary_range_min.toLocaleString()}` : ''}${vacancy.salary_range_min && vacancy.salary_range_max ? ' - ' : ''}${vacancy.salary_range_max ? `Le${vacancy.salary_range_max.toLocaleString()}` : ''}${vacancy.salary_period ? ` / ${vacancy.salary_period}` : ''}`
    : 'Negotiable';

  const deadlineText = vacancy.application_deadline
    ? `Apply by ${new Date(vacancy.application_deadline).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : 'No deadline';

  const cardContent = (
    <div
      className={`glass-card animate-fade-in ${variant === 'featured' ? 'p-6' : 'p-4'} ${variant === 'compact' ? 'p-3' : ''}`}
      style={{
        '--border': 'hsl(var(--border))',
        '--bg-secondary': 'hsl(var(--bg-secondary))',
        '--bg-tertiary': 'hsl(var(--bg-tertiary))',
        '--text-primary': 'hsl(var(--text-primary))',
        '--text-secondary': 'hsl(var(--text-secondary))',
        '--text-tertiary': 'hsl(var(--text-tertiary))',
        '--accent': 'hsl(var(--accent))',
      }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="flex flex-col gap-3">
        {/* Header: Type badge + Status */}
        <div className="flex items-start justify-between gap-2">
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium capitalize ${
              variant === 'compact' ? 'px-2 py-0.5' : ''
            }`}
            style={{
              backgroundColor: `hsl(var(--${typeColor}-500) / 0.15)`,
              color: `hsl(var(--${typeColor}-500))`,
              border: `1px solid hsl(var(--${typeColor}-500) / 0.3)`,
            }}
          >
            {TYPE_LABELS[vacancy.type] || vacancy.type}
          </span>
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
              variant === 'compact' ? 'px-2 py-0.5' : ''
            }`}
            style={{
              backgroundColor: `hsl(var(--${statusColor}-500) / 0.15)`,
              color: `hsl(var(--${statusColor}-500))`,
              border: `1px solid hsl(var(--${statusColor}-500) / 0.3)`,
            }}
          >
            {vacancy.featured && '★ '}{vacancy.status}
          </span>
        </div>

        {/* Title & Tenant */}
        <div className="flex flex-col gap-1">
          <h3
            className="font-semibold text-lg leading-tight"
            style={{ color: 'hsl(var(--text-primary))' }}
          >
            {vacancy.title}
          </h3>
          {showTenant && vacancy.tenant && (
            <p className="text-sm" style={{ color: 'hsl(var(--text-tertiary))' }}>
              {vacancy.tenant.name}
            </p>
          )}
        </div>

        {/* Meta: Department, Location, Employment Type */}
        <div className="flex flex-wrap items-center gap-3 text-sm" style={{ color: 'hsl(var(--text-secondary))' }}>
          {vacancy.department && (
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>
              {vacancy.department.name}
            </span>
          )}
          {vacancy.location && (
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
              {vacancy.location}
            </span>
          )}
          {vacancy.employment_type && (
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              {vacancy.employment_type.replace('_', ' ')}
            </span>
          )}
          {vacancy.is_remote && (
            <span className="flex items-center gap-1" style={{ color: 'hsl(var(--indigo-500))' }}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9"/></svg>
              Remote
            </span>
          )}
        </div>

        {/* Salary & Deadline */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'hsl(var(--border))' }}>
          <span className="font-medium text-sm" style={{ color: 'hsl(var(--text-primary))' }}>
            {salaryText}
          </span>
          <span className="text-xs" style={{ color: 'hsl(var(--text-tertiary))' }}>
            {deadlineText}
          </span>
        </div>

        {/* Description preview (featured only) */}
        {variant === 'featured' && vacancy.description && (
          <p className="text-sm line-clamp-3" style={{ color: 'hsl(var(--text-secondary))' }}>
            {vacancy.description}
          </p>
        )}

        {/* CTA */}
        <div className="pt-2">
          <Link
            href={`/jobs/${vacancy.slug}`}
            className="inline-flex items-center justify-center w-full px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            style={{
              backgroundColor: 'hsl(var(--accent))',
              color: 'white',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            View Details →
          </Link>
        </div>
      </div>
    </div>
  );

  if (onClick) {
    return (
      <div onClick={onClick} onKeyDown={(e) => e.key === 'Enter' && onClick()} className="cursor-pointer" role="button" tabIndex={0}>
        {cardContent}
      </div>
    );
  }

  return cardContent;
}