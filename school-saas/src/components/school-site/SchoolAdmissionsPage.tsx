'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Download,
  FileText,
  Send,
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

interface SchoolAdmissionsPageProps {
  tenant: PublicTenant;
  calendarEvents: PublicCalendarEvent[];
  websiteConfig?: SchoolWebsiteConfig | null;
}

export function SchoolAdmissionsPage({
  tenant,
  calendarEvents,
  websiteConfig,
}: SchoolAdmissionsPageProps) {
  const cmsAdmissions = websiteConfig?.admissions;
  const schoolName = tenant.name || 'Greenwood High School';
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
  const applyHref = tenantPath(tenant.slug, '/apply');

  // Inline application inquiry form state
  const [studentName, setStudentName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [targetGrade, setTargetGrade] = useState('JSS 1');
  const [parentName, setParentName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [referenceCode, setReferenceCode] = useState<string | null>(null);

  // Interactive modals (Prospectus & Entrance Exam Details)
  const [prospectusModalOpen, setProspectusModalOpen] = useState(false);
  const [examDetailsModalOpen, setExamDetailsModalOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProspectusModalOpen(false);
        setExamDetailsModalOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const scrollToRequirements = () => {
    const el = document.getElementById('requirements');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleDownloadProspectus = () => {
    const content = [
      `${schoolName.toUpperCase()} — ADMISSIONS 2027 PROSPECTUS`,
      `Location: ${schoolLocation}`,
      `Phone: ${schoolPhone} | Email: ${schoolEmail}`,
      '',
      '1. ADMISSIONS PROCESS',
      '- Step 01: Inquiry & Campus Tour',
      '- Step 02: Online Application Form & Document Upload',
      '- Step 03: Entrance Assessment (English, Mathematics, Science/Stream)',
      '- Step 04: Family Interview & Official Offer Letter',
      '',
      '2. ENTRY REQUIREMENTS',
      '- Junior Secondary (JSS 1 – JSS 3): Ages 10–13 | NPSE / Primary 6 Report, Birth Certificate, 2 Passport Photos, Recommendation Letter',
      '- Senior Secondary (SSS 1 – SSS 3): Ages 14–17 | BECE Result Slip, JSS 3 Reports, Birth Certificate, 2 Passport Photos, School Leaving Certificate',
      '',
      '3. KEY 2027 ADMISSIONS DATES',
      '- January 15, 2027: Application Window Opens',
      '- April 30, 2027: First Round Application Deadline',
      '- May 15, 2027: Round 1 Entrance Examinations',
      '- June 10, 2027: Admission Offers Issued (Round 1)',
      '- July 31, 2027: Final Application Deadline & Second Assessment',
      '- September 2027: Orientation & Academic Term Commences',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tenant.slug || 'school'}-admissions-2027-prospectus.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleApplicationInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (studentName.trim().length < 2) {
      setSubmitError("Please enter the student's full name.");
      return;
    }

    const senderName = parentName.trim() || studentName.trim();
    const structuredMessage = [
      `Student Full Name: ${studentName.trim()}`,
      `Target Grade/Level: ${targetGrade}`,
      dateOfBirth ? `Date of Birth: ${dateOfBirth}` : null,
      previousSchool.trim()
        ? `Previous School: ${previousSchool.trim()}`
        : null,
      `Parent/Guardian: ${senderName}`,
      inquiryMessage.trim()
        ? `Message: ${inquiryMessage.trim()}`
        : 'Requesting Admissions 2027 guidance and application details.',
    ]
      .filter(Boolean)
      .join(' | ');

    setSubmitting(true);
    const res = await submitSchoolInquiry({
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      senderName,
      senderEmail: contactEmail,
      senderPhone: phoneNumber,
      topic: `Admissions 2027 (${targetGrade})`,
      message: structuredMessage,
    });
    setSubmitting(false);

    if (!res.success) {
      setSubmitError(res.error || 'Could not submit application inquiry.');
      return;
    }

    setReferenceCode(res.referenceCode || 'ADM-2027');
    setInquiryMessage('');
  };

  const resetInquiry = () => {
    setReferenceCode(null);
    setSubmitError(null);
    setStudentName('');
    setDateOfBirth('');
    setParentName('');
    setContactEmail('');
    setPhoneNumber('');
    setPreviousSchool('');
  };

  const defaultImportantDates = [
    {
      date: 'January 15, 2027',
      label: 'Application Window Opens (Online & On-Campus)',
    },
    {
      date: 'April 30, 2027',
      label: 'First Round Application Deadline',
    },
    {
      date: 'May 15, 2027',
      label: 'Round 1 Entrance Examinations & Assessments',
    },
    {
      date: 'June 10, 2027',
      label: 'Admission Offers Issued (Round 1)',
    },
    {
      date: 'July 31, 2027',
      label: 'Final Application Deadline & Second Assessment',
    },
    {
      date: 'September 2027',
      label: 'Orientation & Academic Term Commences',
    },
  ];
  const importantDates =
    cmsAdmissions?.importantDates && cmsAdmissions.importantDates.length > 0
      ? cmsAdmissions.importantDates.map((d) => ({
          date: d.date,
          label: d.label,
        }))
      : defaultImportantDates;

  const defaultTuitionCards = [
    {
      title: 'Transparent Tuition Fees',
      body: 'Competitive termly tuition including tuition, laboratory fees, and sports access. Payment plans available.',
    },
    {
      title: 'Merit Scholarships',
      body: 'Awarded annually to top-performing students in the entrance assessments and outstanding athletic/cultural achievers.',
    },
    {
      title: 'Financial Assistance',
      body: 'Need-based financial aid programs supporting families from diverse backgrounds. Inquire with our bursary.',
    },
  ];
  const tuitionCards =
    cmsAdmissions?.tuitionCards && cmsAdmissions.tuitionCards.length > 0
      ? cmsAdmissions.tuitionCards.map((c) => ({
          title: c.title,
          body: c.description,
        }))
      : defaultTuitionCards;

  const heroImage = safeCmsImageUrl(
    cmsAdmissions?.heroImage,
    '/school-site/hero-students.jpg'
  );
  const step0 = cmsAdmissions?.steps?.[0];
  const step1 = cmsAdmissions?.steps?.[1];
  const step2 = cmsAdmissions?.steps?.[2];
  const step3 = cmsAdmissions?.steps?.[3];
  const reqJss = cmsAdmissions?.requirements?.[0];
  const reqSss = cmsAdmissions?.requirements?.[1];

  return (
    <SchoolSiteChrome
      tenant={tenant}
      calendarEvents={calendarEvents}
      websiteConfig={websiteConfig}
      activeNav="admissions"
    >
      {({ openContactModal }) => (
        <>
          <main className="bg-white">
            {/* ── 1. Admissions Hero Banner ────────────────────────────────── */}
            <section className="relative overflow-hidden bg-[#0A224E] min-h-[270px] sm:min-h-[330px] flex items-center">
              <img
                src={heroImage}
                alt={`Students welcoming prospective applicants at ${schoolName}`}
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
                    {cmsAdmissions?.heroKicker || 'Admissions'}
                  </p>
                  <h1 className="font-school-serif mt-2 text-[30px] sm:text-[42px] lg:text-[48px] font-bold leading-[1.1] tracking-tight text-white [text-wrap:balance]">
                    {cmsAdmissions?.heroTitleLine1 || 'Admissions 2027'}
                    <span className="block">
                      {cmsAdmissions?.heroTitleLine2 || 'Now Open'}
                    </span>
                  </h1>
                  <p className="mt-3 max-w-lg text-[14.5px] sm:text-[16.5px] leading-relaxed text-slate-100/95">
                    {cmsAdmissions?.heroSubtitle ||
                      'Join a vibrant learning community dedicated to academic excellence and character.'}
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
                    <span className="text-slate-200">Admissions</span>
                  </nav>

                  <div className="mt-6 flex flex-wrap items-center gap-3 sm:gap-3.5">
                    <Link
                      href={applyHref}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 sm:px-6 py-3 text-[13.5px] font-bold text-[#0A224E] shadow-md transition-colors whitespace-nowrap"
                    >
                      <span>Apply Online Now</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setProspectusModalOpen(true)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white/80 bg-[#0A224E]/65 hover:bg-[#0A224E]/90 px-5 sm:px-6 py-3 text-[13.5px] font-semibold text-white backdrop-blur-xs transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Download Prospectus</span>
                      <Download className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* ── 2. Admission Process & Steps ─────────────────────────────── */}
            <section
              id="process"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-11 sm:pt-14 pb-10"
            >
              <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                Admission Process &amp; Steps
              </h2>
              <p className="mt-1 text-[13.5px] text-slate-500">
                Our Four-Step Admissions Journey
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-school-serif text-[16.5px] font-bold text-[#0A224E] leading-snug">
                        {step0?.title || <>1. Inquiry &amp; Campus Tour</>}
                      </h3>
                      <span className="font-school-serif text-[17px] font-bold text-[#D99B1C] tabular-nums shrink-0">
                        {step0?.stepNumber || '01'}
                      </span>
                    </div>
                    <p className="mt-2.5 text-[13px] leading-[1.6] text-slate-600">
                      {step0?.description ||
                        'Schedule a visit, meet our admissions team, and explore our campus and learning facilities.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openContactModal('Campus Visit Request')}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-300 hover:border-[#0A224E] hover:bg-slate-50 px-4 py-2 text-[12px] font-semibold text-[#0A224E] transition-colors self-start whitespace-nowrap cursor-pointer"
                  >
                    <span>{step0?.buttonLabel || 'Book a Tour'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-school-serif text-[16.5px] font-bold text-[#0A224E] leading-snug">
                        {step1?.title || '2. Application Form'}
                      </h3>
                      <span className="font-school-serif text-[17px] font-bold text-[#D99B1C] tabular-nums shrink-0">
                        {step1?.stepNumber || '02'}
                      </span>
                    </div>
                    <p className="mt-2.5 text-[13px] leading-[1.6] text-slate-600">
                      {step1?.description ||
                        'Complete the online application form and submit required documents, transcripts, and passport photos.'}
                    </p>
                  </div>
                  <Link
                    href={applyHref}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-300 hover:border-[#0A224E] hover:bg-slate-50 px-4 py-2 text-[12px] font-semibold text-[#0A224E] transition-colors self-start whitespace-nowrap"
                  >
                    <span>{step1?.buttonLabel || 'Apply Online'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-school-serif text-[16.5px] font-bold text-[#0A224E] leading-snug">
                        {step2?.title || '3. Entrance Assessment'}
                      </h3>
                      <span className="font-school-serif text-[17px] font-bold text-[#D99B1C] tabular-nums shrink-0">
                        {step2?.stepNumber || '03'}
                      </span>
                    </div>
                    <p className="mt-2.5 text-[13px] leading-[1.6] text-slate-600">
                      {step2?.description ||
                        'Registered applicants take entrance exams in English, Mathematics, and General Science.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExamDetailsModalOpen(true)}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-300 hover:border-[#0A224E] hover:bg-slate-50 px-4 py-2 text-[12px] font-semibold text-[#0A224E] transition-colors self-start whitespace-nowrap cursor-pointer"
                  >
                    <span>{step2?.buttonLabel || 'Exam Details'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-school-serif text-[16.5px] font-bold text-[#0A224E] leading-snug">
                        {step3?.title || <>4. Interview &amp; Enrollment</>}
                      </h3>
                      <span className="font-school-serif text-[17px] font-bold text-[#D99B1C] tabular-nums shrink-0">
                        {step3?.stepNumber || '04'}
                      </span>
                    </div>
                    <p className="mt-2.5 text-[13px] leading-[1.6] text-slate-600">
                      {step3?.description ||
                        'Successful candidates and parents attend an interview, followed by an official offer and enrollment.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={scrollToRequirements}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-300 hover:border-[#0A224E] hover:bg-slate-50 px-4 py-2 text-[12px] font-semibold text-[#0A224E] transition-colors self-start whitespace-nowrap cursor-pointer"
                  >
                    <span>{step3?.buttonLabel || 'View Requirements'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </section>

            {/* ── 3. Entry Requirements & Age Guidelines ───────────────────── */}
            <section
              id="requirements"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-8"
            >
              <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                Entry Requirements &amp; Age Guidelines
              </h2>

              <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6">
                  <h3 className="font-school-serif text-[18px] font-bold text-[#0A224E]">
                    {reqJss?.title || 'Junior Secondary School (JSS 1 - JSS 3)'}
                  </h3>
                  <div className="mt-4 space-y-2.5 text-[13.5px] leading-[1.65] text-slate-600">
                    <p>
                      <span className="font-bold text-[#0A224E]">
                        Age Requirement:
                      </span>{' '}
                      <span className="tabular-nums">
                        {reqJss?.ageRange || '10 - 13 years old'}
                      </span>
                    </p>
                    <p>
                      <span className="font-bold text-[#0A224E]">
                        Required Documents:
                      </span>{' '}
                      {reqJss?.requiredDocuments ||
                        'NPSE Result Slip / Primary 6 Report, Birth Certificate, 2 Passport Photos, Recommendation Letter from previous school'}
                    </p>
                    <p>
                      <span className="font-bold text-[#0A224E]">
                        Assessment:
                      </span>{' '}
                      {reqJss?.assessment || (
                        <>Entrance examinations in English &amp; Mathematics</>
                      )}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6">
                  <h3 className="font-school-serif text-[18px] font-bold text-[#0A224E]">
                    {reqSss?.title || 'Senior Secondary School (SSS 1 - SSS 3)'}
                  </h3>
                  <div className="mt-4 space-y-2.5 text-[13.5px] leading-[1.65] text-slate-600">
                    <p>
                      <span className="font-bold text-[#0A224E]">
                        Age Requirement:
                      </span>{' '}
                      <span className="tabular-nums">
                        {reqSss?.ageRange || '14 - 17 years old'}
                      </span>
                    </p>
                    <p>
                      <span className="font-bold text-[#0A224E]">
                        Required Documents:
                      </span>{' '}
                      {reqSss?.requiredDocuments ||
                        'BECE Result Slip, JSS 3 Report Cards, Birth Certificate, 2 Passport Photos, School Leaving Certificate'}
                    </p>
                    <p>
                      <span className="font-bold text-[#0A224E]">
                        Assessment:
                      </span>{' '}
                      {reqSss?.assessment ||
                        'Entrance examinations in core subjects based on selected stream (Science, Arts, or Commercial).'}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* ── 4 & 5. Important Dates, Tuition + Online Application Inquiry ── */}
            <section className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-8 pb-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
                {/* Left Column: Important Dates + Tuition, Fees & Scholarships */}
                <div className="lg:col-span-6 space-y-10">
                  <div>
                    <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                      {cmsAdmissions?.importantDatesHeading || (
                        <>Important Dates &amp; Deadlines 2027</>
                      )}
                    </h2>

                    <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
                      {importantDates.map((item) => (
                        <div
                          key={item.date}
                          className="grid grid-cols-1 sm:grid-cols-[175px_1fr] gap-1 sm:gap-4 py-3.5 text-[13.5px]"
                        >
                          <span className="font-bold text-[#0A224E] tabular-nums">
                            {item.date}
                          </span>
                          <span className="text-slate-700">{item.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                      Tuition, Fees &amp; Scholarships
                    </h2>

                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 [&>*:nth-child(3)]:sm:col-span-2 [&>*:nth-child(3)]:xl:col-span-1">
                      {tuitionCards.map((card) => (
                        <div
                          key={card.title}
                          className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5"
                        >
                          <h3 className="font-school-serif text-[15px] font-bold text-[#0A224E] leading-snug">
                            {card.title}
                          </h3>
                          <p className="mt-2 text-[12.5px] leading-[1.6] text-slate-600">
                            {card.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Column: Online Application Inquiry Form */}
                <div
                  id="inquiry-form"
                  className="lg:col-span-6 rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-7 shadow-xs"
                >
                  <h2 className="font-school-serif text-[24px] sm:text-[26px] font-bold text-[#0A224E] leading-tight">
                    Online Application Inquiry
                  </h2>
                  <p className="mt-1 text-[13.5px] text-slate-500">
                    Start your application journey or request more information
                  </p>

                  {referenceCode ? (
                    <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center space-y-3">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                        <CheckCircle2 className="h-6 w-6" />
                      </div>
                      <h3 className="font-school-serif text-xl font-bold text-[#0A224E]">
                        Application Inquiry Submitted
                      </h3>
                      <p className="text-sm text-slate-600 max-w-md mx-auto">
                        Thank you for reaching out to {schoolName}. Our
                        admissions team will contact{' '}
                        <span className="font-semibold">{contactEmail}</span>{' '}
                        regarding{' '}
                        <span className="font-semibold">{targetGrade}</span>{' '}
                        enrollment for {studentName}.
                      </p>
                      <p className="inline-block rounded-full bg-slate-100 border border-slate-200 px-4 py-1 text-xs font-bold text-[#0A224E] tabular-nums">
                        Reference: {referenceCode}
                      </p>
                      <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={resetInquiry}
                          className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-[#0A224E] hover:bg-slate-50 cursor-pointer"
                        >
                          Submit Another Inquiry
                        </button>
                        <Link
                          href={applyHref}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2 text-xs font-bold text-[#0A224E]"
                        >
                          <span>Continue to Full Application</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleApplicationInquirySubmit}
                      className="mt-5 space-y-4"
                    >
                      {submitError && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                          {submitError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="adm-student-name"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Student&apos;s Full Name
                          </label>
                          <input
                            id="adm-student-name"
                            type="text"
                            required
                            value={studentName}
                            onChange={(e) => setStudentName(e.target.value)}
                            placeholder="e.g. Mariama Kamara"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="adm-dob"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Date of Birth
                          </label>
                          <input
                            id="adm-dob"
                            type="date"
                            value={dateOfBirth}
                            onChange={(e) => setDateOfBirth(e.target.value)}
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="adm-target-grade"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Target Grade/Level
                          </label>
                          <select
                            id="adm-target-grade"
                            value={targetGrade}
                            onChange={(e) => setTargetGrade(e.target.value)}
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:border-[#0A224E] focus:outline-none"
                          >
                            <option value="JSS 1">JSS 1</option>
                            <option value="JSS 2">JSS 2</option>
                            <option value="JSS 3">JSS 3</option>
                            <option value="SSS 1">SSS 1</option>
                            <option value="SSS 2">SSS 2</option>
                            <option value="SSS 3">SSS 3</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="adm-parent-name"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Parent/Guardian Name
                          </label>
                          <input
                            id="adm-parent-name"
                            type="text"
                            required
                            value={parentName}
                            onChange={(e) => setParentName(e.target.value)}
                            placeholder="e.g. Mr. Ibrahim Kamara"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="adm-contact-email"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Contact Email
                          </label>
                          <input
                            id="adm-contact-email"
                            type="email"
                            required
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            placeholder="parent@example.com"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="adm-phone"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Phone Number
                          </label>
                          <input
                            id="adm-phone"
                            type="tel"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="+232 76 000 000"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                        <div>
                          <label
                            htmlFor="adm-prev-school"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Previous School Attended
                          </label>
                          <input
                            id="adm-prev-school"
                            type="text"
                            value={previousSchool}
                            onChange={(e) => setPreviousSchool(e.target.value)}
                            placeholder="Name of current or last school"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="adm-message"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Message / Inquiries
                          </label>
                          <textarea
                            id="adm-message"
                            rows={3}
                            required
                            value={inquiryMessage}
                            onChange={(e) => setInquiryMessage(e.target.value)}
                            placeholder="Questions about stream selection, scholarships, or campus tours..."
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-6 py-2.5 text-[13.5px] font-bold text-[#0A224E] shadow-xs transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          {submitting ? (
                            <span>Submitting...</span>
                          ) : (
                            <>
                              <Send className="h-3.5 w-3.5" />
                              <span>Submit Application Inquiry</span>
                              <ArrowRight className="h-4 w-4" />
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </section>
          </main>

          {/* ── MODAL: Admissions 2027 Prospectus ───────────────────────────── */}
          {prospectusModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="prospectus-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setProspectusModalOpen(false)}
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
                        id="prospectus-modal-title"
                        className="font-school-serif text-lg sm:text-xl font-bold truncate"
                      >
                        Admissions 2027 Prospectus
                      </h3>
                      <p className="text-xs text-slate-300 truncate">{schoolName}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close prospectus dialog"
                    onClick={() => setProspectusModalOpen(false)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                  <p className="text-sm leading-relaxed text-slate-600">
                    Review or download our Admissions 2027 summary guide
                    covering JSS and SSS entry requirements, assessment dates,
                    and bursary/scholarship opportunities at {schoolName}.
                  </p>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-700">
                    <p>
                      <strong className="text-[#0A224E]">
                        Round 1 Application Deadline:
                      </strong>{' '}
                      April 30, 2027
                    </p>
                    <p>
                      <strong className="text-[#0A224E]">
                        Entrance Examination Date:
                      </strong>{' '}
                      May 15, 2027
                    </p>
                    <p>
                      <strong className="text-[#0A224E]">
                        Admissions Desk:
                      </strong>{' '}
                      {schoolPhone} &bull; {schoolEmail}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={handleDownloadProspectus}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2 text-xs font-bold text-[#0A224E] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Summary Guide</span>
                    </button>
                    <Link
                      href={applyHref}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#0A224E] px-5 py-2 text-xs font-bold text-white hover:bg-[#143778]"
                    >
                      <span>Proceed to Apply Online</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── MODAL: Entrance Assessment Details ──────────────────────────── */}
          {examDetailsModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="exam-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setExamDetailsModalOpen(false)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex shrink-0 items-center justify-between bg-[#0A224E] px-5 sm:px-6 py-4 text-white">
                  <div className="min-w-0 pr-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5B82E]">
                      Step 03 &bull; Admissions 2027
                    </p>
                    <h3
                      id="exam-modal-title"
                      className="font-school-serif text-lg sm:text-xl font-bold truncate"
                    >
                      Entrance Assessment Overview
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close entrance assessment dialog"
                    onClick={() => setExamDetailsModalOpen(false)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
                  <div className="divide-y divide-slate-200 border-y border-slate-200 text-sm">
                    <div className="py-3">
                      <p className="font-bold text-[#0A224E]">
                        Paper I: English Language &amp; Composition (60 mins)
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Reading comprehension, grammar usage, vocabulary, and
                        structured essay writing.
                      </p>
                    </div>
                    <div className="py-3">
                      <p className="font-bold text-[#0A224E]">
                        Paper II: Mathematics &amp; Quantitative Reasoning (75
                        mins)
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Arithmetic, algebra foundations, geometry, and problem
                        solving appropriate to grade level.
                      </p>
                    </div>
                    <div className="py-3">
                      <p className="font-bold text-[#0A224E]">
                        Paper III: General Science / Stream Paper (45 mins)
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        General Science for JSS entrants; subject readiness in
                        Sciences, Arts, or Commercial studies for SSS entrants.
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500">
                    Candidates should arrive 30 minutes before examination start
                    with their printed application slip, two pencils, and blue
                    pens.
                  </p>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setExamDetailsModalOpen(false)}
                      className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Close
                    </button>
                    <Link
                      href={applyHref}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2 text-xs font-bold text-[#0A224E]"
                    >
                      <span>Register via Apply Online</span>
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
