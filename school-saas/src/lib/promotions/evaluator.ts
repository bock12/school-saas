/**
 * Pure Promotion Evaluation Engine & Validation Helpers
 *
 * Governing rules:
 * - Missing or unapproved examination results NEVER auto-promote; they yield 'hold_incomplete'.
 * - Active malpractice holds or suspensions block automatic promotion pending manual review.
 * - Overrides always require a non-empty written justification reason.
 */

export type PromotionThresholdMode = 'percentage' | 'gpa' | 'letter' | 'combined';
export type LetterGrade = 'A' | 'B' | 'C' | 'D' | 'E';
export type PromotionOutcome = 'promote' | 'repeat' | 'hold_incomplete' | 'defer';
export type PromotionDecisionAction = 'promote' | 'repeat' | 'defer';

export interface PromotionRulesConfig {
  thresholdMode: PromotionThresholdMode;
  minPercentage: number;
  minGpa: number;
  minLetterGrade: LetterGrade;
  minAttendance: number;
  maxFailedSubjects: number;
  compulsorySubjects: string[];
  requireFeeClearance: boolean;
  blockOnMalpracticeHold: boolean;
  blockOnSuspension: boolean;
  passScore: number;
}

export interface PromotionSubjectMetric {
  subjectName: string;
  score: number | null;
  maxScore: number;
  isApproved: boolean;
}

export interface PromotionStudentMetrics {
  studentId: string;
  averagePercentage: number | null;
  gpa: number | null;
  attendanceRate: number | null;
  subjects: PromotionSubjectMetric[];
  hasMissingResults: boolean;
  hasUnapprovedResults: boolean;
  hasMalpracticeHold: boolean;
  isSuspended: boolean;
  feesCleared: boolean | null;
  outstandingFeeBalance: number;
  creditsEarned: number | null;
}

export interface PromotionEvaluation {
  outcome: PromotionOutcome;
  reasons: string[];
  failedSubjects: string[];
  failedCompulsorySubjects: string[];
  unapprovedSubjects: string[];
  missingSubjects: string[];
  letterGrade: string | null;
}

export const LETTER_GRADE_MIN_PERCENT: Readonly<Record<LetterGrade, number>> = {
  A: 80,
  B: 70,
  C: 60,
  D: 50,
  E: 40,
};

export const DEFAULT_PROMOTION_RULES: PromotionRulesConfig = {
  thresholdMode: 'percentage',
  minPercentage: 50,
  minGpa: 2.0,
  minLetterGrade: 'D',
  minAttendance: 75,
  maxFailedSubjects: 2,
  compulsorySubjects: ['English', 'Mathematics'],
  requireFeeClearance: false,
  blockOnMalpracticeHold: true,
  blockOnSuspension: true,
  passScore: 50,
};

export function percentageToLetterGrade(pct: number | null): string | null {
  if (pct === null || Number.isNaN(pct)) return null;
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  if (pct >= 40) return 'E';
  return 'F';
}

export function percentageToGpa(pct: number | null): number | null {
  if (pct === null || Number.isNaN(pct)) return null;
  if (pct >= 80) return 4.0;
  if (pct >= 70) return 3.5;
  if (pct >= 60) return 3.0;
  if (pct >= 50) return 2.5;
  if (pct >= 40) return 2.0;
  if (pct >= 30) return 1.0;
  return 0.0;
}

