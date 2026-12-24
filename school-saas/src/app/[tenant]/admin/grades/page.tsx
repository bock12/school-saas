import { redirect } from 'next/navigation';
import { requireTenantRole } from '@/lib/auth/guards';

export default async function LegacyGradesRedirectPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  await requireTenantRole(tenant, ['school_admin', 'exam_officer', 'teacher']);
  redirect(`/${tenant}/admin/academics/examinations/marks`);
}
