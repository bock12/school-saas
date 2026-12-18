'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import {
  getGraduationSessions,
  getGraduationSessionById,
  createGraduationSession,
  updateGraduationSession,
  getGraduationCandidates,
  getGraduationCandidateById,
  createGraduationCandidate,
  updateGraduationCandidate,
  identifyGraduationCandidates,
  getGraduationClearances,
  createGraduationClearancesForCandidate,
  updateGraduationClearance,
  getGraduationApprovals,
  createGraduationApprovalsForCandidate,
  updateGraduationApproval,
  getCertificates,
  createCertificate,
  updateCertificate,
  getCertificateByVerificationCode,
  getCompletionRecords,
  createCompletionRecord as createCompletionRecordDb,
  updateCompletionRecord as updateCompletionRecordDb,
  createGraduationAuditLog,
  checkCandidateEligibility,
  getGraduationSessionStats,
  GraduationSession,
  GraduationCandidate,
  GraduationClearance,
  GraduationApproval,
  Certificate,
  CompletionRecord,
} from '@/lib/db/graduation-db';

// ============================================================
// HELPER FUNCTIONS
// ============================================================

async function getCurrentUser(): Promise<{ id: string; name: string; role: string } | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase.from('profiles').select('id, full_name, role').eq('id', user.id).single();
  return profile ? { id: profile.id, name: profile.full_name || user.email || 'Unknown', role: profile.role } : null;
}

function generateVerificationCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 12; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function generateCertificateNumber(tenantId: string, type: string): string {
  const prefix = type.substring(0, 3).toUpperCase();
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${tenantId.substring(0, 4).toUpperCase()}-${timestamp}-${random}`;
}

// ============================================================
// GRADUATION SESSIONS
// ============================================================

export async function listGraduationSessions(tenantSlug: string): Promise<{ success: boolean; data?: GraduationSession[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.sessions.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const sessions = await getGraduationSessions(tenantId);
    return { success: true, data: sessions };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch graduation sessions' };
  }
}

export async function getGraduationSession(sessionId: string, tenantSlug: string): Promise<{ success: boolean; data?: GraduationSession; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.sessions.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_session', id: sessionId },
    });
    const tenantId = authorization.target.tenantId;
    const session = await getGraduationSessionById(tenantId, sessionId);
    return { success: true, data: session || undefined };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch graduation session' };
  }
}

export async function createGraduationSessionAction(
  tenantSlug: string,
  data: {
    academicYearId: string;
    name: string;
    displayName: string;
    startsAt?: string;
    endsAt?: string;
    graduationRequirements?: Record<string, unknown>;
    certificateTemplate?: Record<string, unknown>;
  }
): Promise<{ success: boolean; data?: GraduationSession; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.sessions.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();
    const supabase = authorization.supabase;

    const session = await createGraduationSession(tenantId, {
      ...data,
      createdBy: user?.id,
    });

    await createGraduationAuditLog(tenantId, {
      sessionId: session.id,
      action: 'create_session',
      actionCategory: 'configuration',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: { name: session.name, displayName: session.displayName },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation`);
    return { success: true, data: session };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to create graduation session' };
  }
}

export async function updateGraduationSessionAction(
  tenantSlug: string,
  sessionId: string,
  data: Partial<{
    name: string;
    displayName: string;
    status: string;
    startsAt: string | null;
    endsAt: string | null;
    graduationRequirements: Record<string, unknown>;
    certificateTemplate: Record<string, unknown>;
  }>
): Promise<{ success: boolean; data?: GraduationSession; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.sessions.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_session', id: sessionId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const session = await updateGraduationSession(tenantId, sessionId, data);

    if (session) {
      await createGraduationAuditLog(tenantId, {
        sessionId,
        action: 'update_session',
        actionCategory: 'configuration',
        actorId: user?.id,
        actorName: user?.name,
        actorRole: user?.role,
        details: data,
      });

      revalidatePath(`/${tenantSlug}/admin/graduation`);
      revalidatePath(`/${tenantSlug}/admin/graduation/${sessionId}`);
    }

    return { success: true, data: session || undefined };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to update graduation session' };
  }
}

// ============================================================
// GRADUATION CANDIDATES
// ============================================================

export async function listGraduationCandidates(tenantSlug: string, sessionId: string): Promise<{ success: boolean; data?: GraduationCandidate[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.sessions.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_session', id: sessionId },
    });
    const tenantId = authorization.target.tenantId;
    const candidates = await getGraduationCandidates(tenantId, sessionId);
    return { success: true, data: candidates };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch graduation candidates' };
  }
}

