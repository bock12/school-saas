'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Camera,
  ChevronRight,
  Cross,
  Download,
  FileText,
  FlaskConical,
  Mic,
  Music,
  Palette,
  X,
} from 'lucide-react';
import type { PublicCalendarEvent, PublicTenant } from '@/lib/public-tenant';
import {
  safeCmsImageUrl,
  type SchoolWebsiteConfig,
} from '@/lib/types/school-website-cms';
import { tenantPath } from '@/lib/tenant-url';
import { SchoolSiteChrome } from './SchoolSiteChrome';
import { getSchoolShortName } from './school-site-utils';

interface SchoolStudentLifePageProps {
  tenant: PublicTenant;
  calendarEvents: PublicCalendarEvent[];
  websiteConfig?: SchoolWebsiteConfig | null;
}

interface SportItem {
  id: string;
  title: string;
  image: string;
  summary: string;
  schedule: string;
  venue: string;
}

interface ClubItem {
  id: string;
  title: string;
  summary: string;
  meetingTime: string;
  advisor: string;
  icon: 'mic' | 'camera' | 'flask' | 'palette' | 'music' | 'service';
}

export function SchoolStudentLifePage({
  tenant,
  calendarEvents,
  websiteConfig,
}: SchoolStudentLifePageProps) {
  const cmsLife = websiteConfig?.studentLife;
  const schoolName = tenant.name || 'Greenwood High School';
  const shortName = getSchoolShortName(schoolName);
  const schoolLocation =
    [tenant.city, tenant.country].filter(Boolean).join(', ') ||
    'Freetown, Sierra Leone';
  const schoolPhone =
    websiteConfig?.general?.phone?.trim() ||
    tenant.contact_phone ||
    '+232 76 123 456';
  const schoolEmail =
    websiteConfig?.general?.email?.trim() ||
    tenant.contact_email ||
    `info@${tenant.slug.toLowerCase()}.sl`;

  const homeHref = tenantPath(tenant.slug, '/');

  const [handbookModalOpen, setHandbookModalOpen] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState<{
    category: string;
    title: string;
    description: string;
    metaA: string;
    metaB: string;
  } | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHandbookModalOpen(false);
        setSelectedActivity(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const scrollToActivities = () => {
    const el = document.getElementById('sports');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleDownloadHandbook = () => {
    const content = [
      `${schoolName.toUpperCase()} — STUDENT LIFE & ACTIVITIES HANDBOOK`,
      `Location: ${schoolLocation}`,
      `Student Affairs Contact: ${schoolPhone} | ${schoolEmail}`,
      '',
      '1. CORE VALUES & CONDUCT',
      '- Excellence, Integrity, Discipline, and Service govern classrooms, houses, and co-curricular grounds.',
      '',
      '2. HOUSE SYSTEM',
      '- Kono House (Red): Courage & Determination',
      '- Bonthe House (Blue): Wisdom & Integrity',
      '- Gola House (Green): Growth & Resilience',
      '- Loko House (Gold): Excellence & Honor',
      '',
      '3. CLUBS & SOCIETIES',
      '- Every learner is encouraged to participate in at least one sport or society each academic term.',
      '- Weekly club meetings hold Wednesday & Friday afternoons from 14:30 to 16:00.',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tenant.slug || 'school'}-student-life-handbook.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const defaultSportsPrograms: SportItem[] = [
    {
      id: 'football',
      title: 'Football & Athletics',
      image: '/school-site/football.jpg',
      summary: `${shortName} boys & girls football teams, inter-school tournaments, and track events.`,
      schedule: 'Tuesdays & Thursdays · 15:00 – 17:00',
      venue: 'Main School Pitch',
    },
    {
      id: 'basketball',
      title: 'Basketball',
      image: '/hero/campus.jpg',
      summary:
        'Competitive teams, regular practice, and regional inter-school basketball leagues.',
      schedule: 'Mondays & Wednesdays · 15:00 – 16:45',
      venue: 'Multi-Purpose Outdoor Court',
    },
    {
      id: 'athletics-track',
      title: 'Athletics & Track',
      image: '/school-site/admissions-banner.jpg',
      summary:
        'Annual Inter-House Sports Day, sprint, relay, long jump, and field events.',
      schedule: 'Wednesdays & Fridays · 15:00 – 17:00',
      venue: 'Athletics Track & Field',
    },
    {
      id: 'indoor-court',
      title: 'Indoor & Court Sports',
      image: '/hero/classroom.jpg',
      summary:
        'Volleyball, table tennis, and chess clubs developing strategic thinking and agility.',
      schedule: 'Fridays · 14:30 – 16:30',
      venue: 'Student Recreation Hall',
    },
  ];
  const sportsPrograms: SportItem[] =
    cmsLife?.sports && cmsLife.sports.length > 0
      ? cmsLife.sports.map((sp, idx) => ({
          id: sp.id || `sp-${idx}`,
          title: sp.title,
          image: safeCmsImageUrl(
            sp.image,
            defaultSportsPrograms[idx % defaultSportsPrograms.length].image
          ),
          summary: sp.summary,
          schedule: sp.schedule,
          venue: sp.venue,
        }))
      : defaultSportsPrograms;

  const defaultClubs: ClubItem[] = [
    {
      id: 'debate',
      title: 'Debate & Public Speaking Society',
      summary: `Represent ${shortName} in national debate championships, develop persuasive rhetoric and critical thinking.`,
      meetingTime: 'Wednesdays · 14:30',
      advisor: 'Languages & Humanities Dept.',
      icon: 'mic',
    },
    {
      id: 'press',
      title: 'Press & Media Club',
      summary:
        'Student journalists, school newsletter production, photography, and radio broadcast training.',
      meetingTime: 'Thursdays · 14:45',
      advisor: 'Communications & Literature Team',
      icon: 'camera',
    },
    {
      id: 'science-robotics',
      title: 'Science & Robotics Club',
      summary:
        'Hands-on STEM projects, programming, annual science fair, and regional innovation competitions.',
      meetingTime: 'Wednesdays · 15:00',
      advisor: 'Natural Sciences & ICT Faculty',
      icon: 'flask',
    },
    {
      id: 'art-culture',
      title: 'Art & Cultural Troupe',
      summary:
        'Traditional dance, drumming, visual arts, theatrical plays, and annual cultural celebrations.',
      meetingTime: 'Fridays · 14:30',
      advisor: 'Creative Arts Faculty',
      icon: 'palette',
    },
    {
      id: 'choir-music',
      title: `${shortName} Choir & Music Band`,
      summary:
        'Choral singing, orchestral instruments, school assembly performances, and annual concerts.',
      meetingTime: 'Tuesdays & Fridays · 15:00',
      advisor: 'Music & Performing Arts',
      icon: 'music',
    },
    {
      id: 'red-cross',
      title: 'Red Cross & Community Service',
      summary:
        'First aid training, community outreach programs, environmental projects, and civic service.',
      meetingTime: 'Fridays · 14:45',
      advisor: 'Dean of Students Office',
      icon: 'service',
    },
  ];
  const clubs: ClubItem[] =
    cmsLife?.clubs && cmsLife.clubs.length > 0
      ? cmsLife.clubs.map((cl, idx) => ({
          id: cl.id || `cl-${idx}`,
          title: cl.title,
          summary: cl.summary,
          meetingTime: cl.meetingTime,
          advisor: cl.advisor,
          icon: cl.icon,
        }))
      : defaultClubs;

  const defaultHouses = [
    {
      name: 'Kono House',
      motto: 'Courage & Determination',
      bg: 'bg-[#B91C1C]',
      text: 'text-white',
      hex: undefined as string | undefined,
    },
    {
      name: 'Bonthe House',
      motto: 'Wisdom & Integrity',
      bg: 'bg-[#1D4ED8]',
      text: 'text-white',
      hex: undefined as string | undefined,
    },
    {
      name: 'Gola House',
      motto: 'Growth & Resilience',
      bg: 'bg-[#15803D]',
      text: 'text-white',
      hex: undefined as string | undefined,
    },
    {
      name: 'Loko House',
      motto: 'Excellence & Honor',
      bg: 'bg-[#EAB308]',
      text: 'text-[#0A224E]',
      hex: undefined as string | undefined,
    },
  ];
  const houses =
    cmsLife?.houses && cmsLife.houses.length > 0
      ? cmsLife.houses.map((h) => {
          const hex = /^#[0-9a-fA-F]{6}$/.test(h.color) ? h.color : undefined;
          const isLight =
            hex &&
            (parseInt(hex.slice(1, 3), 16) * 299 +
              parseInt(hex.slice(3, 5), 16) * 587 +
              parseInt(hex.slice(5, 7), 16) * 114) /
              1000 >
              165;
          return {
            name: h.name,
            motto: h.motto,
            bg: hex ? '' : 'bg-[#0A224E]',
            text: isLight ? 'text-[#0A224E]' : 'text-white',
            hex,
          };
        })
      : defaultHouses;

  const experienceStats =
    cmsLife?.stats && cmsLife.stats.length > 0
      ? cmsLife.stats
      : [
          { id: 'st-1', value: '25+', label: 'Student Clubs' },
          { id: 'st-2', value: '12', label: 'Competitive Sports' },
          { id: 'st-3', value: '4', label: 'House System Competition' },
        ];

  const heroImage = safeCmsImageUrl(
    cmsLife?.heroImage,
    '/school-site/hero-students.jpg'
  );
  const councilImage = safeCmsImageUrl(
    cmsLife?.councilImage,
    '/school-site/debate-assembly.jpg'
  );

  const renderClubIcon = (icon: ClubItem['icon']) => {
    switch (icon) {
      case 'mic':
        return <Mic className="h-5 w-5 text-[#0A224E]" />;
      case 'camera':
        return <Camera className="h-5 w-5 text-[#0A224E]" />;
      case 'flask':
        return <FlaskConical className="h-5 w-5 text-[#0A224E]" />;
      case 'palette':
        return <Palette className="h-5 w-5 text-[#D99B1C]" />;
      case 'music':
        return <Music className="h-5 w-5 text-[#0A224E]" />;
      case 'service':
        return <Cross className="h-5 w-5 text-[#DC2626]" />;
    }
  };

  return (
    <SchoolSiteChrome
      tenant={tenant}
      calendarEvents={calendarEvents}
      websiteConfig={websiteConfig}
      activeNav="student-life"
    >
      {({ openCalendarModal, openContactModal }) => (
        <>
          <main className="bg-white">
            {/* ── 1. Student Life Hero Banner ──────────────────────────────── */}
            <section className="relative overflow-hidden bg-[#0A224E] min-h-[270px] sm:min-h-[330px] flex items-center">
              <img
                src={heroImage}
                alt={`Students enjoying campus life at ${schoolName}`}
                referrerPolicy="no-referrer"
                className="absolute right-0 top-0 h-full w-full lg:w-[74%] object-cover object-[65%_24%]"
              />
              <div
                className="absolute inset-0 bg-[#071633]/55 md:bg-transparent"
                aria-hidden="true"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#071633] via-[#0A224E]/90 to-[#0A224E]/20"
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
                    {cmsLife?.heroKicker || 'Student Life'}
                  </p>
                  <h1 className="font-school-serif mt-2 text-[30px] sm:text-[42px] lg:text-[48px] font-bold leading-[1.12] tracking-tight text-white [text-wrap:balance]">
                    {cmsLife?.heroTitle || 'Life Beyond the Classroom'}
                  </h1>
                  <p className="mt-3 max-w-lg text-[14.5px] sm:text-[16.5px] leading-relaxed text-slate-100/95">
                    {cmsLife?.heroSubtitle ||
                      'Discover a vibrant campus community filled with opportunities to explore talents, build friendships, and lead with purpose.'}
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
                    <span className="text-slate-200">Student Life</span>
                  </nav>

                  <div className="mt-6 flex flex-wrap items-center gap-3 sm:gap-3.5">
                    <button
                      type="button"
                      onClick={scrollToActivities}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 sm:px-6 py-3 text-[13.5px] font-bold text-[#0A224E] shadow-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Explore Activities</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setHandbookModalOpen(true)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white/80 bg-[#0A224E]/65 hover:bg-[#0A224E]/90 px-5 sm:px-6 py-3 text-[13.5px] font-semibold text-white backdrop-blur-xs transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Download Student Handbook</span>
                      <Download className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* ── 2. The Student Experience & Key Counts ───────────────────── */}
            <section
              id="experience"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-10 sm:py-12 border-b border-slate-200"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 sm:gap-8 items-center">
                <div className="lg:col-span-6">
                  <h2 className="font-school-serif text-[24px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    {cmsLife?.experienceHeading ||
                      `The ${shortName} Student Experience`}
                  </h2>
                  <p className="mt-3 text-[14px] leading-[1.7] text-slate-600">
                    {cmsLife?.experienceText ||
                      `Nurturing the Whole Person — At ${schoolName}, learning goes far beyond textbooks. Our vibrant student life fosters creativity, leadership, physical fitness, and service through diverse clubs, competitive sports, and rich extracurricular opportunities that allow every student to discover their passions.`}
                  </p>
                </div>

                <div className="lg:col-span-6 grid grid-cols-3 gap-2 sm:gap-4">
                  {experienceStats.slice(0, 3).map((stat) => (
                    <div
                      key={stat.id}
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-2 py-4 sm:px-3 sm:py-5 text-center shadow-2xs"
                    >
                      <p className="font-school-serif text-[24px] sm:text-[34px] font-bold text-[#D99B1C] leading-none tabular-nums">
                        {stat.value}
                      </p>
                      <p className="mt-2 text-[11px] sm:text-[13px] font-semibold text-[#0A224E] leading-snug break-words">
                        {stat.label}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* ── 3. Sports & Athletics ────────────────────────────────────── */}
            <section
              id="sports"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-10 pb-8"
            >
              <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                Sports &amp; Athletics
              </h2>
              <p className="mt-1 text-[13.5px] text-slate-500">
                Fostering teamwork, discipline, and healthy competition
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {sportsPrograms.map((sport) => (
                  <button
                    key={sport.id}
                    type="button"
                    onClick={() =>
                      setSelectedActivity({
                        category: 'Sports & Athletics',
                        title: sport.title,
                        description: sport.summary,
                        metaA: `Training Schedule: ${sport.schedule}`,
                        metaB: `Venue: ${sport.venue}`,
                      })
                    }
                    className="group overflow-hidden rounded-xl border border-slate-200 bg-[#F8FAFC] text-left shadow-xs hover:border-[#0A224E]/35 hover:shadow-md transition-all flex flex-col cursor-pointer"
                  >
                    <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                      <img
                        src={sport.image}
                        alt={sport.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-4 flex-1">
                      <h3 className="font-school-serif text-[16px] font-bold text-[#0A224E] group-hover:text-[#173A7A]">
                        {sport.title}
                      </h3>
                      <p className="mt-1.5 text-[12.5px] leading-[1.58] text-slate-600">
                        {sport.summary}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* ── 4. Student Clubs & Societies ─────────────────────────────── */}
            <section
              id="clubs"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-8"
            >
              <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                Student Clubs &amp; Societies
              </h2>
              <p className="mt-1 text-[13.5px] text-slate-500">
                Explore your passions and develop lifelong skills
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
                {clubs.map((club) => (
                  <button
                    key={club.id}
                    type="button"
                    onClick={() =>
                      setSelectedActivity({
                        category: 'Student Clubs & Societies',
                        title: club.title,
                        description: club.summary,
                        metaA: `Meetings: ${club.meetingTime}`,
                        metaB: `Faculty Advisor: ${club.advisor}`,
                      })
                    }
                    className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#0A224E]/35 hover:shadow-md transition-all cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0">
                        {renderClubIcon(club.icon)}
                      </span>
                      <h3 className="font-school-serif text-[14px] font-bold text-[#0A224E] group-hover:text-[#173A7A] leading-snug">
                        {club.title}
                      </h3>
                    </div>
                    <p className="mt-2.5 text-[12px] leading-[1.58] text-slate-600">
                      {club.summary}
                    </p>
                  </button>
                ))}
              </div>
            </section>

            {/* ── 5. The Inter-House Tradition & Student Council ───────────── */}
            <section
              id="houses"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-8 pb-14"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
                {/* Left: Inter-House System */}
                <div className="lg:col-span-6 flex flex-col justify-between">
                  <div>
                    <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                      The Inter-House Tradition
                    </h2>
                    <p className="mt-1 text-[13.5px] text-slate-500">
                      Healthy competition, house spirit, and leadership
                    </p>

                    <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
                      {houses.map((house) => (
                        <div
                          key={house.name}
                          style={
                            house.hex ? { backgroundColor: house.hex } : undefined
                          }
                          className={`rounded-lg px-3.5 py-4 sm:py-5 text-center shadow-xs ${house.bg} ${house.text}`}
                        >
                          <h3 className="font-school-serif text-[14.5px] sm:text-[15px] font-bold leading-snug">
                            {house.name}
                          </h3>
                          <p className="mt-1 text-[11.5px] opacity-90 leading-snug">
                            {house.motto}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <p className="mt-4 text-[12.5px] leading-relaxed text-slate-600">
                    Students are placed into houses upon admission, competing
                    annually in academic debate, drama, sports, and quizzes for
                    the coveted House Cup.
                  </p>
                </div>

                {/* Right: Student Council & Leadership Council */}
                <div className="lg:col-span-6">
                  <div className="h-full overflow-hidden rounded-xl border border-slate-200 bg-[#F8FAFC] grid grid-cols-1 sm:grid-cols-[1.05fr_1fr] lg:grid-cols-1 xl:grid-cols-[1.05fr_1fr] shadow-xs">
                    <div className="aspect-[16/9] sm:aspect-auto lg:aspect-[16/9] xl:aspect-auto min-h-[200px] overflow-hidden bg-slate-200">
                      <img
                        src={councilImage}
                        alt={`Student Council prefects at ${schoolName}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-center"
                      />
                    </div>
                    <div className="p-5 sm:p-6 flex flex-col justify-center">
                      <h3 className="font-school-serif text-[20px] font-bold text-[#0A224E] leading-snug">
                        {cmsLife?.councilTitle || (
                          <>Student Council &amp; Leadership Council</>
                        )}
                      </h3>
                      <p className="mt-2.5 text-[13px] leading-[1.65] text-slate-600">
                        {cmsLife?.councilDescription ||
                          'Empowering student voices through elected prefects, house captains, and student representatives. Opportunities include leadership workshops, community assemblies, and peer mentoring.'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* ── 6. Experience School Firsthand CTA Strip ─────────────────── */}
            <section className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pb-14">
              <div className="relative overflow-hidden rounded-2xl bg-[#0A224E] shadow-md min-h-[120px] flex items-center">
                <img
                  src="/school-site/admissions-banner.jpg"
                  alt={`Students smiling at ${schoolName}`}
                  referrerPolicy="no-referrer"
                  className="hidden sm:block absolute right-0 top-0 h-full w-[42%] object-cover object-center"
                />
                <div
                  className="hidden sm:block absolute inset-y-0 right-0 w-[44%] bg-gradient-to-r from-[#0A224E] via-[#0A224E]/80 to-[#0A224E]/40"
                  aria-hidden="true"
                />

                <div className="relative z-10 w-full px-5 py-6 sm:px-10 sm:py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-6">
                  <div>
                    <h2 className="font-school-serif text-[23px] sm:text-[28px] font-bold text-white leading-tight">
                      {cmsLife?.ctaTitle || `Experience ${shortName} Firsthand`}
                    </h2>
                    <p className="mt-1 text-[13.5px] sm:text-[14px] text-slate-200">
                      {cmsLife?.ctaSubtitle ||
                        'Schedule a campus visit or speak with our student affairs team.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:gap-3.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openContactModal('Campus Visit Request')}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2.5 text-[13px] font-bold text-[#0A224E] shadow-sm transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Schedule a Campus Visit</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={openCalendarModal}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2.5 text-[13px] font-bold text-[#0A224E] shadow-sm transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>View School Calendar</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </main>

          {/* ── MODAL: Student Handbook ─────────────────────────────────────── */}
          {handbookModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="handbook-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setHandbookModalOpen(false)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex shrink-0 items-center justify-between bg-[#0A224E] px-5 sm:px-6 py-4 text-white">
                  <div className="flex items-center gap-3 min-w-0 pr-3">
                    <FileText className="h-5 w-5 shrink-0 text-[#F5B82E]" />
                    <div className="min-w-0">
                      <h3
                        id="handbook-modal-title"
                        className="font-school-serif text-lg sm:text-xl font-bold truncate"
                      >
                        Student Life Handbook
                      </h3>
                      <p className="text-xs text-slate-300 truncate">{schoolName}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close handbook dialog"
                    onClick={() => setHandbookModalOpen(false)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                  <p className="text-sm leading-relaxed text-slate-600">
                    Our Student Life Handbook outlines expectations for house
                    participation, club enrollment, athletic conduct, and
                    student council leadership across {schoolName}.
                  </p>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs text-slate-700">
                    <p>
                      <strong className="text-[#0A224E]">
                        Club &amp; Sports Hours:
                      </strong>{' '}
                      Wednesdays &amp; Fridays, 14:30 – 16:30
                    </p>
                    <p>
                      <strong className="text-[#0A224E]">
                        House System Cup:
                      </strong>{' '}
                      Kono, Bonthe, Gola &amp; Loko Houses
                    </p>
                    <p>
                      <strong className="text-[#0A224E]">
                        Student Affairs Desk:
                      </strong>{' '}
                      {schoolPhone} &bull; {schoolEmail}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setHandbookModalOpen(false)}
                      className="min-h-[40px] rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadHandbook}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2 text-xs font-bold text-[#0A224E] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Handbook</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── MODAL: Sport or Club Activity Details ───────────────────────── */}
          {selectedActivity && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="activity-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setSelectedActivity(null)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex shrink-0 items-center justify-between bg-[#0A224E] px-5 sm:px-6 py-4 text-white">
                  <div className="min-w-0 pr-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5B82E] truncate">
                      {selectedActivity.category}
                    </p>
                    <h3
                      id="activity-modal-title"
                      className="font-school-serif text-lg sm:text-xl font-bold truncate"
                    >
                      {selectedActivity.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close activity details"
                    onClick={() => setSelectedActivity(null)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                  <p className="text-sm leading-relaxed text-slate-600">
                    {selectedActivity.description}
                  </p>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs text-slate-700">
                    <p>{selectedActivity.metaA}</p>
                    <p>{selectedActivity.metaB}</p>
                  </div>
                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setSelectedActivity(null)}
                      className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedActivity(null);
                        openContactModal('General School Office');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2 text-xs font-bold text-[#0A224E] cursor-pointer"
                    >
                      <span>Ask Student Affairs</span>
                      <ArrowRight className="h-3.5 w-3.5" />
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
