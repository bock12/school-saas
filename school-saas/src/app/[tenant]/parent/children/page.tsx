import { redirect } from 'next/navigation';

export default async function ParentChildrenRedirectPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  redirect(`/${tenant}/parent?tab=dashboard`);
}
