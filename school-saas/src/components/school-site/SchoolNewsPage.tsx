'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  Newspaper,
  Search,
  User,
  X,
} from 'lucide-react';
import type { PublicCalendarEvent, PublicTenant } from '@/lib/public-tenant';
import {
  safeCmsImageUrl,
  type SchoolWebsiteConfig,
} from '@/lib/types/school-website-cms';
import { tenantPath } from '@/lib/tenant-url';
import { submitSchoolInquiry } from '@/app/actions/school-public';
import { SchoolSiteChrome } from './SchoolSiteChrome';
import {
  formatEventTime,
  formatReadableDate,
  getSchoolShortName,
} from './school-site-utils';

interface SchoolNewsPageProps {
  tenant: PublicTenant;
  calendarEvents: PublicCalendarEvent[];
  websiteConfig?: SchoolWebsiteConfig | null;
}

type NewsFilterTab =
  | 'All Updates'
  | 'School News'
  | 'Academic Updates'
  | 'Sports News'
  | 'Upcoming Events'
  | 'Announcements';

interface NewsArticle {
  id: string;
  dateLabel: string;
  badge: string;
  filterGroup: Exclude<NewsFilterTab, 'All Updates'>;
  title: string;
  excerpt: string;
  fullText: string[];
  author: string;
  sectionLabel: string;
  location: string;
  image: string;
  isFeatured?: boolean;
}

interface UpcomingEventCard {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  monthLabel: string;
  dayLabel: string;
  yearLabel: string;
  timeLabel: string;
  locationLabel: string;
  description: string;
  isAllDay: boolean;
}

const FILTER_TABS: NewsFilterTab[] = [
  'All Updates',
  'School News',
  'Academic Updates',
  'Sports News',
  'Upcoming Events',
  'Announcements',
];

function parseDateBadgeParts(dateStr: string): {
  monthLabel: string;
  dayLabel: string;
  yearLabel: string;
} {
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return { monthLabel: 'JAN', dayLabel: '08', yearLabel: '2027' };
  }
  const monthLabel = parsed
    .toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
    .toUpperCase();
  const dayLabel = String(parsed.getUTCDate()).padStart(2, '0');
  const yearLabel = String(parsed.getUTCFullYear());
  return { monthLabel, dayLabel, yearLabel };
}

