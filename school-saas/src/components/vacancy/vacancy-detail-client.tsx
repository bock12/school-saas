/**
 * VacancyDetailClient - Client component for vacancy detail page
 * Handles application form submission
 */

'use client';

import { useState } from 'react';
import { VacancyDetailForm } from './vacancy-detail-form';
import type { JobVacancy } from '@/lib/types/vacancy';

interface VacancyDetailClientProps {
  vacancy: JobVacancy;
}

export function VacancyDetailClient({ vacancy }: VacancyDetailClientProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleApplicationSubmit = async (data: FormData) => {
    setIsSubmitting(true);
    setSubmitResult(null);

    try {
      const response = await fetch(`/api/public/vacancies/${vacancy.slug}/apply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          first_name: data.get('first_name'),
          last_name: data.get('last_name'),
          email: data.get('email'),
          phone: data.get('phone'),
          address: data.get('address'),
          city: data.get('city'),
          country: data.get('country'),
          cover_letter: data.get('cover_letter'),
          resume_url: data.get('resume_url'),
          portfolio_url: data.get('portfolio_url'),
          linkedin_url: data.get('linkedin_url'),
          current_employer: data.get('current_employer'),
          current_position: data.get('current_position'),
          notice_period: data.get('notice_period'),
          expected_salary: data.get('expected_salary'),
          metadata: data.get('metadata'),
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to submit application');
      }

      setSubmitResult({ success: true, message: 'Application submitted successfully!' });
    } catch (error) {
      setSubmitResult({ success: false, message: error instanceof Error ? error.message : 'Failed to submit application' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[hsl(var(--bg-secondary))] py-12 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <header className="mb-12">
          <h1 className="text-3xl sm:text-4xl font-bold text-[hsl(var(--text-primary))] mb-4">
            {vacancy.title}
          </h1>
          <div className="flex flex-wrap items-center gap-4 text-sm text-[hsl(var(--text-secondary))]">
            {vacancy.department && (
              <span>{vacancy.department.name}</span>
            )}
            {vacancy.location && (
              <span>{vacancy.location}</span>
            )}
          </div>
        </header>

        {/* Description */}
        {vacancy.description && (
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-[hsl(var(--text-primary))] mb-4">Job Description</h2>
            <div
              className="prose prose-sm max-w-none"
              style={{ color: 'hsl(var(--text-secondary))' }}
              dangerouslySetInnerHTML={{ __html: vacancy.description }}
            />
          </section>
        )}

        {/* Application Form */}
        <section className="bg-[hsl(var(--bg-tertiary))] rounded-lg p-6" style={{ '--border': 'hsl(var(--border))' }}>
          <h2 className="text-2xl font-bold text-[hsl(var(--text-primary))] mb-6">Apply for this Position</h2>

          <VacancyDetailForm
            vacancy={vacancy}
            onSubmit={handleApplicationSubmit}
            isSubmitting={isSubmitting}
            submitResult={submitResult}
          />
        </section>
      </div>
    </div>
  );
}