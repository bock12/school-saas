/**
 * Applicants Page - Server Component
 * Displays job applications with filtering and review actions
 */

import Link from 'next/link';
import { requireSchoolAdmin } from '@/lib/auth/guards';
import { getAllApplications } from '@/lib/actions/applications';
import { HCMHeader } from '../_components/hcm-header';
import { ApplicantsTableClient, StatusFilter } from '../_components/applicants-table-client';
import type { ApplicationStatus } from '@/lib/types/application';

export const dynamic = 'force-dynamic';

export default async function ApplicantsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams?: Promise<{ vacancy?: string; status?: string; search?: string }>;
}) {
  const { tenant } = await params;
  const sp = searchParams ? await searchParams : {};

  if (!tenant) {
    return null;
  }

  const { school } = await requireSchoolAdmin(tenant);

  // Fetch applications server-side with optional filters
  const { applications, count: totalCount } = await getAllApplications(school.id, {
    vacancyId: sp.vacancy,
    status: sp.status as ApplicationStatus | undefined,
    search: sp.search,
    limit: 100,
  });

  // Calculate status counts for display
  const statusCounts = applications.reduce((acc, app) => {
    acc[app.status] = (acc[app.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  // Get vacancy title if filtered by vacancy
  const vacancyTitle = sp.vacancy
    ? applications.find(a => a.vacancy?.id === sp.vacancy)?.vacancy?.title
    : null;

  // Build base search params string for filter links
  const baseSearchParams = sp.vacancy ? `vacancy=${encodeURIComponent(sp.vacancy)}` : '';

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      {/* Shared Responsive HCM Header */}
      <HCMHeader
        title="Candidate Applicants"
        subtitle={sp.vacancy && vacancyTitle
          ? `Review applicants for: ${vacancyTitle}`
          : 'Review prospective applicants, track interview schedules, review portfolio submissions, and issue offers.'}
        badge={`${totalCount} Total Applicants`}
        actionButton={
          <div className="flex items-center gap-2">
            {sp.vacancy && (
              <Link
                href={`/${tenant}/admin/staff/recruitment`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-bold transition-colors"
              >
                ← All Vacancies
              </Link>
            )}
            <Link
              href={`/${tenant}/admin/staff/recruitment`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-bold transition-colors"
            >
              ← Back to HCM
            </Link>
          </div>
        }
      />

      {/* Status filter pills */}
      <StatusFilter
        tenant={tenant}
        currentStatus={sp.status}
        totalByStatus={statusCounts}
        pathSuffix="applicants"
        baseSearchParams={baseSearchParams}
      />

      {/* Table - passes data and action server to client */}
      <ApplicantsTableClient
        tenant={tenant}
        applications={applications}
        totalCount={totalCount}
        vacancyId={sp.vacancy}
        currentStatus={sp.status}
      />
    </div>
  );
}