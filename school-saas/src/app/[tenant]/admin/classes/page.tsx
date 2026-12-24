import { redirect } from 'next/navigation';
import { requireTenantRole } from '@/lib/auth/guards';

export default async function LegacyClassesRedirectPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  await requireTenantRole(tenant, ['school_admin']);
  redirect(`/${tenant}/admin/academics/classes`);
}
