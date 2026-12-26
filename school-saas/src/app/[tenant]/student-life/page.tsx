import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Trophy, Users } from 'lucide-react';
import {
  getPublicSchoolCalendarHighlights,
  getPublicSchoolWebsiteConfig,
  getPublicTenant,
} from '@/lib/public-tenant';
import { PublicSiteShell } from '@/components/public-site/public-site-shell';
import { SchoolStudentLifePage } from '@/components/school-site/SchoolStudentLifePage';
import { tenantPath } from '@/lib/tenant-url';

export const dynamic = 'force-dynamic';

export default async function PublicStudentLifePage({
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
      <SchoolStudentLifePage
        tenant={tenant}
        calendarEvents={calendarEvents}
        websiteConfig={websiteConfig}
      />
    );
  }

  const accent = tenant.primary_color || '#6366f1';
  return (
    <PublicSiteShell tenant={tenant} current="/student-life">
      <main>
        <section
          className="border-b border-[hsl(var(--border))]"
          style={{
            background: `linear-gradient(135deg, ${accent}18, transparent 60%)`,
          }}
        >
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28">
            <p
              className="text-xs font-black uppercase tracking-wider"
              style={{ color: accent }}
            >
              Student Life at {tenant.name}
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-tight sm:text-6xl">
              Clubs, athletics, and leadership across every campus.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-[hsl(var(--text-secondary))]">
              Co-curricular programs help students discover talents, build
              friendships, and serve their communities with purpose.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={tenantPath(tenant.slug, '/news')}
                className="inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-black text-white"
                style={{ background: accent }}
              >
                <Trophy className="h-4 w-4" />
                Campus Highlights
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={tenantPath(tenant.slug, '/about')}
                className="inline-flex items-center gap-2 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-6 py-3.5 text-sm font-bold"
              >
                <Users className="h-4 w-4" />
                Our Community
              </Link>
            </div>
          </div>
        </section>
      </main>
    </PublicSiteShell>
  );
}
