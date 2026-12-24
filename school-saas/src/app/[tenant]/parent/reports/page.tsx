import { redirect } from 'next/navigation';

export default async function ParentReportsRedirectPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  redirect(`/${tenant}/parent?tab=academics`);
}
