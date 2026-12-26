import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Megaphone, PartyPopper } from 'lucide-react';
import {
  getPublicSchoolCalendarHighlights,
  getPublicSchoolWebsiteConfig,
  getPublicTenant,
} from '@/lib/public-tenant';
import { PublicSiteShell } from '@/components/public-site/public-site-shell';
import { SchoolNewsPage } from '@/components/school-site/SchoolNewsPage';
import { tenantPath } from '@/lib/tenant-url';

export const dynamic = 'force-dynamic';

export default async function PublicNewsPage({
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
      <SchoolNewsPage
        tenant={tenant}
        calendarEvents={calendarEvents}
        websiteConfig={websiteConfig}
      />
    );
  }

  const accent = tenant.primary_color || '#6366f1';
  const items = [
    {
      icon: Megaphone,
      tag: 'School update',
      title: 'Welcome to our school community',
      text: `Stay connected with the latest updates, announcements, and opportunities from ${tenant.name}.`,
    },
    {
      icon: CalendarDays,
      tag: 'Events',
      title: 'A full calendar of learning and community',
      text: 'From academic milestones to performances, sports, and family events, there is always something happening.',
    },
    {
      icon: PartyPopper,
      tag: 'Community',
      title: 'Celebrating learner achievement',
      text: 'We celebrate progress in every form and recognize the effort, creativity, and character of our learners.',
    },
  ];
  return (
    <PublicSiteShell tenant={tenant} current="/news">
      <main>
        <section
          className="border-b border-[hsl(var(--border))]"
          style={{
            background: `linear-gradient(135deg, ${accent}18, transparent 60%)`,
          }}
        >
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24">
            <p
              className="text-xs font-black uppercase tracking-wider"
              style={{ color: accent }}
            >
              Stay connected
            </p>
            <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-6xl">
              News &amp; events
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-[hsl(var(--text-secondary))]">
              The latest stories, announcements, and moments from {tenant.name}.
            </p>
          </div>
        </section>
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="grid gap-5 md:grid-cols-3">
            {items.map(({ icon: Icon, tag, title, text }) => (
              <article
                key={title}
                className="glass-card flex flex-col rounded-2xl border border-[hsl(var(--border))] p-6"
              >
                <Icon className="mb-8 h-6 w-6" style={{ color: accent }} />
                <p
                  className="text-[10px] font-black uppercase tracking-wider"
                  style={{ color: accent }}
                >
                  {tag}
                </p>
                <h2 className="mt-3 text-lg font-black">{title}</h2>
                <p className="mt-3 flex-1 text-sm leading-relaxed text-[hsl(var(--text-secondary))]">
                  {text}
                </p>
                <Link
                  href={tenantPath(tenant.slug, '/contact')}
                  className="mt-6 flex items-center gap-1 text-xs font-black"
                  style={{ color: accent }}
                >
                  Contact the school <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </article>
            ))}
          </div>
        </section>
        <section className="border-y border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
          <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <h2 className="text-xl font-black">
                Looking for practical information?
              </h2>
              <p className="mt-1 text-sm text-[hsl(var(--text-secondary))]">
                Admissions, careers, and portal access are all available online.
              </p>
            </div>
            <Link
              href={tenantPath(tenant.slug, '/contact')}
              className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black text-white"
              style={{ background: accent }}
            >
              Get in touch <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      </main>
    </PublicSiteShell>
  );
}
