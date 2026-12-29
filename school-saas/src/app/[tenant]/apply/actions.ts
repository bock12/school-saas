'use server';

import { revalidatePath } from 'next/cache';
import { getApprovalWorkflowByApplicationId } from '@/app/actions/approvals';
import {
  findApplicantPublicSummary,
  findStudentForApplicant,
  findTenantApplicantsForLookup,
  findTenantBySlug,
  findTenantById,
  insertAdmissionHistory,
  insertApplicant,
  insertApprovalRequestsBatch,
  isProfilePasswordUpdated,
  isValidUuid,
  listApplicantHistoryBatch,
  serializeIso,
  toNumberOrNull,
  updateApplicantScoped,
} from '@/lib/db/admissions-db';
import {
  sendApplicationSubmittedEmail,
  sendResubmissionReceivedEmail,
  sendOfferAcceptedEmail,
  sendPaymentReceivedEmail,
  buildEmailContext,
} from '@/lib/admissions/admission-emails';

type BeceSubjectResult = { subject: string; grade: string; points: number };
type UploadedDocument = { type: string; name: string; url: string };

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
const PASS_GRADES = new Set(['D7', 'E8']);
const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp|avif)(;[^,]*)?,/i;
const SAFE_DATA_PDF_RE = /^data:application\/pdf(;[^,]*)?,/i;

function isSafeUploadedUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (SAFE_DATA_IMAGE_RE.test(trimmed) || SAFE_DATA_PDF_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeDocuments(raw: unknown): UploadedDocument[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: UploadedDocument[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const doc = item as Record<string, unknown>;
    const type = typeof doc.type === 'string' ? doc.type.trim().slice(0, 120) : '';
    const name = typeof doc.name === 'string' ? doc.name.trim().slice(0, 240) : '';
    const url = typeof doc.url === 'string' ? doc.url.trim() : '';
    if (!type || !url || !isSafeUploadedUrl(url)) continue;
    cleaned.push({ type, name: name || type, url });
  }
  return cleaned;
}

function parseJsonArray<T = unknown>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function revalidatePortalAndAdmin(tenantSlug?: string | null) {
  revalidatePath('/[tenant]/apply/status', 'page');
  revalidatePath('/[tenant]/admin/students/applications', 'page');
  revalidatePath('/[tenant]/admin/students/admissions', 'page');
  revalidatePath('/[tenant]/admin/applicants/[id]', 'page');
  const slug = tenantSlug?.trim();
  if (slug) {
    revalidatePath(`/${slug}/apply/status`);
    revalidatePath(`/${slug}/admin/students/applications`);
    revalidatePath(`/${slug}/admin/students/admissions`);
  }
}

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
 * Implements the 5-stage approval pipeline:
 * 1. Document Verification - Registrar Officer verifies submitted documents
 * 2. Interview Review - Admissions Committee reviews assessment scores
 * 3. Principal Approval - School Principal approves admission offer
 * 4. Offer Generation - System generates official admission letter
 * 5. Payment Review - Finance team verifies payment clearance
 */
async function createApprovalWorkflowChain(
  tenantId: string,
  applicantId: string,
  applicantName: string,
  schoolLevel: string,
  targetStream: string | null,
  documentsCount: number
) {
  const sharedMeta = {
    application_id: applicantId,
    tenant_id: tenantId,
    applicant_name: applicantName,
    school_level: schoolLevel || '',
    target_stream: targetStream,
    documents_submitted: documentsCount,
  };

  const approvalStages: ApprovalWorkflowItem[] = [
    {
      title: 'Document Verification Required',
      description: `Verify submitted documents for ${applicantName} (Application ${applicantId.substring(0, 8).toUpperCase()}). Review: transcripts, certificates, identification, and parental consent forms.`,
      type: 'admission',
      priority: 'high',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 1: Document Verification',
      due_at: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
      metadata: { ...sharedMeta },
    },
    {
      title: 'Interview & Assessment Review',
      description: `Review admission interview results and assessment scores for ${applicantName}. Approve stream placement and admission recommendation.`,
      type: 'admission',
      priority: 'high',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 2: Interview Review',
      due_at: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(),
      metadata: { ...sharedMeta },
    },
    {
      title: 'Principal Approval & Enrollment',
      description: `Principal approval required for ${applicantName}'s admission offer. Confirm enrollment readiness and capacity allocation.`,
      type: 'admission',
      priority: 'urgent',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 3: Principal Approval',
      due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      metadata: { ...sharedMeta },
    },
    {
      title: 'Offer Letter Generation',
      description: `Generate official admission offer letter for ${applicantName}. Attach fee structure and enrollment instructions.`,
      type: 'admission',
      priority: 'medium',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 4: Offer Generation',
      due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      metadata: { ...sharedMeta },
    },
    {
      title: 'Payment Clearance Review',
      description: `Review admission offer acceptance and verify payment clearance for ${applicantName}. Update enrollment status upon successful payment validation.`,
      type: 'admission',
      priority: 'high',
      requester_name: 'Public Admissions Portal',
      current_stage: 'Stage 5: Payment Review',
      due_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      metadata: { ...sharedMeta, offer_accepted: false },
    },
  ];

  return insertApprovalRequestsBatch(
    approvalStages.map((stage) => ({
      tenant_id: tenantId,
      title: stage.title,
      description: stage.description,
      type: stage.type,
      priority: stage.priority,
      status: 'pending',
      requester_name: stage.requester_name,
      current_stage: stage.current_stage,
      due_at: stage.due_at ?? null,
      notes: stage.notes ?? null,
      metadata: stage.metadata,
    }))
  );
}

export async function submitPublicApplication(formData: FormData) {
  const tenantSlug = String(formData.get('tenantSlug') || '').trim();
  if (!tenantSlug) {
    return { success: false, error: 'School not found.' };
  }

  // 1. Resolve tenant_id from slug via admissions-db (PG primary + Supabase fallback)
  const { data: tenantData, error: tenantError } = await findTenantBySlug(tenantSlug);
  if (tenantError || !tenantData?.id) {
    return { success: false, error: 'School not found.' };
  }
  const tenantId = String(tenantData.id);

  const rawDocs = String(formData.get('documents') || '[]');
  let parsedDocs: UploadedDocument[] = [];
  try {
    parsedDocs = sanitizeDocuments(JSON.parse(rawDocs));
  } catch {
    parsedDocs = [];
  }

  const rawAvatar = String(formData.get('avatar_url') || '').trim();
  const safeAvatarUrl = rawAvatar && isSafeUploadedUrl(rawAvatar) ? rawAvatar : null;

  const selectedLevel = String(formData.get('selected_level') || '').trim();
  const preferredStreamRaw = String(formData.get('preferred_stream') || '').trim();
  const preferredStream = preferredStreamRaw !== '' ? preferredStreamRaw : null;

  let parsedExamMeta: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(String(formData.get('exam_meta') || '{}'));
    if (parsed && typeof parsed === 'object') {
      parsedExamMeta = parsed as Record<string, unknown>;
    }
  } catch {
    parsedExamMeta = {};
  }

  // Process exam data for stream allocation and aggregates
  let targetStream: string | null = null;
  let streamAutoPlaced = false;
  let npseAggregateVal: number | null = null;
  let beceAggregateVal: number | null = null;
  let beceSubjectsVal: BeceSubjectResult[] = [];
  let wassceCreditsVal: number | null = null;
  let wassceSubjectsVal: { subject: string; grade: string; points: number }[] = [];

  // Process NPSE for JSS
  if (selectedLevel === 'JSS' && parsedExamMeta.npse && typeof parsedExamMeta.npse === 'object') {
    const npseData = parsedExamMeta.npse as { aggregateScore?: number | string };
    npseAggregateVal = toNumberOrNull(npseData.aggregateScore);
  }

  // Process BECE for SSS stream allocation
  if (selectedLevel === 'SSS' && parsedExamMeta.bece && typeof parsedExamMeta.bece === 'object') {
    const beceData = parsedExamMeta.bece as { subjects?: BeceSubjectResult[]; aggregate?: number | null };
    beceSubjectsVal = Array.isArray(beceData.subjects) ? beceData.subjects : [];
    beceAggregateVal = toNumberOrNull(beceData.aggregate);

    if (!preferredStream) {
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
  } else if (selectedLevel === 'Tertiary' && parsedExamMeta.wassce && typeof parsedExamMeta.wassce === 'object') {
    const wassceData = parsedExamMeta.wassce as { creditsCount?: number; subjects?: BeceSubjectResult[] };
    wassceCreditsVal = toNumberOrNull(wassceData.creditsCount);
    wassceSubjectsVal = Array.isArray(wassceData.subjects) ? wassceData.subjects : [];
    if (!preferredStream) {
      targetStream = null;
    } else {
      targetStream = preferredStream;
    }
  } else if (preferredStream) {
    targetStream = preferredStream;
  }

  // 2. Insert the applicant
  const { data: applicant, error: applicantError } = await insertApplicant({
    tenant_id: tenantId,
    first_name: String(formData.get('first_name') || '').trim(),
    last_name: String(formData.get('last_name') || '').trim(),
    dob: String(formData.get('dob') || '').trim() || null,
    gender: (() => {
      const g = String(formData.get('gender') || '').trim().toLowerCase();
      if (g === 'male' || g === 'm') return 'male';
      if (g === 'female' || g === 'f') return 'female';
      if (g === 'other') return 'other';
      return null;
    })(),
    blood_group: String(formData.get('blood_group') || '').trim() || null,
    nin: String(formData.get('nin') || '').trim() || null,
    email: String(formData.get('email') || '').trim() || null,
    phone: String(formData.get('phone') || '').trim() || null,
    address: String(formData.get('address') || '').trim(),
    city: String(formData.get('city') || '').trim(),
    target_grade: String(formData.get('target_grade') || '').trim(),
    previous_school: String(formData.get('previous_school') || '').trim() || null,
    parent_name: String(formData.get('parent_name') || '').trim(),
    parent_phone: String(formData.get('parent_phone') || '').trim(),
    parent_email: String(formData.get('parent_email') || '').trim(),
    parent_relation: String(formData.get('parent_relation') || '').trim(),
    avatar_url: safeAvatarUrl,
    documents: parsedDocs,
    stage: 'Application',
    status: 'active',
    source: 'online',
    school_level: selectedLevel || null,
    target_stream: targetStream,
    stream_auto_placed: streamAutoPlaced,
    stream_placed_at: streamAutoPlaced ? new Date().toISOString() : null,
    npse_aggregate: npseAggregateVal,
    bece_aggregate: beceAggregateVal,
    bece_subjects: beceSubjectsVal.length > 0 ? beceSubjectsVal : null,
    wassce_credits: wassceCreditsVal,
    wassce_subjects: wassceSubjectsVal.length > 0 ? wassceSubjectsVal : null,
    docs_verified: false,
    account_provisioned: false,
    student_password_changed: false,
    parent_password_changed: false,
  });

  if (applicantError || !applicant) {
    console.error('Public Application Error:', applicantError);
    return { success: false, error: applicantError || 'Failed to submit application.' };
  }

  const referenceCode = `APP-${applicant.id.substring(0, 8).toUpperCase()}`;
  const applicantName = `${applicant.first_name} ${applicant.last_name}`.trim();

  // 3. Record admission history
  await insertAdmissionHistory({
    tenantId,
    applicantId: applicant.id,
    fromStage: null,
    toStage: 'Application',
    comment: 'Submitted via Public Admissions Portal',
    createdBy: null,
  });

  // 4. Create 5-stage approval workflow chain for administrative review
  const approvalResults = await createApprovalWorkflowChain(
    tenantId,
    applicant.id,
    applicantName,
    selectedLevel,
    targetStream,
    parsedDocs.length
  );

  const failedApprovals = approvalResults.filter((r) => r.error);
  if (failedApprovals.length > 0) {
    console.error('Failed to create approval requests:', failedApprovals.map((f) => f.error));
  }

  revalidatePortalAndAdmin(tenantSlug);

  // Send application submitted confirmation email
  try {
    const emailContext = await buildEmailContext(
      {
        first_name: applicant.first_name,
        last_name: applicant.last_name,
        reference_code: referenceCode,
        parent_name: applicant.parent_name || 'Parent',
        parent_email: applicant.parent_email || '',
      },
      {
        name: typeof tenantData.name === 'string' ? tenantData.name : 'School',
        slug: typeof tenantData.slug === 'string' ? tenantData.slug : tenantSlug,
      }
    );
    await sendApplicationSubmittedEmail(emailContext);
  } catch (emailError) {
    console.error('Failed to send application submitted email:', emailError);
    // Don't fail the application submission if email fails
  }

  return {
    success: true,
    referenceCode,
    applicantId: applicant.id,
    applicantName,
    approvalStagesCreated: approvalResults.filter((r) => !r.error).length,
    approvalErrors: failedApprovals.map((f) => f.error).filter((msg): msg is string => Boolean(msg)),
  };
}

export async function lookupApplicationStatus(tenantSlug: string, query: string) {
  if (!query || !query.trim()) {
    return { success: false, error: 'Please enter a reference code.' };
  }

  const cleanSlug = String(tenantSlug || '').trim();
  const cleanQuery = query.trim();

  // 1. Resolve tenant_id from slug
  const { data: tenantData, error: tenantError } = await findTenantBySlug(cleanSlug);
  if (tenantError || !tenantData?.id) {
    return { success: false, error: 'School not found.' };
  }
  const tenantId = String(tenantData.id);

  const rawIdPrefix = cleanQuery.toUpperCase().replace(/^APP-/, '').toLowerCase();

  const { data: applicants, error } = await findTenantApplicantsForLookup(tenantId);
  if (error || !applicants || applicants.length === 0) {
    return { success: false, error: 'No matching application found.' };
  }

  const match = applicants.find((app) => {
    const id = String(app.id || '');
    const refCode = `APP-${id.substring(0, 8).toUpperCase()}`;
    const idPrefix = id.substring(0, 8).toLowerCase();
    return (
      cleanQuery.toUpperCase() === refCode ||
      rawIdPrefix === idPrefix ||
      id.toLowerCase() === cleanQuery.toLowerCase()
    );
  });

  if (!match) {
    return { success: false, error: 'No application found with that reference code.' };
  }

  const matchId = String(match.id);
  const parentEmail = match.parent_email ? String(match.parent_email) : null;

  // Fetch tenant-scoped stage history, matched student, and approval workflow in parallel
  const [historyRes, studentRes, approvalRes] = await Promise.all([
    listApplicantHistoryBatch(tenantId, [matchId], 'asc'),
    findStudentForApplicant(tenantId, matchId, parentEmail),
    getApprovalWorkflowByApplicationId(tenantId, matchId),
  ]);

  let liveStudentNumber =
    (match.student_username ? String(match.student_username) : null) ||
    (match.student_id_number ? String(match.student_id_number) : null);
  let liveParentUser =
    parentEmail ||
    (match.parent_username ? String(match.parent_username) : null) ||
    (match.parent_phone ? String(match.parent_phone) : null);

  if (studentRes.data) {
    if (studentRes.data.admission_number) {
      liveStudentNumber = studentRes.data.admission_number;
    }
    if (studentRes.data.guardian_email) {
      liveParentUser = studentRes.data.guardian_email;
    }
  }

  let isStudentPasswordChanged = Boolean(match.student_password_changed);
  let isParentPasswordChanged = Boolean(match.parent_password_changed);

  if (!isStudentPasswordChanged && liveStudentNumber && isValidUuid(liveStudentNumber)) {
    isStudentPasswordChanged = await isProfilePasswordUpdated(tenantId, { id: liveStudentNumber });
  }
  if (!isParentPasswordChanged && liveParentUser && liveParentUser.includes('@')) {
    isParentPasswordChanged = await isProfilePasswordUpdated(tenantId, { email: liveParentUser });
  }

  const history = (historyRes.data || []).map((row) => ({
    id: String(row.id),
    from_stage: row.from_stage ? String(row.from_stage) : null,
    to_stage: String(row.to_stage || ''),
    comment: row.comment ? String(row.comment) : null,
    created_at: serializeIso(row.created_at),
  }));

  const approvalWorkflow = (approvalRes.data || []).map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    status: item.status,
    current_stage: item.current_stage,
    notes: item.notes,
    due_at: serializeIso(item.due_at),
    resolved_at: serializeIso(item.resolved_at),
    created_at: serializeIso(item.created_at),
  }));

  return {
    success: true,
    applicant: {
      id: matchId,
      referenceCode: `APP-${matchId.substring(0, 8).toUpperCase()}`,
      name: `${String(match.first_name || '')} ${String(match.last_name || '')}`.trim(),
      targetGrade: String(match.target_grade || ''),
      stage: String(match.stage || 'Application'),
      appliedDate: serializeIso(match.created_at),
      parentName: String(match.parent_name || ''),
      docsVerified: Boolean(match.docs_verified),
      interviewScore: toNumberOrNull(match.interview_score),
      assessmentScore: toNumberOrNull(match.assessment_score),
      status: String(match.status || 'active'),
      rejectionReason: match.rejection_reason ? String(match.rejection_reason) : null,
      documents: sanitizeDocuments(match.documents),
      interviewDate: serializeIso(match.interview_date),
      interviewLocation: match.interview_location ? String(match.interview_location) : null,
      assessmentDate: serializeIso(match.assessment_date),
      assessmentLocation: match.assessment_location ? String(match.assessment_location) : null,
      assessmentDetails: match.assessment_details || null,
      offerAccepted: Boolean(match.offer_accepted),
      acceptedAt: serializeIso(match.accepted_at),
      parentSignature: match.parent_signature ? String(match.parent_signature) : null,
      offerExpirationDate: serializeIso(match.offer_expiration_date),
      feeBreakdown: match.fee_breakdown || {
        tuitionFee: 4500,
        registrationFee: 500,
        learningMaterials: 800,
        total: 5800,
        currency: 'SLE',
      },
      policyAgreements: match.policy_agreements || null,
      paymentCleared: Boolean(match.payment_cleared),
      receiptNumber: match.receipt_number ? String(match.receipt_number) : null,
      paymentMethod: match.payment_method ? String(match.payment_method) : null,
      paymentReceiptUrl: match.payment_receipt_url ? String(match.payment_receipt_url) : null,
      paymentPhone: match.payment_phone ? String(match.payment_phone) : null,
      transactionId: match.transaction_id ? String(match.transaction_id) : null,
      classArm: match.class_arm ? String(match.class_arm) : null,
      studentIdNumber: match.student_id_number ? String(match.student_id_number) : null,
      studentUsername:
        liveStudentNumber ||
        (match.student_username ? String(match.student_username) : null) ||
        (match.student_id_number ? String(match.student_id_number) : null) ||
        `STU-${matchId.substring(0, 8).toUpperCase()}`,
      studentPasswordChanged: isStudentPasswordChanged,
      parentUsername:
        liveParentUser ||
        (match.parent_username ? String(match.parent_username) : null) ||
        parentEmail ||
        (match.parent_phone ? String(match.parent_phone) : null) ||
        String(match.parent_name || ''),
      parentPasswordChanged: isParentPasswordChanged,
      accountProvisioned: Boolean(match.account_provisioned),
      schoolLevel: match.school_level ? String(match.school_level) : null,
      targetStream: match.target_stream ? String(match.target_stream) : null,
      streamAutoPlaced: Boolean(match.stream_auto_placed),
      streamPlacedAt: serializeIso(match.stream_placed_at),
      beceAggregate: toNumberOrNull(match.bece_aggregate),
      beceSubjects: parseJsonArray(match.bece_subjects),
      wassceCredits: toNumberOrNull(match.wassce_credits),
      wassceSubjects: parseJsonArray(match.wassce_subjects),
      admissionLetterSent: Boolean(match.admission_letter_sent),
      admissionLetterSentAt: serializeIso(match.admission_letter_sent_at),
    },
    history,
    bursarySettings: tenantData.bursary_settings || null,
    approvalWorkflow,
  };
}

