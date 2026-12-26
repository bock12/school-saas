'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Home,
  Mail,
  MapPin,
  Newspaper,
  Users,
  X,
} from 'lucide-react';
import type { PublicCalendarEvent, PublicTenant } from '@/lib/public-tenant';
import {
  safeCmsImageUrl,
  type SchoolWebsiteConfig,
} from '@/lib/types/school-website-cms';
import { tenantPath } from '@/lib/tenant-url';
import { SchoolCrestLogo } from './SchoolCrestLogo';
import { SchoolSiteChrome } from './SchoolSiteChrome';
import { formatReadableDate, getSchoolShortName } from './school-site-utils';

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
  websiteConfig?: SchoolWebsiteConfig | null;
}

export function SchoolWebsiteHomepage({
  tenant,
  calendarEvents,
  websiteConfig,
}: SchoolWebsiteHomepageProps) {
  const cmsHome = websiteConfig?.home;
  const schoolName = tenant.name || 'Greenwood High School';
  const shortName = getSchoolShortName(schoolName);
  const schoolLocation =
    [tenant.city, tenant.country].filter(Boolean).join(', ') ||
    'Freetown, Sierra Leone';

  const path = useCallback(
    (sub: string) => tenantPath(tenant.slug, sub),
    [tenant.slug]
  );

  // Hero carousel state
  const heroSlides: HeroSlide[] = useMemo(() => {
    const defaults: HeroSlide[] = [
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
    ];
    if (cmsHome?.heroSlides && cmsHome.heroSlides.length > 0) {
      return cmsHome.heroSlides.map((s, idx) => ({
        image: safeCmsImageUrl(
          s.image,
          defaults[idx % defaults.length].image
        ),
        headlineLine1:
          s.headlineLine1 || defaults[idx % defaults.length].headlineLine1,
        headlineAccentStart: s.headlineAccentStart ?? '',
        headlineGold: s.headlineGold ?? '',
        subtitle: s.subtitle || defaults[idx % defaults.length].subtitle,
      }));
    }
    return defaults;
  }, [cmsHome]);
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  // Page-specific modal states
  const [principalModalOpen, setPrincipalModalOpen] = useState(false);
  const [selectedDiscover, setSelectedDiscover] =
    useState<DiscoverCardItem | null>(null);
  const [selectedStory, setSelectedStory] = useState<NewsStory | null>(null);

  // Testimonial switcher state
  const testimonials: TestimonialItem[] = useMemo(() => {
    const defaults: TestimonialItem[] = [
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
    ];
    if (cmsHome?.testimonials && cmsHome.testimonials.length > 0) {
      return cmsHome.testimonials.map((t, idx) => ({
        quote: t.quote || defaults[idx % defaults.length].quote,
        author: t.author || defaults[idx % defaults.length].author,
      }));
    }
    return defaults;
  }, [schoolName, cmsHome]);
  const [activeTestimonial, setActiveTestimonial] = useState(0);

  useEffect(() => {
    if (carouselPaused) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % heroSlides.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [carouselPaused, heroSlides.length]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPrincipalModalOpen(false);
        setSelectedDiscover(null);
        setSelectedStory(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const discoverCards: DiscoverCardItem[] = useMemo(() => {
    const defaults: DiscoverCardItem[] = [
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
        summary: `Set on peaceful landscaped grounds in ${schoolLocation}, our campus is designed for focused study, recreation, and safe community gathering.`,
        highlights: [
          'Bright airy classroom blocks, assembly hall, and shaded courtyards',
          'Dedicated football pitch, multi-purpose courts, and study gardens',
          '24/7 campus security, infirmary access, and clean water facilities',
        ],
        ctaLabel: 'Schedule a Visit',
      },
    ];
    if (cmsHome?.discoverCards && cmsHome.discoverCards.length > 0) {
      return defaults.map((def) => {
        const override = cmsHome.discoverCards.find((c) => c.key === def.key);
        if (!override) return def;
        return {
          ...def,
          label: override.label || def.label,
          image: safeCmsImageUrl(override.image, def.image),
          headline: override.headline || def.headline,
          summary: override.summary || def.summary,
          highlights:
            Array.isArray(override.highlights) && override.highlights.length > 0
              ? override.highlights
              : def.highlights,
          ctaLabel: override.ctaLabel || def.ctaLabel,
        };
      });
    }
    return defaults;
  }, [shortName, schoolLocation, path, cmsHome]);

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

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const currentHero = heroSlides[activeSlide % heroSlides.length];
  const currentTestimonial = testimonials[activeTestimonial % testimonials.length];
  const principalPhoto = safeCmsImageUrl(
    cmsHome?.principalPhoto,
    '/school-site/principal.jpg'
  );
  const admissionsBannerImage = safeCmsImageUrl(
    cmsHome?.admissionsBannerImage,
    '/school-site/admissions-banner.jpg'
  );
  const coreValueTokens = cmsHome?.coreValuesText
    ? cmsHome.coreValuesText
        .split(/[·•,]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return (
    <SchoolSiteChrome
      tenant={tenant}
      calendarEvents={calendarEvents}
      websiteConfig={websiteConfig}
      activeNav="home"
      onPrincipalWelcome={() => setPrincipalModalOpen(true)}
      onDiscoverSelect={(key) => {
        const match = discoverCards.find((card) => card.key === key);
        if (match) setSelectedDiscover(match);
      }}
    >
      {({ openCalendarModal, openContactModal }) => (
        <>
          <main>
            {/* ── 3. Full-Bleed Hero Carousel ─────────────────────────────── */}
            <section
              aria-label="School highlights carousel"
              onMouseEnter={() => setCarouselPaused(true)}
              onMouseLeave={() => setCarouselPaused(false)}
              onTouchStart={(e) => {
                touchStartX.current = e.touches[0]?.clientX ?? null;
                setCarouselPaused(true);
              }}
              onTouchEnd={(e) => {
                const startX = touchStartX.current;
                const endX = e.changedTouches[0]?.clientX ?? null;
                if (startX !== null && endX !== null) {
                  const delta = endX - startX;
                  if (delta > 45) {
                    setActiveSlide(
                      (prev) => (prev - 1 + heroSlides.length) % heroSlides.length
                    );
                  } else if (delta < -45) {
                    setActiveSlide((prev) => (prev + 1) % heroSlides.length);
                  }
                }
                touchStartX.current = null;
                setCarouselPaused(false);
              }}
              className="relative overflow-hidden bg-[#0A224E] min-h-[420px] sm:min-h-[490px] lg:min-h-[560px] flex items-center"
            >
              {heroSlides.map((slide, idx) => (
                <img
                  key={slide.image}
                  src={slide.image}
                  alt={`${schoolName} campus highlight ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
                    idx === activeSlide
                      ? 'opacity-100'
                      : 'opacity-0 pointer-events-none'
                  }`}
                />
              ))}

              <div
                className="absolute inset-0 bg-[#071633]/45 sm:bg-transparent"
                aria-hidden="true"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#071633]/92 via-[#071633]/65 sm:via-[#071633]/52 to-[#071633]/20 sm:to-[#071633]/12"
                aria-hidden="true"
              />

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
                onClick={() =>
                  setActiveSlide((prev) => (prev + 1) % heroSlides.length)
                }
                className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full bg-black/25 text-white/85 hover:bg-[#0A224E]/80 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>

              <div className="relative z-10 w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-12 pb-16 sm:py-16">
                <div className="max-w-xl">
                  <h1 className="font-school-serif text-[31px] sm:text-[46px] lg:text-[54px] font-bold leading-[1.12] tracking-tight text-white drop-shadow-sm">
                    <span className="block">{currentHero.headlineLine1}</span>
                    <span className="block">
                      {currentHero.headlineAccentStart}
                      <span className="text-[#F5B82E]">
                        {currentHero.headlineGold}
                      </span>
                    </span>
                  </h1>
                  <p className="mt-3.5 sm:mt-4 max-w-lg text-[15px] sm:text-[18px] leading-relaxed text-slate-100/95">
                    {currentHero.subtitle}
                  </p>

                  <div className="mt-6 sm:mt-7 flex flex-wrap items-center gap-3 sm:gap-3.5">
                    <button
                      type="button"
                      onClick={() => scrollToSection('welcome')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 sm:px-6 py-3 text-[13.5px] sm:text-[14px] font-bold text-[#0A224E] shadow-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Explore Our School</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <Link
                      href={path('/apply')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white/80 bg-[#0A224E]/65 hover:bg-[#0A224E]/90 px-5 sm:px-6 py-3 text-[13.5px] sm:text-[14px] font-semibold text-white backdrop-blur-xs transition-colors whitespace-nowrap"
                    >
                      <span>Admissions 2027</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </div>

              <div className="absolute bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5">
                {heroSlides.map((slide, idx) => (
                  <button
                    key={slide.headlineLine1}
                    type="button"
                    aria-label={`View slide ${idx + 1}`}
                    aria-current={idx === activeSlide ? 'true' : undefined}
                    onClick={() => setActiveSlide(idx)}
                    className={`h-3 w-3 sm:h-2.5 sm:w-2.5 rounded-full transition-all cursor-pointer ${
                      idx === activeSlide
                        ? 'bg-[#F5B82E] scale-110'
                        : 'bg-white/85 hover:bg-white'
                    }`}
                  />
                ))}
              </div>
            </section>

            {/* ── 4. 4-Column Quick-Action Strip ──────────────────────────── */}
            <section
              aria-label="Quick school links"
              className="bg-[#F8FAFC] border-b border-slate-200"
            >
              <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 grid grid-cols-2 lg:grid-cols-4 divide-x-0 lg:divide-x divide-slate-300/80 [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-slate-200 lg:[&>*:nth-child(odd)]:border-r-0 [&>*:nth-child(n+3)]:border-t [&>*:nth-child(n+3)]:border-slate-200 lg:[&>*:nth-child(n+3)]:border-t-0">
                <Link
                  href={path('/apply')}
                  className="flex min-h-[58px] items-center justify-center gap-2 sm:gap-3 px-3 sm:px-4 py-4 sm:py-5 text-[#0A224E] hover:bg-slate-100/80 transition-colors group text-center"
                >
                  <GraduationCap className="h-5 w-5 sm:h-6 sm:w-6 text-[#0A224E] group-hover:text-[#D99B1C] transition-colors shrink-0" />
                  <span className="font-school-serif text-[13.5px] sm:text-[16px] lg:text-[17px] font-bold leading-snug">
                    Admissions
                  </span>
                </Link>

                <button
                  type="button"
                  onClick={openCalendarModal}
                  className="flex min-h-[58px] items-center justify-center gap-2 sm:gap-3 px-3 sm:px-4 py-4 sm:py-5 text-[#0A224E] hover:bg-slate-100/80 transition-colors group text-center cursor-pointer"
                >
                  <CalendarDays className="h-5 w-5 sm:h-6 sm:w-6 text-[#0A224E] group-hover:text-[#D99B1C] transition-colors shrink-0" />
                  <span className="font-school-serif text-[13.5px] sm:text-[16px] lg:text-[17px] font-bold leading-snug">
                    Academic Calendar
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('news')}
                  className="flex min-h-[58px] items-center justify-center gap-2 sm:gap-3 px-3 sm:px-4 py-4 sm:py-5 text-[#0A224E] hover:bg-slate-100/80 transition-colors group text-center cursor-pointer"
                >
                  <Newspaper className="h-5 w-5 sm:h-6 sm:w-6 text-[#0A224E] group-hover:text-[#D99B1C] transition-colors shrink-0" />
                  <span className="font-school-serif text-[13.5px] sm:text-[16px] lg:text-[17px] font-bold leading-snug">
                    School News
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openContactModal()}
                  className="flex min-h-[58px] items-center justify-center gap-2 sm:gap-3 px-3 sm:px-4 py-4 sm:py-5 text-[#0A224E] hover:bg-slate-100/80 transition-colors group text-center cursor-pointer"
                >
                  <Mail className="h-5 w-5 sm:h-6 sm:w-6 text-[#0A224E] group-hover:text-[#D99B1C] transition-colors shrink-0" />
                  <span className="font-school-serif text-[13.5px] sm:text-[16px] lg:text-[17px] font-bold leading-snug">
                    Contact the School
                  </span>
                </button>
              </div>
            </section>

            {/* ── 5. Welcome to School + Discover Our School ──────────────── */}
            <section id="welcome" className="bg-white py-11 sm:py-16">
              <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-0 items-start">
                  <div className="lg:col-span-5 pb-8 border-b border-slate-200 lg:pb-0 lg:border-b-0 lg:pr-9 lg:border-r lg:border-slate-200">
                    <h2 className="font-school-serif text-[24px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                      {cmsHome?.principalHeading || `Welcome to ${shortName}`}
                    </h2>
                    <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />

                    <div className="mt-6 grid grid-cols-1 sm:grid-cols-[170px_1fr] xl:grid-cols-[195px_1fr] gap-5 items-start">
                      <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 shadow-xs aspect-[3/4] w-full max-w-[200px] sm:max-w-none">
                        <img
                          src={principalPhoto}
                          alt={`Principal of ${schoolName}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover object-[50%_18%] scale-[1.12]"
                        />
                      </div>

                      <div>
                        <p className="text-[13.5px] leading-[1.68] text-slate-600">
                          {cmsHome?.principalExcerpt ||
                            `At ${schoolName}, we are committed to providing quality education in a safe, supportive and nurturing environment. Our goal is to develop confident, disciplined and well-rounded individuals who will contribute positively to our community and the nation.`}
                        </p>

                        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
                          <div>
                            <p className="font-school-serif italic font-bold text-[14.5px] text-[#0A224E]">
                              {cmsHome?.principalName || 'Dr. Samuel K. Davies'}
                            </p>
                            <p className="text-[12.5px] text-slate-500">
                              {cmsHome?.principalRole || 'Principal'}
                            </p>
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

                  <div id="discover" className="lg:col-span-7 lg:pl-9">
                    <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                      {cmsHome?.discoverTitle || 'Discover Our School'}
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
                              <span className="text-[14px] font-bold">
                                {card.label}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* ── 6. Admissions 2027 Banner ───────────────────────────────── */}
            <section
              id="admissions"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pb-14"
            >
              <div className="relative overflow-hidden rounded-2xl bg-[#0A224E] shadow-md min-h-[210px] sm:min-h-[235px] flex items-center">
                <img
                  src={admissionsBannerImage}
                  alt={`Students at ${schoolName}`}
                  referrerPolicy="no-referrer"
                  className="absolute right-0 top-0 h-full w-full sm:w-[74%] object-cover object-center"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-r from-[#0A224E] via-[#0A224E]/90 sm:via-[#0A224E]/80 to-transparent"
                  aria-hidden="true"
                />
                <div
                  className="hidden sm:block absolute inset-y-0 left-0 w-[55%] bg-gradient-to-r from-[#0A224E] via-[#0A224E]/95 to-transparent"
                  style={{
                    clipPath: 'polygon(0 0, 100% 0, 78% 100%, 0% 100%)',
                  }}
                  aria-hidden="true"
                />

                <div className="relative z-10 px-6 py-8 sm:px-10 sm:py-10 max-w-lg">
                  <h2 className="font-school-serif text-[30px] sm:text-[36px] font-bold text-white leading-tight">
                    {cmsHome?.admissionsBannerTitle || 'Admissions 2027'}
                  </h2>
                  <p className="mt-1.5 text-[14.5px] sm:text-[16px] text-slate-100">
                    {cmsHome?.admissionsBannerSubtitle ||
                      'Join our growing family of learners and achievers.'}
                  </p>
                  <Link
                    href={path('/apply')}
                    className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-6 py-2.5 text-[14px] font-bold text-[#0A224E] shadow-sm transition-colors"
                  >
                    <span>{cmsHome?.admissionsBannerCta || 'Apply Now'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </section>

            {/* ── 7. News & Events (3-Column Showcase) ────────────────────── */}
            <section
              id="news"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pb-14 sm:pb-16"
            >
              <h2 className="font-school-serif text-[24px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                News &amp; Events
              </h2>
              <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />

              <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 [&>*:nth-child(3)]:sm:col-span-2 [&>*:nth-child(3)]:lg:col-span-1">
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
                        className="mt-4 inline-flex min-h-[36px] items-center gap-1.5 py-1 text-[13px] font-bold text-[#0A224E] hover:text-[#D99B1C] transition-colors self-start cursor-pointer"
                      >
                        <span>Read More</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* ── 8. Testimonial & Our Core Values Band ───────────────────── */}
            <section
              id="values"
              className="relative overflow-hidden bg-[#0A224E] text-white py-10 sm:py-12"
            >
              <div
                className="pointer-events-none absolute -right-10 top-1/2 -translate-y-1/2 opacity-[0.07]"
                aria-hidden="true"
              >
                <SchoolCrestLogo className="h-56 w-56 text-white" monochrome />
              </div>

              <div className="relative z-10 w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20">
                <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-7 sm:gap-8 items-center">
                  <div className="flex items-start gap-3 sm:gap-4">
                    <span
                      className="font-school-serif text-[40px] sm:text-[52px] leading-none text-[#F5B82E] select-none shrink-0 -mt-1"
                      aria-hidden="true"
                    >
                      &ldquo;
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-school-serif italic text-[15.5px] sm:text-[18px] leading-relaxed text-slate-100">
                        &ldquo;{currentTestimonial.quote}&rdquo;
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                        <p className="text-[13px] sm:text-[13.5px] font-medium text-slate-200">
                          &mdash; {currentTestimonial.author}
                        </p>
                        <div className="flex items-center gap-2">
                          {testimonials.map((item, idx) => (
                            <button
                              key={`${item.author}-${idx}`}
                              type="button"
                              aria-label={`View testimonial ${idx + 1}`}
                              onClick={() => setActiveTestimonial(idx)}
                              className={`h-2.5 rounded-full transition-all cursor-pointer ${
                                idx === activeTestimonial % testimonials.length
                                  ? 'w-6 bg-[#F5B82E]'
                                  : 'w-2.5 bg-white/40 hover:bg-white/75'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-white/15 lg:pt-0 lg:border-t-0 lg:border-l-2 lg:border-[#F5B82E] lg:pl-8">
                    <h2 className="font-school-serif text-[21px] sm:text-[23px] font-bold text-[#F5B82E]">
                      {cmsHome?.coreValuesHeading || 'Our Core Values'}
                    </h2>
                    <p className="mt-2.5 text-[14.5px] sm:text-[15.5px] font-semibold tracking-wide text-white flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      {(coreValueTokens.length > 0
                        ? coreValueTokens
                        : ['Excellence', 'Integrity', 'Discipline', 'Service']
                      ).map((val, idx, arr) => (
                        <React.Fragment key={`${val}-${idx}`}>
                          <span>{val}</span>
                          {idx < arr.length - 1 && (
                            <span
                              className="text-[#F5B82E]"
                              aria-hidden="true"
                            >
                              &bull;
                            </span>
                          )}
                        </React.Fragment>
                      ))}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </main>

          {/* ── MODAL 1: Principal's Full Welcome Letter ────────────────────── */}
          {principalModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="principal-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setPrincipalModalOpen(false)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex shrink-0 items-center justify-between bg-[#0A224E] px-5 sm:px-6 py-4 text-white">
                  <div className="min-w-0 pr-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5B82E]">
                      Office of the Principal
                    </p>
                    <h3
                      id="principal-modal-title"
                      className="font-school-serif text-lg sm:text-xl font-bold truncate"
                    >
                      Welcome to {schoolName}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close welcome letter"
                    onClick={() => setPrincipalModalOpen(false)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row gap-5 items-start">
                    <img
                      src="/school-site/principal.jpg"
                      alt="Principal portrait"
                      className="h-44 w-36 rounded-lg object-cover object-[50%_18%] border border-slate-200 shrink-0"
                    />
                    <div className="space-y-3 text-sm leading-relaxed text-slate-700">
                      <p>Dear Parents, Guardians, and Prospective Students,</p>
                      <p>
                        Welcome to {schoolName}, where academic rigor goes hand
                        in hand with integrity, discipline, and service. Our
                        dedicated educators create structured classrooms where
                        students are challenged to think critically, speak with
                        clarity, and treat one another with respect.
                      </p>
                      <p>
                        Whether through our sciences, humanities, athletics, or
                        leadership societies, every learner is known by name and
                        supported toward their highest potential.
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
                        href={path('/about')}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-[#0A224E] hover:bg-slate-50"
                      >
                        <span>About Our School</span>
                      </Link>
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
                          openContactModal();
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

          {/* ── MODAL 2: Discover Our School Detail Showcase ────────────────── */}
          {selectedDiscover && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="discover-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setSelectedDiscover(null)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative h-44 sm:h-52 w-full shrink-0 bg-[#0A224E]">
                  <img
                    src={selectedDiscover.image}
                    alt={selectedDiscover.label}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0A224E] via-[#0A224E]/45 to-transparent" />
                  <button
                    type="button"
                    aria-label="Close detail dialog"
                    onClick={() => setSelectedDiscover(null)}
                    className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/75 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <div className="absolute bottom-4 left-5 right-5 sm:left-6 sm:right-6 text-white">
                    <span className="inline-block rounded-full bg-[#F5B82E] px-3 py-0.5 text-[11px] font-bold text-[#0A224E]">
                      {selectedDiscover.label}
                    </span>
                    <h3
                      id="discover-modal-title"
                      className="font-school-serif mt-2 text-xl sm:text-2xl font-bold"
                    >
                      {selectedDiscover.headline}
                    </h3>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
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
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2.5 text-xs font-bold text-[#0A224E]"
                      >
                        <span>{selectedDiscover.ctaLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    ) : selectedDiscover.key === 'campus' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDiscover(null);
                          openContactModal('Campus Visit Request');
                        }}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2.5 text-xs font-bold text-[#0A224E] cursor-pointer"
                      >
                        <span>{selectedDiscover.ctaLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDiscover(null);
                          openCalendarModal();
                        }}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2.5 text-xs font-bold text-[#0A224E] cursor-pointer"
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

          {/* ── MODAL 3: News & Event Article Reader ────────────────────────── */}
          {selectedStory && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="news-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setSelectedStory(null)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative h-48 sm:h-56 w-full shrink-0 bg-[#0A224E]">
                  <img
                    src={selectedStory.image}
                    alt={selectedStory.title}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Close news story"
                    onClick={() => setSelectedStory(null)}
                    className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-3">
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
                    className="font-school-serif text-xl sm:text-2xl font-bold text-[#0A224E]"
                  >
                    {selectedStory.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {selectedStory.fullText}
                  </p>
                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedStory(null)}
                      className="min-h-[40px] py-1 text-xs font-semibold text-slate-600 hover:text-[#0A224E] cursor-pointer"
                    >
                      &larr; Back to News &amp; Events
                    </button>
                    <Link
                      href={path('/apply')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#0A224E] px-4 py-2 text-xs font-bold text-white hover:bg-[#143778]"
                    >
                      <span>Admissions 2027</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </SchoolSiteChrome>
  );
}
