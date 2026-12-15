'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { getApprovalWorkflowByApplicationId } from '@/app/actions/approvals';
import { revalidatePath } from 'next/cache';

type BeceSubjectResult = { subject: string; grade: string; points: number };

type ApprovalType = 'admission' | 'leave' | 'grade_change' | 'purchase' | 'fee_waiver' | 'custom';
type ApprovalPriority = 'low' | 'medium' | 'high' | 'urgent';

interface ApprovalWorkflowItem {
  title: string;
  description: string;
  type: ApprovalType;
  priority: ApprovalPriority;
  requester_name: string;
  current_stage: string;
  due_at?: string;
  notes?: string;
  metadata: {
    application_id: string;
    tenant_id: string;
    applicant_name: string;
    school_level: string;
    target_stream?: string | null;
    documents_submitted: number;
    [key: string]: string | number | boolean | null | undefined;
  };
}

const CREDIT_GRADES = new Set(['A1', 'B2', 'B3', 'C4', 'C5', 'C6']);
const PASS_GRADES = new Set(['D7', 'E8']); // D7+ = Pass grades only (not credits)

function allocateStream(beceSubjects: BeceSubjectResult[]): string | null {
  if (!beceSubjects || beceSubjects.length === 0) return null;
  const gradeMap: Record<string, string> = {};
  for (const s of beceSubjects) {
    gradeMap[s.subject] = s.grade;
  }
  const hasCredit = (subject: string) => CREDIT_GRADES.has(gradeMap[subject] ?? 'F9');
  const hasPass = (subject: string) => PASS_GRADES.has(gradeMap[subject] ?? 'F9');
  // Stream allocation follows Sierra Leone MBSSE rules (priority order):
  // 1. Science: Credit in Math AND Integrated Science
  // 2. Commercial: Credit in Math AND English
  // 3. Arts: Credit in English AND Social Studies
  // 4. Technical: Pass (D7+) in Math (only if no other stream qualified)
  if (hasCredit('Mathematics') && hasCredit('Integrated Science')) return 'Science';
  if (hasCredit('Mathematics') && hasCredit('English Language')) return 'Commercial';
  if (hasCredit('English Language') && hasCredit('Social Studies')) return 'Arts';
  if (hasPass('Mathematics')) return 'Technical';
  return null;
}

/**
 * Creates a multi-stage approval workflow for a newly submitted public application.
 * This implements the 5-stage approval pipeline:
 * 1. Document Verification - Registrar Officer verifies submitted documents
 * 2. Interview Review - Admissions Committee reviews assessment scores
 * 3. Principal Approval - School Principal approves admission offer
 * 4. Offer Generation - System generates official admission letter
 * 5. Payment Review - Finance team verifies payment clearance
 */
