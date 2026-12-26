'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  HelpCircle,
  Mail,
  MapPin,
  Phone,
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
import { CampusGoogleMap } from './CampusGoogleMap';
import { SchoolSiteChrome } from './SchoolSiteChrome';
import { getSchoolShortName } from './school-site-utils';

interface SchoolContactPageProps {
  tenant: PublicTenant;
  calendarEvents: PublicCalendarEvent[];
  websiteConfig?: SchoolWebsiteConfig | null;
  mapsApiKey?: string;
}

const INQUIRY_TYPES = [
  'General Inquiry',
  'Admissions',
  'Academics & Curriculum',
  'Career / Employment',
  'Other',
] as const;

export function SchoolContactPage({
  tenant,
  calendarEvents,
  websiteConfig,
  mapsApiKey = '',
}: SchoolContactPageProps) {
  const cmsGeneral = websiteConfig?.general;
  const cmsContact = websiteConfig?.contact;
  const schoolName = tenant.name || 'Greenwood High School';
  const shortName = getSchoolShortName(schoolName);
  const schoolLocation =
    [tenant.city, tenant.country].filter(Boolean).join(', ') ||
    'Freetown, Sierra Leone';
  const schoolCity = tenant.city || 'Freetown';
  const schoolCountry = tenant.country || 'Sierra Leone';
  const schoolPhone =
    cmsGeneral?.phone?.trim() || tenant.contact_phone || '+232 76 123 456';
  const schoolAltPhone = cmsGeneral?.altPhone?.trim() || '+232 33 456 789';
  const schoolWorkingHours =
    cmsGeneral?.workingHours?.trim() || 'Monday - Friday: 8:00 AM - 4:00 PM';
  const schoolWorkingHoursNote =
    cmsGeneral?.workingHoursNote?.trim() ||
    `Closed on weekends and ${schoolCountry} public holidays`;
  const schoolEmail =
    cmsGeneral?.email?.trim() ||
    tenant.contact_email ||
    `info@${tenant.slug.toLowerCase()}.sl`;
  const emailDomain = schoolEmail.includes('@')
    ? schoolEmail.split('@')[1]
    : `${tenant.slug.toLowerCase()}.sl`;
  const admissionsEmail = `admissions@${emailDomain}`;
  const principalEmail = `principal@${emailDomain}`;
  const bursarEmail = `bursar@${emailDomain}`;
  const schoolAddress =
    cmsGeneral?.address?.trim() ||
    [tenant.address, tenant.city, tenant.country].filter(Boolean).join(', ') ||
    `12 Education Drive, ${schoolLocation}`;

  const homeHref = tenantPath(tenant.slug, '/');
  const admissionsHref = tenantPath(tenant.slug, '/admissions');

  // Inquiry Form State
  const [fullName, setFullName] = useState('');
  const [emailAddress, setEmailAddress] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [inquiryType, setInquiryType] =
    useState<(typeof INQUIRY_TYPES)[number]>('General Inquiry');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [referenceCode, setReferenceCode] = useState<string | null>(null);

  // Quick Questions FAQ Modal + Prospectus Download State
  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);
  const [prospectusDownloaded, setProspectusDownloaded] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFaqModalOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const campusLandmarks = useMemo(
    () => cmsContact?.landmarks ?? [],
    [cmsContact?.landmarks]
  );

  const faqs = useMemo(() => {
    if (cmsContact?.faqs && cmsContact.faqs.length > 0) {
      return cmsContact.faqs.map((f) => ({
        question: f.question,
        answer: f.answer,
      }));
    }
    return [
      {
        question: `What are the Admissions 2027 deadlines and entry requirements?`,
        answer: `Applications for the 2027 academic session open January 15, 2027, with Round 1 assessments on May 15, 2027. Applicants for Junior Secondary (JSS 1–3) require NPSE/Primary 6 records, while Senior Secondary (SSS 1–3) candidates require BECE/JSS 3 transcripts.`,
      },
      {
        question: `How can parents schedule a campus tour or meet the Principal?`,
        answer: `Campus tours operate Monday through Friday between 9:00 AM and 3:00 PM. Submit the inquiry form on this page with Inquiry Type "Admissions" or call our Admissions Office on ${schoolPhone} (Ext. 101).`,
      },
      {
        question: `Where do I pay tuition fees or ask about scholarships?`,
        answer: `Our Accounts & Bursary team handles tuition schedules, payment plans, and merit/need-based financial assistance. Email ${bursarEmail} or visit the Main Administrative Office during working hours.`,
      },
      {
        question: `How quickly does ${shortName} respond to online messages?`,
        answer: `Our administrative and admissions staff review every inquiry Monday to Friday and aim to respond within 24–48 business hours.`,
      },
    ];
  }, [schoolPhone, bursarEmail, shortName, cmsContact]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!consentChecked) {
      setSubmitError(
        `Please confirm consent so ${schoolName} can reply to your inquiry.`
      );
      return;
    }

    const topicWithSubject = subject.trim()
      ? `${inquiryType}: ${subject.trim()}`
      : inquiryType;

    setSubmitting(true);
    const res = await submitSchoolInquiry({
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      senderName: fullName,
      senderEmail: emailAddress,
      senderPhone: phoneNumber,
      topic: topicWithSubject,
      message,
    });
    setSubmitting(false);

    if (!res.success) {
      setSubmitError(res.error || 'Unable to submit your inquiry right now.');
      return;
    }

    setReferenceCode(res.referenceCode || 'MSG-2026');
    setMessage('');
    setSubject('');
  };

  const resetForm = () => {
    setReferenceCode(null);
    setSubmitError(null);
    setFullName('');
    setEmailAddress('');
    setPhoneNumber('');
    setSubject('');
    setMessage('');
    setConsentChecked(false);
  };

  const handleDownloadProspectus = () => {
    const content = [
      `${schoolName.toUpperCase()} — SCHOOL PROSPECTUS & CONTACT GUIDE`,
      `Campus Address: ${schoolAddress}`,
      `General Office: ${schoolPhone} | ${schoolEmail}`,
      `Admissions Desk: ${schoolPhone} (Ext. 101) | ${admissionsEmail}`,
      `Principal's Office: ${principalEmail}`,
      `Accounts & Bursary: ${bursarEmail}`,
      `Working Hours: Monday - Friday, 8:00 AM - 4:00 PM`,
      '',
      'ACADEMIC PATHWAYS',
      '- Junior Secondary School (JSS 1 - JSS 3): Core foundations in English, Mathematics, Integrated Science, Social Studies & ICT.',
      '- Senior Secondary School (SSS 1 - SSS 3): Sciences, Humanities & Arts, and Commercial / Economics streams leading to WASSCE.',
      '',
      'ADMISSIONS 2027 KEY DATES',
      '- Jan 15, 2027: Application Window Opens',
      '- Apr 30, 2027: First Round Application Deadline',
      '- May 15, 2027: Entrance Assessment',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${tenant.slug || 'school'}-prospectus.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setProspectusDownloaded(true);
  };

  const heroImage = safeCmsImageUrl(
    cmsContact?.heroImage,
    '/school-site/campus-grounds.jpg'
  );

  return (
    <SchoolSiteChrome
      tenant={tenant}
      calendarEvents={calendarEvents}
      websiteConfig={websiteConfig}
      activeNav="contact"
    >
      {() => (
        <>
          <main className="bg-white">
            {/* ── 1. Contact Us Hero Banner ───────────────────────────────── */}
            <section className="relative overflow-hidden bg-[#0A224E] min-h-[250px] sm:min-h-[300px] flex items-center">
              <img
                src={heroImage}
                alt={`${schoolName} campus entrance and students`}
                referrerPolicy="no-referrer"
                className="absolute right-0 top-0 h-full w-full lg:w-[74%] object-cover object-center"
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
                    {cmsContact?.heroKicker || 'Contact Us'}
                  </p>
                  <h1 className="font-school-serif mt-2 text-[28px] sm:text-[40px] lg:text-[48px] font-bold leading-[1.12] tracking-tight text-white [text-wrap:balance]">
                    {cmsContact?.heroTitle || 'Get in Touch with Us'}
                  </h1>
                  <p className="mt-3 max-w-lg text-[14.5px] sm:text-[16.5px] leading-relaxed text-slate-100/95">
                    {cmsContact?.heroSubtitle ||
                      'We welcome your inquiries, visits, and feedback. Our administrative team is here to assist you.'}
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
                    <span className="text-slate-200">Contact Us</span>
                  </nav>
                </div>
              </div>
            </section>

            {/* ── 2. Contact Info & Send Us an Inquiry Form ───────────────── */}
            <section className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-10 sm:pt-12 pb-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
                {/* Left Column: Contact Information Cards & Office Contacts */}
                <div className="lg:col-span-6">
                  <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                    Contact Information
                  </h2>
                  <p className="mt-1 text-[13.5px] text-slate-500">
                    Reach out directly through our offices
                  </p>

                  <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs flex items-start gap-3.5">
                      <MapPin className="h-5 w-5 text-[#0A224E] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h3 className="font-school-serif text-[14.5px] font-bold text-[#0A224E]">
                          Our Campus Address
                        </h3>
                        <p className="mt-1 text-[13px] font-medium text-slate-700 leading-snug">
                          {schoolAddress}
                        </p>
                        <p className="mt-1.5 text-[11.5px] text-slate-500">
                          Main Administrative Office, Campus Grounds
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs flex items-start gap-3.5">
                      <Phone className="h-5 w-5 text-[#0A224E] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h3 className="font-school-serif text-[14.5px] font-bold text-[#0A224E]">
                          Phone Numbers
                        </h3>
                        <a
                          href={`tel:${schoolPhone.replace(/\s+/g, '')}`}
                          className="mt-1 inline-block text-[13px] font-semibold text-[#0A224E] hover:text-[#D99B1C] transition-colors tabular-nums"
                        >
                          {schoolPhone}
                        </a>
                        <p className="mt-1 text-[11.5px] text-slate-500 tabular-nums">
                          Alternative: {schoolAltPhone}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          (Mon - Fri, 8:00 AM - 4:00 PM)
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs flex items-start gap-3.5">
                      <Mail className="h-5 w-5 text-[#0A224E] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h3 className="font-school-serif text-[14.5px] font-bold text-[#0A224E]">
                          Email Addresses
                        </h3>
                        <a
                          href={`mailto:${schoolEmail}`}
                          className="mt-1 block text-[13px] font-semibold text-[#0A224E] hover:text-[#D99B1C] transition-colors break-all"
                        >
                          {schoolEmail}
                        </a>
                        <p className="mt-1.5 text-[11.5px] text-slate-500 break-all">
                          Admissions:{' '}
                          <a
                            href={`mailto:${admissionsEmail}`}
                            className="font-medium text-slate-700 hover:underline"
                          >
                            {admissionsEmail}
                          </a>
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs flex items-start gap-3.5">
                      <Clock className="h-5 w-5 text-[#0A224E] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <h3 className="font-school-serif text-[14.5px] font-bold text-[#0A224E]">
                          School Working Hours
                        </h3>
                        <p className="mt-1 text-[13px] font-medium text-slate-700 tabular-nums">
                          {schoolWorkingHours}
                        </p>
                        <p className="mt-1 text-[11.5px] text-slate-500">
                          {schoolWorkingHoursNote}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Specific Office Contacts */}
                  <div className="mt-8">
                    <h2 className="font-school-serif text-[22px] sm:text-[24px] font-bold text-[#0A224E] leading-tight">
                      Specific Office Contacts
                    </h2>

                    {cmsContact?.officeContacts &&
                    cmsContact.officeContacts.length > 0 ? (
                      <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
                        {cmsContact.officeContacts.map((office) => (
                          <div key={office.id} className="py-3.5">
                            <h3 className="font-school-serif text-[15px] font-bold text-[#0A224E]">
                              {office.name}
                            </h3>
                            <p className="mt-1 text-[13px] text-slate-600 break-words">
                              {office.phone && (
                                <>
                                  <a
                                    href={`tel:${office.phone.replace(/[^\d+]/g, '')}`}
                                    className="font-medium text-slate-700 hover:text-[#0A224E] tabular-nums"
                                  >
                                    {office.phone}
                                  </a>
                                  {office.email && (
                                    <span className="text-slate-400 mx-1.5">
                                      |
                                    </span>
                                  )}
                                </>
                              )}
                              {office.email && (
                                <a
                                  href={`mailto:${office.email}`}
                                  className="font-medium text-[#0A224E] hover:underline break-all"
                                >
                                  {office.email}
                                </a>
                              )}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
                        <div className="py-3.5">
                          <h3 className="font-school-serif text-[15px] font-bold text-[#0A224E]">
                            Admissions Office
                          </h3>
                          <p className="mt-1 text-[13px] text-slate-600 break-words">
                            <a
                              href={`tel:${schoolPhone.replace(/\s+/g, '')}`}
                              className="font-medium text-slate-700 hover:text-[#0A224E] tabular-nums"
                            >
                              {schoolPhone} (Ext. 101)
                            </a>{' '}
                            <span className="text-slate-400 mx-1">|</span>{' '}
                            <a
                              href={`mailto:${admissionsEmail}`}
                              className="font-medium text-[#0A224E] hover:underline break-all"
                            >
                              {admissionsEmail}
                            </a>
                          </p>
                        </div>

                        <div className="py-3.5">
                          <h3 className="font-school-serif text-[15px] font-bold text-[#0A224E]">
                            Principal&apos;s Office
                          </h3>
                          <p className="mt-1 text-[13px]">
                            <a
                              href={`mailto:${principalEmail}`}
                              className="font-medium text-[#0A224E] hover:underline break-all"
                            >
                              {principalEmail}
                            </a>
                          </p>
                        </div>

                        <div className="py-3.5">
                          <h3 className="font-school-serif text-[15px] font-bold text-[#0A224E]">
                            Accounts &amp; Bursary
                          </h3>
                          <p className="mt-1 text-[13px]">
                            <a
                              href={`mailto:${bursarEmail}`}
                              className="font-medium text-[#0A224E] hover:underline break-all"
                            >
                              {bursarEmail}
                            </a>
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: Send Us an Inquiry Form Card */}
                <div
                  id="contact-inquiry-form"
                  className="lg:col-span-6 rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-7 shadow-xs"
                >
                  <h2 className="font-school-serif text-[24px] sm:text-[26px] font-bold text-[#0A224E] leading-tight">
                    Send Us an Inquiry
                  </h2>
                  <p className="mt-1 text-[13.5px] text-slate-500">
                    Fill out the form below and our team will respond within
                    24-48 hours.
                  </p>

                  {referenceCode ? (
                    <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center space-y-3">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                        <CheckCircle2 className="h-6 w-6" />
                      </div>
                      <h3 className="font-school-serif text-xl font-bold text-[#0A224E]">
                        Message Sent Successfully
                      </h3>
                      <p className="text-sm text-slate-600 max-w-md mx-auto">
                        Thank you for contacting {schoolName}. Our office team
                        will reply to{' '}
                        <span className="font-semibold">{emailAddress}</span>{' '}
                        shortly.
                      </p>
                      <p className="inline-block rounded-full bg-slate-100 border border-slate-200 px-4 py-1 text-xs font-bold text-[#0A224E] tabular-nums">
                        Reference: {referenceCode}
                      </p>
                      <div className="pt-3 flex justify-center">
                        <button
                          type="button"
                          onClick={resetForm}
                          className="min-h-[42px] rounded-full bg-[#0A224E] hover:bg-[#133470] px-5 py-2 text-xs font-bold text-white cursor-pointer"
                        >
                          Send Another Message
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                      {submitError && (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                          {submitError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="contact-full-name"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Your Full Name
                          </label>
                          <input
                            id="contact-full-name"
                            type="text"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="e.g. Aminata Kamara"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="contact-email-address"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Email Address
                          </label>
                          <input
                            id="contact-email-address"
                            type="email"
                            required
                            value={emailAddress}
                            onChange={(e) => setEmailAddress(e.target.value)}
                            placeholder="you@example.com"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="contact-phone-number"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Phone Number
                          </label>
                          <input
                            id="contact-phone-number"
                            type="tel"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="+232 76 000 000"
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="contact-inquiry-type"
                            className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                          >
                            Inquiry Type
                          </label>
                          <select
                            id="contact-inquiry-type"
                            value={inquiryType}
                            onChange={(e) =>
                              setInquiryType(
                                e.target
                                  .value as (typeof INQUIRY_TYPES)[number]
                              )
                            }
                            className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:border-[#0A224E] focus:outline-none"
                          >
                            {INQUIRY_TYPES.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="contact-subject"
                          className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                        >
                          Subject
                        </label>
                        <input
                          id="contact-subject"
                          type="text"
                          value={subject}
                          onChange={(e) => setSubject(e.target.value)}
                          placeholder="How can our office assist you?"
                          className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="contact-message"
                          className="block text-[12.5px] font-semibold text-[#0A224E] mb-1.5"
                        >
                          Your Message
                        </label>
                        <textarea
                          id="contact-message"
                          rows={4}
                          required
                          value={message}
                          onChange={(e) => setMessage(e.target.value)}
                          placeholder="Please share details regarding your question, visit request, or student grade level..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A224E] focus:outline-none"
                        />
                      </div>

                      <label className="flex items-start gap-2.5 py-1 text-[12.5px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentChecked}
                          onChange={(e) => setConsentChecked(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A224E] focus:ring-[#0A224E]"
                        />
                        <span>
                          I consent to having {schoolName} contact me regarding
                          my inquiry.
                        </span>
                      </label>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] disabled:opacity-55 px-6 py-3 text-[14px] font-bold text-[#0A224E] shadow-xs transition-colors cursor-pointer"
                      >
                        <Send className="h-4 w-4" />
                        <span>
                          {submitting ? 'Sending...' : 'Submit Message'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </section>

            {/* ── 3. Find Our Campus on the Map ───────────────────────────── */}
            <section
              id="campus-map"
              className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-2 pb-12 sm:pb-14"
            >
              <h2 className="font-school-serif text-[25px] sm:text-[28px] font-bold text-[#0A224E] leading-tight">
                Find Our Campus on the Map
              </h2>
              <p className="mt-1 text-[13.5px] text-slate-500">
                Located at {schoolAddress}
              </p>

              <CampusGoogleMap
                mapsApiKey={mapsApiKey}
                schoolName={schoolName}
                schoolAddress={schoolAddress}
                schoolCity={schoolCity}
                schoolCountry={schoolCountry}
                schoolPhone={schoolPhone}
                configuredLat={cmsContact?.mapLat}
                configuredLng={cmsContact?.mapLng}
                configuredZoom={cmsContact?.mapZoom ?? 15}
                mapAddressLabel={cmsContact?.mapAddressLabel}
                directionsText={cmsContact?.directionsText}
                landmarks={campusLandmarks}
              />
            </section>

            {/* ── 4. Have Quick Questions? Navy CTA Strip ─────────────────── */}
            <section className="bg-[#0A224E] text-white border-t border-white/10">
              <div className="w-full px-4 sm:px-8 lg:px-12 xl:px-16 2xl:px-20 py-8 sm:py-9">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div>
                    <h2 className="font-school-serif text-[23px] sm:text-[28px] font-bold text-white leading-tight">
                      {cmsContact?.faqTitle || 'Have Quick Questions?'}
                    </h2>
                    <p className="mt-1.5 text-[13.5px] sm:text-[14.5px] text-slate-200">
                      {cmsContact?.faqSubtitle ||
                        'Check our Admissions Guide or FAQ page for immediate answers to common questions.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:gap-3.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setFaqModalOpen(true)}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 sm:px-6 py-2.5 text-[13.5px] font-bold text-[#0A224E] shadow-sm transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Visit FAQ Page</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadProspectus}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-full border border-white/80 bg-[#0A224E]/60 hover:bg-white/10 px-5 sm:px-6 py-2.5 text-[13.5px] font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>
                        {prospectusDownloaded
                          ? 'Prospectus Downloaded'
                          : 'Download School Prospectus'}
                      </span>
                      <Download className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </main>

          {/* ── MODAL: School Admissions & General FAQ ─────────────────── */}
          {faqModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="faq-modal-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
              onClick={() => setFaqModalOpen(false)}
            >
              <div
                className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-[#1E293B] shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex shrink-0 items-center justify-between bg-[#0A224E] px-5 sm:px-6 py-4 text-white">
                  <div className="flex items-center gap-3 min-w-0 pr-3">
                    <HelpCircle className="h-5 w-5 shrink-0 text-[#F5B82E]" />
                    <div className="min-w-0">
                      <h3
                        id="faq-modal-title"
                        className="font-school-serif text-lg sm:text-xl font-bold truncate"
                      >
                        Frequently Asked Questions
                      </h3>
                      <p className="text-xs text-slate-300 truncate">
                        {schoolName} &bull; Admissions &amp; Parent Support
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close FAQ dialog"
                    onClick={() => setFaqModalOpen(false)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-3">
                  {faqs.map((item, idx) => {
                    const isOpen = openFaqIdx === idx;
                    return (
                      <div
                        key={item.question}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden"
                      >
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setOpenFaqIdx((prev) => (prev === idx ? -1 : idx))
                          }
                          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left font-school-serif text-[14.5px] font-bold text-[#0A224E] hover:bg-slate-100/80 cursor-pointer"
                        >
                          <span>{item.question}</span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="px-4 pb-4 text-xs sm:text-[13px] leading-relaxed text-slate-600">
                            {item.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <Link
                      href={admissionsHref}
                      onClick={() => setFaqModalOpen(false)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#F5B82E] hover:bg-[#E5A71E] px-5 py-2 text-xs font-bold text-[#0A224E]"
                    >
                      <span>View Admissions Guide</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => setFaqModalOpen(false)}
                      className="min-h-[40px] rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Close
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
