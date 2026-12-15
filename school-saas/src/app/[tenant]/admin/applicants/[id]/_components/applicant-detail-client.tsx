'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
} from 'lucide-react';
import { format } from 'date-fns';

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
  assessment_details: string | null;
  status: string;
  rejection_reason: string | null;
  documents: any[];
  interview_date: string | null;
  interview_location: string | null;
  assessment_date: string | null;
  assessment_location: string | null;
  offer_accepted: boolean;
  accepted_at: string | null;
  parent_signature: string | null;
  offer_expiration_date: string | null;
  fee_breakdown: any;
  policy_agreements: any;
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
  bece_subjects: any;
  wassce_credits: number | null;
  wassce_subjects: any;
  admission_letter_sent: boolean;
  admission_letter_sent_at: string | null;
  created_at: string;
  updated_at: string;
  source: string;
  admissionHistory: Array<{
    from_stage: string;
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

const STATUS_COLORS: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'secondary',
  approved: 'default',
  rejected: 'destructive',
  cancelled: 'outline',
  active: 'default',
  enrolled: 'default',
  waitlisted: 'secondary',
  withdrawn: 'destructive',
};

const PRIORITY_COLORS: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  low: 'outline',
  medium: 'secondary',
  high: 'default',
  urgent: 'destructive',
};

