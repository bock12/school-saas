/**
 * GRAD-001 — Pure Hybrid Eligibility & Lifecycle Assessment Engine
 *
 * Governing rules:
 * - Missing, draft, unlinked, or unapproved exam results ALWAYS yield 'incomplete' (never an assumed pass).
 * - Academic eligibility, administrative clearance, and formal graduation approval are evaluated independently.
 * - Intermediate stage completion (e.g., Primary 6, JSS 3) records 'completed' and keeps students 'active'.
 * - Only finalized formal graduation transitions students.lifecycle_status to 'graduated'.
 * - Snapshots are deep-cloned so later policy or mark edits never mutate recorded decision snapshots.
 */

export type LifecyclePolicyType = 'promotion' | 'stage_completion' | 'formal_graduation';
export type ThresholdMode = 'percentage' | 'gpa' | 'combined';
export type AcademicEligibilityStatus = 'eligible' | 'incomplete' | 'ineligible' | 'exception_recommended';
export type CompletionOutcome = 'completed' | 'incomplete' | 'deferred' | 'repeating' | 'withdrawn';
export type ClearanceStatus = 'pending' | 'cleared' | 'hold' | 'waived';
export type ClearanceSummary = 'pending' | 'cleared' | 'hold';
export type GraduationSessionStatus =
  | 'draft'
  | 'open'
  | 'assessment'
  | 'verification'
  | 'approval'
  | 'finalized'
  | 'completed'
  | 'cancelled';

export interface LifecyclePolicyRules {
  thresholdMode: ThresholdMode;
  minPercentage?: number;
  minGpa?: number;
  minAttendance?: number;
  minCredits?: number;
  maxFailedSubjects?: number;
  compulsorySubjects?: string[];
  requireFeeClearance?: boolean;
  blockOnMalpracticeHold?: boolean;
  dualControl?: boolean;
}

export interface StudentSubjectResult {
  subjectName: string;
  score: number | null;
  maxScore?: number;
  credits?: number;
  passScore?: number;
  isApproved: boolean;
  isPublished?: boolean;
}

export interface StudentAssessmentInput {
  studentId: string;
  averagePercentage: number | null;
  gpa: number | null;
  attendanceRate: number | null;
  creditsEarned: number | null;
  hasUnapprovedResults: boolean;
  hasMissingResults: boolean;
  hasMalpracticeHold: boolean;
  subjects: StudentSubjectResult[];
}

export interface EligibilityAssessmentResult {
  academicEligibility: AcademicEligibilityStatus;
  completionOutcome: CompletionOutcome;
  reasons: string[];
  failedSubjects: string[];
  missingSubjects: string[];
  unapprovedSubjects: string[];
  policySnapshot: Record<string, unknown>;
  resultsSnapshot: Record<string, unknown>;
}

export const SESSION_STATUS_TRANSITIONS: Readonly<
  Record<GraduationSessionStatus, readonly GraduationSessionStatus[]>
> = {
  draft: ['open', 'cancelled'],
  open: ['assessment', 'cancelled'],
  assessment: ['verification', 'cancelled'],
  verification: ['approval', 'assessment', 'cancelled'],
  approval: ['finalized', 'verification', 'cancelled'],
  finalized: ['completed'],
  completed: [],
  cancelled: [],
};

export function canTransitionSessionStatus(
  from: GraduationSessionStatus,
  to: GraduationSessionStatus,
): boolean {
  return SESSION_STATUS_TRANSITIONS[from].includes(to);
}

