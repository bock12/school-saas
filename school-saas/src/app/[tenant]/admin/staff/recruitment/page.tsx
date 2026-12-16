/**
 * Recruitment & Job Openings - Server Component
 * Displays published job vacancies with filtering and application counts
 */

import Link from 'next/link';
import { Users, Calendar, Building } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { getAdminVacancies } from '@/lib/actions/vacancies';
import { HCMHeader } from '../_components/hcm-header';
import { VacancyGridClient } from './_components/vacancy-grid-client';
import type { JobVacancy } from '@/lib/types/vacancy';

export const revalidate = 300;

export default async function RecruitmentPage({
  params
}: {
  params: Promise<{ tenant: string }>
}) {
  const { tenant } = await params;

  if (!tenant) {
    return null;
  }

  const supabase = await createClient();
  const { data: tenantRecord } = await supabase
    .from('tenants')
    .select('id')
    .eq('slug', tenant)
    .maybeSingle();

  if (!tenantRecord) {
    return null;
  }

  // Fetch vacancies data server-side
  const { vacancies, count: totalVacancies } = await getAdminVacancies({
    tenantId: tenantRecord.id,
    status: 'published',
    limit: 50
  });

  // Calculate active vacancies count
  const activeCount = vacancies.filter(v => v.status === 'published').length;

  // Calculate total applicants across all vacancies
  const totalApplicants = vacancies.reduce((sum, v) => sum + (v._count?.applications ?? 0), 0);

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in pb-10">
      {/* Shared Responsive HCM Header */}
      <HCMHeader
        title="Recruitment & Job Openings"
        subtitle="Manage published job openings, candidate screening pipelines, interview stages, and onboarding offers."
        badge={`${activeCount} Active Vacancies`}
        actionButton={
          <div className="flex items-center gap-2">
            <Link
              href={`/${tenant}/admin/staff/applicants`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[hsl(var(--bg-secondary))] border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-xs font-bold transition-colors"
            >
              <Users className="w-4 h-4 text-[hsl(var(--accent))]" />
              <span>View Candidates ({totalApplicants})</span>
            </Link>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] hover:opacity-90 text-white text-xs font-bold shadow-md shadow-[hsl(var(--accent)/0.2)] transition-all"
            >
              <span className="font-bold">+</span>
              <span>Create Vacancy</span>
            </button>
          </div>
        }
      />

      {/* Stats Summary - Server Rendered */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
        <StatCard
          value={activeCount}
          label="Active Vacancies"
          icon={<Calendar className="w-5 h-5" />}
          color="indigo"
        />
        <StatCard
          value={totalApplicants}
          label="Total Applicants"
          icon={<Users className="w-5 h-5" />}
          color="emerald"
        />
        <StatCard
          value={totalVacancies}
          label="All Posts"
          icon={<Building className="w-5 h-5" />}
          color="blue"
        />
      </div>

      {/* Filter toolbar - passes vacancies to client for live filtering */}
      <VacancyGridClient
        vacancies={vacancies}
        tenant={tenant}
      />
    </div>
  );
}

function StatCard({
  value,
  label,
  icon,
  color
}: {
  value: number | string;
  label: string;
  icon: React.ReactNode;
  color: 'indigo' | 'emerald' | 'blue' | 'rose' | 'amber';
}) {
  const colorClasses = {
    indigo: 'text-indigo-400 bg-indigo-500/15 border-indigo-500/20',
    emerald: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/20',
    blue: 'text-blue-400 bg-blue-500/15 border-blue-500/20',
    rose: 'text-rose-400 bg-rose-500/15 border-rose-500/20',
    amber: 'text-amber-400 bg-amber-500/15 border-amber-500/20',
  };

  return (
    <div className="glass-card p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))]">
      <div className="flex items-center gap-4">
        <div className={`p-3 rounded-2xl border ${colorClasses[color]}`}>
          {icon}
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
            {label}
          </p>
          <p className="text-2xl sm:text-3xl font-black text-[hsl(var(--text-primary))] mt-1">
            {value}
          </p>
        </div>
      </div>
    </div>
  );
}
