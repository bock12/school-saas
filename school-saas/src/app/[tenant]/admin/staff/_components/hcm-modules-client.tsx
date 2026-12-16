/**
 * HCM Module Hub Client Component
 * Handles interactive elements: tab navigation with usePathname
 */

'use client';

import Link from 'next/link';
import { usePathname, useParams } from 'next/navigation';
import {
  LayoutDashboard, Users, CalendarCheck, Clock, Briefcase, Layers,
  BookOpen, ClipboardList, DollarSign
} from 'lucide-react';
import { useEffect, useRef } from 'react';

interface ActiveTabsProps {
  vacancyCount?: number;
  pendingLeaveCount?: number;
  employeesOnCampus?: number;
}

export function ActiveTabs({ vacancyCount = 0, pendingLeaveCount = 0, employeesOnCampus = 0 }: ActiveTabsProps) {
  const pathname = usePathname();
  const params = useParams();
  const tenant = params.tenant as string;
  const tabsContainerRef = useRef<HTMLDivElement>(null);

  const HCM_TABS = [
    { label: 'Overview', href: `/${tenant}/admin/staff`, icon: LayoutDashboard, exact: true },
    { label: 'Staff Directory', href: `/${tenant}/admin/staff/employees`, icon: Users },
    { label: 'Attendance', href: `/${tenant}/admin/staff/attendance`, icon: CalendarCheck },
    { label: 'Leave', href: `/${tenant}/admin/staff/leave`, icon: Clock },
    { label: 'Recruitment', href: `/${tenant}/admin/staff/recruitment`, icon: Briefcase },
    { label: 'Departments', href: `/${tenant}/admin/staff/departments`, icon: Layers },
    { label: 'Positions', href: `/${tenant}/admin/staff/positions`, icon: BookOpen },
    { label: 'Contracts', href: `/${tenant}/admin/staff/contracts`, icon: ClipboardList },
    { label: 'Payroll', href: `/${tenant}/admin/staff/payroll`, icon: DollarSign },
  ];

  // Auto-scroll active tab into view on mobile
  useEffect(() => {
    if (tabsContainerRef.current) {
      const activeEl = tabsContainerRef.current.querySelector('[data-active="true"]');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    }
  }, [pathname, tenant]);

  return (
    <div className="relative border-b border-[hsl(var(--border))] group">
      <div
        ref={tabsContainerRef}
        className="flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth py-1 -mb-px px-0.5"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {HCM_TABS.map((tab) => {
          const isActive = tab.exact
            ? pathname.endsWith(`/${tenant}/admin/staff`)
            : pathname.includes(tab.href);

          const Icon = tab.icon;

          return (
            <Link
              key={tab.href}
              href={tab.href}
              data-active={isActive}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-200 shrink-0 select-none ${
                isActive
                  ? 'bg-[hsl(var(--accent))] text-white shadow-md shadow-[hsl(var(--accent)/0.25)]'
                  : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-[hsl(var(--text-tertiary))]'}`} />
              <span>{tab.label}</span>
              {pendingLeaveCount > 0 && tab.href === `/${tenant}/admin/staff/leave` && (
                <span className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  {pendingLeaveCount}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}