export async function resubmitApplication(
  applicantId: string,
  updatedDocuments: UploadedDocument[],
  parentNotes: string
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const { data: applicant, error: fetchErr } = await findApplicantPublicSummary(applicantId);
  if (fetchErr || !applicant) {
    return { success: false, error: 'Applicant record not found.' };
  }

  const tenantId = String(applicant.tenant_id);
  const currentDocs = sanitizeDocuments(applicant.documents);
  const incomingDocs = sanitizeDocuments(updatedDocuments);

  if (Array.isArray(updatedDocuments) && updatedDocuments.length > 0 && incomingDocs.length === 0) {
    return { success: false, error: 'One or more uploaded document links have an unsupported format.' };
  }

  const mergedDocs = [...currentDocs];
  for (const newDoc of incomingDocs) {
    const existingIdx = mergedDocs.findIndex((d) => d.type === newDoc.type);
    if (existingIdx >= 0) {
      mergedDocs[existingIdx] = newDoc;
    } else {
      mergedDocs.push(newDoc);
    }
  }

  const { data: updated, error: updateError } = await updateApplicantScoped(tenantId, applicantId, {
    documents: mergedDocs,
    status: 'active',
    rejection_reason: null,
    docs_verified: false,
  });

  if (updateError || !updated) {
    return { success: false, error: updateError || 'Failed to update application.' };
  }

  const cleanNotes = typeof parentNotes === 'string' ? parentNotes.trim().slice(0, 1000) : '';
  const stage = String(applicant.stage || 'Application');
  const historyRes = await insertAdmissionHistory({
    tenantId,
    applicantId,
    fromStage: 'Rejected',
    toStage: stage,
    comment: cleanNotes
      ? `Resubmitted by parent: ${cleanNotes}`
      : 'Resubmitted with updated documents by parent.',
    createdBy: null,
  });

  revalidatePortalAndAdmin();

  if (historyRes.error) {
    return { success: false, error: 'Application updated, but tracking history failed to record.' };
  }

  // Send resubmission received email
  try {
    const tenantId = typeof applicant.tenant_id === 'string' ? applicant.tenant_id : '';
    const { data: tenantData } = await findTenantById(tenantId);
    if (tenantData) {
      const firstName = typeof applicant.first_name === 'string' ? applicant.first_name : 'N/A';
      const lastName = typeof applicant.last_name === 'string' ? applicant.last_name : '';
      const refId = typeof applicant.id === 'string' ? applicant.id : '';
      const tenantName = typeof tenantData.name === 'string' ? tenantData.name : 'School';
      const tenantSlugValue = typeof tenantData.slug === 'string' ? tenantData.slug : tenantId.substring(0, 8);
      const emailContext = await buildEmailContext(
        {
          first_name: firstName,
          last_name: lastName,
          reference_code: `APP-${refId.substring(0, 8).toUpperCase()}`,
          parent_name: typeof applicant.parent_name === 'string' ? applicant.parent_name : 'Parent',
          parent_email: typeof applicant.parent_email === 'string' ? applicant.parent_email : '',
        },
        {
          name: tenantName,
          slug: tenantSlugValue,
        }
      );
      await sendResubmissionReceivedEmail(emailContext);
    }
  } catch (emailError) {
    console.error('Failed to send resubmission email:', emailError);
    // Don't fail the resubmission if email fails
  }

  return { success: true };
}

