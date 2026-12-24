'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  UsersRound,
  Wallet,
  Calendar,
  FileText,
  Bell,
  MessageSquare,
  GraduationCap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSidebar } from './sidebar-provider';

interface ParentNavItem {
  label: string;
  href: string;
  tab?: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
}

function ParentSidebarNav({ tenantSlug }: { tenantSlug: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isCollapsed } = useSidebar();
  const basePath = `/parent`;
  const activeTab = searchParams?.get('tab') || '';

  const navItems: ParentNavItem[] = [
    { label: 'Dashboard', href: basePath, tab: 'dashboard', icon: LayoutDashboard, exact: true },
    { label: 'My Children', href: `${basePath}?tab=dashboard`, tab: 'dashboard', icon: UsersRound },
    { label: 'Fees & Payments', href: `${basePath}?tab=fees`, tab: 'fees', icon: Wallet },
    { label: 'Schedule', href: `${basePath}?tab=timetable`, tab: 'timetable', icon: Calendar },
    { label: 'Reports', href: `${basePath}?tab=academics`, tab: 'academics', icon: FileText },
    { label: 'Graduation', href: `${basePath}/graduation`, icon: GraduationCap },
    { label: 'Messages', href: `${basePath}/messages`, icon: MessageSquare },
    { label: 'Notices', href: `${basePath}?tab=communication`, tab: 'communication', icon: Bell },
  ];

  const onPortalRoot = pathname.endsWith(basePath) || pathname.endsWith(`${basePath}/`);

  return (
    <div className="p-3 space-y-1 mt-4">
      {navItems.map((item) => {
        let isActive = false;
        if (item.tab) {
          if (onPortalRoot) {
            if (item.exact) {
              isActive = !activeTab;
            } else {
              isActive = activeTab === item.tab;
            }
          }
        } else {
          isActive = pathname.includes(item.href);
        }

        const Icon = item.icon;
        return (
          <Link
            key={item.label}
            href={`/${tenantSlug}${item.href}`}
            className={cn(
              'flex items-center px-3 py-2.5 rounded-lg text-sm font-medium transition-colors group',
              isActive
                ? 'bg-[hsl(var(--accent)/0.1)] text-[hsl(var(--accent))]'
                : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--text-primary))]',
            )}
          >
            <Icon
              className={cn(
                'w-4 h-4 flex-shrink-0',
                isActive
                  ? 'text-[hsl(var(--accent))]'
                  : 'text-[hsl(var(--text-tertiary))] group-hover:text-[hsl(var(--text-secondary))]',
              )}
            />
            {!isCollapsed && <span className="ml-3 truncate">{item.label}</span>}
          </Link>
        );
      })}
    </div>
  );
}

export function ParentSidebar({
  tenantSlug,
  tenantName,
}: {
  tenantSlug: string;
  tenantName: string;
  primaryColor?: string;
}) {
  const { isCollapsed } = useSidebar();

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-40 bg-[hsl(var(--bg-secondary))] border-r border-[hsl(var(--border))] transition-all duration-300',
        isCollapsed ? 'w-16' : 'w-64',
      )}
    >
      <div className="h-16 flex items-center px-4 border-b border-[hsl(var(--border))]">
        <div className="w-8 h-8 rounded bg-gradient-to-br from-[hsl(var(--accent)/0.2)] to-[hsl(var(--info)/0.2)] flex items-center justify-center font-bold text-[hsl(var(--accent))] flex-shrink-0">
          P
        </div>
        {!isCollapsed && <span className="ml-3 font-semibold text-sm truncate">{tenantName}</span>}
      </div>
      <Suspense fallback={<div className="p-3 mt-4" />}>
        <ParentSidebarNav tenantSlug={tenantSlug} />
      </Suspense>
    </aside>
  );
}
