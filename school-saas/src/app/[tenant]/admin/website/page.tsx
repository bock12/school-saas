import { requireSchoolAdmin } from '@/lib/auth/guards';
import { getGoogleMapsApiKey } from '@/lib/google-maps-config';
import {
  getSchoolCmsApplicantsAction,
  getSchoolCmsCalendarEventsAction,
  getSchoolInquiriesAction,
  getSchoolWebsiteCmsAction,
} from '@/app/actions/school-website-cms';
import { getDefaultSchoolWebsiteConfig } from '@/lib/types/school-website-cms';
import { WebsiteCmsClient } from './_components/website-cms-client';

export const dynamic = 'force-dynamic';

export default async function SchoolWebsiteCmsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tenant } = await params;
  const resolvedSearch = await searchParams;
  const { user, profile, school } = await requireSchoolAdmin(tenant);

  const [cmsResult, inquiriesResult, applicantsResult, calendarResult] =
    await Promise.all([
      getSchoolWebsiteCmsAction(tenant),
      getSchoolInquiriesAction(tenant),
      getSchoolCmsApplicantsAction(tenant),
      getSchoolCmsCalendarEventsAction(tenant),
    ]);

  const fallbackConfig = getDefaultSchoolWebsiteConfig({
    name: school.name,
    slug: tenant,
    city: null,
    country: null,
    address: null,
    contact_email: null,
    contact_phone: null,
  });

  const adminName =
    profile.full_name?.trim() || user.email?.split('@')[0] || 'Administrator';
  const adminRole =
    profile.role === 'super_admin'
      ? 'Super Administrator'
      : profile.role === 'org_admin'
      ? 'Organization Admin'
      : 'Administrator';

  return (
    <WebsiteCmsClient
      tenantSlug={tenant}
      schoolName={school.name}
      schoolLogoUrl={school.logo_url ?? null}
      adminName={adminName}
      adminRole={adminRole}
      initialConfig={cmsResult.data ?? fallbackConfig}
      initialInquiries={inquiriesResult.data ?? []}
      initialApplicants={applicantsResult.data ?? []}
      initialCalendarEvents={calendarResult.data ?? []}
      mapsApiKey={getGoogleMapsApiKey()}
      initialTab={resolvedSearch.tab}
    />
  );
}