export async function getGraduationCandidate(candidateId: string, tenantSlug: string): Promise<{ success: boolean; data?: GraduationCandidate; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.sessions.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_candidate', id: candidateId },
    });
    const tenantId = authorization.target.tenantId;
    const candidate = await getGraduationCandidateById(tenantId, candidateId);
    return { success: true, data: candidate || undefined };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch graduation candidate' };
  }
}

export async function identifyCandidatesAction(
  tenantSlug: string,
  data: {
    sessionId: string;
    academicYearId: string;
    targetClassIds: string[];
  }
): Promise<{ success: boolean; data?: { created: number; skipped: number }; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.sessions.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_session', id: data.sessionId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const result = await identifyGraduationCandidates(tenantId, data.sessionId, data.academicYearId, data.targetClassIds);

    // Create clearances and approvals for each new candidate
    const candidates = await getGraduationCandidates(tenantId, data.sessionId);
    const newCandidates = candidates.filter(c => c.nominatedAt && new Date(c.nominatedAt) > new Date(Date.now() - 60000));

    for (const candidate of newCandidates) {
      await createGraduationClearancesForCandidate(tenantId, candidate.id);
      await createGraduationApprovalsForCandidate(tenantId, data.sessionId, candidate.id);
    }

    await createGraduationAuditLog(tenantId, {
      sessionId: data.sessionId,
      action: 'identify_candidates',
      actionCategory: 'eligibility',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: { created: result.created, skipped: result.skipped, targetClassIds: data.targetClassIds },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation/${data.sessionId}`);
    return { success: true, data: result };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to identify candidates' };
  }
}

export async function updateCandidateEligibility(
  tenantSlug: string,
  candidateId: string,
  data: Partial<{
    eligibilityStatus: string;
    academicReviewNotes: string;
    totalCredits: number;
    cumulativeGpa: number;
  }>
): Promise<{ success: boolean; data?: GraduationCandidate; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.clearance.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_candidate', id: candidateId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const candidate = await updateGraduationCandidate(tenantId, candidateId, {
      ...data,
      lastEligibilityCheck: new Date().toISOString(),
    });

    if (candidate) {
      await createGraduationAuditLog(tenantId, {
        candidateId,
        action: 'update_eligibility',
        actionCategory: 'eligibility',
        actorId: user?.id,
        actorName: user?.name,
        actorRole: user?.role,
        details: data,
      });

      revalidatePath(`/${tenantSlug}/admin/graduation/${candidate.sessionId}`);
    }

    return { success: true, data: candidate || undefined };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to update candidate eligibility' };
  }
}

export async function checkEligibility(candidateId: string, tenantSlug: string): Promise<{ success: boolean; data?: Awaited<ReturnType<typeof checkCandidateEligibility>>; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.eligibility.verify',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_candidate', id: candidateId },
    });
    const tenantId = authorization.target.tenantId;
    const eligibility = await checkCandidateEligibility(tenantId, candidateId);
    return { success: true, data: eligibility };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to check eligibility' };
  }
}

// ============================================================
// GRADUATION CLEARANCES
// ============================================================

export async function listClearances(tenantSlug: string, candidateId: string): Promise<{ success: boolean; data?: GraduationClearance[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.clearance.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_candidate', id: candidateId },
    });
    const tenantId = authorization.target.tenantId;
    const clearances = await getGraduationClearances(tenantId, candidateId);
    return { success: true, data: clearances };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch clearances' };
  }
}

export async function initializeClearances(tenantSlug: string, candidateId: string): Promise<{ success: boolean; data?: GraduationClearance[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.clearance.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_candidate', id: candidateId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const clearances = await createGraduationClearancesForCandidate(tenantId, candidateId);

    await createGraduationAuditLog(tenantId, {
      candidateId,
      action: 'initialize_clearances',
      actionCategory: 'clearance',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: { clearanceTypes: clearances.map(c => c.clearanceType) },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation/candidates/${candidateId}`);
    return { success: true, data: clearances };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to initialize clearances' };
  }
}

