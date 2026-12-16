/**
 * Job Vacancy Detail Page
 * Server component that fetches vacancy data and renders the detail view
 */

import { notFound } from 'next/navigation';
import { getVacancyBySlug } from '@/lib/actions/vacancies';
import { VacancyDetailClient } from './components/vacancy-detail-client';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<any> {
  const { slug } = await params;
  const vacancy = await getVacancyBySlug(slug);

  if (!vacancy) return null;

  return {
    title: vacancy.title,
    description: vacancy.meta_description || `${vacancy.title} at ${vacancy.tenant?.name}. Apply now!`,
    openGraph: {
      title: vacancy.title,
      description: vacancy.meta_description,
      images: vacancy.tenant?.logo_url ? [vacancy.tenant.logo_url] : undefined,
    },
  };
}

export default async function VacancyDetailPage({ params }: { params: Promise<{ slug: string }> }): Promise<React.ReactElement> {
  const { slug } = await params;

  const vacancy = await getVacancyBySlug(slug);

  if (!vacancy) {
    notFound();
  }

  return <VacancyDetailClient vacancy={vacancy} />;
}