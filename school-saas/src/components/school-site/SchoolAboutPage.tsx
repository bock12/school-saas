'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronRight,
  Eye,
  Mail,
  Star,
  Target,
  X,
} from 'lucide-react';
import type { PublicCalendarEvent, PublicTenant } from '@/lib/public-tenant';
import {
  safeCmsImageUrl,
  type SchoolWebsiteConfig,
} from '@/lib/types/school-website-cms';
import { tenantPath } from '@/lib/tenant-url';
import { SchoolSiteChrome } from './SchoolSiteChrome';

interface SchoolAboutPageProps {
  tenant: PublicTenant;
  calendarEvents: PublicCalendarEvent[];
  websiteConfig?: SchoolWebsiteConfig | null;
}

interface LeadershipMember {
  id: string;
  name: string;
  role: string;
  initials: string;
  photo?: string;
  department: string;
  bio: string;
  priorities: string[];
}

export function SchoolAboutPage({
  tenant,
  calendarEvents,
  websiteConfig,
}: SchoolAboutPageProps) {
  const cmsAbout = websiteConfig?.about;
  const schoolName = tenant.name || 'Greenwood High School';
  const schoolLocation =
    [tenant.city, tenant.country].filter(Boolean).join(', ') ||
    'Freetown, Sierra Leone';
  const heroRegion = tenant.city || schoolLocation;
  const visionRegion = tenant.country || schoolLocation;

  const homeHref = tenantPath(tenant.slug, '/');
  const applyHref = tenantPath(tenant.slug, '/apply');

  const [selectedLeader, setSelectedLeader] =
    useState<LeadershipMember | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedLeader(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const defaultLeadershipTeam: LeadershipMember[] = [
    {
      id: 'samuel-davies',
      name: 'Dr. Samuel K. Davies',
      role: 'Principal',
      initials: 'SD',
      photo: '/school-site/principal.jpg',
      department: 'Office of the Principal',
      bio: `Dr. Samuel K. Davies leads ${schoolName} with over two decades of secondary education leadership, curriculum innovation, and student mentorship across ${visionRegion}.`,
      priorities: [
        'Academic standards and WASSCE/BECE readiness',
        'Faculty professional development and pastoral care',
        'Parent-school partnership and community governance',
      ],
    },
    {
      id: 'aminata-sesay',
      name: 'Mrs. Aminata Sesay',
      role: 'Vice Principal, Academics',
      initials: 'AS',
      department: 'Curriculum & Academic Affairs',
      bio: `Mrs. Aminata Sesay oversees instructional quality, departmental timetables, academic assessment moderation, and scholar enrichment programs across all secondary divisions.`,
      priorities: [
        'Science, Mathematics, and Humanities department coordination',
        'Term examination integrity and progress tracking',
        'Debate, STEM, and academic honors programs',
      ],
    },
    {
      id: 'michael-koroma',
      name: 'Mr. Michael Koroma',
      role: 'Director of Administration',
      initials: 'MK',
      department: 'Operations, Finance & Campus',
      bio: `Mr. Michael Koroma directs campus operations, facilities stewardship, admissions records, and safe campus infrastructure to support uninterrupted learning.`,
      priorities: [
        'Campus safety, classrooms, and laboratory maintenance',
        'Admissions enrollment operations and family onboarding',
        'Digital school systems and transparent administration',
      ],
    },
    {
      id: 'fatmata-bangura',
      name: 'Mrs. Fatmata Bangura',
      role: 'Dean of Students',
      initials: 'FB',
      department: 'Student Welfare & Co-Curricular Life',
      bio: `Mrs. Fatmata Bangura guides student conduct, house leadership, guidance counseling, athletics, and co-curricular societies so every learner feels supported and accountable.`,
      priorities: [
        'Student counseling, mentoring, and character formation',
        'Inter-house sports, prefect leadership, and clubs',
        'Family liaison on attendance and wellbeing',
      ],
    },
  ];
  const leadershipTeam: LeadershipMember[] =
    cmsAbout?.leadership && cmsAbout.leadership.length > 0
      ? cmsAbout.leadership.map((member) => ({
          ...member,
          photo: member.photo
            ? safeCmsImageUrl(member.photo, '')
            : undefined,
        }))
      : defaultLeadershipTeam;

  const heroImage = safeCmsImageUrl(cmsAbout?.heroImage, '/hero/campus.jpg');
  const principalPhoto = safeCmsImageUrl(
    cmsAbout?.principalPhoto,
    '/school-site/principal.jpg'
  );
  const historyImage = safeCmsImageUrl(
    cmsAbout?.historyImage,
    '/school-site/campus-grounds.jpg'
  );

  return (
    <SchoolSiteChrome
      tenant={tenant}
      calendarEvents={calendarEvents}
      websiteConfig={websiteConfig}
      activeNav="about"
    >
      {({ openContactModal }) => (
        <>
          <main className="bg-white">
            {/* ── 1. About Us Hero Banner ──────────────────────────────────── */}
            <section className="relative overflow-hidden bg-[#0A224E] min-h-[240px] sm:min-h-[300px] flex items-center">
              <img
                src={heroImage}
                alt={`${schoolName} campus`}
                referrerPolicy="no-referrer"
                className="absolute right-0 top-0 h-full w-full lg:w-[72%] object-cover object-center"
              />
              <div
                className="absolute inset-0 bg-[#071633]/55 md:bg-transparent"
                aria-hidden="true"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#071633] via-[#0A224E]/90 to-[#0A224E]/25"
                aria-hidden="true"
              />
              <div
                className="hidden md:block absolute inset-y-0 left-0 w-[62%] bg-gradient-to-r from-[#071633] via-[#0A224E]/95 to-transparent"
                style={{
                  clipPath: 'polygon(0 0, 100% 0, 78% 100%, 0% 100%)',
                }}
                aria-hidden="true"
              />

              <div className="relative z-10 w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-10 sm:py-14">
                <div className="max-w-2xl">
                  <p className="font-school-serif text-[13.5px] sm:text-[15px] font-bold tracking-wide text-[#F5B82E]">
                    {cmsAbout?.heroKicker || 'About Us'}
                  </p>
                  <h1 className="font-school-serif mt-2 text-[28px] sm:text-[40px] lg:text-[46px] font-bold leading-[1.12] tracking-tight text-white">
                    {cmsAbout?.heroTitle || (
                      <>Our History, Mission &amp; Values</>
                    )}
                  </h1>
                  <p className="mt-3 max-w-xl text-[14.5px] sm:text-[17px] leading-relaxed text-slate-100/95">
                    {cmsAbout?.heroSubtitle ||
                      `Inspiring excellence, nurturing character, and educating leaders in ${heroRegion} since 1994.`}
                  </p>

                  <nav
                    aria-label="Breadcrumb"
                    className="mt-5 flex items-center gap-2 text-[12.5px] font-medium"
                  >
                    <Link
                      href={homeHref}
                      className="text-[#F5B82E] hover:underline transition-colors"
                    >
                      Home
                    </Link>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                    <span className="text-slate-200">About Us</span>
                  </nav>
                </div>
              </div>
            </section>

            {/* ── 2. Welcome from the Principal ────────────────────────────── */}
            <section
              id="principal"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-11 sm:py-14 border-b border-slate-200"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-0 items-start">
                <div className="lg:col-span-5 pb-8 border-b border-slate-200 lg:pb-0 lg:border-b-0 lg:pr-10 lg:border-r lg:border-slate-200">
                  <div className="grid grid-cols-1 sm:grid-cols-[190px_1fr] xl:grid-cols-[210px_1fr] gap-5 sm:gap-6 items-start">
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 shadow-xs aspect-[4/4.4] w-full max-w-[200px] sm:max-w-none">
                      <img
                        src={principalPhoto}
                        alt={`Principal of ${schoolName}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-[50%_18%] scale-[1.12]"
                      />
                    </div>

                    <div className="pt-1">
                      <h2 className="font-school-serif text-[23px] sm:text-[27px] font-bold text-[#0A224E] leading-tight">
                        {cmsAbout?.principalHeading ||
                          'Welcome from the Principal'}
                      </h2>
                      <div className="mt-2.5 h-[3px] w-14 bg-[#F5B82E]" />

                      <div className="mt-4 sm:mt-5">
                        <p className="font-school-serif italic font-bold text-[15px] text-[#0A224E]">
                          {cmsAbout?.principalName || 'Dr. Samuel K. Davies'}
                        </p>
                        <p className="text-[13px] text-slate-600">
                          {cmsAbout?.principalRole || 'Principal'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 lg:pl-10">
                  <h2 className="font-school-serif text-[22px] sm:text-[25px] font-bold text-[#0A224E] leading-tight">
                    Principal&apos;s Welcome
                  </h2>
                  <div className="mt-4 space-y-3.5 text-[14.5px] leading-[1.72] text-slate-600">
                    {cmsAbout?.principalParagraphs &&
                    cmsAbout.principalParagraphs.length > 0 ? (
                      cmsAbout.principalParagraphs.map((para, idx) => (
                        <p key={`p-para-${idx}`}>{para}</p>
                      ))
                    ) : (
                      <>
                        <p>
                          Welcome to {schoolName}. Since our founding, we have
                          committed ourselves to fostering academic excellence,
                          moral integrity, and social responsibility. Our
                          students are empowered to explore their potential,
                          embrace diverse perspectives, and grow into thoughtful
                          leaders who remain deeply rooted in our community.
                        </p>
                        <p>
                          I invite you to discover what makes {schoolName} a
                          remarkable place to learn, grow, and achieve.
                        </p>
                      </>
                    )}
                  </div>

                  <div className="mt-5">
                    <p className="font-school-serif italic text-[20px] font-semibold text-[#0A224E] tracking-tight">
                      {(cmsAbout?.principalName || 'Samuel K. Davies').replace(
                        /^Dr\.\s*/i,
                        ''
                      )}
                    </p>
                    <p className="text-[12.5px] text-slate-500">
                      {cmsAbout?.principalRole || 'Principal'}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* ── 3. Our Mission, Vision & Core Values ─────────────────────── */}
            <section
              id="mission-vision"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-12 sm:py-14 border-b border-slate-200"
            >
              <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                Our Mission, Vision &amp; Core Values
              </h2>
              <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />

              <div className="mt-7 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 [&>*:nth-child(3)]:md:col-span-2 [&>*:nth-child(3)]:lg:col-span-1">
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-6">
                  <div className="flex items-center gap-2.5 text-[#0A224E]">
                    <Target className="h-5 w-5 shrink-0 text-[#0A224E]" />
                    <h3 className="font-school-serif text-[18px] font-bold">
                      {cmsAbout?.missionTitle || 'Our Mission'}
                    </h3>
                  </div>
                  <p className="mt-3 text-[13.5px] leading-[1.68] text-slate-600">
                    {cmsAbout?.missionText ||
                      'To provide a rigorous, holistic education that nurtures intellectual curiosity, critical thinking, and character in a safe and supportive learning environment.'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-6">
                  <div className="flex items-center gap-2.5 text-[#0A224E]">
                    <Eye className="h-5 w-5 shrink-0 text-[#0A224E]" />
                    <h3 className="font-school-serif text-[18px] font-bold">
                      {cmsAbout?.visionTitle || 'Our Vision'}
                    </h3>
                  </div>
                  <p className="mt-3 text-[13.5px] leading-[1.68] text-slate-600">
                    {cmsAbout?.visionText ||
                      `To be a premier institution of learning in ${visionRegion}, recognized for academic excellence, moral leadership, and meaningful community impact.`}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-6">
                  <div className="flex items-center gap-2.5 text-[#0A224E]">
                    <Star className="h-5 w-5 shrink-0 fill-[#0A224E] text-[#0A224E]" />
                    <h3 className="font-school-serif text-[18px] font-bold">
                      {cmsAbout?.valuesTitle || 'Our Core Values'}
                    </h3>
                  </div>
                  <p className="mt-3 text-[13.5px] leading-[1.68] text-slate-600">
                    {cmsAbout?.valuesText ? (
                      cmsAbout.valuesText
                    ) : (
                      <>
                        <span className="font-semibold text-[#0A224E]">
                          Excellence, Integrity, Discipline, Service.
                        </span>{' '}
                        Empowering every learner to contribute meaningfully to
                        society.
                      </>
                    )}
                  </p>
                </div>
              </div>
            </section>

            {/* ── 4. Our History & Heritage ────────────────────────────────── */}
            <section
              id="history"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-12 sm:py-14 border-b border-slate-200"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                <div className="lg:col-span-6">
                  <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    {cmsAbout?.historyHeading || (
                      <>Our History &amp; Heritage</>
                    )}
                  </h2>
                  <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />

                  <div className="mt-6 space-y-4 text-[14.5px] leading-[1.72] text-slate-600">
                    {cmsAbout?.historyParagraphs &&
                    cmsAbout.historyParagraphs.length > 0 ? (
                      cmsAbout.historyParagraphs.map((para, idx) => (
                        <p key={`h-para-${idx}`}>{para}</p>
                      ))
                    ) : (
                      <>
                        <p>
                          Founded in {schoolLocation} in 1994, {schoolName}{' '}
                          traces its roots to educators and civic leaders
                          dedicated to building a disciplined, value-centered
                          secondary school open to ambitious students from every
                          neighborhood.
                        </p>
                        <p>
                          Over three decades, our journey grew from a modest
                          founding campus into a respected institution equipped
                          with modern science laboratories, digital learning
                          suites, dedicated athletics grounds, and a proud
                          alumni network serving across medicine, engineering,
                          law, education, and public leadership.
                        </p>
                      </>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs aspect-[16/9.5]">
                    <img
                      src={historyImage}
                      alt={`Students and faculty on the grounds of ${schoolName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-center"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* ── 5. Leadership & Administration ───────────────────────────── */}
            <section
              id="leadership"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-12 sm:py-14"
            >
              <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                Leadership &amp; Administration
              </h2>
              <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />

              <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                {leadershipTeam.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => setSelectedLeader(member)}
                    className="group flex min-h-[76px] items-center gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5 text-left shadow-xs hover:border-[#0A224E]/35 hover:shadow-md transition-all cursor-pointer"
                  >
                    {member.photo ? (
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                        <img
                          src={member.photo}
                          alt={member.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover object-[50%_18%] scale-110 transition-transform duration-300 group-hover:scale-115"
                        />
                      </div>
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-[#F5B82E]/50 bg-gradient-to-br from-[#0A224E] to-[#173A7A] font-school-serif text-lg font-bold tracking-wider text-[#F5B82E]"
                      >
                        {member.initials}
                      </div>
                    )}

                    <div className="min-w-0">
                      <h3 className="font-school-serif text-[14.5px] font-bold text-[#0A224E] group-hover:text-[#173A7A] leading-snug line-clamp-2">
                        {member.name}
                      </h3>
                      <p className="mt-0.5 text-[12px] text-slate-600 leading-snug">
                        {member.role}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* ── 6. Join Our Community Banner ─────────────────────────────── */}
            <section className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pb-14">
              <div className="relative overflow-hidden rounded-2xl bg-[#0A224E] shadow-md min-h-[210px] sm:min-h-[235px] flex items-center">
                <img
                  src="/school-site/admissions-banner.jpg"
                  alt={`Students at ${schoolName}`}
                  referrerPolicy="no-referrer"
                  className="absolute right-0 top-0 h-full w-full sm:w-[74%] object-cover object-center"
                />
                <div
                  className="absolute inset-0 bg-[#0A224E]/60 sm:bg-transparent"
                  aria-hidden="true"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-r from-[#0A224E] via-[#0A224E]/90 sm:via-[#0A224E]/80 to-transparent"
                  aria-hidden="true"
                />
                <div
                  className="hidden sm:block absolute inset-y-0 left-0 w-[56%] bg-gradient-to-r from-[#0A224E] via-[#0A224E]/95 to-transparent"
                  style={{
                    clipPath: 'polygon(0 0, 100% 0, 78% 100%, 0% 100%)',
                  }}
                  aria-hidden="true"
                />

                <div className="relative z-10 px-5 py-8 sm:px-10 sm:py-10 max-w-xl">
                  <h2 className="font-school-serif text-[26px] sm:text-[34px] font-bold text-white leading-tight">
                    {cmsAbout?.ctaTitle || 'Join Our Community'}
                  </h2>
                  <p className="mt-1.5 text-[14.5px] sm:text-[16px] text-slate-100">
                    {cmsAbout?.ctaSubtitle ||
                      `Discover how ${schoolName} can help shape your child’s future.`}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center gap-3 sm:gap-3.5">
                    <Link
                      href={applyHref}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 sm:px-6 py-2.5 text-[13.5px] font-bold text-[#0A224E] shadow-sm transition-colors whitespace-nowrap"
                    >
                      <span>Admissions 2027</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        openContactModal('Admissions 2027 Inquiry')
                      }
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 sm:px-6 py-2.5 text-[13.5px] font-bold text-[#0A224E] shadow-sm transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Contact Us</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </main>

          {/* ── Leadership Profile Modal ────────────────────────────────────── */}
          {selectedLeader && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="leader-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setSelectedLeader(null)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex shrink-0 items-center justify-between bg-[#0A224E] px-5 sm:px-6 py-4 text-white">
                  <div className="min-w-0 pr-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5B82E] truncate">
                      {selectedLeader.department}
                    </p>
                    <h3
                      id="leader-modal-title"
                      className="font-school-serif text-lg sm:text-xl font-bold truncate"
                    >
                      {selectedLeader.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close profile dialog"
                    onClick={() => setSelectedLeader(null)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                  <div className="flex items-start gap-4">
                    {selectedLeader.photo ? (
                      <img
                        src={selectedLeader.photo}
                        alt={selectedLeader.name}
                        className="h-20 w-20 rounded-xl object-cover object-[50%_18%] border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-[#F5B82E]/50 bg-[#0A224E] font-school-serif text-2xl font-bold text-[#F5B82E]">
                        {selectedLeader.initials}
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-bold text-[#0A224E]">
                        {selectedLeader.role}
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                        {selectedLeader.bio}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#0A224E] mb-2">
                      Key Responsibilities
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {selectedLeader.priorities.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setSelectedLeader(null)}
                      className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const topic = `General School Office`;
                        setSelectedLeader(null);
                        openContactModal(topic);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2 text-xs font-bold text-[#0A224E] cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Contact Office</span>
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