export async function updateClearance(
  tenantSlug: string,
  clearanceId: string,
  data: {
    status?: string;
    waived?: boolean;
    waivedReason?: string;
    completedBy?: string;
    notes?: string;
    evidenceUrl?: string;
  }
): Promise<{ success: boolean; data?: GraduationClearance; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.clearance.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_clearance', id: clearanceId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const clearance = await updateGraduationClearance(tenantId, clearanceId, {
      ...data,
      waivedBy: data.waived ? user?.id : undefined,
    });

    if (clearance) {
      await createGraduationAuditLog(tenantId, {
        candidateId: clearance.candidateId,
        action: 'update_clearance',
        actionCategory: 'clearance',
        actorId: user?.id,
        actorName: user?.name,
        actorRole: user?.role,
        details: { clearanceType: clearance.clearanceType, ...data },
      });

      // Check if all clearances are now cleared
      const allClearances = await getGraduationClearances(tenantId, clearance.candidateId);
      const allCleared = allClearances.every(c => c.status === 'cleared' || c.waived);

      if (allCleared) {
        // Update candidate fee clearance status
        await updateGraduationCandidate(tenantId, clearance.candidateId, {
          feeClearanceStatus: 'cleared',
        });

        // Also check academic clearances
        const academicClear = allClearances
          .filter(c => ['attendance', 'behavior', 'academic'].includes(c.clearanceType))
          .every(c => c.status === 'cleared' || c.waived);

        if (academicClear) {
          await updateGraduationCandidate(tenantId, clearance.candidateId, {
            attendanceClearanceStatus: 'cleared',
            behaviorClearanceStatus: 'cleared',
          });
        }
      }

      revalidatePath(`/${tenantSlug}/admin/graduation/candidates/${clearance.candidateId}`);
    }

    return { success: true, data: clearance || undefined };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to update clearance' };
  }
}

// ============================================================
// GRADUATION APPROVALS
// ============================================================

export async function listApprovals(tenantSlug: string, candidateId: string): Promise<{ success: boolean; data?: GraduationApproval[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.decisions.approve',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_candidate', id: candidateId },
    });
    const tenantId = authorization.target.tenantId;
    const approvals = await getGraduationApprovals(tenantId, candidateId);
    return { success: true, data: approvals };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch approvals' };
  }
}

