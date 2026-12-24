import { SupabaseClient } from '@supabase/supabase-js';
import { ResourceTarget } from './authorization-engine';

/**
 * Unique symbol brand preventing unverified dictionaries from satisfying
 * the TrustedResourceTarget type at compile time and runtime.
 */
export const TRUSTED_TARGET_BRAND = Symbol('TrustedResourceTarget');

export type TrustedResourceTarget = ResourceTarget & {
  readonly [TRUSTED_TARGET_BRAND]: true;
  readonly applicantId?: string;
  readonly status?: string;
};

/**
 * Runtime type guard verifying that a resource target was constructed
 * by an authoritative server-side resource resolver.
 */
export function isTrustedResourceTarget(target: unknown): target is TrustedResourceTarget {
  return (
    typeof target === 'object' &&
    target !== null &&
    (target as Record<symbol, unknown>)[TRUSTED_TARGET_BRAND] === true
  );
}

// ---------------------------------------------------------------------------
// Security Errors for Resource Resolution
// ---------------------------------------------------------------------------

export class ResourceNotFoundError extends Error {
  public readonly code = 'NOT_FOUND';
  public readonly statusCode = 404;
  constructor(resourceType: string, identifier: string) {
    super(`Resource of type '${resourceType}' with identifier '${identifier}' was not found.`);
    this.name = 'ResourceNotFoundError';
  }
}

export class CrossTenantResourceMismatchError extends Error {
  public readonly code = 'CROSS_TENANT_DENIED';
  public readonly statusCode = 403;
  constructor() {
    super('Access denied: Resource does not belong to authorized tenant boundary.');
    this.name = 'CrossTenantResourceMismatchError';
  }
}

export class ResourceResolutionError extends Error {
  public readonly code = 'INVALID_REQUEST';
  public readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ResourceResolutionError';
  }
}

// ---------------------------------------------------------------------------
// Internal Fact Construction Factory
// ---------------------------------------------------------------------------

function createTrustedTarget(target: ResourceTarget & Record<string, unknown>): TrustedResourceTarget {
  return Object.freeze({
    ...target,
    [TRUSTED_TARGET_BRAND]: true as const,
  });
}

// ---------------------------------------------------------------------------
// Authoritative Fact Resolvers
// ---------------------------------------------------------------------------

/**
 * Resolves authoritative tenant facts from public.tenants given an untrusted identifier or slug.
 * Resolver reports database truth; authorization engine evaluates access.
 */
export async function resolveTrustedTenantTarget(
  supabase: SupabaseClient,
  untrustedIdentifierOrSlug: string
): Promise<TrustedResourceTarget> {
  if (!untrustedIdentifierOrSlug || typeof untrustedIdentifierOrSlug !== 'string') {
    throw new ResourceResolutionError('Tenant identifier must be a non-empty string.');
  }

  const identifier = untrustedIdentifierOrSlug.trim();
  // `tenants.id` is UUID-typed. Passing a slug to an `id.eq` branch makes
  // Postgres cast the slug to UUID before it can evaluate the slug branch.
  // Choose the typed column first so slug-based tenant URLs remain valid.
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(identifier);
  const query = supabase
    .from('tenants')
    .select('id, parent_id, type');

  const { data: tenant, error } = await (isUuid
    ? query.eq('id', identifier)
    : query.eq('slug', identifier))
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving tenant: ${error.message}`);
  }

  if (!tenant) {
    throw new ResourceNotFoundError('tenant', untrustedIdentifierOrSlug);
  }

  return createTrustedTarget({
    tenantId: tenant.id,
    organizationId: tenant.parent_id || undefined,
  });
}

/**
 * Resolves authoritative exam session facts from public.exam_sessions.
 * Does NOT perform role checks or cross-tenant rejection; reports database facts.
 */
export async function resolveTrustedExamSessionTarget(
  supabase: SupabaseClient,
  examSessionId: string
): Promise<TrustedResourceTarget> {
  if (!examSessionId || typeof examSessionId !== 'string') {
    throw new ResourceResolutionError('Exam session ID must be a non-empty string.');
  }

  const { data: session, error } = await supabase
    .from('exam_sessions')
    .select('id, tenant_id, academic_year_id, status')
    .eq('id', examSessionId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving exam session: ${error.message}`);
  }

  if (!session) {
    throw new ResourceNotFoundError('exam_session', examSessionId);
  }

  return createTrustedTarget({
    tenantId: session.tenant_id,
    stage: session.status || undefined,
  });
}