async function createApprovalWorkflowChain(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  tenantId: string,
  applicantId: string,
  applicantName: string,
  schoolLevel: string,
  targetStream: string | null,
  documentsCount: number
) {
  const approvalStages: ApprovalWorkflowItem[] = [
    {
      title: 'Document Verification Required',
      description: `Verify submitted documents for ${applicantName} (Application ${applicantId.substring(0, 8).toUpperCase()}). Review: transcripts, certificates, identification, and parental consent forms.`,
      type: 'admission',
      priority: 'high',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 1: Document Verification',
      due_at: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(), // 48 hours SLA
      metadata: {
        application_id: applicantId,
        tenant_id: tenantId,
        applicant_name: applicantName,
        school_level: schoolLevel,
        target_stream: targetStream,
        documents_submitted: documentsCount,
      },
    },
    {
      title: 'Interview & Assessment Review',
      description: `Review admission interview results and assessment scores for ${applicantName}. Approve stream placement and admission recommendation.`,
      type: 'admission',
      priority: 'high',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 2: Interview Review',
      due_at: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(), // 96 hours SLA
      metadata: {
        application_id: applicantId,
        tenant_id: tenantId,
        applicant_name: applicantName,
        school_level: schoolLevel,
        target_stream: targetStream,
        documents_submitted: documentsCount,
      },
    },
    {
      title: 'Principal Approval & Enrollment',
      description: `Principal approval required for ${applicantName}'s admission offer. Confirm enrollment readiness and capacity allocation.`,
      type: 'admission',
      priority: 'urgent',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 3: Principal Approval',
      due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours SLA
      metadata: {
        application_id: applicantId,
        tenant_id: tenantId,
        applicant_name: applicantName,
        school_level: schoolLevel,
        target_stream: targetStream,
        documents_submitted: documentsCount,
      },
    },
    {
      title: 'Offer Letter Generation',
      description: `Generate official admission offer letter for ${applicantName}. Attach fee structure and enrollment instructions.`,
      type: 'admission',
      priority: 'medium',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 4: Offer Generation',
      due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours SLA
      metadata: {
        application_id: applicantId,
        tenant_id: tenantId,
        applicant_name: applicantName,
        school_level: schoolLevel,
        target_stream: targetStream,
        documents_submitted: documentsCount,
      },
    },
    {
      title: 'Payment Clearance Review',
      description: `Review admission offer acceptance and verify payment clearance for ${applicantName}. Update enrollment status upon successful payment validation.`,
      type: 'admission',
      priority: 'high',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 5: Payment Review',
      due_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days SLA
      metadata: {
        application_id: applicantId,
        tenant_id: tenantId,
        applicant_name: applicantName,
        school_level: schoolLevel,
        target_stream: targetStream,
        documents_submitted: documentsCount,
        offer_accepted: false,
      },
    },
  ];

  // Insert all approval requests into the database
  const results = await Promise.all(
    approvalStages.map(async (stage) => {
      const { data, error } = await supabaseAdmin
        .from('approval_requests')
        .insert({
          tenant_id: tenantId,
          title: stage.title,
          description: stage.description,
          type: stage.type,
          priority: stage.priority,
          status: 'pending',
          requester_name: stage.requester_name,
          current_stage: stage.current_stage,
          due_at: stage.due_at,
          notes: stage.notes ?? null,
          metadata: stage.metadata,
        })
        .select('id')
        .single();

      return error ? { error, data: null } : { error: null, data };
    })
  );

  return results;
}