export function assessStudentEligibility(
  input: StudentAssessmentInput,
  rules: LifecyclePolicyRules,
  policyMeta?: { policyId?: string; version?: number; policyType?: LifecyclePolicyType },
): EligibilityAssessmentResult {
  const reasons: string[] = [];
  const failedSubjects: string[] = [];
  const missingSubjects: string[] = [];
  const unapprovedSubjects: string[] = [];
  let hasIncomplete = false;
  let hasHardFailure = false;

  // 1. Fail-safe check for missing / unapproved examination records
  if (input.hasMissingResults || input.subjects.length === 0) {
    hasIncomplete = true;
    reasons.push('Missing finalized academic results — marked incomplete pending verification.');
  }
  if (input.hasUnapprovedResults) {
    hasIncomplete = true;
    reasons.push('One or more examination results are not yet approved.');
  }

  for (const subject of input.subjects) {
    if (subject.score === null || subject.score === undefined || Number.isNaN(subject.score)) {
      hasIncomplete = true;
      missingSubjects.push(subject.subjectName);
      continue;
    }
    if (!subject.isApproved) {
      hasIncomplete = true;
      unapprovedSubjects.push(subject.subjectName);
      continue;
    }
    const maxScore = subject.maxScore && subject.maxScore > 0 ? subject.maxScore : 100;
    const normalizedScore = (subject.score / maxScore) * 100;
    const passMark = subject.passScore ?? 50;
    if (normalizedScore < passMark) {
      failedSubjects.push(subject.subjectName);
    }
  }

  if (missingSubjects.length > 0) {
    reasons.push(`Missing scores for: ${missingSubjects.join(', ')}.`);
  }
  if (unapprovedSubjects.length > 0) {
    reasons.push(`Unapproved scores for: ${unapprovedSubjects.join(', ')}.`);
  }

  // 2. Malpractice hold check
  if (rules.blockOnMalpracticeHold !== false && input.hasMalpracticeHold) {
    hasIncomplete = true;
    reasons.push('Active examination malpractice hold requires resolution before eligibility confirmation.');
  }

  // 3. Threshold checks (only fail when value is present; null value yields incomplete)
  const checkPercentage = rules.thresholdMode === 'percentage' || rules.thresholdMode === 'combined';
  const checkGpa = rules.thresholdMode === 'gpa' || rules.thresholdMode === 'combined';

  if (checkPercentage && rules.minPercentage !== undefined) {
    if (input.averagePercentage === null || Number.isNaN(input.averagePercentage)) {
      hasIncomplete = true;
      reasons.push('Overall percentage average is unavailable.');
    } else if (input.averagePercentage < rules.minPercentage) {
      hasHardFailure = true;
      reasons.push(
        `Average ${input.averagePercentage.toFixed(1)}% is below required ${rules.minPercentage}%.`,
      );
    }
  }

  if (checkGpa && rules.minGpa !== undefined) {
    if (input.gpa === null || Number.isNaN(input.gpa)) {
      hasIncomplete = true;
      reasons.push('GPA calculation is unavailable.');
    } else if (input.gpa < rules.minGpa) {
      hasHardFailure = true;
      reasons.push(`GPA ${input.gpa.toFixed(2)} is below required ${rules.minGpa.toFixed(2)}.`);
    }
  }

  // 4. Attendance requirement
  if (rules.minAttendance !== undefined && rules.minAttendance > 0) {
    if (input.attendanceRate === null || Number.isNaN(input.attendanceRate)) {
      hasIncomplete = true;
      reasons.push('Attendance rate is unavailable.');
    } else if (input.attendanceRate < rules.minAttendance) {
      hasHardFailure = true;
      reasons.push(
        `Attendance ${input.attendanceRate.toFixed(1)}% is below required ${rules.minAttendance}%.`,
      );
    }
  }

  // 5. Credits requirement
  if (rules.minCredits !== undefined && rules.minCredits > 0) {
    if (input.creditsEarned === null || Number.isNaN(input.creditsEarned)) {
      hasIncomplete = true;
      reasons.push('Earned credit count is unavailable.');
    } else if (input.creditsEarned < rules.minCredits) {
      hasHardFailure = true;
      reasons.push(`Credits earned (${input.creditsEarned}) is below required ${rules.minCredits}.`);
    }
  }

  // 6. Compulsory subjects check
  if (rules.compulsorySubjects && rules.compulsorySubjects.length > 0) {
    for (const requiredName of rules.compulsorySubjects) {
      const normalizedReq = requiredName.trim().toLowerCase();
      const match = input.subjects.find(
        (s) => s.subjectName.trim().toLowerCase() === normalizedReq,
      );
      if (!match || match.score === null || !match.isApproved) {
        hasIncomplete = true;
        reasons.push(`Compulsory subject "${requiredName}" lacks approved results.`);
      } else if (failedSubjects.includes(match.subjectName)) {
        hasHardFailure = true;
        reasons.push(`Did not pass compulsory subject "${requiredName}".`);
      }
    }
  }

  // 7. Maximum failed subjects check
  if (rules.maxFailedSubjects !== undefined && failedSubjects.length > rules.maxFailedSubjects) {
    hasHardFailure = true;
    reasons.push(
      `${failedSubjects.length} failed subject(s) exceed maximum allowed (${rules.maxFailedSubjects}).`,
    );
  }

  // Priority: Incomplete > Ineligible > Eligible (missing/unapproved never assumed pass)
  let academicEligibility: AcademicEligibilityStatus;
  let completionOutcome: CompletionOutcome;

  if (hasIncomplete) {
    academicEligibility = 'incomplete';
    completionOutcome = 'incomplete';
  } else if (hasHardFailure) {
    academicEligibility = 'ineligible';
    completionOutcome = 'repeating';
  } else {
    academicEligibility = 'eligible';
    completionOutcome = 'completed';
    reasons.push('Meets all configured academic completion requirements.');
  }

  // Capture immutable deep-copied snapshots at assessment time
  const policySnapshot: Record<string, unknown> = {
    policy_id: policyMeta?.policyId ?? null,
    version: policyMeta?.version ?? 1,
    policy_type: policyMeta?.policyType ?? 'formal_graduation',
    threshold_mode: rules.thresholdMode,
    min_percentage: rules.minPercentage ?? null,
    min_gpa: rules.minGpa ?? null,
    min_attendance: rules.minAttendance ?? null,
    min_credits: rules.minCredits ?? null,
    max_failed_subjects: rules.maxFailedSubjects ?? null,
    compulsory_subjects: [...(rules.compulsorySubjects ?? [])],
    require_fee_clearance: rules.requireFeeClearance ?? false,
    block_on_malpractice_hold: rules.blockOnMalpracticeHold !== false,
    dual_control: rules.dualControl ?? true,
  };

  const resultsSnapshot: Record<string, unknown> = {
    student_id: input.studentId,
    captured_at: new Date().toISOString(),
    average_percentage: input.averagePercentage,
    gpa: input.gpa,
    attendance_rate: input.attendanceRate,
    credits_earned: input.creditsEarned,
    has_missing_results: input.hasMissingResults,
    has_unapproved_results: input.hasUnapprovedResults,
    has_malpractice_hold: input.hasMalpracticeHold,
    subjects: input.subjects.map((s) => ({ ...s })),
  };

  return {
    academicEligibility,
    completionOutcome,
    reasons,
    failedSubjects,
    missingSubjects,
    unapprovedSubjects,
    policySnapshot,
    resultsSnapshot,
  };
}

export function summarizeClearances(statuses: ClearanceStatus[]): ClearanceSummary {
  if (statuses.length === 0) return 'pending';
  if (statuses.includes('hold')) return 'hold';
  if (statuses.every((s) => s === 'cleared' || s === 'waived')) return 'cleared';
  return 'pending';
}

export function validateDualControl(
  dualControlEnabled: boolean,
  verifiedBy: string | null | undefined,
  approvedBy: string | null | undefined,
): { ok: boolean; error?: string } {
  if (!dualControlEnabled) return { ok: true };
  if (verifiedBy && approvedBy && verifiedBy === approvedBy) {
    return {
      ok: false,
      error: 'Separation of duties requires a different officer to approve than the officer who verified eligibility.',
    };
  }
  return { ok: true };
}

export function getNextStudentLifecycleStatus(
  processType: 'stage_completion' | 'formal_graduation',
  finalized: boolean,
): 'active' | 'graduated' {
  if (processType === 'formal_graduation' && finalized) {
    return 'graduated';
  }
  // Intermediate stage completion (e.g., Primary 6, JSS 3) NEVER turns a student into a graduate/alumnus.
  return 'active';
}