/**
 * Resolves authoritative approval request facts from public.approval_requests.
 * Populates submitterId and stage for Separation of Duties (SoD) evaluation.
 */
export async function resolveTrustedExamApprovalTarget(
  supabase: SupabaseClient,
  approvalRequestId: string
): Promise<TrustedResourceTarget> {
  if (!approvalRequestId || typeof approvalRequestId !== 'string') {
    throw new ResourceResolutionError('Approval request ID must be a non-empty string.');
  }

  const { data: approval, error } = await supabase
    .from('approval_requests')
    .select('id, tenant_id, requested_by, status')
    .eq('id', approvalRequestId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving approval request: ${error.message}`);
  }

  if (!approval) {
    throw new ResourceNotFoundError('approval_request', approvalRequestId);
  }

  return createTrustedTarget({
    tenantId: approval.tenant_id,
    submitterId: approval.requested_by || undefined,
    stage: approval.status || undefined,
  });
}

/**
 * Resolves authoritative subject offering facts from public.subject_offerings.
 * Populates departmental and section structural scopes.
 */
export async function resolveTrustedSubjectOfferingTarget(
  supabase: SupabaseClient,
  subjectOfferingId: string
): Promise<TrustedResourceTarget> {
  if (!subjectOfferingId || typeof subjectOfferingId !== 'string') {
    throw new ResourceResolutionError('Subject offering ID must be a non-empty string.');
  }

  const { data: offering, error } = await supabase
    .from('subject_offerings')
    .select('id, tenant_id, section_id, subject_id, subjects(department_id)')
    .eq('id', subjectOfferingId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving subject offering: ${error.message}`);
  }

  if (!offering) {
    throw new ResourceNotFoundError('subject_offering', subjectOfferingId);
  }

  const embeddedSubject = Array.isArray((offering as any).subjects)
    ? (offering as any).subjects[0]
    : (offering as any).subjects;
  const resolvedDepartmentId =
    (offering as any).department_id || embeddedSubject?.department_id || undefined;

  return createTrustedTarget({
    tenantId: offering.tenant_id,
    departmentId: resolvedDepartmentId,
    sectionId: offering.section_id || undefined,
    subjectOfferingId: offering.id,
  });
}

/**
 * Resolves authoritative applicant facts from public.applicants.
 * Does NOT perform authorization or lifecycle validation; reports database truth.
 */
export async function resolveTrustedApplicantTarget(
  supabase: SupabaseClient,
  applicantId: string
): Promise<TrustedResourceTarget> {
  if (!applicantId || typeof applicantId !== 'string') {
    throw new ResourceResolutionError('Applicant ID must be a non-empty string.');
  }

  const { data: applicant, error } = await supabase
    .from('applicants')
    .select('id, tenant_id, stage, status')
    .eq('id', applicantId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving applicant: ${error.message}`);
  }

  if (!applicant) {
    throw new ResourceNotFoundError('applicant', applicantId);
  }

  return createTrustedTarget({
    tenantId: applicant.tenant_id,
    stage: applicant.stage || undefined,
    applicantId: applicant.id,
    status: applicant.status || undefined,
  });
}

/**
 * Resolves authoritative graduation session facts from public.graduation_sessions.
 */
export async function resolveTrustedGraduationSessionTarget(
  supabase: SupabaseClient,
  sessionId: string
): Promise<TrustedResourceTarget> {
  if (!sessionId || typeof sessionId !== 'string') {
    throw new ResourceResolutionError('Graduation session ID must be a non-empty string.');
  }

  const { data: session, error } = await supabase
    .from('graduation_sessions')
    .select('id, tenant_id')
    .eq('id', sessionId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving graduation session: ${error.message}`);
  }

  if (!session) {
    throw new ResourceNotFoundError('graduation_session', sessionId);
  }

  return createTrustedTarget({
    tenantId: session.tenant_id,
  });
}

/**
 * Resolves authoritative graduation candidate facts from public.graduation_candidates.
 */