export function ApplicantDetailClient({ applicant, tenant }: ApplicantDetailClientProps) {
  const [activeTab, setActiveTab] = useState('overview');

  const currentStageIndex = STAGE_ORDER.indexOf(applicant.stage);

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
          <Badge variant={STATUS_COLORS[applicant.status] || 'secondary'}>
            {applicant.status}
          </Badge>
          {applicant.school_level && <Badge variant="outline">{applicant.school_level}</Badge>}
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
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5" />
            Admission Pipeline
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-start relative">
            {/* Connecting line */}
            <div className="absolute top-5 left-[10%] right-[10%] h-0.5 bg-muted" />
            {STAGE_ORDER.map((stage, index) => {
              const isCompleted = index < currentStageIndex;
              const isCurrent = index === currentStageIndex;
              const label = STAGE_LABELS[stage] || stage;
              return (
                <div key={stage} className="relative flex flex-col items-center flex-1">
                  <div
                    className={`relative w-10 h-10 rounded-full border-2 flex items-center justify-center z-10 transition-all ${
                      isCompleted
                        ? 'bg-primary border-primary text-primary-foreground'
                        : isCurrent
                        ? 'bg-primary border-primary text-primary-foreground ring-4 ring-primary/20'
                        : 'bg-background border-muted text-muted-foreground'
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
                      isCompleted || isCurrent ? 'text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="interview">Interview</TabsTrigger>
          <TabsTrigger value="assessment">Assessment</TabsTrigger>
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {/* Personal Info */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <User className="w-4 h-4" />
                  Personal Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <InfoRow label="Full Name" value={`${applicant.first_name} ${applicant.last_name}`} />
                <InfoRow label="Date of Birth" value={formatDate(applicant.dob)} />
                <InfoRow label="Gender" value={applicant.gender} />
                <InfoRow label="Blood Group" value={applicant.blood_group} />
                <InfoRow label="NIN" value={applicant.nin} />
              </CardContent>
            </Card>

            {/* Contact Info */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Mail className="w-4 h-4" />
                  Contact Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <InfoRow label="Email" value={applicant.email} />
                <InfoRow label="Phone" value={applicant.phone} />
                <InfoRow label="Address" value={applicant.address} />
                <InfoRow label="City" value={applicant.city} />
              </CardContent>
            </Card>

            {/* Parent/Guardian Info */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Users className="w-4 h-4" />
                  Parent/Guardian
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <InfoRow label="Name" value={applicant.parent_name} />
                <InfoRow label="Phone" value={applicant.parent_phone} />
                <InfoRow label="Email" value={applicant.parent_email} />
                <InfoRow label="Relationship" value={applicant.parent_relation} />
              </CardContent>
            </Card>

            {/* Academic Info */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BookOpen className="w-4 h-4" />
                  Academic Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <InfoRow label="Target Grade" value={applicant.target_grade} />
                <InfoRow label="Previous School" value={applicant.previous_school} />
                <div>
                  <p className="text-xs text-muted-foreground">Target Stream</p>
                  <p className="flex items-center gap-2">
                    {applicant.target_stream || '—'}
                    {applicant.stream_auto_placed && (
                      <Badge variant="secondary" className="text-xs">
                        Auto-placed
                      </Badge>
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
              </CardContent>
            </Card>

            {/* Status & Dates */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Info className="w-4 h-4" />
                  Status & Dates
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div>
                  <p className="text-xs text-muted-foreground">Current Stage</p>
                  <p className="font-medium">
                    {STAGE_LABELS[applicant.stage] || applicant.stage}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Application Status</p>
                  <Badge variant={STATUS_COLORS[applicant.status] || 'secondary'}>
                    {applicant.status}
                  </Badge>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Documents Verified</p>
                  {applicant.docs_verified ? (
                    <span className="flex items-center gap-1 text-green-600">
                      <CheckCircle className="w-4 h-4" /> Yes
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <XCircle className="w-4 h-4" /> No
                    </span>
                  )}
                </div>
                <InfoRow label="Applied On" value={formatDateTime(applicant.created_at)} />
                <InfoRow label="Last Updated" value={formatDateTime(applicant.updated_at)} />
              </CardContent>
            </Card>

            {/* Payment & Enrollment */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Wallet className="w-4 h-4" />
                  Payment & Enrollment
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div>
                  <p className="text-xs text-muted-foreground">Payment Cleared</p>
                  {applicant.payment_cleared ? (
                    <span className="flex items-center gap-1 text-green-600">
                      <CheckCircle className="w-4 h-4" /> Yes
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <XCircle className="w-4 h-4" /> No
                    </span>
                  )}
                </div>
                <InfoRow label="Receipt Number" value={applicant.receipt_number} />
                <InfoRow label="Payment Method" value={applicant.payment_method} />
                <InfoRow label="Transaction ID" value={applicant.transaction_id} />
                <div>
                  <p className="text-xs text-muted-foreground">Offer Accepted</p>
                  {applicant.offer_accepted ? (
                    <span className="flex items-center gap-1 text-green-600">
                      <CheckCircle className="w-4 h-4" /> Yes
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <XCircle className="w-4 h-4" /> No
                    </span>
                  )}
                </div>
                <InfoRow label="Offer Expires" value={formatDate(applicant.offer_expiration_date)} />
              </CardContent>
            </Card>

            {/* Class Allocation */}
            {applicant.class_arm && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Building2 className="w-4 h-4" />
                    Class Allocation
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <InfoRow label="Class/Arm" value={applicant.class_arm} />
                  <InfoRow label="Student ID" value={applicant.student_id_number} />
                  <InfoRow label="Student Username" value={applicant.student_username} />
                  <InfoRow label="Parent Username" value={applicant.parent_username} />
                  <div>
                    <p className="text-xs text-muted-foreground">Account Provisioned</p>
                    {applicant.account_provisioned ? (
                      <span className="flex items-center gap-1 text-green-600">
                        <CheckCircle className="w-4 h-4" /> Yes
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <XCircle className="w-4 h-4" /> No
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Rejection Reason */}
            {applicant.status === 'rejected' && applicant.rejection_reason && (
              <Card className="border-destructive">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base text-destructive">
                    <XCircle className="w-4 h-4" />
                    Rejection Reason
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p>{applicant.rejection_reason}</p>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>

        {/* Documents Tab */}
        <TabsContent value="documents" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5" />
                Uploaded Documents
              </CardTitle>
            </CardHeader>
            <CardContent>
              {applicant.documents && applicant.documents.length > 0 ? (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {applicant.documents.map((doc: any, index: number) => (
                    <div
                      key={index}
                      className="border rounded-lg p-4 hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{doc.name || doc.type || 'Document'}</p>
                          <p className="text-sm text-muted-foreground">
                            {doc.type || 'Unknown type'}
                          </p>
                          {doc.url && (
                            <a
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm text-primary hover:underline flex items-center gap-1 mt-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              View Document
                            </a>
                          )}
                        </div>
                        {doc.verified !== undefined && (
                          <Badge variant={doc.verified ? 'default' : 'secondary'}>
                            {doc.verified ? 'Verified' : 'Pending'}
                          </Badge>
                        )}
                      </div>
                      {doc.uploaded_at && (
                        <p className="text-xs text-muted-foreground mt-2">
                          Uploaded: {formatDateTime(doc.uploaded_at)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p>No documents uploaded yet.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Interview & Assessment Tab */}
        <TabsContent value="interview" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-5 h-5" />
                  Interview Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div>
                  <p className="text-xs text-muted-foreground">Status</p>
                  {applicant.interview_score !== null ? (
                    <Badge variant="default">Completed</Badge>
                  ) : applicant.interview_date ? (
                    <Badge variant="secondary">Scheduled</Badge>
                  ) : (
                    <Badge variant="outline">Not Scheduled</Badge>
                  )}
                </div>
                <InfoRow label="Date" value={formatDate(applicant.interview_date)} />
                <InfoRow label="Location" value={applicant.interview_location} />
                <div>
                  <p className="text-xs text-muted-foreground">Score</p>
                  <p className="font-medium text-lg">
                    {applicant.interview_score !== null ? `${applicant.interview_score}/100` : '—'}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Award className="w-5 h-5" />
                  Assessment Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <div>
                  <p className="text-xs text-muted-foreground">Status</p>
                  {applicant.assessment_score !== null ? (
                    <Badge variant="default">Completed</Badge>
                  ) : applicant.assessment_date ? (
                    <Badge variant="secondary">Scheduled</Badge>
                  ) : (
                    <Badge variant="outline">Not Scheduled</Badge>
                  )}
                </div>
                <InfoRow label="Date" value={formatDate(applicant.assessment_date)} />
                <InfoRow label="Location" value={applicant.assessment_location} />
                <div>
                  <p className="text-xs text-muted-foreground">Score</p>
                  <p className="font-medium text-lg">
                    {applicant.assessment_score !== null
                      ? `${applicant.assessment_score}/100`
                      : '—'}
                  </p>
                </div>
                {applicant.assessment_details && (
                  <div>
                    <p className="text-xs text-muted-foreground">Details</p>
                    <p className="text-sm">{applicant.assessment_details}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Assessment Breakdown Tab */}
        <TabsContent value="assessment" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="w-5 h-5" />
                Subject Details
              </CardTitle>
            </CardHeader>
            <CardContent>
              {applicant.bece_subjects ? (
                <div>
                  <h4 className="font-medium mb-2">BECE Subjects</h4>
                  <SubjectTable subjects={applicant.bece_subjects} />
                </div>
              ) : null}
              {applicant.wassce_subjects ? (
                <div className="mt-4">
                  <h4 className="font-medium mb-2">WASSCE Subjects</h4>
                  <SubjectTable subjects={applicant.wassce_subjects} />
                </div>
              ) : null}
              {!applicant.bece_subjects && !applicant.wassce_subjects && (
                <p className="text-muted-foreground">No subject details available.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Approvals Tab */}
        <TabsContent value="approvals" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="w-5 h-5" />
                Approval Workflow
              </CardTitle>
            </CardHeader>
            <CardContent>
              {applicant.approvalWorkflow && applicant.approvalWorkflow.length > 0 ? (
                <div className="space-y-4">
                  {applicant.approvalWorkflow.map((approval) => (
                    <div
                      key={approval.id}
                      className="border rounded-lg p-4 hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <span className="font-medium">{approval.title}</span>
                        <Badge variant={STATUS_COLORS[approval.status] || 'secondary'}>
                          {approval.status}
                        </Badge>
                        <Badge variant={PRIORITY_COLORS[approval.priority] || 'secondary'}>
                          {approval.priority}
                        </Badge>
                        <Badge variant="outline">{approval.type}</Badge>
                      </div>
                      {approval.description && (
                        <p className="text-sm text-muted-foreground mb-2">
                          {approval.description}
                        </p>
                      )}
                      <div className="grid gap-1 md:grid-cols-3 text-sm">
                        <p>
                          <span className="text-muted-foreground">Stage: </span>
                          {approval.current_stage || '—'}
                        </p>
                        <p>
                          <span className="text-muted-foreground">Requested by: </span>
                          {approval.requester_name || '—'}
                        </p>
                        <p>
                          <span className="text-muted-foreground">Created: </span>
                          {formatDateTime(approval.created_at)}
                        </p>
                        {approval.due_at && (
                          <p>
                            <span className="text-muted-foreground">Due: </span>
                            {formatDateTime(approval.due_at)}
                          </p>
                        )}
                        {approval.resolved_at && (
                          <p>
                            <span className="text-muted-foreground">Resolved: </span>
                            {formatDateTime(approval.resolved_at)}
                          </p>
                        )}
                      </div>
                      {approval.notes && (
                        <div className="mt-2 p-2 bg-muted rounded text-sm">
                          <span className="font-medium">Notes: </span>
                          {approval.notes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Shield className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p>No approval workflow found for this application.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Admission History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="w-5 h-5" />
            Admission History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {applicant.admissionHistory && applicant.admissionHistory.length > 0 ? (
            <div className="space-y-3">
              {applicant.admissionHistory.map((entry, index) => (
                <div key={index} className="flex items-start gap-4 p-3 border rounded-lg">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                    <ArrowRight className="w-4 h-4 text-primary" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium">
                        {STAGE_LABELS[entry.from_stage] || entry.from_stage}
                      </span>
                      <ArrowRight className="w-4 h-4 text-muted-foreground" />
                      <span className="font-medium text-primary">
                        {STAGE_LABELS[entry.to_stage] || entry.to_stage}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                      <span>{formatDateTime(entry.created_at)}</span>
                      {entry.created_by && <span>By: {entry.created_by}</span>}
                    </div>
                    {entry.comment && <p className="mt-2 text-sm">{entry.comment}</p>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-center py-4">No history entries yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p>{value || '—'}</p>
    </div>
  );
}

function SubjectTable({ subjects }: { subjects: any }) {
  const entries = Array.isArray(subjects)
    ? subjects
    : typeof subjects === 'object' && subjects !== null
    ? Object.entries(subjects).map(([name, data]) => ({ name, ...(typeof data === 'object' ? data : { grade: data }) }))
    : [];

  if (entries.length === 0) {
    return <p className="text-muted-foreground">No subject data.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b">
            <th className="text-left py-2 pr-4">Subject</th>
            <th className="text-left py-2 pr-4">Grade</th>
            <th className="text-left py-2">Details</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((s: any, i: number) => (
            <tr key={i} className="border-b last:border-0">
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