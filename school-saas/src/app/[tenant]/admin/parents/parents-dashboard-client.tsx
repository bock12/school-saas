'use client';

import Link from 'next/link';
import {
  Users,
  DollarSign,
  UsersRound,
  Heart,
  Layers,
  MessageSquare,
  UserPlus,
  FileText,
  Download,
  Mail,
  ChevronRight,
} from 'lucide-react';
import type { ParentsDashboardSummary } from '@/lib/actions/parents';

export function ParentsDashboardClient({
  summary,
  tenant,
}: {
  summary: ParentsDashboardSummary;
  tenant: string;
}) {
  const quickActions = [
    {
      label: 'Add Contact',
      desc: 'Register parent or guardian',
      href: `/${tenant}/admin/parents/contacts/new`,
      icon: UserPlus,
      primary: true,
    },
    {
      label: 'Link Contact',
      desc: 'Link contact to student',
      href: `/${tenant}/admin/parents/relationships`,
      icon: Layers,
    },
    {
      label: 'Portal Approvals',
      desc: 'Verify and enable parent logins',
      href: `/${tenant}/admin/parents/portal-approvals`,
      icon: Mail,
    },
    {
      label: 'Family Groups',
      desc: 'View consolidated sibling households',
      href: `/${tenant}/admin/parents/families`,
      icon: UsersRound,
    },
    {
      label: 'Bulk Import & Passes',
      desc: 'Upload CSV lists and gate passes',
      href: `/${tenant}/admin/parents/bulk`,
      icon: Download,
    },
    {
      label: 'Send Announcement',
      desc: 'Dispatch broadcast to contacts',
      href: `/${tenant}/admin/parents/communication`,
      icon: MessageSquare,
    },
    {
      label: 'Parent Analytics',
      desc: 'Activation and sibling distributions',
      href: `/${tenant}/admin/parents/reports`,
      icon: FileText,
    },
  ];

  const maxMonthly = Math.max(1, ...summary.monthlyRegistrations.map((m) => m.count));
  const totalAttention = summary.missingGuardianStudents + summary.missingEmergencyStudents;
  const maxRel = Math.max(1, ...summary.relationshipBreakdown.map((r) => r.count));

  return (
    <div className="space-y-8 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--text-primary))]">
            Parent &amp; Guardian Management
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Relationship registry, household fee oversight, emergency contacts, and portal access governance.
          </p>
        </div>
        <div className="text-xs font-medium text-[hsl(var(--text-secondary))] tabular-nums">
          {summary.activeRelations} Active Student Links · {summary.totalParents} Registered Contacts
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="glass-card rounded-xl border border-[hsl(var(--border))] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[hsl(var(--text-tertiary))]">
              Registered Contacts
            </span>
            <Users className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </div>
          <p className="text-3xl font-bold text-[hsl(var(--text-primary))] tabular-nums">
            {summary.totalParents}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] pt-2 border-t border-[hsl(var(--border))]">
            {summary.activeRelations} student linkages recorded
          </p>
        </div>

        <div className="glass-card rounded-xl border border-[hsl(var(--border))] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[hsl(var(--text-tertiary))]">
              Primary &amp; Sponsors
            </span>
            <DollarSign className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </div>
          <p className="text-3xl font-bold text-[hsl(var(--text-primary))] tabular-nums">
            {summary.financialSponsors}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] pt-2 border-t border-[hsl(var(--border))]">
            Primary fee-responsible contacts
          </p>
        </div>

        <div className="glass-card rounded-xl border border-[hsl(var(--border))] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[hsl(var(--text-tertiary))]">
              Portal Activation
            </span>
            <UsersRound className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </div>
          <p className="text-3xl font-bold text-[hsl(var(--text-primary))] tabular-nums">
            {summary.portalActivationRate}%
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] pt-2 border-t border-[hsl(var(--border))] tabular-nums">
            {summary.portalRegisteredCount} of {summary.totalParents} accounts linked
          </p>
        </div>

        <div className="glass-card rounded-xl border border-[hsl(var(--border))] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[hsl(var(--text-tertiary))]">
              Coverage Gaps
            </span>
            <Heart className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
          </div>
          <p className="text-3xl font-bold text-[hsl(var(--text-primary))] tabular-nums">
            {totalAttention}
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] pt-2 border-t border-[hsl(var(--border))] tabular-nums">
            {summary.missingGuardianStudents} unlinked · {summary.missingEmergencyStudents} missing emergency
          </p>
        </div>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          {/* Monthly Registrations */}
          <div className="glass-card p-6 rounded-xl border border-[hsl(var(--border))] space-y-5">
            <div className="flex items-center justify-between border-b border-[hsl(var(--border))] pb-4">
              <div>
                <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                  Contact Onboarding Trend (Last 6 Months)
                </h2>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                  Monthly parent and guardian registrations recorded in the registry
                </p>
              </div>
              <Link
                href={`/${tenant}/admin/parents/reports`}
                className="text-xs font-semibold text-[hsl(var(--accent))] hover:underline inline-flex items-center gap-1"
              >
                Full Analytics <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="h-52 flex items-end justify-between gap-3 pt-6 px-2">
              {summary.monthlyRegistrations.map((m) => {
                const heightPct = Math.max(8, Math.round((m.count / maxMonthly) * 100));
                return (
                  <div key={m.label} className="flex-1 flex flex-col items-center gap-2">
                    <span className="text-xs font-semibold text-[hsl(var(--text-secondary))] tabular-nums">
                      {m.count}
                    </span>
                    <div className="w-full max-w-[44px] h-32 flex items-end bg-[hsl(var(--bg-tertiary)/0.4)] rounded-t-md overflow-hidden">
                      <div
                        className="w-full bg-[hsl(var(--accent))] rounded-t-md transition-all"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-xs text-[hsl(var(--text-tertiary))]">{m.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-5 border-t border-[hsl(var(--border))]">
              {summary.relationshipBreakdown.length === 0 ? (
                <p className="text-xs text-[hsl(var(--text-tertiary))] sm:col-span-3">
                  No student-parent relationships linked yet.
                </p>
              ) : (
                summary.relationshipBreakdown.slice(0, 3).map((rel) => {
                  const pct = Math.round((rel.count / maxRel) * 100);
                  return (
                    <div key={rel.relationship} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[hsl(var(--text-secondary))]">
                          {rel.relationship}
                        </span>
                        <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                          {rel.count}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[hsl(var(--bg-tertiary))] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[hsl(var(--accent))]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Operations List */}
        <div className="space-y-3">
          <h2 className="text-xs font-semibold text-[hsl(var(--text-secondary))] uppercase tracking-wider">
            Parent Operations
          </h2>
          <div className="grid grid-cols-1 gap-2.5">
            {quickActions.map((act) => (
              <Link
                key={act.label}
                href={act.href}
                className={`flex items-center justify-between p-4 rounded-xl border transition-colors ${
                  act.primary
                    ? 'bg-[hsl(var(--accent))] hover:bg-[hsl(var(--accent-hover))] text-white border-transparent'
                    : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`p-2 rounded-lg shrink-0 ${
                      act.primary
                        ? 'bg-white/15'
                        : 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--accent))]'
                    }`}
                  >
                    <act.icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{act.label}</p>
                    <p
                      className={`text-xs truncate ${
                        act.primary ? 'text-white/80' : 'text-[hsl(var(--text-tertiary))]'
                      }`}
                    >
                      {act.desc}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0 opacity-70" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
