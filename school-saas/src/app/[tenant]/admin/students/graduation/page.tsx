'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Layers,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  listCompletionRecords,
  listGraduationCandidates,
  listCertificates,
  listGraduationSessions,
  updateCandidateEligibility,
  updateClearance,
  submitApproval,
  issueCertificate,
  listClearances,
  finalizeCompletionRecord,
  getSessionStats,
  initializeClearances,
  initializeApprovals,
} from '@/app/[tenant]/admin/graduation/actions';
import type { Certificate, CompletionRecord, GraduationCandidate, GraduationSession } from '@/lib/db/graduation-db';

type ActiveTab = 'formal' | 'completion' | 'certificates';

const BADGE_STYLES: Record<string, string> = {
  eligible: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  cleared: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  approved: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  finalized: 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25',
  completed: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  issued: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20',
  verified: 'bg-sky-500/15 text-sky-400 border border-sky-500/20',
  incomplete: 'bg-amber-500/15 text-amber-400 border border-amber-500/20',
  pending: 'bg-amber-500/15 text-amber-400 border border-amber-500/20',
  deferred: 'bg-amber-500/15 text-amber-400 border border-amber-500/20',
  exception_recommended: 'bg-violet-500/15 text-violet-300 border border-violet-500/25',
  hold: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  ineligible: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  rejected: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  repeating: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
  revoked: 'bg-rose-500/15 text-rose-400 border border-rose-500/20',
};