export async function submitPublicApplication(formData: FormData) {
  const supabaseAdmin = createAdminClient();
  const tenantSlug = formData.get('tenantSlug') as string;

  // 1. Resolve tenant_id from slug
  const { data: tenantData, error: tenantError } = await supabaseAdmin
    .from('tenants')
    .select('id')
    .eq('slug', tenantSlug)
    .single();

  if (tenantError || !tenantData) {
    return { success: false, error: 'School not found.' };
  }
  const tenantId = tenantData.id;

  const rawDocs = formData.get('documents') as string;
  let parsedDocs: Array<{ type: string; name: string; url: string }> = [];
  try {
    parsedDocs = JSON.parse(rawDocs || '[]');
  } catch (e) {
    parsedDocs = [];
  }

  // Get additional fields for enrollment/credentials
  const selectedLevel = formData.get('selected_level') as string;
  const preferredStreamRaw = formData.get('preferred_stream') as string;
  // Empty string means auto-allocate, otherwise use the specified stream
  const preferredStream = preferredStreamRaw && preferredStreamRaw.trim() !== '' ? preferredStreamRaw : null;
  const examMeta = formData.get('exam_meta') as string;
  let parsedExamMeta: Record<string, unknown> = {};
  try {
    parsedExamMeta = JSON.parse(examMeta || '{}');
  } catch (e) {
    parsedExamMeta = {};
  }

  // Process BECE subjects for SSS stream allocation
  let targetStream: string | null = null;
  let streamAutoPlaced = false;
  let beceAggregateVal: number | null = null;
  let beceSubjectsVal: BeceSubjectResult[] = [];

  if (selectedLevel === 'SSS' && parsedExamMeta?.bece) {
    const beceData = parsedExamMeta.bece as any;
    beceSubjectsVal = beceData?.subjects || [];
    beceAggregateVal = beceData?.aggregate ?? null;

    // Auto-allocate when preferredStream is empty (user checked auto-allocate)
    // OR prioritize user's selected stream when provided
    if (!preferredStream) {
      // Auto-allocate based on BECE subjects
      if (beceSubjectsVal.length > 0) {
        const autoStream = allocateStream(beceSubjectsVal);
        if (autoStream) {
          targetStream = autoStream;
          streamAutoPlaced = true;
        }
      }
    } else {
      targetStream = preferredStream;
    }
  } else if (preferredStream) {
    targetStream = preferredStream;
  }

  // 2. Insert the applicant
  const { data: applicant, error: applicantError } = await supabaseAdmin
    .from('applicants')
    .insert({
      tenant_id: tenantId,
      first_name: formData.get('first_name') as string,
      last_name: formData.get('last_name') as string,
      dob: formData.get('dob') as string,
      gender: formData.get('gender') as string,
      blood_group: (formData.get('blood_group') as string) || null,
      nin: (formData.get('nin') as string) || null,
      email: (formData.get('email') as string) || null,
      phone: (formData.get('phone') as string) || null,
      address: formData.get('address') as string,
      city: formData.get('city') as string,
      target_grade: formData.get('target_grade') as string,
      previous_school: (formData.get('previous_school') as string) || null,
      parent_name: formData.get('parent_name') as string,
      parent_phone: formData.get('parent_phone') as string,
      parent_email: formData.get('parent_email') as string,
      parent_relation: formData.get('parent_relation') as string,
      avatar_url: (formData.get('avatar_url') as string) || null,
      documents: parsedDocs,
      stage: 'Application',
      status: 'active',
      source: 'online',
      school_level: selectedLevel,
      target_stream: targetStream,
      stream_auto_placed: streamAutoPlaced,
      stream_placed_at: streamAutoPlaced ? new Date().toISOString() : null,
      bece_aggregate: beceAggregateVal,
      bece_subjects: beceSubjectsVal.length > 0 ? JSON.stringify(beceSubjectsVal) : null,
      docs_verified: false,
      account_provisioned: false,
      student_password_changed: false,
      parent_password_changed: false,
    })
    .select('id, first_name, last_name')
    .single();

  if (applicantError) {
    console.error('Public Application Error:', applicantError);
    return { success: false, error: applicantError.message };
  }

  // Generate Reference Code (e.g., APP-849201AB)
  const referenceCode = `APP-${applicant.id.substring(0, 8).toUpperCase()}`;

  const applicantName = `${applicant.first_name} ${applicant.last_name}`;

  // 3. Record admission history
  await supabaseAdmin
    .from('admission_history')
    .insert({
      tenant_id: tenantId,
      applicant_id: applicant.id,
      to_stage: 'Application',
      comment: 'Submitted via Public Admissions Portal',
    });

  // 4. Create approval workflow chain for administrative review
  const documentsCount = parsedDocs?.length || 0;
  const approvalResults = await createApprovalWorkflowChain(
    supabaseAdmin,
    tenantId,
    applicant.id,
    applicantName,
    selectedLevel,
    targetStream,
    documentsCount
  );

  // Check for approval creation errors
  const failedApprovals = approvalResults.filter(r => r.error);
  if (failedApprovals.length > 0) {
    console.error('Failed to create approval requests:', failedApprovals);
    // Application was still created, but approvals failed - log and continue
  }

  return {
    success: true,
    referenceCode,
    applicantId: applicant.id,
    applicantName,
    approvalStagesCreated: approvalResults.filter(r => !r.error).length,
    approvalErrors: failedApprovals.length > 0 ? failedApprovals.map(f => f.error?.message) : [],
  };
}

