import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Mail, MapPin, Phone } from 'lucide-react';
import {
  getPublicSchoolCalendarHighlights,
  getPublicSchoolWebsiteConfig,
  getPublicTenant,
} from '@/lib/public-tenant';
import { PublicSiteShell } from '@/components/public-site/public-site-shell';
import { SchoolContactPage } from '@/components/school-site/SchoolContactPage';
import { getGoogleMapsApiKey } from '@/lib/google-maps-config';
import { tenantPath } from '@/lib/tenant-url';

export const dynamic = 'force-dynamic';

export default async function PublicContactPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const tenant = await getPublicTenant((await params).tenant);
  if (!tenant) return notFound();

  if (tenant.type !== 'organization') {
    const [calendarEvents, websiteConfig] = await Promise.all([
      getPublicSchoolCalendarHighlights(tenant.id),
      getPublicSchoolWebsiteConfig(tenant.id),
    ]);
    return (
      <SchoolContactPage
        tenant={tenant}
        calendarEvents={calendarEvents}
        websiteConfig={websiteConfig}
        mapsApiKey={getGoogleMapsApiKey()}
      />
    );
  }

  const accent = tenant.primary_color || '#6366f1';
  const address = [tenant.address, tenant.city, tenant.country]
    .filter(Boolean)
    .join(', ');
  return (
    <PublicSiteShell tenant={tenant} current="/contact">
      <main>
        <section
          className="border-b border-[hsl(var(--border))]"
          style={{
            background: `radial-gradient(ellipse at 20% 0%, ${accent}22, transparent 65%)`,
          }}
        >
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24">
            <p
              className="text-xs font-black uppercase tracking-wider"
              style={{ color: accent }}
            >
              We are here to help
            </p>
            <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-6xl">
              Contact {tenant.name}
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-[hsl(var(--text-secondary))]">
              Whether you are exploring admissions, need support, or want to
              connect with our team, we would love to hear from you.
            </p>
          </div>
        </section>
        <section className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="space-y-4">
            <h2 className="text-2xl font-black">School office</h2>
            <p className="text-sm leading-relaxed text-[hsl(var(--text-secondary))]">
              Our team can help with admissions, campus visits, general
              enquiries, and directing you to the right department.
            </p>
            <div className="grid gap-3 pt-3">
              {tenant.contact_email && (
                <a
                  href={`mailto:${tenant.contact_email}`}
                  className="glass-card flex items-center gap-3 rounded-xl border border-[hsl(var(--border))] p-4 text-sm hover:border-[hsl(var(--accent)/0.4)]"
                >
                  <Mail className="h-5 w-5" style={{ color: accent }} />
                  {tenant.contact_email}
                </a>
              )}
              {tenant.contact_phone && (
                <a
                  href={`tel:${tenant.contact_phone}`}
                  className="glass-card flex items-center gap-3 rounded-xl border border-[hsl(var(--border))] p-4 text-sm hover:border-[hsl(var(--accent)/0.4)]"
                >
                  <Phone className="h-5 w-5" style={{ color: accent }} />
                  {tenant.contact_phone}
                </a>
              )}
              <div className="glass-card flex items-start gap-3 rounded-xl border border-[hsl(var(--border))] p-4 text-sm">
                <MapPin
                  className="mt-0.5 h-5 w-5 shrink-0"
                  style={{ color: accent }}
                />
                {address || 'Campus address available from the school office'}
              </div>
            </div>
          </div>
          <div className="glass-card rounded-2xl border border-[hsl(var(--border))] p-6 sm:p-8">
            <h2 className="text-xl font-black">Choose your next step</h2>
            <p className="mt-2 text-sm text-[hsl(var(--text-secondary))]">
              Use the option that best matches what you need.
            </p>
            <div className="mt-6 grid gap-3">
              <Link
                href={tenantPath(tenant.slug, '/apply')}
                className="flex items-center justify-between rounded-xl p-4 text-sm font-black text-white"
                style={{ background: accent }}
              >
                Apply for admission <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={tenantPath(tenant.slug, '/apply/status')}
                className="flex items-center justify-between rounded-xl border border-[hsl(var(--border))] p-4 text-sm font-bold hover:bg-[hsl(var(--bg-tertiary))]"
              >
                Track an application <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={tenantPath(tenant.slug, '/jobs')}
                className="flex items-center justify-between rounded-xl border border-[hsl(var(--border))] p-4 text-sm font-bold hover:bg-[hsl(var(--bg-tertiary))]"
              >
                View careers <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={tenantPath(tenant.slug, '/login')}
                className="flex items-center justify-between rounded-xl border border-[hsl(var(--border))] p-4 text-sm font-bold hover:bg-[hsl(var(--bg-tertiary))]"
              >
                Open portal login <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </PublicSiteShell>
  );
}
