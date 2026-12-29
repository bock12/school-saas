'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  User,
  Mail,
  FileText,
  CheckCircle,
  XCircle,
  History,
  ArrowRight,
  Shield,
  GraduationCap,
  ExternalLink,
  Info,
  Award,
  BookOpen,
  Users,
  Building2,
  Wallet,
  KeyRound,
  Loader2,
} from 'lucide-react';
import { format } from 'date-fns';
import { isSafeDocumentUrl } from '../../../students/applications/_components/pipeline-utils';
import { regenerateApplicantPortalCredentials } from '../../../students/admissions/actions';
import {
  CredentialsRevealModal,
  type CredentialCardItem,
} from '@/components/shared/credentials-reveal-modal';

interface ApplicantDocument {
  name?: string;
  type?: string;
  url?: string;
  verified?: boolean;
  uploaded_at?: string;
}

interface SubjectEntry {
  name?: string;
  subject?: string;
  grade?: string | number;
  score?: string | number;
  details?: string;
  qualification?: string;
}

interface ApplicantData {
  id: string;
  first_name: string;
  last_name: string;
  dob: string | null;
  gender: string | null;
  blood_group: string | null;
  nin: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  target_grade: string | null;
  previous_school: string | null;
  parent_name: string | null;
  parent_phone: string | null;
  parent_email: string | null;
  parent_relation: string | null;
  avatar_url: string | null;
  stage: string;
  docs_verified: boolean;
  interview_score: number | null;
  assessment_score: number | null;
  assessment_details: unknown;
  status: string;
  rejection_reason: string | null;
  documents: ApplicantDocument[];
  interview_date: string | null;
  interview_location: string | null;
  assessment_date: string | null;
  assessment_location: string | null;
  offer_accepted: boolean;
  accepted_at: string | null;
  parent_signature: string | null;
  offer_expiration_date: string | null;
  fee_breakdown: unknown;
  policy_agreements: unknown;
  payment_cleared: boolean;
  receipt_number: string | null;
  payment_method: string | null;
  payment_receipt_url: string | null;
  payment_phone: string | null;
  transaction_id: string | null;
  class_arm: string | null;
  student_id_number: string | null;
  student_username: string | null;
  parent_username: string | null;
  account_provisioned: boolean;
  student_password_changed: boolean;
  parent_password_changed: boolean;
  school_level: string | null;
  target_stream: string | null;
  stream_auto_placed: boolean;
  stream_placed_at: string | null;
  bece_aggregate: number | null;
  bece_subjects: unknown;
  wassce_credits: number | null;
  wassce_subjects: unknown;
  admission_letter_sent: boolean;
  admission_letter_sent_at: string | null;
  created_at: string;
  updated_at: string;
  source: string;
  admissionHistory: Array<{
    from_stage: string | null;
    to_stage: string;
    comment: string | null;
    created_by: string | null;
    created_at: string;
  }>;
  approvalWorkflow: Array<{
    id: string;
    title: string;
    description: string | null;
    type: string;
    priority: string;
    status: string;
    requester_name: string | null;
    current_stage: string | null;
    notes: string | null;
    due_at: string | null;
    resolved_at: string | null;
    resolved_by: string | null;
    metadata: Record<string, unknown>;
    created_at: string;
  }>;
  matchedStudent: { id: string; admission_number: string } | null;
}

interface ApplicantDetailClientProps {
  applicant: ApplicantData;
  tenant: string;
}

const STAGE_LABELS: Record<string, string> = {
  application: 'Application',
  verification: 'Verification',
  interview: 'Interview',
  assessment: 'Assessment',
  acceptance: 'Acceptance',
  enrollment: 'Enrollment',
  allocation: 'Allocation',
};

const STAGE_ORDER = [
  'application',
  'verification',
  'interview',
  'assessment',
  'acceptance',
  'enrollment',
  'allocation',
];

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-400 border-amber-500/20',
  approved: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20',
  rejected: 'bg-rose-500/15 text-rose-400 border-rose-500/20',
  cancelled: 'bg-slate-500/15 text-slate-400 border-slate-500/20',
  active: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20',
  enrolled: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20',
  waitlisted: 'bg-amber-500/15 text-amber-400 border-amber-500/20',
  withdrawn: 'bg-rose-500/15 text-rose-400 border-rose-500/20',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: 'bg-slate-500/15 text-slate-400 border-slate-500/20',
  medium: 'bg-amber-500/15 text-amber-400 border-amber-500/20',
  high: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/20',
  urgent: 'bg-rose-500/15 text-rose-400 border-rose-500/20',
};

