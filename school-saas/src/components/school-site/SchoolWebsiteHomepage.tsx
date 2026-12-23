'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  Home,
  Mail,
  MapPin,
  Menu,
  Newspaper,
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

interface NewsStory {
  id: string;
  dateLabel: string;
  title: string;
  excerpt: string;
  fullText: string;
  category: string;
  image: string;
  location: string | null;
}

interface DiscoverCardItem {
  key: 'academics' | 'student_life' | 'campus';
  label: string;
  image: string;
  headline: string;
  summary: string;
  highlights: string[];
  ctaLabel: string;
  ctaHref?: string;
}

interface HeroSlide {
  image: string;
  headlineLine1: string;
  headlineAccentStart: string;
  headlineGold: string;
  subtitle: string;
}

interface TestimonialItem {
  quote: string;
  author: string;
}

interface SchoolWebsiteHomepageProps {
  tenant: PublicTenant;
  calendarEvents: PublicCalendarEvent[];
}

function getSchoolShortName(name: string): string {
  const cleaned = name
    .replace(/\b(High School|Secondary School|International School|Academy|College|School)\b/gi, '')
    .trim();
  if (cleaned.length >= 3) return cleaned;
  return name.split(' ')[0] || name;
}

function formatReadableDate(dateStr: string): string {
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatEventTime(startTime: string | null, endTime: string | null, isAllDay: boolean): string {
  if (isAllDay || !startTime) return 'All Day';
  const start = startTime.slice(0, 5);
  const end = endTime ? endTime.slice(0, 5) : '';
  return end ? `${start} – ${end}` : start;
}

export function SchoolWebsiteHomepage({
  tenant,
  calendarEvents,
}: SchoolWebsiteHomepageProps) {
  const schoolName = tenant.name || 'Greenwood High School';
  const shortName = getSchoolShortName(schoolName);
  const schoolLocation =
    [tenant.city, tenant.country].filter(Boolean).join(', ') || 'Freetown, Sierra Leone';
  const schoolPhone = tenant.contact_phone || '+232 76 123 456';
  const schoolEmail =
    tenant.contact_email || `info@${tenant.slug.toLowerCase()}.sl`;
  const schoolAddress =
    [tenant.address, tenant.city, tenant.country].filter(Boolean).join(', ') ||
    `12 Education Drive, ${schoolLocation}`;

  const path = (sub: string) => tenantPath(tenant.slug, sub);

  // Interactive header state
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoLoadError, setLogoLoadError] = useState(false);
  const headerRef = useRef<HTMLDivElement | null>(null);

  // Hero carousel state
  const heroSlides: HeroSlide[] = useMemo(
    () => [
      {
        image: '/school-site/hero-students.jpg',
        headlineLine1: 'Inspiring Excellence.',
        headlineAccentStart: 'Building ',
        headlineGold: 'Tomorrow.',
        subtitle:
          'Nurturing curious minds, building strong character and preparing for lifelong success.',
      },
      {
        image: '/hero/classroom.jpg',
        headlineLine1: 'Academic Rigor.',
        headlineAccentStart: 'Guided by ',
        headlineGold: 'Purpose.',
        subtitle:
          'Modern classrooms, dedicated educators, and pathways tailored for every student to flourish.',
      },
      {
        image: '/hero/science.jpg',
        headlineLine1: 'Character & Leadership',
        headlineAccentStart: 'for a Brighter ',
        headlineGold: 'Future.',
        subtitle:
          'Hands-on STEM discovery, sports, debate, and service shaping tomorrow’s civic and global leaders.',
      },
    ],
    []
  );
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);

  // Modal states
  const [principalModalOpen, setPrincipalModalOpen] = useState(false);
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [calendarCategoryFilter, setCalendarCategoryFilter] = useState<string>('All');
  const [selectedDiscover, setSelectedDiscover] = useState<DiscoverCardItem | null>(null);
  const [selectedStory, setSelectedStory] = useState<NewsStory | null>(null);
  const [contactModalOpen, setContactModalOpen] = useState(false);

  // Testimonial switcher state
  const testimonials: TestimonialItem[] = useMemo(
    () => [
      {
        quote: `${schoolName} has given my child the best education, excellent teachers and a supportive environment.`,
        author: 'Mr. Ibrahim Kamara, Parent',
      },
      {
        quote:
          'The discipline, academic standards, and personal attention from faculty prepared our daughter with confidence for university.',
        author: 'Mrs. Aminata Sesay, PTA Representative',
      },
      {
        quote:
          'From debate competitions to science laboratories, every student is encouraged to discover and refine their unique gifts.',
        author: 'Dr. Joseph Bangura, Alumni Association',
      },
    ],
    [schoolName]
  );
  const [activeTestimonial, setActiveTestimonial] = useState(0);

  // Contact modal state
  const [inquiryName, setInquiryName] = useState('');
  const [inquiryEmail, setInquiryEmail] = useState('');
  const [inquiryPhone, setInquiryPhone] = useState('');
  const [inquiryTopic, setInquiryTopic] = useState('Admissions 2027 Inquiry');
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [inquirySubmitting, setInquirySubmitting] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);
  const [inquirySuccessCode, setInquirySuccessCode] = useState<string | null>(null);

  // Auto-rotate hero slides smoothly
  useEffect(() => {
    if (carouselPaused) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % heroSlides.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [carouselPaused, heroSlides.length]);

  // Close dropdowns & modals on outside click or Escape key
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenDropdown(null);
        setMobileMenuOpen(false);
        setPrincipalModalOpen(false);
        setCalendarModalOpen(false);
        setSelectedDiscover(null);
        setSelectedStory(null);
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

  const discoverCards: DiscoverCardItem[] = useMemo(
    () => [
      {
        key: 'academics',
        label: 'Academics',
        image: '/hero/classroom.jpg',
        headline: `Academic Excellence at ${shortName}`,
        summary:
          'Our balanced curriculum blends foundational literacy and numeracy with sciences, humanities, computing, and WASSCE/BECE readiness.',
        highlights: [
          'Junior & Senior Secondary subject streams taught by specialist faculty',
          'Modern science laboratories, library study halls, and ICT classrooms',
          'Continuous formative assessments and individual mentorship',
        ],
        ctaLabel: 'Apply for Admission',
        ctaHref: path('/apply'),
      },
      {
        key: 'student_life',
        label: 'Student Life',
        image: '/school-site/football.jpg',
        headline: 'Clubs, Athletics & Character Formation',
        summary:
          'Learning extends beyond classroom desks into competitive sports, debate societies, choir, scouting, and student leadership.',
        highlights: [
          'Inter-house & regional football, athletics, and track championships',
          'Debate, literary, STEM robotics, and community service societies',
          'Safe pastoral care nurturing teamwork, resilience, and respect',
        ],
        ctaLabel: 'View School Events',
      },
      {
        key: 'campus',
        label: 'Our Campus',
        image: '/school-site/campus-grounds.jpg',
        headline: `Welcome to ${shortName} Campus`,
        summary:
          'Set on peaceful landscaped grounds in ' +
          schoolLocation +
          ', our campus is designed for focused study, recreation, and safe community gathering.',
        highlights: [
          'Bright airy classroom blocks, assembly hall, and shaded courtyards',
          'Dedicated football pitch, multi-purpose courts, and study gardens',
          '24/7 campus security, infirmary access, and clean water facilities',
        ],
        ctaLabel: 'Schedule a Visit',
      },
    ],
    [shortName, schoolLocation, tenant.slug]
  );

  // Merge published calendar highlights with curated stories while preserving crisp 3-card layout
  const defaultStories: NewsStory[] = useMemo(
    () => [
      {
        id: 'speech-prize-day',
        dateLabel: 'Dec 15, 2026',
        title: 'Annual Speech and Prize Giving Day',
        excerpt: 'Celebrating academic excellence and outstanding performance.',
        fullText: `Students, parents, faculty, and distinguished alumni gathered on the ${schoolName} grounds to honor top academic performers, leadership award recipients, and graduating scholars across Junior and Senior Secondary divisions.`,
        category: 'Academic Ceremony',
        image: '/hero/campus.jpg',
        location: 'Main Assembly Grounds',
      },
      {
        id: 'inter-house-debate',
        dateLabel: 'Dec 10, 2026',
        title: 'Inter-House Debate Competition',
        excerpt: 'Students showcase their talent and confidence.',
        fullText: `Representing all four school houses, student speakers presented compelling arguments on civic responsibility, digital innovation in education, and environmental stewardship before an appreciative assembly hall audience.`,
        category: 'Student Life',
        image: '/school-site/debate-assembly.jpg',
        location: 'School Assembly Hall',
      },
      {
        id: 'football-tournament',
        dateLabel: 'Dec 05, 2026',
        title: 'Inter-School Football Tournament',
        excerpt: `${shortName} shines in regional competition.`,
        fullText: `Our senior boys football squad demonstrated remarkable sportsmanship, tactical discipline, and team spirit across three knockout fixtures on home turf, advancing proudly into the regional finals.`,
        category: 'Athletics',
        image: '/school-site/football.jpg',
        location: 'Main Sports Pitch',
      },
    ],
    [schoolName, shortName]
  );

  const newsStories: NewsStory[] = useMemo(() => {
    const nonHolidayPublished = calendarEvents.filter(
      (ev) => ev.category.toLowerCase() !== 'holiday'
    );
    if (nonHolidayPublished.length === 0) return defaultStories;

    const categoryImages: Record<string, string> = {
      Sports: '/school-site/football.jpg',
      Academic: '/school-site/debate-assembly.jpg',
      Examinations: '/hero/classroom.jpg',
      Meeting: '/hero/campus.jpg',
      Administrative: '/school-site/campus-grounds.jpg',
    };

    const mapped = nonHolidayPublished.slice(0, 3).map((ev, index) => ({
      id: ev.id,
      dateLabel: formatReadableDate(ev.start_date),
      title: ev.title,
      excerpt:
        ev.description?.trim() ||
        defaultStories[index % defaultStories.length].excerpt,
      fullText:
        ev.description?.trim() ||
        `${ev.title} scheduled for ${formatReadableDate(ev.start_date)} at ${schoolName}.`,
      category: ev.category,
      image:
        categoryImages[ev.category] ||
        defaultStories[index % defaultStories.length].image,
      location: ev.location,
    }));

    while (mapped.length < 3) {
      mapped.push(defaultStories[mapped.length]);
    }
    return mapped;
  }, [calendarEvents, defaultStories, schoolName]);

  // Calendar display list (falls back cleanly when DB has no seeded events yet)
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
        description: 'Campus closes for mid-year holiday break. Boarding and day schedules pause.',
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
        description: 'Regional secondary schools tournament hosted on the main sports pitch.',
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

  const scrollToSection = (id: string) => {
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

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

  const resetContactForm = () => {
    setInquirySuccessCode(null);
    setInquiryError(null);
  };

  const navMenus: Array<{
    key: string;
    label: string;
    items: Array<{ label: string; href?: string; onClick?: () => void }>;
  }> = [
    {
      key: 'about',
      label: 'About Us',
      items: [
        {
          label: "Principal's Welcome",
          onClick: () => {
            setOpenDropdown(null);
            setPrincipalModalOpen(true);
          },
        },
        { label: 'Our Core Values', onClick: () => scrollToSection('values') },
        { label: 'Campus Overview', onClick: () => scrollToSection('discover') },
        { label: 'About Our School', href: path('/about') },
      ],
    },
    {
      key: 'academics',
      label: 'Academics',
      items: [
        {
          label: 'Curriculum & Programs',
          onClick: () => {
            setOpenDropdown(null);
            setSelectedDiscover(discoverCards[0]);
          },
        },
        {
          label: 'Academic Calendar',
          onClick: () => {
            setOpenDropdown(null);
            setCalendarModalOpen(true);
          },
        },
        { label: 'Academics Overview', href: path('/academics') },
      ],
    },
    {
      key: 'admissions',
      label: 'Admissions',
      items: [
        { label: 'Admissions 2027', onClick: () => scrollToSection('admissions') },
        { label: 'Apply Online', href: path('/apply') },
        { label: 'Check Application Status', href: path('/apply/status') },
      ],
    },
    {
      key: 'student-life',
      label: 'Student Life',
      items: [
        {
          label: 'Athletics & Clubs',
          onClick: () => {
            setOpenDropdown(null);
            setSelectedDiscover(discoverCards[1]);
          },
        },
        {
          label: 'Our Campus',
          onClick: () => {
            setOpenDropdown(null);
            setSelectedDiscover(discoverCards[2]);
          },
        },
      ],
    },
    {
      key: 'news',
      label: 'News & Events',
      items: [
        { label: 'Latest School News', onClick: () => scrollToSection('news') },
        {
          label: 'Academic Calendar',
          onClick: () => {
            setOpenDropdown(null);
            setCalendarModalOpen(true);
          },
        },
        { label: 'News Archive', href: path('/news') },
      ],
    },
  ];

  const currentHero = heroSlides[activeSlide];

  return (
    <div
      id="top"
      className="font-school-sans min-h-screen bg-white text-[#1E293B] antialiased selection:bg-[#F5B82E]/30 selection:text-[#0A224E]"
    >
      {/* ── 1. Top Utility Bar (#0A224E) ─────────────────────────────────────── */}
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
              href={path('/login?portal=parent')}
              className="inline-flex items-center gap-1.5 text-slate-100 hover:text-[#F5B82E] transition-colors whitespace-nowrap font-medium"
            >
              <User className="h-3.5 w-3.5 text-slate-200" />
              <span className="hidden md:inline">Parent Portal</span>
              <span className="md:hidden">Parent</span>
            </Link>
            <Link
              href={path('/login?portal=student')}
              className="inline-flex items-center gap-1.5 text-slate-100 hover:text-[#F5B82E] transition-colors whitespace-nowrap font-medium"
            >
              <GraduationCap className="h-3.5 w-3.5 text-slate-200" />
              <span className="hidden md:inline">Student Portal</span>
              <span className="md:hidden">Student</span>
            </Link>
            <Link
              href={path('/login?portal=staff')}
              className="inline-flex items-center gap-1.5 text-slate-100 hover:text-[#F5B82E] transition-colors whitespace-nowrap font-medium"
            >
              <Users className="h-3.5 w-3.5 text-slate-200" />
              <span className="hidden sm:inline">Staff Login</span>
              <span className="sm:hidden">Staff</span>
            </Link>
          </div>
        </div>
      </div>

      {/* ── 2. Main Navigation Header (White) ───────────────────────────────── */}
      <header
        ref={headerRef}
        className="sticky top-0 z-40 bg-white/98 backdrop-blur-md border-b border-slate-200 shadow-[0_1px_3px_rgba(10,34,78,0.06)]"
      >
        <div className="flex h-[84px] w-full items-center justify-between gap-4 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20">
          {/* Crest + School Wordmark */}
          <Link
            href={path('/')}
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

          {/* Desktop Navigation */}
          <nav
            className="hidden lg:flex items-center gap-5 xl:gap-6 text-[14px] font-medium text-[#1E293B]"
            aria-label="Primary school navigation"
          >
            <button
              type="button"
              onClick={() => scrollToSection('top')}
              className="py-1.5 font-semibold text-[#0A224E] border-b-[2.5px] border-[#F5B82E] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Home
            </button>

            {navMenus.map((menu) => {
              const isOpen = openDropdown === menu.key;
              return (
                <div key={menu.key} className="relative">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    onClick={() =>
                      setOpenDropdown((prev) => (prev === menu.key ? null : menu.key))
                    }
                    className={`inline-flex items-center gap-1 py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isOpen
                        ? 'text-[#0A224E] font-semibold'
                        : 'text-[#1E293B] hover:text-[#0A224E]'
                    }`}
                  >
                    <span>{menu.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#0A224E]' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-full mt-2 w-56 rounded-xl border border-slate-200 bg-white py-2 shadow-xl z-50"
                    >
                      {menu.items.map((item) =>
                        item.href ? (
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
              onClick={() => {
                setOpenDropdown(null);
                setContactModalOpen(true);
              }}
              className="py-1.5 text-[#1E293B] hover:text-[#0A224E] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              Contact
            </button>
          </nav>

          {/* Right Apply CTA + Mobile Toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href={path('/apply')}
              className="hidden sm:inline-flex items-center justify-center rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-6 py-2.5 text-[14px] font-bold text-[#0A224E] shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              Apply Now
            </Link>
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-[#0A224E] hover:bg-slate-100 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 shadow-lg">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => scrollToSection('top')}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-semibold text-[#0A224E] bg-[#F5B82E]/15"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPrincipalModalOpen(true);
                }}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                About Us &amp; Principal&apos;s Welcome
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSelectedDiscover(discoverCards[0]);
                }}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Academics
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setCalendarModalOpen(true);
                }}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Academic Calendar
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('admissions')}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Admissions 2027
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('news')}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                News &amp; Events
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setContactModalOpen(true);
                }}
                className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Contact the School
              </button>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-200 flex flex-col gap-2">
              <Link
                href={path('/apply')}
                className="inline-flex items-center justify-center rounded-full bg-[#F5B82E] px-5 py-2.5 text-sm font-bold text-[#0A224E]"
              >
                Apply Now
              </Link>
              <Link
                href={path('/apply/status')}
                className="inline-flex items-center justify-center rounded-full border border-slate-300 px-5 py-2 text-xs font-semibold text-[#0A224E]"
              >
                Check Application Status
              </Link>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* ── 3. Full-Bleed Hero Carousel ─────────────────────────────────────── */}
        <section
          aria-label="School highlights carousel"
          onMouseEnter={() => setCarouselPaused(true)}
          onMouseLeave={() => setCarouselPaused(false)}
          className="relative overflow-hidden bg-[#0A224E] min-h-[470px] sm:min-h-[530px] lg:min-h-[560px] flex items-center"
        >
          {/* Active Slide Photography */}
          {heroSlides.map((slide, idx) => (
            <img
              key={slide.image}
              src={slide.image}
              alt={`${schoolName} campus highlight ${idx + 1}`}
              referrerPolicy="no-referrer"
              className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
                idx === activeSlide ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            />
          ))}

          {/* Deep Left Scrim for Crisp Headline Legibility */}
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#071633]/88 via-[#071633]/52 to-[#071633]/12"
            aria-hidden="true"
          />

          {/* Slide Prev/Next Subtle Controls on Hover */}
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() =>
              setActiveSlide(
                (prev) => (prev - 1 + heroSlides.length) % heroSlides.length
              )
            }
            className="hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full bg-black/25 text-white/85 hover:bg-[#0A224E]/80 hover:text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => setActiveSlide((prev) => (prev + 1) % heroSlides.length)}
            className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full bg-black/25 text-white/85 hover:bg-[#0A224E]/80 hover:text-white transition-colors cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          {/* Hero Foreground Copy */}
          <div className="relative z-10 w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-16">
            <div className="max-w-xl">
              <h1 className="font-school-serif text-[36px] sm:text-[48px] lg:text-[54px] font-bold leading-[1.12] tracking-tight text-white drop-shadow-sm">
                <span className="block">{currentHero.headlineLine1}</span>
                <span className="block">
                  {currentHero.headlineAccentStart}
                  <span className="text-[#F5B82E]">{currentHero.headlineGold}</span>
                </span>
              </h1>
              <p className="mt-4 max-w-lg text-[16px] sm:text-[18px] leading-relaxed text-slate-100/95">
                {currentHero.subtitle}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => scrollToSection('welcome')}
                  className="inline-flex items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-6 py-3 text-[14px] font-bold text-[#0A224E] shadow-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Explore Our School</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <Link
                  href={path('/apply')}
                  className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-[#0A224E]/65 hover:bg-[#0A224E]/90 px-6 py-3 text-[14px] font-semibold text-white backdrop-blur-xs transition-colors whitespace-nowrap"
                >
                  <span>Admissions 2027</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>

          {/* Centered Carousel Indicator Dots */}
          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5">
            {heroSlides.map((slide, idx) => (
              <button
                key={slide.headlineLine1}
                type="button"
                aria-label={`View slide ${idx + 1}`}
                aria-current={idx === activeSlide ? 'true' : undefined}
                onClick={() => setActiveSlide(idx)}
                className={`h-2.5 w-2.5 rounded-full transition-all cursor-pointer ${
                  idx === activeSlide
                    ? 'bg-[#F5B82E] scale-110'
                    : 'bg-white/85 hover:bg-white'
                }`}
              />
            ))}
          </div>
        </section>

        {/* ── 4. 4-Column Quick-Action Strip ──────────────────────────────────── */}
        <section
          aria-label="Quick school links"
          className="bg-[#F8FAFC] border-b border-slate-200"
        >
          <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-300/80">
            <Link
              href={path('/apply')}
              className="flex items-center justify-center gap-3 px-4 py-5 text-[#0A224E] hover:bg-slate-100/80 transition-colors group"
            >
              <GraduationCap className="h-6 w-6 text-[#0A224E] group-hover:text-[#D99B1C] transition-colors shrink-0" />
              <span className="font-school-serif text-[16px] sm:text-[17px] font-bold">
                Admissions
              </span>
            </Link>

            <button
              type="button"
              onClick={() => setCalendarModalOpen(true)}
              className="flex items-center justify-center gap-3 px-4 py-5 text-[#0A224E] hover:bg-slate-100/80 transition-colors group cursor-pointer"
            >
              <CalendarDays className="h-6 w-6 text-[#0A224E] group-hover:text-[#D99B1C] transition-colors shrink-0" />
              <span className="font-school-serif text-[16px] sm:text-[17px] font-bold">
                Academic Calendar
              </span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection('news')}
              className="flex items-center justify-center gap-3 px-4 py-5 text-[#0A224E] hover:bg-slate-100/80 transition-colors group cursor-pointer"
            >
              <Newspaper className="h-6 w-6 text-[#0A224E] group-hover:text-[#D99B1C] transition-colors shrink-0" />
              <span className="font-school-serif text-[16px] sm:text-[17px] font-bold">
                School News
              </span>
            </button>

            <button
              type="button"
              onClick={() => setContactModalOpen(true)}
              className="flex items-center justify-center gap-3 px-4 py-5 text-[#0A224E] hover:bg-slate-100/80 transition-colors group cursor-pointer"
            >
              <Mail className="h-6 w-6 text-[#0A224E] group-hover:text-[#D99B1C] transition-colors shrink-0" />
              <span className="font-school-serif text-[16px] sm:text-[17px] font-bold">
                Contact the School
              </span>
            </button>
          </div>
        </section>

        {/* ── 5. Welcome to School + Discover Our School ──────────────────────── */}
        <section id="welcome" className="bg-white py-12 sm:py-16">
          <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-0 items-start">
              {/* Left: Welcome to School & Principal Message */}
              <div className="lg:col-span-5 lg:pr-9 lg:border-r lg:border-slate-200">
                <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                  Welcome to {shortName}
                </h2>
                <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-[170px_1fr] xl:grid-cols-[195px_1fr] gap-5 items-start">
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 shadow-xs aspect-[3/4] w-full max-w-[220px] sm:max-w-none">
                    <img
                      src="/school-site/principal.jpg"
                      alt={`Principal of ${schoolName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-[50%_18%] scale-[1.12]"
                    />
                  </div>

                  <div>
                    <p className="text-[13.5px] leading-[1.68] text-slate-600">
                      At {schoolName}, we are committed to providing quality
                      education in a safe, supportive and nurturing
                      environment. Our goal is to develop confident, disciplined
                      and well-rounded individuals who will contribute positively
                      to our community and the nation.
                    </p>

                    <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="font-school-serif italic font-bold text-[14.5px] text-[#0A224E]">
                          Dr. Samuel K. Davies
                        </p>
                        <p className="text-[12.5px] text-slate-500">Principal</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPrincipalModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#0A224E] hover:bg-[#133470] px-4 py-2 text-[12px] font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>Learn More</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Discover Our School (3 Pillars) */}
              <div id="discover" className="lg:col-span-7 lg:pl-9">
                <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                  Discover Our School
                </h2>
                <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {discoverCards.map((card) => {
                    const Icon =
                      card.key === 'academics'
                        ? GraduationCap
                        : card.key === 'student_life'
                        ? Users
                        : Home;
                    return (
                      <button
                        key={card.key}
                        type="button"
                        onClick={() => setSelectedDiscover(card)}
                        className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs hover:shadow-md transition-all text-left flex flex-col cursor-pointer"
                      >
                        <div className="aspect-[4/3.1] w-full overflow-hidden bg-slate-100">
                          <img
                            src={card.image}
                            alt={card.label}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </div>
                        <div className="flex items-center justify-center gap-2 bg-[#0A224E] group-hover:bg-[#103069] px-3 py-3 text-white transition-colors">
                          <Icon className="h-4 w-4 text-white shrink-0" />
                          <span className="text-[14px] font-bold">{card.label}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 6. Admissions 2027 Banner ───────────────────────────────────────── */}
        <section id="admissions" className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pb-14">
          <div className="relative overflow-hidden rounded-2xl bg-[#0A224E] shadow-md min-h-[210px] sm:min-h-[235px] flex items-center">
            {/* Right-anchored student photography */}
            <img
              src="/school-site/admissions-banner.jpg"
              alt={`Students at ${schoolName}`}
              referrerPolicy="no-referrer"
              className="absolute right-0 top-0 h-full w-full sm:w-[74%] object-cover object-center"
            />
            {/* Angled navy geometric gradient matching mockup */}
            <div
              className="absolute inset-0 bg-gradient-to-r from-[#0A224E] via-[#0A224E]/90 sm:via-[#0A224E]/80 to-transparent"
              aria-hidden="true"
            />
            <div
              className="hidden sm:block absolute inset-y-0 left-0 w-[55%] bg-gradient-to-r from-[#0A224E] via-[#0A224E]/95 to-transparent"
              style={{ clipPath: 'polygon(0 0, 100% 0, 78% 100%, 0% 100%)' }}
              aria-hidden="true"
            />

            <div className="relative z-10 px-6 py-8 sm:px-10 sm:py-10 max-w-lg">
              <h2 className="font-school-serif text-[30px] sm:text-[36px] font-bold text-white leading-tight">
                Admissions 2027
              </h2>
              <p className="mt-1.5 text-[14.5px] sm:text-[16px] text-slate-100">
                Join our growing family of learners and achievers.
              </p>
              <Link
                href={path('/apply')}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-6 py-2.5 text-[14px] font-bold text-[#0A224E] shadow-sm transition-colors"
              >
                <span>Apply Now</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* ── 7. News & Events (3-Column Showcase) ────────────────────────────── */}
        <section id="news" className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pb-16">
          <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
            News &amp; Events
          </h2>
          <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />

          <div className="mt-7 grid grid-cols-1 md:grid-cols-3 gap-6">
            {newsStories.map((story) => (
              <article
                key={story.id}
                className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs hover:shadow-md transition-shadow"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                  <img
                    src={story.image}
                    alt={story.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center gap-2 text-[12px] text-slate-500 tabular-nums">
                    <Calendar className="h-3.5 w-3.5 text-[#0A224E]" />
                    <span>{story.dateLabel}</span>
                  </div>

                  <h3 className="mt-2.5 text-[16px] font-bold text-[#0A224E] leading-snug">
                    {story.title}
                  </h3>

                  <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-slate-600 line-clamp-2">
                    {story.excerpt}
                  </p>

                  <button
                    type="button"
                    onClick={() => setSelectedStory(story)}
                    className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-[#0A224E] hover:text-[#D99B1C] transition-colors self-start cursor-pointer"
                  >
                    <span>Read More</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ── 8. Testimonial & Our Core Values Band ───────────────────────────── */}
        <section
          id="values"
          className="relative overflow-hidden bg-[#0A224E] text-white py-10 sm:py-12"
        >
          {/* Subtle Crest Watermark on Right Edge */}
          <div
            className="pointer-events-none absolute -right-10 top-1/2 -translate-y-1/2 opacity-[0.07]"
            aria-hidden="true"
          >
            <SchoolCrestLogo className="h-56 w-56 text-white" monochrome />
          </div>

          <div className="relative z-10 w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20">
            <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-8 items-center">
              {/* Parent Testimonial */}
              <div className="flex items-start gap-4">
                <span
                  className="font-school-serif text-[52px] leading-none text-[#F5B82E] select-none shrink-0 -mt-1"
                  aria-hidden="true"
                >
                  &ldquo;
                </span>
                <div className="flex-1">
                  <p className="font-school-serif italic text-[16px] sm:text-[18px] leading-relaxed text-slate-100">
                    &ldquo;{testimonials[activeTestimonial].quote}&rdquo;
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                    <p className="text-[13.5px] font-medium text-slate-200">
                      &mdash; {testimonials[activeTestimonial].author}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {testimonials.map((item, idx) => (
                        <button
                          key={item.author}
                          type="button"
                          aria-label={`View testimonial ${idx + 1}`}
                          onClick={() => setActiveTestimonial(idx)}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            idx === activeTestimonial
                              ? 'w-5 bg-[#F5B82E]'
                              : 'w-2 bg-white/40 hover:bg-white/75'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Core Values */}
              <div className="lg:border-l-2 lg:border-[#F5B82E] lg:pl-8">
                <h2 className="font-school-serif text-[21px] sm:text-[23px] font-bold text-[#F5B82E]">
                  Our Core Values
                </h2>
                <p className="mt-2.5 text-[14.5px] sm:text-[15.5px] font-semibold tracking-wide text-white flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span>Excellence</span>
                  <span className="text-[#F5B82E]" aria-hidden="true">
                    &bull;
                  </span>
                  <span>Integrity</span>
                  <span className="text-[#F5B82E]" aria-hidden="true">
                    &bull;
                  </span>
                  <span>Discipline</span>
                  <span className="text-[#F5B82E]" aria-hidden="true">
                    &bull;
                  </span>
                  <span>Service</span>
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ── 9. School Website Footer ────────────────────────────────────────── */}
      <footer className="bg-[#071A3C] text-white border-t border-white/10">
        <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-11">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.25fr_1.15fr_1fr_1.2fr] gap-8 items-start">
            {/* Col 1: School Emblem */}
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

            {/* Col 2: Contact Us */}
            <div>
              <h3 className="text-[14px] font-bold text-white mb-3">Contact Us</h3>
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

            {/* Col 3: Quick Links */}
            <div>
              <h3 className="text-[14px] font-bold text-white mb-3">Quick Links</h3>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] text-slate-200">
                <button
                  type="button"
                  onClick={() => setPrincipalModalOpen(true)}
                  className="text-left hover:text-[#F5B82E] transition-colors cursor-pointer"
                >
                  About Us
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('news')}
                  className="text-left hover:text-[#F5B82E] transition-colors cursor-pointer"
                >
                  News &amp; Events
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDiscover(discoverCards[0])}
                  className="text-left hover:text-[#F5B82E] transition-colors cursor-pointer"
                >
                  Academics
                </button>
                <button
                  type="button"
                  onClick={() => setContactModalOpen(true)}
                  className="text-left hover:text-[#F5B82E] transition-colors cursor-pointer"
                >
                  Contact
                </button>
                <Link
                  href={path('/apply')}
                  className="hover:text-[#F5B82E] transition-colors"
                >
                  Admissions
                </Link>
                <Link
                  href={path('/login?portal=parent')}
                  className="hover:text-[#F5B82E] transition-colors"
                >
                  Parent Portal
                </Link>
              </div>
            </div>

            {/* Col 4: Follow Us + Student Portal */}
            <div className="flex flex-col sm:flex-row lg:items-center gap-5">
              <div>
                <h3 className="text-[14px] font-bold text-white mb-3">Follow Us</h3>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Contact us via Facebook or inquiries"
                    onClick={() => setContactModalOpen(true)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A224E] hover:bg-[#F5B82E] transition-colors cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                      <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1V11H8v3h2.4v8h3.1z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label="View school media & highlights"
                    onClick={() => scrollToSection('news')}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A224E] hover:bg-[#F5B82E] transition-colors cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                      <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9C2 8.9 2 12 2 12s0 3.1.4 4.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9c.4-1.7.4-4.8.4-4.8s0-3.1-.4-4.8zM10 15.2V8.8L15.5 12 10 15.2z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label="View alumni & academics"
                    onClick={() => setSelectedDiscover(discoverCards[0])}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A224E] hover:bg-[#F5B82E] transition-colors cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                      <path d="M6.9 8.3a1.9 1.9 0 1 1 0-3.8 1.9 1.9 0 0 1 0 3.8zM5.3 9.8h3.2V20H5.3V9.8zm5.3 0h3.1v1.4h.1c.4-.8 1.5-1.7 3.1-1.7 3.3 0 3.9 2.2 3.9 5V20h-3.2v-4.8c0-1.1 0-2.6-1.6-2.6s-1.9 1.2-1.9 2.5V20h-3.2V9.8z" />
                    </svg>
                  </button>
                  <a
                    href={`tel:${schoolPhone.replace(/\s+/g, '')}`}
                    aria-label="Call school admissions office"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0A224E] hover:bg-[#F5B82E] transition-colors"
                  >
                    <Phone className="h-4 w-4" />
                  </a>
                </div>
              </div>

              <div className="hidden sm:block h-14 w-px bg-white/20" aria-hidden="true" />

              <Link
                href={path('/login?portal=student')}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-[#F5B82E] px-4 py-2 text-[12.5px] font-semibold text-[#F5B82E] hover:bg-[#F5B82E] hover:text-[#0A224E] transition-colors whitespace-nowrap self-start sm:self-center"
              >
                <span>Student Portal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Copyright & Tagline Strip */}
        <div className="border-t border-[#F5B82E]/85">
          <div className="flex w-full flex-col sm:flex-row items-center justify-between gap-2 px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-4 text-[12.5px]">
            <p className="text-slate-200">
              &copy; {new Date().getFullYear()} {schoolName}. All rights reserved.
            </p>
            <p className="font-school-serif italic font-semibold text-[#F5B82E]">
              Educating Today. Empowering Tomorrow.
            </p>
          </div>
        </div>
      </footer>

      {/* ── MODAL 1: Principal's Full Welcome Letter ────────────────────────── */}
      {principalModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="principal-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setPrincipalModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#0A224E] px-6 py-4 text-white">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5B82E]">
                  Office of the Principal
                </p>
                <h3
                  id="principal-modal-title"
                  className="font-school-serif text-xl font-bold"
                >
                  Welcome to {schoolName}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close welcome letter"
                onClick={() => setPrincipalModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex flex-col sm:flex-row gap-5 items-start">
                <img
                  src="/school-site/principal.jpg"
                  alt="Principal portrait"
                  className="h-44 w-36 rounded-lg object-cover object-[50%_18%] border border-slate-200 shrink-0"
                />
                <div className="space-y-3 text-sm leading-relaxed text-slate-700">
                  <p>Dear Parents, Guardians, and Prospective Students,</p>
                  <p>
                    Welcome to {schoolName}, where academic rigor goes hand in hand
                    with integrity, discipline, and service. Our dedicated educators
                    create structured classrooms where students are challenged to think
                    critically, speak with clarity, and treat one another with respect.
                  </p>
                  <p>
                    Whether through our sciences, humanities, athletics, or leadership
                    societies, every learner is known by name and supported toward their
                    highest potential.
                  </p>
                </div>
              </div>
              <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-school-serif italic font-bold text-[#0A224E]">
                    Dr. Samuel K. Davies
                  </p>
                  <p className="text-xs text-slate-500">
                    Principal, {schoolName}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Link
                    href={path('/apply')}
                    className="inline-flex items-center gap-2 rounded-full bg-[#F5B82E] px-5 py-2 text-xs font-bold text-[#0A224E]"
                  >
                    <span>Apply Now</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setPrincipalModalOpen(false);
                      setContactModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-[#0A224E] hover:bg-slate-50 cursor-pointer"
                  >
                    Contact Office
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 2: Discover Our School Detail Showcase ────────────────────── */}
      {selectedDiscover && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="discover-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setSelectedDiscover(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-52 w-full bg-[#0A224E]">
              <img
                src={selectedDiscover.image}
                alt={selectedDiscover.label}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A224E] via-[#0A224E]/35 to-transparent" />
              <button
                type="button"
                aria-label="Close detail dialog"
                onClick={() => setSelectedDiscover(null)}
                className="absolute right-4 top-4 rounded-full bg-black/45 p-2 text-white hover:bg-black/70 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="absolute bottom-4 left-6 right-6 text-white">
                <span className="inline-block rounded-full bg-[#F5B82E] px-3 py-0.5 text-[11px] font-bold text-[#0A224E]">
                  {selectedDiscover.label}
                </span>
                <h3
                  id="discover-modal-title"
                  className="font-school-serif mt-2 text-2xl font-bold"
                >
                  {selectedDiscover.headline}
                </h3>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <p className="text-sm leading-relaxed text-slate-700">
                {selectedDiscover.summary}
              </p>

              <div className="space-y-2.5">
                {selectedDiscover.highlights.map((item) => (
                  <div
                    key={item}
                    className="flex items-start gap-2.5 rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-700"
                  >
                    <CheckCircle2 className="h-4 w-4 text-[#0A224E] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                {selectedDiscover.ctaHref ? (
                  <Link
                    href={selectedDiscover.ctaHref}
                    className="inline-flex items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2.5 text-xs font-bold text-[#0A224E]"
                  >
                    <span>{selectedDiscover.ctaLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : selectedDiscover.key === 'campus' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDiscover(null);
                      setInquiryTopic('Campus Visit Request');
                      setContactModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2.5 text-xs font-bold text-[#0A224E] cursor-pointer"
                  >
                    <span>{selectedDiscover.ctaLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDiscover(null);
                      setCalendarModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2.5 text-xs font-bold text-[#0A224E] cursor-pointer"
                  >
                    <span>{selectedDiscover.ctaLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 3: Interactive Academic Calendar ──────────────────────────── */}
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
              {/* Category Filter Buttons */}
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
                      <h4 className="font-bold text-[#0A224E] text-sm">{ev.title}</h4>
                      {ev.description && (
                        <p className="text-xs text-slate-600">{ev.description}</p>
                      )}
                    </div>

                    <div className="flex flex-row sm:flex-col items-start sm:items-end gap-2 sm:gap-1 shrink-0 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-[#0A224E]" />
                        {formatEventTime(ev.start_time, ev.end_time, ev.is_all_day)}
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

      {/* ── MODAL 4: News & Event Article Reader ────────────────────────────── */}
      {selectedStory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="news-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setSelectedStory(null)}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-56 w-full bg-[#0A224E]">
              <img
                src={selectedStory.image}
                alt={selectedStory.title}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                aria-label="Close news story"
                onClick={() => setSelectedStory(null)}
                className="absolute right-4 top-4 rounded-full bg-black/50 p-2 text-white hover:bg-black/75 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="rounded-full bg-[#F5B82E]/25 px-2.5 py-0.5 font-bold text-[#0A224E]">
                  {selectedStory.category}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="h-3.5 w-3.5" />
                  {selectedStory.dateLabel}
                </span>
                {selectedStory.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {selectedStory.location}
                  </span>
                )}
              </div>
              <h3
                id="news-modal-title"
                className="font-school-serif text-2xl font-bold text-[#0A224E]"
              >
                {selectedStory.title}
              </h3>
              <p className="text-sm leading-relaxed text-slate-700">
                {selectedStory.fullText}
              </p>
              <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedStory(null)}
                  className="text-xs font-semibold text-slate-600 hover:text-[#0A224E] cursor-pointer"
                >
                  &larr; Back to News &amp; Events
                </button>
                <Link
                  href={path('/apply')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0A224E] px-4 py-2 text-xs font-bold text-white hover:bg-[#143778]"
                >
                  <span>Admissions 2027</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 5: Contact the School Inquiry Drawer / Modal ──────────────── */}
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
                    Thank you for contacting {schoolName}. Our admissions &amp; front
                    office team will respond to <span className="font-semibold">{inquiryEmail}</span>.
                  </p>
                  <p className="inline-block rounded-full bg-slate-100 border border-slate-200 px-4 py-1 text-xs font-bold text-[#0A224E] tabular-nums">
                    Reference: {inquirySuccessCode}
                  </p>
                  <div className="pt-4 flex justify-center gap-3">
                    <button
                      type="button"
                      onClick={resetContactForm}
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
                        <option value="Admissions 2027 Inquiry">Admissions 2027 Inquiry</option>
                        <option value="Campus Visit Request">Campus Visit Request</option>
                        <option value="Academic Programs">Academic Programs</option>
                        <option value="General School Office">General School Office</option>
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

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[11px] text-slate-500">
                      Address: {schoolAddress}
                    </span>
                    <button
                      type="submit"
                      disabled={inquirySubmitting}
                      className="inline-flex items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-6 py-2.5 text-xs font-bold text-[#0A224E] disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{inquirySubmitting ? 'Sending...' : 'Send Message'}</span>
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