export async function resolveTrustedGraduationCandidateTarget(
  supabase: SupabaseClient,
  candidateId: string
): Promise<TrustedResourceTarget> {
  if (!candidateId || typeof candidateId !== 'string') {
    throw new ResourceResolutionError('Graduation candidate ID must be a non-empty string.');
  }

  const { data: candidate, error } = await supabase
    .from('graduation_candidates')
    .select('id, tenant_id')
    .eq('id', candidateId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving graduation candidate: ${error.message}`);
  }

  if (!candidate) {
    throw new ResourceNotFoundError('graduation_candidate', candidateId);
  }

  return createTrustedTarget({
    tenantId: candidate.tenant_id,
  });
}

/**
 * Resolves authoritative graduation clearance facts from graduation_clearances.
 */
export async function resolveTrustedGraduationClearanceTarget(
  supabase: SupabaseClient,
  clearanceId: string
): Promise<TrustedResourceTarget> {
  if (!clearanceId || typeof clearanceId !== 'string') {
    throw new ResourceResolutionError('Graduation clearance ID must be a non-empty string.');
  }

  const { data: clearance, error } = await supabase
    .from('graduation_clearances')
    .select('id, tenant_id')
    .eq('id', clearanceId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving graduation clearance: ${error.message}`);
  }

  if (!clearance) {
    throw new ResourceNotFoundError('graduation_clearance', clearanceId);
  }

  return createTrustedTarget({
    tenantId: clearance.tenant_id,
  });
}

/**
 * Resolves authoritative graduation approval facts from graduation_approvals.
 */
export async function resolveTrustedGraduationApprovalTarget(
  supabase: SupabaseClient,
  approvalId: string
): Promise<TrustedResourceTarget> {
  if (!approvalId || typeof approvalId !== 'string') {
    throw new ResourceResolutionError('Graduation approval ID must be a non-empty string.');
  }

  const { data: approval, error } = await supabase
    .from('graduation_approvals')
    .select('id, tenant_id')
    .eq('id', approvalId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving graduation approval: ${error.message}`);
  }

  if (!approval) {
    throw new ResourceNotFoundError('graduation_approval', approvalId);
  }

  return createTrustedTarget({
    tenantId: approval.tenant_id,
  });
}

/**
 * Resolves authoritative certificate facts.
 */
export async function resolveTrustedCertificateTarget(
  supabase: SupabaseClient,
  certificateId: string
): Promise<TrustedResourceTarget> {
  if (!certificateId || typeof certificateId !== 'string') {
    throw new ResourceResolutionError('Certificate ID must be a non-empty string.');
  }

  const { data: certificate, error } = await supabase
    .from('graduation_certificates')
    .select('id, tenant_id')
    .eq('id', certificateId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving certificate: ${error.message}`);
  }

  if (!certificate) {
    throw new ResourceNotFoundError('certificate', certificateId);
  }

  return createTrustedTarget({
    tenantId: certificate.tenant_id,
  });
}

/**
 * Resolves authoritative completion record facts from public.academic_cycle_completions.
 */
export async function resolveTrustedCompletionRecordTarget(
  supabase: SupabaseClient,
  recordId: string
): Promise<TrustedResourceTarget> {
  if (!recordId || typeof recordId !== 'string') {
    throw new ResourceResolutionError('Completion record ID must be a non-empty string.');
  }

  const { data: record, error } = await supabase
    .from('academic_cycle_completions')
    .select('id, tenant_id')
    .eq('id', recordId)
    .maybeSingle();

  if (error) {
    throw new ResourceResolutionError(`Database error resolving completion record: ${error.message}`);
  }

  if (!record) {
    throw new ResourceNotFoundError('completion_record', recordId);
  }

  return createTrustedTarget({
    tenantId: record.tenant_id,
  });
}

/**
 * Resolves authoritative alumni profile facts from public.alumni_profiles.
 */
