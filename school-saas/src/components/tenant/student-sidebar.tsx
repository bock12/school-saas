'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Home,
  BookOpen,
  CalendarDays,
  ClipboardList,
  FileBarChart2,
  CalendarCheck2,
  Library,
  CreditCard,
  MessageSquare,
  User,
  ArrowUpRight,
  GraduationCap,
  Shield,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSidebar } from './sidebar-provider';

export interface StudentSidebarProps {
  tenantSlug: string;
  tenantName: string;
  schoolLocation?: string;
  logoUrl?: string | null;
  primaryColor?: string;
  houseName?: string;
  houseColor?: 'red' | 'blue' | 'green' | 'gold';
  academicYear?: string;
  coursesCount?: number;
  pendingDueCount?: number;
  unreadMessagesCount?: number;
}

interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ElementType;
  badgeText?: string;
}

export function StudentSidebar({
  tenantSlug,
  tenantName,
  schoolLocation = 'Freetown, Sierra Leone',
  logoUrl,
  houseName = 'Kono House (Red)',
  houseColor = 'red',
  academicYear = '2026/2027',
  coursesCount = 6,
  pendingDueCount = 3,
  unreadMessagesCount = 2,
}: StudentSidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get('tab') || 'dashboard';
  const { isCollapsed, isMobileOpen, closeMobile } = useSidebar();

  const isPathMode = pathname.startsWith(`/${tenantSlug}`);
  const studentBase = isPathMode ? `/${tenantSlug}/student` : '/student';
  const publicHome = isPathMode ? `/${tenantSlug}` : '/';

  const navItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    {
      id: 'courses',
      label: 'My Courses & Subjects',
      icon: BookOpen,
      badgeText: `${coursesCount} Courses`,
    },
    { id: 'timetable', label: 'Class Timetable', icon: CalendarDays },
    {
      id: 'assignments',
      label: 'Assignments & Exams',
      icon: ClipboardList,
      badgeText: pendingDueCount > 0 ? `${pendingDueCount} Due` : undefined,
    },
    { id: 'grades', label: 'Grades & Report Cards', icon: FileBarChart2 },
    { id: 'attendance', label: 'Attendance Record', icon: CalendarCheck2 },
    { id: 'library', label: 'School Library', icon: Library },
    { id: 'fees', label: 'Fee Status & Receipts', icon: CreditCard },
    {
      id: 'messages',
      label: 'Messages & Announcements',
      icon: MessageSquare,
      badgeText: unreadMessagesCount > 0 ? `${unreadMessagesCount} New` : undefined,
    },
    { id: 'profile', label: 'Student Profile', icon: User },
  ];

  const graduationHref = isPathMode
    ? `/${tenantSlug}/student/graduation`
    : '/student/graduation';

  const houseDotStyle =
    houseColor === 'blue'
      ? 'bg-sky-500 text-white'
      : houseColor === 'green'
      ? 'bg-emerald-500 text-white'
      : houseColor === 'gold'
      ? 'bg-amber-400 text-slate-950'
      : 'bg-rose-500 text-white';

  const renderSidebarBody = (compact: boolean) => (
    <div className="flex flex-col h-full bg-[#0B2253] text-white select-none">
      {/* School Brand Header */}
      <div className="px-4 py-3.5 border-b border-white/10 flex items-center gap-3 min-h-[64px]">
        <div className="w-9 h-9 rounded-lg bg-white/10 border border-amber-400/40 flex items-center justify-center overflow-hidden flex-shrink-0">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={tenantName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <svg viewBox="0 0 36 36" className="w-6 h-6" aria-hidden="true">
              <path
                d="M18 3L5 8.5V18c0 7.7 5.5 13.7 13 15.5 7.5-1.8 13-7.8 13-15.5V8.5L18 3z"
                fill="#163578"
                stroke="#F5B700"
                strokeWidth="2"
              />
              <path
                d="M11 14l7-3 7 3-7 3-7-3zm2 3.5v4.5c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4.5l-5 2.1-5-2.1z"
                fill="#F5B700"
              />
            </svg>
          )}
        </div>
        {!compact && (
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold tracking-tight text-white uppercase truncate">
              {tenantName}
            </p>
            <p className="text-[11px] text-slate-300/80 truncate">
              Student Portal · {schoolLocation}
            </p>
          </div>
        )}
        {isMobileOpen && (
          <button
            type="button"
            onClick={closeMobile}
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {!compact && (
        <div className="px-4 pt-5 pb-2">
          <span className="text-[11px] font-extrabold tracking-[0.12em] text-[#F5B700] uppercase">
            Student Portal
          </span>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 px-2.5 py-2 space-y-1 overflow-y-auto scrollbar-none">
        {navItems.map((item) => {
          const isOnGraduation = pathname.includes('/student/graduation');
          const isRootStudentPage =
            !isOnGraduation &&
            (pathname === studentBase || pathname === `${studentBase}/`);
          const isActive =
            !isOnGraduation &&
            (currentTab === item.id ||
              (item.id === 'dashboard' && !searchParams.get('tab')));
          const Icon = item.icon;
          const href = `${studentBase}?tab=${item.id}`;

          return (
            <Link
              key={item.id}
              href={href}
              prefetch={false}
              onClick={(e) => {
                closeMobile();
                if (
                  isRootStudentPage &&
                  e.button === 0 &&
                  !e.metaKey &&
                  !e.ctrlKey &&
                  !e.shiftKey &&
                  !e.altKey
                ) {
                  e.preventDefault();
                  window.history.pushState(null, '', href);
                  window.scrollTo({ top: 0 });
                }
              }}
              title={compact ? item.label : undefined}
              className={cn(
                'flex items-center gap-2.5 rounded-lg transition-all duration-150 group',
                compact ? 'justify-center w-10 h-10 mx-auto' : 'px-3 py-2.5',
                isActive
                  ? 'bg-white/14 text-white font-semibold shadow-sm ring-1 ring-white/10'
                  : 'text-slate-200/85 hover:bg-white/8 hover:text-white font-medium',
              )}
            >
              <Icon
                className={cn(
                  'w-4 h-4 flex-shrink-0 transition-colors',
                  isActive ? 'text-[#F5B700]' : 'text-slate-300 group-hover:text-white',
                )}
              />
              {!compact && (
                <>
                  <span className="text-[13px] truncate flex-1">{item.label}</span>
                  {item.badgeText && (
                    <span className="px-2 py-0.5 rounded-full bg-[#F5B700] text-[#0B2253] text-[10px] font-extrabold whitespace-nowrap shrink-0 tabular-nums">
                      {item.badgeText}
                    </span>
                  )}
                </>
              )}
            </Link>
          );
        })}

        <Link
          href={graduationHref}
          prefetch={false}
          onClick={closeMobile}
          title={compact ? 'Graduation & Clearance' : undefined}
          className={cn(
            'flex items-center gap-2.5 rounded-lg transition-all duration-150 group',
            compact ? 'justify-center w-10 h-10 mx-auto' : 'px-3 py-2.5',
            pathname.includes('/student/graduation')
              ? 'bg-white/14 text-white font-semibold shadow-sm ring-1 ring-white/10'
              : 'text-slate-200/80 hover:bg-white/8 hover:text-white font-medium',
          )}
        >
          <GraduationCap
            className={cn(
              'w-4 h-4 flex-shrink-0',
              pathname.includes('/student/graduation')
                ? 'text-[#F5B700]'
                : 'text-slate-300 group-hover:text-white',
            )}
          />
          {!compact && (
            <span className="text-[13px] truncate flex-1">Graduation Status</span>
          )}
        </Link>
      </nav>

      {/* House & Public Site Footer */}
      <div className="p-3 border-t border-white/10 space-y-2.5">
        {!compact && (
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#142F68] border border-white/10">
            <span
              className={cn(
                'w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0',
                houseDotStyle,
              )}
            >
              <Shield className="w-3 h-3" />
            </span>
            <span className="text-xs font-semibold text-white truncate">
              House: {houseName}
            </span>
          </div>
        )}

        <div className={cn('px-1 space-y-1', compact && 'text-center')}>
          <Link
            href={publicHome}
            prefetch={false}
            onClick={closeMobile}
            className="flex items-center justify-between text-xs font-medium text-slate-200/90 hover:text-[#F5B700] transition-colors py-1"
            title="Back to Public Website"
          >
            {!compact && <span>Back to Public Website</span>}
            <ArrowUpRight className="w-3.5 h-3.5 flex-shrink-0 mx-auto lg:mx-0" />
          </Link>
          {!compact && (
            <p className="text-[11px] text-slate-400 tabular-nums">
              Academic Year {academicYear}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden lg:block fixed inset-y-0 left-0 z-40 border-r border-slate-900/20 transition-all duration-300',
          isCollapsed ? 'w-[68px]' : 'w-[260px]',
        )}
      >
        {renderSidebarBody(isCollapsed)}
      </aside>

      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={closeMobile}
          />
          <aside className="relative w-[268px] max-w-[85vw] h-full shadow-2xl z-10">
            {renderSidebarBody(false)}
          </aside>
        </div>
      )}
    </>
  );
}