export async function acceptAdmissionOffer(
  applicantId: string,
  parentSignature: string,
  policyAgreements?: { codeOfConduct: boolean; medicalConsent: boolean; mediaRelease: boolean }
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const cleanSignature = typeof parentSignature === 'string' ? parentSignature.trim().slice(0, 180) : '';
  if (!cleanSignature) {
    return { success: false, error: 'Parent or guardian signature is required.' };
  }

  const { data: applicant, error: fetchErr } = await findApplicantPublicSummary(applicantId);
  if (fetchErr || !applicant) {
    return { success: false, error: 'Applicant record not found.' };
  }

  const tenantId = String(applicant.tenant_id);
  const acceptedAt = new Date().toISOString();
  const normalizedPolicies = {
    codeOfConduct: policyAgreements ? Boolean(policyAgreements.codeOfConduct) : true,
    medicalConsent: policyAgreements ? Boolean(policyAgreements.medicalConsent) : true,
    mediaRelease: policyAgreements ? Boolean(policyAgreements.mediaRelease) : true,
  };

  const { data: updated, error: updateErr } = await updateApplicantScoped(tenantId, applicantId, {
    offer_accepted: true,
    accepted_at: acceptedAt,
    parent_signature: cleanSignature,
    policy_agreements: normalizedPolicies,
  });

  if (updateErr || !updated) {
    return { success: false, error: updateErr || 'Failed to record offer acceptance.' };
  }

  const parentName = String(applicant.parent_name || 'Parent/Guardian');
  const historyRes = await insertAdmissionHistory({
    tenantId,
    applicantId,
    fromStage: 'Acceptance',
    toStage: 'Acceptance',
    comment: `Provisional Admission Offer formally accepted by parent (${parentName}). Signed: "${cleanSignature}".`,
    createdBy: null,
  });

  revalidatePortalAndAdmin();

  if (historyRes.error) {
    return { success: false, error: 'Offer accepted, but tracking history failed to record.' };
  }

  // Send offer accepted email
  try {
    const tenantId = typeof applicant.tenant_id === 'string' ? applicant.tenant_id : '';
    const { data: tenantData } = await findTenantById(tenantId);
    if (tenantData) {
      const firstName = typeof applicant.first_name === 'string' ? applicant.first_name : '';
      const lastName = typeof applicant.last_name === 'string' ? applicant.last_name : '';
      const refId = typeof applicant.id === 'string' ? applicant.id : '';
      const parentName = typeof applicant.parent_name === 'string' ? applicant.parent_name : '';
      const parentEmail = typeof applicant.parent_email === 'string' ? applicant.parent_email : '';
      const schoolName = typeof tenantData.name === 'string' ? tenantData.name : 'School';
      const schoolSlug = typeof tenantData.slug === 'string' ? tenantData.slug : tenantId.substring(0, 8);

      const emailContext = await buildEmailContext({
        first_name: firstName,
        last_name: lastName,
        reference_code: `APP-${refId.substring(0, 8).toUpperCase()}`,
        parent_name: parentName,
        parent_email: parentEmail,
      }, {
        name: schoolName,
        slug: schoolSlug,
      });
      await sendOfferAcceptedEmail({
        ...emailContext,
        nextSteps: 'The next step is to complete the payment for enrollment fees. Once payment is verified, the enrollment will be finalized and your child will receive their student ID and class assignment.',
      });
    }
  } catch (emailError) {
    console.error('Failed to send offer accepted email:', emailError);
    // Don't fail the acceptance if email fails
  }

  return { success: true };
}