export async function initializeApprovals(tenantSlug: string, candidateId: string, sessionId: string): Promise<{ success: boolean; data?: GraduationApproval[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.decisions.approve',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_candidate', id: candidateId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const approvals = await createGraduationApprovalsForCandidate(tenantId, sessionId, candidateId);

    await createGraduationAuditLog(tenantId, {
      candidateId,
      sessionId,
      action: 'initialize_approvals',
      actionCategory: 'approval',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: { approvalSteps: approvals.map(a => a.approvalStep) },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation/candidates/${candidateId}`);
    return { success: true, data: approvals };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to initialize approvals' };
  }
}

export async function submitApproval(
  tenantSlug: string,
  approvalId: string,
  data: {
    status: 'approved' | 'rejected' | 'skipped';
    decisionNotes?: string;
  }
): Promise<{ success: boolean; data?: GraduationApproval; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.decisions.approve',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_approval', id: approvalId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const approval = await updateGraduationApproval(tenantId, approvalId, {
      ...data,
      approverId: user?.id,
      approverName: user?.name,
    });

    if (approval) {
      await createGraduationAuditLog(tenantId, {
        candidateId: approval.candidateId,
        sessionId: approval.sessionId,
        action: 'submit_approval',
        actionCategory: 'approval',
        actorId: user?.id,
        actorName: user?.name,
        actorRole: user?.role,
        details: { approvalStep: approval.approvalStep, ...data },
      });

      // Check if all approvals are complete
      const allApprovals = await getGraduationApprovals(tenantId, approval.candidateId);
      const requiredApprovals = allApprovals.filter(a => a.status !== 'skipped');
      const allApproved = requiredApprovals.every(a => a.status === 'approved');

      if (allApproved) {
        await updateGraduationCandidate(tenantId, approval.candidateId, {
          approvalStatus: 'approved',
          approvedAt: new Date().toISOString(),
          approvedBy: user?.id,
        });
      } else if (requiredApprovals.some(a => a.status === 'rejected')) {
        await updateGraduationCandidate(tenantId, approval.candidateId, {
          approvalStatus: 'rejected',
        });
      } else {
        await updateGraduationCandidate(tenantId, approval.candidateId, {
          approvalStatus: 'pending',
        });
      }

      revalidatePath(`/${tenantSlug}/admin/graduation/candidates/${approval.candidateId}`);
    }

    return { success: true, data: approval || undefined };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to submit approval' };
  }
}

// ============================================================
// CERTIFICATES
// ============================================================

export async function listCertificates(tenantSlug: string, sessionId?: string): Promise<{ success: boolean; data?: Certificate[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.records.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const certificates = await getCertificates(tenantId, sessionId);
    return { success: true, data: certificates };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch certificates' };
  }
}

export async function issueCertificate(
  tenantSlug: string,
  data: {
    candidateId: string;
    sessionId: string;
    certificateType: 'diploma' | 'transcript' | 'certification' | 'provisional';
    title: string;
    awardedDate: string;
    validFrom: string;
    validTo?: string;
    studentName: string;
    studentIdNumber?: string;
    admissionNumber?: string;
    classAttended?: string;
    graduationGpa?: number;
    totalCredits?: number;
    subjects?: Record<string, unknown>;
    issuedTo?: string;
    deliveryMethod?: 'email' | 'print' | 'download' | 'postal';
  }
): Promise<{ success: boolean; data?: Certificate; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.certificates.issue',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_candidate', id: data.candidateId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const candidate = await getGraduationCandidateById(tenantId, data.candidateId);
    if (!candidate) {
      return { success: false, error: 'Candidate not found' };
    }

    // Check if candidate is approved
    if (candidate.approvalStatus !== 'approved') {
      return { success: false, error: 'Candidate must be approved before issuing certificate' };
    }

    const verificationCode = generateVerificationCode();
    const certificateNumber = generateCertificateNumber(tenantId, data.certificateType);

    const certificate = await createCertificate(tenantId, {
      candidateId: data.candidateId,
      sessionId: data.sessionId,
      certificateType: data.certificateType,
      certificateNumber,
      title: data.title,
      awardedDate: data.awardedDate,
      validFrom: data.validFrom,
      validTo: data.validTo,
      studentName: data.studentName,
      studentIdNumber: data.studentIdNumber,
      admissionNumber: data.admissionNumber,
      classAttended: data.classAttended,
      graduationGpa: data.graduationGpa ?? candidate.cumulativeGpa ?? undefined,
      totalCredits: data.totalCredits ?? candidate.totalCredits ?? undefined,
      subjects: data.subjects,
      issuedBy: user?.id,
      issuedTo: data.issuedTo,
      deliveryMethod: data.deliveryMethod || 'email',
      verificationCode,
      qrCodeData: {
        certificateNumber,
        studentName: data.studentName,
        verificationCode,
        verifyUrl: `/verify/${verificationCode}`,
      },
    });

    // Update candidate status to graduated if this is a diploma
    if (data.certificateType === 'diploma') {
      await updateGraduationCandidate(tenantId, data.candidateId, {
        eligibilityStatus: 'graduated',
      });

      // Create completion record
      await createCompletionRecordDb(tenantId, {
        studentId: candidate.studentId,
        sessionId: data.sessionId,
        completionType: 'graduation',
        levelCompleted: candidate.classId,
        classAttended: data.classAttended,
        cumulativeGpa: candidate.cumulativeGpa ?? undefined,
        totalCredits: candidate.totalCredits ?? undefined,
        completionDate: data.awardedDate,
        isGraduating: true,
      });
    }

    await createGraduationAuditLog(tenantId, {
      sessionId: data.sessionId,
      candidateId: data.candidateId,
      action: 'issue_certificate',
      actionCategory: 'certificate',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: {
        certificateType: data.certificateType,
        certificateNumber,
        verificationCode,
      },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation/${data.sessionId}`);
    revalidatePath(`/${tenantSlug}/admin/graduation/candidates/${data.candidateId}`);

    return { success: true, data: certificate };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to issue certificate' };
  }
}

export async function updateCertificateStatus(
  tenantSlug: string,
  certificateId: string,
  data: Partial<{
    status: string;
    issuedAt: string;
    pdfUrl: string;
    fileHash: string;
  }>
): Promise<{ success: boolean; data?: Certificate; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.certificates.issue',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'certificate', id: certificateId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const certificate = await updateCertificate(tenantId, certificateId, {
      ...data,
      issuedBy: data.issuedAt ? user?.id : undefined,
    });

    if (certificate) {
      await createGraduationAuditLog(tenantId, {
        sessionId: certificate.sessionId,
        candidateId: certificate.candidateId,
        action: 'update_certificate',
        actionCategory: 'certificate',
        actorId: user?.id,
        actorName: user?.name,
        actorRole: user?.role,
        details: data,
      });

      revalidatePath(`/${tenantSlug}/admin/graduation/certificates`);
    }

    return { success: true, data: certificate || undefined };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to update certificate' };
  }
}

export async function verifyCertificate(verificationCode: string, tenantSlug: string): Promise<{ success: boolean; data?: Certificate; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.records.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const certificate = await getCertificateByVerificationCode(tenantId, verificationCode);
    return { success: true, data: certificate || undefined };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to verify certificate' };
  }
}

// ============================================================
// COMPLETION RECORDS
// ============================================================

