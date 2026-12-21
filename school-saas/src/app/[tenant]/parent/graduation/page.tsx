import { getPortalGraduationStatus } from '@/lib/actions/portal-lifecycle';
import { PortalGraduationStatusView } from '@/components/portal/graduation-status-view';

export default async function ParentGraduationPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const res = await getPortalGraduationStatus(tenant, 'parent');

  return (
    <PortalGraduationStatusView
      tenantSlug={tenant}
      portalRole="parent"
      records={res.data}
      error={res.success ? undefined : res.error}
    />
  );
}
