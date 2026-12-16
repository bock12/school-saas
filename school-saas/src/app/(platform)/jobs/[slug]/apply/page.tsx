/**
 * Job Vacancy Application Page
 * Server component that renders the application form via the client component
 */

import { notFound } from 'next/navigation';
import { getVacancyBySlug } from '@/lib/actions/vacancies';
import { VacancyDetailClient } from '../components/vacancy-detail-client';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<any> {
  const { slug } = await params;
  const vacancy = await getVacancyBySlug(slug);

  if (!vacancy) return null;

  return {
    title: `Apply for ${vacancy.title}`,
    description: `Apply for ${vacancy.title} at ${vacancy.tenant?.name}. Submit your application online.`,
  };
}

export default async function VacancyApplyPage({ params }: { params: Promise<{ slug: string }> }): Promise<React.ReactElement> {
  const { slug } = await params;

  const vacancy = await getVacancyBySlug(slug);

  if (!vacancy) {
    notFound();
  }

  return <VacancyDetailClient vacancy={vacancy} />;
}