export async function lookupApplicationStatus(tenantSlug: string, query: string) {
  const supabaseAdmin = createAdminClient();
  if (!query || !query.trim()) {
    return { success: false, error: 'Please enter a reference code, phone number, or email.' };
  }

  const cleanQuery = query.trim();

  // 1. Resolve tenant_id from slug
  const { data: tenantData } = await supabaseAdmin
    .from('tenants')
    .select('id, bursary_settings')
    .eq('slug', tenantSlug)
    .single();

  if (!tenantData) {
    return { success: false, error: 'School not found.' };
  }

  // If query starts with APP-, extract the prefix UUID part
  let rawIdPrefix = cleanQuery.toUpperCase().replace(/^APP-/, '').toLowerCase();

  // Fetch applicants matching tenant_id
  const { data: applicants, error } = await supabaseAdmin
    .from('applicants')
    .select('id, first_name, last_name, target_grade, stage, created_at, docs_verified, interview_score, assessment_score, parent_name, parent_email, parent_phone, phone, email, status, rejection_reason, documents, interview_date, interview_location, assessment_date, assessment_location, assessment_details, offer_accepted, accepted_at, parent_signature, offer_expiration_date, fee_breakdown, policy_agreements, payment_cleared, receipt_number, payment_method, payment_receipt_url, payment_phone, transaction_id, class_arm, student_id_number, student_username, parent_username, account_provisioned, student_password_changed, parent_password_changed, school_level, target_stream, stream_auto_placed, stream_placed_at, bece_aggregate, bece_subjects, wassce_credits, wassce_subjects, admission_letter_sent, admission_letter_sent_at')
    .eq('tenant_id', tenantData.id);

  if (error || !applicants || applicants.length === 0) {
    return { success: false, error: 'No matching application found.' };
  }

  // Filter in memory for maximum flexibility (UUID prefix match OR phone match OR email match)
  const match = applicants.find((app) => {
    const refCode = `APP-${app.id.substring(0, 8).toUpperCase()}`;
    const idPrefix = app.id.substring(0, 8).toLowerCase();

    return (
      cleanQuery.toUpperCase() === refCode ||
      rawIdPrefix === idPrefix ||
      app.id === cleanQuery
    );
  });

  if (!match) {
    return { success: false, error: 'No application found with that reference code.' };
  }

  // Fetch stage history for this applicant
  const { data: history } = await supabaseAdmin
    .from('admission_history')
    .select('to_stage, created_at, comment')
    .eq('applicant_id', match.id)
    .order('created_at', { ascending: true });

  // Look up matching student in students table if enrolled
  let liveStudentNumber = match.student_username || match.student_id_number;
  let liveParentUser = match.parent_email || match.parent_username || match.parent_phone;

  const { data: matchedStudent } = await supabaseAdmin
    .from('students')
    .select('admission_number, guardian_email, guardian_phone')
    .eq('tenant_id', tenantData.id)
    .eq('guardian_email', match.parent_email)
    .maybeSingle();

  if (matchedStudent) {
    if (matchedStudent.admission_number) {
      liveStudentNumber = matchedStudent.admission_number;
    }
    if (matchedStudent.guardian_email) {
      liveParentUser = matchedStudent.guardian_email;
    }
  }

  // Check password reset status in profiles
  let isStudentPasswordChanged = Boolean(match.student_password_changed);
  let isParentPasswordChanged = Boolean(match.parent_password_changed);

  const stuUser = liveStudentNumber;
  const parUser = liveParentUser;

  if (stuUser) {
    const { data: stuProf } = await supabaseAdmin
      .from('profiles')
      .select('requires_password_change')
      .eq('tenant_id', tenantData.id)
      .eq('id', stuUser)
      .maybeSingle();
    if (stuProf && stuProf.requires_password_change === false) {
      isStudentPasswordChanged = true;
    }
  }

  if (parUser) {
    const { data: parProf } = await supabaseAdmin
      .from('profiles')
      .select('requires_password_change')
      .eq('tenant_id', tenantData.id)
      .eq('email', parUser)
      .maybeSingle();
    if (parProf && parProf.requires_password_change === false) {
      isParentPasswordChanged = true;
    }
  }

  // Fetch approval workflow for this applicant
  const { data: approvalWorkflow } = await getApprovalWorkflowByApplicationId(tenantData.id, match.id);

  return {
    success: true,
    applicant: {
      id: match.id,
      referenceCode: `APP-${match.id.substring(0, 8).toUpperCase()}`,
      name: `${match.first_name} ${match.last_name}`,
      targetGrade: match.target_grade,
      stage: match.stage,
      appliedDate: match.created_at,
      parentName: match.parent_name,
      docsVerified: match.docs_verified,
      interviewScore: match.interview_score,
      assessmentScore: match.assessment_score,
      status: match.status || 'active',
      rejectionReason: match.rejection_reason || null,
      documents: match.documents || [],
      interviewDate: match.interview_date || null,
      interviewLocation: match.interview_location || null,
      assessmentDate: match.assessment_date || null,
      assessmentLocation: match.assessment_location || null,
      assessmentDetails: match.assessment_details || null,
      offerAccepted: match.offer_accepted || false,
      acceptedAt: match.accepted_at || null,
      parentSignature: match.parent_signature || null,
      offerExpirationDate: match.offer_expiration_date || null,
      feeBreakdown: match.fee_breakdown || {
        tuitionFee: 4500,
        registrationFee: 500,
        learningMaterials: 800,
        total: 5800,
        currency: 'SLE'
      },
      policyAgreements: match.policy_agreements || null,
      paymentCleared: match.payment_cleared || false,
      receiptNumber: match.receipt_number || null,
      paymentMethod: match.payment_method || null,
      paymentReceiptUrl: match.payment_receipt_url || null,
      paymentPhone: match.payment_phone || null,
      transactionId: match.transaction_id || null,
      classArm: match.class_arm || null,
      studentIdNumber: match.student_id_number || null,
      studentUsername: liveStudentNumber || match.student_username || match.student_id_number || `STU-${match.id.substring(0, 8).toUpperCase()}`,
      // Password fields removed - credentials are never exposed via public endpoints
      studentPasswordChanged: isStudentPasswordChanged,
      parentUsername: liveParentUser || match.parent_username || match.parent_email || match.parent_phone || match.parent_name,
      parentPasswordChanged: isParentPasswordChanged,
      accountProvisioned: match.account_provisioned || false,
      // Sierra Leone national exam fields
      schoolLevel: match.school_level || null,
      targetStream: match.target_stream || null,
      streamAutoPlaced: match.stream_auto_placed || false,
      streamPlacedAt: match.stream_placed_at || null,
      beceAggregate: match.bece_aggregate || null,
      beceSubjects: match.bece_subjects || [],
      wassceCredits: match.wassce_credits || null,
      wassceSubjects: match.wassce_subjects || [],
      admissionLetterSent: match.admission_letter_sent || false,
      admissionLetterSentAt: match.admission_letter_sent_at || null,
    },
    history: history || [],
    bursarySettings: tenantData.bursary_settings || null,
    approvalWorkflow: approvalWorkflow || [],
  };
}

