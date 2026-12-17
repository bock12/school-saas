/**
 * School Public Jobs Page
 * Lists all open positions at this school for public applicants
 */

import { SchoolVacancyList } from '@/components/vacancy/school-vacancy-list';
import { getSchoolVacancies } from '@/lib/actions/vacancies';

export const dynamic = 'force-dynamic';

export default async function SchoolJobsPage({ params }: { params: Promise<{ tenant: string }> }): Promise<React.ReactElement> {
  const { tenant } = await params;

  const { vacancies, tenant: school } = await getSchoolVacancies(tenant, {
    show_on_school_page: true,
    limit: 50,
  });

  if (!school) {
    return (
      <div className="min-h-screen bg-[hsl(var(--bg-secondary))] flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">School Not Found</h1>
          <p className="text-[hsl(var(--text-secondary))]">The school you are looking for does not exist.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[hsl(var(--bg-secondary))] py-12 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-3xl sm:text-4xl font-bold text-[hsl(var(--text-primary))] mb-4">
            Careers at {school.name}
          </h1>
          <p className="text-lg text-[hsl(var(--text-secondary))] max-w-2xl mx-auto">
            Join our team and become part of an educational community committed to excellence in teaching and learning.
          </p>
        </header>

        {/* Job Listings */}
        <section aria-labelledby="jobs-heading">
          <h2 id="jobs-heading" className="sr-only">Available Positions</h2>
          <SchoolVacancyList
            vacancies={vacancies}
            tenantName={school.name}
            tenantSlug={school.slug}
          />
        </section>
      </div>
    </div>
  );
}