function StatusBadge({ value }: { value: string }) {
  const cls = BADGE_STYLES[value] || 'bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))] border border-[hsl(var(--border))]';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize whitespace-nowrap ${cls}`}>
      {value.replace(/_/g, ' ')}
    </span>
  );
}

export default function GraduationPage() {
  const params = useParams();
  const tenantSlug = typeof params?.tenant === 'string' ? params.tenant : '';

  const [tab, setTab] = useState<ActiveTab>('formal');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [stats, setStats] = useState<{
    sessions: number;
    candidates: number;
    completions: number;
    certificates: number;
  }>({ sessions: 0, candidates: 0, certificates: 0, completions: 0 });

  const [sessions, setSessions] = useState<GraduationSession[]>([]);
  const [candidates, setCandidates] = useState<GraduationCandidate[]>([]);
  const [completions, setCompletions] = useState<CompletionRecord[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');

  const loadData = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    setFeedback(null);
    const [sessionsRes, candidatesRes, completionsRes, certsRes] = await Promise.all([
      listGraduationSessions(tenantSlug),
      selectedSessionId ? listGraduationCandidates(tenantSlug, selectedSessionId) : { success: true, data: [], error: undefined },
      listCompletionRecords(tenantSlug),
      listCertificates(tenantSlug),
    ]);

    if (sessionsRes.success) setSessions(sessionsRes.data || []);
    if (candidatesRes.success) setCandidates(candidatesRes.data || []);
    if (completionsRes.success) setCompletions(completionsRes.data || []);
    if (certsRes.success) setCertificates(certsRes.data || []);

    const firstErr =
      sessionsRes.error || candidatesRes.error || completionsRes.error || certsRes.error;
    if (firstErr) {
      setFeedback({ type: 'error', message: firstErr });
    }
    setLoading(false);
  }, [tenantSlug, selectedSessionId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleVerify = async (candidateId: string) => {
    setBusyId(candidateId);
    const res = await updateCandidateEligibility(tenantSlug, candidateId, { eligibilityStatus: 'eligible' });
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.success ? 'Candidate eligibility verified.' : res.error || 'Verification failed.',
    });
    setBusyId(null);
    if (res.success) await loadData();
  };

  const handleClearFinance = async (candidateId: string) => {
    setBusyId(candidateId);
    const clearancesRes = await listClearances(tenantSlug, candidateId);
    if (!clearancesRes.success) {
      setFeedback({ type: 'error', message: clearancesRes.error || 'Could not fetch clearances.' });
      setBusyId(null);
      return;
    }
    const financeClearance = clearancesRes.data?.find(c => c.clearanceType === 'financial');
    if (!financeClearance) {
      setFeedback({ type: 'error', message: 'Financial clearance not found for this candidate.' });
      setBusyId(null);
      return;
    }
    const res = await updateClearance(tenantSlug, financeClearance.id, { status: 'cleared' });
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.success ? 'Financial clearance recorded.' : res.error || 'Could not update clearance.',
    });
    setBusyId(null);
    if (res.success) await loadData();
  };

  const handleFinalizeGraduation = async (candidateId: string) => {
    setBusyId(candidateId);
    const res = await updateCandidateEligibility(tenantSlug, candidateId, { eligibilityStatus: 'graduated' });
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.success
        ? 'Formal graduation finalized. Student record permanently retained.'
        : res.error || 'Finalization failed.',
    });
    setBusyId(null);
    if (res.success) await loadData();
  };

  const handleIssueCertificate = async (candidate: GraduationCandidate) => {
    setBusyId(candidate.id);
    const res = await issueCertificate(tenantSlug, {
      candidateId: candidate.id,
      sessionId: candidate.sessionId,
      certificateType: 'diploma',
      title: candidate.className || 'Graduation Diploma',
      awardedDate: new Date().toISOString().split('T')[0],
      validFrom: new Date().toISOString().split('T')[0],
      validTo: undefined,
      studentName: candidate.studentName || '',
      studentIdNumber: candidate.studentId,
      admissionNumber: candidate.admissionNumber || undefined,
      classAttended: candidate.className,
      graduationGpa: candidate.cumulativeGpa || undefined,
      totalCredits: candidate.totalCredits || undefined,
      subjects: undefined,
    });
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.success
        ? `Certificate ${res.data?.certificateNumber} issued.`
        : res.error || 'Certificate issuance failed.',
    });
    setBusyId(null);
    if (res.success) await loadData();
  };

  const handleFinalizeCompletion = async (completion: CompletionRecord) => {
    setBusyId(completion.id);
    const res = await finalizeCompletionRecord(tenantSlug, completion.id);
    setFeedback({
      type: res.success ? 'success' : 'error',
      message: res.success
        ? 'Stage completion finalized. Student remains active for next-stage progression.'
        : res.error || 'Failed to finalize stage completion.',
    });
    setBusyId(null);
    if (res.success) await loadData();
  };

  return (
    <div className="space-y-6 max-w-[1600px] animate-fade-in">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--text-primary))]">
            Academic Completion &amp; Graduation
          </h1>
          <p className="text-sm text-[hsl(var(--text-secondary))] mt-1">
            Manage intermediate cycle completions (such as Primary 6 and JSS 3) separately from terminal formal graduation, clearances, and certificates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${tenantSlug}/admin/academics/graduation-rules`}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary))] text-xs font-semibold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Configure Policies
          </Link>
          <button
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Graduation Sessions</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{sessions.length}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Graduation Candidates</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{candidates.length}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Stage Completions</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{completions.length}</p>
        </div>
        <div className="glass-card p-4">
          <p className="text-xs text-[hsl(var(--text-tertiary))]">Certificates Issued</p>
          <p className="text-2xl font-bold text-[hsl(var(--text-primary))] mt-1">{certificates.length}</p>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Workflow Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[hsl(var(--border))] pb-2">
        {[
          { id: 'formal' as ActiveTab, label: 'Formal Graduation', icon: GraduationCap },
          { id: 'completion' as ActiveTab, label: 'Stage Completion', icon: Layers },
          { id: 'certificates' as ActiveTab, label: 'Certificate Register', icon: Award },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[hsl(var(--accent))] text-white'
                  : 'text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'formal' && (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          <div className="xl:col-span-3 glass-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
              <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
                Formal Graduation Candidates
              </h2>
              {sessions.length > 0 && (
                <select
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))]"
                >
                  <option value="">All graduation sessions</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.status})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {candidates.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <GraduationCap className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
                <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                  No graduation candidates yet
                </p>
                <p className="text-xs text-[hsl(var(--text-secondary))] max-w-md mx-auto">
                  Create a formal graduation policy and session once migration 055 is applied. Academic eligibility, administrative clearance, and final approval are tracked independently.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px]">
                  <thead>
                    <tr className="border-b border-[hsl(var(--border))]">
                      {['Student', 'Class / Stage', 'Academic Eligibility', 'Clearance', 'Approval', 'Actions'].map(
                        (h) => (
                          <th
                            key={h}
                            className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                          >
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {candidates.map((c) => {
                      const clearances = c.feeClearanceStatus === 'cleared' && c.attendanceClearanceStatus === 'cleared' && c.behaviorClearanceStatus === 'cleared';
                      return (
                        <tr
                          key={c.id}
                          className="border-b border-[hsl(var(--border)/0.5)] last:border-0 hover:bg-[hsl(var(--bg-tertiary)/0.3)]"
                        >
                          <td className="px-3 py-3">
                            <div className="text-sm font-semibold text-[hsl(var(--text-primary))]">
                              {c.studentName || c.studentId}
                            </div>
                            {c.admissionNumber && (
                              <div className="text-[11px] text-[hsl(var(--text-tertiary))]">
                                {c.admissionNumber}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                            {c.className}
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge value={c.eligibilityStatus} />
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge value={clearances ? 'cleared' : 'pending'} />
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge value={c.isFinalized ? 'finalized' : c.approvalStatus} />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {!c.isFinalized && (
                                <>
                                  <button
                                    onClick={() => void handleVerify(c.id)}
                                    disabled={busyId === c.id}
                                    className="px-2.5 py-1 rounded text-[11px] font-semibold bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
                                  >
                                    Verify
                                  </button>
                                  <button
                                    onClick={() => void handleClearFinance(c.id)}
                                    disabled={busyId === c.id}
                                    className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                                  >
                                    Clear Fees
                                  </button>
                                  <button
                                    onClick={() => void handleFinalizeGraduation(c.id)}
                                    disabled={busyId === c.id}
                                    className="px-2.5 py-1 rounded text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-50"
                                  >
                                    Finalize
                                  </button>
                                </>
                              )}
                              {c.isFinalized && c.approvalStatus === 'approved' && (
                                <button
                                  onClick={() => void handleIssueCertificate(c)}
                                  disabled={busyId === c.id}
                                  className="px-2.5 py-1 rounded text-[11px] font-semibold bg-[hsl(var(--accent)/0.2)] text-[hsl(var(--accent))] hover:opacity-90 disabled:opacity-50"
                                >
                                  Issue Certificate
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="glass-card p-5 space-y-4 h-fit">
            <h3 className="text-sm font-semibold text-[hsl(var(--text-primary))] flex items-center gap-2 pb-2 border-b border-[hsl(var(--border))]">
              <ShieldCheck className="w-4 h-4 text-[hsl(var(--accent))]" /> Lifecycle Safeguards
            </h3>
            <ul className="space-y-2.5 text-xs text-[hsl(var(--text-secondary))]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                Missing or unapproved marks remain marked <strong className="text-[hsl(var(--text-primary))]">Incomplete</strong>.
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                Academic eligibility, clearance, and approval are tracked separately.
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                Ceremony attendance never blocks formal graduation status.
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                Finalized graduation preserves the original student record permanently.
              </li>
            </ul>
            <div className="pt-3 border-t border-[hsl(var(--border))] space-y-2">
              <p className="text-[11px] font-semibold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[hsl(var(--accent))]" /> Academic Transcripts
              </p>
              <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                Transcripts are academic history records and remain separate from formal graduation certificates.
              </p>
              <Link
                href={`/${tenantSlug}/admin/students`}
                className="inline-flex text-[11px] font-semibold text-[hsl(var(--accent))] hover:underline"
              >
                Open Student Academic Records →
              </Link>
            </div>
          </div>
        </div>
      )}

      {tab === 'completion' && (
        <div className="glass-card p-5 space-y-4">
          <div className="pb-3 border-b border-[hsl(var(--border))]">
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Intermediate Academic Cycle Completions
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
              Finalizing Primary 6, JSS 3, or other intermediate stages records completion history while keeping the student active for progression.
            </p>
          </div>
          {completions.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <ClipboardCheck className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
              <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                No stage completion records yet
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Stage completion assessments will appear here after policies and cycle runs are configured.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px]">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Student', 'Class / Stage', 'Automated', 'Final Outcome', 'Status', 'Action'].map((h) => (
                      <th
                        key={h}
                        className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {completions.map((item) => (
                    <tr key={item.id} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                      <td className="px-3 py-3 text-sm font-semibold text-[hsl(var(--text-primary))]">
                        {item.studentName || item.studentId}
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                        {item.className || item.levelCompleted}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge value={item.automatedOutcome || 'pending'} />
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge value={item.finalOutcome || 'pending'} />
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge value={item.isFinalized ? 'finalized' : 'pending'} />
                      </td>
                      <td className="px-3 py-3">
                        {item.isFinalized ? (
                          <span className="text-[11px] text-[hsl(var(--text-tertiary))]">Locked</span>
                        ) : (
                          <button
                            onClick={() => void handleFinalizeCompletion(item)}
                            disabled={busyId === item.id}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            Finalize Stage
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'certificates' && (
        <div className="glass-card p-5 space-y-4">
          <div className="pb-3 border-b border-[hsl(var(--border))]">
            <h2 className="text-base font-semibold text-[hsl(var(--text-primary))]">
              Official Certificate Register
            </h2>
            <p className="text-xs text-[hsl(var(--text-secondary))] mt-1">
              Certificates are issued strictly after formal graduation is finalized and each carries a unique certificate and verification code.
            </p>
          </div>
          {certificates.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Award className="w-8 h-8 mx-auto text-[hsl(var(--text-tertiary))]" />
              <p className="text-sm font-medium text-[hsl(var(--text-primary))]">
                No certificates issued yet
              </p>
              <p className="text-xs text-[hsl(var(--text-secondary))]">
                Finalize a formal graduation candidate to enable official certificate issuance.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px]">
                <thead>
                  <tr className="border-b border-[hsl(var(--border))]">
                    {['Certificate #', 'Programme', 'Graduation Date', 'Verification Code', 'Status'].map(
                      (h) => (
                        <th
                          key={h}
                          className="text-left text-[11px] font-medium text-[hsl(var(--text-tertiary))] uppercase tracking-wider px-3 py-2.5 whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {certificates.map((cert) => (
                    <tr key={cert.id} className="border-b border-[hsl(var(--border)/0.5)] last:border-0">
                      <td className="px-3 py-3 text-sm font-semibold text-[hsl(var(--text-primary))]">
                        {cert.certificateNumber}
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                        {cert.title}
                      </td>
                      <td className="px-3 py-3 text-xs text-[hsl(var(--text-secondary))]">
                        {cert.awardedDate}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-[hsl(var(--accent))]">
                        {cert.verificationCode}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge value={cert.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}