export function evaluatePromotionCandidate(
  metrics: PromotionStudentMetrics,
  rules: PromotionRulesConfig,
): PromotionEvaluation {
  const reasons: string[] = [];
  const failedSubjects: string[] = [];
  const failedCompulsorySubjects: string[] = [];
  const unapprovedSubjects: string[] = [];
  const missingSubjects: string[] = [];

  let hasHold = false;
  let hasAcademicFailure = false;

  // 1. Academic completeness checks (missing or unapproved results NEVER auto-promote)
  if (metrics.hasMissingResults || metrics.subjects.length === 0) {
    hasHold = true;
    reasons.push('Missing examination results — held pending review.');
  }

  if (metrics.hasUnapprovedResults) {
    hasHold = true;
    reasons.push('One or more examination results are not yet approved.');
  }

  const passMark = Number.isFinite(rules.passScore) ? rules.passScore : 50;

  for (const subject of metrics.subjects) {
    if (subject.score === null || subject.score === undefined || Number.isNaN(subject.score)) {
      hasHold = true;
      missingSubjects.push(subject.subjectName);
      continue;
    }
    if (!subject.isApproved) {
      hasHold = true;
      unapprovedSubjects.push(subject.subjectName);
      continue;
    }
    const maxScore = subject.maxScore > 0 ? subject.maxScore : 100;
    const normalized = (subject.score / maxScore) * 100;
    if (normalized < passMark) {
      failedSubjects.push(subject.subjectName);
    }
  }

  if (missingSubjects.length > 0) {
    reasons.push(`Missing scores: ${missingSubjects.join(', ')}.`);
  }
  if (unapprovedSubjects.length > 0) {
    reasons.push(`Unapproved scores: ${unapprovedSubjects.join(', ')}.`);
  }

  // 2. Malpractice & suspension holds
  if (rules.blockOnMalpracticeHold && metrics.hasMalpracticeHold) {
    hasHold = true;
    reasons.push('Unresolved examination malpractice hold.');
  }
  if (rules.blockOnSuspension && metrics.isSuspended) {
    hasHold = true;
    reasons.push('Active disciplinary suspension on record.');
  }

  // 3. Fee clearance check
  if (rules.requireFeeClearance && metrics.feesCleared === false) {
    hasHold = true;
    reasons.push(
      `Outstanding fee balance (${metrics.outstandingFeeBalance.toFixed(2)}) requires clearance.`,
    );
  }

  // 4. Threshold evaluations
  const checkPct = rules.thresholdMode === 'percentage' || rules.thresholdMode === 'combined';
  const checkGpa = rules.thresholdMode === 'gpa' || rules.thresholdMode === 'combined';
  const checkLetter = rules.thresholdMode === 'letter';

  if (checkPct) {
    if (metrics.averagePercentage === null || Number.isNaN(metrics.averagePercentage)) {
      hasHold = true;
      reasons.push('Average percentage is unavailable.');
    } else if (metrics.averagePercentage < rules.minPercentage) {
      hasAcademicFailure = true;
      reasons.push(
        `Average ${metrics.averagePercentage.toFixed(1)}% is below minimum ${rules.minPercentage}%.`,
      );
    }
  }

  if (checkGpa) {
    if (metrics.gpa === null || Number.isNaN(metrics.gpa)) {
      hasHold = true;
      reasons.push('GPA calculation is unavailable.');
    } else if (metrics.gpa < rules.minGpa) {
      hasAcademicFailure = true;
      reasons.push(`GPA ${metrics.gpa.toFixed(2)} is below minimum ${rules.minGpa.toFixed(2)}.`);
    }
  }

  if (checkLetter) {
    const minLetterPct = LETTER_GRADE_MIN_PERCENT[rules.minLetterGrade] ?? 50;
    if (metrics.averagePercentage === null || Number.isNaN(metrics.averagePercentage)) {
      hasHold = true;
      reasons.push('Overall grade is unavailable.');
    } else if (metrics.averagePercentage < minLetterPct) {
      hasAcademicFailure = true;
      reasons.push(
        `Grade ${percentageToLetterGrade(metrics.averagePercentage)} (${metrics.averagePercentage.toFixed(1)}%) is below minimum ${rules.minLetterGrade} (${minLetterPct}%).`,
      );
    }
  }

  // 5. Attendance threshold
  if (rules.minAttendance > 0) {
    if (metrics.attendanceRate === null || Number.isNaN(metrics.attendanceRate)) {
      hasHold = true;
      reasons.push('Attendance rate is unavailable.');
    } else if (metrics.attendanceRate < rules.minAttendance) {
      hasAcademicFailure = true;
      reasons.push(
        `Attendance ${metrics.attendanceRate.toFixed(1)}% is below minimum ${rules.minAttendance}%.`,
      );
    }
  }

  // 6. Compulsory subjects check
  for (const required of rules.compulsorySubjects) {
    const needle = required.trim().toLowerCase();
    if (!needle) continue;
    const match = metrics.subjects.find(
      (s) => s.subjectName.trim().toLowerCase() === needle,
    );
    if (!match || match.score === null || !match.isApproved) {
      hasHold = true;
      reasons.push(`Compulsory subject "${required.trim()}" lacks approved results.`);
    } else if (failedSubjects.includes(match.subjectName)) {
      hasAcademicFailure = true;
      failedCompulsorySubjects.push(match.subjectName);
      reasons.push(`Failed compulsory subject "${match.subjectName}".`);
    }
  }

  // 7. Max failed subjects check
  if (failedSubjects.length > rules.maxFailedSubjects) {
    hasAcademicFailure = true;
    reasons.push(
      `${failedSubjects.length} failed subject(s) exceed maximum allowed (${rules.maxFailedSubjects}).`,
    );
  }

  // Priority: hold_incomplete > repeat > promote
  let outcome: PromotionOutcome;
  if (hasHold) {
    outcome = 'hold_incomplete';
  } else if (hasAcademicFailure) {
    outcome = 'repeat';
  } else {
    outcome = 'promote';
    reasons.push('Meets all configured promotion criteria.');
  }

  return {
    outcome,
    reasons,
    failedSubjects,
    failedCompulsorySubjects,
    unapprovedSubjects,
    missingSubjects,
    letterGrade: percentageToLetterGrade(metrics.averagePercentage),
  };
}

