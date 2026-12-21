import { getPortalGraduationStatus } from '@/lib/actions/portal-lifecycle';
import { PortalGraduationStatusView } from '@/components/portal/graduation-status-view';

export default async function StudentGraduationPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const res = await getPortalGraduationStatus(tenant, 'student');

  return (
    <PortalGraduationStatusView
      tenantSlug={tenant}
      portalRole="student"
      records={res.data}
      error={res.success ? undefined : res.error}
    />
  );
}
