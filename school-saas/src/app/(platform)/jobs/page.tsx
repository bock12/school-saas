/**
 * Job Vacancies Listing Page
 * Lists all published job vacancies across all schools
 */

import { getPublishedVacancies } from '@/lib/actions/vacancies';
import { VacancyCard } from '@/components/vacancy/vacancy-card';
import type { JobVacancy } from '@/lib/types/vacancy';

export const revalidate = 300;

export default async function JobsListPage(): Promise<React.ReactElement> {
  const vacancies = await getPublishedVacancies({
    status: 'published',
    limit: 50,
    order_by: 'published_at',
    order_direction: 'desc',
  });

  return (
    <div className="min-h-screen bg-[hsl(var(--bg-secondary))] py-12 px-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-3xl sm:text-4xl font-bold text-[hsl(var(--text-primary))] mb-4">
            Job Vacancies
          </h1>
          <p className="text-lg text-[hsl(var(--text-secondary))] max-w-2xl mx-auto">
            Discover teaching and staff opportunities at our accredited schools across Sierra Leone.
          </p>
        </header>

        {/* Job Listings */}
        <section aria-labelledby="jobs-heading">
          <h2 id="jobs-heading" className="sr-only">Available Positions</h2>

          {vacancies.length === 0 ? (
            <div className="glass-card p-12 text-center" style={{ '--border': 'hsl(var(--border))' }}>
              <svg className="mx-auto h-16 w-16" style={{ color: 'hsl(var(--text-tertiary))' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/>
              </svg>
              <h3 className="mt-4 text-lg font-medium" style={{ color: 'hsl(var(--text-primary))' }}>
                No Job Vacancies Available
              </h3>
              <p className="mt-2" style={{ color: 'hsl(var(--text-secondary))' }}>
                Check back soon for new opportunities, or visit individual school pages for specific openings.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {vacancies.map((vacancy) => (
                <article key={vacancy.id} role="listitem">
                  <VacancyCard vacancy={vacancy} variant="default" showTenant />
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}