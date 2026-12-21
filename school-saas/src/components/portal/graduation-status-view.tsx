'use client';

import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Copy,
  GraduationCap,
  Printer,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  PortalCertificateItem,
  PortalStudentGraduationView,
} from '@/lib/actions/portal-lifecycle';

function statusBadge(status: string): string {
  switch (status.toLowerCase()) {
    case 'eligible':
    case 'cleared':
    case 'waived':
    case 'approved':
    case 'finalized':
    case 'issued':
    case 'reissued':
    case 'graduated':
    case 'attended':
    case 'confirmed':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'hold':
    case 'ineligible':
    case 'rejected':
    case 'revoked':
    case 'absent':
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    default:
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  }
}

export function PortalGraduationStatusView({
  tenantSlug,
  portalRole,
  records,
  error,
}: {
  tenantSlug: string;
  portalRole: 'student' | 'parent';
  records: PortalStudentGraduationView[];
  error?: string;
}) {
  const [printTarget, setPrintTarget] = useState<{
    studentName: string;
    schoolName: string;
    cert: PortalCertificateItem;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyVerifyLink = async (cert: PortalCertificateItem) => {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const url = `${origin}/${tenantSlug}/verify?code=${encodeURIComponent(cert.verification_code)}`;
      await navigator.clipboard.writeText(url);
      setCopiedId(cert.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[hsl(var(--accent)/0.15)] flex items-center justify-center">
            <GraduationCap className="w-5 h-5 text-[hsl(var(--accent))]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
              {portalRole === 'parent' ? "Children's Graduation Status" : 'My Graduation Status'}
            </h1>
            <p className="text-sm text-[hsl(var(--text-secondary))]">
              Track eligibility, department clearances, ceremony attendance, and official certificates.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300 flex items-center gap-2 no-print">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!error && records.length === 0 && (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-10 text-center no-print">
          <GraduationCap className="w-10 h-10 mx-auto text-[hsl(var(--text-tertiary))] mb-3" />
          <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
            No graduation records are linked to this account yet.
          </p>
          <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
            Contact the school office if you believe this is unexpected.
          </p>
        </div>
      )}

      <div className="space-y-6 no-print">
        {records.map((student) => (
          <section
            key={student.student_id}
            className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[hsl(var(--border))] pb-4">
              <div>
                <h2 className="text-lg font-semibold text-[hsl(var(--text-primary))]">
                  {student.student_name}
                </h2>
                <p className="text-xs text-[hsl(var(--text-secondary))]">
                  {student.admission_number ? `Admission No: ${student.admission_number} · ` : ''}
                  {student.school_name}
                </p>
              </div>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusBadge(student.lifecycle_status)}`}
              >
                {student.lifecycle_status.replace(/_/g, ' ')}
              </span>
            </div>

            {/* Graduation Sessions & Clearances */}
            {student.candidates.length === 0 ? (
              <p className="text-sm text-[hsl(var(--text-secondary))]">
                Not currently enrolled in a graduation session.
              </p>
            ) : (
              <div className="space-y-4">
                {student.candidates.map((cand) => (
                  <div
                    key={cand.candidate_id}
                    className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                          {cand.session_name}
                        </p>
                        <p className="text-xs text-[hsl(var(--text-secondary))]">
                          {[cand.class_name, cand.stage_code, cand.graduation_date, cand.venue]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${statusBadge(cand.academic_eligibility)}`}
                        >
                          Academic: {cand.academic_eligibility.replace(/_/g, ' ')}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${statusBadge(cand.clearance_summary)}`}
                        >
                          Clearance: {cand.clearance_summary}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${statusBadge(cand.approval_status)}`}
                        >
                          Decision: {cand.approval_status}
                        </span>
                        {cand.ceremony_status && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${statusBadge(cand.ceremony_status)}`}
                          >
                            Ceremony: {cand.ceremony_status.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                    </div>

                    {cand.award_notes && (
                      <p className="text-xs text-[hsl(var(--text-secondary))] flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-amber-400" />
                        <span>Honors / Notes: {cand.award_notes}</span>
                      </p>
                    )}

                    {cand.clearances.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-[hsl(var(--border))]">
                        {cand.clearances.map((clr, idx) => (
                          <div
                            key={`${clr.category}-${clr.label}-${idx}`}
                            className="rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] p-2.5 flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[hsl(var(--text-primary))] truncate">
                                {clr.label}
                              </p>
                              <p className="text-[11px] text-[hsl(var(--text-tertiary))] capitalize">
                                {clr.category}
                              </p>
                              {clr.notes && (
                                <p className="text-[11px] text-[hsl(var(--text-secondary))] mt-0.5">
                                  {clr.notes}
                                </p>
                              )}
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${statusBadge(clr.status)}`}
                            >
                              {clr.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Official Certificates */}
            {student.certificates.length > 0 && (
              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[hsl(var(--text-tertiary))]">
                  Official Certificates
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {student.certificates.map((cert) => (
                    <div
                      key={cert.id}
                      className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-primary))] p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                            {cert.programme_name}
                          </p>
                          <p className="text-xs font-mono text-[hsl(var(--text-secondary))]">
                            {cert.certificate_number}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${statusBadge(cert.status)}`}
                        >
                          {cert.status}
                        </span>
                      </div>
                      <p className="text-xs text-[hsl(var(--text-tertiary))] flex items-center gap-1.5">
                        {cert.status === 'revoked' ? (
                          <Clock className="w-3.5 h-3.5 text-rose-400" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        <span>Graduation Date: {cert.graduation_date}</span>
                      </p>
                      {cert.revocation_reason && (
                        <p className="text-xs text-rose-300">
                          Revocation reason: {cert.revocation_reason}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPrintTarget({
                              studentName: student.student_name,
                              schoolName: student.school_name,
                              cert,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[hsl(var(--border))] px-2.5 py-1.5 text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          View / Print
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyVerifyLink(cert)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[hsl(var(--border))] px-2.5 py-1.5 text-xs font-medium text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedId === cert.id ? 'Copied Link' : 'Copy Verify Link'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        ))}
      </div>

      {/* Printable Certificate Modal */}
      {printTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="printable-certificate w-full max-w-2xl rounded-2xl border-4 border-amber-600/60 bg-white text-slate-900 p-8 sm:p-10 shadow-2xl space-y-6">
            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-medium"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => setPrintTarget(null)}
                className="inline-flex items-center rounded-lg border border-slate-300 p-1.5 text-slate-700"
                aria-label="Close certificate preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-center space-y-3 border-b border-slate-200 pb-6">
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-amber-700">
                {printTarget.schoolName}
              </p>
              <h2 className="text-3xl font-serif font-bold text-slate-900">
                Certificate of Graduation
              </h2>
              <p className="text-sm text-slate-600">This is to certify that</p>
              <p className="text-2xl font-serif font-semibold text-slate-900">
                {printTarget.studentName}
              </p>
              <p className="text-sm text-slate-600">has successfully completed</p>
              <p className="text-lg font-semibold text-slate-800">
                {printTarget.cert.programme_name}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs text-slate-600">
              <div>
                <p className="uppercase tracking-wider text-[10px] text-slate-400">
                  Certificate No.
                </p>
                <p className="font-mono font-semibold text-slate-800">
                  {printTarget.cert.certificate_number}
                </p>
              </div>
              <div className="text-right">
                <p className="uppercase tracking-wider text-[10px] text-slate-400">
                  Graduation Date
                </p>
                <p className="font-semibold text-slate-800">
                  {printTarget.cert.graduation_date}
                </p>
              </div>
              <div>
                <p className="uppercase tracking-wider text-[10px] text-slate-400">Status</p>
                <p className="font-semibold uppercase text-slate-800">
                  {printTarget.cert.status}
                </p>
              </div>
              <div className="text-right">
                <p className="uppercase tracking-wider text-[10px] text-slate-400">
                  Verification Code
                </p>
                <p className="font-mono font-semibold text-slate-800">
                  {printTarget.cert.verification_code}
                </p>
              </div>
            </div>

            {printTarget.cert.signatories && printTarget.cert.signatories.length > 0 && (
              <div className="pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 text-center">
                {printTarget.cert.signatories.map((sig, idx) => (
                  <div key={`${sig.name}-${idx}`} className="pt-4">
                    <div className="border-t border-slate-400 w-44 mx-auto pt-1.5">
                      <p className="text-xs font-semibold text-slate-900">{sig.name}</p>
                      <p className="text-[11px] text-slate-500">{sig.title}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
