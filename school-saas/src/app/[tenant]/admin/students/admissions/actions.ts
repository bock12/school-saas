'use server';

import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { sanitizeProfileAvatarUrl } from '@/lib/utils/avatar-crop';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import type { CanonicalPermission } from '@/lib/auth/permissions-registry';
import {
  callEnrollApplicantRpc,
  findApplicantById,
  findStudentForApplicant,
  findTenantBySlug,
  findTenantById,
  insertAdmissionHistory,
  insertApplicant,
  insertStudentRecord,
  isValidUuid,
  serializeIso,
  toNumberOrNull,
  updateApplicantScoped,
  updateTenantBursary,
} from '@/lib/db/admissions-db';
import type { Applicant, ApplicantHistoryItem, ApplicantStage } from './types';
import type { DbRow } from '@/lib/db/admissions-db';
import { createAdminClient } from '@/lib/supabase/admin';
import { provisionApplicantAuth } from '@/app/[tenant]/login/provision-auth';
import {
  sendDocumentVerificationEmail,
  sendInterviewScheduledEmail,
  sendInterviewCompletedEmail,
  sendOfferGeneratedEmail,
  sendOfferAcceptedEmail,
  sendPaymentReceivedEmail,
  sendPaymentClearedEmail,
  sendApplicationRejectedEmail,
  sendAssessmentScheduledEmail,
  buildEmailContext,
  type EmailContext,
} from '@/lib/admissions/admission-emails';

const VALID_PIPELINE_STAGES = new Set<ApplicantStage>([
  'Application',
  'Verification',
  'Interview',
  'Assessment',
  'Acceptance',
  'Enrollment',
  'Allocation',
]);

const DEFAULT_INTERVIEW_LOCATION = 'Admissions Office, Main Campus';
const DEFAULT_ASSESSMENT_LOCATION = 'Computer Lab, Main Campus';

function normalizeTimestamp(raw: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function formatUtcReadable(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return (
    parsed.toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }) + ' UTC'
  );
}

function normalizeScore(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) return null;
  return Math.round(num * 100) / 100;
}

function sanitizeText(value: unknown, maxLength = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function revalidateAdmissionsPaths(tenantSlug: string, includeStudents = false) {
  const slug = tenantSlug.trim();
  if (!slug) return;
  revalidatePath(`/${slug}/admin/students/admissions`);
  revalidatePath(`/${slug}/admin/students/applications`);
  revalidatePath(`/${slug}/admin/applicants`);
  revalidatePath('/[tenant]/admin/applicants/[id]', 'page');
  revalidatePath(`/${slug}/apply/status`);
  if (includeStudents) {
    revalidatePath(`/${slug}/admin/students`);
  }
}

async function fetchTenantForApplicant(tenantId: string): Promise<{ ok: true; name: string; slug: string } | { ok: false; error: string }> {
  const { data: tenantData } = await findTenantBySlugFromId(tenantId);
  if (!tenantData) {
    return { ok: false, error: 'Tenant not found.' };
  }
  return { ok: true, name: typeof tenantData.name === 'string' ? tenantData.name : 'School', slug: typeof tenantData.slug === 'string' ? tenantData.slug : 'school' };
}

async function findTenantBySlugFromId(tenantId: string): Promise<{ data: DbRow | null; error: string | null }> {
  return await findTenantById(tenantId);
}

type DbRowApplicant = DbRow & {
  id?: string;
  first_name?: string;
  last_name?: string;
  parent_name?: string;
  parent_email?: string;
  class_arm?: string;
  stage?: string;
  status?: string;
};

function generateReferenceCode(id: string | undefined): string {
  return id ? `APP-${id.substring(0, 8).toUpperCase()}` : 'APP-UNKNOWN';
}

async function buildAdminEmailContext(applicant: DbRowApplicant, tenantId: string): Promise<EmailContext | null> {
  const tenant = await fetchTenantForApplicant(tenantId);
  if (!tenant.ok) return null;

  const firstName = typeof applicant.first_name === 'string' ? applicant.first_name : 'N/A';
  const lastName = typeof applicant.last_name === 'string' ? applicant.last_name : '';
  const referenceCode = generateReferenceCode(typeof applicant.id === 'string' ? applicant.id : undefined);
  const parentName = typeof applicant.parent_name === 'string' ? applicant.parent_name : 'Parent';
  const parentEmail = typeof applicant.parent_email === 'string' ? applicant.parent_email : '';

  if (!parentEmail) {
    return null;
  }

  const applicantName = `${firstName} ${lastName}`.trim();

  return await buildEmailContext({
    first_name: firstName,
    last_name: lastName,
    reference_code: referenceCode,
    parent_name: parentName,
    parent_email: parentEmail,
  }, {
    name: tenant.name,
    slug: tenant.slug,
  });
}

async function authorizeAdmissionsTenant(
  tenantSlug: string,
  permission: CanonicalPermission
) {
  const auth = await authorizeServerAction({
    permission,
    requestedTenantSlug: tenantSlug,
  });

  if (!auth.ok) {
    return { ok: false as const, error: auth.error || 'Unauthorized.' };
  }

  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return { ok: false as const, error: 'Tenant not found.' };
  }

  return {
    ok: true as const,
    userId: auth.user.id,
    tenantId,
    supabase: auth.supabase,
  };
}

