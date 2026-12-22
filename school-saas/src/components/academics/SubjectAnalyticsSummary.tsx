'use client';

import React from 'react';
import { BookOpen, Layers, CheckCircle2, TrendingUp, AlertTriangle } from 'lucide-react';
import { SubjectRecord } from '@/app/actions/subjects';

interface SubjectAnalyticsSummaryProps {
  subjects: SubjectRecord[];
  activeEnrollmentsCount?: number;
  unassignedOfferingsCount?: number;
}

export default function SubjectAnalyticsSummary({
  subjects,
  activeEnrollmentsCount = 0,
  unassignedOfferingsCount = 0
}: SubjectAnalyticsSummaryProps) {
  const activeSubjects = subjects.filter(s => s.is_active);
  const coreSubjects = activeSubjects.filter(s => !s.is_elective);
  const electives = activeSubjects.filter(s => s.is_elective);

  const categories = activeSubjects.reduce((acc, sub) => {
    const cat = sub.category || 'Other';
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const topCategory = Object.entries(categories).sort((a, b) => b[1] - a[1])[0] || ['None', 0];

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3 sm:p-5 flex flex-col justify-between min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider leading-tight">Active Subjects</p>
            <div className="mt-1 sm:mt-1.5 flex items-baseline gap-1.5 sm:gap-2">
              <span className="text-lg sm:text-2xl font-black text-[hsl(var(--text-primary))] tabular-nums">{activeSubjects.length}</span>
              <span className="text-[11px] sm:text-xs font-medium text-[hsl(var(--text-secondary))]">Total</span>
            </div>
          </div>
          <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-[hsl(var(--accent)/0.1)] shrink-0">
            <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[hsl(var(--accent))]" />
          </div>
        </div>
        <div className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-[hsl(var(--border)/0.6)] flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs font-semibold tabular-nums">
          <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap">
            <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" /> {coreSubjects.length} Core
          </span>
          <span className="text-violet-700 dark:text-violet-400 flex items-center gap-1 whitespace-nowrap">
            <Layers className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" /> {electives.length} Elective
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3 sm:p-5 flex flex-col justify-between min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider leading-tight">Top Category</p>
            <div className="mt-1 sm:mt-1.5 flex items-baseline gap-2 min-w-0">
              <span className="text-base sm:text-2xl font-black text-[hsl(var(--text-primary))] truncate" title={String(topCategory[0])}>
                {topCategory[0]}
              </span>
            </div>
          </div>
          <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-[hsl(var(--bg-tertiary))] shrink-0">
            <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[hsl(var(--text-secondary))]" />
          </div>
        </div>
        <p className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-[hsl(var(--border)/0.6)] text-[11px] sm:text-xs font-medium text-[hsl(var(--text-secondary))] tabular-nums truncate">
          {topCategory[1]} {topCategory[1] === 1 ? 'subject' : 'subjects'}
        </p>
      </div>

      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-3 sm:p-5 flex flex-col justify-between min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider leading-tight">Enrollments</p>
            <div className="mt-1 sm:mt-1.5 flex items-baseline gap-2">
              <span className="text-lg sm:text-2xl font-black text-[hsl(var(--text-primary))] tabular-nums">
                {activeEnrollmentsCount.toLocaleString()}
              </span>
            </div>
          </div>
          <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-[hsl(var(--bg-tertiary))] shrink-0">
            <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[hsl(var(--text-secondary))]" />
          </div>
        </div>
        <p className="mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-[hsl(var(--border)/0.6)] text-[11px] sm:text-xs font-medium text-[hsl(var(--text-secondary))] truncate">
          Active registrations
        </p>
      </div>

      <div
        className={`rounded-2xl border p-3 sm:p-5 flex flex-col justify-between min-w-0 ${
          unassignedOfferingsCount > 0
            ? 'border-amber-500/35 bg-amber-500/5'
            : 'border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider leading-tight">Allocation</p>
            <div className="mt-1 sm:mt-1.5 flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
              <span
                className={`text-lg sm:text-2xl font-black tabular-nums ${
                  unassignedOfferingsCount > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {unassignedOfferingsCount}
              </span>
              <span className="text-[11px] sm:text-xs font-medium text-[hsl(var(--text-secondary))]">Unassigned</span>
            </div>
          </div>
          <div
            className={`p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl shrink-0 ${
              unassignedOfferingsCount > 0 ? 'bg-amber-500/15' : 'bg-emerald-500/15'
            }`}
          >
            {unassignedOfferingsCount > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 dark:text-amber-400" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 dark:text-emerald-400" />
            )}
          </div>
        </div>
        <p
          className={`mt-2.5 sm:mt-3 pt-2 sm:pt-2.5 border-t border-[hsl(var(--border)/0.6)] text-[11px] sm:text-xs font-medium flex items-center gap-1 ${
            unassignedOfferingsCount > 0
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {unassignedOfferingsCount > 0 ? (
            <>
              <AlertTriangle className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="truncate">Need teachers</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="truncate">All assigned</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
