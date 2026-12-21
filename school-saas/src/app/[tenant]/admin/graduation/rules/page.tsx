import { redirect } from 'next/navigation';

/**
 * Duplicate graduation rules route consolidated onto the canonical
 * /[tenant]/admin/academics/graduation-rules page.
 */
export default async function GraduationRulesRedirectPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  redirect(`/${tenant}/admin/academics/graduation-rules`);
}
