'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Globe,
  Image as ImageIcon,
  Newspaper,
  LayoutDashboard,
  Users,
  GraduationCap,
  BookOpen,
  Layers,
  CalendarCheck,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  School,
  Landmark,
  Wallet,
  UserPlus,
  UserCheck,
  Heart,
  Bus,
  Home,
  Package,
  MessageSquare,
  Library,
  Trophy,
  ShieldCheck,
  Plug,
  FileText,
  ClipboardList,
  UsersRound,
  Brain,
  HelpCircle,
  ChevronDown,
  Stethoscope,
  Clock,
  BookMarked,
  FlaskConical,
  LayoutGrid,
  X,
  TrendingUp,
  DollarSign,
  UserCog,
  Scale,
  Megaphone,
  Briefcase,
  Shield,
  Award,
  Calendar,
  Edit2,
  Phone,
  Mail,
  Bell,
  AlertTriangle,
  Search,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useState, useEffect, useMemo } from 'react';
import { useSidebar } from './sidebar-provider';

interface TenantSidebarProps {
  tenantSlug: string;
  tenantName: string;
  primaryColor?: string;
  pendingApprovalsCount?: number;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
  badge?: number;
  category?: string;
}

interface NavSubSection {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultHref: string;
  matchPrefixes?: string[];
  excludePrefixes?: string[];
  items: NavItem[];
}

interface NavSection {
  label: string;
  items: NavItem[];
  subSections?: NavSubSection[];
}

