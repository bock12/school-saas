/**
 * Vacancy Applications Page - Server Component
 * Displays applications for a specific vacancy
 */

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSchoolAdmin } from '@/lib/auth/guards';
import { getVacancyById } from '@/lib/actions/vacancies';
import { getApplicationsForVacancy } from '@/lib/actions/applications';
import { HCMHeader } from '../../../_components/hcm-header';
import { ApplicantsTableClient, StatusFilter } from '../../../_components/applicants-table-client';
import type { ApplicationStatus } from '@/lib/types/application';

export const dynamic = 'force-dynamic';

export default async function VacancyApplicationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string; id: string }>;
  searchParams?: Promise<{ status?: string; search?: string }>;
}) {
  const { tenant, id } = await params;
  const sp = searchParams ? await searchParams : {};

  if (!tenant || !id) {
    return null;
  }

  const { school } = await requireSchoolAdmin(tenant);

  // Fetch vacancy details
  const vacancy = await getVacancyById(id);

  if (!vacancy || vacancy.tenant_id !== school.id) {
    notFound();
  }

  // Fetch applications for this vacancy
  const { applications, count: totalCount } = await getApplicationsForVacancy(id, {
    tenantId: school.id,
    status: sp.status as ApplicationStatus | undefined,
    search: sp.search,
    limit: 100,
  });

  // Calculate status counts for display
  const statusCounts = applications.reduce((acc, app) => {
    acc[app.status] = (acc[app.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      {/* Shared Responsive HCM Header */}
      <HCMHeader
        title={`${vacancy.title} - Applications`}
        subtitle={`Review ${totalCount} applications for this position`}
        badge={`${totalCount} Total Applicants`}
        actionButton={
          <div className="flex items-center gap-2">
            <Link
              href={`/${tenant}/admin/staff/recruitment/${id}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-bold transition-colors"
            >
              ← Vacancy Details
            </Link>
          </div>
        }
      />

      {/* Status filter pills */}
      <StatusFilter
        tenant={tenant}
        currentStatus={sp.status}
        totalByStatus={statusCounts}
        pathSuffix={`recruitment/${id}/applications`}
      />

      {/* Table - passes data and action server to client */}
      <ApplicantsTableClient
        tenant={tenant}
        applications={applications}
        totalCount={totalCount}
        vacancyId={id}
        currentStatus={sp.status}
      />
    </div>
  );
}
