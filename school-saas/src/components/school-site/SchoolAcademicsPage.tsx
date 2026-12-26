'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock,
  FlaskConical,
  GraduationCap,
  MapPin,
  Users,
  X,
} from 'lucide-react';
import type {
  PublicAcademicDepartment,
  PublicCalendarEvent,
  PublicTenant,
} from '@/lib/public-tenant';
import {
  safeCmsImageUrl,
  type SchoolWebsiteConfig,
} from '@/lib/types/school-website-cms';
import { tenantPath } from '@/lib/tenant-url';
import { SchoolSiteChrome } from './SchoolSiteChrome';
import {
  formatEventTime,
  formatReadableDate,
  getSchoolShortName,
} from './school-site-utils';

interface SchoolAcademicsPageProps {
  tenant: PublicTenant;
  calendarEvents: PublicCalendarEvent[];
  departments: PublicAcademicDepartment[];
  websiteConfig?: SchoolWebsiteConfig | null;
}

interface AcademicPathway {
  key: 'junior' | 'science' | 'arts';
  tabLabel: string;
  stageLabel: string;
  title: string;
  summary: string;
  image: string;
  imageAlt: string;
  focusAreas: string[];
  assessment: string;
  coreSubjects: string[];
}

interface DisplayDepartment {
  id: string;
  name: string;
  code: string;
  description: string;
  category: 'STEM' | 'Humanities' | 'Commerce' | 'Arts & Health';
  subjects: Array<{
    id: string;
    name: string;
    code: string | null;
    is_elective: boolean;
  }>;
}

const DEFAULT_DEPARTMENTS: DisplayDepartment[] = [
  {
    id: 'dept-sciences',
    name: 'Natural Sciences',
    code: 'SCI',
    category: 'STEM',
    description:
      'Hands-on experimental learning across physics, chemistry, and biology laboratories to cultivate inquiry and scientific precision.',
    subjects: [
      { id: 'sci-1', name: 'Physics', code: 'PHY', is_elective: false },
      { id: 'sci-2', name: 'Chemistry', code: 'CHM', is_elective: false },
      { id: 'sci-3', name: 'Biology', code: 'BIO', is_elective: false },
      {
        id: 'sci-4',
        name: 'Agricultural Science',
        code: 'AGR',
        is_elective: true,
      },
    ],
  },
  {
    id: 'dept-mathematics',
    name: 'Mathematics & Computing',
    code: 'MTH',
    category: 'STEM',
    description:
      'Structured analytical reasoning, numeracy fluency, further mathematics, and practical computer science foundations.',
    subjects: [
      {
        id: 'mth-1',
        name: 'Core Mathematics',
        code: 'MTH',
        is_elective: false,
      },
      {
        id: 'mth-2',
        name: 'Further Mathematics',
        code: 'FMT',
        is_elective: true,
      },
      {
        id: 'mth-3',
        name: 'Information & Communication Technology',
        code: 'ICT',
        is_elective: false,
      },
    ],
  },
  {
    id: 'dept-languages',
    name: 'Languages & Literature',
    code: 'LNG',
    category: 'Humanities',
    description:
      'Strong written expression, comprehension, public speaking, debate, and literary analysis across English and modern languages.',
    subjects: [
      {
        id: 'lng-1',
        name: 'English Language',
        code: 'ENG',
        is_elective: false,
      },
      {
        id: 'lng-2',
        name: 'Literature in English',
        code: 'LIT',
        is_elective: true,
      },
      { id: 'lng-3', name: 'French', code: 'FRN', is_elective: true },
    ],
  },
  {
    id: 'dept-humanities',
    name: 'Humanities & Social Studies',
    code: 'HUM',
    category: 'Humanities',
    description:
      'Historical understanding, civic responsibility, geographic literacy, and ethical inquiry preparing thoughtful citizens.',
    subjects: [
      { id: 'hum-1', name: 'Social Studies', code: 'SST', is_elective: false },
      { id: 'hum-2', name: 'History', code: 'HIS', is_elective: true },
      { id: 'hum-3', name: 'Geography', code: 'GEO', is_elective: true },
      { id: 'hum-4', name: 'Government', code: 'GOV', is_elective: true },
    ],
  },
  {
    id: 'dept-commercial',
    name: 'Commercial & Business Studies',
    code: 'BUS',
    category: 'Commerce',
    description:
      'Accounting principles, economics, and business operations equipping learners for finance, entrepreneurship, and commerce.',
    subjects: [
      { id: 'bus-1', name: 'Economics', code: 'ECO', is_elective: false },
      {
        id: 'bus-2',
        name: 'Financial Accounting',
        code: 'ACC',
        is_elective: true,
      },
      {
        id: 'bus-3',
        name: 'Business Management',
        code: 'BMG',
        is_elective: true,
      },
      { id: 'bus-4', name: 'Commerce', code: 'COM', is_elective: true },
    ],
  },
  {
    id: 'dept-arts-pe',
    name: 'Creative Arts & Physical Education',
    code: 'APE',
    category: 'Arts & Health',
    description:
      'Visual expression, music appreciation, physical fitness, and team athletics supporting balanced personal growth.',
    subjects: [
      { id: 'ape-1', name: 'Visual Arts', code: 'ART', is_elective: true },
      {
        id: 'ape-2',
        name: 'Physical & Health Education',
        code: 'PHE',
        is_elective: false,
      },
      {
        id: 'ape-3',
        name: 'Home Economics',
        code: 'HEC',
        is_elective: true,
      },
    ],
  },
];