const TABS = [
  { id: 'overview', label: 'Overview', icon: Info },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'interview', label: 'Interview', icon: Users },
  { id: 'assessment', label: 'Assessment', icon: Award },
  { id: 'approvals', label: 'Approvals', icon: Shield },
] as const;

export function ApplicantDetailClient({ applicant, tenant }: ApplicantDetailClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('overview');
  const [regeneratingTarget, setRegeneratingTarget] = useState<'student' | 'parent' | null>(null);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [revealedCredentials, setRevealedCredentials] = useState<CredentialCardItem[] | null>(null);

  const handleRegenerateCredentials = async (target: 'student' | 'parent') => {
    setRegeneratingTarget(target);
    setRegenError(null);
    const res = await regenerateApplicantPortalCredentials(tenant, applicant.id, target);
    setRegeneratingTarget(null);
    if (res.success && 'credential' in res && res.credential) {
      setRevealedCredentials([res.credential]);
      router.refresh();
    } else {
      setRegenError(('error' in res && res.error) || 'Failed to regenerate portal credentials.');
    }
  };

  const normalizedStage = String(applicant.stage || '').trim().toLowerCase();
  const currentStageIndex = STAGE_ORDER.indexOf(normalizedStage);
  const getStageLabel = (stage: string | null | undefined) => {
    if (!stage) return '';
    return STAGE_LABELS[stage.trim().toLowerCase()] || stage;
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '—';
    try {
      return format(new Date(dateStr), 'MMM d, yyyy');
    } catch {
      return dateStr;
    }
  };

  const formatDateTime = (dateStr: string | null) => {
    if (!dateStr) return '—';
    try {
      return format(new Date(dateStr), 'MMM d, yyyy HH:mm');
    } catch {
      return dateStr;
    }
  };

  const getStatusClass = (status: string) => STATUS_COLORS[status] || 'bg-slate-500/15 text-slate-400 border-slate-500/20';
  const getPriorityClass = (priority: string) => PRIORITY_COLORS[priority] || 'bg-slate-500/15 text-slate-400 border-slate-500/20';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <Link
            href={`/${tenant}/admin/students/applications`}
            className="text-sm text-muted-foreground hover:text-foreground mb-2 inline-flex items-center gap-1"
          >
            <ArrowRight className="w-4 h-4 rotate-180" />
            Back to Applications
          </Link>
          <h1 className="text-2xl font-bold">
            {applicant.first_name} {applicant.last_name}
            {applicant.student_id_number && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                ({applicant.student_id_number})
              </span>
            )}
          </h1>
          <p className="text-muted-foreground">
            Application ID: {applicant.id} • Source: {applicant.source}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${getStatusClass(applicant.status)} uppercase`}>
            {applicant.status}
          </span>
          {applicant.school_level && (
            <span className="text-[9px] px-2 py-0.5 bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] font-semibold rounded border border-[hsl(var(--border))]">
              {applicant.school_level}
            </span>
          )}
          {applicant.matchedStudent && (
            <Link
              href={`/${tenant}/admin/students/${applicant.matchedStudent.id}`}
              className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              <ExternalLink className="w-4 h-4" />
              View Student Profile
            </Link>
          )}
        </div>
      </div>

      {/* Progress Pipeline */}
      <div className="glass-card p-5 border border-[hsl(var(--border))]">
        <div className="flex items-center gap-2 mb-4">
          <GraduationCap className="w-5 h-5" />
          <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Admission Pipeline</h3>
        </div>
        <div className="flex items-start relative">
          {/* Connecting line */}
          <div className="absolute top-5 left-[10%] right-[10%] h-0.5 bg-[hsl(var(--border))]" />
          {STAGE_ORDER.map((stage, index) => {
            const isCompleted = index < currentStageIndex;
            const isCurrent = index === currentStageIndex;
            const label = STAGE_LABELS[stage] || stage;
            return (
              <div key={stage} className="relative flex flex-col items-center flex-1">
                <div
                  className={`relative w-10 h-10 rounded-full border-2 flex items-center justify-center z-10 transition-all ${
                    isCompleted
                      ? 'bg-[hsl(var(--accent))] border-[hsl(var(--accent))] text-[hsl(var(--accent-foreground))]'
                      : isCurrent
                      ? 'bg-[hsl(var(--accent))] border-[hsl(var(--accent))] text-[hsl(var(--accent-foreground))] ring-4 ring-[hsl(var(--accent))/0.2]'
                      : 'bg-[hsl(var(--bg-secondary))] border-[hsl(var(--border))] text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle className="w-5 h-5" />
                  ) : (
                    <span className="text-xs font-medium">{index + 1}</span>
                  )}
                </div>
                <span
                  className={`mt-2 text-xs text-center font-medium ${
                    isCompleted || isCurrent ? 'text-[hsl(var(--text-primary))]' : 'text-[hsl(var(--text-tertiary))]'
                  }`}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tabs */}
      <div className="space-y-4">
        {/* Tab Buttons */}
        <div className="flex flex-wrap gap-1 p-1 bg-[hsl(var(--bg-tertiary))] rounded-xl border border-[hsl(var(--border))]">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-[hsl(var(--accent))] text-[hsl(var(--accent-foreground))]'
                    : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-secondary))]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div className="space-y-4 animate-fade-in">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {/* Personal Info */}
              <div className="glass-card p-4 border border-[hsl(var(--border))]">
                <div className="flex items-center gap-2 mb-3">
                  <User className="w-4 h-4" />
                  <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Personal Information</h4>
                </div>
                <div className="space-y-2">
                  <InfoRow label="Full Name" value={`${applicant.first_name} ${applicant.last_name}`} />
                  <InfoRow label="Date of Birth" value={formatDate(applicant.dob)} />
                  <InfoRow label="Gender" value={applicant.gender} />
                  <InfoRow label="Blood Group" value={applicant.blood_group} />
                  <InfoRow label="NIN" value={applicant.nin} />
                </div>
              </div>

              {/* Contact Info */}
              <div className="glass-card p-4 border border-[hsl(var(--border))]">
                <div className="flex items-center gap-2 mb-3">
                  <Mail className="w-4 h-4" />
                  <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Contact Information</h4>
                </div>
                <div className="space-y-2">
                  <InfoRow label="Email" value={applicant.email} />
                  <InfoRow label="Phone" value={applicant.phone} />
                  <InfoRow label="Address" value={applicant.address} />
                  <InfoRow label="City" value={applicant.city} />
                </div>
              </div>

              {/* Parent/Guardian Info */}
              <div className="glass-card p-4 border border-[hsl(var(--border))]">
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-4 h-4" />
                  <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Parent/Guardian</h4>
                </div>
                <div className="space-y-2">
                  <InfoRow label="Name" value={applicant.parent_name} />
                  <InfoRow label="Phone" value={applicant.parent_phone} />
                  <InfoRow label="Email" value={applicant.parent_email} />
                  <InfoRow label="Relationship" value={applicant.parent_relation} />
                </div>
              </div>

              {/* Academic Info */}
              <div className="glass-card p-4 border border-[hsl(var(--border))]">
                <div className="flex items-center gap-2 mb-3">
                  <BookOpen className="w-4 h-4" />
                  <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Academic Information</h4>
                </div>
                <div className="space-y-2">
                  <InfoRow label="Target Grade" value={applicant.target_grade} />
                  <InfoRow label="Previous School" value={applicant.previous_school} />
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Target Stream</p>
                    <p className="flex items-center gap-2">
                      {applicant.target_stream || '—'}
                      {applicant.stream_auto_placed && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded border border-amber-500/20 bg-amber-500/10 text-amber-400 uppercase">
                          Auto-placed
                        </span>
                      )}
                    </p>
                  </div>
                  <InfoRow
                    label="BECE Aggregate"
                    value={applicant.bece_aggregate != null ? String(applicant.bece_aggregate) : null}
                  />
                  <InfoRow
                    label="WASSCE Credits"
                    value={applicant.wassce_credits != null ? String(applicant.wassce_credits) : null}
                  />
                </div>
              </div>

              {/* Status & Dates */}
              <div className="glass-card p-4 border border-[hsl(var(--border))]">
                <div className="flex items-center gap-2 mb-3">
                  <Info className="w-4 h-4" />
                  <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Status & Dates</h4>
                </div>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Current Stage</p>
                    <p className="font-medium">{getStageLabel(applicant.stage)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Application Status</p>
                    <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${getStatusClass(applicant.status)} uppercase`}>
                      {applicant.status}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Documents Verified</p>
                    {applicant.docs_verified ? (
                      <span className="flex items-center gap-1 text-emerald-400">
                        <CheckCircle className="w-4 h-4" /> Yes
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[hsl(var(--text-tertiary))]">
                        <XCircle className="w-4 h-4" /> No
                      </span>
                    )}
                  </div>
                  <InfoRow label="Applied On" value={formatDateTime(applicant.created_at)} />
                  <InfoRow label="Last Updated" value={formatDateTime(applicant.updated_at)} />
                </div>
              </div>

              {/* Payment & Enrollment */}
              <div className="glass-card p-4 border border-[hsl(var(--border))]">
                <div className="flex items-center gap-2 mb-3">
                  <Wallet className="w-4 h-4" />
                  <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Payment & Enrollment</h4>
                </div>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Payment Cleared</p>
                    {applicant.payment_cleared ? (
                      <span className="flex items-center gap-1 text-emerald-400">
                        <CheckCircle className="w-4 h-4" /> Yes
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[hsl(var(--text-tertiary))]">
                        <XCircle className="w-4 h-4" /> No
                      </span>
                    )}
                  </div>
                  <InfoRow label="Receipt Number" value={applicant.receipt_number} />
                  <InfoRow label="Payment Method" value={applicant.payment_method} />
                  <InfoRow label="Transaction ID" value={applicant.transaction_id} />
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Offer Accepted</p>
                    {applicant.offer_accepted ? (
                      <span className="flex items-center gap-1 text-emerald-400">
                        <CheckCircle className="w-4 h-4" /> Yes
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[hsl(var(--text-tertiary))]">
                        <XCircle className="w-4 h-4" /> No
                      </span>
                    )}
                  </div>
                  <InfoRow label="Offer Expires" value={formatDate(applicant.offer_expiration_date)} />
                </div>
              </div>

              {/* Class Allocation */}
              {(applicant.class_arm || applicant.account_provisioned || applicant.status === 'enrolled') && (
                <div className="glass-card p-4 border border-[hsl(var(--border))]">
                  <div className="flex items-center gap-2 mb-3">
                    <Building2 className="w-4 h-4" />
                    <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Class Allocation &amp; Portal Access</h4>
                  </div>
                  <div className="space-y-2">
                    <InfoRow label="Class/Arm" value={applicant.class_arm} />
                    <InfoRow label="Student ID" value={applicant.student_id_number} />
                    <InfoRow label="Student Username" value={applicant.student_username} />
                    <InfoRow label="Parent Username" value={applicant.parent_username} />
                    <div>
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">Account Provisioned</p>
                      {applicant.account_provisioned ? (
                        <span className="flex items-center gap-1 text-emerald-400">
                          <CheckCircle className="w-4 h-4" /> Yes
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-[hsl(var(--text-tertiary))]">
                          <XCircle className="w-4 h-4" /> No
                        </span>
                      )}
                    </div>
                    {(applicant.account_provisioned || applicant.status === 'enrolled') && (
                      <div className="pt-3 mt-2 border-t border-[hsl(var(--border)/0.6)] space-y-2">
                        <p className="text-[11px] font-medium text-[hsl(var(--text-tertiary))]">
                          Portal Credentials
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={regeneratingTarget !== null}
                            onClick={() => void handleRegenerateCredentials('student')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[hsl(var(--accent)/0.12)] border border-[hsl(var(--accent)/0.25)] text-[hsl(var(--accent))] hover:bg-[hsl(var(--accent))] hover:text-white text-xs font-semibold transition-colors disabled:opacity-50"
                          >
                            {regeneratingTarget === 'student' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <KeyRound className="w-3.5 h-3.5" />
                            )}
                            Reset Student Login
                          </button>
                          <button
                            type="button"
                            disabled={regeneratingTarget !== null}
                            onClick={() => void handleRegenerateCredentials('parent')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/25 text-purple-400 hover:bg-purple-500 hover:text-white text-xs font-semibold transition-colors disabled:opacity-50"
                          >
                            {regeneratingTarget === 'parent' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <KeyRound className="w-3.5 h-3.5" />
                            )}
                            Reset Parent Login
                          </button>
                        </div>
                        {regenError && (
                          <p className="text-xs text-rose-400">{regenError}</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Rejection Reason */}
              {applicant.status === 'rejected' && applicant.rejection_reason && (
                <div className="glass-card p-4 border border-rose-500/20 bg-rose-500/5">
                  <div className="flex items-center gap-2 mb-3">
                    <XCircle className="w-4 h-4 text-rose-400" />
                    <h4 className="text-sm font-bold text-rose-400">Rejection Reason</h4>
                  </div>
                  <p>{applicant.rejection_reason}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Documents Tab */}
        {activeTab === 'documents' && (
          <div className="space-y-4 animate-fade-in">
            <div className="glass-card p-4 border border-[hsl(var(--border))]">
              <div className="flex items-center gap-2 mb-4">
                <FileText className="w-5 h-5" />
                <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Uploaded Documents</h4>
              </div>
              {applicant.documents && applicant.documents.length > 0 ? (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {applicant.documents.map((doc: ApplicantDocument, index: number) => (
                    <div
                      key={index}
                      className="border rounded-lg p-4 hover:bg-[hsl(var(--bg-tertiary))/0.5] transition-colors"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{doc.name || doc.type || 'Document'}</p>
                          <p className="text-sm text-[hsl(var(--text-tertiary))]">
                            {doc.type || 'Unknown type'}
                          </p>
                          {isSafeDocumentUrl(doc.url) ? (
                            <a
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-primary hover:underline flex items-center gap-1 mt-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              View Document
                            </a>
                          ) : doc.url ? (
                            <span className="text-xs text-rose-400 mt-1 block">Unsupported file link</span>
                          ) : null}
                        </div>
                        {doc.verified !== undefined && (
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                            doc.verified
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20'
                              : 'bg-amber-500/15 text-amber-400 border-amber-500/20'
                          } uppercase`}>
                            {doc.verified ? 'Verified' : 'Pending'}
                          </span>
                        )}
                      </div>
                      {doc.uploaded_at && (
                        <p className="text-xs text-[hsl(var(--text-tertiary))] mt-2">
                          Uploaded: {formatDateTime(doc.uploaded_at)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-[hsl(var(--text-tertiary))]">
                  <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p>No documents uploaded yet.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Interview & Assessment Tab */}
        {activeTab === 'interview' && (
          <div className="space-y-4 animate-fade-in">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="glass-card p-4 border border-[hsl(var(--border))]">
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-5 h-5" />
                  <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Interview Details</h4>
                </div>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Status</p>
                    {applicant.interview_score !== null ? (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded border bg-emerald-500/15 text-emerald-400 border-emerald-500/20 uppercase">Completed</span>
                    ) : applicant.interview_date ? (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded border bg-amber-500/15 text-amber-400 border-amber-500/20 uppercase">Scheduled</span>
                    ) : (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded border bg-slate-500/15 text-slate-400 border-slate-500/20 uppercase">Not Scheduled</span>
                    )}
                  </div>
                  <InfoRow label="Date & Time" value={formatDateTime(applicant.interview_date)} />
                  <InfoRow label="Location" value={applicant.interview_location} />
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Score</p>
                    <p className="font-medium text-lg">
                      {applicant.interview_score !== null ? `${applicant.interview_score}/100` : '—'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="glass-card p-4 border border-[hsl(var(--border))]">
                <div className="flex items-center gap-2 mb-3">
                  <Award className="w-5 h-5" />
                  <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Assessment Details</h4>
                </div>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Status</p>
                    {applicant.assessment_score !== null ? (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded border bg-emerald-500/15 text-emerald-400 border-emerald-500/20 uppercase">Completed</span>
                    ) : applicant.assessment_date ? (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded border bg-amber-500/15 text-amber-400 border-amber-500/20 uppercase">Scheduled</span>
                    ) : (
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded border bg-slate-500/15 text-slate-400 border-slate-500/20 uppercase">Not Scheduled</span>
                    )}
                  </div>
                  <InfoRow label="Date & Time" value={formatDateTime(applicant.assessment_date)} />
                  <InfoRow label="Location" value={applicant.assessment_location} />
                  <div>
                    <p className="text-xs text-[hsl(var(--text-tertiary))]">Score</p>
                    <p className="font-medium text-lg">
                      {applicant.assessment_score !== null
                        ? `${applicant.assessment_score}/100`
                        : '—'}
                    </p>
                  </div>
                  {applicant.assessment_details != null && (
                    <div>
                      <p className="text-xs text-[hsl(var(--text-tertiary))]">Details</p>
                      <AssessmentDetailsView details={applicant.assessment_details} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Assessment Breakdown Tab */}
        {activeTab === 'assessment' && (
          <div className="space-y-4 animate-fade-in">
            <div className="glass-card p-4 border border-[hsl(var(--border))]">
              <div className="flex items-center gap-2 mb-4">
                <BookOpen className="w-5 h-5" />
                <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Subject Details</h4>
              </div>
              {applicant.bece_subjects ? (
                <div>
                  <h5 className="font-medium mb-2">BECE Subjects</h5>
                  <SubjectTable subjects={applicant.bece_subjects} />
                </div>
              ) : null}
              {applicant.wassce_subjects ? (
                <div className="mt-4">
                  <h5 className="font-medium mb-2">WASSCE Subjects</h5>
                  <SubjectTable subjects={applicant.wassce_subjects} />
                </div>
              ) : null}
              {!applicant.bece_subjects && !applicant.wassce_subjects && (
                <p className="text-[hsl(var(--text-tertiary))]">No subject details available.</p>
              )}
            </div>
          </div>
        )}

        {/* Approvals Tab */}
        {activeTab === 'approvals' && (
          <div className="space-y-4 animate-fade-in">
            <div className="glass-card p-4 border border-[hsl(var(--border))]">
              <div className="flex items-center gap-2 mb-4">
                <Shield className="w-5 h-5" />
                <h4 className="text-sm font-bold text-[hsl(var(--text-primary))]">Approval Workflow</h4>
              </div>
              {applicant.approvalWorkflow && applicant.approvalWorkflow.length > 0 ? (
                <div className="space-y-4">
                  {applicant.approvalWorkflow.map((approval) => (
                    <div
                      key={approval.id}
                      className="border rounded-lg p-4 hover:bg-[hsl(var(--bg-tertiary))/0.5] transition-colors"
                    >
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className="font-medium">{approval.title}</span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${getStatusClass(approval.status)} uppercase`}>
                          {approval.status}
                        </span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${getPriorityClass(approval.priority)} uppercase`}>
                          {approval.priority}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] font-semibold rounded border border-[hsl(var(--border))]">
                          {approval.type}
                        </span>
                      </div>
                      {approval.description && (
                        <p className="text-sm text-[hsl(var(--text-tertiary))] mb-2">
                          {approval.description}
                        </p>
                      )}
                      <div className="grid gap-1 md:grid-cols-3 text-sm">
                        <p>
                          <span className="text-[hsl(var(--text-tertiary))]">Stage: </span>
                          {approval.current_stage || '—'}
                        </p>
                        <p>
                          <span className="text-[hsl(var(--text-tertiary))]">Requested by: </span>
                          {approval.requester_name || '—'}
                        </p>
                        <p>
                          <span className="text-[hsl(var(--text-tertiary))]">Created: </span>
                          {formatDateTime(approval.created_at)}
                        </p>
                        {approval.due_at && (
                          <p>
                            <span className="text-[hsl(var(--text-tertiary))]">Due: </span>
                            {formatDateTime(approval.due_at)}
                          </p>
                        )}
                        {approval.resolved_at && (
                          <p>
                            <span className="text-[hsl(var(--text-tertiary))]">Resolved: </span>
                            {formatDateTime(approval.resolved_at)}
                          </p>
                        )}
                      </div>
                      {approval.notes && (
                        <div className="mt-2 p-2 bg-[hsl(var(--bg-tertiary))] rounded text-sm">
                          <span className="font-medium">Notes: </span>
                          {approval.notes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-[hsl(var(--text-tertiary))]">
                  <Shield className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p>No approval workflow found for this application.</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Admission History */}
      <div className="glass-card p-5 border border-[hsl(var(--border))]">
        <div className="flex items-center gap-2 mb-4">
          <History className="w-5 h-5" />
          <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">Admission History</h3>
        </div>
        {applicant.admissionHistory && applicant.admissionHistory.length > 0 ? (
          <div className="space-y-3">
            {applicant.admissionHistory.map((entry, index) => (
              <div key={index} className="flex items-start gap-4 p-3 border rounded-lg border-[hsl(var(--border))]">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-[hsl(var(--accent))/0.1] flex items-center justify-center">
                  <ArrowRight className="w-4 h-4 text-[hsl(var(--accent))]" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {entry.from_stage && entry.from_stage !== entry.to_stage && (
                      <>
                        <span className="font-medium">{getStageLabel(entry.from_stage)}</span>
                        <ArrowRight className="w-4 h-4 text-[hsl(var(--text-tertiary))]" />
                      </>
                    )}
                    <span className="font-medium text-[hsl(var(--accent))]">
                      {getStageLabel(entry.to_stage)}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 mt-1 text-sm text-[hsl(var(--text-tertiary))]">
                    <span>{formatDateTime(entry.created_at)}</span>
                    {entry.created_by && <span>By: {entry.created_by}</span>}
                  </div>
                  {entry.comment && <p className="mt-2 text-sm">{entry.comment}</p>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[hsl(var(--text-tertiary))] text-center py-4">No history entries yet.</p>
        )}
      </div>

      {revealedCredentials && (
        <CredentialsRevealModal
          items={revealedCredentials}
          tenantSlug={tenant}
          title="Portal Credentials Reset"
          subtitle="A new one-time temporary password has been generated. The user will be asked to change it upon signing in."
          onClose={() => setRevealedCredentials(null)}
        />
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-xs text-[hsl(var(--text-tertiary))]">{label}</p>
      <p>{value || '—'}</p>
    </div>
  );
}

function AssessmentDetailsView({ details }: { details: unknown }) {
  if (typeof details === 'string') {
    return <p className="text-sm">{details}</p>;
  }
  if (details && typeof details === 'object' && !Array.isArray(details)) {
    const record = details as Record<string, unknown>;
    const knownParts = [
      record.mathScore != null ? `Math: ${record.mathScore}%` : null,
      record.englishScore != null ? `English: ${record.englishScore}%` : null,
      record.scienceScore != null ? `Science: ${record.scienceScore}%` : null,
      record.overallScore != null ? `Overall: ${record.overallScore}%` : null,
    ].filter((part): part is string => Boolean(part));

    if (knownParts.length > 0) {
      return <p className="text-sm tabular-nums">{knownParts.join(' · ')}</p>;
    }
    const entries = Object.entries(record).filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (entries.length > 0) {
      return (
        <p className="text-sm">
          {entries.map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}
        </p>
      );
    }
  }
  return null;
}

function SubjectTable({ subjects }: { subjects: unknown }) {
  let normalized: unknown = subjects;
  if (typeof subjects === 'string' && subjects.trim()) {
    try {
      normalized = JSON.parse(subjects);
    } catch {
      normalized = [];
    }
  }
  const entries: SubjectEntry[] = Array.isArray(normalized)
    ? (normalized as SubjectEntry[])
    : typeof normalized === 'object' && normalized !== null
    ? Object.entries(normalized as Record<string, unknown>).map(([name, data]) => ({
        name,
        ...(typeof data === 'object' && data !== null
          ? (data as Omit<SubjectEntry, 'name'>)
          : { grade: typeof data === 'string' || typeof data === 'number' ? data : undefined }),
      }))
    : [];

  if (entries.length === 0) {
    return <p className="text-[hsl(var(--text-tertiary))]">No subject data.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[hsl(var(--border))]">
            <th className="text-left py-2 pr-4 text-[hsl(var(--text-tertiary))]">Subject</th>
            <th className="text-left py-2 pr-4 text-[hsl(var(--text-tertiary))]">Grade</th>
            <th className="text-left py-2 text-[hsl(var(--text-tertiary))]">Details</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((s: SubjectEntry, i: number) => (
            <tr key={i} className="border-b border-[hsl(var(--border))] last:border-0">
              <td className="py-2 pr-4">{s.name || s.subject || '—'}</td>
              <td className="py-2 pr-4">{s.grade ?? s.score ?? '—'}</td>
              <td className="py-2">{s.details || s.qualification || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}