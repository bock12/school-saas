import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, ChevronRight, LogIn, MapPin, Sparkles } from 'lucide-react';
import {
  getPublicSchoolCalendarHighlights,
  getPublicSchoolWebsiteConfig,
  getPublicTenant,
  getPublicTenantChildren,
} from '@/lib/public-tenant';
import { PublicSiteShell } from '@/components/public-site/public-site-shell';
import { SchoolWebsiteHomepage } from '@/components/school-site/SchoolWebsiteHomepage';
import { tenantPath } from '@/lib/tenant-url';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string }>;
}): Promise<Metadata> {
  const tenant = await getPublicTenant((await params).tenant);
  if (!tenant) return {};
  const websiteConfig = await getPublicSchoolWebsiteConfig(tenant.id);
  const seo = websiteConfig?.seo?.pages?.find((p) => p.slug === '/');
  return {
    title: seo?.metaTitle || `${tenant.name}`,
    description: seo?.metaDescription || undefined,
    keywords: seo?.focusKeywords
      ? seo.focusKeywords.split(',').map((k) => k.trim()).filter(Boolean)
      : undefined,
  };
}

export default async function PublicTenantLanding({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const tenant = await getPublicTenant((await params).tenant);
  if (!tenant) return notFound();

  const isOrganization = tenant.type === 'organization';
  if (!isOrganization) {
    const [calendarEvents, websiteConfig] = await Promise.all([
      getPublicSchoolCalendarHighlights(tenant.id),
      getPublicSchoolWebsiteConfig(tenant.id),
    ]);
    return (
      <SchoolWebsiteHomepage
        tenant={tenant}
        calendarEvents={calendarEvents}
        websiteConfig={websiteConfig}
      />
    );
  }

  const accent = tenant.primary_color || '#6366f1';
  const children = await getPublicTenantChildren(tenant.id);
  const location = [tenant.city, tenant.country].filter(Boolean).join(', ');

  return (
    <PublicSiteShell tenant={tenant}>
      <main>
        <section className="relative overflow-hidden border-b border-[hsl(var(--border))]">
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(ellipse 75% 70% at 60% -10%, ${accent}28, transparent 70%)`,
            }}
          />
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div
                className="mb-6 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-black uppercase tracking-wider"
                style={{
                  color: accent,
                  background: `${accent}12`,
                  borderColor: `${accent}35`,
                }}
              >
                <Sparkles className="h-3.5 w-3.5" /> Educational organization
              </div>
              <h1 className="max-w-3xl text-4xl font-black tracking-tight sm:text-6xl">
                Welcome to {tenant.name}
              </h1>
              <p className="mt-6 max-w-2xl text-base leading-relaxed text-[hsl(var(--text-secondary))] sm:text-lg">
                Explore {tenant.name}&apos;s family of schools and campuses, united
                by a shared commitment to excellent learning and thriving communities.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  href={tenantPath(tenant.slug, '/about')}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-6 py-3.5 text-sm font-bold hover:bg-[hsl(var(--bg-tertiary))]"
                >
                  Explore our organization <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              {location && (
                <p className="mt-6 flex items-center gap-2 text-xs text-[hsl(var(--text-tertiary))]">
                  <MapPin className="h-3.5 w-3.5" style={{ color: accent }} />{' '}
                  {location}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="bg-[hsl(var(--bg-secondary))] py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p
                  className="text-xs font-black uppercase tracking-wider"
                  style={{ color: accent }}
                >
                  One organization, many opportunities
                </p>
                <h2 className="mt-2 text-3xl font-black">
                  Our schools &amp; campuses
                </h2>
                <p className="mt-2 text-sm text-[hsl(var(--text-secondary))]">
                  Choose a campus to view its dedicated website, admissions
                  information, and portal.
                </p>
              </div>
              <span className="self-start rounded-full border border-[hsl(var(--border))] px-3 py-1.5 text-xs font-bold text-[hsl(var(--text-secondary))]">
                {children.length} {children.length === 1 ? 'campus' : 'campuses'}
              </span>
            </div>
            {children.length ? (
              <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {children.map((child) => (
                  <div
                    key={child.id}
                    className="glass-card flex flex-col rounded-2xl border border-[hsl(var(--border))] p-5"
                  >
                    <div className="flex items-center gap-3">
                      {child.logo_url ? (
                        <img
                          src={child.logo_url}
                          alt=""
                          className="h-12 w-12 rounded-xl object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-12 w-12 items-center justify-center rounded-xl text-sm font-black text-white"
                          style={{ background: child.primary_color || accent }}
                        >
                          {child.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-black">
                          {child.name}
                        </h3>
                        <p className="text-[10px] uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                          {child.type === 'campus' ? 'Campus' : 'Member school'}
                        </p>
                      </div>
                    </div>
                    <p className="mt-5 flex-1 text-xs text-[hsl(var(--text-secondary))]">
                      {[child.city, child.country].filter(Boolean).join(', ') ||
                        'Explore this member institution and its opportunities.'}
                    </p>
                    <Link
                      href={tenantPath(tenant.slug, `/campuses/${child.slug}`)}
                      className="mt-5 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black text-white"
                      style={{ background: child.primary_color || accent }}
                    >
                      Visit campus website{' '}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-10 rounded-2xl border border-dashed border-[hsl(var(--border))] p-10 text-center text-sm text-[hsl(var(--text-secondary))]">
                Campuses will appear here once they are added by the organization
                administrator.
              </div>
            )}
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20">
          <div
            className="flex flex-col justify-between gap-6 rounded-3xl border border-[hsl(var(--border))] p-8 sm:flex-row sm:items-center sm:p-10"
            style={{
              background: `linear-gradient(135deg, ${accent}12, transparent)`,
            }}
          >
            <div>
              <p
                className="text-xs font-black uppercase tracking-wider"
                style={{ color: accent }}
              >
                Ready to connect?
              </p>
              <h2 className="mt-2 text-2xl font-black">
                Find the information you need
              </h2>
              <p className="mt-2 text-sm text-[hsl(var(--text-secondary))]">
                Explore the website or access the secure portal for your school
                community.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link
                href={tenantPath(tenant.slug, '/news')}
                className="flex items-center justify-center gap-2 rounded-xl border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-bold hover:bg-[hsl(var(--bg-tertiary))]"
              >
                News &amp; events <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href={tenantPath(tenant.slug, '/login')}
                className="flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black text-white"
                style={{ background: accent }}
              >
                <LogIn className="h-3.5 w-3.5" /> Portal login
              </Link>
            </div>
          </div>
        </section>
      </main>
    </PublicSiteShell>
  );
}
