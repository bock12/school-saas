import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPromotionEventReason,
  csvEscapeCell,
  DEFAULT_PROMOTION_RULES,
  evaluatePromotionCandidate,
  parsePromotionEventReason,
  percentageToGpa,
  percentageToLetterGrade,
  validatePromotionDecisionOverride,
} from '@/lib/promotions/evaluator';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Promotion Engine — Evaluator, RBAC, Safety & Live DB Wiring', () => {
  test('missing or unapproved exam marks always hold student as incomplete (never auto-promote)', () => {
    const missing = evaluatePromotionCandidate(
      {
        studentId: 's1',
        averagePercentage: null,
        gpa: null,
        attendanceRate: 95,
        subjects: [],
        hasMissingResults: true,
        hasUnapprovedResults: false,
        hasMalpracticeHold: false,
        isSuspended: false,
        feesCleared: true,
        outstandingFeeBalance: 0,
        creditsEarned: null,
      },
      DEFAULT_PROMOTION_RULES,
    );
    assert.equal(missing.outcome, 'hold_incomplete');

    const unapproved = evaluatePromotionCandidate(
      {
        studentId: 's2',
        averagePercentage: 84,
        gpa: 4.0,
        attendanceRate: 96,
        subjects: [
          { subjectName: 'English', score: 82, maxScore: 100, isApproved: false },
          { subjectName: 'Mathematics', score: 86, maxScore: 100, isApproved: true },
        ],
        hasMissingResults: false,
        hasUnapprovedResults: true,
        hasMalpracticeHold: false,
        isSuspended: false,
        feesCleared: true,
        outstandingFeeBalance: 0,
        creditsEarned: null,
      },
      DEFAULT_PROMOTION_RULES,
    );
    assert.equal(unapproved.outcome, 'hold_incomplete');
    assert.deepEqual(unapproved.unapprovedSubjects, ['English']);
  });

  test('passing approved metrics promote; failed compulsory subject or low average recommends repeat', () => {
    const promote = evaluatePromotionCandidate(
      {
        studentId: 's3',
        averagePercentage: 76,
        gpa: 3.5,
        attendanceRate: 91,
        subjects: [
          { subjectName: 'English', score: 74, maxScore: 100, isApproved: true },
          { subjectName: 'Mathematics', score: 78, maxScore: 100, isApproved: true },
        ],
        hasMissingResults: false,
        hasUnapprovedResults: false,
        hasMalpracticeHold: false,
        isSuspended: false,
        feesCleared: true,
        outstandingFeeBalance: 0,
        creditsEarned: 2,
      },
      DEFAULT_PROMOTION_RULES,
    );
    assert.equal(promote.outcome, 'promote');
    assert.equal(promote.letterGrade, 'B');

    const repeat = evaluatePromotionCandidate(
      {
        studentId: 's4',
        averagePercentage: 61,
        gpa: 3.0,
        attendanceRate: 88,
        subjects: [
          { subjectName: 'English', score: 72, maxScore: 100, isApproved: true },
          { subjectName: 'Mathematics', score: 45, maxScore: 100, isApproved: true },
        ],
        hasMissingResults: false,
        hasUnapprovedResults: false,
        hasMalpracticeHold: false,
        isSuspended: false,
        feesCleared: true,
        outstandingFeeBalance: 0,
        creditsEarned: 1,
      },
      DEFAULT_PROMOTION_RULES,
    );
    assert.equal(repeat.outcome, 'repeat');
    assert.deepEqual(repeat.failedCompulsorySubjects, ['Mathematics']);
  });

  test('malpractice holds, suspensions, and required fee balances block auto-promotion', () => {
    const base = {
      studentId: 's5',
      averagePercentage: 80,
      gpa: 4.0,
      attendanceRate: 92,
      subjects: [
        { subjectName: 'English', score: 80, maxScore: 100, isApproved: true },
        { subjectName: 'Mathematics', score: 80, maxScore: 100, isApproved: true },
      ],
      hasMissingResults: false,
      hasUnapprovedResults: false,
      hasMalpracticeHold: false,
      isSuspended: false,
      feesCleared: false,
      outstandingFeeBalance: 250,
      creditsEarned: 2,
    };

    assert.equal(
      evaluatePromotionCandidate({ ...base, hasMalpracticeHold: true }, DEFAULT_PROMOTION_RULES).outcome,
      'hold_incomplete',
    );
    assert.equal(
      evaluatePromotionCandidate({ ...base, isSuspended: true }, DEFAULT_PROMOTION_RULES).outcome,
      'hold_incomplete',
    );
    assert.equal(
      evaluatePromotionCandidate(base, { ...DEFAULT_PROMOTION_RULES, requireFeeClearance: true }).outcome,
      'hold_incomplete',
    );
    assert.equal(
      evaluatePromotionCandidate(base, { ...DEFAULT_PROMOTION_RULES, requireFeeClearance: false }).outcome,
      'promote',
    );
  });

  test('override validation, audit reason round-trip, GPA/letter helpers, and CSV escaping work', () => {
    assert.equal(
      validatePromotionDecisionOverride({ automatedOutcome: 'promote', finalAction: 'promote' }).ok,
      true,
    );
    assert.equal(
      validatePromotionDecisionOverride({ automatedOutcome: 'repeat', finalAction: 'promote', overrideReason: '' }).ok,
      false,
    );
    assert.equal(
      validatePromotionDecisionOverride({
        automatedOutcome: 'hold_incomplete',
        finalAction: 'promote',
        overrideReason: 'Approved by academic board',
      }).ok,
      true,
    );

    const encoded = buildPromotionEventReason({
      sourceClass: 'JSS 2',
      targetClass: 'JSS 3',
      targetYear: '2026-2027',
      automatedOutcome: 'repeat',
      finalAction: 'promote',
      overrideReason: 'Summer exam passed',
    });
    const decoded = parsePromotionEventReason(encoded);
    assert.equal(decoded.sourceClass, 'JSS 2');
    assert.equal(decoded.targetClass, 'JSS 3');
    assert.equal(decoded.targetYear, '2026-2027');
    assert.equal(decoded.automatedOutcome, 'repeat');
    assert.equal(decoded.finalAction, 'promote');
    assert.equal(decoded.note, 'Summer exam passed');

    assert.equal(percentageToLetterGrade(85), 'A');
    assert.equal(percentageToGpa(85), 4.0);
    assert.equal(csvEscapeCell('=CMD|calc'), "'=CMD|calc");
  });

  test('live Promotion Engine replaces mocks and duplicate 054 graduation backend is removed', () => {
    const promoPage = read('src/app/[tenant]/admin/students/promotions/page.tsx');
    assert.doesNotMatch(promoPage, /INITIAL_PROMOTION_RUNS|SAMPLE_CANDIDATES/);
    assert.doesNotMatch(promoPage, /dangerouslySetInnerHTML|window\\.open|window\\.alert|window\\.confirm/);
    assert.match(promoPage, /executePromotionRun/);

    const promoActions = read('src/lib/actions/promotions.ts');
    assert.match(promoActions, /authorizeServerAction\\(/);
    assert.match(promoActions, /requireServerActionAuthorization\\(/);
    assert.match(promoActions, /BEGIN/);
    assert.match(promoActions, /ROLLBACK/);

    // Duplicate 054 backend files removed
    assert.equal(fs.existsSync(path.join(ROOT, 'src/app/[tenant]/admin/graduation/actions.ts')), false);
    assert.equal(fs.existsSync(path.join(ROOT, 'src/lib/db/graduation-db.ts')), false);
    // Historical migration preserved
    assert.equal(fs.existsSync(path.join(ROOT, 'supabase/migrations/054_graduation_module.sql')), true);

    const gradPage = read('src/app/[tenant]/admin/students/graduation/page.tsx');
    assert.doesNotMatch(gradPage, /dangerouslySetInnerHTML|window\\.open|window\\.alert|window\\.confirm/);
    assert.doesNotMatch(gradPage, /alumni status pool/i);
    assert.match(gradPage, /examinations\\/transcripts/);
    assert.match(gradPage, /enrollAndAssessGraduationCandidates/);
    assert.match(gradPage, /reissueGraduationCertificate/);
    assert.match(gradPage, /revokeGraduationCertificate/);
  });

  test('stage configs, ceremonies, bulk actions, reversal, public verify, portal ownership, notifications, and print styles are wired safely', () => {
    const gradActions = read('src/lib/actions/graduation.ts');
    assert.match(gradActions, /upsertLifecycleStageConfig/);
    assert.match(gradActions, /getLifecycleStageConfigs/);
    assert.match(gradActions, /deleteLifecycleStageConfig/);
    assert.match(gradActions, /getGraduationCeremonies/);
    assert.match(gradActions, /syncSessionCeremonyRoster/);
    assert.match(gradActions, /upsertGraduationCeremonyRecord/);
    assert.match(gradActions, /bulkVerifyGraduationCandidates/);
    assert.match(gradActions, /bulkApproveOrFinalizeCandidates/);
    assert.match(gradActions, /bulkIssueGraduationCertificates/);
    assert.match(gradActions, /creditsEarned:\\s*m\\.creditsEarned/);
    assert.match(gradActions, /emitStudentLifecycleNotification/);

    const promoActions = read('src/lib/actions/promotions.ts');
    assert.match(promoActions, /stageConfigs/);
    assert.match(promoActions, /getPromotionRunDetails/);
    assert.match(promoActions, /reversePromotionRun/);
    assert.match(promoActions, /promotion_reversed/);

    const verifyAction = read('src/lib/actions/certificate-verify.ts');
    const verifyCodeOnly = verifyAction
      .replace(/\\/\\*[\\s\\S]*?\\*\\//g, '')
      .replace(/\\/\\/.*$/gm, '');
    assert.match(verifyCodeOnly, /MIN_CODE_LENGTH/);
    assert.doesNotMatch(verifyCodeOnly, /admission_number|email|phone|grades|exam_marks/i);
    assert.match(read('src/app/[tenant]/verify/page.tsx'), /verifyPublicCertificate/);

    const portalAction = read('src/lib/actions/portal-lifecycle.ts');
    assert.match(portalAction, /supabase\\.auth\\.getUser\\(\\)/);
    assert.match(portalAction, /s\\.profile_id\\s*=\\s*\\$2/);
    assert.match(portalAction, /pa\\.profile_id\\s*=\\s*\\$2/);
    assert.match(portalAction, /student_parents/);

    const tenantRoutes = [
      'src/app/[tenant]/student/graduation/page.tsx',
      'src/app/[tenant]/parent/graduation/page.tsx',
      'src/app/[tenant]/verify/page.tsx',
    ];
    for (const route of tenantRoutes) {
      assert.equal(fs.existsSync(path.join(ROOT, route)), true, `Missing tenant route: ${route}`);
    }
    const encodedRouteArtifacts = [
      'src/app/%5Btenant%5D/student/graduation/page.tsx',
      'src/app/%5Btenant%5D/parent/graduation/page.tsx',
      'src/app/%5Btenant%5D/verify/page.tsx',
      'src/app/%5Btenant%5D/admin/academics/graduation-rules/page.tsx',
      'src/app/%5Btenant%5D/admin/students/graduation/page.tsx',
      'src/app/%5Btenant%5D/admin/students/promotions/page.tsx',
    ];
    for (const route of encodedRouteArtifacts) {
      assert.equal(fs.existsSync(path.join(ROOT, route)), false, `Unexpected encoded route artifact: ${route}`);
    }

    assert.match(read('src/components/tenant/student-sidebar.tsx'), /\\/student\\/graduation/);
    assert.match(read('src/components/tenant/parent-sidebar.tsx'), /\\/graduation/);
    assert.match(read('src/app/globals.css'), /@media print/);
    assert.match(read('src/app/globals.css'), /\\.printable-certificate/);

    const metrics = read('src/lib/lifecycle/student-metrics.ts');
    assert.match(metrics, /entry\\.creditsEarned = approvedScoredSubjects\\.length > 0 \\? passedApprovedCount : null/);

    const notifs = read('src/lib/lifecycle/notifications.ts');
    assert.match(notifs, /public\\.notifications/);
    assert.match(notifs, /public\\.notification_recipients/);

    const rulesPage = read('src/app/[tenant]/admin/academics/graduation-rules/page.tsx');
    assert.match(rulesPage, /Stage Progression Map/);
    assert.doesNotMatch(rulesPage, /dangerouslySetInnerHTML|window\\.open|window\\.alert|window\\.confirm/);
  });
});
