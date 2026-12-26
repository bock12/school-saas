import { notFound } from 'next/navigation';
import { BookOpen, FlaskConical, Globe2, Trophy } from 'lucide-react';
import {
  getPublicAcademicOverview,
  getPublicSchoolCalendarHighlights,
  getPublicSchoolWebsiteConfig,
  getPublicTenant,
} from '@/lib/public-tenant';
import { PublicSiteShell } from '@/components/public-site/public-site-shell';
import { SchoolAcademicsPage } from '@/components/school-site/SchoolAcademicsPage';

export const dynamic = 'force-dynamic';

export default async function PublicAcademicsPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const tenant = await getPublicTenant((await params).tenant);
  if (!tenant) return notFound();

  if (tenant.type !== 'organization') {
    const [calendarEvents, departments, websiteConfig] = await Promise.all([
      getPublicSchoolCalendarHighlights(tenant.id),
      getPublicAcademicOverview(tenant.id),
      getPublicSchoolWebsiteConfig(tenant.id),
    ]);
    return (
      <SchoolAcademicsPage
        tenant={tenant}
        calendarEvents={calendarEvents}
        departments={departments}
        websiteConfig={websiteConfig}
      />
    );
  }

  const accent = tenant.primary_color || '#6366f1';
  const pillars = [
    [
      BookOpen,
      'Strong foundations',
      'A broad, carefully sequenced curriculum that builds knowledge and confident independent learning.',
    ],
    [
      FlaskConical,
      'Learning by doing',
      'Practical investigation, technology, creative work, and real-world problem solving.',
    ],
    [
      Globe2,
      'Future-ready skills',
      'Communication, collaboration, digital fluency, and the perspective to thrive in a changing world.',
    ],
    [
      Trophy,
      'Beyond the classroom',
      'Sport, arts, leadership, clubs, and service that develop the whole person.',
    ],
  ] as const;

  return (
    <PublicSiteShell tenant={tenant} current="/academics">
      <main>
        <section
          className="border-b border-[hsl(var(--border))]"
          style={{
            background: `radial-gradient(ellipse at 70% 0%, ${accent}24, transparent 60%)`,
          }}
        >
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28">
            <p
              className="text-xs font-black uppercase tracking-wider"
              style={{ color: accent }}
            >
              Learning at {tenant.name}
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black tracking-tight sm:text-6xl">
              Curious minds. High expectations. Real opportunity.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-[hsl(var(--text-secondary))]">
              Our academic experience combines rigorous teaching, thoughtful
              support, and opportunities for learners to apply what they know.
            </p>
          </div>
        </section>
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="grid gap-5 sm:grid-cols-2">
            {pillars.map(([Icon, title, text]) => (
              <div
                key={title}
                className="glass-card rounded-2xl border border-[hsl(var(--border))] p-6"
              >
                <Icon className="mb-5 h-6 w-6" style={{ color: accent }} />
                <h2 className="text-lg font-black">{title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-[hsl(var(--text-secondary))]">
                  {text}
                </p>
              </div>
            ))}
          </div>
        </section>
        <section className="border-y border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
            <h2 className="text-2xl font-black">
              Find the right path for your learner
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[hsl(var(--text-secondary))]">
              Speak with our admissions team about entry points, curriculum
              pathways, support, and the opportunities available at{' '}
              {tenant.name}.
            </p>
          </div>
        </section>
      </main>
    </PublicSiteShell>
  );
}