export function TenantSidebar({
  tenantSlug,
  tenantName,
  primaryColor,
  pendingApprovalsCount = 0,
}: TenantSidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isCollapsed, toggleCollapsed, isMobileOpen, closeMobile } = useSidebar();
  const [searchQuery, setSearchQuery] = useState('');
  const [manualToggles, setManualToggles] = useState<Record<string, boolean>>({});

  const basePath = '/admin';

  // Close mobile sidebar on navigation
  useEffect(() => {
    closeMobile();
  }, [pathname, closeMobile]);

  const navSections: NavSection[] = useMemo(
    () => [
      {
        label: 'Overview',
        items: [
          { label: 'Dashboard', href: basePath, icon: LayoutDashboard, exact: true },
          {
            label: 'Approvals',
            href: `${basePath}/approvals`,
            icon: ClipboardList,
            badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
          },
          { label: 'Reports', href: `${basePath}/reports`, icon: BarChart3 },
        ],
      },
      {
        label: 'People',
        items: [],
        subSections: [
          {
            key: 'students',
            label: 'Students',
            icon: Users,
            defaultHref: `${basePath}/students`,
            matchPrefixes: [`${basePath}/students`],
            items: [
              { label: 'Student Directory', href: `${basePath}/students`, icon: Users, exact: true },
              { label: 'Direct Admission', href: `${basePath}/students/admissions`, icon: UserPlus },
              { label: 'Online Applications', href: `${basePath}/students/applications`, icon: ClipboardList },
              { label: 'Promotions', href: `${basePath}/students/promotions`, icon: TrendingUp },
            ],
          },
          {
            key: 'parents',
            label: 'Parents & Guardians',
            icon: UserCheck,
            defaultHref: `${basePath}/parents`,
            matchPrefixes: [`${basePath}/parents`],
            items: [
              { label: 'Parents Hub', href: `${basePath}/parents`, icon: LayoutDashboard, exact: true },
              { label: 'Contacts & Families', href: `${basePath}/parents/contacts`, icon: Users },
              { label: 'Portal Accounts', href: `${basePath}/parents/portal-approvals`, icon: UserPlus },
            ],
          },
          {
            key: 'staff',
            label: 'Staff & HR',
            icon: UsersRound,
            defaultHref: `${basePath}/staff`,
            matchPrefixes: [`${basePath}/staff`, `${basePath}/hr`, `${basePath}/teachers`],
            items: [
              { label: 'Staff Hub', href: `${basePath}/staff`, icon: LayoutDashboard, exact: true },
              { label: 'Teachers', href: `${basePath}/staff/teachers`, icon: GraduationCap },
              { label: 'Staff Attendance', href: `${basePath}/staff/attendance`, icon: CalendarCheck },
              { label: 'Human Resources', href: `${basePath}/hr`, icon: UserCog },
            ],
          },
        ],
      },
      {
        label: 'Academics',
        items: [
          { label: 'Student Attendance', href: `${basePath}/attendance`, icon: CalendarCheck },
          { label: 'Timetable', href: `${basePath}/academics/timetable`, icon: Clock },
          { label: 'LMS', href: `${basePath}/academics/lms`, icon: LayoutGrid },
        ],
        subSections: [
          {
            key: 'academics',
            label: 'Academic Setup',
            icon: BookOpen,
            defaultHref: `${basePath}/academics`,
            matchPrefixes: [`${basePath}/academics`],
            excludePrefixes: [
              `${basePath}/academics/examinations`,
              `${basePath}/academics/timetable`,
              `${basePath}/academics/lms`,
            ],
            items: [
              { label: 'Academic Hub', href: `${basePath}/academics`, icon: LayoutDashboard, exact: true },
              { label: 'Calendar & Terms', href: `${basePath}/academics/calendar`, icon: Calendar },
              { label: 'Departments & Subjects', href: `${basePath}/academics/departments`, icon: Layers },
              { label: 'Classes & Streams', href: `${basePath}/academics/classes`, icon: GraduationCap },
              { label: 'Curriculum & Rules', href: `${basePath}/academics/curriculum`, icon: BookMarked },
            ],
          },
          {
            key: 'examinations',
            label: 'Examinations',
            icon: FlaskConical,
            defaultHref: `${basePath}/academics/examinations`,
            matchPrefixes: [`${basePath}/academics/examinations`],
            items: [
              {
                label: 'Exams Overview',
                href: `${basePath}/academics/examinations`,
                icon: LayoutDashboard,
                exact: true,
              },
              { label: 'Marks & Gradebooks', href: `${basePath}/academics/examinations/marks`, icon: Edit2 },
              { label: 'Exam Timetable', href: `${basePath}/academics/examinations/timetable`, icon: Clock },
              {
                label: 'Results & Report Cards',
                href: `${basePath}/academics/examinations/report-cards`,
                icon: Award,
              },
            ],
          },
        ],
      },
      {
        label: 'Finance & Operations',
        items: [
          { label: 'Bursary & Finance', href: `${basePath}/bursary`, icon: DollarSign },
          { label: 'Campus Security', href: `${basePath}/security`, icon: ShieldCheck },
          { label: 'Website CMS', href: `${basePath}/website`, icon: Globe },
        ],
        subSections: [
          {
            key: 'communication',
            label: 'Communication',
            icon: MessageSquare,
            defaultHref: `${basePath}/communication`,
            matchPrefixes: [`${basePath}/communication`],
            items: [
              { label: 'Communication Hub', href: `${basePath}/communication`, icon: LayoutDashboard, exact: true },
              { label: 'Direct Messaging', href: `${basePath}/communication/internal`, icon: MessageSquare },
              { label: 'Broadcasts & Notices', href: `${basePath}/communication/broadcasts`, icon: Megaphone },
            ],
          },
        ],
      },
      {
        label: 'Campus Life',
        items: [],
        subSections: [
          {
            key: 'campus-life',
            label: 'Campus Services',
            icon: School,
            defaultHref: `${basePath}/welfare`,
            matchPrefixes: [
              `${basePath}/library`,
              `${basePath}/transport`,
              `${basePath}/hostel`,
              `${basePath}/health`,
              `${basePath}/welfare`,
              `${basePath}/events`,
              `${basePath}/resources`,
              `${basePath}/inventory`,
            ],
            items: [
              { label: 'Welfare & Discipline', href: `${basePath}/welfare`, icon: Scale },
              { label: 'Library', href: `${basePath}/library`, icon: Library },
              { label: 'Transport', href: `${basePath}/transport`, icon: Bus },
              { label: 'Hostel', href: `${basePath}/hostel`, icon: Home },
              { label: 'Health Center', href: `${basePath}/health`, icon: Stethoscope },
              { label: 'Events', href: `${basePath}/events`, icon: Trophy },
              { label: 'Resources & Inventory', href: `${basePath}/resources`, icon: Landmark },
            ],
          },
        ],
      },
      {
        label: 'System',
        items: [],
        subSections: [
          {
            key: 'system',
            label: 'Administration',
            icon: Settings,
            defaultHref: `${basePath}/settings`,
            matchPrefixes: [
              `${basePath}/users-roles`,
              `${basePath}/integrations`,
              `${basePath}/audit-logs`,
              `${basePath}/ai-assistant`,
              `${basePath}/settings`,
              `${basePath}/help`,
            ],
            items: [
              { label: 'Users & Roles', href: `${basePath}/users-roles`, icon: UsersRound },
              { label: 'Integrations', href: `${basePath}/integrations`, icon: Plug },
              { label: 'Audit Logs', href: `${basePath}/audit-logs`, icon: ShieldCheck },
              { label: 'AI Assistant', href: `${basePath}/ai-assistant`, icon: Brain },
              { label: 'Settings', href: `${basePath}/settings`, icon: Settings },
              { label: 'Help & Support', href: `${basePath}/help`, icon: HelpCircle },
            ],
          },
        ],
      },
    ],
    [pendingApprovalsCount],
  );

  // Full searchable index covering both primary items and deeper module sub-pages
  const searchableRoutes: NavItem[] = useMemo(
    () => [
      // Core nav items
      ...navSections.flatMap((section) => [
        ...section.items.map((item) => ({ ...item, category: section.label })),
        ...(section.subSections?.flatMap((sub) =>
          sub.items.map((item) => ({ ...item, category: sub.label })),
        ) ?? []),
      ]),
      // Deep module sub-routes for instant 1-click access via Quick Filter
      { label: 'Emergency Contacts', href: `${basePath}/parents/emergency`, icon: Heart, category: 'Parents' },
      { label: 'Family Groups', href: `${basePath}/parents/families`, icon: UsersRound, category: 'Parents' },
      { label: 'Student Relationships', href: `${basePath}/parents/relationships`, icon: Layers, category: 'Parents' },
      { label: 'Parent Communication', href: `${basePath}/parents/communication`, icon: MessageSquare, category: 'Parents' },
      { label: 'Parent Documents', href: `${basePath}/parents/documents`, icon: FileText, category: 'Parents' },
      { label: 'Parent Bulk Operations', href: `${basePath}/parents/bulk`, icon: LayoutGrid, category: 'Parents' },
      { label: 'Teacher Portal', href: `${basePath}/teachers/portal`, icon: LayoutDashboard, category: 'Staff' },
      { label: 'Recruitment', href: `${basePath}/staff/recruitment`, icon: Briefcase, category: 'Staff' },
      { label: 'Staff Applicants', href: `${basePath}/staff/applicants`, icon: UserPlus, category: 'Staff' },
      { label: 'Employees Directory', href: `${basePath}/staff/employees`, icon: Users, category: 'Staff' },
      { label: 'Non-Teaching Staff', href: `${basePath}/staff/non-teaching`, icon: Shield, category: 'Staff' },
      { label: 'Staff Positions', href: `${basePath}/staff/positions`, icon: BookOpen, category: 'Staff' },
      { label: 'Staff Leave', href: `${basePath}/staff/leave`, icon: Clock, category: 'Staff' },
      { label: 'Staff Performance', href: `${basePath}/staff/performance`, icon: BarChart3, category: 'Staff' },
      { label: 'Payroll', href: `${basePath}/staff/payroll`, icon: DollarSign, category: 'Staff' },
      { label: 'Contracts & Training', href: `${basePath}/staff/contracts`, icon: ClipboardList, category: 'Staff' },
      { label: 'Class Allocation', href: `${basePath}/students/allocation`, icon: Layers, category: 'Students' },
      { label: 'Student Transfers', href: `${basePath}/students/transfers`, icon: Bus, category: 'Students' },
      { label: 'Graduation', href: `${basePath}/students/graduation`, icon: GraduationCap, category: 'Students' },
      { label: 'Alumni', href: `${basePath}/students/alumni`, icon: UsersRound, category: 'Students' },
      { label: 'Academic Years', href: `${basePath}/academics/years`, icon: Calendar, category: 'Academics' },
      { label: 'Academic Terms', href: `${basePath}/academics/terms`, icon: Clock, category: 'Academics' },
      { label: 'Subjects', href: `${basePath}/academics/subjects`, icon: BookMarked, category: 'Academics' },
      { label: 'Subject Groups', href: `${basePath}/academics/subject-groups`, icon: LayoutGrid, category: 'Academics' },
      { label: 'Subject Offerings', href: `${basePath}/academics/offerings`, icon: ClipboardList, category: 'Academics' },
      { label: 'Streams & Assignments', href: `${basePath}/academics/streams`, icon: Users, category: 'Academics' },
      { label: 'Elective Approvals', href: `${basePath}/academics/electives`, icon: ShieldCheck, category: 'Academics' },
      { label: 'Houses', href: `${basePath}/academics/houses`, icon: Home, category: 'Academics' },
      { label: 'Learning Outcomes', href: `${basePath}/academics/outcomes`, icon: Award, category: 'Academics' },
      { label: 'Curriculum Coverage', href: `${basePath}/academics/coverage`, icon: BarChart3, category: 'Academics' },
      { label: 'Teacher Allocation', href: `${basePath}/academics/teacher-allocation`, icon: UsersRound, category: 'Academics' },
      { label: 'Assessment Rules', href: `${basePath}/academics/assessment-rules`, icon: ClipboardList, category: 'Academics' },
      { label: 'Grading Systems', href: `${basePath}/academics/grading`, icon: BarChart3, category: 'Academics' },
      { label: 'Promotion Rules', href: `${basePath}/academics/promotion-rules`, icon: TrendingUp, category: 'Academics' },
      { label: 'Graduation Rules', href: `${basePath}/academics/graduation-rules`, icon: GraduationCap, category: 'Academics' },
      { label: 'Assessment Categories', href: `${basePath}/academics/examinations/categories`, icon: Layers, category: 'Examinations' },
      { label: 'Examinations List', href: `${basePath}/academics/examinations/list`, icon: FlaskConical, category: 'Examinations' },
      { label: 'Invigilation', href: `${basePath}/academics/examinations/invigilation`, icon: UsersRound, category: 'Examinations' },
      { label: 'Gradebooks', href: `${basePath}/academics/examinations/gradebooks`, icon: BookOpen, category: 'Examinations' },
      { label: 'Moderation', href: `${basePath}/academics/examinations/moderation`, icon: ClipboardList, category: 'Examinations' },
      { label: 'Exam Approval Workflow', href: `${basePath}/academics/examinations/approval`, icon: ShieldCheck, category: 'Examinations' },
      { label: 'Result Publication', href: `${basePath}/academics/examinations/publish`, icon: FileText, category: 'Examinations' },
      { label: 'GPA & Rankings', href: `${basePath}/academics/examinations/gpa`, icon: BarChart3, category: 'Examinations' },
      { label: 'Transcripts', href: `${basePath}/academics/examinations/transcripts`, icon: FileText, category: 'Examinations' },
      { label: 'SMS', href: `${basePath}/communication/sms`, icon: Phone, category: 'Communication' },
      { label: 'Email', href: `${basePath}/communication/email`, icon: Mail, category: 'Communication' },
      { label: 'Push Notifications', href: `${basePath}/communication/push`, icon: Bell, category: 'Communication' },
      { label: 'Notice Board', href: `${basePath}/communication/notice-board`, icon: Layers, category: 'Communication' },
      { label: 'Emergency Alerts', href: `${basePath}/communication/emergency`, icon: AlertTriangle, category: 'Communication' },
      { label: 'Message Templates', href: `${basePath}/communication/templates`, icon: FileText, category: 'Communication' },
      { label: 'Check-In Kiosk', href: `${basePath}/security/checkin`, icon: Clock, category: 'Security' },
      { label: 'Gate Scanner', href: `${basePath}/security?tab=scanner`, icon: Shield, category: 'Security' },
      { label: 'Access Logs', href: `${basePath}/security?tab=logs`, icon: ClipboardList, category: 'Security' },
      { label: 'Inventory Management', href: `${basePath}/inventory`, icon: Package, category: 'Campus' },
      { label: 'Media Library', href: `${basePath}/website?tab=media`, icon: ImageIcon, category: 'Website' },
      { label: 'News & Events Manager', href: `${basePath}/website?tab=news-manager`, icon: Newspaper, category: 'Website' },
      { label: 'SEO & Analytics', href: `${basePath}/website?tab=seo`, icon: TrendingUp, category: 'Website' },
    ],
    [navSections],
  );

  const normalizedPath = pathname.startsWith(`/${tenantSlug}`)
    ? pathname.slice(`/${tenantSlug}`.length) || '/'
    : pathname;

  const currentTab = searchParams.get('tab');
  const isActive = (href: string, exact = false) => {
    const [hrefPath, hrefQuery] = href.split('?');
    const pathMatch = exact
      ? normalizedPath === hrefPath
      : normalizedPath === hrefPath || normalizedPath.startsWith(hrefPath + '/');
    if (!pathMatch) return false;
    if (hrefQuery) {
      const targetTab = new URLSearchParams(hrefQuery).get('tab');
      return targetTab ? currentTab === targetTab : true;
    }
    return true;
  };

  const isSubSectionActive = (sub: NavSubSection) => {
    if (sub.excludePrefixes?.some((ex) => normalizedPath === ex || normalizedPath.startsWith(ex + '/'))) {
      return false;
    }
    if (sub.matchPrefixes?.some((p) => normalizedPath === p || normalizedPath.startsWith(p + '/'))) {
      return true;
    }
    return sub.items.some((item) => isActive(item.href, item.exact));
  };

  function toggleSubMenu(key: string, currentlyOpen: boolean) {
    setManualToggles((prev) => ({ ...prev, [key]: !currentlyOpen }));
  }

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredSearchResults = useMemo(() => {
    if (!trimmedQuery) return [];
    const seen = new Set<string>();
    return searchableRoutes.filter((item) => {
      const matches =
        item.label.toLowerCase().includes(trimmedQuery) ||
        (item.category?.toLowerCase().includes(trimmedQuery) ?? false);
      if (!matches || seen.has(item.href)) return false;
      seen.add(item.href);
      return true;
    });
  }, [trimmedQuery, searchableRoutes]);

  const accentStyle = primaryColor
    ? ({ '--tenant-accent': primaryColor } as React.CSSProperties)
    : {};

  const resolveHref = (href: string) =>
    pathname.startsWith(`/${tenantSlug}`) ? `/${tenantSlug}${href}` : href;

  const renderNavItem = (item: NavItem, showCategory = false) => {
    const targetHref = resolveHref(item.href);
    const active = isActive(item.href, item.exact);
    return (
      <Link
        key={`${item.href}-${item.label}`}
        href={targetHref}
        onClick={() => {
          if (trimmedQuery) setSearchQuery('');
        }}
        title={isCollapsed ? item.label : undefined}
        className={cn(
          'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 group relative',
          active
            ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]'
            : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]',
        )}
      >
        <item.icon
          className={cn(
            'w-[17px] h-[17px] flex-shrink-0 transition-colors',
            active
              ? 'text-[hsl(var(--accent))]'
              : 'text-[hsl(var(--text-tertiary))] group-hover:text-[hsl(var(--text-secondary))]',
          )}
        />
        {!isCollapsed && (
          <>
            <span className="truncate flex-1">{item.label}</span>
            {showCategory && item.category && (
              <span className="text-[10px] text-[hsl(var(--text-tertiary))] shrink-0">
                {item.category}
              </span>
            )}
            {item.badge !== undefined && (
              <span className="ml-auto flex-shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[hsl(var(--accent))] text-white tabular-nums">
                {item.badge}
              </span>
            )}
            {active && item.badge === undefined && !showCategory && (
              <div className="ml-auto w-1.5 h-1.5 rounded-full bg-[hsl(var(--accent))]" />
            )}
          </>
        )}
        {isCollapsed && (
          <span className="pointer-events-none absolute left-full ml-3 hidden group-hover:flex items-center px-2.5 py-1.5 rounded-lg bg-[hsl(var(--bg-elevated))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] whitespace-nowrap shadow-lg z-50">
            {item.label}
          </span>
        )}
      </Link>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full" style={accentStyle}>
      {/* School Logo / Name */}
      <div className="flex items-center h-16 px-4 border-b border-[hsl(var(--border))] flex-shrink-0">
        <div className="flex items-center gap-3 overflow-hidden w-full">
          <div
            className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center"
            style={{
              background: primaryColor ? `${primaryColor}20` : 'hsl(var(--accent) / 0.15)',
            }}
          >
            <School
              className="w-4 h-4"
              style={{ color: primaryColor || 'hsl(var(--accent))' }}
            />
          </div>
          {!isCollapsed && (
            <div className="animate-fade-in min-w-0 flex-1">
              <h2 className="text-sm font-bold text-[hsl(var(--text-primary))] truncate">
                {tenantName}
              </h2>
              <p className="text-[10px] text-[hsl(var(--text-tertiary))] font-medium uppercase tracking-wider">
                School Admin
              </p>
            </div>
          )}
        </div>
        <button
          onClick={closeMobile}
          aria-label="Close navigation"
          className="lg:hidden ml-auto p-1.5 rounded-lg hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] flex-shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Filter */}
      {!isCollapsed && (
        <div className="px-3 pt-3 pb-1 flex-shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Jump to page or setting..."
              aria-label="Filter navigation menus"
              className="w-full h-8 pl-8 pr-7 rounded-lg bg-[hsl(var(--bg-tertiary)/0.7)] border border-[hsl(var(--border))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 py-2.5 px-2.5 overflow-y-auto space-y-2 scrollbar-thin">
        {trimmedQuery && !isCollapsed ? (
          <div className="space-y-0.5">
            <p className="px-3 mb-1.5 mt-1 text-[10px] font-semibold text-[hsl(var(--text-tertiary))] uppercase tracking-widest">
              Matching Menus ({filteredSearchResults.length})
            </p>
            {filteredSearchResults.length === 0 ? (
              <p className="px-3 py-6 text-xs text-center text-[hsl(var(--text-tertiary))]">
                No menu matches &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              filteredSearchResults.map((item) => renderNavItem(item, true))
            )}
          </div>
        ) : (
          navSections.map((section) => (
            <div key={section.label} className="space-y-0.5">
              {!isCollapsed && (
                <p className="px-3 mb-1 mt-2.5 text-[10px] font-semibold text-[hsl(var(--text-tertiary))] uppercase tracking-widest">
                  {section.label}
                </p>
              )}
              {isCollapsed && <div className="my-2 mx-3 border-t border-[hsl(var(--border)/0.4)]" />}

              {section.subSections?.map((sub) => {
                const hasActive = isSubSectionActive(sub);
                const isOpen = manualToggles[sub.key] ?? hasActive;

                if (isCollapsed) {
                  return (
                    <Link
                      key={sub.key}
                      href={resolveHref(sub.defaultHref)}
                      title={sub.label}
                      className={cn(
                        'flex items-center justify-center p-2.5 rounded-lg transition-all duration-150 group relative',
                        hasActive
                          ? 'bg-[hsl(var(--accent)/0.12)] text-[hsl(var(--accent))]'
                          : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]',
                      )}
                    >
                      <sub.icon className="w-[18px] h-[18px]" />
                      <span className="pointer-events-none absolute left-full ml-3 hidden group-hover:flex items-center px-2.5 py-1.5 rounded-lg bg-[hsl(var(--bg-elevated))] border border-[hsl(var(--border))] text-xs font-medium text-[hsl(var(--text-primary))] whitespace-nowrap shadow-lg z-50">
                        {sub.label}
                      </span>
                    </Link>
                  );
                }

                return (
                  <div key={sub.key}>
                    <button
                      type="button"
                      onClick={() => toggleSubMenu(sub.key, isOpen)}
                      aria-expanded={isOpen}
                      className={cn(
                        'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 group',
                        hasActive
                          ? 'text-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.06)]'
                          : 'text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]',
                      )}
                    >
                      <sub.icon
                        className={cn(
                          'w-[17px] h-[17px] flex-shrink-0',
                          hasActive
                            ? 'text-[hsl(var(--accent))]'
                            : 'text-[hsl(var(--text-tertiary))] group-hover:text-[hsl(var(--text-secondary))]',
                        )}
                      />
                      <span className="flex-1 text-left truncate">{sub.label}</span>
                      <ChevronDown
                        className={cn(
                          'w-3.5 h-3.5 transition-transform duration-200 text-[hsl(var(--text-tertiary))]',
                          isOpen && 'rotate-180',
                        )}
                      />
                    </button>
                    {isOpen && (
                      <div className="space-y-0.5 pl-3.5 mt-0.5 border-l border-[hsl(var(--border)/0.6)] ml-4">
                        {sub.items.map((item) => renderNavItem(item))}
                      </div>
                    )}
                  </div>
                );
              })}

              {section.items.length > 0 && (
                <div className="space-y-0.5">{section.items.map((item) => renderNavItem(item))}</div>
              )}
            </div>
          ))
        )}
      </nav>

      {/* Collapse Toggle (desktop only) */}
      <div className="border-t border-[hsl(var(--border))] p-2.5 flex-shrink-0 hidden lg:block">
        <button
          onClick={toggleCollapsed}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all duration-200 text-xs"
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <>
              <ChevronLeft className="w-4 h-4" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Overlay Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden animate-fade-in"
          onClick={closeMobile}
        />
      )}

      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'fixed left-0 top-0 bottom-0 z-40 hidden lg:flex flex-col border-r border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] transition-all duration-300 ease-in-out',
          isCollapsed ? 'w-[68px]' : 'w-[260px]',
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <aside
        className={cn(
          'fixed left-0 top-0 bottom-0 z-50 flex flex-col w-[280px] border-r border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] transition-transform duration-300 ease-in-out lg:hidden',
          isMobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {sidebarContent}
      </aside>
    </>
  );
}
