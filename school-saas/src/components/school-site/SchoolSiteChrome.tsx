'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  GraduationCap,
  Mail,
  MapPin,
  Menu,
  Phone,
  Send,
  User,
  Users,
  X,
} from 'lucide-react';
import type { PublicCalendarEvent, PublicTenant } from '@/lib/public-tenant';
import { tenantPath } from '@/lib/tenant-url';
import { submitSchoolInquiry } from '@/app/actions/school-public';
import { SchoolCrestLogo } from './SchoolCrestLogo';
import { formatEventTime, formatReadableDate } from './school-site-utils';

export interface SchoolSiteChromeControls {
  openCalendarModal: () => void;
  openContactModal: (defaultTopic?: string) => void;
}

interface SchoolSiteChromeProps {
  tenant: PublicTenant;
  calendarEvents: PublicCalendarEvent[];
  activeNav: 'home' | 'about' | 'academics' | 'admissions' | 'news' | 'contact';
  onPrincipalWelcome?: () => void;
  onDiscoverSelect?: (key: 'academics' | 'student_life' | 'campus') => void;
  children: (controls: SchoolSiteChromeControls) => React.ReactNode;
}

export function SchoolSiteChrome({
  tenant,
  calendarEvents,
  activeNav,
  onPrincipalWelcome,
  onDiscoverSelect,
  children,
}: SchoolSiteChromeProps) {
  const schoolName = tenant.name || 'Greenwood High School';
  const schoolLocation =
    [tenant.city, tenant.country].filter(Boolean).join(', ') ||
    'Freetown, Sierra Leone';
  const schoolPhone = tenant.contact_phone || '+232 76 123 456';
  const schoolEmail =
    tenant.contact_email || `info@${tenant.slug.toLowerCase()}.sl`;
  const schoolAddress =
    [tenant.address, tenant.city, tenant.country].filter(Boolean).join(', ') ||
    `12 Education Drive, ${schoolLocation}`;

  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoLoadError, setLogoLoadError] = useState(false);
  const headerRef = useRef<HTMLDivElement | null>(null);

  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [calendarCategoryFilter, setCalendarCategoryFilter] =
    useState<string>('All');

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [inquiryName, setInquiryName] = useState('');
  const [inquiryEmail, setInquiryEmail] = useState('');
  const [inquiryPhone, setInquiryPhone] = useState('');
  const [inquiryTopic, setInquiryTopic] = useState('Admissions 2027 Inquiry');
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [inquirySubmitting, setInquirySubmitting] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);
  const [inquirySuccessCode, setInquirySuccessCode] = useState<string | null>(
    null
  );

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        headerRef.current &&
        !headerRef.current.contains(event.target as Node)
      ) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenDropdown(null);
        setMobileMenuOpen(false);
        setCalendarModalOpen(false);
        setContactModalOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const displayCalendarEvents: PublicCalendarEvent[] = useMemo(() => {
    if (calendarEvents.length > 0) return calendarEvents;
    return [
      {
        id: 'cal-1',
        title: 'Annual Speech and Prize Giving Day',
        description:
          'Recognition of scholar achievement, character awards, and keynote address for families.',
        category: 'Academic',
        start_date: '2026-12-15',
        end_date: '2026-12-15',
        start_time: '09:30:00',
        end_time: '13:00:00',
        is_all_day: false,
        location: 'Main Assembly Hall',
      },
      {
        id: 'cal-2',
        title: 'End-of-Term School Closure & Holiday Break',
        description:
          'Campus closes for mid-year holiday break. Boarding and day schedules pause.',
        category: 'Holiday',
        start_date: '2026-12-19',
        end_date: '2027-01-04',
        start_time: null,
        end_time: null,
        is_all_day: true,
        location: null,
      },
      {
        id: 'cal-3',
        title: 'Admissions 2027 Entrance Assessment',
        description:
          'Placement assessments in English, Mathematics, and General Aptitude for incoming applicants.',
        category: 'Examinations',
        start_date: '2027-01-16',
        end_date: '2027-01-16',
        start_time: '08:30:00',
        end_time: '12:30:00',
        is_all_day: false,
        location: 'Academic Block A',
      },
      {
        id: 'cal-4',
        title: 'Inter-School Football Tournament Finals',
        description:
          'Regional secondary schools tournament hosted on the main sports pitch.',
        category: 'Sports',
        start_date: '2027-01-23',
        end_date: '2027-01-23',
        start_time: '14:00:00',
        end_time: '17:30:00',
        is_all_day: false,
        location: 'School Sports Field',
      },
    ];
  }, [calendarEvents]);

  const calendarCategories = useMemo(() => {
    const cats = new Set<string>(['All']);
    displayCalendarEvents.forEach((ev) => cats.add(ev.category));
    return Array.from(cats);
  }, [displayCalendarEvents]);

  const filteredCalendarEvents = useMemo(() => {
    if (calendarCategoryFilter === 'All') return displayCalendarEvents;
    return displayCalendarEvents.filter(
      (ev) => ev.category === calendarCategoryFilter
    );
  }, [displayCalendarEvents, calendarCategoryFilter]);

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInquirySubmitting(true);
    setInquiryError(null);
    const res = await submitSchoolInquiry({
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      senderName: inquiryName,
      senderEmail: inquiryEmail,
      senderPhone: inquiryPhone,
      topic: inquiryTopic,
      message: inquiryMessage,
    });
    setInquirySubmitting(false);

    if (!res.success) {
      setInquiryError(res.error || 'Could not submit inquiry.');
      return;
    }

    setInquirySuccessCode(res.referenceCode || 'SUBMITTED');
    setInquiryMessage('');
  };

  const openContactModal = (defaultTopic?: string) => {
    if (defaultTopic) {
      setInquiryTopic(defaultTopic);
    }
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    setContactModalOpen(true);
  };

  const openCalendarModal = () => {
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    setCalendarModalOpen(true);
  };

  const scrollToSection = (id: string, fallbackHref: string) => {
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.location.href = fallbackHref;
    }
  };

  const homeHref = tenantPath(tenant.slug, '/');
  const aboutHref = tenantPath(tenant.slug, '/about');
  const academicsHref = tenantPath(tenant.slug, '/academics');
  const admissionsHref = tenantPath(tenant.slug, '/admissions');
  const applyHref = tenantPath(tenant.slug, '/apply');
  const statusHref = tenantPath(tenant.slug, '/apply/status');
  const newsHref = tenantPath(tenant.slug, '/news');

  const navMenus: Array<{
    key: 'about' | 'academics' | 'admissions' | 'student-life' | 'news';
    label: string;
    isActive: boolean;
    items: Array<{ label: string; href?: string; onClick?: () => void }>;
  }> = [
    {
      key: 'about',
      label: 'About Us',
      isActive: activeNav === 'about',
      items: [
        { label: 'About Our School', href: aboutHref },
        {
          label: "Principal's Welcome",
          href: onPrincipalWelcome ? undefined : `${aboutHref}#principal`,
          onClick: onPrincipalWelcome
            ? () => {
                setOpenDropdown(null);
                onPrincipalWelcome();
              }
            : undefined,
        },
        {
          label: 'Mission, Vision & Values',
          href:
            activeNav === 'about'
              ? '#mission-vision'
              : `${aboutHref}#mission-vision`,
        },
        {
          label: 'Leadership & Administration',
          href:
            activeNav === 'about' ? '#leadership' : `${aboutHref}#leadership`,
        },
      ],
    },
    {
      key: 'academics',
      label: 'Academics',
      isActive: activeNav === 'academics',
      items: [
        {
          label: 'Curriculum & Programs',
          href: onDiscoverSelect ? undefined : academicsHref,
          onClick: onDiscoverSelect
            ? () => {
                setOpenDropdown(null);
                onDiscoverSelect('academics');
              }
            : undefined,
        },
        {
          label: 'Academic Calendar',
          onClick: openCalendarModal,
        },
        { label: 'Academics Overview', href: academicsHref },
      ],
    },
    {
      key: 'admissions',
      label: 'Admissions',
      isActive: activeNav === 'admissions',
      items: [
        { label: 'Admissions Overview', href: admissionsHref },
        { label: 'Apply Online (2027)', href: applyHref },
        { label: 'Check Application Status', href: statusHref },
        {
          label: 'Request Admissions Info',
          onClick: () => openContactModal('Admissions 2027 Inquiry'),
        },
      ],
    },
    {
      key: 'student-life',
      label: 'Student Life',
      isActive: false,
      items: [
        {
          label: 'Athletics & Clubs',
          href: onDiscoverSelect ? undefined : `${homeHref}#discover`,
          onClick: onDiscoverSelect
            ? () => {
                setOpenDropdown(null);
                onDiscoverSelect('student_life');
              }
            : undefined,
        },
        {
          label: 'Our Campus',
          href: onDiscoverSelect ? undefined : `${homeHref}#discover`,
          onClick: onDiscoverSelect
            ? () => {
                setOpenDropdown(null);
                onDiscoverSelect('campus');
              }
            : undefined,
        },
      ],
    },
    {
      key: 'news',
      label: 'News & Events',
      isActive: activeNav === 'news',
      items: [
        {
          label: 'Latest School News',
          onClick: () => scrollToSection('news', `${homeHref}#news`),
        },
        {
          label: 'Academic Calendar',
          onClick: openCalendarModal,
        },
        { label: 'News Archive', href: newsHref },
      ],
    },
  ];

  return (
    <div
      id="top"
      className="font-school-sans min-h-screen bg-white text-[#1E293B] antialiased selection:bg-[#F5B82E]/30 selection:text-[#0A224E]"
    >
      {/* ── Top Utility Bar (#0A224E) ───────────────────────────────────────── */}
      <div className="bg-[#0A224E] text-white border-b border-[#16366B]">
        <div className="flex h-10 w-full items-center justify-between px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 text-[12.5px]">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <a
              href={`tel:${schoolPhone.replace(/\s+/g, '')}`}
              className="inline-flex items-center gap-1.5 text-slate-100 hover:text-[#F5B82E] transition-colors whitespace-nowrap tabular-nums"
            >
              <Phone className="h-3.5 w-3.5 shrink-0 text-[#F5B82E]" />
              <span>{schoolPhone}</span>
            </a>
            <span className="hidden sm:inline text-white/25" aria-hidden="true">
              |
            </span>
            <a
              href={`mailto:${schoolEmail}`}
              className="hidden sm:inline-flex items-center gap-1.5 text-slate-100 hover:text-[#F5B82E] transition-colors truncate"
            >
              <Mail className="h-3.5 w-3.5 shrink-0 text-[#F5B82E]" />
              <span className="truncate">{schoolEmail}</span>
            </a>
          </div>

          <div className="flex items-center gap-4 sm:gap-6 shrink-0">
            <Link
              href={tenantPath(tenant.slug, '/login?portal=parent')}
              className="inline-flex items-center gap-1.5 text-slate-100 hover:text-[#F5B82E] transition-colors whitespace-nowrap font-medium"
            >
              <User className="h-3.5 w-3.5 text-slate-200" />
              <span className="hidden md:inline">Parent Portal</span>
              <span className="md:hidden">Parent</span>
            </Link>
            <Link
              href={tenantPath(tenant.slug, '/login?portal=student')}
              className="inline-flex items-center gap-1.5 text-slate-100 hover:text-[#F5B82E] transition-colors whitespace-nowrap font-medium"
            >
              <GraduationCap className="h-3.5 w-3.5 text-slate-200" />
              <span className="hidden md:inline">Student Portal</span>
              <span className="md:hidden">Student</span>
            </Link>
            <Link
              href={tenantPath(tenant.slug, '/login?portal=staff')}
              className="inline-flex items-center gap-1.5 text-slate-100 hover:text-[#F5B82E] transition-colors whitespace-nowrap font-medium"
            >
              <Users className="h-3.5 w-3.5 text-slate-200" />
              <span className="hidden sm:inline">Staff Login</span>
              <span className="sm:hidden">Staff</span>
            </Link>
          </div>
        </div>
      </div>

      {/* ── Main Navigation Header (White) ──────────────────────────────────── */}
      <header
        ref={headerRef}
        className="sticky top-0 z-40 bg-white/98 backdrop-blur-md border-b border-slate-200 shadow-[0_1px_3px_rgba(10,34,78,0.06)]"
      >
        <div className="flex h-[84px] w-full items-center justify-between gap-4 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20">
          <Link
            href={homeHref}
            className="flex items-center gap-3 min-w-0 shrink-0 group"
          >
            {tenant.logo_url && !logoLoadError ? (
              <img
                src={tenant.logo_url}
                alt={`${schoolName} crest`}
                referrerPolicy="no-referrer"
                onError={() => setLogoLoadError(true)}
                className="h-14 w-14 rounded-lg object-contain shrink-0"
              />
            ) : (
              <SchoolCrestLogo className="h-14 w-14 shrink-0 transition-transform duration-200 group-hover:scale-[1.03]" />
            )}
            <div className="min-w-0">
              <div className="font-school-serif text-[16px] sm:text-[18px] font-extrabold uppercase tracking-tight text-[#0A224E] leading-[1.08] max-w-[220px] xl:max-w-[280px] truncate">
                {schoolName}
              </div>
              <div className="font-school-serif italic text-[12px] sm:text-[13px] text-[#1E3A5F] mt-0.5 truncate">
                {schoolLocation}
              </div>
            </div>
          </Link>

          <nav
            className="hidden lg:flex items-center gap-5 xl:gap-6 text-[14px] font-medium text-[#1E293B]"
            aria-label="Primary school navigation"
          >
            {activeNav === 'home' ? (
              <button
                type="button"
                onClick={() => scrollToSection('top', homeHref)}
                className="py-1.5 font-semibold text-[#0A224E] border-b-[2.5px] border-[#F5B82E] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Home
              </button>
            ) : (
              <Link
                href={homeHref}
                className="py-1.5 text-[#1E293B] hover:text-[#0A224E] whitespace-nowrap shrink-0 transition-colors"
              >
                Home
              </Link>
            )}

            {navMenus.map((menu) => {
              const isOpen = openDropdown === menu.key;
              return (
                <div key={menu.key} className="relative">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    onClick={() =>
                      setOpenDropdown((prev) =>
                        prev === menu.key ? null : menu.key
                      )
                    }
                    className={`inline-flex items-center gap-1 py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      menu.isActive
                        ? 'font-semibold text-[#B47D12] border-b-[2.5px] border-[#F5B82E]'
                        : isOpen
                        ? 'text-[#0A224E] font-semibold'
                        : 'text-[#1E293B] hover:text-[#0A224E]'
                    }`}
                  >
                    <span>{menu.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        menu.isActive
                          ? 'text-[#B47D12]'
                          : isOpen
                          ? 'text-[#0A224E]'
                          : 'text-slate-500'
                      } ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-full mt-2 w-56 rounded-xl border border-slate-200 bg-white py-2 shadow-xl z-50"
                    >
                      {menu.items.map((item) =>
                        item.href && !item.onClick ? (
                          <Link
                            key={item.label}
                            href={item.href}
                            onClick={() => setOpenDropdown(null)}
                            className="flex items-center justify-between px-4 py-2.5 text-[13.5px] font-medium text-[#1E293B] hover:bg-slate-50 hover:text-[#0A224E] transition-colors"
                          >
                            <span>{item.label}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                          </Link>
                        ) : (
                          <button
                            key={item.label}
                            type="button"
                            onClick={item.onClick}
                            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[13.5px] font-medium text-[#1E293B] hover:bg-slate-50 hover:text-[#0A224E] transition-colors cursor-pointer"
                          >
                            <span>{item.label}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => openContactModal()}
              className="py-1.5 text-[#1E293B] hover:text-[#0A224E] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              Contact
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href={applyHref}
              className="hidden sm:inline-flex items-center justify-center rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-6 py-2.5 text-[14px] font-bold text-[#0A224E] shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              Apply Now
            </Link>
            <button
              type="button"
              aria-label={
                mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'
              }
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-[#0A224E] hover:bg-slate-100 cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 shadow-lg">
            <div className="space-y-1">
              <Link
                href={homeHref}
                onClick={() => setMobileMenuOpen(false)}
                className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                  activeNav === 'home'
                    ? 'font-semibold text-[#0A224E] bg-[#F5B82E]/15'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                Home
              </Link>
              <Link
                href={aboutHref}
                onClick={() => setMobileMenuOpen(false)}
                className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                  activeNav === 'about'
                    ? 'font-semibold text-[#0A224E] bg-[#F5B82E]/15'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                About Us
              </Link>
              <button
                type="button"
                onClick={openCalendarModal}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Academic Calendar
              </button>
              <Link
                href={academicsHref}
                onClick={() => setMobileMenuOpen(false)}
                className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                  activeNav === 'academics'
                    ? 'font-semibold text-[#0A224E] bg-[#F5B82E]/15'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                Academics
              </Link>
              <Link
                href={admissionsHref}
                onClick={() => setMobileMenuOpen(false)}
                className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                  activeNav === 'admissions'
                    ? 'font-semibold text-[#0A224E] bg-[#F5B82E]/15'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                Admissions
              </Link>
              <Link
                href={newsHref}
                onClick={() => setMobileMenuOpen(false)}
                className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                News &amp; Events
              </Link>
              <button
                type="button"
                onClick={() => openContactModal()}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Contact the School
              </button>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-200 flex flex-col gap-2">
              <Link
                href={applyHref}
                className="inline-flex items-center justify-center rounded-full bg-[#F5B82E] px-5 py-2.5 text-sm font-bold text-[#0A224E]"
              >
                Apply Now
              </Link>
              <Link
                href={statusHref}
                className="inline-flex items-center justify-center rounded-full border border-slate-300 px-5 py-2 text-xs font-semibold text-[#0A224E]"
              >
                Check Application Status
              </Link>
            </div>
          </div>
        )}
      </header>

      {children({ openCalendarModal, openContactModal })}

      {/* ── School Website Footer ───────────────────────────────────────────── */}
      <footer className="bg-[#071A3C] text-white border-t border-white/10">
        <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-11">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.25fr_1.15fr_1fr_1.2fr] gap-8 items-start">
            <div className="flex items-center gap-3.5">
              {tenant.logo_url && !logoLoadError ? (
                <img
                  src={tenant.logo_url}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-lg object-contain shrink-0 bg-white/5 p-1"
                />
              ) : (
                <SchoolCrestLogo className="h-14 w-14 shrink-0" />
              )}
              <div>
                <p className="font-school-serif text-[16px] font-extrabold uppercase tracking-tight text-white leading-tight">
                  {schoolName}
                </p>
                <p className="font-school-serif italic text-[12.5px] text-slate-300 mt-0.5">
                  {schoolLocation}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-[14px] font-bold text-white mb-3">
                Contact Us
              </h3>
              <ul className="space-y-2.5 text-[13px] text-slate-200">
                <li className="flex items-start gap-2.5">
                  <MapPin className="h-4 w-4 text-[#F5B82E] shrink-0 mt-0.5" />
                  <span>{schoolAddress}</span>
                </li>
                <li>
                  <a
                    href={`tel:${schoolPhone.replace(/\s+/g, '')}`}
                    className="inline-flex items-center gap-2.5 hover:text-[#F5B82E] transition-colors tabular-nums"
                  >
                    <Phone className="h-4 w-4 text-[#F5B82E] shrink-0" />
                    <span>{schoolPhone}</span>
                  </a>
                </li>
                <li>
                  <a
                    href={`mailto:${schoolEmail}`}
                    className="inline-flex items-center gap-2.5 hover:text-[#F5B82E] transition-colors break-all"
                  >
                    <Mail className="h-4 w-4 text-[#F5B82E] shrink-0" />
                    <span>{schoolEmail}</span>
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-[14px] font-bold text-white mb-3">
                Quick Links
              </h3>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] text-slate-200">
                <Link
                  href={aboutHref}
                  className="hover:text-[#F5B82E] transition-colors"
                >
                  About Us
                </Link>
                <Link
                  href={`${homeHref}#news`}
                  className="hover:text-[#F5B82E] transition-colors"
                >
                  News &amp; Events
                </Link>
                <Link
                  href={academicsHref}
                  className="hover:text-[#F5B82E] transition-colors"
                >
                  Academics
                </Link>
                <button
                  type="button"
                  onClick={() => openContactModal()}
                  className="text-left hover:text-[#F5B82E] transition-colors cursor-pointer"
                >
                  Contact
                </button>
                <Link
                  href={admissionsHref}
                  className="hover:text-[#F5B82E] transition-colors"
                >
                  Admissions
                </Link>
                <Link
                  href={tenantPath(tenant.slug, '/login?portal=parent')}
                  className="hover:text-[#F5B82E] transition-colors"
                >
                  Parent Portal
                </Link>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:items-center gap-5">
              <div>
                <h3 className="text-[14px] font-bold text-white mb-3">
                  Follow Us
                </h3>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Contact school via social or inquiry"
                    onClick={() => openContactModal()}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A224E] hover:bg-[#F5B82E] transition-colors cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                      <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1V11H8v3h2.4v8h3.1z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label="View school media & highlights"
                    onClick={() => scrollToSection('news', `${homeHref}#news`)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A224E] hover:bg-[#F5B82E] transition-colors cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                      <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9C2 8.9 2 12 2 12s0 3.1.4 4.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9c.4-1.7.4-4.8.4-4.8s0-3.1-.4-4.8zM10 15.2V8.8L15.5 12 10 15.2z" />
                    </svg>
                  </button>
                  <Link
                    href={academicsHref}
                    aria-label="View academics"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A224E] hover:bg-[#F5B82E] transition-colors"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                      <path d="M6.9 8.3a1.9 1.9 0 1 1 0-3.8 1.9 1.9 0 0 1 0 3.8zM5.3 9.8h3.2V20H5.3V9.8zm5.3 0h3.1v1.4h.1c.4-.8 1.5-1.7 3.1-1.7 3.3 0 3.9 2.2 3.9 5V20h-3.2v-4.8c0-1.1 0-2.6-1.6-2.6s-1.9 1.2-1.9 2.5V20h-3.2V9.8z" />
                    </svg>
                  </Link>
                  <a
                    href={`tel:${schoolPhone.replace(/\s+/g, '')}`}
                    aria-label="Call school admissions office"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A224E] hover:bg-[#F5B82E] transition-colors"
                  >
                    <Phone className="h-4 w-4" />
                  </a>
                </div>
              </div>

              <div
                className="hidden sm:block h-14 w-px bg-white/20"
                aria-hidden="true"
              />

              <Link
                href={tenantPath(tenant.slug, '/login?portal=student')}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#F5B82E] px-4 py-2 text-[12.5px] font-semibold text-[#F5B82E] hover:bg-[#F5B82E] hover:text-[#0A224E] transition-colors whitespace-nowrap self-start sm:self-center"
              >
                <span>Student Portal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="border-t border-[#F5B82E]/85">
          <div className="flex w-full flex-col sm:flex-row items-center justify-between gap-2 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-4 text-[12.5px]">
            <p className="text-slate-200">
              &copy; {new Date().getFullYear()} {schoolName}. All rights
              reserved.
            </p>
            <p className="font-school-serif italic font-semibold text-[#F5B82E]">
              Educating Today. Empowering Tomorrow.
            </p>
          </div>
        </div>
      </footer>

      {/* ── MODAL: Interactive Academic Calendar ────────────────────────────── */}
      {calendarModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="calendar-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setCalendarModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#0A224E] px-6 py-4 text-white">
              <div className="flex items-center gap-3">
                <CalendarDays className="h-6 w-6 text-[#F5B82E]" />
                <div>
                  <h3
                    id="calendar-modal-title"
                    className="font-school-serif text-xl font-bold"
                  >
                    Academic Calendar
                  </h3>
                  <p className="text-xs text-slate-300">
                    Key term dates, public events, and holidays at {schoolName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close calendar"
                onClick={() => setCalendarModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6">
              <div className="flex flex-wrap gap-2 mb-5">
                {calendarCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCalendarCategoryFilter(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      calendarCategoryFilter === cat
                        ? 'bg-[#0A224E] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                {filteredCalendarEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#F5B82E]/25 px-2 py-0.5 text-[11px] font-bold text-[#0A224E]">
                          {ev.category}
                        </span>
                        <span className="text-xs font-semibold text-slate-600 tabular-nums">
                          {formatReadableDate(ev.start_date)}
                          {ev.end_date && ev.end_date !== ev.start_date
                            ? ` – ${formatReadableDate(ev.end_date)}`
                            : ''}
                        </span>
                      </div>
                      <h4 className="font-bold text-[#0A224E] text-sm">
                        {ev.title}
                      </h4>
                      {ev.description && (
                        <p className="text-xs text-slate-600">
                          {ev.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-row sm:flex-col items-start sm:items-end gap-2 sm:gap-1 shrink-0 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-[#0A224E]" />
                        {formatEventTime(
                          ev.start_time,
                          ev.end_time,
                          ev.is_all_day
                        )}
                      </span>
                      {ev.location ? (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-[#0A224E]" />
                          {ev.location}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Contact the School Inquiry Drawer / Modal ────────────────── */}
      {contactModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="contact-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setContactModalOpen(false)}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#0A224E] px-6 py-4 text-white">
              <div>
                <h3
                  id="contact-modal-title"
                  className="font-school-serif text-xl font-bold"
                >
                  Contact {schoolName}
                </h3>
                <p className="text-xs text-slate-300">
                  {schoolPhone} &bull; {schoolEmail}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close contact dialog"
                onClick={() => setContactModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 max-h-[80vh] overflow-y-auto">
              {inquirySuccessCode ? (
                <div className="py-6 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <h4 className="font-school-serif text-xl font-bold text-[#0A224E]">
                    Message Received
                  </h4>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    Thank you for contacting {schoolName}. Our admissions &amp;
                    front office team will respond to{' '}
                    <span className="font-semibold">{inquiryEmail}</span>.
                  </p>
                  <p className="inline-block rounded-full bg-slate-100 border border-slate-200 px-4 py-1 text-xs font-bold text-[#0A224E] tabular-nums">
                    Reference: {inquirySuccessCode}
                  </p>
                  <div className="pt-4 flex justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setInquirySuccessCode(null);
                        setInquiryError(null);
                      }}
                      className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-[#0A224E] hover:bg-slate-50 cursor-pointer"
                    >
                      Send Another Message
                    </button>
                    <button
                      type="button"
                      onClick={() => setContactModalOpen(false)}
                      className="rounded-full bg-[#0A224E] px-5 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleInquirySubmit} className="space-y-4">
                  {inquiryError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                      {inquiryError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={inquiryName}
                        onChange={(e) => setInquiryName(e.target.value)}
                        placeholder="e.g. Aminata Kamara"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={inquiryEmail}
                        onChange={(e) => setInquiryEmail(e.target.value)}
                        placeholder="parent@example.com"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        value={inquiryPhone}
                        onChange={(e) => setInquiryPhone(e.target.value)}
                        placeholder="+232 76 000 000"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Inquiry Topic
                      </label>
                      <select
                        value={inquiryTopic}
                        onChange={(e) => setInquiryTopic(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="Admissions 2027 Inquiry">
                          Admissions 2027 Inquiry
                        </option>
                        <option value="Campus Visit Request">
                          Campus Visit Request
                        </option>
                        <option value="Academic Programs">
                          Academic Programs
                        </option>
                        <option value="General School Office">
                          General School Office
                        </option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Message *
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={inquiryMessage}
                      onChange={(e) => setInquiryMessage(e.target.value)}
                      placeholder="How can our admissions or school office assist you?"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-2">
                    <span className="text-[11px] text-slate-500">
                      Address: {schoolAddress}
                    </span>
                    <button
                      type="submit"
                      disabled={inquirySubmitting}
                      className="inline-flex items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-6 py-2.5 text-xs font-bold text-[#0A224E] disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {inquirySubmitting ? 'Sending...' : 'Send Message'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
