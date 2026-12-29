import { redirect } from 'next/navigation';

export default async function LegacyCardSecurityRedirectPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  redirect(`/${tenant}/admin/security?scope=student&tab=incidents`);
}
