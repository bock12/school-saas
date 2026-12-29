import { redirect } from 'next/navigation';

export default async function LegacyAttendanceKioskRedirectPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  redirect(`/${tenant}/admin/security/checkin`);
}
