import { notFound } from 'next/navigation';
import { Award, Heart, Users } from 'lucide-react';
import {
  getPublicSchoolCalendarHighlights,
  getPublicSchoolWebsiteConfig,
  getPublicTenant,
} from '@/lib/public-tenant';
import { PublicSiteShell } from '@/components/public-site/public-site-shell';
import { SchoolAboutPage } from '@/components/school-site/SchoolAboutPage';

export const dynamic = 'force-dynamic';

export default async function PublicAboutPage({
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
      <SchoolAboutPage
        tenant={tenant}
        calendarEvents={calendarEvents}
        websiteConfig={websiteConfig}
      />
    );
  }

  const accent = tenant.primary_color || '#6366f1';
  return (
    <PublicSiteShell tenant={tenant} current="/about">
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
              About {tenant.name}
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-tight sm:text-6xl">
              A place to learn, belong, and become.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-[hsl(var(--text-secondary))]">
              We create a safe, ambitious, and inclusive environment where every
              learner is supported to discover their strengths and make a
              meaningful contribution.
            </p>
          </div>
        </section>
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="grid gap-5 md:grid-cols-3">
            {[
              [
                Award,
                'Our vision',
                'To inspire confident, capable learners ready to shape a better future.',
              ],
              [
                Heart,
                'Our values',
                'Respect, integrity, curiosity, courage, and care guide everything we do.',
              ],
              [
                Users,
                'Our community',
                'Learners, families, educators, and partners working together for lasting impact.',
              ],
            ].map(([Icon, title, text]) => (
              <div
                key={String(title)}
                className="glass-card rounded-2xl border border-[hsl(var(--border))] p-6"
              >
                <Icon className="mb-5 h-6 w-6" style={{ color: accent }} />
                <h2 className="text-lg font-black">{title as string}</h2>
                <p className="mt-3 text-sm leading-relaxed text-[hsl(var(--text-secondary))]">
                  {text as string}
                </p>
              </div>
            ))}
          </div>
        </section>
        <section className="border-y border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 md:items-center">
            <div>
              <p
                className="text-xs font-black uppercase tracking-wider"
                style={{ color: accent }}
              >
                Our promise
              </p>
              <h2 className="mt-3 text-3xl font-black">
                Every learner seen. Every future supported.
              </h2>
            </div>
            <p className="text-sm leading-7 text-[hsl(var(--text-secondary))]">
              Our educators combine strong teaching with pastoral care, helping
              learners build the knowledge, confidence, and character they need
              for the next stage of their lives.
            </p>
          </div>
        </section>
      </main>
    </PublicSiteShell>
  );
}