export async function listCompletionRecords(
  tenantSlug: string,
  studentId?: string,
): Promise<{ success: boolean; data?: CompletionRecord[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.records.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const records = await getCompletionRecords(tenantId, studentId);
    return { success: true, data: records };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch completion records' };
  }
}

export async function createCompletionRecordAction(
  tenantSlug: string,
  data: {
    studentId: string;
    sessionId?: string;
    completionType: 'graduation' | 'promotion' | 'level_completion' | 'retention' | 'transitional';
    levelCompleted: string;
    classAttended?: string;
    cumulativeGpa?: number;
    totalCredits?: number;
    completionDate: string;
    nextLevel?: string;
    nextClassId?: string;
    isGraduating?: boolean;
  }
): Promise<{ success: boolean; data?: CompletionRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.records.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const record = await createCompletionRecordDb(tenantId, data);

    await createGraduationAuditLog(tenantId, {
      sessionId: data.sessionId,
      candidateId: undefined,
      action: 'create_completion_record',
      actionCategory: 'system',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: { ...data, studentId: data.studentId },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation/completion-records`);
    return { success: true, data: record };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to create completion record' };
  }
}

export async function finalizeCompletionRecord(
  tenantSlug: string,
  completionId: string
): Promise<{ success: boolean; data?: CompletionRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.records.view',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'completion_record', id: completionId },
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    const record = await updateCompletionRecordDb(tenantId, completionId, {
      isFinalized: true,
      automatedOutcome: 'completed',
    });

    if (!record) {
      return { success: false, error: 'Completion record not found' };
    }

    await createGraduationAuditLog(tenantId, {
      sessionId: record.sessionId || undefined,
      candidateId: undefined,
      action: 'finalize_completion',
      actionCategory: 'system',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: { completionId, levelCompleted: record.levelCompleted },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation/completion-records`);
    return { success: true, data: record };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to finalize completion record' };
  }
}

// ============================================================
// DASHBOARD / STATISTICS
// ============================================================

export async function getSessionStats(tenantSlug: string, sessionId: string): Promise<{
  success: boolean;
  data?: Awaited<ReturnType<typeof getGraduationSessionStats>>;
  error?: string;
}> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.sessions.manage',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'graduation_session', id: sessionId },
    });
    const tenantId = authorization.target.tenantId;
    const stats = await getGraduationSessionStats(tenantId, sessionId);
    return { success: true, data: stats };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch session stats' };
  }
}

// ============================================================
// BULK OPERATIONS
// ============================================================

export async function bulkUpdateCandidateStatus(
  tenantSlug: string,
  candidateIds: string[],
  status: 'eligible' | 'not_eligible' | 'on_hold' | 'graduated'
): Promise<{ success: boolean; updated: number; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.clearance.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    let updated = 0;
    for (const candidateId of candidateIds) {
      const result = await updateGraduationCandidate(tenantId, candidateId, {
        eligibilityStatus: status,
        lastEligibilityCheck: new Date().toISOString(),
      });
      if (result) updated++;
    }

    await createGraduationAuditLog(tenantId, {
      action: 'bulk_update_status',
      actionCategory: 'eligibility',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: { candidateIds, status, updated },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation`);
    return { success: true, updated };
  } catch (error) {
    return { success: false, updated: 0, error: error instanceof Error ? error.message : 'Failed to bulk update candidates' };
  }
}

export async function bulkApproveCandidates(
  tenantSlug: string,
  candidateIds: string[],
  approverRole: string
): Promise<{ success: boolean; approved: number; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'graduation.decisions.approve',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const user = await getCurrentUser();

    let approved = 0;
    for (const candidateId of candidateIds) {
      const approvals = await getGraduationApprovals(tenantId, candidateId);
      const pendingApproval = approvals.find(a =>
        a.approverType === approverRole && a.status === 'pending'
      );

      if (pendingApproval) {
        await updateGraduationApproval(tenantId, pendingApproval.id, {
          status: 'approved',
          decisionNotes: `Bulk approved by ${approverRole}`,
          approverId: user?.id,
          approverName: user?.name,
        });
        approved++;
      }
    }

    await createGraduationAuditLog(tenantId, {
      action: 'bulk_approve',
      actionCategory: 'approval',
      actorId: user?.id,
      actorName: user?.name,
      actorRole: user?.role,
      details: { candidateIds, approverRole, approved },
    });

    revalidatePath(`/${tenantSlug}/admin/graduation`);
    return { success: true, approved };
  } catch (error) {
    return { success: false, approved: 0, error: error instanceof Error ? error.message : 'Failed to bulk approve candidates' };
  }
}