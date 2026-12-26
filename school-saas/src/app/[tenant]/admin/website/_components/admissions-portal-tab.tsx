'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  SchoolAdmissionsCmsConfig,
  SchoolApplicantSummary,
  SchoolInquiryRecord,
  WebsiteCmsTab,
} from '@/lib/types/school-website-cms';
import {
  CmsKpiCard,
  cmsCardClass,
  cmsDangerBtnClass,
  cmsOutlineBtnClass,
  cmsPrimaryBtnClass,
  cmsSecondaryBtnClass,
  cmsSelectClass,
} from './cms-ui-primitives';

interface AdmissionsPortalTabProps {
  tenantSlug: string;
  inquiries: SchoolInquiryRecord[];
  applicants: SchoolApplicantSummary[];
  admissionsConfig: SchoolAdmissionsCmsConfig;
  loading: boolean;
  globalSearch: string;
  onRefreshInquiries: () => void;
  onUpdateInquiryStatus: (id: string, status: SchoolInquiryRecord['status']) => Promise<void>;
  onDeleteInquiry: (id: string) => Promise<void>;
  onOpenSettings: (tab: WebsiteCmsTab) => void;
}

type PortalSubTab = 'inquiries' | 'applications' | 'exams' | 'offers' | 'tuition';

export function AdmissionsPortalTab({
  tenantSlug,
  inquiries,
  applicants,
  admissionsConfig,
  loading,
  globalSearch,
  onRefreshInquiries,
  onUpdateInquiryStatus,
  onDeleteInquiry,
  onOpenSettings,
}: AdmissionsPortalTabProps) {
  const [subTab, setSubTab] = useState<PortalSubTab>('inquiries');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [activeInquiry, setActiveInquiry] = useState<SchoolInquiryRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const stats = useMemo(() => {
    const newInq = inquiries.filter((i) => i.status === 'new').length;
    const jssCount = applicants.filter((a) => /jss|junior/i.test(a.target_grade)).length;
    const sssCount = applicants.filter((a) => /sss|senior/i.test(a.target_grade)).length;
    const underReview = applicants.filter((a) =>
      /review|application|pending/i.test(a.stage)
    ).length;
    const examRegistered = applicants.filter(
      (a) => a.assessment_score != null || /exam|assessment|test/i.test(a.stage)
    ).length;
    const offers = applicants.filter((a) =>
      /offer|accept|admit|enroll/i.test(a.stage)
    ).length;
    return { newInq, jssCount, sssCount, underReview, examRegistered, offers };
  }, [inquiries, applicants]);

  const effectiveSearch = (search || globalSearch).trim().toLowerCase();

  const filteredInquiries = useMemo(() => {
    return inquiries.filter((inq) => {
      if (statusFilter !== 'all' && inq.status !== statusFilter) return false;
      if (
        effectiveSearch &&
        !`${inq.sender_name} ${inq.sender_email} ${inq.topic} ${inq.reference_code} ${inq.message}`
          .toLowerCase()
          .includes(effectiveSearch)
      ) {
        return false;
      }
      return true;
    });
  }, [inquiries, statusFilter, effectiveSearch]);

  const filteredApplicants = useMemo(() => {
    return applicants.filter((app) => {
      if (
        subTab === 'exams' &&
        app.assessment_score == null &&
        !/exam|assessment|test/i.test(app.stage)
      ) {
        return false;
      }
      if (
        subTab === 'offers' &&
        !/offer|accept|admit|enroll/i.test(app.stage)
      ) {
        return false;
      }
      if (levelFilter === 'jss' && !/jss|junior/i.test(app.target_grade)) return false;
      if (levelFilter === 'sss' && !/sss|senior/i.test(app.target_grade)) return false;
      if (statusFilter !== 'all' && app.stage.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (
        effectiveSearch &&
        !`${app.first_name} ${app.last_name} ${app.parent_name} ${app.parent_email} ${app.target_grade} ${app.id}`
          .toLowerCase()
          .includes(effectiveSearch)
      ) {
        return false;
      }
      return true;
    });
  }, [applicants, subTab, levelFilter, statusFilter, effectiveSearch]);

  const activeListLength =
    subTab === 'inquiries' ? filteredInquiries.length : filteredApplicants.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / pageSize));
  const currentPage = Math.min(page, totalPages);

  const pagedInquiries = filteredInquiries.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  const pagedApplicants = filteredApplicants.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const handleExportCsv = () => {
    if (subTab === 'inquiries') {
      const headers = ['Reference', 'Name', 'Email', 'Phone', 'Topic', 'Status', 'Created'];
      const rows = filteredInquiries.map((i) => [
        i.reference_code,
        i.sender_name,
        i.sender_email,
        i.sender_phone ?? '',
        i.topic,
        i.status,
        i.created_at,
      ]);
      downloadCsv(`${tenantSlug}-inquiries.csv`, headers, rows);
      return;
    }
    const headers = ['Student', 'Target Grade', 'Parent', 'Email', 'Phone', 'Stage', 'City'];
    const rows = filteredApplicants.map((a) => [
      `${a.first_name} ${a.last_name}`,
      a.target_grade,
      a.parent_name,
      a.parent_email,
      a.parent_phone,
      a.stage,
      a.city,
    ]);
    downloadCsv(`${tenantSlug}-applicants.csv`, headers, rows);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[hsl(var(--text-primary))]">
            Admissions Portal
          </h2>
          <p className="text-sm text-[hsl(var(--text-secondary))]">
            Manage website inquiries, entrance exam registrations, applications, and enrollment workflows.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
          <Link
            href={`/${tenantSlug}/admin/students/admissions`}
            className={`${cmsPrimaryBtnClass} flex-1 sm:flex-initial`}
          >
            <Plus className="w-3.5 h-3.5" />
            New Application
          </Link>
          <button
            type="button"
            onClick={handleExportCsv}
            className={`${cmsSecondaryBtnClass} flex-1 sm:flex-initial`}
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => onOpenSettings('admissions')}
            className={`${cmsOutlineBtnClass} w-full sm:w-auto`}
          >
            Admissions Page Settings
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <CmsKpiCard
          icon={MessageSquare}
          label="Total Inquiries"
          value={inquiries.length}
          subtext={`${stats.newInq} awaiting review`}
          accent={stats.newInq > 0 ? 'emerald' : 'default'}
        />
        <CmsKpiCard
          icon={FileText}
          label="Submitted Applications"
          value={applicants.length}
          subtext={`${stats.jssCount} JSS · ${stats.sssCount} SSS`}
        />
        <CmsKpiCard
          icon={Clock}
          label="Under Review"
          value={stats.underReview}
          subtext="Pending evaluation"
        />
        <CmsKpiCard
          icon={CheckCircle2}
          label="Exam Registered"
          value={`${stats.examRegistered} Candidates`}
          subtext={admissionsConfig.importantDates[2]?.date || 'Assessment stage'}
        />
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-5 sm:gap-6 border-b border-[hsl(var(--border))] overflow-x-auto">
        {(
          [
            { id: 'inquiries', label: `Online Inquiries (${inquiries.length})` },
            { id: 'applications', label: `Full Applications (${applicants.length})` },
            { id: 'exams', label: `Entrance Exams (${stats.examRegistered})` },
            { id: 'offers', label: `Offers & Enrollments (${stats.offers})` },
            { id: 'tuition', label: 'Tuition & Bursary' },
          ] as Array<{ id: PortalSubTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setStatusFilter('all');
              setPage(1);
            }}
            className={`pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === tab.id
                ? 'border-[hsl(var(--accent))] text-[hsl(var(--text-primary))]'
                : 'border-transparent text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab !== 'tuition' ? (
        <>
          {/* Filter Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
              {subTab !== 'inquiries' && (
                <select
                  value={levelFilter}
                  onChange={(e) => {
                    setLevelFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Target level filter"
                  className={cmsSelectClass}
                >
                  <option value="all">Target Level: All</option>
                  <option value="jss">JSS 1–3</option>
                  <option value="sss">SSS 1–3</option>
                </select>
              )}
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Status filter"
                className={cmsSelectClass}
              >
                <option value="all">Status: All</option>
                {subTab === 'inquiries' ? (
                  <>
                    <option value="new">New Inquiry</option>
                    <option value="in_review">In Review</option>
                    <option value="resolved">Resolved</option>
                  </>
                ) : (
                  <>
                    <option value="Application">Application</option>
                    <option value="Review">Review</option>
                    <option value="Exam">Exam</option>
                    <option value="Offer">Offer</option>
                    <option value="Enrolled">Enrolled</option>
                  </>
                )}
              </select>
              {subTab === 'inquiries' && (
                <button
                  type="button"
                  onClick={onRefreshInquiries}
                  disabled={loading}
                  className={`${cmsOutlineBtnClass} w-full sm:w-auto`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              )}
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by student, parent, or ref..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary))] text-xs text-[hsl(var(--text-primary))] placeholder:text-[hsl(var(--text-tertiary))] focus:outline-none focus:border-[hsl(var(--accent))]"
              />
            </div>
          </div>

          {/* Data Table */}
          <div className={`${cmsCardClass} overflow-hidden`}>
            <div className="overflow-x-auto">
              {subTab === 'inquiries' ? (
                <table className="w-full min-w-[740px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.55)] text-[11px] font-semibold text-[hsl(var(--text-secondary))]">
                      <th className="py-3 px-4 sm:px-5">Ref ID &amp; Sender</th>
                      <th className="py-3 px-4">Topic</th>
                      <th className="py-3 px-4">Contact Info</th>
                      <th className="py-3 px-4">Submission Date</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 sm:px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[hsl(var(--border))] text-xs">
                    {pagedInquiries.map((inq) => (
                      <tr
                        key={inq.id}
                        className="hover:bg-[hsl(var(--bg-tertiary)/0.45)] transition-colors"
                      >
                        <td className="py-3.5 px-4 sm:px-5">
                          <p className="text-[11px] font-mono text-[hsl(var(--text-tertiary))]">
                            {inq.reference_code || inq.id.slice(0, 8)}
                          </p>
                          <p className="font-semibold text-[hsl(var(--text-primary))]">
                            {inq.sender_name}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-[hsl(var(--text-secondary))]">
                          {inq.topic}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="text-[hsl(var(--text-primary))]">{inq.sender_email}</p>
                          {inq.sender_phone && (
                            <p className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                              {inq.sender_phone}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                          {new Date(inq.created_at).toLocaleDateString('en-US', {
                            month: 'short',
                            day: '2-digit',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              inq.status === 'new'
                                ? 'text-[hsl(var(--accent))]'
                                : inq.status === 'in_review'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {inq.status === 'new'
                              ? 'New Inquiry'
                              : inq.status === 'in_review'
                              ? 'In Review'
                              : 'Resolved'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 sm:px-5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setActiveInquiry(inq)}
                              className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-semibold text-[hsl(var(--text-primary))] cursor-pointer transition-colors"
                            >
                              Review
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateInquiryStatus(
                                  inq.id,
                                  inq.status === 'resolved' ? 'in_review' : 'resolved'
                                )
                              }
                              className="px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-medium text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] cursor-pointer transition-colors"
                            >
                              {inq.status === 'resolved' ? 'Reopen' : 'Resolve'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteInquiry(inq.id)}
                              aria-label={`Delete inquiry from ${inq.sender_name}`}
                              className="p-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {pagedInquiries.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-12 text-center text-xs text-[hsl(var(--text-tertiary))]"
                        >
                          No website inquiries yet. Messages submitted on your Contact page will appear here automatically.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[820px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.55)] text-[11px] font-semibold text-[hsl(var(--text-secondary))]">
                      <th className="py-3 px-4 sm:px-5">Ref ID &amp; Student Name</th>
                      <th className="py-3 px-4">Parent / Guardian</th>
                      <th className="py-3 px-4">Target Grade</th>
                      <th className="py-3 px-4">Contact Info</th>
                      <th className="py-3 px-4">Submitted</th>
                      <th className="py-3 px-4">Stage</th>
                      <th className="py-3 px-4 sm:px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[hsl(var(--border))] text-xs">
                    {pagedApplicants.map((app) => (
                      <tr
                        key={app.id}
                        className="hover:bg-[hsl(var(--bg-tertiary)/0.45)] transition-colors"
                      >
                        <td className="py-3.5 px-4 sm:px-5">
                          <p className="text-[11px] font-mono text-[hsl(var(--text-tertiary))]">
                            #{app.id.slice(0, 8).toUpperCase()}
                          </p>
                          <p className="font-semibold text-[hsl(var(--text-primary))]">
                            {app.first_name} {app.last_name}
                          </p>
                          {app.city && (
                            <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                              {app.city}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-[hsl(var(--text-primary))]">
                            {app.parent_name}
                          </p>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                            {app.parent_relation}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-[hsl(var(--text-secondary))] font-medium">
                          {app.target_grade}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="text-[hsl(var(--text-primary))]">{app.parent_email}</p>
                          <p className="text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                            {app.parent_phone}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-[hsl(var(--text-secondary))] tabular-nums whitespace-nowrap">
                          {new Date(app.created_at).toLocaleDateString('en-US', {
                            month: 'short',
                            day: '2-digit',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap font-semibold text-[hsl(var(--text-primary))]">
                          {app.stage}
                        </td>
                        <td className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">
                          <Link
                            href={`/${tenantSlug}/admin/students/applications`}
                            className="inline-flex items-center px-2.5 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] hover:bg-[hsl(var(--bg-tertiary))] text-[11px] font-semibold text-[hsl(var(--text-primary))] transition-colors"
                          >
                            Review
                          </Link>
                        </td>
                      </tr>
                    ))}
                    {pagedApplicants.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-12 text-center text-xs text-[hsl(var(--text-tertiary))]"
                        >
                          No applicant records found in this view.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-[hsl(var(--border))] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[hsl(var(--text-secondary))]">
              <span className="tabular-nums">
                Showing {activeListLength === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{' '}
                {Math.min(currentPage * pageSize, activeListLength)} of {activeListLength} records
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-40 cursor-pointer transition-colors"
                >
                  Previous
                </button>
                <span className="px-2.5 py-1.5 rounded-md bg-[hsl(var(--accent))] text-white font-semibold tabular-nums">
                  {currentPage}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] disabled:opacity-40 cursor-pointer transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {admissionsConfig.tuitionCards.map((card) => (
            <div key={card.id} className={`${cmsCardClass} p-5 space-y-2`}>
              <h3 className="text-sm font-bold text-[hsl(var(--text-primary))]">{card.title}</h3>
              <p className="text-xs text-[hsl(var(--text-secondary))] leading-relaxed">
                {card.description}
              </p>
            </div>
          ))}
          <div className="md:col-span-3 flex flex-col sm:flex-row justify-end gap-2">
            <Link
              href={`/${tenantSlug}/admin/bursary`}
              className={`${cmsOutlineBtnClass} w-full sm:w-auto`}
            >
              Open Bursary &amp; Finance
            </Link>
            <button
              type="button"
              onClick={() => onOpenSettings('admissions')}
              className={`${cmsPrimaryBtnClass} w-full sm:w-auto`}
            >
              Edit Tuition Cards
            </button>
          </div>
        </div>
      )}

      {/* Inquiry Detail Modal */}
      {activeInquiry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inquiry details"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] shadow-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[hsl(var(--border))] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[hsl(var(--text-primary))] truncate">
                  {activeInquiry.sender_name}
                </h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))] truncate">
                  {activeInquiry.topic} · Ref {activeInquiry.reference_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveInquiry(null)}
                aria-label="Close inquiry"
                className="p-1.5 rounded-lg text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[hsl(var(--bg-tertiary)/0.6)] rounded-lg p-3.5 border border-[hsl(var(--border))]">
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block mb-0.5">Email</span>
                  <span className="font-semibold text-[hsl(var(--text-primary))] break-all">
                    {activeInquiry.sender_email}
                  </span>
                </div>
                <div>
                  <span className="text-[hsl(var(--text-tertiary))] block mb-0.5">Phone</span>
                  <span className="font-semibold text-[hsl(var(--text-primary))] tabular-nums">
                    {activeInquiry.sender_phone || 'Not provided'}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-[hsl(var(--text-secondary))] font-semibold block mb-1.5">
                  Message
                </span>
                <p className="text-sm text-[hsl(var(--text-primary))] leading-relaxed whitespace-pre-wrap rounded-lg border border-[hsl(var(--border))] p-3.5 bg-[hsl(var(--bg-primary))]">
                  {activeInquiry.message}
                </p>
              </div>
            </div>
            <div className="px-4 sm:px-5 py-3.5 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.45)] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void onDeleteInquiry(activeInquiry.id);
                  setActiveInquiry(null);
                }}
                className={`${cmsDangerBtnClass} w-full sm:w-auto`}
              >
                Delete
              </button>
              <div className="flex flex-col-reverse sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateInquiryStatus(activeInquiry.id, 'in_review');
                    setActiveInquiry({ ...activeInquiry, status: 'in_review' });
                  }}
                  className={cmsOutlineBtnClass}
                >
                  Mark In Review
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateInquiryStatus(activeInquiry.id, 'resolved');
                    setActiveInquiry(null);
                  }}
                  className={cmsPrimaryBtnClass}
                >
                  Mark Resolved
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const csv = [headers, ...rows]
    .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
