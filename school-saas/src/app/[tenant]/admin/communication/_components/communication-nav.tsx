'use client';

import Link from 'next/link';
import { usePathname, useParams } from 'next/navigation';
import {
  LayoutDashboard,
  MessageSquare,
  Megaphone,
  Phone,
  Mail,
  Bell,
  ClipboardList,
  Clock,
  AlertTriangle,
  FileText,
  Zap,
  BarChart3,
  History,
  Settings,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const NAV_TABS = [
  { label: 'Overview', segment: '', icon: LayoutDashboard, exact: true },
  { label: 'Direct Chat', segment: '/internal', icon: MessageSquare },
  { label: 'Broadcasts', segment: '/broadcasts', icon: Megaphone },
  { label: 'SMS', segment: '/sms', icon: Phone },
  { label: 'Email', segment: '/email', icon: Mail },
  { label: 'Push', segment: '/push', icon: Bell },
  { label: 'Notice Board', segment: '/notice-board', icon: ClipboardList },
  { label: 'Scheduled', segment: '/scheduled', icon: Clock },
  { label: 'Emergency', segment: '/emergency', icon: AlertTriangle },
  { label: 'Templates', segment: '/templates', icon: FileText },
  { label: 'Automation', segment: '/automation', icon: Zap },
  { label: 'Reports', segment: '/delivery-reports', icon: BarChart3 },
  { label: 'Logs', segment: '/logs', icon: History },
  { label: 'Settings', segment: '/settings', icon: Settings },
] as const;

export function CommunicationNav() {
  const pathname = usePathname();
  const params = useParams();
  const tenant = typeof params?.tenant === 'string' ? params.tenant : '';

  const baseHref = pathname.startsWith(`/${tenant}/admin/communication`)
    ? `/${tenant}/admin/communication`
    : '/admin/communication';

  // Full-bleed chat page manages its own compact header for maximum vertical height on mobile
  if (pathname.endsWith('/communication/internal') || pathname.includes('/communication/internal/')) {
    return null;
  }

  return (
    <div className="mb-5 border-b border-[hsl(var(--border))] -mx-1 px-1">
      <nav
        aria-label="Communication modules"
        className="flex items-center gap-1.5 overflow-x-auto pb-2.5 scrollbar-thin"
      >
        {NAV_TABS.map((tab) => {
          const href = `${baseHref}${tab.segment}`;
          const isExact = 'exact' in tab && tab.exact;
          const active = isExact
            ? pathname === href || pathname === `${href}/`
            : pathname === href || pathname.startsWith(`${href}/`);
          const Icon = tab.icon;

          return (
            <Link
              key={tab.label}
              href={href}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
                active
                  ? 'bg-[hsl(var(--accent)/0.14)] text-[hsl(var(--accent))] border border-[hsl(var(--accent)/0.3)]'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] border border-transparent',
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