export async function resolveTrustedAlumniProfileTarget(
  supabase: SupabaseClient,
  alumniId: string
): Promise<TrustedResourceTarget> {
  if (!alumniId || typeof alumniId !== 'string') {
    throw new ResourceResolutionError('Alumni ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('alumni_profiles')
    .select('id, tenant_id')
    .eq('id', alumniId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving alumni profile: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('alumni_profile', alumniId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative alumni request facts from public.alumni_requests.
 */
export async function resolveTrustedAlumniRequestTarget(
  supabase: SupabaseClient,
  requestId: string
): Promise<TrustedResourceTarget> {
  if (!requestId || typeof requestId !== 'string') {
    throw new ResourceResolutionError('Alumni request ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('alumni_requests')
    .select('id, tenant_id')
    .eq('id', requestId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving alumni request: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('alumni_request', requestId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative alumni event facts from public.alumni_events.
 */
export async function resolveTrustedAlumniEventTarget(
  supabase: SupabaseClient,
  eventId: string
): Promise<TrustedResourceTarget> {
  if (!eventId || typeof eventId !== 'string') {
    throw new ResourceResolutionError('Alumni event ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('alumni_events')
    .select('id, tenant_id')
    .eq('id', eventId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving alumni event: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('alumni_event', eventId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative alumni donation facts from public.alumni_donations.
 */
export async function resolveTrustedAlumniDonationTarget(
  supabase: SupabaseClient,
  donationId: string
): Promise<TrustedResourceTarget> {
  if (!donationId || typeof donationId !== 'string') {
    throw new ResourceResolutionError('Alumni donation ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('alumni_donations')
    .select('id, tenant_id')
    .eq('id', donationId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving alumni donation: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('alumni_donation', donationId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative student facts from public.students.
 */
export async function resolveTrustedStudentTarget(
  supabase: SupabaseClient,
  studentId: string
): Promise<TrustedResourceTarget> {
  if (!studentId || typeof studentId !== 'string') {
    throw new ResourceResolutionError('Student ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('students')
    .select('id, tenant_id')
    .eq('id', studentId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving student: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('student', studentId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative student health profile facts from public.student_health_profiles.
 */
export async function resolveTrustedHealthProfileTarget(
  supabase: SupabaseClient,
  profileId: string
): Promise<TrustedResourceTarget> {
  if (!profileId || typeof profileId !== 'string') {
    throw new ResourceResolutionError('Health profile ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('student_health_profiles')
    .select('id, tenant_id')
    .eq('id', profileId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving health profile: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('health_profile', profileId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative student allergy facts from public.student_allergies.
 */
export async function resolveTrustedStudentAllergyTarget(
  supabase: SupabaseClient,
  allergyId: string
): Promise<TrustedResourceTarget> {
  if (!allergyId || typeof allergyId !== 'string') {
    throw new ResourceResolutionError('Allergy ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('student_allergies')
    .select('id, tenant_id')
    .eq('id', allergyId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving student allergy: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('student_allergy', allergyId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative clinic visit facts from public.clinic_visits.
 */
export async function resolveTrustedClinicVisitTarget(
  supabase: SupabaseClient,
  visitId: string
): Promise<TrustedResourceTarget> {
  if (!visitId || typeof visitId !== 'string') {
    throw new ResourceResolutionError('Clinic visit ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('clinic_visits')
    .select('id, tenant_id')
    .eq('id', visitId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving clinic visit: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('clinic_visit', visitId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative student medication facts from public.student_medications.
 */
export async function resolveTrustedStudentMedicationTarget(
  supabase: SupabaseClient,
  medicationId: string
): Promise<TrustedResourceTarget> {
  if (!medicationId || typeof medicationId !== 'string') {
    throw new ResourceResolutionError('Medication ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('student_medications')
    .select('id, tenant_id')
    .eq('id', medicationId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving student medication: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('student_medication', medicationId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative student immunization facts from public.student_immunizations.
 */
export async function resolveTrustedStudentImmunizationTarget(
  supabase: SupabaseClient,
  immunizationId: string
): Promise<TrustedResourceTarget> {
  if (!immunizationId || typeof immunizationId !== 'string') {
    throw new ResourceResolutionError('Immunization ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('student_immunizations')
    .select('id, tenant_id')
    .eq('id', immunizationId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving student immunization: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('student_immunization', immunizationId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative teacher/staff facts from public.teachers.
 */
export async function resolveTrustedTeacherTarget(
  supabase: SupabaseClient,
  teacherId: string
): Promise<TrustedResourceTarget> {
  if (!teacherId || typeof teacherId !== 'string') {
    throw new ResourceResolutionError('Teacher ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('teachers')
    .select('id, tenant_id')
    .eq('id', teacherId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving teacher: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('teacher', teacherId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative parent/guardian facts from public.parents.
 */
export async function resolveTrustedParentTarget(
  supabase: SupabaseClient,
  parentId: string
): Promise<TrustedResourceTarget> {
  if (!parentId || typeof parentId !== 'string') {
    throw new ResourceResolutionError('Parent ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('parents')
    .select('id, tenant_id')
    .eq('id', parentId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving parent: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('parent', parentId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

/**
 * Resolves authoritative school document facts from public.school_documents.
 */
export async function resolveTrustedSchoolDocumentTarget(
  supabase: SupabaseClient,
  documentId: string
): Promise<TrustedResourceTarget> {
  if (!documentId || typeof documentId !== 'string') {
    throw new ResourceResolutionError('Document ID must be a non-empty string.');
  }
  const { data, error } = await supabase
    .from('school_documents')
    .select('id, tenant_id')
    .eq('id', documentId)
    .maybeSingle();
  if (error) throw new ResourceResolutionError(`Database error resolving school document: ${error.message}`);
  if (!data) throw new ResourceNotFoundError('school_document', documentId);
  return createTrustedTarget({ tenantId: data.tenant_id });
}

export type SupportedResourceType =
  | 'tenant'
  | 'exam_session'
  | 'exam_approval'
  | 'subject_offering'
  | 'applicant'
  | 'graduation_session'
  | 'graduation_candidate'
  | 'graduation_clearance'
  | 'graduation_approval'
  | 'certificate'
  | 'completion_record'
  | 'alumni_profile'
  | 'alumni_request'
  | 'alumni_event'
  | 'alumni_donation'
  | 'student'
  | 'health_profile'
  | 'student_allergy'
  | 'clinic_visit'
  | 'student_medication'
  | 'student_immunization'
  | 'teacher'
  | 'parent'
  | 'school_document';

/**
 * Unified dispatcher to resolve an authoritative TrustedResourceTarget
 * given an untrusted type and identifier.
 */
export async function resolveTrustedResourceTarget(
  supabase: SupabaseClient,
  request: { type: SupportedResourceType; id: string }
): Promise<TrustedResourceTarget> {
  switch (request.type) {
    case 'tenant':
      return resolveTrustedTenantTarget(supabase, request.id);
    case 'exam_session':
      return resolveTrustedExamSessionTarget(supabase, request.id);
    case 'exam_approval':
      return resolveTrustedExamApprovalTarget(supabase, request.id);
    case 'subject_offering':
      return resolveTrustedSubjectOfferingTarget(supabase, request.id);
    case 'applicant':
      return resolveTrustedApplicantTarget(supabase, request.id);
    case 'graduation_session':
      return resolveTrustedGraduationSessionTarget(supabase, request.id);
    case 'graduation_candidate':
      return resolveTrustedGraduationCandidateTarget(supabase, request.id);
    case 'graduation_clearance':
      return resolveTrustedGraduationClearanceTarget(supabase, request.id);
    case 'graduation_approval':
      return resolveTrustedGraduationApprovalTarget(supabase, request.id);
    case 'certificate':
      return resolveTrustedCertificateTarget(supabase, request.id);
    case 'completion_record':
      return resolveTrustedCompletionRecordTarget(supabase, request.id);
    case 'alumni_profile':
      return resolveTrustedAlumniProfileTarget(supabase, request.id);
    case 'alumni_request':
      return resolveTrustedAlumniRequestTarget(supabase, request.id);
    case 'alumni_event':
      return resolveTrustedAlumniEventTarget(supabase, request.id);
    case 'alumni_donation':
      return resolveTrustedAlumniDonationTarget(supabase, request.id);
    case 'student':
      return resolveTrustedStudentTarget(supabase, request.id);
    case 'health_profile':
      return resolveTrustedHealthProfileTarget(supabase, request.id);
    case 'student_allergy':
      return resolveTrustedStudentAllergyTarget(supabase, request.id);
    case 'clinic_visit':
      return resolveTrustedClinicVisitTarget(supabase, request.id);
    case 'student_medication':
      return resolveTrustedStudentMedicationTarget(supabase, request.id);
    case 'student_immunization':
      return resolveTrustedStudentImmunizationTarget(supabase, request.id);
    case 'teacher':
      return resolveTrustedTeacherTarget(supabase, request.id);
    case 'parent':
      return resolveTrustedParentTarget(supabase, request.id);
    case 'school_document':
      return resolveTrustedSchoolDocumentTarget(supabase, request.id);
    default:
      throw new ResourceResolutionError(`Unsupported resource type: ${(request as any).type}`);
  }
}

