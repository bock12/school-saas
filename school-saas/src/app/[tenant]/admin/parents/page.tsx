import { requireSchoolAdmin } from '@/lib/auth/guards';
import { getParentsDashboardSummary } from '@/lib/actions/parents';
import { ParentsDashboardClient } from './parents-dashboard-client';

export default async function ParentsDashboardPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  await requireSchoolAdmin(tenant);

  const summaryRes = await getParentsDashboardSummary(tenant);

  return <ParentsDashboardClient summary={summaryRes.data} tenant={tenant} />;
}
