import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  assessStudentEligibility,
  canTransitionSessionStatus,
  getNextStudentLifecycleStatus,
  summarizeClearances,
  validateDualControl,
  type LifecyclePolicyRules,
} from '@/lib/graduation/eligibility-engine';
import { CANONICAL_PERMISSIONS } from '@/lib/auth/permissions-registry';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const STANDARD_RULES: LifecyclePolicyRules = {
  thresholdMode: 'combined',
  minPercentage: 50,
  minGpa: 2.0,
  minAttendance: 75,
  minCredits: 20,
  maxFailedSubjects: 1,
  compulsorySubjects: ['English', 'Mathematics'],
  requireFeeClearance: true,
  blockOnMalpracticeHold: true,
  dualControl: true,
};

describe('GRAD-001 — Hybrid Eligibility, Lifecycle Separation & Migration 055', () => {
  test('missing or unapproved examination results always produce incomplete (never an assumed pass)', () => {
    const missingRes = assessStudentEligibility(
      {
        studentId: 'stu-1',
        averagePercentage: 78,
        gpa: 3.4,
        attendanceRate: 92,
        creditsEarned: 24,
        hasUnapprovedResults: false,
        hasMissingResults: true,
        hasMalpracticeHold: false,
        subjects: [],
      },
      STANDARD_RULES,
    );
    assert.equal(missingRes.academicEligibility, 'incomplete');
    assert.equal(missingRes.completionOutcome, 'incomplete');

    const unapprovedRes = assessStudentEligibility(
      {
        studentId: 'stu-2',
        averagePercentage: 82,
        gpa: 3.6,
        attendanceRate: 95,
        creditsEarned: 24,
        hasUnapprovedResults: true,
        hasMissingResults: false,
        hasMalpracticeHold: false,
        subjects: [
          { subjectName: 'English', score: 80, isApproved: false },
          { subjectName: 'Mathematics', score: 84, isApproved: true },
        ],
      },
      STANDARD_RULES,
    );
    assert.equal(unapprovedRes.academicEligibility, 'incomplete');
    assert.deepEqual(unapprovedRes.unapprovedSubjects, ['English']);
  });

  test('malpractice hold blocks eligibility confirmation as incomplete', () => {
    const result = assessStudentEligibility(
      {
        studentId: 'stu-3',
        averagePercentage: 85,
        gpa: 3.8,
        attendanceRate: 96,
        creditsEarned: 24,
        hasUnapprovedResults: false,
        hasMissingResults: false,
        hasMalpracticeHold: true,
        subjects: [
          { subjectName: 'English', score: 85, isApproved: true },
          { subjectName: 'Mathematics', score: 85, isApproved: true },
        ],
      },
      STANDARD_RULES,
    );
    assert.equal(result.academicEligibility, 'incomplete');
  });

  test('failed compulsory subject or insufficient threshold yields ineligible / repeating', () => {
    const result = assessStudentEligibility(
      {
        studentId: 'stu-4',
        averagePercentage: 62,
        gpa: 2.5,
        attendanceRate: 88,
        creditsEarned: 24,
        hasUnapprovedResults: false,
        hasMissingResults: false,
        hasMalpracticeHold: false,
        subjects: [
          { subjectName: 'English', score: 70, isApproved: true },
          { subjectName: 'Mathematics', score: 42, isApproved: true },
        ],
      },
      STANDARD_RULES,
    );
    assert.equal(result.academicEligibility, 'ineligible');
    assert.equal(result.completionOutcome, 'repeating');
    assert.deepEqual(result.failedSubjects, ['Mathematics']);
  });

  test('eligible student produces completed outcome and immutable snapshots', () => {
    const subjects = [
      { subjectName: 'English', score: 76, isApproved: true },
      { subjectName: 'Mathematics', score: 81, isApproved: true },
    ];
    const compulsorySubjects = ['English', 'Mathematics'];
    const result = assessStudentEligibility(
      {
        studentId: 'stu-5',
        averagePercentage: 78.5,
        gpa: 3.5,
        attendanceRate: 94,
        creditsEarned: 24,
        hasUnapprovedResults: false,
        hasMissingResults: false,
        hasMalpracticeHold: false,
        subjects,
      },
      { ...STANDARD_RULES, compulsorySubjects },
      { policyId: 'pol-1', version: 2, policyType: 'formal_graduation' },
    );

    assert.equal(result.academicEligibility, 'eligible');
    assert.equal(result.completionOutcome, 'completed');

    // Mutate originals after assessment — snapshots must remain unchanged
    subjects[0].score = 10;
    compulsorySubjects.push('Physics');
    const snapSubjects = result.resultsSnapshot.subjects as Array<{ score: number }>;
    const snapCompulsory = result.policySnapshot.compulsory_subjects as string[];
    assert.equal(snapSubjects[0].score, 76);
    assert.deepEqual(snapCompulsory, ['English', 'Mathematics']);
  });

  test('intermediate stage completion keeps student active; only finalized formal graduation sets graduated', () => {
    assert.equal(getNextStudentLifecycleStatus('stage_completion', true), 'active');
    assert.equal(getNextStudentLifecycleStatus('stage_completion', false), 'active');
    assert.equal(getNextStudentLifecycleStatus('formal_graduation', false), 'active');
    assert.equal(getNextStudentLifecycleStatus('formal_graduation', true), 'graduated');
  });

  test('dual control rejects same verifier and approver when enabled', () => {
    assert.equal(validateDualControl(true, 'usr-1', 'usr-1').ok, false);
    assert.equal(validateDualControl(true, 'usr-1', 'usr-2').ok, true);
    assert.equal(validateDualControl(false, 'usr-1', 'usr-1').ok, true);
  });

  test('session status machine and clearance summaries enforce lifecycle rules', () => {
    assert.equal(canTransitionSessionStatus('draft', 'open'), true);
    assert.equal(canTransitionSessionStatus('draft', 'finalized'), false);
    assert.equal(canTransitionSessionStatus('finalized', 'completed'), true);
    assert.equal(canTransitionSessionStatus('cancelled', 'open'), false);

    assert.equal(summarizeClearances([]), 'pending');
    assert.equal(summarizeClearances(['cleared', 'hold']), 'hold');
    assert.equal(summarizeClearances(['cleared', 'pending']), 'pending');
    assert.equal(summarizeClearances(['cleared', 'waived']), 'cleared');
  });

  test('migration 055 reconciles all 70 canonical permissions, enforces strict RLS, omits alumni table, and protects history', () => {
    const sql047 = read('supabase/migrations/047_rbac_database_foundation.sql');
    const sql054 = read('supabase/migrations/054_exam_rls_and_schema_alignment.sql');
    const sql055 = read('supabase/migrations/055_academic_lifecycle_foundation.sql');

    const extractKeys = (sql: string): string[] => {
      const m = sql.match(/INSERT INTO public\.permissions_catalog[\s\S]*?VALUES([\s\S]*?)ON CONFLICT/i);
      assert.ok(m, 'Missing permissions_catalog seed block');
      return [...m[1].matchAll(/\('([a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+)'/g)].map((x) => x[1]);
    };

    const sql056 = read('supabase/migrations/056_alumni_network_module.sql');
    const sql057 = read('supabase/migrations/057_medical_health_module.sql');
    const sql058 = read('supabase/migrations/058_documents_module.sql');
    const sql060 = read('supabase/migrations/060_calendar_events_permission.sql');
    const sql061 = read('supabase/migrations/061_discipline_permissions_catalog.sql');
    const allSeeded = new Set([
      ...extractKeys(sql047),
      ...extractKeys(sql054),
      ...extractKeys(sql055),
      ...extractKeys(sql056),
      ...extractKeys(sql057),
      ...extractKeys(sql058),
      ...extractKeys(sql060),
      ...extractKeys(sql061),
    ]);
    assert.deepEqual(
      [...allSeeded].sort(),
      [...CANONICAL_PERMISSIONS].sort(),
      '047 + 054 + 055 + 056 + 057 + 058 + 060 + 061 permissions_catalog seed must match all 70 CANONICAL_PERMISSIONS exactly',
    );

    // Alumni table is explicitly deferred
    assert.doesNotMatch(sql055, /CREATE TABLE.*alumni/i);

    // All 9 core tables created with RLS enabled
    const tables = [
      'lifecycle_stage_configs',
      'lifecycle_policies',
      'academic_cycle_completions',
      'graduation_sessions',
      'graduation_candidates',
      'graduation_clearances',
      'graduation_ceremonies',
      'graduation_certificates',
      'student_lifecycle_events',
    ];
    for (const tbl of tables) {
      assert.match(sql055, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}\\b`));
      assert.match(sql055, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY;`));
    }

    // Every WITH CHECK policy enforces explicit admin role checks
    const policyBlocks = sql055.split(/CREATE POLICY\s+/i).slice(1);
    assert.ok(policyBlocks.length >= 16);
    for (const block of policyBlocks) {
      const stmt = block.slice(0, block.indexOf(';'));
      if (/WITH CHECK/i.test(stmt)) {
        const withCheckPart = stmt.slice(stmt.search(/WITH CHECK/i));
        assert.match(withCheckPart, /public\.is_(school_admin|org_admin|super_admin)\(\)/);
      }
    }

    // Key triggers & ON DELETE RESTRICT protections
    assert.match(sql055, /REFERENCES public\.students\(id\) ON DELETE RESTRICT/);
    assert.match(sql055, /validate_lifecycle_tenant_integrity/);
    assert.match(sql055, /enforce_dual_control_approval/);
    assert.match(sql055, /prevent_finalized_record_mutation/);
    assert.match(sql055, /ensure_candidate_finalized_before_certificate/);
  });

  test('consolidated graduation and promotion routes remove hardcoded mock arrays', () => {
    assert.doesNotMatch(read('src/app/[tenant]/admin/students/graduation/page.tsx'), /mockGraduates/);
    assert.doesNotMatch(read('src/app/[tenant]/admin/academics/graduation-rules/page.tsx'), /mockGradRules/);
    assert.doesNotMatch(read('src/app/[tenant]/admin/academics/promotion-rules/page.tsx'), /mockPromotionRules/);
    assert.doesNotMatch(read('src/app/[tenant]/admin/academics/examinations/promotion/page.tsx'), /mockStudentsPromotion/);
    // Graduation page must not auto-move students into alumni pool
    assert.doesNotMatch(read('src/app/[tenant]/admin/students/graduation/page.tsx'), /alumni status pool/i);
  });
});
