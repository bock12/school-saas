import { createClient } from '@/lib/supabase/server';
import { ApplicantDetailClient } from './_components/applicant-detail-client';
import { notFound } from 'next/navigation';

export default async function ApplicantDetailPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const supabase = await createClient();

  // Resolve tenant
  const { data: tenantData } = await supabase
    .from('tenants')
    .select('id')
    .eq('slug', tenant)
    .single();

  const tenantId = tenantData?.id;
  if (!tenantId) notFound();

  // Fetch applicant with all profile fields
  const { data: applicant, error: applicantError } = await supabase
    .from('applicants')
    .select(`
      id, first_name, last_name, dob, gender, blood_group, nin, email, phone, address, city,
      target_grade, previous_school, parent_name, parent_phone, parent_email, parent_relation,
      avatar_url, stage, docs_verified, interview_score, assessment_score, assessment_details,
      status, rejection_reason, documents, interview_date, interview_location,
      assessment_date, assessment_location, offer_accepted, accepted_at, parent_signature,
      offer_expiration_date, fee_breakdown, policy_agreements, payment_cleared, receipt_number,
      payment_method, payment_receipt_url, payment_phone, transaction_id, class_arm,
      student_id_number, student_username, parent_username, account_provisioned,
      student_password_changed, parent_password_changed, school_level, target_stream,
      stream_auto_placed, stream_placed_at, bece_aggregate, bece_subjects,
      wassce_credits, wassce_subjects, admission_letter_sent, admission_letter_sent_at,
      created_at, updated_at, source
    `)
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();

  if (applicantError || !applicant) notFound();

  // Fetch admission history
  const { data: history } = await supabase
    .from('admission_history')
    .select('from_stage, to_stage, comment, created_by, created_at')
    .eq('applicant_id', id)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true });

  // Fetch approval workflow
  const { data: approvals } = await supabase
    .from('approval_requests')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('metadata->application_id', id)
    .order('created_at', { ascending: true });

  // Try to find matched student if enrolled
  let matchedStudent: { id: string; admission_number: string } | null = null;
  if (applicant.parent_email) {
    const { data: student } = await supabase
      .from('students')
      .select('id, admission_number')
      .eq('tenant_id', tenantId)
      .eq('guardian_email', applicant.parent_email)
      .maybeSingle();
    matchedStudent = student;
  }

  // Format applicant data for client component
  const applicantData = {
    id: applicant.id,
    first_name: applicant.first_name,
    last_name: applicant.last_name,
    dob: applicant.dob,
    gender: applicant.gender,
    blood_group: applicant.blood_group,
    nin: applicant.nin,
    email: applicant.email,
    phone: applicant.phone,
    address: applicant.address,
    city: applicant.city,
    target_grade: applicant.target_grade,
    previous_school: applicant.previous_school,
    parent_name: applicant.parent_name,
    parent_phone: applicant.parent_phone,
    parent_email: applicant.parent_email,
    parent_relation: applicant.parent_relation,
    avatar_url: applicant.avatar_url,
    stage: applicant.stage,
    docs_verified: applicant.docs_verified,
    interview_score: applicant.interview_score,
    assessment_score: applicant.assessment_score,
    assessment_details: applicant.assessment_details,
    status: applicant.status,
    rejection_reason: applicant.rejection_reason,
    documents: applicant.documents || [],
    interview_date: applicant.interview_date,
    interview_location: applicant.interview_location,
    assessment_date: applicant.assessment_date,
    assessment_location: applicant.assessment_location,
    offer_accepted: applicant.offer_accepted,
    accepted_at: applicant.accepted_at,
    parent_signature: applicant.parent_signature,
    offer_expiration_date: applicant.offer_expiration_date,
    fee_breakdown: applicant.fee_breakdown,
    policy_agreements: applicant.policy_agreements,
    payment_cleared: applicant.payment_cleared,
    receipt_number: applicant.receipt_number,
    payment_method: applicant.payment_method,
    payment_receipt_url: applicant.payment_receipt_url,
    payment_phone: applicant.payment_phone,
    transaction_id: applicant.transaction_id,
    class_arm: applicant.class_arm,
    student_id_number: applicant.student_id_number,
    student_username: applicant.student_username,
    parent_username: applicant.parent_username,
    account_provisioned: applicant.account_provisioned,
    student_password_changed: applicant.student_password_changed,
    parent_password_changed: applicant.parent_password_changed,
    school_level: applicant.school_level,
    target_stream: applicant.target_stream,
    stream_auto_placed: applicant.stream_auto_placed,
    stream_placed_at: applicant.stream_placed_at,
    bece_aggregate: applicant.bece_aggregate,
    bece_subjects: applicant.bece_subjects,
    wassce_credits: applicant.wassce_credits,
    wassce_subjects: applicant.wassce_subjects,
    admission_letter_sent: applicant.admission_letter_sent,
    admission_letter_sent_at: applicant.admission_letter_sent_at,
    created_at: applicant.created_at,
    updated_at: applicant.updated_at,
    source: applicant.source,
    admissionHistory: (history || []).map(h => ({
      from_stage: h.from_stage,
      to_stage: h.to_stage,
      comment: h.comment,
      created_by: h.created_by,
      created_at: h.created_at,
    })),
    approvalWorkflow: (approvals || []).map(a => ({
      id: a.id,
      title: a.title,
      description: a.description,
      type: a.type,
      priority: a.priority,
      status: a.status,
      requester_name: a.requester_name,
      current_stage: a.current_stage,
      notes: a.notes,
      due_at: a.due_at,
      resolved_at: a.resolved_at,
      resolved_by: a.resolved_by,
      metadata: a.metadata,
      created_at: a.created_at,
    })),
    matchedStudent: matchedStudent,
  };

  return <ApplicantDetailClient applicant={applicantData} tenant={tenant} />;
}