export async function resubmitApplication(
  applicantId: string,
  updatedDocuments: Array<{ type: string; name: string; url: string }>,
  parentNotes: string
) {
  const supabaseAdmin = createAdminClient();
  const { data: applicant, error: fetchErr } = await supabaseAdmin
    .from('applicants')
    .select('id, tenant_id, stage, documents')
    .eq('id', applicantId)
    .single();

  if (fetchErr || !applicant) {
    return { success: false, error: 'Applicant record not found.' };
  }

  // Merge existing documents with updated documents
  const currentDocs = applicant.documents || [];
  const mergedDocs = [...currentDocs];

  for (const newDoc of updatedDocuments) {
    const existingIdx = mergedDocs.findIndex(d => d.type === newDoc.type);
    if (existingIdx >= 0) {
      mergedDocs[existingIdx] = newDoc;
    } else {
      mergedDocs.push(newDoc);
    }
  }

  // Update applicant: set status = 'active', clear rejection_reason, set docs_verified = false
  const { error: updateError } = await supabaseAdmin
    .from('applicants')
    .update({
      documents: mergedDocs,
      status: 'active',
      rejection_reason: null,
      docs_verified: false,
    })
    .eq('id', applicantId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  // Log in admission_history
  await supabaseAdmin.from('admission_history').insert({
    tenant_id: applicant.tenant_id,
    applicant_id: applicantId,
    from_stage: 'Rejected',
    to_stage: applicant.stage,
    comment: parentNotes ? `Resubmitted by parent: ${parentNotes}` : 'Resubmitted with updated documents by parent.',
  });

  revalidatePath('/[tenant]/apply/status', 'page');
  return { success: true };
}

export async function acceptAdmissionOffer(
  applicantId: string,
  parentSignature: string,
  policyAgreements?: { codeOfConduct: boolean; medicalConsent: boolean; mediaRelease: boolean }
) {
  const supabaseAdmin = createAdminClient();
  const { data: applicant, error: fetchErr } = await supabaseAdmin
    .from('applicants')
    .select('id, tenant_id, parent_name')
    .eq('id', applicantId)
    .single();

  if (fetchErr || !applicant) {
    return { success: false, error: 'Applicant record not found.' };
  }

  const acceptedAt = new Date().toISOString();

  // Update applicant record
  const { error: updateErr } = await supabaseAdmin
    .from('applicants')
    .update({
      offer_accepted: true,
      accepted_at: acceptedAt,
      parent_signature: parentSignature,
      policy_agreements: policyAgreements || { codeOfConduct: true, medicalConsent: true, mediaRelease: true },
    })
    .eq('id', applicantId);

  if (updateErr) {
    return { success: false, error: updateErr.message };
  }

  // Insert history log
  await supabaseAdmin.from('admission_history').insert({
    tenant_id: applicant.tenant_id,
    applicant_id: applicantId,
    from_stage: 'Acceptance',
    to_stage: 'Acceptance',
    comment: `Provisional Admission Offer formally accepted by parent (${applicant.parent_name}). Signed: "${parentSignature}".`,
  });

  revalidatePath('/[tenant]/apply/status', 'page');
  return { success: true };
}

export async function uploadPaymentReceipt(
  applicantId: string,
  receiptUrl: string,
  method: string,
  paymentPhone?: string,
  transactionId?: string
) {
  const supabaseAdmin = createAdminClient();
  const { data: applicant, error: fetchErr } = await supabaseAdmin
    .from('applicants')
    .select('id, tenant_id, parent_name')
    .eq('id', applicantId)
    .single();

  if (fetchErr || !applicant) {
    return { success: false, error: 'Applicant record not found.' };
  }

  const { error: updateErr } = await supabaseAdmin
    .from('applicants')
    .update({
      payment_receipt_url: receiptUrl,
      payment_method: method || 'Bank Transfer',
      payment_phone: paymentPhone || null,
      transaction_id: transactionId || null,
    })
    .eq('id', applicantId);

  if (updateErr) {
    return { success: false, error: updateErr.message };
  }

  // Insert history log
  await supabaseAdmin.from('admission_history').insert({
    tenant_id: applicant.tenant_id,
    applicant_id: applicantId,
    from_stage: 'Enrollment',
    to_stage: 'Enrollment',
    comment: `Proof of payment receipt uploaded by parent (${applicant.parent_name}). Method: ${method || 'Bank Transfer'}. ${paymentPhone ? `Phone: ${paymentPhone}. ` : ''}${transactionId ? `TxID: ${transactionId}. ` : ''}Awaiting Bursary Clearance.`,
  });

  revalidatePath('/[tenant]/apply/status', 'page');
  return { success: true };
}