function inferDepartmentCategory(
  name: string
): DisplayDepartment['category'] {
  const lower = name.toLowerCase();
  if (
    lower.includes('sci') ||
    lower.includes('math') ||
    lower.includes('comput') ||
    lower.includes('ict') ||
    lower.includes('tech') ||
    lower.includes('stem') ||
    lower.includes('physics') ||
    lower.includes('chem') ||
    lower.includes('bio')
  ) {
    return 'STEM';
  }
  if (
    lower.includes('bus') ||
    lower.includes('comm') ||
    lower.includes('econ') ||
    lower.includes('account') ||
    lower.includes('financ')
  ) {
    return 'Commerce';
  }
  if (
    lower.includes('art') ||
    lower.includes('music') ||
    lower.includes('sport') ||
    lower.includes('physical') ||
    lower.includes('home') ||
    lower.includes('health')
  ) {
    return 'Arts & Health';
  }
  return 'Humanities';
}

export function SchoolAcademicsPage({
  tenant,
  calendarEvents,
  departments,
  websiteConfig,
}: SchoolAcademicsPageProps) {
  const cmsAcademics = websiteConfig?.academics;
  const schoolName = tenant.name || 'Greenwood High School';
  const shortName = getSchoolShortName(schoolName);
  const schoolLocation =
    [tenant.city, tenant.country].filter(Boolean).join(', ') ||
    'Freetown, Sierra Leone';

  const homeHref = tenantPath(tenant.slug, '/');
  const applyHref = tenantPath(tenant.slug, '/apply');

  const pathways: AcademicPathway[] = useMemo(() => {
    const defaults: AcademicPathway[] = [
      {
        key: 'junior',
        tabLabel: 'Junior Secondary',
        stageLabel: 'JSS 1 – JSS 3 · Foundation Years',
        title: 'Building Strong Core Foundations',
        summary: `During the junior secondary years, ${shortName} develops disciplined study habits, reading fluency, quantitative confidence, and broad curiosity across sciences, humanities, and creative disciplines.`,
        image: '/hero/classroom.jpg',
        imageAlt: `Junior secondary classroom at ${schoolName}`,
        focusAreas: [
          'Core literacy, numeracy, and structured note-taking routines',
          'Guided laboratory introductions and ICT digital literacy',
          'Continuous formative quizzes and termly parent conferences',
        ],
        assessment: 'Prepares scholars for the Basic Education Certificate Examination (BECE)',
        coreSubjects: [
          'English Language',
          'Mathematics',
          'Integrated Science',
          'Social Studies',
          'ICT',
          'French',
        ],
      },
      {
        key: 'science',
        tabLabel: 'Senior Sciences',
        stageLabel: 'SSS 1 – SSS 3 · STEM Stream',
        title: 'Inquiry, Laboratories & Technical Mastery',
        summary:
          'Our senior science stream pairs rigorous theory with scheduled practical work in physics, chemistry, biology, and computing, preparing graduates for engineering, medicine, and technology degrees.',
        image: '/hero/science.jpg',
        imageAlt: `Science laboratory at ${schoolName}`,
        focusAreas: [
          'Weekly supervised practical sessions in dedicated science labs',
          'Advanced problem-solving workshops in core and further mathematics',
          'National science competitions, coding club, and exam revision clinics',
        ],
        assessment:
          'Prepares scholars for WASSCE Sciences and university STEM admission',
        coreSubjects: [
          'Physics',
          'Chemistry',
          'Biology',
          'Core Mathematics',
          'Further Mathematics',
          'English Language',
        ],
      },
      {
        key: 'arts',
        tabLabel: 'Arts & Commercial',
        stageLabel: 'SSS 1 – SSS 3 · Humanities & Business',
        title: 'Critical Thinking, Leadership & Enterprise',
        summary:
          'Students pursuing arts or commercial pathways strengthen analytical writing, civic awareness, economic reasoning, and financial literacy while developing articulate speaking skills through debate and seminars.',
        image: '/school-site/debate-assembly.jpg',
        imageAlt: `Student debate assembly at ${schoolName}`,
        focusAreas: [
          'Research essays, literary seminars, and structured debate practice',
          'Applied bookkeeping, financial accounting, and economic case analysis',
          'Career guidance toward law, finance, diplomacy, education, and media',
        ],
        assessment:
          'Prepares scholars for WASSCE Arts, Commercial, and Social Science tracks',
        coreSubjects: [
          'Literature in English',
          'Economics',
          'Government',
          'Financial Accounting',
          'History',
          'Geography',
        ],
      },
    ];
    if (cmsAcademics?.pathways && cmsAcademics.pathways.length > 0) {
      return defaults.map((def) => {
        const override = cmsAcademics.pathways.find((p) => p.key === def.key);
        if (!override) return def;
        return {
          ...def,
          tabLabel: override.tabLabel || def.tabLabel,
          stageLabel: override.stageLabel || def.stageLabel,
          title: override.title || def.title,
          summary: override.summary || def.summary,
          image: safeCmsImageUrl(override.image, def.image),
          imageAlt: override.imageAlt || def.imageAlt,
          focusAreas:
            Array.isArray(override.focusAreas) && override.focusAreas.length > 0
              ? override.focusAreas
              : def.focusAreas,
          assessment: override.assessment || def.assessment,
          coreSubjects:
            Array.isArray(override.coreSubjects) &&
            override.coreSubjects.length > 0
              ? override.coreSubjects
              : def.coreSubjects,
        };
      });
    }
    return defaults;
  }, [schoolName, shortName, cmsAcademics]);

  const [activePathwayKey, setActivePathwayKey] =
    useState<AcademicPathway['key']>('junior');
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');
  const [selectedDepartment, setSelectedDepartment] =
    useState<DisplayDepartment | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedDepartment(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const displayDepartments: DisplayDepartment[] = useMemo(() => {
    if (departments.length === 0) return DEFAULT_DEPARTMENTS;
    return departments.map((dept) => ({
      id: dept.id,
      name: dept.name,
      code:
        dept.code?.trim().toUpperCase() ||
        dept.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() ||
        'ACA',
      description:
        dept.description?.trim() ||
        `Dedicated faculty guiding structured lessons, assessment, and student mastery in ${dept.name}.`,
      category: inferDepartmentCategory(dept.name),
      subjects: dept.subjects,
    }));
  }, [departments]);

  const filterCategories = useMemo(() => {
    const cats = new Set<string>(['All']);
    displayDepartments.forEach((dept) => cats.add(dept.category));
    return Array.from(cats);
  }, [displayDepartments]);

  const filteredDepartments = useMemo(() => {
    if (departmentFilter === 'All') return displayDepartments;
    return displayDepartments.filter(
      (dept) => dept.category === departmentFilter
    );
  }, [displayDepartments, departmentFilter]);

  const academicDates: PublicCalendarEvent[] = useMemo(() => {
    const relevant = calendarEvents.filter((ev) => {
      const cat = ev.category.toLowerCase();
      return (
        cat === 'academic' ||
        cat === 'examinations' ||
        cat === 'exam' ||
        cat === 'meeting'
      );
    });
    const source = relevant.length > 0 ? relevant : calendarEvents;
    if (source.length > 0) return source.slice(0, 4);
    return [
      {
        id: 'acad-date-1',
        title: 'Annual Speech and Prize Giving Day',
        description:
          'Celebrating academic distinction, subject prizes, and scholar leadership across all forms.',
        category: 'Academic',
        start_date: '2026-12-15',
        end_date: '2026-12-15',
        start_time: '09:30:00',
        end_time: '13:00:00',
        is_all_day: false,
        location: 'Main Assembly Hall',
      },
      {
        id: 'acad-date-2',
        title: 'Admissions 2027 Entrance Assessment',
        description:
          'Placement examinations in English Language, Mathematics, and General Aptitude.',
        category: 'Examinations',
        start_date: '2027-01-16',
        end_date: '2027-01-16',
        start_time: '08:30:00',
        end_time: '12:30:00',
        is_all_day: false,
        location: 'Academic Block A',
      },
      {
        id: 'acad-date-3',
        title: 'Mid-Term Continuous Assessment Week',
        description:
          'Formative written papers and laboratory practical checks across JSS and SSS streams.',
        category: 'Examinations',
        start_date: '2027-02-08',
        end_date: '2027-02-12',
        start_time: null,
        end_time: null,
        is_all_day: true,
        location: 'All Classroom Blocks',
      },
    ];
  }, [calendarEvents]);

  const activePathway =
    pathways.find((p) => p.key === activePathwayKey) || pathways[0];
  const heroImage = safeCmsImageUrl(
    cmsAcademics?.heroImage,
    '/hero/classroom.jpg'
  );

  return (
    <SchoolSiteChrome
      tenant={tenant}
      calendarEvents={calendarEvents}
      websiteConfig={websiteConfig}
      activeNav="academics"
    >
      {({ openCalendarModal, openContactModal }) => (
        <>
          <main className="bg-white">
            {/* ── 1. Academics Hero Banner ─────────────────────────────────── */}
            <section className="relative overflow-hidden bg-[#0A224E] min-h-[240px] sm:min-h-[300px] flex items-center">
              <img
                src={heroImage}
                alt={`Classroom instruction at ${schoolName}`}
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
                    {cmsAcademics?.heroKicker || 'Academics'}
                  </p>
                  <h1 className="font-school-serif mt-2 text-[28px] sm:text-[40px] lg:text-[46px] font-bold leading-[1.12] tracking-tight text-white [text-wrap:balance]">
                    {cmsAcademics?.heroTitle || (
                      <>Curriculum, Departments &amp; Academic Excellence</>
                    )}
                  </h1>
                  <p className="mt-3 max-w-xl text-[14.5px] sm:text-[17px] leading-relaxed text-slate-100/95">
                    {cmsAcademics?.heroSubtitle ||
                      `Rigorous teaching, practical laboratories, and structured mentorship preparing learners in ${schoolLocation} for national examinations and lifelong achievement.`}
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
                    <span className="text-slate-200">Academics</span>
                  </nav>
                </div>
              </div>
            </section>

            {/* ── 2. Academic Pathways & Streams ───────────────────────────── */}
            <section
              id="pathways"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-11 sm:py-16 border-b border-slate-200"
            >
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6">
                <div>
                  <h2 className="font-school-serif text-[24px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    Academic Pathways
                  </h2>
                  <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />
                </div>

                <div
                  role="tablist"
                  aria-label="Academic pathways"
                  className="flex w-full sm:w-auto flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 self-start"
                >
                  {pathways.map((pathway) => {
                    const isActive = pathway.key === activePathway.key;
                    return (
                      <button
                        key={pathway.key}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActivePathwayKey(pathway.key)}
                        className={`min-h-[40px] flex-1 sm:flex-initial rounded-lg px-3.5 sm:px-4 py-2 text-[12.5px] sm:text-[13px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-[#0A224E] text-white shadow-xs'
                            : 'text-slate-700 hover:text-[#0A224E] hover:bg-white/70'
                        }`}
                      >
                        {pathway.tabLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between">
                  <div>
                    <p className="text-[12.5px] font-semibold text-slate-500">
                      {activePathway.stageLabel}
                    </p>
                    <h3 className="font-school-serif mt-2 text-[22px] sm:text-[26px] font-bold text-[#0A224E] leading-snug">
                      {activePathway.title}
                    </h3>
                    <p className="mt-3 text-[14.5px] leading-[1.72] text-slate-600">
                      {activePathway.summary}
                    </p>

                    <ul className="mt-5 space-y-2.5 text-[14px] text-slate-700 border-t border-slate-200 pt-5">
                      {activePathway.focusAreas.map((item) => (
                        <li key={item} className="flex items-start gap-2.5">
                          <span
                            className="mt-2 h-1.5 w-1.5 rounded-full bg-[#F5B82E] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-6 pt-4 border-t border-slate-200">
                      <p className="text-[12px] font-semibold text-[#0A224E]">
                        Representative Subjects
                      </p>
                      <p className="mt-1.5 text-[13.5px] text-slate-600 leading-relaxed">
                        {activePathway.coreSubjects.join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="mt-7 flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200">
                    <p className="text-[12.5px] font-medium text-slate-600">
                      {activePathway.assessment}
                    </p>
                    <Link
                      href={applyHref}
                      className="inline-flex items-center gap-2 rounded-full bg-[#0A224E] hover:bg-[#143778] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Apply for This Stream</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="aspect-[16/10] lg:aspect-auto lg:h-full min-h-[220px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs">
                    <img
                      src={activePathway.image}
                      alt={activePathway.imageAlt}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-center transition-opacity duration-300"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* ── 3. Academic Departments & Subjects ───────────────────────── */}
            <section
              id="departments"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-11 sm:py-16 bg-[#F8FAFC] border-b border-slate-200"
            >
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6">
                <div>
                  <h2 className="font-school-serif text-[24px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    Academic Departments
                  </h2>
                  <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />
                  <p className="mt-3 max-w-2xl text-[14.5px] text-slate-600">
                    Explore the specialist teaching departments and subject
                    offerings guiding student achievement across {schoolName}.
                  </p>
                </div>

                {filterCategories.length > 2 && (
                  <div className="flex flex-wrap items-center gap-1 rounded-xl bg-white border border-slate-200 p-1 self-start">
                    {filterCategories.map((cat) => {
                      const active = departmentFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setDepartmentFilter(cat)}
                          className={`min-h-[38px] rounded-lg px-3 sm:px-3.5 py-1.5 text-[12px] sm:text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-[#0A224E] text-white'
                              : 'text-slate-600 hover:text-[#0A224E] hover:bg-slate-50'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredDepartments.map((dept) => (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => setSelectedDepartment(dept)}
                    className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 text-left hover:border-[#0A224E]/40 hover:shadow-md transition-all cursor-pointer"
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-3 text-[12px] text-slate-500">
                        <span>{dept.category}</span>
                        <span className="font-mono font-semibold text-[#0A224E] tabular-nums">
                          {dept.code}
                        </span>
                      </div>

                      <h3 className="font-school-serif mt-2.5 text-[19px] font-bold text-[#0A224E] group-hover:text-[#173A7A] leading-snug">
                        {dept.name}
                      </h3>
                      <p className="mt-2 text-[13.5px] leading-[1.65] text-slate-600">
                        {dept.description}
                      </p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100">
                      {dept.subjects.length > 0 ? (
                        <p className="text-[12.5px] text-slate-600 line-clamp-2 leading-relaxed">
                          {dept.subjects.map((sub) => sub.name).join(' · ')}
                        </p>
                      ) : (
                        <p className="text-[12.5px] text-slate-500">
                          Core &amp; elective courses available
                        </p>
                      )}
                      <span className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#0A224E] group-hover:text-[#B47D12] transition-colors">
                        <span>View Curriculum</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* ── 4. Teaching Standards & Academic Support ─────────────────── */}
            <section
              id="standards"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-12 sm:py-16 border-b border-slate-200"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                <div className="lg:col-span-5">
                  <div className="aspect-[16/10] lg:aspect-auto lg:h-full min-h-[220px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs">
                    <img
                      src="/school-site/campus-grounds.jpg"
                      alt={`Campus study life at ${schoolName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-center"
                    />
                  </div>
                </div>

                <div className="lg:col-span-7 flex flex-col justify-center">
                  <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    {cmsAcademics?.supportHeading ||
                      'How We Support Every Learner'}
                  </h2>
                  <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />
                  <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-slate-600">
                    {cmsAcademics?.supportSubtitle ||
                      'Strong examination outcomes come from disciplined daily routines, attentive faculty feedback, and timely academic guidance.'}
                  </p>

                  {cmsAcademics?.supportItems &&
                  cmsAcademics.supportItems.length > 0 ? (
                    <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                      {cmsAcademics.supportItems.map((item, idx) => {
                        const Icons = [
                          BookOpen,
                          FlaskConical,
                          GraduationCap,
                          Users,
                        ];
                        const Icon = Icons[idx % Icons.length];
                        return (
                          <div
                            key={item.id || idx}
                            className="border-t border-slate-200 pt-4"
                          >
                            <Icon className="h-5 w-5 text-[#0A224E]" />
                            <h3 className="font-school-serif mt-2.5 text-[17px] font-bold text-[#0A224E]">
                              {item.title}
                            </h3>
                            <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">
                              {item.description}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="border-t border-slate-200 pt-4">
                        <BookOpen className="h-5 w-5 text-[#0A224E]" />
                        <h3 className="font-school-serif mt-2.5 text-[17px] font-bold text-[#0A224E]">
                          Structured Lesson Planning
                        </h3>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">
                          Syllabi are paced across each term so learners master
                          foundations before advancing into examination revision.
                        </p>
                      </div>

                      <div className="border-t border-slate-200 pt-4">
                        <FlaskConical className="h-5 w-5 text-[#0A224E]" />
                        <h3 className="font-school-serif mt-2.5 text-[17px] font-bold text-[#0A224E]">
                          Practical &amp; Digital Fluency
                        </h3>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">
                          Science practicals and guided ICT sessions connect
                          classroom theory to real investigation and computing
                          skills.
                        </p>
                      </div>

                      <div className="border-t border-slate-200 pt-4">
                        <GraduationCap className="h-5 w-5 text-[#0A224E]" />
                        <h3 className="font-school-serif mt-2.5 text-[17px] font-bold text-[#0A224E]">
                          Assessment &amp; Reporting
                        </h3>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">
                          Continuous classwork, mock examinations, and clear
                          report cards keep families informed throughout the
                          year.
                        </p>
                      </div>

                      <div className="border-t border-slate-200 pt-4">
                        <Users className="h-5 w-5 text-[#0A224E]" />
                        <h3 className="font-school-serif mt-2.5 text-[17px] font-bold text-[#0A224E]">
                          Tutoring &amp; Co-Curricular Life
                        </h3>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">
                          After-school study support, debate societies, science
                          clubs, and athletics reinforce confidence and
                          teamwork.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* ── 5. Key Academic & Examination Dates ──────────────────────── */}
            <section
              id="calendar"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-12 sm:py-16"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    Key Academic Dates
                  </h2>
                  <div className="mt-2 h-[3px] w-14 bg-[#F5B82E]" />
                </div>

                <button
                  type="button"
                  onClick={openCalendarModal}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#0A224E] px-5 py-2 text-[13px] font-semibold text-[#0A224E] hover:bg-[#0A224E] hover:text-white transition-colors self-start sm:self-auto whitespace-nowrap cursor-pointer"
                >
                  <CalendarDays className="h-4 w-4" />
                  <span>View Full Calendar</span>
                </button>
              </div>

              <div className="mt-7 divide-y divide-slate-200 border-y border-slate-200">
                {academicDates.map((ev) => (
                  <div
                    key={ev.id}
                    className="py-5 grid grid-cols-1 md:grid-cols-[170px_1fr_auto] lg:grid-cols-[200px_1fr_auto] gap-2.5 md:gap-6 items-start md:items-center"
                  >
                    <div className="text-[13.5px] font-semibold text-[#0A224E] tabular-nums">
                      {formatReadableDate(ev.start_date)}
                      {ev.end_date && ev.end_date !== ev.start_date
                        ? ` – ${formatReadableDate(ev.end_date)}`
                        : ''}
                    </div>

                    <div>
                      <p className="text-[12px] text-slate-500">
                        {ev.category}
                      </p>
                      <h3 className="font-school-serif text-[17px] font-bold text-[#0A224E]">
                        {ev.title}
                      </h3>
                      {ev.description && (
                        <p className="mt-0.5 text-[13.5px] text-slate-600">
                          {ev.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap md:flex-col items-start md:items-end gap-x-4 gap-y-1 text-[12.5px] text-slate-500 shrink-0">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-[#0A224E]" />
                        {formatEventTime(
                          ev.start_time,
                          ev.end_time,
                          ev.is_all_day
                        )}
                      </span>
                      {ev.location ? (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-[#0A224E]" />
                          {ev.location}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* ── 6. Admissions & Academic Inquiry Banner ──────────────────── */}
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
                    Ready to Begin?
                  </h2>
                  <p className="mt-1.5 text-[14.5px] sm:text-[16px] text-slate-100">
                    Speak with our academic office about streams, subjects, and
                    placement for Admissions 2027.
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
                      onClick={() => openContactModal('Academic Programs')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white/80 bg-[#0A224E]/70 hover:bg-[#0A224E]/95 px-5 sm:px-6 py-2.5 text-[13.5px] font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Contact Academic Office</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </main>

          {/* ── Department Detail Modal ────────────────────────────────────── */}
          {selectedDepartment && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="department-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setSelectedDepartment(null)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex shrink-0 items-center justify-between bg-[#0A224E] px-5 sm:px-6 py-4 text-white">
                  <div className="min-w-0 pr-3">
                    <p className="text-[12px] text-[#F5B82E] font-medium truncate">
                      {selectedDepartment.category} · {selectedDepartment.code}
                    </p>
                    <h3
                      id="department-modal-title"
                      className="font-school-serif text-lg sm:text-xl font-bold truncate"
                    >
                      {selectedDepartment.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close department dialog"
                    onClick={() => setSelectedDepartment(null)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
                  <p className="text-sm leading-relaxed text-slate-600">
                    {selectedDepartment.description}
                  </p>

                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#0A224E] mb-3">
                      Subjects Offered
                    </h4>
                    {selectedDepartment.subjects.length > 0 ? (
                      <div className="divide-y divide-slate-200 border-y border-slate-200">
                        {selectedDepartment.subjects.map((subject) => (
                          <div
                            key={subject.id}
                            className="flex items-center justify-between gap-4 py-2.5 text-sm"
                          >
                            <span className="font-medium text-[#0A224E]">
                              {subject.name}
                              {subject.code ? (
                                <span className="ml-2 font-mono text-xs text-slate-400">
                                  {subject.code}
                                </span>
                              ) : null}
                            </span>
                            <span className="text-xs text-slate-500 whitespace-nowrap">
                              {subject.is_elective ? 'Elective' : 'Core'}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500">
                        Full subject syllabi are shared with enrolled families
                        at the start of each academic term.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setSelectedDepartment(null)}
                      className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDepartment(null);
                        openContactModal('Academic Programs');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2 text-xs font-bold text-[#0A224E] cursor-pointer"
                    >
                      <span>Ask About This Department</span>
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
