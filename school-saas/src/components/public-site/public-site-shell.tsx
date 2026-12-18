import Link from 'next/link';
import { ArrowRight, Building2, GraduationCap, LogIn, Menu, Phone, Search, ClipboardCheck } from 'lucide-react';
import type { PublicTenant } from '@/lib/public-tenant';
import { tenantPath } from '@/lib/tenant-url';

export function PublicSiteShell({
  tenant,
  children,
  current,
}: {
  tenant: PublicTenant;
  children: React.ReactNode;
  current?: string;
}) {
  const path = (subPath: string) => tenantPath(tenant.slug, subPath);
  const links = [
    ['About', '/about'],
    ['Academics', '/academics'],
    ['Admissions', '/apply'],
    ['Check application status', '/apply/status'],
    ['News & Events', '/news'],
    ['Careers', '/jobs'],
    ['Contact', '/contact'],
  ];
  const accent = tenant.primary_color || '#6366f1';

  return (
    <div className="min-h-screen bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))]">
      <div className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-2 text-[11px] text-[hsl(var(--text-secondary))] sm:px-6">
          <span className="hidden items-center gap-1.5 sm:flex"><Building2 className="h-3.5 w-3.5" /> Official website of {tenant.name}</span>
          <span className="ml-auto flex items-center gap-3"><a href={tenant.contact_phone ? `tel:${tenant.contact_phone}` : '#'} className="flex items-center gap-1 hover:text-[hsl(var(--text-primary))]"><Phone className="h-3.5 w-3.5" /> {tenant.contact_phone || 'Contact admissions'}</a><Link href={path('/login')} className="font-bold hover:text-[hsl(var(--text-primary))]">Portal login</Link></span>
        </div>
      </div>
      <header className="sticky top-0 z-40 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-primary)/0.92)] backdrop-blur-xl">
        <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-5 px-4 sm:px-6">
          <Link href={path('/')} className="flex min-w-0 items-center gap-3">
            {tenant.logo_url ? <img src={tenant.logo_url} alt="" className="h-11 w-11 rounded-xl object-cover" /> : <div className="flex h-11 w-11 items-center justify-center rounded-xl text-sm font-black text-white" style={{ background: accent }}>{tenant.name.slice(0, 2).toUpperCase()}</div>}
            <span className="max-w-[180px] truncate text-sm font-black sm:max-w-xs sm:text-base">{tenant.name}</span>
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {links.map(([label, href]) => <Link key={href} href={path(href)} className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${current === href ? 'text-[hsl(var(--text-primary))]' : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'}`} style={current === href ? { color: accent } : undefined}>{label}</Link>)}
          </nav>
          <div className="flex items-center gap-2">
            <Link href={path('/apply/status')} aria-label="Check application status" className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] px-2.5 py-2.5 text-xs font-bold hover:bg-[hsl(var(--bg-tertiary))] sm:px-3"><ClipboardCheck className="h-3.5 w-3.5" /><span className="hidden sm:inline">Check status</span></Link>
            <Link href={path('/apply')} className="hidden items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black text-white sm:flex" style={{ background: accent }}><GraduationCap className="h-3.5 w-3.5" /> Apply now</Link>
            <Link href={path('/login')} className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] px-3 py-2.5 text-xs font-bold hover:bg-[hsl(var(--bg-tertiary))]"><LogIn className="h-3.5 w-3.5" /><span className="hidden sm:inline">Portal</span></Link>
            <span className="rounded-lg border border-[hsl(var(--border))] p-2 lg:hidden" aria-label="Menu"><Menu className="h-4 w-4" /></span>
          </div>
        </div>
      </header>
      {children}
      <footer className="border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))]">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div className="sm:col-span-2"><div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg text-xs font-black text-white" style={{ background: accent }}>{tenant.name.slice(0, 2).toUpperCase()}</div><span className="font-black">{tenant.name}</span></div><p className="mt-4 max-w-md text-sm leading-relaxed text-[hsl(var(--text-secondary))]">A welcoming learning community committed to academic excellence, character, and the success of every learner.</p></div>
          <div><h2 className="text-xs font-black uppercase tracking-wider">Explore</h2><div className="mt-4 grid gap-2 text-sm text-[hsl(var(--text-secondary))]">{links.slice(0, 4).map(([label, href]) => <Link key={href} href={path(href)} className="hover:text-[hsl(var(--text-primary))]">{label}</Link>)}</div></div>
          <div><h2 className="text-xs font-black uppercase tracking-wider">Contact</h2><div className="mt-4 grid gap-2 text-sm text-[hsl(var(--text-secondary))]">{tenant.contact_email && <a href={`mailto:${tenant.contact_email}`} className="break-all hover:underline">{tenant.contact_email}</a>}<span>{[tenant.address, tenant.city, tenant.country].filter(Boolean).join(', ') || 'Contact the school office'}</span><Link href={path('/contact')} className="flex items-center gap-1 font-bold" style={{ color: accent }}>Contact us <ArrowRight className="h-3.5 w-3.5" /></Link></div></div>
        </div>
        <div className="border-t border-[hsl(var(--border))] px-4 py-4 text-center text-[11px] text-[hsl(var(--text-tertiary))]">© {new Date().getFullYear()} {tenant.name}. Powered by SchoolSaaS.</div>
      </footer>
    </div>
  );
}
