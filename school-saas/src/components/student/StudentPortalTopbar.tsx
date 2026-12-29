'use client';

import { useMemo, useState, useTransition } from 'react';
import {
  Bell,
  HelpCircle,
  Search,
  Menu,
  ChevronDown,
  User,
  Settings,
  LogOut,
  Loader2,
  CheckCheck,
  X,
  BookOpen,
  ClipboardList,
  BookMarked,
  Megaphone,
  Send,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { signOut } from '@/app/[tenant]/login/actions';
import { sanitizeRelativePath } from '@/lib/tenant-url';
import { useSidebar } from '@/components/tenant/sidebar-provider';
import { ThemeToggle } from '@/components/theme-provider';
import { submitSupportTicketAction } from '@/lib/actions/student-portal';
import type {
  StudentNotificationItem,
  StudentPortalBundle,
  StudentPortalTab,
} from '@/lib/types/student-portal';
import { cn } from '@/lib/utils';

interface StudentPortalTopbarProps {
  bundle: StudentPortalBundle;
  notifications: StudentNotificationItem[];
  onMarkAllNotificationsRead: () => void;
  onSelectTab: (tab: StudentPortalTab) => void;
}

export function StudentPortalTopbar({
  bundle,
  notifications,
  onMarkAllNotificationsRead,
  onSelectTab,
}: StudentPortalTopbarProps) {
  const { toggleMobile, toggleCollapsed, isCollapsed } = useSidebar();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportDetails, setSupportDetails] = useState('');
  const [supportFeedback, setSupportFeedback] = useState<string | null>(null);
  const [isSendingTicket, startTicketTransition] = useTransition();
  const [isSigningOut, startSignOut] = useTransition();

  const unreadCount = notifications.filter((n) => !n.read).length;

  const initials = bundle.student.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      id: string;
      title: string;
      subtitle: string;
      tab: StudentPortalTab;
      kind: 'course' | 'assignment' | 'library' | 'notice';
    }> = [];

    for (const c of bundle.courses) {
      if (
        c.subjectName.toLowerCase().includes(q) ||
        c.courseCode.toLowerCase().includes(q) ||
        c.teacherName.toLowerCase().includes(q)
      ) {
        results.push({
          id: c.id,
          title: c.subjectName,
          subtitle: `${c.courseCode} · ${c.teacherName}`,
          tab: 'courses',
          kind: 'course',
        });
      }
    }

    for (const a of bundle.assignments) {
      if (a.title.toLowerCase().includes(q) || a.subject.toLowerCase().includes(q)) {
        results.push({
          id: a.id,
          title: a.title,
          subtitle: `${a.subject} · ${a.dueDate}`,
          tab: 'assignments',
          kind: 'assignment',
        });
      }
    }

    for (const b of bundle.libraryBooks) {
      if (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      ) {
        results.push({
          id: b.id,
          title: b.title,
          subtitle: `Library · ${b.author}`,
          tab: 'library',
          kind: 'library',
        });
      }
    }

    for (const n of bundle.announcements) {
      if (n.title.toLowerCase().includes(q) || n.category.toLowerCase().includes(q)) {
        results.push({
          id: n.id,
          title: n.title,
          subtitle: `Announcement · ${n.dateLabel}`,
          tab: 'messages',
          kind: 'notice',
        });
      }
    }

    return results.slice(0, 7);
  }, [searchQuery, bundle]);

  function handleSignOut() {
    startSignOut(async () => {
      const res = await signOut(bundle.school.slug);
      window.location.replace(sanitizeRelativePath(res?.redirectTo, '/'));
    });
  }

  function handleSubmitSupport(e: React.FormEvent) {
    e.preventDefault();
    startTicketTransition(async () => {
      const res = await submitSupportTicketAction(
        bundle.school.slug,
        supportSubject,
        supportDetails,
      );
      setSupportFeedback(res.message);
      if (res.success) {
        setSupportSubject('');
        setSupportDetails('');
        setTimeout(() => {
          setShowSupportModal(false);
          setSupportFeedback(null);
        }, 1200);
      }
    });
  }

  return (
    <>
      <header className="sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 no-print">
        <div className="flex items-center h-full px-4 sm:px-6 gap-3">
          <button
            type="button"
            onClick={toggleMobile}
            className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={toggleCollapsed}
            className="hidden lg:flex p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setShowSearchResults(true)}
              onBlur={() => setTimeout(() => setShowSearchResults(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSearchResults(true);
              }}
              placeholder="Search courses, assignments, or resources..."
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0B2253] dark:focus:border-amber-400 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {showSearchResults && searchQuery.trim() && (
              <div className="absolute left-0 right-0 top-11 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden z-50">
                {searchHits.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                    No matching courses, assignments, books, or notices.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                    {searchHits.map((hit) => (
                      <button
                        key={`${hit.kind}-${hit.id}`}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onSelectTab(hit.tab);
                          setShowSearchResults(false);
                          setSearchQuery('');
                        }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        {hit.kind === 'course' ? (
                          <BookOpen className="w-4 h-4 text-[#0B2253] dark:text-amber-400 flex-shrink-0" />
                        ) : hit.kind === 'assignment' ? (
                          <ClipboardList className="w-4 h-4 text-amber-600 flex-shrink-0" />
                        ) : hit.kind === 'library' ? (
                          <BookMarked className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                        ) : (
                          <Megaphone className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {hit.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {hit.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 ml-auto shrink-0">
            <ThemeToggle />

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((prev) => !prev);
                  setShowProfileMenu(false);
                }}
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 top-11 w-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Portal Notifications
                    </span>
                    <button
                      type="button"
                      onClick={onMarkAllNotificationsRead}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B2253] dark:text-amber-400 hover:underline"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark all read
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                    {notifications.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(item.targetTab);
                          setShowNotifications(false);
                        }}
                        className={cn(
                          'w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors',
                          !item.read && 'bg-amber-50/40 dark:bg-amber-950/15',
                        )}
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                          {item.message}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-1">{item.time}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowSupportModal(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>Help &amp; Support</span>
            </button>

            <div className="relative pl-2 border-l border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((prev) => !prev);
                  setShowNotifications(false);
                }}
                className="flex items-center gap-2.5 py-1 px-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-[#0B2253] text-white flex items-center justify-center text-xs font-bold overflow-hidden flex-shrink-0 ring-2 ring-amber-400/50">
                  {bundle.student.avatarUrl ? (
                    <img
                      src={bundle.student.avatarUrl}
                      alt={bundle.student.fullName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{initials}</span>
                  )}
                </div>
                <div className="hidden md:block text-left">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight max-w-[150px] truncate">
                    {bundle.student.fullName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight max-w-[200px] truncate tabular-nums">
                    {bundle.student.className} · ID: {bundle.student.admissionNumber}
                  </p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden md:block" />
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 top-12 w-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-50 p-1.5">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {bundle.student.fullName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                      {bundle.student.admissionNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('profile');
                      setShowProfileMenu(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <User className="w-4 h-4" />
                    My Profile &amp; Digital ID
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('profile');
                      setShowProfileMenu(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Settings className="w-4 h-4" />
                    Account &amp; Security
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={isSigningOut}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50"
                  >
                    {isSigningOut ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogOut className="w-4 h-4" />
                    )}
                    {isSigningOut ? 'Signing out...' : 'Sign Out'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {showSupportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#0B2253] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Student Help &amp; ICT Support Desk</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  {bundle.school.name} · Academic &amp; Portal Assistance
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSupportModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200"
                aria-label="Close help modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitSupport} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">Bursar &amp; Fee Desk</p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">{bundle.school.bursarEmail}</p>
                  <p className="text-slate-500 dark:text-slate-400">{bundle.school.bursarPhone}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">ICT &amp; Records Support</p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">{bundle.school.bursarHours}</p>
                  <p className="text-slate-500 dark:text-slate-400">{bundle.school.bursarLocation}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Subject / Issue Category
                </label>
                <input
                  type="text"
                  required
                  value={supportSubject}
                  onChange={(e) => setSupportSubject(e.target.value)}
                  placeholder="e.g. Report card discrepancy, Portal access, Library inquiry"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Details
                </label>
                <textarea
                  rows={4}
                  required
                  value={supportDetails}
                  onChange={(e) => setSupportDetails(e.target.value)}
                  placeholder="Describe what you need help with..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              {supportFeedback && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {supportFeedback}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSupportModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSendingTicket}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F5B700] hover:bg-amber-400 text-[#0B2253] text-xs font-bold transition-colors disabled:opacity-60"
                >
                  {isSendingTicket ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Submit Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
