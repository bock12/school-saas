import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Building2, ChevronRight, GraduationCap, LogIn, Mail, MapPin, Phone, School, Sparkles } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import {
  getPgPool,
  isPgPoolBusy,
  isPgPoolExhaustedError,
  markPgPoolBusy,
} from '@/lib/db/pg-fallback';
import { tenantPath } from '@/lib/tenant-url';

type PublicTenant = {
  id: string;
  name: string;
  slug: string;
  type?: string;
  logo_url: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  primary_color: string | null;
};

async function findTenant(slug: string, parentId?: string): Promise<PublicTenant | null> {
  try {
    const supabase = await createClient();
    let query = supabase
      .from('tenants')
      .select(parentId
        ? 'id,name,slug,type,logo_url,address,city,country,contact_email,contact_phone,primary_color'
        : 'id,name,slug,type,logo_url,primary_color')
      .eq('slug', slug)
      .limit(1);
    if (parentId) query = query.eq('parent_id', parentId);
    const { data, error } = await query.maybeSingle();
    if (!error) {
      return (data as PublicTenant | null) ?? null;
    }
  } catch {
    // Fallback to PG pool below
  }

  if (!isPgPoolBusy()) {
    const pool = getPgPool();
    if (pool) {
      try {
        const query = parentId
          ? `SELECT id, name, slug, type, logo_url, address, city, country, contact_email, contact_phone, primary_color
               FROM tenants WHERE slug = $1 AND parent_id = $2 LIMIT 1`
          : `SELECT id, name, slug, type, logo_url, primary_color FROM tenants WHERE slug = $1 LIMIT 1`;
        const result = await pool.query(query, parentId ? [slug, parentId] : [slug]);
        return result.rows[0] ?? null;
      } catch (err) {
        if (isPgPoolExhaustedError(err)) {
          markPgPoolBusy();
        }
      }
    }
  }

  return null;
}

export default async function CampusWebsitePage({
  params,
}: {
  params: Promise<{ tenant: string; campus: string }>;
}) {
  const { tenant: organizationSlug, campus: campusSlug } = await params;
  const organization = await findTenant(organizationSlug);
  if (!organization || organization.type !== 'organization') return notFound();

  const campus = await findTenant(campusSlug, organization.id);
  if (!campus) return notFound();

  const accent = campus.primary_color || organization.primary_color || '#6366f1';
  const location = [campus.address, campus.city, campus.country].filter(Boolean).join(', ');
  const campusPortal = tenantPath(campus.slug, '/login');
  const campusApply = tenantPath(campus.slug, '/apply');

  return (
    <div className="min-h-screen bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))]">
      <header className="sticky top-0 z-50 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-primary)/0.9)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {campus.logo_url ? <img src={campus.logo_url} alt="" className="h-9 w-9 rounded-xl object-cover" /> : <div className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-black text-white" style={{ background: accent }}>{campus.name.slice(0, 2).toUpperCase()}</div>}
            <div className="min-w-0"><p className="truncate text-sm font-black">{campus.name}</p><p className="truncate text-[10px] font-bold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">{organization.name}</p></div>
          </div>
          <div className="flex items-center gap-2">
            <Link href={tenantPath(organization.slug)} className="hidden items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] sm:flex"><ArrowLeft className="h-3.5 w-3.5" /> All campuses</Link>
            <Link href={campusPortal} className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black text-white" style={{ background: accent }}><LogIn className="h-3.5 w-3.5" /> Portal login</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-[hsl(var(--border))]">
          <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse 75% 70% at 50% -10%, ${accent}25, transparent 70%)` }} />
          <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-28">
            <div className="max-w-3xl">
              <Link href={tenantPath(organization.slug)} className="mb-8 inline-flex items-center gap-2 text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]"><Building2 className="h-3.5 w-3.5" /> {organization.name} <ChevronRight className="h-3 w-3" /> Campus website</Link>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold" style={{ color: accent, background: `${accent}12`, borderColor: `${accent}35` }}><Sparkles className="h-3 w-3" /> Official campus website</div>
              <h1 className="text-4xl font-black tracking-tight sm:text-6xl">Welcome to {campus.name}</h1>
              <p className="mt-6 max-w-2xl text-base leading-relaxed text-[hsl(var(--text-secondary))] sm:text-lg">A learning community within {organization.name}, focused on academic excellence, character, and preparing every learner for what comes next.</p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href={campusApply} className="flex items-center justify-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-black text-white shadow-xl" style={{ background: accent }}><GraduationCap className="h-4 w-4" /> Apply for admission <ArrowRight className="h-4 w-4" /></Link>
                <Link href={campusPortal} className="flex items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] px-6 py-3.5 text-sm font-bold hover:bg-[hsl(var(--bg-tertiary))]"><LogIn className="h-4 w-4" /> Student, parent & staff portal</Link>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-7xl gap-5 px-4 py-12 sm:grid-cols-3 sm:px-6 sm:py-16">
          <div className="glass-card rounded-2xl border border-[hsl(var(--border))] p-6"><School className="mb-4 h-5 w-5" style={{ color: accent }} /><h2 className="mb-2 text-base font-black">About this campus</h2><p className="text-sm leading-relaxed text-[hsl(var(--text-secondary))]">Explore a supportive environment where learners are known, challenged, and encouraged to thrive.</p></div>
          <div className="glass-card rounded-2xl border border-[hsl(var(--border))] p-6"><MapPin className="mb-4 h-5 w-5" style={{ color: accent }} /><h2 className="mb-2 text-base font-black">Visit us</h2><p className="text-sm leading-relaxed text-[hsl(var(--text-secondary))]">{location || 'Campus location will be published here by the school administrator.'}</p></div>
          <div className="glass-card rounded-2xl border border-[hsl(var(--border))] p-6"><Mail className="mb-4 h-5 w-5" style={{ color: accent }} /><h2 className="mb-2 text-base font-black">Get in touch</h2>{campus.contact_email ? <a href={`mailto:${campus.contact_email}`} className="text-sm hover:underline" style={{ color: accent }}>{campus.contact_email}</a> : <p className="text-sm text-[hsl(var(--text-secondary))]">Contact details will be published here.</p>}{campus.contact_phone && <p className="mt-2 flex items-center gap-2 text-sm text-[hsl(var(--text-secondary))]"><Phone className="h-3.5 w-3.5" /> {campus.contact_phone}</p>}</div>
        </section>

        <section className="border-y border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]"><div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-5 px-4 py-10 sm:flex-row sm:items-center sm:px-6"><div><p className="text-xs font-black uppercase tracking-wider" style={{ color: accent }}>Part of {organization.name}</p><h2 className="mt-1 text-xl font-black">Looking for another campus?</h2></div><Link href={tenantPath(organization.slug)} className="flex items-center gap-2 rounded-xl border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-bold hover:bg-[hsl(var(--bg-tertiary))]">View organization website <ArrowRight className="h-3.5 w-3.5" /></Link></div></section>
      </main>
      <footer className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-8 text-xs text-[hsl(var(--text-tertiary))] sm:flex-row sm:items-center sm:justify-between sm:px-6"><span className="font-black text-[hsl(var(--text-primary))]">{campus.name}</span><span>Part of {organization.name} · Powered by SchoolSaaS</span><Link href={tenantPath(organization.slug)} className="font-bold hover:text-[hsl(var(--text-primary))]">Organization website</Link></footer>
    </div>
  );
}
