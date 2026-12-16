/**
 * VacancyDetailClient - Public job vacancy detail view
 * Uses native UI patterns: glass-card, CSS variables, animate-fade-in
 */

'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { VacancyCard } from '@/components/vacancy/vacancy-card';
import type { JobVacancy } from '@/lib/types/vacancy';

interface VacancyDetailClientProps {
  vacancy: JobVacancy;
}

const TYPE_LABELS: Record<string, string> = {
  teaching: 'Teaching Position',
  non_teaching: 'Non-Teaching Position',
  leadership: 'Leadership Role',
  support: 'Support Staff',
};

const EMPLOYMENT_TYPES: Record<string, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
};

const SALARY_PERIODS: Record<string, string> = {
  monthly: 'per month',
  annually: 'per year',
  hourly: 'per hour',
};

export function VacancyDetailClient({ vacancy }: VacancyDetailClientProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'requirements' | 'apply'>('overview');
  const [showApplyModal, setShowApplyModal] = useState(false);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'Not specified';
    return new Date(dateString).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const salaryText = vacancy.salary_range_min || vacancy.salary_range_max
    ? `${vacancy.salary_range_min ? `Le${vacancy.salary_range_min.toLocaleString()}` : ''}${vacancy.salary_range_min && vacancy.salary_range_max ? ' - ' : ''}${vacancy.salary_range_max ? `Le${vacancy.salary_range_max.toLocaleString()}` : ''} ${vacancy.salary_period ? SALARY_PERIODS[vacancy.salary_period] || vacancy.salary_period : ''}`
    : 'Negotiable / Competitive';

  const tabs = [
    { id: 'overview', label: 'Overview', icon: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z' },
    { id: 'requirements', label: 'Requirements', icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' },
    { id: 'apply', label: 'Apply Now', icon: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z' },
  ];

  return (
    <div className="min-h-screen animate-fade-in" style={{ backgroundColor: 'hsl(var(--bg-secondary))' }}>
      {/* Hero Section */}
      <section className="relative overflow-hidden" style={{ backgroundColor: 'hsl(var(--bg-tertiary))' }}>
        <div className="absolute inset-0 bg-gradient-to-br from-transparent via-transparent to-black/20" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <div className="grid lg:grid-cols-3 gap-8 items-start">
            <div className="lg:col-span-2 space-y-6">
              {/* Type Badge */}
              <div className="inline-flex items-center gap-2">
                <span
                  className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium capitalize"
                  style={{
                    backgroundColor: `hsl(var(--${vacancy.type === 'teaching' ? 'emerald' : vacancy.type === 'leadership' ? 'amber' : vacancy.type === 'non_teaching' ? 'indigo' : 'slate'}-500) / 0.15)`,
                    color: `hsl(var(--${vacancy.type === 'teaching' ? 'emerald' : vacancy.type === 'leadership' ? 'amber' : vacancy.type === 'non_teaching' ? 'indigo' : 'slate'}-500))`,
                    border: `1px solid hsl(var(--${vacancy.type === 'teaching' ? 'emerald' : vacancy.type === 'leadership' ? 'amber' : vacancy.type === 'non_teaching' ? 'indigo' : 'slate'}-500) / 0.3)`,
                  }}
                >
                  {TYPE_LABELS[vacancy.type] || vacancy.type}
                </span>
                {vacancy.featured && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium" style={{ backgroundColor: 'hsl(var(--amber-500) / 0.15)', color: 'hsl(var(--amber-500))', border: '1px solid hsl(var(--amber-500) / 0.3)' }}>
                    ★ Featured
                  </span>
                )}
                {vacancy.is_remote && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium" style={{ backgroundColor: 'hsl(var(--indigo-500) / 0.15)', color: 'hsl(var(--indigo-500))', border: '1px solid hsl(var(--indigo-500) / 0.3)' }}>
                    Remote Friendly
                  </span>
                )}
              </div>

              {/* Title */}
              <h1 className="text-3xl sm:text-4xl font-bold leading-tight" style={{ color: 'hsl(var(--text-primary))' }}>
                {vacancy.title}
              </h1>

              {/* School & Location */}
              <div className="flex flex-wrap items-center gap-4 text-sm" style={{ color: 'hsl(var(--text-secondary))' }}>
                {vacancy.tenant && (
                  <Link
                    href={`/${vacancy.tenant.slug}`}
                    className="flex items-center gap-1 hover:underline"
                    style={{ color: 'hsl(var(--accent))' }}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>
                    {vacancy.tenant.name}
                  </Link>
                )}
                {vacancy.department && (
                  <span className="flex items-center gap-1">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/></svg>
                    {vacancy.department.name}
                  </span>
                )}
                {vacancy.location && (
                  <span className="flex items-center gap-1">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
                    {vacancy.location}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                  {EMPLOYMENT_TYPES[vacancy.employment_type || ''] || vacancy.employment_type || 'Not specified'}
                </span>
              </div>

              {/* Salary */}
              <div className="flex items-center gap-4 pt-4 border-t" style={{ borderColor: 'hsl(var(--border))' }}>
                <div className="flex items-center gap-2">
                  <svg className="w-6 h-6" style={{ color: 'hsl(var(--emerald-500))' }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                  <span className="text-lg font-semibold" style={{ color: 'hsl(var(--text-primary))' }}>{salaryText}</span>
                </div>
                {vacancy.application_deadline && (
                  <div className="flex items-center gap-2" style={{ color: 'hsl(var(--text-secondary))' }}>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                    <span>Apply by {formatDate(vacancy.application_deadline)}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Quick Apply Card */}
            <div className="lg:col-span-1">
              <div className="glass-card p-6 sticky top-24" style={{ '--border': 'hsl(var(--border))', '--bg-secondary': 'hsl(var(--bg-secondary))' }}>
                <h3 className="text-lg font-semibold mb-4" style={{ color: 'hsl(var(--text-primary))' }}>Quick Apply</h3>
                <p className="text-sm mb-4" style={{ color: 'hsl(var(--text-secondary))' }}>
                  Interested in this position? Submit your application online in minutes.
                </p>
                <button
                  onClick={() => setShowApplyModal(true)}
                  className="w-full px-4 py-3 rounded-lg text-sm font-medium transition-colors"
                  style={{
                    backgroundColor: 'hsl(var(--accent))',
                    color: 'white',
                  }}
                >
                  Apply Now
                </button>
                <p className="text-xs text-center mt-3" style={{ color: 'hsl(var(--text-tertiary))' }}>
                  By applying, you agree to our privacy policy and terms of use.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Content Tabs */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Tab Navigation */}
        <div className="glass-card" style={{ '--border': 'hsl(var(--border))' }}>
          <nav className="flex border-b" style={{ borderColor: 'hsl(var(--border))' }} role="tablist" aria-label="Job details">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={activeTab === tab.id}
                aria-controls={`panel-${tab.id}`}
                id={`tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id as 'requirements' | 'overview' | 'apply')}
                className={`flex items-center gap-2 px-6 py-4 text-sm font-medium transition-colors border-b-2 -mb-px ${
                  activeTab === tab.id
                    ? 'text-primary'
                    : 'text-tertiary hover:text-secondary'
                }`}
                style={{
                  color: activeTab === tab.id ? 'hsl(var(--text-primary))' : 'hsl(var(--text-tertiary))',
                  borderBottomColor: activeTab === tab.id ? 'hsl(var(--accent))' : 'transparent',
                }}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={tab.icon}/></svg>
                {tab.label}
              </button>
            ))}
          </nav>

          {/* Tab Panels */}
          <div className="p-6">
            {/* Overview Panel */}
            <div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" className={activeTab === 'overview' ? 'block' : 'hidden'}>
              <div className="prose max-w-none" style={{ color: 'hsl(var(--text-secondary))' }}>
                {vacancy.description && (
                  <div className="space-y-6">
                    <h3 className="text-xl font-semibold" style={{ color: 'hsl(var(--text-primary))' }}>About This Role</h3>
                    <div className="whitespace-pre-wrap">{vacancy.description}</div>
                  </div>
                )}
                {vacancy.responsibilities && (
                  <div className="space-y-6 pt-6 border-t" style={{ borderColor: 'hsl(var(--border))' }}>
                    <h3 className="text-xl font-semibold" style={{ color: 'hsl(var(--text-primary))' }}>Key Responsibilities</h3>
                    <div className="whitespace-pre-wrap">{vacancy.responsibilities}</div>
                  </div>
                )}
              </div>
            </div>

            {/* Requirements Panel */}
            <div role="tabpanel" id="panel-requirements" aria-labelledby="tab-requirements" className={activeTab === 'requirements' ? 'block' : 'hidden'}>
              <div className="space-y-6" style={{ color: 'hsl(var(--text-secondary))' }}>
                {vacancy.qualifications && (
                  <div>
                    <h3 className="text-xl font-semibold mb-3" style={{ color: 'hsl(var(--text-primary))' }}>Qualifications</h3>
                    <div className="whitespace-pre-wrap">{vacancy.qualifications}</div>
                  </div>
                )}
                {vacancy.requirements && (
                  <div>
                    <h3 className="text-xl font-semibold mb-3" style={{ color: 'hsl(var(--text-primary))' }}>Requirements</h3>
                    <div className="whitespace-pre-wrap">{vacancy.requirements}</div>
                  </div>
                )}
                {vacancy.experience_required && (
                  <div>
                    <h3 className="text-xl font-semibold mb-3" style={{ color: 'hsl(var(--text-primary))' }}>Experience Required</h3>
                    <div className="whitespace-pre-wrap">{vacancy.experience_required}</div>
                  </div>
                )}
                {(!vacancy.qualifications && !vacancy.requirements && !vacancy.experience_required) && (
                  <p className="text-center py-8" style={{ color: 'hsl(var(--text-tertiary))' }}>
                    No specific requirements listed. Please refer to the overview for details.
                  </p>
                )}
              </div>
            </div>

            {/* Apply Panel */}
            <div role="tabpanel" id="panel-apply" aria-labelledby="tab-apply" className={activeTab === 'apply' ? 'block' : 'hidden'}>
              <div className="max-w-2xl mx-auto">
                <div className="glass-card p-6" style={{ '--border': 'hsl(var(--border))' }}>
                  <h3 className="text-xl font-semibold mb-2" style={{ color: 'hsl(var(--text-primary))' }}>Submit Your Application</h3>
                  <p className="mb-6" style={{ color: 'hsl(var(--text-secondary))' }}>
                    Fill out the form below to apply for this position. You'll need your CV/resume ready to upload.
                  </p>
                  <button
                    onClick={() => setShowApplyModal(true)}
                    className="w-full px-6 py-3 rounded-lg text-base font-medium transition-colors"
                    style={{
                      backgroundColor: 'hsl(var(--accent))',
                      color: 'white',
                    }}
                  >
                    Start Application
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Similar Vacancies */}
        {vacancy.tenant && (
          <section className="mt-16" aria-labelledby="similar-vacancies-heading">
            <h2 id="similar-vacancies-heading" className="text-2xl font-bold mb-6" style={{ color: 'hsl(var(--text-primary))' }}>
              Other Opportunities at {vacancy.tenant.name}
            </h2>
            <SchoolVacanciesTenant tenantSlug={vacancy.tenant.slug} currentVacancyId={vacancy.id} />
          </section>
        )}
      </section>

      {/* Apply Modal */}
      {showApplyModal && (
        <ApplyModal
          vacancy={vacancy}
          onClose={() => setShowApplyModal(false)}
        />
      )}

      {/* Footer */}
      <footer className="border-t mt-16 py-8" style={{ borderColor: 'hsl(var(--border))' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-sm" style={{ color: 'hsl(var(--text-tertiary))' }}>
          <p>This job is posted on SchoolSaas - The School Management Platform</p>
        </div>
      </footer>
    </div>
  );
}

/**
 * SchoolVacanciesTenant - Fetches and displays other vacancies from same school
 */
function SchoolVacanciesTenant({ tenantSlug, currentVacancyId }: { tenantSlug: string; currentVacancyId: string }) {
  const [vacancies, setVacancies] = useState<JobVacancy[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/public/vacancies?tenant=${tenantSlug}&limit=4`)
      .then(res => res.json())
      .then(data => {
        const filtered = (data.vacancies || []).filter((v: JobVacancy) => v.id !== currentVacancyId);
        setVacancies(filtered.slice(0, 3));
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [tenantSlug, currentVacancyId]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-busy="true">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="glass-card p-6 animate-pulse" style={{ '--border': 'hsl(var(--border))' }}>
            <div className="h-4 bg-gray-200 rounded w-3/4 mb-4" style={{ backgroundColor: 'hsl(var(--bg-tertiary))' }} />
            <div className="h-4 bg-gray-200 rounded w-1/2" style={{ backgroundColor: 'hsl(var(--bg-tertiary))' }} />
          </div>
        ))}
      </div>
    );
  }

  if (vacancies.length === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {vacancies.map((vacancy) => (
        <VacancyCard key={vacancy.id} vacancy={vacancy} variant="default" showTenant={false} />
      ))}
    </div>
  );
}

/**
 * ApplyModal - Application form modal
 */
function ApplyModal({ vacancy, onClose }: { vacancy: JobVacancy; onClose: () => void }) {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    country: 'Sierra Leone',
    cover_letter: '',
    resume_url: '',
    portfolio_url: '',
    linkedin_url: '',
    current_employer: '',
    current_position: '',
    notice_period: '',
    expected_salary: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  const validateStep = (stepNum: number) => {
    const newErrors: Record<string, string> = {};

    if (stepNum === 1) {
      if (!formData.first_name.trim()) newErrors.first_name = 'First name is required';
      if (!formData.last_name.trim()) newErrors.last_name = 'Last name is required';
      if (!formData.email.trim()) newErrors.email = 'Email is required';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) newErrors.email = 'Invalid email format';
      if (!formData.phone.trim()) newErrors.phone = 'Phone number is required';
    }

    if (stepNum === 2) {
      if (!formData.cover_letter.trim()) newErrors.cover_letter = 'Cover letter is required';
      if (!formData.resume_url.trim()) newErrors.resume_url = 'Resume/CV link is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep(2)) return;

    setSubmitting(true);

    try {
      const response = await fetch(`/api/public/vacancies/${vacancy.slug}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          expected_salary: formData.expected_salary ? parseFloat(formData.expected_salary) : undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to submit application');
      }

      setSuccess(true);
      setTimeout(() => {
        onClose();
        setSuccess(false);
        setFormData({
          first_name: '', last_name: '', email: '', phone: '', address: '', city: '',
          country: 'Sierra Leone', cover_letter: '', resume_url: '', portfolio_url: '',
          linkedin_url: '', current_employer: '', current_position: '', notice_period: '',
          expected_salary: '',
        });
        setStep(1);
      }, 3000);
    } catch (error) {
      setErrors({ submit: error instanceof Error ? error.message : 'Failed to submit application' });
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="glass-card p-8 max-w-md w-full text-center" style={{ '--border': 'hsl(var(--border))' }} onClick={e => e.stopPropagation()}>
          <div className="w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center" style={{ backgroundColor: 'hsl(var(--emerald-500) / 0.15)' }}>
            <svg className="w-8 h-8" style={{ color: 'hsl(var(--emerald-500))' }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg>
          </div>
          <h3 id="modal-title" className="text-xl font-semibold mb-2" style={{ color: 'hsl(var(--text-primary))' }}>Application Submitted!</h3>
          <p style={{ color: 'hsl(var(--text-secondary))' }}>Thank you for applying to {vacancy.title}. We'll review your application and get back to you soon.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="glass-card max-w-2xl w-full max-h-[90vh] overflow-y-auto" style={{ '--border': 'hsl(var(--border))' }} onClick={e => e.stopPropagation()}>
        <div className="p-6 border-b" style={{ borderColor: 'hsl(var(--border))' }}>
          <div className="flex items-center justify-between">
            <h3 id="modal-title" className="text-lg font-semibold" style={{ color: 'hsl(var(--text-primary))' }}>
              Apply for {vacancy.title}
            </h3>
            <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100" style={{ backgroundColor: 'hsl(var(--bg-tertiary))', color: 'hsl(var(--text-secondary))' }}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Progress Indicator */}
          <div className="flex items-center justify-between mb-6">
            {['Personal Info', 'Application Details'].map((label, i) => (
              <div key={label} className="flex items-center">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                    step > i + 1 ? 'bg-emerald-500 text-white' : step === i + 1 ? 'bg-accent text-white' : 'bg-gray-200 text-gray-500'
                  }`}
                  style={{
                    backgroundColor: step > i + 1 ? 'hsl(var(--emerald-500))' : step === i + 1 ? 'hsl(var(--accent))' : 'hsl(var(--bg-tertiary))',
                    color: step > i + 1 || step === i + 1 ? 'white' : 'hsl(var(--text-tertiary))',
                  }}
                >
                  {step > i + 1 ? <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg> : i + 1}
                </div>
                {i < 1 && <div className="w-16 h-0.5 mx-2" style={{ backgroundColor: step > 1 ? 'hsl(var(--emerald-500))' : 'hsl(var(--border))' }} />}
                <span className="text-xs hidden sm:block" style={{ color: step === i + 1 ? 'hsl(var(--text-primary))' : 'hsl(var(--text-tertiary))' }}>{label}</span>
              </div>
            ))}
          </div>

          {/* Step 1: Personal Info */}
          {step === 1 && (
            <div className="space-y-4">
              <h4 className="font-medium" style={{ color: 'hsl(var(--text-primary))' }}>Personal Information</h4>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>First Name *</label>
                  <input
                    type="text"
                    value={formData.first_name}
                    onChange={e => setFormData({ ...formData, first_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: errors.first_name ? 'hsl(var(--rose-500))' : 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="John"
                  />
                  {errors.first_name && <p className="text-xs mt-1" style={{ color: 'hsl(var(--rose-500))' }}>{errors.first_name}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Last Name *</label>
                  <input
                    type="text"
                    value={formData.last_name}
                    onChange={e => setFormData({ ...formData, last_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: errors.last_name ? 'hsl(var(--rose-500))' : 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="Doe"
                  />
                  {errors.last_name && <p className="text-xs mt-1" style={{ color: 'hsl(var(--rose-500))' }}>{errors.last_name}</p>}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Email *</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                  style={{ borderColor: errors.email ? 'hsl(var(--rose-500))' : 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                  placeholder="john.doe@example.com"
                />
                {errors.email && <p className="text-xs mt-1" style={{ color: 'hsl(var(--rose-500))' }}>{errors.email}</p>}
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Phone *</label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: errors.phone ? 'hsl(var(--rose-500))' : 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="+232 XX XXX XXXX"
                  />
                  {errors.phone && <p className="text-xs mt-1" style={{ color: 'hsl(var(--rose-500))' }}>{errors.phone}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Country</label>
                  <select
                    value={formData.country}
                    onChange={e => setFormData({ ...formData, country: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                  >
                    <option value="Sierra Leone">Sierra Leone</option>
                    <option value="Nigeria">Nigeria</option>
                    <option value="Ghana">Ghana</option>
                    <option value="Liberia">Liberia</option>
                    <option value="Gambia">Gambia</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>City</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={e => setFormData({ ...formData, city: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="Freetown"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Address</label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={e => setFormData({ ...formData, address: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="123 Main Street"
                  />
                </div>
              </div>
              <div className="flex justify-end pt-4">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={!validateStep(1)}
                  className="px-6 py-2 rounded-lg font-medium transition-colors"
                  style={{
                    backgroundColor: 'hsl(var(--accent))',
                    color: 'white',
                  }}
                >
                  Next: Application Details →
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Application Details */}
          {step === 2 && (
            <div className="space-y-4">
              <h4 className="font-medium" style={{ color: 'hsl(var(--text-primary))' }}>Application Details</h4>
              <div>
                <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Cover Letter *</label>
                <textarea
                  value={formData.cover_letter}
                  onChange={e => setFormData({ ...formData, cover_letter: e.target.value })}
                  rows={6}
                  className="w-full px-3 py-2 rounded-lg border bg-white text-sm resize-y"
                  style={{ borderColor: errors.cover_letter ? 'hsl(var(--rose-500))' : 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                  placeholder="Tell us why you're interested in this role and what makes you a great fit..."
                />
                {errors.cover_letter && <p className="text-xs mt-1" style={{ color: 'hsl(var(--rose-500))' }}>{errors.cover_letter}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Resume/CV Link * (Google Drive, Dropbox, etc.)</label>
                <input
                  type="url"
                  value={formData.resume_url}
                  onChange={e => setFormData({ ...formData, resume_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                  style={{ borderColor: errors.resume_url ? 'hsl(var(--rose-500))' : 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                  placeholder="https://drive.google.com/..."
                />
                {errors.resume_url && <p className="text-xs mt-1" style={{ color: 'hsl(var(--rose-500))' }}>{errors.resume_url}</p>}
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Portfolio Link</label>
                  <input
                    type="url"
                    value={formData.portfolio_url}
                    onChange={e => setFormData({ ...formData, portfolio_url: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="https://portfolio.example.com"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>LinkedIn Profile</label>
                  <input
                    type="url"
                    value={formData.linkedin_url}
                    onChange={e => setFormData({ ...formData, linkedin_url: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="https://linkedin.com/in/..."
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Current Employer</label>
                  <input
                    type="text"
                    value={formData.current_employer}
                    onChange={e => setFormData({ ...formData, current_employer: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="Current Company"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Current Position</label>
                  <input
                    type="text"
                    value={formData.current_position}
                    onChange={e => setFormData({ ...formData, current_position: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="Current Job Title"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Notice Period</label>
                  <input
                    type="text"
                    value={formData.notice_period}
                    onChange={e => setFormData({ ...formData, notice_period: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="e.g., 1 month, 30 days"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1" style={{ color: 'hsl(var(--text-secondary))' }}>Expected Salary (Leones)</label>
                  <input
                    type="number"
                    value={formData.expected_salary}
                    onChange={e => setFormData({ ...formData, expected_salary: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border bg-white text-sm"
                    style={{ borderColor: 'hsl(var(--border))', backgroundColor: 'hsl(var(--bg-secondary))', color: 'hsl(var(--text-primary))' }}
                    placeholder="5000000"
                  />
                </div>
              </div>

              {errors.submit && (
                <div className="p-3 rounded-lg text-sm" style={{ backgroundColor: 'hsl(var(--rose-500) / 0.1)', color: 'hsl(var(--rose-500))', border: '1px solid hsl(var(--rose-500) / 0.3)' }}>
                  {errors.submit}
                </div>
              )}

              <div className="flex justify-between pt-4">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-6 py-2 rounded-lg font-medium transition-colors"
                  style={{
                    backgroundColor: 'hsl(var(--bg-tertiary))',
                    color: 'hsl(var(--text-primary))',
                    border: '1px solid hsl(var(--border))',
                  }}
                >
                  ← Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2 rounded-lg font-medium transition-colors"
                  style={{
                    backgroundColor: 'hsl(var(--accent))',
                    color: 'white',
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  {submitting ? 'Submitting...' : 'Submit Application'}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