export async function uploadPaymentReceipt(
  applicantId: string,
  receiptUrl: string,
  method: string,
  paymentPhone?: string,
  transactionId?: string
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const cleanUrl = typeof receiptUrl === 'string' ? receiptUrl.trim() : '';
  const cleanTxId = typeof transactionId === 'string' ? transactionId.trim().slice(0, 140) : '';
  const cleanPhone = typeof paymentPhone === 'string' ? paymentPhone.trim().slice(0, 40) : '';
  const cleanMethod = typeof method === 'string' && method.trim() ? method.trim().slice(0, 80) : 'Bank Transfer';

  if (!cleanUrl && !cleanTxId) {
    return { success: false, error: 'Please upload a receipt file or provide a transaction ID.' };
  }
  if (cleanUrl && !isSafeUploadedUrl(cleanUrl)) {
    return { success: false, error: 'Uploaded receipt uses an unsupported file format.' };
  }

  const { data: applicant, error: fetchErr } = await findApplicantPublicSummary(applicantId);
  if (fetchErr || !applicant) {
    return { success: false, error: 'Applicant record not found.' };
  }

  const tenantId = typeof applicant.tenant_id === 'string' ? applicant.tenant_id : '';
  const { data: updated, error: updateErr } = await updateApplicantScoped(tenantId, applicantId, {
    payment_receipt_url: cleanUrl || null,
    payment_method: cleanMethod,
    payment_phone: cleanPhone || null,
    transaction_id: cleanTxId || null,
  });

  if (updateErr || !updated) {
    return { success: false, error: updateErr || 'Failed to upload payment proof.' };
  }

  const parentName = String(applicant.parent_name || 'Parent/Guardian');
  const historyRes = await insertAdmissionHistory({
    tenantId,
    applicantId,
    fromStage: 'Enrollment',
    toStage: 'Enrollment',
    comment: `Proof of payment submitted by parent (${parentName}). Method: ${cleanMethod}. ${cleanPhone ? `Phone: ${cleanPhone}. ` : ''}${cleanTxId ? `TxID: ${cleanTxId}. ` : ''}Awaiting Bursary Clearance.`,
    createdBy: null,
  });

  revalidatePortalAndAdmin();

  if (historyRes.error) {
    return { success: false, error: 'Payment proof saved, but tracking history failed to record.' };
  }

  // Send payment received email
  try {
    const { data: tenantData } = await findTenantById(tenantId);
    if (tenantData) {
      const firstName = typeof applicant.first_name === 'string' ? applicant.first_name : '';
      const lastName = typeof applicant.last_name === 'string' ? applicant.last_name : '';
      const refId = typeof applicant.reference_code === 'string' ? applicant.reference_code : (typeof applicant.id === 'string' ? applicant.id : '');
      const parentName = typeof applicant.parent_name === 'string' ? applicant.parent_name : 'Parent/Guardian';
      const parentEmail = typeof applicant.parent_email === 'string' ? applicant.parent_email : '';
      const schoolName = typeof tenantData.name === 'string' ? tenantData.name : 'School';
      const schoolSlug = typeof tenantData.slug === 'string' ? tenantData.slug : tenantId.substring(0, 8);

      let feeTotal = '5,800';
      if (applicant.fee_breakdown && typeof applicant.fee_breakdown === 'object') {
        const fb = applicant.fee_breakdown as Record<string, unknown>;
        if (typeof fb.total === 'number') {
          feeTotal = String(fb.total);
        } else if (typeof fb.total === 'string') {
          feeTotal = fb.total;
        }
      }

      const paymentRef = cleanTxId || cleanPhone || `PAY-${refId.substring(0, 8).toUpperCase()}`;

      const emailContext = await buildEmailContext({
        first_name: firstName,
        last_name: lastName,
        reference_code: refId,
        parent_name: parentName,
        parent_email: parentEmail,
      }, {
        name: schoolName,
        slug: schoolSlug,
      });
      await sendPaymentReceivedEmail({
        ...emailContext,
        amount: `SLE ${feeTotal}`,
        paymentReference: paymentRef,
        paymentDate: new Date().toLocaleDateString('en-GB'),
      });
    }
  } catch (emailError) {
    console.error('Failed to send payment received email:', emailError);
    // Don't fail the payment upload if email fails
  }

  return { success: true };
}