async function recordHistory(
  entry: {
    tenantId: string;
    applicantId: string;
    fromStage: string | null;
    toStage: string;
    comment: string;
    createdBy: string | null;
  },
  fallbackClient: SupabaseClient
): Promise<{ ok: true; entry: ApplicantHistoryItem } | { ok: false; error: string }> {
  const { data, error } = await insertAdmissionHistory(entry, fallbackClient);
  if (error || !data) {
    console.error('[Admissions] Failed to insert admission_history:', error);
    return {
      ok: false,
      error: error || 'Failed to record admission tracking update.',
    };
  }

  return {
    ok: true,
    entry: {
      id: data.id,
      fromStage: data.from_stage ?? null,
      toStage: data.to_stage,
      comment: data.comment || entry.comment,
      createdAt: data.created_at,
    },
  };
}

function generateSecureTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const nums = '23456789';
  const special = '!@#$%^&*';
  const all = upper + lower + nums + special;

  const chars: string[] = [
    upper[randomInt(upper.length)],
    lower[randomInt(lower.length)],
    nums[randomInt(nums.length)],
    special[randomInt(special.length)],
  ];

  for (let i = chars.length; i < 12; i++) {
    chars.push(all[randomInt(all.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

function generateMatriculationNumber(): string {
  return `STU-${new Date().getFullYear()}-${randomInt(100000, 999999)}`;
}

export async function createApplicant(formData: FormData) {
  const tenant = sanitizeText(formData.get('tenant'), 120);
  const auth = await authorizeAdmissionsTenant(tenant, 'admissions.applicants.create');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const firstName = sanitizeText(formData.get('first_name'), 120);
  const lastName = sanitizeText(formData.get('last_name'), 120);
  const dob = sanitizeText(formData.get('dob'), 30);
  const targetGrade = sanitizeText(formData.get('target_grade'), 80);

  if (!firstName || !lastName || !dob || !targetGrade) {
    return { success: false, error: 'Missing required applicant fields.' };
  }

  const { data: applicant, error: applicantError } = await insertApplicant(
    {
      tenant_id: auth.tenantId,
      first_name: firstName,
      last_name: lastName,
      dob,
      gender: (() => {
        const g = (sanitizeText(formData.get('gender'), 30) || '').toLowerCase();
        if (g === 'male' || g === 'm') return 'male';
        if (g === 'female' || g === 'f') return 'female';
        if (g === 'other') return 'other';
        return null;
      })(),
      blood_group: sanitizeText(formData.get('blood_group'), 10) || null,
      nin: sanitizeText(formData.get('nin'), 60) || null,
      email: sanitizeText(formData.get('email'), 180) || null,
      phone: sanitizeText(formData.get('phone'), 40) || null,
      address: sanitizeText(formData.get('address'), 300),
      city: sanitizeText(formData.get('city'), 120),
      target_grade: targetGrade,
      previous_school: sanitizeText(formData.get('previous_school'), 200) || null,
      parent_name: sanitizeText(formData.get('parent_name'), 160),
      parent_phone: sanitizeText(formData.get('parent_phone'), 40),
      parent_email: sanitizeText(formData.get('parent_email'), 180),
      parent_relation: sanitizeText(formData.get('parent_relation'), 60),
      avatar_url: sanitizeProfileAvatarUrl(formData.get('avatar_url')),
      stage: 'Application',
      status: 'active',
      source: 'admin',
    },
    auth.supabase
  );

  if (applicantError || !applicant) {
    console.error('[Admissions] Error adding applicant:', applicantError);
    return { success: false, error: applicantError || 'Failed to add applicant.' };
  }

  revalidateAdmissionsPaths(tenant);
  return { success: true, applicantId: applicant.id };
}

export async function progressApplicantStage(
  tenantSlug: string,
  applicantId: string,
  _fromStage: string,
  toStage: string,
  comment: string,
  scores?: {
    interviewScore?: number | null;
    assessmentScore?: number | null;
    assessmentDetails?: {
      mathScore?: number;
      englishScore?: number;
      scienceScore?: number;
      overallScore?: number;
    } | null;
    paymentCleared?: boolean;
    receiptNumber?: string;
    paymentMethod?: string;
    docsVerified?: boolean;
  }
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  if (!VALID_PIPELINE_STAGES.has(toStage as ApplicantStage)) {
    return { success: false, error: 'Invalid target pipeline stage.' };
  }

  const requiredPermission: CanonicalPermission =
    toStage === 'Allocation'
      ? 'admissions.applicants.enroll'
      : toStage === 'Acceptance'
      ? 'admissions.applicants.approve'
      : 'admissions.applicants.manage';

  const auth = await authorizeAdmissionsTenant(tenantSlug, requiredPermission);
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: existing, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );

  if (fetchError) return { success: false, error: fetchError };
  if (!existing) return { success: false, error: 'Applicant record not found.' };

  const currentStage = String(existing.stage || 'Application');
  if (existing.status === 'enrolled' && toStage !== 'Allocation') {
    return { success: false, error: 'Enrolled applicants cannot be moved back in the pipeline.' };
  }

  const updatePayload: Record<string, unknown> = {
    stage: toStage,
    status: 'active',
    rejection_reason: null,
  };

  if (scores?.interviewScore !== undefined && scores.interviewScore !== null) {
    const normalized = normalizeScore(scores.interviewScore);
    if (normalized === null) {
      return { success: false, error: 'Interview score must be a number between 0 and 100.' };
    }
    updatePayload.interview_score = normalized;
  }

  if (scores?.assessmentScore !== undefined && scores.assessmentScore !== null) {
    const normalized = normalizeScore(scores.assessmentScore);
    if (normalized === null) {
      return { success: false, error: 'Assessment score must be a number between 0 and 100.' };
    }
    updatePayload.assessment_score = normalized;
  }

  if (scores?.assessmentDetails !== undefined && scores.assessmentDetails !== null) {
    const math = normalizeScore(scores.assessmentDetails.mathScore);
    const english = normalizeScore(scores.assessmentDetails.englishScore);
    const science = normalizeScore(scores.assessmentDetails.scienceScore);
    const overall = normalizeScore(scores.assessmentDetails.overallScore);
    updatePayload.assessment_details = {
      ...(math !== null ? { mathScore: math } : {}),
      ...(english !== null ? { englishScore: english } : {}),
      ...(science !== null ? { scienceScore: science } : {}),
      ...(overall !== null ? { overallScore: overall } : {}),
    };
  }

  if (scores?.docsVerified !== undefined) {
    updatePayload.docs_verified = Boolean(scores.docsVerified);
  } else if (currentStage === 'Verification' && toStage === 'Interview') {
    updatePayload.docs_verified = true;
  }

  if (scores?.paymentCleared !== undefined) {
    updatePayload.payment_cleared = Boolean(scores.paymentCleared);
  }
  if (scores?.receiptNumber !== undefined && scores.receiptNumber.trim()) {
    updatePayload.receipt_number = sanitizeText(scores.receiptNumber, 120);
  }
  if (scores?.paymentMethod !== undefined && scores.paymentMethod.trim()) {
    updatePayload.payment_method = sanitizeText(scores.paymentMethod, 80);
  }

  // Advancing Enrollment -> Allocation moves the applicant into Stage 7 (Allocation)
  // with status 'active' and recorded fee clearance so the admin can review and assign
  // a class arm in allocateAndMatriculateApplicant (which creates the student record).
  const { data: updated, error: updateError } = await updateApplicantScoped(
    auth.tenantId,
    applicantId,
    updatePayload,
    auth.supabase
  );

  if (updateError) {
    console.error('[Admissions] Error updating applicant stage:', updateError);
    return { success: false, error: updateError };
  }
  if (!updated) {
    return { success: false, error: 'Applicant record could not be updated.' };
  }

  const cleanComment =
    sanitizeText(comment, 1000) || `Approved and advanced from ${currentStage} to ${toStage}.`;

  const historyResult = await recordHistory(
    {
      tenantId: auth.tenantId,
      applicantId,
      fromStage: currentStage,
      toStage,
      comment: cleanComment,
      createdBy: auth.userId,
    },
    auth.supabase
  );

  revalidateAdmissionsPaths(tenantSlug);

  if (!historyResult.ok) {
    return {
      success: false,
      error: `Stage updated to ${toStage}, but tracking history failed to record: ${historyResult.error}`,
    };
  }

  await sendStageTransitionEmail(existing, toStage, cleanComment, tenantSlug);

  return {
    success: true,
    stage: String(updated.stage) as ApplicantStage,
    status: String(updated.status || 'active') as 'active' | 'rejected' | 'enrolled',
    docsVerified: Boolean(updated.docs_verified),
    paymentCleared: Boolean(updated.payment_cleared),
    receiptNumber: updated.receipt_number ? String(updated.receipt_number) : undefined,
    paymentMethod: updated.payment_method ? String(updated.payment_method) : undefined,
    interviewScore: toNumberOrNull(updated.interview_score),
    assessmentScore: toNumberOrNull(updated.assessment_score),
    assessmentDetails: (updated.assessment_details as Applicant['assessmentDetails']) || undefined,
    comment: cleanComment,
    historyEntry: historyResult.entry,
  };
}

async function sendStageTransitionEmail(
  existing: DbRowApplicant,
  toStage: string,
  comment: string,
  tenantSlug: string
) {
  if (!existing.parent_email) return;

  const tenantResult = await findTenantBySlug(tenantSlug);
  if (!tenantResult.data) return;
  const tenant = tenantResult.data;
  const tenantName = typeof tenant.name === 'string' ? tenant.name : 'School';
  const tenantSlugValue = typeof tenant.slug === 'string' ? tenant.slug : tenantSlug;

  const referenceCode = generateReferenceCode(existing.id);
  const emailContext = await buildEmailContext({
    first_name: existing.first_name || 'N/A',
    last_name: existing.last_name || '',
    reference_code: referenceCode,
    parent_name: existing.parent_name || 'Parent',
    parent_email: existing.parent_email,
  }, {
    name: tenantName,
    slug: tenantSlugValue,
  });

  try {
    switch (toStage) {
      case 'Verification':
        await sendDocumentVerificationEmail(emailContext);
        break;
      case 'Interview':
        await sendInterviewScheduledEmail({
          ...emailContext,
          interviewDate: new Date().toISOString(),
          interviewTime: new Date().toISOString(),
          interviewLocation: DEFAULT_INTERVIEW_LOCATION,
          interviewType: 'physical',
        });
        break;
      case 'Acceptance':
      case 'Offer':
        await sendOfferGeneratedEmail({
          ...emailContext,
          offerType: 'admission',
          offerDetails: comment,
        });
        break;
      case 'Allocation':
        await sendPaymentClearedEmail({
          ...emailContext,
          enrollmentDate: new Date().toISOString(),
          studentId: existing.id || 'UNKNOWN',
          classArm: existing.class_arm || '',
        });
        break;
      case 'Rejected':
        await sendApplicationRejectedEmail({
          ...emailContext,
          rejectionReason: comment,
        });
        break;
    }
  } catch (emailError) {
    console.error(`[Admissions] Email notification failed for stage ${toStage}:`, emailError);
  }
}

export async function scheduleApplicantInterview(
  tenantSlug: string,
  applicantId: string,
  interviewDate: string,
  interviewLocation: string,
  notes: string
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const normalizedIso = normalizeTimestamp(interviewDate);
  if (!normalizedIso) {
    return { success: false, error: 'Please provide a valid interview date and time.' };
  }

  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.evaluate');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: existing, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );

  if (fetchError) return { success: false, error: fetchError };
  if (!existing) return { success: false, error: 'Applicant record not found.' };

  const cleanLocation = sanitizeText(interviewLocation, 240) || DEFAULT_INTERVIEW_LOCATION;
  const cleanNotes = sanitizeText(notes, 600);
  const wasRescheduled = Boolean(existing.interview_date);

  const { data: updated, error: updateError } = await updateApplicantScoped(
    auth.tenantId,
    applicantId,
    {
      interview_date: normalizedIso,
      interview_location: cleanLocation,
    },
    auth.supabase
  );

  if (updateError) {
    console.error('[Admissions] Error scheduling interview:', updateError);
    return { success: false, error: updateError };
  }
  if (!updated) {
    return { success: false, error: 'Applicant record could not be updated.' };
  }

  const savedIso = serializeIso(updated.interview_date) || normalizedIso;
  const stage = existing.stage ? String(existing.stage) : 'Interview';
  const actionLabel = wasRescheduled ? 'Interview rescheduled' : 'Interview scheduled';
  const comment = `${actionLabel} for ${formatUtcReadable(savedIso)} at ${cleanLocation}.${cleanNotes ? ` Note: ${cleanNotes}` : ''}`;

  const historyResult = await recordHistory(
    {
      tenantId: auth.tenantId,
      applicantId,
      fromStage: stage,
      toStage: stage,
      comment,
      createdBy: auth.userId,
    },
    auth.supabase
  );

  revalidateAdmissionsPaths(tenantSlug);

  if (!historyResult.ok) {
    return {
      success: false,
      error: `Interview date saved, but tracking history failed to record: ${historyResult.error}`,
    };
  }

  const emailSent = await sendInterviewEmail(existing, savedIso, cleanLocation, tenantSlug);

  return {
    success: true,
    interviewDate: savedIso,
    interviewLocation: cleanLocation,
    comment,
    historyEntry: historyResult.entry,
    emailSent,
  };
}

async function sendInterviewEmail(
  existing: { first_name?: string; last_name?: string; parent_email?: string; parent_name?: string; id?: string },
  interviewDate: string,
  interviewLocation: string,
  tenantSlug: string
) {
  if (!existing.parent_email) return false;

  const tenantResult = await findTenantBySlug(tenantSlug);
  if (!tenantResult.data) return false;
  const tenant = tenantResult.data;
  const tenantName = typeof tenant.name === 'string' ? tenant.name : 'School';
  const tenantSlugValue = typeof tenant.slug === 'string' ? tenant.slug : tenantSlug;

  const referenceCode = generateReferenceCode(existing.id);
  const emailContext = await buildEmailContext({
    first_name: existing.first_name || 'N/A',
    last_name: existing.last_name || '',
    reference_code: referenceCode,
    parent_name: existing.parent_name || 'Parent',
    parent_email: existing.parent_email,
  }, {
    name: tenantName,
    slug: tenantSlugValue,
  });

  try {
    await sendInterviewScheduledEmail({
      ...emailContext,
      interviewDate,
      interviewTime: interviewDate,
      interviewLocation,
      interviewType: 'physical',
    });
    return true;
  } catch (err) {
    console.error('[Admissions] Interview scheduled email failed:', err);
    return false;
  }
}

export async function scheduleApplicantAssessment(
  tenantSlug: string,
  applicantId: string,
  assessmentDate: string,
  assessmentLocation: string,
  notes: string
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const normalizedIso = normalizeTimestamp(assessmentDate);
  if (!normalizedIso) {
    return { success: false, error: 'Please provide a valid entrance exam date and time.' };
  }

  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.evaluate');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: existing, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );

  if (fetchError) return { success: false, error: fetchError };
  if (!existing) return { success: false, error: 'Applicant record not found.' };

  const cleanLocation = sanitizeText(assessmentLocation, 240) || DEFAULT_ASSESSMENT_LOCATION;
  const cleanNotes = sanitizeText(notes, 600);
  const wasRescheduled = Boolean(existing.assessment_date);

  const { data: updated, error: updateError } = await updateApplicantScoped(
    auth.tenantId,
    applicantId,
    {
      assessment_date: normalizedIso,
      assessment_location: cleanLocation,
    },
    auth.supabase
  );

  if (updateError) {
    console.error('[Admissions] Error scheduling assessment:', updateError);
    return { success: false, error: updateError };
  }
  if (!updated) {
    return { success: false, error: 'Applicant record could not be updated.' };
  }

  const savedIso = serializeIso(updated.assessment_date) || normalizedIso;
  const stage = existing.stage ? String(existing.stage) : 'Assessment';
  const actionLabel = wasRescheduled ? 'Entrance exam rescheduled' : 'Entrance exam scheduled';
  const comment = `${actionLabel} for ${formatUtcReadable(savedIso)} at ${cleanLocation}.${cleanNotes ? ` Note: ${cleanNotes}` : ''}`;

  const historyResult = await recordHistory(
    {
      tenantId: auth.tenantId,
      applicantId,
      fromStage: stage,
      toStage: stage,
      comment,
      createdBy: auth.userId,
    },
    auth.supabase
  );

  revalidateAdmissionsPaths(tenantSlug);

  if (!historyResult.ok) {
    return {
      success: false,
      error: `Exam date saved, but tracking history failed to record: ${historyResult.error}`,
    };
  }

  const emailSent = await sendAssessmentEmail(existing, savedIso, cleanLocation, tenantSlug);

  return {
    success: true,
    assessmentDate: savedIso,
    assessmentLocation: cleanLocation,
    comment,
    historyEntry: historyResult.entry,
    emailSent,
  };
}

async function sendAssessmentEmail(
  existing: { first_name?: string; last_name?: string; parent_email?: string; parent_name?: string; id?: string },
  assessmentDate: string,
  assessmentLocation: string,
  tenantSlug: string
) {
  if (!existing.parent_email) return false;

  const tenantResult = await findTenantBySlug(tenantSlug);
  if (!tenantResult.data) return false;
  const tenant = tenantResult.data;
  const tenantName = typeof tenant.name === 'string' ? tenant.name : 'School';
  const tenantSlugValue = typeof tenant.slug === 'string' ? tenant.slug : tenantSlug;

  const referenceCode = generateReferenceCode(existing.id);
  const emailContext = await buildEmailContext({
    first_name: existing.first_name || 'N/A',
    last_name: existing.last_name || '',
    reference_code: referenceCode,
    parent_name: existing.parent_name || 'Parent',
    parent_email: existing.parent_email,
  }, {
    name: tenantName,
    slug: tenantSlugValue,
  });

  try {
    await sendAssessmentScheduledEmail({
      ...emailContext,
      assessmentDate: assessmentDate,
      assessmentTime: assessmentDate,
      assessmentLocation: assessmentLocation,
      assessmentType: 'entrance_exam',
    });
    return true;
  } catch (err) {
    console.error('[Admissions] Assessment scheduled email failed:', err);
    return false;
  }
}

export async function saveApplicantEvaluation(
  tenantSlug: string,
  applicantId: string,
  payload: {
    interviewScore?: number | null;
    assessmentScore?: number | null;
    assessmentDetails?: {
      mathScore?: number;
      englishScore?: number;
      scienceScore?: number;
      overallScore?: number;
    } | null;
    notes?: string;
  }
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.evaluate');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: existing, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );

  if (fetchError) return { success: false, error: fetchError };
  if (!existing) return { success: false, error: 'Applicant record not found.' };
  if (existing.status === 'rejected') {
    return { success: false, error: 'Cannot record evaluation scores for a rejected applicant.' };
  }

  const updatePayload: Record<string, unknown> = {};
  const summaryParts: string[] = [];

  if (payload.interviewScore !== undefined && payload.interviewScore !== null) {
    const score = normalizeScore(payload.interviewScore);
    if (score === null) {
      return { success: false, error: 'Interview score must be between 0 and 100.' };
    }
    updatePayload.interview_score = score;
    summaryParts.push(`Interview score saved: ${score}%`);
  }

  if (payload.assessmentDetails) {
    const math = normalizeScore(payload.assessmentDetails.mathScore);
    const english = normalizeScore(payload.assessmentDetails.englishScore);
    const science = normalizeScore(payload.assessmentDetails.scienceScore);
    const overall =
      normalizeScore(payload.assessmentScore) ??
      normalizeScore(payload.assessmentDetails.overallScore);

    if (overall === null && math === null && english === null && science === null) {
      return { success: false, error: 'Please provide at least one valid score between 0 and 100.' };
    }

    const parts = [math, english, science].filter((v): v is number => v !== null);
    const computedOverall =
      overall ?? (parts.length > 0 ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : 0);

    updatePayload.assessment_score = computedOverall;
    updatePayload.assessment_details = {
      ...(math !== null ? { mathScore: math } : {}),
      ...(english !== null ? { englishScore: english } : {}),
      ...(science !== null ? { scienceScore: science } : {}),
      overallScore: computedOverall,
    };
    summaryParts.push(
      `Exam score saved: ${computedOverall}%${parts.length > 0 ? ` (Math ${math ?? '-'}%, English ${english ?? '-'}%, Science ${science ?? '-'}%)` : ''}`
    );
  } else if (payload.assessmentScore !== undefined && payload.assessmentScore !== null) {
    const score = normalizeScore(payload.assessmentScore);
    if (score === null) {
      return { success: false, error: 'Assessment score must be between 0 and 100.' };
    }
    updatePayload.assessment_score = score;
    summaryParts.push(`Exam score saved: ${score}%`);
  }

  if (Object.keys(updatePayload).length === 0) {
    return { success: false, error: 'No score values provided to save.' };
  }

  const { data: updated, error: updateError } = await updateApplicantScoped(
    auth.tenantId,
    applicantId,
    updatePayload,
    auth.supabase
  );

  if (updateError) return { success: false, error: updateError };
  if (!updated) return { success: false, error: 'Applicant record could not be updated.' };

  const cleanNotes = sanitizeText(payload.notes, 500);
  const stage = existing.stage ? String(existing.stage) : 'Interview';
  const comment = `${summaryParts.join('. ')}.${cleanNotes ? ` Note: ${cleanNotes}` : ''}`;

  const historyResult = await recordHistory(
    {
      tenantId: auth.tenantId,
      applicantId,
      fromStage: stage,
      toStage: stage,
      comment,
      createdBy: auth.userId,
    },
    auth.supabase
  );

  revalidateAdmissionsPaths(tenantSlug);

  if (!historyResult.ok) {
    return {
      success: false,
      error: `Score saved, but tracking history failed to record: ${historyResult.error}`,
    };
  }

  return {
    success: true,
    interviewScore: toNumberOrNull(updated.interview_score),
    assessmentScore: toNumberOrNull(updated.assessment_score),
    assessmentDetails: (updated.assessment_details as Applicant['assessmentDetails']) || undefined,
    comment,
    historyEntry: historyResult.entry,
  };
}

export async function rejectApplicant(
  tenantSlug: string,
  applicantId: string,
  rejectionReason: string
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const cleanReason = sanitizeText(rejectionReason, 1000);
  if (!cleanReason) {
    return { success: false, error: 'Please specify a reason for rejection or revision.' };
  }

  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.approve');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: existing, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );

  if (fetchError) return { success: false, error: fetchError };
  if (!existing) return { success: false, error: 'Applicant record not found.' };

  const { data: updated, error: updateError } = await updateApplicantScoped(
    auth.tenantId,
    applicantId,
    {
      status: 'rejected',
      rejection_reason: cleanReason,
    },
    auth.supabase
  );

  if (updateError) return { success: false, error: updateError };
  if (!updated) return { success: false, error: 'Applicant record could not be updated.' };

  const comment = `Revision / rejection requested: ${cleanReason}`;
  const historyResult = await recordHistory(
    {
      tenantId: auth.tenantId,
      applicantId,
      fromStage: existing.stage ? String(existing.stage) : 'Application',
      toStage: 'Rejected',
      comment,
      createdBy: auth.userId,
    },
    auth.supabase
  );

  revalidateAdmissionsPaths(tenantSlug);

  if (!historyResult.ok) {
    return {
      success: false,
      error: `Application marked for revision, but tracking history failed to record: ${historyResult.error}`,
    };
  }

  return {
    success: true,
    rejectionReason: cleanReason,
    comment,
    historyEntry: historyResult.entry,
  };
}

export async function toggleApplicantDocsVerified(
  tenantSlug: string,
  applicantId: string,
  verified: boolean
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.manage');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: existing, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );

  if (fetchError) return { success: false, error: fetchError };
  if (!existing) return { success: false, error: 'Applicant record not found.' };

  const nextVerified = Boolean(verified);
  const { data: updated, error } = await updateApplicantScoped(
    auth.tenantId,
    applicantId,
    { docs_verified: nextVerified },
    auth.supabase
  );

  if (error) return { success: false, error };
  if (!updated) return { success: false, error: 'Applicant record could not be updated.' };

  const stage = existing.stage ? String(existing.stage) : 'Verification';
  const comment = nextVerified
    ? 'Submitted documents verified by admissions reviewer.'
    : 'Document verification status reverted to pending.';

  const historyResult = await recordHistory(
    {
      tenantId: auth.tenantId,
      applicantId,
      fromStage: stage,
      toStage: stage,
      comment,
      createdBy: auth.userId,
    },
    auth.supabase
  );

  revalidateAdmissionsPaths(tenantSlug);

  if (!historyResult.ok) {
    return {
      success: false,
      error: `Verification status saved, but tracking history failed to record: ${historyResult.error}`,
    };
  }

  return {
    success: true,
    docsVerified: nextVerified,
    comment,
    historyEntry: historyResult.entry,
  };
}

export async function toggleApplicantFeeCleared(
  tenantSlug: string,
  applicantId: string,
  cleared: boolean,
  receiptNumber?: string,
  paymentMethod?: string
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.manage');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: existing, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );

  if (fetchError) return { success: false, error: fetchError };
  if (!existing) return { success: false, error: 'Applicant record not found.' };

  const nextCleared = Boolean(cleared);
  const cleanReceipt = sanitizeText(receiptNumber, 120);
  const cleanMethod = sanitizeText(paymentMethod, 80);

  const updatePayload: Record<string, unknown> = { payment_cleared: nextCleared };
  if (cleanReceipt) updatePayload.receipt_number = cleanReceipt;
  if (cleanMethod) updatePayload.payment_method = cleanMethod;

  const { data: updated, error } = await updateApplicantScoped(
    auth.tenantId,
    applicantId,
    updatePayload,
    auth.supabase
  );

  if (error) return { success: false, error };
  if (!updated) return { success: false, error: 'Applicant record could not be updated.' };

  const effectiveReceipt = String(updated.receipt_number || existing.receipt_number || '');
  const effectiveMethod = String(updated.payment_method || existing.payment_method || '');
  const stage = existing.stage ? String(existing.stage) : 'Enrollment';
  const comment = nextCleared
    ? `Admission fee cleared by bursary.${effectiveReceipt ? ` Receipt: ${effectiveReceipt}` : ''}${effectiveMethod ? ` (${effectiveMethod})` : ''}.`
    : 'Admission fee clearance reverted to pending review.';

  const historyResult = await recordHistory(
    {
      tenantId: auth.tenantId,
      applicantId,
      fromStage: stage,
      toStage: stage,
      comment,
      createdBy: auth.userId,
    },
    auth.supabase
  );

  revalidateAdmissionsPaths(tenantSlug);

  if (!historyResult.ok) {
    return {
      success: false,
      error: `Fee clearance saved, but tracking history failed to record: ${historyResult.error}`,
    };
  }

  return {
    success: true,
    paymentCleared: nextCleared,
    receiptNumber: effectiveReceipt || undefined,
    paymentMethod: effectiveMethod || undefined,
    comment,
    historyEntry: historyResult.entry,
  };
}

export async function updateTenantBursarySettings(
  tenantSlug: string,
  settings: Record<string, unknown>
) {
  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.manage');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return { success: false, error: 'Invalid bursary settings payload.' };
  }

  const { data: updated, error } = await updateTenantBursary(
    auth.tenantId,
    settings,
    auth.supabase
  );

  if (error) return { success: false, error };
  if (!updated) return { success: false, error: 'Tenant not found.' };

  revalidateAdmissionsPaths(tenantSlug);
  return { success: true };
}

export async function allocateAndMatriculateApplicant(
  tenantSlug: string,
  applicantId: string,
  classArm: string,
  studentIdNumber: string
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.enroll');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: applicant, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );

  if (fetchError) return { success: false, error: fetchError };
  if (!applicant) return { success: false, error: 'Applicant record not found.' };
  if (applicant.status === 'rejected') {
    return { success: false, error: 'Cannot enroll an applicant whose application is pending revision.' };
  }
  if (applicant.stage !== 'Allocation' && applicant.stage !== 'Offer') {
    return { success: false, error: 'Applicant must reach the Allocation stage before final enrollment.' };
  }

  const cleanClassArm = sanitizeText(classArm, 120);
  const requestedMat = sanitizeText(studentIdNumber, 60);
  const existingMat = applicant.student_id_number ? String(applicant.student_id_number) : '';
  const matNumber = requestedMat || existingMat || generateMatriculationNumber();
  const stuPass = generateSecureTempPassword();
  const parPass = generateSecureTempPassword();
  const parentUser = String(
    applicant.parent_phone || applicant.parent_email || applicant.phone || 'parent@school.local'
  );

  // Primary enrollment path via hardened DB RPC (expects Offer stage + verified docs).
  const { error: rpcError } = await callEnrollApplicantRpc(applicantId, auth.userId);

  if (rpcError) {
    const isSevenStageMismatch = rpcError.includes('Lifecycle Violation');
    if (isSevenStageMismatch) {
      // Idempotently ensure a linked student record exists for the 7-stage online pipeline
      // (which transitions through Acceptance -> Enrollment -> Allocation rather than 'Offer').
      const { data: existingStudent, error: lookupErr } = await findStudentForApplicant(
        auth.tenantId,
        applicantId,
        null,
        auth.supabase
      );
      if (lookupErr) {
        return { success: false, error: lookupErr };
      }

      if (!existingStudent) {
        const rawGender =
          typeof applicant.gender === 'string' ? applicant.gender.trim().toLowerCase() : '';
        const normalizedGender =
          rawGender === 'male' || rawGender === 'female' || rawGender === 'other'
            ? rawGender
            : null;

        const { error: studentInsertErr } = await insertStudentRecord(
          {
            tenant_id: auth.tenantId,
            applicant_id: applicantId,
            admission_number: matNumber,
            first_name: applicant.first_name,
            last_name: applicant.last_name,
            date_of_birth: applicant.dob,
            gender: normalizedGender,
            email: applicant.email || null,
            phone: applicant.phone || null,
            address: applicant.address || null,
            guardian_name: applicant.parent_name || null,
            guardian_phone: applicant.parent_phone || null,
            guardian_email: applicant.parent_email || null,
            guardian_relationship: applicant.parent_relation || null,
            blood_group: applicant.blood_group || null,
            avatar_url: applicant.avatar_url || null,
            is_active: true,
          },
          auth.supabase
        );

        if (studentInsertErr) {
          console.error('[Admissions] Failed to create student record during allocation:', studentInsertErr);
          return {
            success: false,
            error: studentInsertErr || 'Failed to create active student record.',
          };
        }
      }
    } else {
      console.error('[Admissions] enroll_applicant RPC error:', rpcError);
      return { success: false, error: rpcError || 'Enrollment failed.' };
    }
  }

  const { data: updated, error: updateError } = await updateApplicantScoped(
    auth.tenantId,
    applicantId,
    {
      stage: 'Allocation',
      status: 'enrolled',
      docs_verified: true,
      class_arm: cleanClassArm || null,
      student_id_number: matNumber,
      student_username: matNumber,
      student_password_temp: stuPass,
      parent_username: parentUser,
      parent_password_temp: parPass,
      account_provisioned: true,
    },
    auth.supabase
  );

  if (updateError) return { success: false, error: updateError };
  if (!updated) return { success: false, error: 'Applicant record could not be updated.' };

  // Authoritatively provision Supabase Auth accounts + profiles + record links for both student and parent
  const adminSupabase = createAdminClient();
  const applicantForAuth = {
    ...applicant,
    ...updated,
    id: applicantId,
    tenant_id: auth.tenantId,
    student_id_number: matNumber,
  };

  let studentAuth: { email: string; userId?: string; mode?: 'created' | 'reset' | 'existing' };
  let parentAuth: { email: string; userId?: string; mode?: 'created' | 'reset' | 'existing' };
  try {
    studentAuth = await provisionApplicantAuth(adminSupabase, applicantForAuth, 'student', stuPass);
    parentAuth = await provisionApplicantAuth(adminSupabase, applicantForAuth, 'parent', parPass);
  } catch (provisionErr) {
    console.error('[Admissions] Portal account provisioning failed:', provisionErr);
    return {
      success: false,
      error:
        provisionErr instanceof Error
          ? `Student enrolled in registry, but portal account provisioning failed: ${provisionErr.message}`
          : 'Student enrolled, but portal account provisioning failed.',
    };
  }

  const armLabel = cleanClassArm || 'Unassigned (assign later)';
  const comment = `Enrolled into student registry. Class arm: ${armLabel}. Student ID: ${matNumber}. Portal accounts provisioned.`;

  const historyResult = await recordHistory(
    {
      tenantId: auth.tenantId,
      applicantId,
      fromStage: applicant.stage ? String(applicant.stage) : 'Allocation',
      toStage: 'Allocation',
      comment,
      createdBy: auth.userId,
    },
    auth.supabase
  );

  revalidateAdmissionsPaths(tenantSlug, true);

  if (!historyResult.ok) {
    return {
      success: false,
      error: `Student enrolled, but tracking history failed to record: ${historyResult.error}`,
    };
  }

  const studentFullName =
    `${String(applicant.first_name || '')} ${String(applicant.last_name || '')}`.trim() || 'Student';
  const parentFullName = String(applicant.parent_name || 'Parent Guardian');

  const finalResult = {
    success: true,
    classArm: cleanClassArm || undefined,
    matriculationNo: matNumber,
    studentUsername: matNumber,
    parentUsername: parentUser,
    comment,
    historyEntry: historyResult.entry,
    credentials: {
      student: {
        fullName: studentFullName,
        role: 'student' as const,
        loginId: matNumber,
        authEmail: studentAuth.email,
        tempPassword: studentAuth.mode === 'existing' ? null : stuPass,
        existingAccount: studentAuth.mode === 'existing',
      },
      parent: {
        fullName: parentFullName,
        role: 'parent' as const,
        loginId: String(applicant.parent_email || applicant.parent_phone || parentAuth.email),
        authEmail: parentAuth.email,
        tempPassword: parentAuth.mode === 'existing' ? null : parPass,
        existingAccount: parentAuth.mode === 'existing',
      },
    },
  };

  return finalResult;
}

export async function regenerateApplicantPortalCredentials(
  tenantSlug: string,
  applicantId: string,
  target: 'student' | 'parent'
) {
  if (!isValidUuid(applicantId)) {
    return { success: false, error: 'Invalid applicant ID.' };
  }

  const auth = await authorizeAdmissionsTenant(tenantSlug, 'admissions.applicants.enroll');
  if (!auth.ok) {
    return { success: false, error: auth.error };
  }

  const { data: applicant, error: fetchError } = await findApplicantById(
    auth.tenantId,
    applicantId,
    auth.supabase
  );
  if (fetchError) return { success: false, error: fetchError };
  if (!applicant) return { success: false, error: 'Applicant record not found.' };

  if (!applicant.account_provisioned && applicant.stage !== 'Allocation') {
    return { success: false, error: 'Applicant must be enrolled and provisioned before regenerating credentials.' };
  }

  const matNumber = String(applicant.student_id_number || applicant.student_username || generateMatriculationNumber());
  const freshPassword = generateSecureTempPassword();
  const adminSupabase = createAdminClient();

  try {
    const authRes = await provisionApplicantAuth(
      adminSupabase,
      {
        ...applicant,
        id: applicantId,
        tenant_id: auth.tenantId,
        student_id_number: matNumber,
      },
      target,
      freshPassword,
      { resetIfExists: true }
    );

    const updateFields =
      target === 'student'
        ? {
            student_id_number: matNumber,
            student_username: matNumber,
            student_password_temp: freshPassword,
            student_password_changed: false,
            account_provisioned: true,
          }
        : {
            parent_password_temp: freshPassword,
            parent_password_changed: false,
            account_provisioned: true,
          };

    await updateApplicantScoped(auth.tenantId, applicantId, updateFields, auth.supabase);
    revalidateAdmissionsPaths(tenantSlug, true);

    const fullName =
      target === 'student'
        ? `${String(applicant.first_name || '')} ${String(applicant.last_name || '')}`.trim() || 'Student'
        : String(applicant.parent_name || 'Parent Guardian');

    const loginId =
      target === 'student'
        ? matNumber
        : String(applicant.parent_email || applicant.parent_phone || authRes.email);

    return {
      success: true,
      credential: {
        fullName,
        role: target,
        loginId,
        authEmail: authRes.email,
        tempPassword: freshPassword,
        mode: 'reset' as const,
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to regenerate portal credentials.',
    };
  }
}
