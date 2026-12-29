import { StaffIdCardsClient } from './_components/staff-id-cards-client';

export default async function StaffIdCardsPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  return <StaffIdCardsClient tenantSlug={tenant} />;
}