export function validatePromotionDecisionOverride(params: {
  automatedOutcome: PromotionOutcome;
  finalAction: PromotionDecisionAction;
  overrideReason?: string | null;
}): { ok: boolean; error?: string } {
  const isOverride =
    params.automatedOutcome === 'hold_incomplete' ||
    (params.automatedOutcome === 'promote' && params.finalAction !== 'promote') ||
    (params.automatedOutcome === 'repeat' && params.finalAction !== 'repeat') ||
    (params.automatedOutcome === 'defer' && params.finalAction !== 'defer');

  if (isOverride && !params.overrideReason?.trim()) {
    return {
      ok: false,
      error: 'A written justification reason is required whenever overriding the automated outcome.',
    };
  }
  return { ok: true };
}

export function buildPromotionEventReason(meta: {
  sourceClass: string;
  targetClass: string;
  targetYear: string;
  automatedOutcome: PromotionOutcome;
  finalAction: PromotionDecisionAction;
  overrideReason?: string | null;
}): string {
  const base = `${meta.sourceClass} -> ${meta.targetClass} (${meta.targetYear}) | auto:${meta.automatedOutcome} -> final:${meta.finalAction}`;
  const trimmed = meta.overrideReason?.trim();
  return trimmed ? `${base} | note:${trimmed.slice(0, 400)}` : base;
}

export function parsePromotionEventReason(raw: string | null): {
  sourceClass: string;
  targetClass: string;
  targetYear: string;
  automatedOutcome: string;
  finalAction: string;
  note: string | null;
} {
  const fallback = {
    sourceClass: 'Unknown',
    targetClass: 'Unknown',
    targetYear: 'Unknown',
    automatedOutcome: 'unknown',
    finalAction: 'unknown',
    note: raw || null,
  };
  if (!raw) return fallback;

  const parts = raw.split(' | ').map((p) => p.trim());
  const routePart = parts[0] || '';
  const routeMatch = routePart.match(/^(.*?)\s*->\s*(.*?)\s*\(([^)]+)\)$/);
  if (!routeMatch) return fallback;

  const decisionPart = parts.find((p) => p.startsWith('auto:')) || '';
  const decisionMatch = decisionPart.match(/^auto:([^\s]+)\s*->\s*final:([^\s]+)$/);
  const notePart = parts.find((p) => p.startsWith('note:'));

  return {
    sourceClass: routeMatch[1].trim(),
    targetClass: routeMatch[2].trim(),
    targetYear: routeMatch[3].trim(),
    automatedOutcome: decisionMatch?.[1] || 'unknown',
    finalAction: decisionMatch?.[2] || 'unknown',
    note: notePart ? notePart.slice(5).trim() : null,
  };
}

export function csvEscapeCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}
