/**
 * Vacancy Detail Page - Server Component
 * Displays single vacancy details and application metrics
 */

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSchoolAdmin } from '@/lib/auth/guards';
import { getVacancyById, getAdminVacancies } from '@/lib/actions/vacancies';
import { HCMHeader } from '../../_components/hcm-header';
import type { JobVacancy } from '@/lib/types/vacancy';

export const dynamic = 'force-dynamic';

export default async function VacancyDetailPage({
  params
}: {
  params: Promise<{ tenant: string; id: string }>
}) {
  const { tenant, id } = await params;

  if (!tenant || !id) {
    return null;
  }

  const { school } = await requireSchoolAdmin(tenant);

  // Fetch vacancy details
  const vacancy = await getVacancyById(id);

  if (!vacancy || vacancy.tenant_id !== school.id) {
    notFound();
  }

  // Fetch other vacancies for related jobs section
  const { vacancies: otherVacancies } = await getAdminVacancies({
    tenantId: school.id,
    status: 'published',
    limit: 3
  });

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      <HCMHeader
        title={vacancy.title}
        subtitle={vacancy.description || 'Job opening details and applicant management'}
        badge={vacancy.status === 'published' ? 'Active' : vacancy.status}
        actionButton={
          <div className="flex items-center gap-2">
            <Link
              href={`/${tenant}/admin/staff/applicants?vacancy=${vacancy.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold transition-all"
            >
              Review Applicants ({vacancy._count?.applications ?? 0})
            </Link>
          </div>
        }
      />

      {/* Vacancy Content */}
      <VacancyContent
        vacancy={vacancy}
        tenant={tenant}
        relatedVacancies={otherVacancies}
      />
    </div>
  );
}

function VacancyContent({
  vacancy,
  tenant,
  relatedVacancies
}: {
  vacancy: JobVacancy;
  tenant: string;
  relatedVacancies: JobVacancy[];
}) {
  const applicantCount = vacancy._count?.applications ?? 0;
  const postedDate = vacancy.published_at
    ? new Date(vacancy.published_at).toLocaleDateString()
    : new Date(vacancy.created_at).toLocaleDateString();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Main Content */}
      <div className="lg:col-span-2 space-y-6">
        {/* Overview Section */}
        <section className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))]">
          <h3 className="text-lg font-black text-[hsl(var(--text-primary))] mb-4">
            Overview
          </h3>
          <div className="prose prose-sm max-w-none text-[hsl(var(--text-secondary))]">
            <p>{vacancy.description || 'No description available'}</p>
          </div>
        </section>

        {/* Requirements Section */}
        {vacancy.requirements && (
          <section className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))]">
            <h3 className="text-lg font-black text-[hsl(var(--text-primary))] mb-3">
              Requirements
            </h3>
            <p className="text-[hsl(var(--text-secondary))] whitespace-pre-line">
              {vacancy.requirements}
            </p>
          </section>
        )}

        {/* Responsibilities Section */}
        {vacancy.responsibilities && (
          <section className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))]">
            <h3 className="text-lg font-black text-[hsl(var(--text-primary))] mb-3">
              Responsibilities
            </h3>
            <p className="text-[hsl(var(--text-secondary))] whitespace-pre-line">
              {vacancy.responsibilities}
            </p>
          </section>
        )}

        {/* Qualifications Section */}
        {vacancy.qualifications && (
          <section className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))]">
            <h3 className="text-lg font-black text-[hsl(var(--text-primary))] mb-3">
              Qualifications
            </h3>
            <p className="text-[hsl(var(--text-secondary))] whitespace-pre-line">
              {vacancy.qualifications}
            </p>
          </section>
        )}
      </div>

      {/* Sidebar */}
      <div className="space-y-6">
        {/* Stats Card */}
        <section className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))]">
          <h3 className="text-lg font-bold text-[hsl(var(--text-primary))] mb-4">
            Application Pipeline
          </h3>
          <div className="space-y-3">
            <StatRow label="Total Applicants" value={applicantCount} />
            <StatRow label="Posted" value={postedDate} />
            {vacancy.application_deadline && (
              <StatRow
                label="Application Deadline"
                value={new Date(vacancy.application_deadline).toLocaleDateString()}
              />
            )}
            {vacancy.location && (
              <StatRow label="Location" value={vacancy.location} />
            )}
          </div>
        </section>

        {/* Status Card */}
        <section className="glass-card p-6 rounded-2xl border border-[hsl(var(--border))]">
          <h3 className="text-lg font-bold text-[hsl(var(--text-primary))] mb-3">
            Status
          </h3>
          <div className="space-y-2">
            {vacancy.employment_type && (
              <div className="flex justify-between text-sm">
                <span className="text-[hsl(var(--text-tertiary))]">Employment Type</span>
                <span className="text-[hsl(var(--text-primary))] font-medium">
                  {vacancy.employment_type.replace('_', ' ')}
                </span>
              </div>
            )}
            {vacancy.salary_range_min && (
              <div className="flex justify-between text-sm">
                <span className="text-[hsl(var(--text-tertiary))]">Salary Range</span>
                <span className="text-[hsl(var(--text-primary))] font-medium">
                  {vacancy.salary_period === 'monthly'
                    ? `$${vacancy.salary_range_min.toLocaleString()} - $${vacancy.salary_range_max?.toLocaleString()}/mo`
                    : `$${vacancy.salary_range_min.toLocaleString()} - $${vacancy.salary_range_max?.toLocaleString()}/yr`}
                </span>
              </div>
            )}
            {vacancy.is_remote !== null && (
              <div className="flex justify-between text-sm">
                <span className="text-[hsl(var(--text-tertiary))]">Remote Work</span>
                <span className={`font-medium ${vacancy.is_remote ? 'text-emerald-400' : 'text-[hsl(var(--text-secondary))]'}`}>
                  {vacancy.is_remote ? 'Yes' : 'No'}
                </span>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function StatRow({
  label,
  value
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-[hsl(var(--text-tertiary))]">{label}</span>
      <span className="text-[hsl(var(--text-primary))] font-medium">{value}</span>
    </div>
  );
}