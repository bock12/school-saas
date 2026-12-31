import {
  School,
  Users,
  BarChart3,
  TrendingUp,
  ArrowRight,
  CheckCircle2,
  Building2,
  UserPlus,
  DollarSign,
  Activity,
  Clock,
  Globe,
  CalendarCheck,
  ClipboardList,
  BookOpen,
} from 'lucide-react';
import Link from 'next/link';
import { StatCard } from '@/components/super-admin/stat-card';
import { AddSchoolButton } from '../schools/_components/add-school-button';
import { buildTenantUrl, tenantPath } from '@/lib/tenant-url';
import {
  getOrgAdminDashboardData,
  type DashboardActivityItem,
} from '@/lib/actions/admin-dashboard';

interface OrgDashboardProps {
  tenant: string;
  orgId: string;
  orgName: string;
}

function formatRelativeTime(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 'Recent';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const activityStyleMap: Record<
  DashboardActivityItem['category'],
  { icon: typeof Activity; color: string; bg: string }
> = {
  admission: { icon: UserPlus, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
  finance: { icon: DollarSign, color: 'text-blue-400', bg: 'bg-blue-500/10' },
  approval: { icon: ClipboardList, color: 'text-amber-400', bg: 'bg-amber-500/10' },
  attendance: { icon: CalendarCheck, color: 'text-purple-400', bg: 'bg-purple-500/10' },
  academic: { icon: BookOpen, color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
  system: { icon: Activity, color: 'text-zinc-300', bg: 'bg-zinc-500/15' },
};

export async function OrgDashboard({ tenant, orgId, orgName }: OrgDashboardProps) {
  const basePath = tenantPath(tenant, '/admin');
  const snapshotRes = await getOrgAdminDashboardData(tenant);
  const snapshot = snapshotRes.success ? snapshotRes.data : null;

  const schools = snapshot?.schools ?? [];
  const schoolCount = snapshot?.totalSchools ?? 0;
  const activeSchools = snapshot?.activeSchools ?? 0;
  const totalStudents = snapshot?.totalStudents ?? 0;
  const totalTeachers = snapshot?.totalTeachers ?? 0;
  const adminCount = snapshot?.adminCount ?? 0;
  const recentActivities = snapshot?.recentActivities ?? [];

  const kpis = [
    {
      title: 'Total Schools',
      value: schoolCount.toLocaleString(),
      icon: School,
      subtitle: `${activeSchools} active`,
      accentColor: 'hsl(217, 91%, 60%)',
      href: `${basePath}/schools`,
    },
    {
      title: 'Org-Wide Students',
      value: totalStudents.toLocaleString(),
      icon: Users,
      subtitle: 'Active across schools',
      accentColor: 'hsl(250, 90%, 65%)',
      href: `${basePath}/schools`,
    },
    {
      title: 'Org-Wide Teachers',
      value: totalTeachers.toLocaleString(),
      icon: Activity,
      subtitle: 'Active teaching staff',
      accentColor: 'hsl(142, 71%, 45%)',
      href: `${basePath}/schools`,
    },
    {
      title: 'Administrators',
      value: adminCount.toLocaleString(),
      icon: Users,
      subtitle: 'Org & school admins',
      accentColor: 'hsl(38, 92%, 50%)',
      href: `${basePath}/org-staff`,
    },
  ];

  const statusColors: Record<string, string> = {
    active: 'bg-emerald-500/15 text-emerald-400',
    trial: 'bg-amber-500/15 text-amber-400',
    suspended: 'bg-red-500/15 text-red-400',
    provisioning: 'bg-blue-500/15 text-blue-400',
    past_due: 'bg-orange-500/15 text-orange-400',
  };

  return (
    <div className="space-y-6 max-w-[1600px] min-w-0">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <Building2 className="w-5 h-5 text-[hsl(var(--accent))] shrink-0" />
            <h1 className="text-xl sm:text-2xl font-bold text-[hsl(var(--text-primary))] truncate">
              Organization Dashboard
            </h1>
          </div>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Welcome to{' '}
            <span className="font-semibold text-[hsl(var(--text-primary))]">
              {snapshot?.orgName ?? orgName}
            </span>
            {' '}— live overview across all your schools.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href={`${basePath}/campuses`}
            className="inline-flex items-center justify-center gap-2 px-3.5 min-h-[44px] sm:min-h-[40px] rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all whitespace-nowrap"
          >
            <Building2 className="w-4 h-4 text-[hsl(var(--accent))] shrink-0" />
            <span>Campuses</span>
          </Link>
          <Link
            href={`${basePath}/reports`}
            className="inline-flex items-center justify-center gap-2 px-3.5 min-h-[44px] sm:min-h-[40px] rounded-lg border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all whitespace-nowrap"
          >
            <BarChart3 className="w-4 h-4 shrink-0" />
            <span>Reports</span>
          </Link>
          <AddSchoolButton orgId={orgId} tenantSlug={tenant} />
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((card, i) => (
          <StatCard
            key={card.title}
            title={card.title}
            value={card.value}
            icon={card.icon}
            subtitle={card.subtitle}
            accentColor={card.accentColor}
            href={card.href}
            delay={i * 50}
          />
        ))}
      </div>

      {/* Schools list + Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Schools Directory */}
        <div className="lg:col-span-2 glass-card min-w-0 animate-fade-in" style={{ animationDelay: '180ms' }}>
          <div className="flex items-center justify-between gap-2 p-4 sm:p-5 border-b border-[hsl(var(--border))]">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">Schools</h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5 tabular-nums">
                {schoolCount} school{schoolCount === 1 ? '' : 's'} in this organization
              </p>
            </div>
            <Link
              href={`${basePath}/schools`}
              className="flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline shrink-0 py-1"
            >
              View all <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="divide-y divide-[hsl(var(--border)/0.5)]">
            {schools.length === 0 ? (
              <div className="py-10 text-center space-y-2 px-4">
                <School className="w-8 h-8 text-[hsl(var(--text-tertiary))] mx-auto opacity-50" />
                <p className="text-sm text-[hsl(var(--text-tertiary))]">No schools provisioned yet.</p>
                <Link
                  href={`${basePath}/schools`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[hsl(var(--accent))] hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Add your first school
                </Link>
              </div>
            ) : (
              schools.map((school) => (
                <div
                  key={school.id}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[hsl(var(--bg-tertiary)/0.4)] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-xl bg-[hsl(var(--accent)/0.1)] flex items-center justify-center shrink-0">
                      <School className="w-4 h-4 text-[hsl(var(--accent))]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[hsl(var(--text-primary))] truncate">
                        {school.name}
                      </p>
                      <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1.5 mt-0.5 tabular-nums">
                        <Users className="w-3 h-3 shrink-0" />
                        {school.studentCount.toLocaleString()} students · {school.teacherCount.toLocaleString()} teachers
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md capitalize ${
                        statusColors[school.status] ?? 'bg-zinc-500/15 text-zinc-400'
                      }`}
                    >
                      {school.status.replace('_', ' ')}
                    </span>
                    {school.slug &&
                      (() => {
                        const portalUrl = buildTenantUrl(school.slug);
                        const isExternal = !portalUrl.startsWith('/');
                        return isExternal ? (
                          <a
                            href={portalUrl}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline py-1"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            Portal
                          </a>
                        ) : (
                          <Link
                            href={portalUrl}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline py-1"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            Portal
                          </Link>
                        );
                      })()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="glass-card min-w-0 animate-fade-in" style={{ animationDelay: '220ms' }}>
          <div className="flex items-center justify-between gap-2 p-4 sm:p-5 border-b border-[hsl(var(--border))]">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Recent Activity
              </h2>
              <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                Live organization audit events
              </p>
            </div>
            <Link
              href={`${basePath}/audit-logs`}
              className="flex items-center gap-1 text-xs font-medium text-[hsl(var(--accent))] hover:underline shrink-0 py-1"
            >
              Logs <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="p-3 space-y-1">
            {recentActivities.length === 0 ? (
              <div className="py-10 text-center px-3">
                <Activity className="w-7 h-7 text-[hsl(var(--text-tertiary))] mx-auto opacity-50 mb-2" />
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  No organization activity logged yet.
                </p>
              </div>
            ) : (
              recentActivities.map((activity) => {
                const style = activityStyleMap[activity.category] ?? activityStyleMap.system;
                const Icon = style.icon;
                return (
                  <div
                    key={activity.id}
                    className="flex items-start gap-3 p-2.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary)/0.5)] transition-colors"
                  >
                    <div
                      className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${style.bg}`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${style.color}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-[hsl(var(--text-primary))] leading-relaxed line-clamp-2">
                        {activity.text}
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-1 flex items-center gap-1.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {activity.actorName} · {formatRelativeTime(activity.createdAt)}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Quick Actions bar */}
      <div>
        <h2 className="text-xs font-semibold text-[hsl(var(--text-secondary))] uppercase tracking-wider mb-3">
          Quick Actions
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: 'Manage Schools',
              href: `${basePath}/schools`,
              icon: School,
              color: 'bg-blue-500/10 hover:bg-blue-500/20 text-blue-400',
            },
            {
              label: 'Invite Admin',
              href: `${basePath}/org-staff`,
              icon: UserPlus,
              color: 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400',
            },
            {
              label: 'View Reports',
              href: `${basePath}/reports`,
              icon: TrendingUp,
              color: 'bg-purple-500/10 hover:bg-purple-500/20 text-purple-400',
            },
            {
              label: 'Org Settings',
              href: `${basePath}/settings`,
              icon: CheckCircle2,
              color: 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-400',
            },
          ].map((action, i) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.label}
                href={action.href}
                className="glass-card p-3.5 sm:p-4 flex items-center gap-3 group hover:border-[hsl(var(--border-hover))] transition-all animate-fade-in min-h-[56px]"
                style={{ animationDelay: `${280 + i * 40}ms` }}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${action.color}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-sm font-medium text-[hsl(var(--text-secondary))] group-hover:text-[hsl(var(--text-primary))] truncate">
                  {action.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
