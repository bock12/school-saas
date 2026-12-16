import { notFound } from 'next/navigation';
import { requireSchoolAdmin } from '@/lib/auth/guards';
import { createClient } from '@/lib/supabase/server';
import {
  findApplicantById,
  findStudentForApplicant,
  isValidUuid,
  listApplicantHistoryBatch,
  listApprovalWorkflowByApplicationId,
  serializeDateOnly,
  serializeIso,
  toNumberOrNull,
} from '@/lib/db/admissions-db';
import { ApplicantDetailClient } from './_components/applicant-detail-client';

export const dynamic = 'force-dynamic';

export default async function ApplicantDetailPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const { school } = await requireSchoolAdmin(tenant);

  if (!isValidUuid(id)) {
    notFound();
  }

  const supabase = await createClient();
  const tenantId = school.id;

  const { data: applicant, error: applicantError } = await findApplicantById(tenantId, id, supabase);
  if (applicantError || !applicant) {
    notFound();
  }

  const parentEmail = applicant.parent_email ? String(applicant.parent_email) : null;

  const [historyRes, approvalsRes, studentRes] = await Promise.all([
    listApplicantHistoryBatch(tenantId, [id], 'asc', supabase),
    listApprovalWorkflowByApplicationId(tenantId, id, supabase),
    findStudentForApplicant(tenantId, id, parentEmail, supabase),
  ]);

  const matchedStudent = studentRes.data
    ? {
        id: studentRes.data.id,
        admission_number: studentRes.data.admission_number || '',
      }
    : null;

  const strOrNull = (v: unknown) => (v !== null && v !== undefined && v !== '' ? String(v) : null);

  const applicantData = {
    id: String(applicant.id),
    first_name: String(applicant.first_name || ''),
    last_name: String(applicant.last_name || ''),
    dob: applicant.dob ? serializeDateOnly(applicant.dob) : null,
    gender: strOrNull(applicant.gender),
    blood_group: strOrNull(applicant.blood_group),
    nin: strOrNull(applicant.nin),
    email: strOrNull(applicant.email),
    phone: strOrNull(applicant.phone),
    address: strOrNull(applicant.address),
    city: strOrNull(applicant.city),
    target_grade: strOrNull(applicant.target_grade),
    previous_school: strOrNull(applicant.previous_school),
    parent_name: strOrNull(applicant.parent_name),
    parent_phone: strOrNull(applicant.parent_phone),
    parent_email: parentEmail,
    parent_relation: strOrNull(applicant.parent_relation),
    avatar_url: strOrNull(applicant.avatar_url),
    stage: String(applicant.stage || 'Application'),
    docs_verified: Boolean(applicant.docs_verified),
    interview_score: toNumberOrNull(applicant.interview_score),
    assessment_score: toNumberOrNull(applicant.assessment_score),
    assessment_details: applicant.assessment_details ?? null,
    status: String(applicant.status || 'active'),
    rejection_reason: strOrNull(applicant.rejection_reason),
    documents: Array.isArray(applicant.documents) ? applicant.documents : [],
    interview_date: serializeIso(applicant.interview_date),
    interview_location: strOrNull(applicant.interview_location),
    assessment_date: serializeIso(applicant.assessment_date),
    assessment_location: strOrNull(applicant.assessment_location),
    offer_accepted: Boolean(applicant.offer_accepted),
    accepted_at: serializeIso(applicant.accepted_at),
    parent_signature: strOrNull(applicant.parent_signature),
    offer_expiration_date: serializeIso(applicant.offer_expiration_date),
    fee_breakdown: applicant.fee_breakdown ?? null,
    policy_agreements: applicant.policy_agreements ?? null,
    payment_cleared: Boolean(applicant.payment_cleared),
    receipt_number: strOrNull(applicant.receipt_number),
    payment_method: strOrNull(applicant.payment_method),
    payment_receipt_url: strOrNull(applicant.payment_receipt_url),
    payment_phone: strOrNull(applicant.payment_phone),
    transaction_id: strOrNull(applicant.transaction_id),
    class_arm: strOrNull(applicant.class_arm),
    student_id_number: strOrNull(applicant.student_id_number),
    student_username: strOrNull(applicant.student_username),
    parent_username: strOrNull(applicant.parent_username),
    account_provisioned: Boolean(applicant.account_provisioned),
    student_password_changed: Boolean(applicant.student_password_changed),
    parent_password_changed: Boolean(applicant.parent_password_changed),
    school_level: strOrNull(applicant.school_level),
    target_stream: strOrNull(applicant.target_stream),
    stream_auto_placed: Boolean(applicant.stream_auto_placed),
    stream_placed_at: serializeIso(applicant.stream_placed_at),
    bece_aggregate: toNumberOrNull(applicant.bece_aggregate),
    bece_subjects: applicant.bece_subjects ?? null,
    wassce_credits: toNumberOrNull(applicant.wassce_credits),
    wassce_subjects: applicant.wassce_subjects ?? null,
    admission_letter_sent: Boolean(applicant.admission_letter_sent),
    admission_letter_sent_at: serializeIso(applicant.admission_letter_sent_at),
    created_at: serializeIso(applicant.created_at) || new Date().toISOString(),
    updated_at: serializeIso(applicant.updated_at) || serializeIso(applicant.created_at) || new Date().toISOString(),
    source: String(applicant.source || 'online'),
    admissionHistory: (historyRes.data || []).map((h) => ({
      from_stage: strOrNull(h.from_stage),
      to_stage: String(h.to_stage || ''),
      comment: strOrNull(h.comment),
      created_by: null,
      created_at: serializeIso(h.created_at) || new Date().toISOString(),
    })),
    approvalWorkflow: (approvalsRes.data || []).map((a) => ({
      id: String(a.id),
      title: String(a.title || ''),
      description: strOrNull(a.description),
      type: String(a.type || 'admission'),
      priority: String(a.priority || 'medium'),
      status: String(a.status || 'pending'),
      requester_name: strOrNull(a.requester_name),
      current_stage: strOrNull(a.current_stage),
      notes: strOrNull(a.notes),
      due_at: serializeIso(a.due_at),
      resolved_at: serializeIso(a.resolved_at),
      resolved_by: strOrNull(a.resolved_by),
      metadata: (a.metadata && typeof a.metadata === 'object' ? a.metadata : {}) as Record<string, unknown>,
      created_at: serializeIso(a.created_at) || new Date().toISOString(),
    })),
    matchedStudent,
  };

  return <ApplicantDetailClient applicant={applicantData} tenant={tenant} />;
}