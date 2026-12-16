/**
 * VacancyDetailForm - Application form for job vacancies
 * Client component for handling form submission
 */

'use client';

import { useState } from 'react';
import type { JobVacancy } from '@/lib/types/vacancy';

interface VacancyDetailFormProps {
  vacancy: JobVacancy;
  onSubmit: (data: FormData) => Promise<void>;
  isSubmitting: boolean;
  submitResult: { success: boolean; message: string } | null;
}

export function VacancyDetailForm({ vacancy, onSubmit, isSubmitting, submitResult }: VacancyDetailFormProps) {
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [showSuccess, setShowSuccess] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await onSubmit(new FormData(e.currentTarget));
    if (submitResult?.success) {
      setShowSuccess(true);
      setFormData({});
      setTimeout(() => setShowSuccess(false), 5000);
    }
  };

  if (showSuccess) {
    return (
      <div className="bg-green-50 border border-green-200 rounded-lg p-6 text-center">
        <div className="text-green-600 text-4xl mb-2">✓</div>
        <h3 className="text-lg font-semibold text-green-800 mb-2">Application Submitted!</h3>
        <p className="text-green-700">{submitResult?.message}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Contact Information */}
      <div>
        <h3 className="text-lg font-semibold text-[hsl(var(--text-primary))] mb-4">Contact Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="first_name" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              First Name *
            </label>
            <input
              type="text"
              id="first_name"
              name="first_name"
              required
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
          <div>
            <label htmlFor="last_name" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              Last Name *
            </label>
            <input
              type="text"
              id="last_name"
              name="last_name"
              required
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="email" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              Email *
            </label>
            <input
              type="email"
              id="email"
              name="email"
              required
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="phone" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              Phone Number
            </label>
            <input
              type="tel"
              id="phone"
              name="phone"
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
        </div>
      </div>

      {/* Address Information */}
      <div>
        <h3 className="text-lg font-semibold text-[hsl(var(--text-primary))] mb-4">Address Information</h3>
        <div className="space-y-4">
          <div>
            <label htmlFor="address" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              Address *
            </label>
            <textarea
              id="address"
              name="address"
              rows={2}
              required
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="city" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
                City *
              </label>
              <input
                type="text"
                id="city"
                name="city"
                required
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
                style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
              />
            </div>
            <div>
              <label htmlFor="country" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
                Country *
              </label>
              <input
                type="text"
                id="country"
                name="country"
                defaultValue="Sierra Leone"
                required
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
                style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Employment Details */}
      <div>
        <h3 className="text-lg font-semibold text-[hsl(var(--text-primary))] mb-4">Employment Details</h3>
        <div className="space-y-4">
          <div>
            <label htmlFor="current_employer" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              Current Employer
            </label>
            <input
              type="text"
              id="current_employer"
              name="current_employer"
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
          <div>
            <label htmlFor="current_position" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              Current Position
            </label>
            <input
              type="text"
              id="current_position"
              name="current_position"
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="notice_period" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
                Notice Period
              </label>
              <input
                type="text"
                id="notice_period"
                name="notice_period"
                placeholder="e.g., 3 months"
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
                style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
              />
            </div>
            <div>
              <label htmlFor="expected_salary" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
                Expected Salary
              </label>
              <input
                type="text"
                id="expected_salary"
                name="expected_salary"
                placeholder="e.g., Le 2,000,000 monthly"
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
                style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Documents */}
      <div>
        <h3 className="text-lg font-semibold text-[hsl(var(--text-primary))] mb-4">Documents</h3>
        <div className="space-y-4">
          <div>
            <label htmlFor="resume_url" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              Resume / CV URL
            </label>
            <input
              type="url"
              id="resume_url"
              name="resume_url"
              placeholder="https://example.com/resume.pdf"
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
          <div>
            <label htmlFor="portfolio_url" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              Portfolio URL
            </label>
            <input
              type="url"
              id="portfolio_url"
              name="portfolio_url"
              placeholder="https://example.com/portfolio"
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
          <div>
            <label htmlFor="linkedin_url" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
              LinkedIn Profile URL
            </label>
            <input
              type="url"
              id="linkedin_url"
              name="linkedin_url"
              placeholder="https://linkedin.com/in/yourprofile"
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none"
              style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
            />
          </div>
        </div>
      </div>

      {/* Cover Letter */}
      <div>
        <label htmlFor="cover_letter" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
          Cover Letter
        </label>
        <textarea
          id="cover_letter"
          name="cover_letter"
          rows={6}
          placeholder="Tell us why you are interested in this position and how your experience aligns with the role..."
          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none resize-y"
          style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
        />
      </div>

      {/* Additional Information */}
      <div>
        <label htmlFor="metadata" className="block text-sm font-medium text-[hsl(var(--text-primary))] mb-1">
          Additional Information
        </label>
        <textarea
          id="metadata"
          name="metadata"
          rows={3}
          placeholder="Any additional information you'd like to share..."
          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-[hsl(var(--accent))] focus:outline-none resize-y"
          style={{ backgroundColor: 'hsl(var(--bg-secondary))', borderColor: 'hsl(var(--border))' }}
        />
      </div>

      {/* Submit Button */}
      <div className="pt-4">
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full md:w-auto inline-flex items-center justify-center px-6 py-3 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            backgroundColor: isSubmitting ? 'hsl(var(--text-tertiary))' : 'hsl(var(--accent))',
            color: 'white',
          }}
        >
          {isSubmitting ? (
            <>
              <svg className="animate-spin -ml-1 mr-2 h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Submitting Application...
            </>
          ) : (
            'Submit Application'
          )}
        </button>
      </div>

      {/* Submit Error */}
      {submitResult && !submitResult.success && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-center">
          <p className="text-red-700">{submitResult.message}</p>
        </div>
      )}
    </form>
  );
}