function downloadIcsEvent(event: UpcomingEventCard, schoolName: string) {
  const cleanDate = event.startDate.replace(/-/g, '').slice(0, 8) || '20270108';
  const cleanEnd = event.endDate.replace(/-/g, '').slice(0, 8) || cleanDate;
  const escapedSummary = event.title.replace(/[,;]/g, ' ');
  const escapedLocation = event.locationLabel.replace(/[,;]/g, ' ');
  const escapedDesc = `${event.description} (${schoolName})`.replace(
    /[\r\n]+/g,
    ' '
  );

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SchoolSaaS//School Events Calendar//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@school-calendar`,
    `DTSTART;VALUE=DATE:${cleanDate}`,
    `DTEND;VALUE=DATE:${cleanEnd}`,
    `SUMMARY:${escapedSummary}`,
    `LOCATION:${escapedLocation}`,
    `DESCRIPTION:${escapedDesc}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${event.id}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function matchesNewsSearch(textFields: string[], query: string): boolean {
  if (!query) return true;
  return textFields.some((val) => val.toLowerCase().includes(query));
}

export function SchoolNewsPage({
  tenant,
  calendarEvents,
  websiteConfig,
}: SchoolNewsPageProps) {
  const cmsNews = websiteConfig?.news;
  const schoolName = tenant.name || 'Greenwood High School';
  const shortName = getSchoolShortName(schoolName);
  const homeHref = tenantPath(tenant.slug, '/');

  const [activeFilter, setActiveFilter] =
    useState<NewsFilterTab>('All Updates');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(
    null
  );
  const [addedEventIds, setAddedEventIds] = useState<Record<string, boolean>>(
    {}
  );

  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);
  const [newsletterError, setNewsletterError] = useState<string | null>(null);
  const [newsletterSuccessCode, setNewsletterSuccessCode] = useState<
    string | null
  >(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedArticle(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const publishedCmsArticles: NewsArticle[] = useMemo(() => {
    if (!cmsNews?.articles) return [];
    return cmsNews.articles
      .filter((a) => a.isPublished)
      .map((a) => ({
        id: a.id,
        dateLabel: a.dateLabel,
        badge: a.badge || 'NEWS',
        filterGroup: a.filterGroup || 'School News',
        title: a.title,
        excerpt: a.excerpt,
        fullText:
          Array.isArray(a.fullText) && a.fullText.length > 0
            ? a.fullText
            : [a.excerpt],
        author: a.author || 'Administration',
        sectionLabel: a.sectionLabel || 'School Events',
        location: a.location || 'Main Campus',
        image: safeCmsImageUrl(a.image, '/school-site/debate-assembly.jpg'),
        isFeatured: Boolean(a.isFeatured),
      }));
  }, [cmsNews]);

  const featuredArticle: NewsArticle = useMemo(() => {
    const cmsFeatured =
      publishedCmsArticles.find((a) => a.isFeatured) ||
      publishedCmsArticles[0];
    if (cmsFeatured) return cmsFeatured;
    return {
      id: 'speech-prize-giving-2026',
      dateLabel: 'Dec 18, 2026',
      badge: 'FEATURED NEWS',
      filterGroup: 'School News',
      title: `${schoolName} Celebrates Annual Speech & Prize Giving Day 2026`,
      excerpt:
        'Students, faculty, and distinguished guests gathered for our flagship annual event celebrating academic excellence, moral leadership, and outstanding community contributions over the past year.',
      fullText: [
        `Students, parents, educators, and invited civic guests assembled at the ${schoolName} Main Assembly Hall on December 18, 2026 to mark our Annual Speech & Prize Giving Day.`,
        `Honors were presented to top-performing scholars across Junior and Senior Secondary classes alongside special prizes for scientific innovation, persuasive debate, athletics leadership, and dedicated community service.`,
        `In his keynote address, Principal Dr. Samuel K. Davies commended the resilience of students and the partnership of families while outlining campus investments planned for the 2027 academic session.`,
      ],
      author: 'Administration',
      sectionLabel: 'School Events',
      location: 'Main Assembly Hall',
      image: '/school-site/debate-assembly.jpg',
      isFeatured: true,
    };
  }, [schoolName, publishedCmsArticles]);

  const baseArticles: NewsArticle[] = useMemo(
    () => [
      {
        id: 'inter-house-debate-2026',
        dateLabel: 'Dec 10, 2026',
        badge: 'ACADEMICS',
        filterGroup: 'Academic Updates',
        title: 'Inter-House Debate Competition: Kono House Clinches First Place',
        excerpt:
          'Our senior debaters showcased exceptional rhetoric and critical reasoning on topical issues facing West African development.',
        fullText: [
          `Speakers from Kono, Bonthe, Gola, and Loko Houses faced off in a lively two-round championship inside the Main Assembly Hall.`,
          `Judges praised the clarity, statistical evidence, and poised rebuttals demonstrated by every finalist, with Kono House earning first-place honors by a narrow margin.`,
        ],
        author: 'Languages & Humanities Dept.',
        sectionLabel: 'Academic Updates',
        location: 'School Assembly Hall',
        image: '/school-site/debate-assembly.jpg',
      },
      {
        id: 'football-tournament-2026',
        dateLabel: 'Dec 05, 2026',
        badge: 'SPORTS',
        filterGroup: 'Sports News',
        title: `${shortName} Football Team Triumphs in Inter-School Tournament`,
        excerpt:
          'A hard-fought 2-1 victory secures the regional championship trophy for our senior boys football team.',
        fullText: [
          `Cheered on by classmates, staff, and alumni, the ${schoolName} senior football squad sealed a 2-1 victory in the regional secondary schools tournament final.`,
          `Coach and team captains credited disciplined morning training, tactical teamwork, and strong sportsmanship across all five tournament fixtures.`,
        ],
        author: 'Athletics Department',
        sectionLabel: 'Sports & Athletics',
        location: 'School Sports Ground',
        image: '/school-site/football.jpg',
      },
      {
        id: 'annual-science-fair-2026',
        dateLabel: 'Nov 24, 2026',
        badge: 'INNOVATION',
        filterGroup: 'Academic Updates',
        title: 'Students Showcase Sustainable Solutions at Annual Science Fair',
        excerpt:
          'From solar-powered irrigation prototypes to recycled bio-filtration systems, JSS and SSS students impressed external judges.',
        fullText: [
          `More than 30 student teams presented practical engineering, chemistry, and environmental prototypes during the Annual Science & Innovation Fair at ${schoolName}.`,
          `Visiting university faculty highlighted projects focused on clean drinking water filtration, low-cost solar charging, and urban agriculture.`,
        ],
        author: 'Natural Sciences Faculty',
        sectionLabel: 'STEM & Innovation',
        location: 'Science Laboratories',
        image: '/hero/science.jpg',
      },
      {
        id: 'cultural-day-2026',
        dateLabel: 'Nov 12, 2026',
        badge: 'CULTURE',
        filterGroup: 'School News',
        title: 'Cultural Day 2026: Celebrating Diversity and Heritage',
        excerpt:
          'An unforgettable celebration of Sierra Leonean traditions, traditional attire, drumming, and drama across all four school houses.',
        fullText: [
          `The campus courtyard came alive with music, poetry, culinary exhibitions, and historical showcases honoring national and regional heritage.`,
          `Students collaborated across all year groups to stage traditional dances, folklore performances, and heritage storytelling for visiting parents.`,
        ],
        author: 'Creative Arts & Culture',
        sectionLabel: 'Student Life',
        location: 'Campus Courtyard',
        image: '/school-site/hero-students.jpg',
      },
      {
        id: 'pta-general-meeting-2026',
        dateLabel: 'Oct 28, 2026',
        badge: 'ANNOUNCEMENT',
        filterGroup: 'Announcements',
        title: 'PTA General Meeting Discusses Infrastructure Expansion',
        excerpt:
          'Parents and school leadership reviewed progress on the new multi-purpose hall and science lab facilities.',
        fullText: [
          `During the Term 1 Parent-Teacher Association assembly, school administrators shared architectural milestones for expanding ICT workstations and physics laboratory benches.`,
          `Families also reviewed upcoming examination schedules, student welfare initiatives, and parent volunteer opportunities for the 2027 academic calendar.`,
        ],
        author: 'Office of the Principal',
        sectionLabel: 'Official Announcements',
        location: 'Main Assembly Hall',
        image: '/hero/classroom.jpg',
      },
      {
        id: 'campus-green-initiative-2026',
        dateLabel: 'Oct 15, 2026',
        badge: 'COMMUNITY',
        filterGroup: 'School News',
        title: `${shortName} Community Service Club Launches Campus Green Initiative`,
        excerpt:
          'Over 100 student volunteers participated in planting native trees and establishing our campus botanical garden.',
        fullText: [
          `Members of the Red Cross & Community Service Club partnered with science educators to plant shade trees, herbs, and native flowering shrubs along the northern campus walkway.`,
          `Weekly student stewardship teams now maintain composting stations and outdoor learning beds throughout the academic year.`,
        ],
        author: 'Community Service Club',
        sectionLabel: 'Community & Service',
        location: 'Campus Botanical Grounds',
        image: '/school-site/campus-grounds.jpg',
      },
    ],
    [schoolName, shortName]
  );

  const calendarBackedNews: NewsArticle[] = useMemo(() => {
    if (calendarEvents.length === 0) return [];
    const categoryImages: Record<string, string> = {
      Sports: '/school-site/football.jpg',
      Academic: '/school-site/debate-assembly.jpg',
      Examinations: '/hero/classroom.jpg',
      Meeting: '/hero/campus.jpg',
      Administrative: '/school-site/campus-grounds.jpg',
    };

    return calendarEvents.slice(0, 3).map((ev) => ({
      id: `cal-news-${ev.id}`,
      dateLabel: formatReadableDate(ev.start_date),
      badge: ev.category.toUpperCase(),
      filterGroup: 'Upcoming Events',
      title: ev.title,
      excerpt:
        ev.description?.trim() ||
        `Scheduled on ${formatReadableDate(ev.start_date)}${
          ev.location ? ` at ${ev.location}` : ''
        }.`,
      fullText: [
        ev.description?.trim() ||
          `${ev.title} is scheduled on the official ${schoolName} calendar for ${formatReadableDate(ev.start_date)}.`,
        `Time: ${formatEventTime(
          ev.start_time,
          ev.end_time,
          ev.is_all_day
        )}${ev.location ? ` · Venue: ${ev.location}` : ''}.`,
      ],
      author: 'Academic Calendar Desk',
      sectionLabel: 'Upcoming Events',
      location: ev.location || 'Main Campus',
      image: categoryImages[ev.category] || '/hero/campus.jpg',
    }));
  }, [calendarEvents, schoolName]);

  const upcomingEventsList: UpcomingEventCard[] = useMemo(() => {
    const defaultEvents: UpcomingEventCard[] = [
      {
        id: 'first-term-resumption-2027',
        title: 'First Term Resumption & Assembly',
        startDate: '2027-01-08',
        endDate: '2027-01-08',
        ...parseDateBadgeParts('2027-01-08'),
        timeLabel: '07:45 AM - 02:00 PM',
        locationLabel: 'Main Assembly Hall',
        description: `Opening assembly, term orientation, and timetable distribution at ${schoolName}.`,
        isAllDay: false,
      },
      {
        id: 'inter-house-sports-2027',
        title: 'Annual Inter-House Sports & Athletics Championship',
        startDate: '2027-02-12',
        endDate: '2027-02-12',
        ...parseDateBadgeParts('2027-02-12'),
        timeLabel: '09:00 AM - 04:20 PM',
        locationLabel: 'School Sports Ground',
        description:
          'All-day track, relay, field athletics, and House Cup award ceremonies.',
        isAllDay: false,
      },
      {
        id: 'midterm-ptc-2027',
        title: 'JSS & SSS Mid-Term Parent-Teacher Conferences',
        startDate: '2027-03-05',
        endDate: '2027-03-05',
        ...parseDateBadgeParts('2027-03-05'),
        timeLabel: '08:30 AM - 03:00 PM',
        locationLabel: 'Classrooms & Auditorium',
        description:
          'Individual academic progress reviews with form tutors and subject educators.',
        isAllDay: false,
      },
    ];

    if (calendarEvents.length === 0) return defaultEvents;

    const mapped = calendarEvents.slice(0, 3).map((ev) => {
      const parts = parseDateBadgeParts(ev.start_date);
      return {
        id: ev.id,
        title: ev.title,
        startDate: ev.start_date,
        endDate: ev.end_date || ev.start_date,
        ...parts,
        timeLabel: formatEventTime(ev.start_time, ev.end_time, ev.is_all_day),
        locationLabel: ev.location || 'Main Campus',
        description:
          ev.description?.trim() ||
          `${ev.category} activity at ${schoolName}.`,
        isAllDay: ev.is_all_day,
      };
    });

    while (mapped.length < 3) {
      mapped.push(defaultEvents[mapped.length]);
    }
    return mapped;
  }, [calendarEvents, schoolName]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const showFeaturedArticle = useMemo(() => {
    const matchesTab =
      activeFilter === 'All Updates' ||
      activeFilter === featuredArticle.filterGroup;
    const matchesQuery = matchesNewsSearch(
      [
        featuredArticle.title,
        featuredArticle.excerpt,
        featuredArticle.badge,
        featuredArticle.sectionLabel,
      ],
      normalizedQuery
    );
    return matchesTab && matchesQuery;
  }, [activeFilter, normalizedQuery, featuredArticle]);

  const displayedArticles = useMemo(() => {
    const pool =
      activeFilter === 'Upcoming Events'
        ? calendarBackedNews.length > 0
          ? calendarBackedNews
          : upcomingEventsList.map((ev) => ({
              id: `ev-article-${ev.id}`,
              dateLabel: formatReadableDate(ev.startDate),
              badge: 'UPCOMING EVENT',
              filterGroup: 'Upcoming Events' as const,
              title: ev.title,
              excerpt: `${ev.description} Time: ${ev.timeLabel}.`,
              fullText: [
                ev.description,
                `Time: ${ev.timeLabel} · Location: ${ev.locationLabel}`,
              ],
              author: 'School Events Office',
              sectionLabel: 'Upcoming Events',
              location: ev.locationLabel,
              image: '/hero/campus.jpg',
            }))
        : publishedCmsArticles.length > 0
        ? publishedCmsArticles
        : baseArticles;

    return pool.filter((article) => {
      const matchesTab =
        activeFilter === 'All Updates' ||
        activeFilter === 'Upcoming Events' ||
        article.filterGroup === activeFilter;
      const matchesQuery = matchesNewsSearch(
        [
          article.title,
          article.excerpt,
          article.badge,
          article.location,
          article.sectionLabel,
        ],
        normalizedQuery
      );
      return matchesTab && matchesQuery;
    });
  }, [
    activeFilter,
    normalizedQuery,
    baseArticles,
    publishedCmsArticles,
    calendarBackedNews,
    upcomingEventsList,
  ]);

  const filteredUpcomingEvents = useMemo(() => {
    if (!normalizedQuery) return upcomingEventsList;
    const matched = upcomingEventsList.filter((ev) =>
      matchesNewsSearch(
        [ev.title, ev.locationLabel, ev.description, ev.monthLabel],
        normalizedQuery
      )
    );
    return matched.length > 0 ? matched : upcomingEventsList;
  }, [upcomingEventsList, normalizedQuery]);

  const handleAddToCalendar = (ev: UpcomingEventCard) => {
    downloadIcsEvent(ev, schoolName);
    setAddedEventIds((prev) => ({ ...prev, [ev.id]: true }));
  };

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = newsletterEmail.trim();
    if (!trimmedEmail) {
      setNewsletterError('Please enter your email address.');
      return;
    }

    setNewsletterSubmitting(true);
    setNewsletterError(null);
    setNewsletterSuccessCode(null);

    const res = await submitSchoolInquiry({
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      senderName: 'Newsletter Subscriber',
      senderEmail: trimmedEmail,
      topic: 'Monthly Newsletter Subscription',
      message: `Please subscribe ${trimmedEmail} to monthly ${schoolName} news updates and event invitations.`,
    });

    setNewsletterSubmitting(false);

    if (!res.success) {
      setNewsletterError(
        res.error || 'Could not complete newsletter subscription.'
      );
      return;
    }

    setNewsletterSuccessCode(res.referenceCode || 'SUBSCRIBED');
    setNewsletterEmail('');
  };

  const heroImage = safeCmsImageUrl(
    cmsNews?.heroImage,
    '/school-site/hero-students.jpg'
  );

  return (
    <SchoolSiteChrome
      tenant={tenant}
      calendarEvents={calendarEvents}
      websiteConfig={websiteConfig}
      activeNav="news"
    >
      {({ openCalendarModal }) => (
        <>
          <main className="bg-white">
            {/* ── 1. News & Events Hero Banner ───────────────────────────── */}
            <section className="relative overflow-hidden bg-[#0A224E] min-h-[250px] sm:min-h-[300px] flex items-center">
              <img
                src={heroImage}
                alt={`Students gathering for school news and events at ${schoolName}`}
                referrerPolicy="no-referrer"
                className="absolute right-0 top-0 h-full w-full lg:w-[74%] object-cover object-[65%_26%]"
              />
              <div
                className="absolute inset-0 bg-[#071633]/60 md:bg-transparent"
                aria-hidden="true"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#071633] via-[#0A224E]/90 to-[#0A224E]/25"
                aria-hidden="true"
              />
              <div
                className="hidden md:block absolute inset-y-0 left-0 w-[58%] bg-gradient-to-r from-[#071633] via-[#0A224E]/95 to-transparent"
                style={{
                  clipPath: 'polygon(0 0, 100% 0, 78% 100%, 0% 100%)',
                }}
                aria-hidden="true"
              />

              <div className="relative z-10 w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-10 sm:py-14">
                <div className="max-w-xl">
                  <p className="font-school-serif text-[13.5px] sm:text-[15px] font-bold tracking-wide text-[#F5B82E]">
                    {cmsNews?.heroKicker || <>News &amp; Events</>}
                  </p>
                  <h1 className="font-school-serif mt-2 text-[28px] sm:text-[40px] lg:text-[48px] font-bold leading-[1.12] tracking-tight text-white [text-wrap:balance]">
                    {cmsNews?.heroTitle || (
                      <>School News &amp; Upcoming Events</>
                    )}
                  </h1>
                  <p className="mt-3 max-w-lg text-[14.5px] sm:text-[16.5px] leading-relaxed text-slate-100/95">
                    {cmsNews?.heroSubtitle ||
                      'Stay informed with the latest updates, stories, accomplishments, and upcoming events from across our school community.'}
                  </p>

                  <nav
                    aria-label="Breadcrumb"
                    className="mt-4 flex items-center gap-2 text-[12.5px] font-medium"
                  >
                    <Link
                      href={homeHref}
                      className="text-[#F5B82E] hover:underline transition-colors"
                    >
                      Home
                    </Link>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                    <span className="text-slate-200">News &amp; Events</span>
                  </nav>
                </div>
              </div>
            </section>

            {/* ── 2. Filter Tabs & Search Bar ────────────────────────────── */}
            <section
              aria-label="News filter and search controls"
              className="border-b border-slate-200 bg-[#F8FAFC]"
            >
              <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-3.5 sm:py-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                  <div
                    role="tablist"
                    aria-label="News categories"
                    className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0 lg:flex-wrap"
                  >
                    {FILTER_TABS.map((tab) => {
                      const isActive = activeFilter === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setActiveFilter(tab)}
                          className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[12.5px] sm:text-[13px] transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#0A224E] text-white font-semibold shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 font-medium hover:border-[#0A224E]/40 hover:text-[#0A224E]'
                          }`}
                        >
                          {tab}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative w-full lg:w-72 xl:w-80 shrink-0">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      aria-label="Search news and events"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search news & events..."
                      className="w-full min-h-[44px] rounded-full border border-slate-300 bg-white pl-10 pr-9 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        aria-label="Clear search query"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* ── 3. Featured News Showcase Card ─────────────────────────── */}
            {showFeaturedArticle && (
              <section className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-8 sm:pt-10 pb-4">
                <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  <div className="lg:col-span-6 aspect-[16/10] lg:aspect-auto lg:min-h-[300px] overflow-hidden bg-slate-100">
                    <img
                      src={featuredArticle.image}
                      alt={featuredArticle.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-center"
                    />
                  </div>

                  <div className="lg:col-span-6 p-5 sm:p-7 lg:p-8 flex flex-col justify-center">
                    <span className="inline-block self-start rounded bg-[#F5B82E] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#0A224E]">
                      {featuredArticle.badge}
                    </span>

                    <p className="mt-3 text-[12.5px] font-medium text-slate-500 tabular-nums">
                      {featuredArticle.dateLabel}
                    </p>

                    <h2 className="font-school-serif mt-1.5 text-[21px] sm:text-[26px] font-bold text-[#0A224E] leading-[1.24]">
                      {featuredArticle.title}
                    </h2>

                    <p className="mt-3 text-[13.5px] sm:text-[14px] leading-[1.68] text-slate-600">
                      {featuredArticle.excerpt}
                    </p>

                    <p className="mt-3.5 text-[12px] text-slate-500">
                      By {featuredArticle.author} &nbsp;|&nbsp;{' '}
                      {featuredArticle.sectionLabel}
                    </p>

                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => setSelectedArticle(featuredArticle)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 text-[13px] font-bold text-[#0A224E] hover:text-[#D99B1C] transition-colors cursor-pointer"
                      >
                        <span>Read Full Story</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </article>
              </section>
            )}

            {/* ── 4. Latest News & Announcements Grid ────────────────────── */}
            <section
              id="latest-news"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-8 pb-10"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-school-serif text-[24px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    Latest News &amp; Announcements
                  </h2>
                  <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />
                </div>

                {(activeFilter !== 'All Updates' || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFilter('All Updates');
                      setSearchQuery('');
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-[#0A224E] hover:bg-slate-50 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Reset Filters</span>
                  </button>
                )}
              </div>

              {displayedArticles.length === 0 ? (
                <div className="mt-6 rounded-xl border border-slate-200 bg-[#F8FAFC] p-8 text-center">
                  <Newspaper className="mx-auto h-8 w-8 text-slate-400" />
                  <h3 className="font-school-serif mt-3 text-lg font-bold text-[#0A224E]">
                    No matching news updates found
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Try another keyword or clear your category filter to view all
                    announcements from {schoolName}.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFilter('All Updates');
                      setSearchQuery('');
                    }}
                    className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#0A224E] px-5 py-2 text-xs font-bold text-white hover:bg-[#133470] cursor-pointer"
                  >
                    Show All Updates
                  </button>
                </div>
              ) : (
                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {displayedArticles.map((article) => (
                    <article
                      key={article.id}
                      className="group rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:border-[#0A224E]/35 hover:shadow-md transition-all flex flex-col sm:flex-row gap-4 items-stretch"
                    >
                      <div className="aspect-[16/10] sm:aspect-auto sm:w-28 md:w-32 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                        <img
                          src={article.image}
                          alt={article.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                        />
                      </div>

                      <div className="flex flex-1 flex-col min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11.5px] font-medium text-slate-500 tabular-nums">
                            {article.dateLabel}
                          </span>
                          <span className="rounded bg-[#F5B82E] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#0A224E]">
                            {article.badge}
                          </span>
                        </div>

                        <h3 className="font-school-serif mt-2 text-[15.5px] font-bold text-[#0A224E] leading-snug">
                          {article.title}
                        </h3>

                        <p className="mt-1.5 flex-1 text-[12.5px] leading-[1.6] text-slate-600 line-clamp-3">
                          {article.excerpt}
                        </p>

                        <button
                          type="button"
                          onClick={() => setSelectedArticle(article)}
                          className="mt-3 inline-flex min-h-[36px] items-center gap-1 text-[12.5px] font-bold text-[#0A224E] hover:text-[#D99B1C] transition-colors self-start cursor-pointer"
                        >
                          <span>Read More</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* ── 5. Upcoming Events Calendar ────────────────────────────── */}
            <section
              id="upcoming-events"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-4 pb-12 sm:pb-14"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-school-serif text-[24px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    Upcoming Events Calendar
                  </h2>
                  <p className="mt-1 text-[13.5px] text-slate-500">
                    Mark your calendar for key dates and school activities
                  </p>
                </div>

                <button
                  type="button"
                  onClick={openCalendarModal}
                  className="inline-flex min-h-[40px] items-center gap-1.5 self-start sm:self-auto rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-[#0A224E] hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-[#D99B1C]" />
                  <span>View Full Calendar</span>
                </button>
              </div>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 [&>*:nth-child(3)]:md:col-span-2 [&>*:nth-child(3)]:lg:col-span-1">
                {filteredUpcomingEvents.map((ev) => {
                  const isAdded = Boolean(addedEventIds[ev.id]);
                  return (
                    <article
                      key={ev.id}
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5 shadow-xs flex items-start gap-4"
                    >
                      <div className="w-[62px] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white text-center shadow-2xs">
                        <div className="bg-[#0A224E] px-2 py-2 text-white">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-200 leading-none">
                            {ev.monthLabel}
                          </p>
                          <p className="mt-1 font-school-serif text-[22px] font-bold leading-none tabular-nums">
                            {ev.dayLabel}
                          </p>
                        </div>
                        <div className="bg-[#F5B82E] py-1 text-[11px] font-extrabold text-[#0A224E] tabular-nums">
                          {ev.yearLabel}
                        </div>
                      </div>

                      <div className="min-w-0 flex-1">
                        <h3 className="font-school-serif text-[15.5px] font-bold text-[#0A224E] leading-snug">
                          {ev.title}
                        </h3>
                        <p className="mt-2 text-[12px] text-slate-600 tabular-nums">
                          Time: {ev.timeLabel}
                        </p>
                        <p className="mt-0.5 text-[12px] text-slate-600">
                          Location: {ev.locationLabel}
                        </p>

                        <button
                          type="button"
                          onClick={() => handleAddToCalendar(ev)}
                          className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 text-[12.5px] font-bold text-[#0A224E] hover:text-[#D99B1C] transition-colors cursor-pointer"
                        >
                          {isAdded ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                              <span className="text-emerald-800">
                                Added to Calendar (.ics)
                              </span>
                            </>
                          ) : (
                            <>
                              <span>Add to Calendar</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* ── 6. Stay Updated Newsletter Banner ──────────────────────── */}
            <section
              aria-label="School newsletter subscription"
              className="bg-[#0A224E] text-white border-t border-white/10"
            >
              <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-9 sm:py-11">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="max-w-xl">
                    <h2 className="font-school-serif text-[23px] sm:text-[28px] font-bold text-white leading-tight">
                      {cmsNews?.newsletterHeading ||
                        `Stay Updated with ${shortName}`}
                    </h2>
                    <p className="mt-2 text-[13.5px] sm:text-[14.5px] leading-relaxed text-slate-200">
                      {cmsNews?.newsletterSubtitle ||
                        'Subscribe to our monthly newsletter to receive school updates, student achievements, and event invitations directly to your inbox.'}
                    </p>
                  </div>

                  <div className="w-full lg:w-auto lg:min-w-[430px] xl:min-w-[470px]">
                    <form
                      onSubmit={handleNewsletterSubmit}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
                    >
                      <input
                        type="email"
                        required
                        aria-label="Email address for school newsletter"
                        value={newsletterEmail}
                        onChange={(e) => {
                          setNewsletterEmail(e.target.value);
                          if (newsletterError) setNewsletterError(null);
                        }}
                        placeholder="Email address"
                        className="w-full min-h-[44px] sm:flex-1 rounded-lg border border-white/20 bg-white px-4 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#F5B82E] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={newsletterSubmitting}
                        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] disabled:opacity-60 px-6 py-2.5 text-[13.5px] font-bold text-[#0A224E] shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>
                          {newsletterSubmitting
                            ? 'Subscribing...'
                            : 'Subscribe Now'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </form>

                    {newsletterError && (
                      <p className="mt-2.5 text-xs font-medium text-rose-200">
                        {newsletterError}
                      </p>
                    )}

                    {newsletterSuccessCode && (
                      <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs text-emerald-100">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F5B82E]" />
                        <span>
                          Subscribed to {shortName} updates (Ref:{' '}
                          <strong className="tabular-nums">
                            {newsletterSuccessCode}
                          </strong>
                          ).
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </main>

          {/* ── MODAL: Full News Story Reader ──────────────────────────── */}
          {selectedArticle && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="news-article-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setSelectedArticle(null)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative h-48 sm:h-56 w-full shrink-0 bg-[#0A224E]">
                  <img
                    src={selectedArticle.image}
                    alt={selectedArticle.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#071633]/85 via-[#071633]/25 to-transparent" />
                  <button
                    type="button"
                    aria-label="Close news article"
                    onClick={() => setSelectedArticle(null)}
                    className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                  <div className="absolute bottom-4 left-5 right-5 sm:left-6 sm:right-6">
                    <span className="inline-block rounded bg-[#F5B82E] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#0A224E]">
                      {selectedArticle.badge}
                    </span>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="h-3.5 w-3.5 text-[#0A224E]" />
                      {selectedArticle.dateLabel}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-[#0A224E]" />
                      By {selectedArticle.author}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#0A224E]" />
                      {selectedArticle.location}
                    </span>
                  </div>

                  <h3
                    id="news-article-modal-title"
                    className="font-school-serif text-xl sm:text-2xl font-bold text-[#0A224E] leading-snug"
                  >
                    {selectedArticle.title}
                  </h3>

                  <div className="space-y-3 text-sm leading-relaxed text-slate-700">
                    {selectedArticle.fullText.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedArticle(null);
                        openCalendarModal();
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-[#0A224E] hover:bg-slate-50 cursor-pointer"
                    >
                      <Clock className="h-3.5 w-3.5 text-[#D99B1C]" />
                      <span>View Academic Calendar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedArticle(null)}
                      className="min-h-[40px] rounded-full bg-[#0A224E] px-5 py-2 text-xs font-bold text-white hover:bg-[#133470] cursor-pointer"
                    >
                      Close Story
                    </button>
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
