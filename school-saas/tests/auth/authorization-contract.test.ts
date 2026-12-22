/**
 * ============================================================================
 * AUTHORIZATION CONTRACT TESTS (MATRIX-DRIVEN)
 * Architecture: TASK-0007 Phase 3A — Canonical Authorization Engine
 * Mathematical & Empirical Verification of the Canonical RBAC Matrix
 * Verifies both Positive Grants and Negative Space (Default-Deny)
 * ============================================================================
 */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  CANONICAL_PERMISSIONS,
  BASE_ROLES,
  STAFF_ASSIGNMENT_TYPES,
  type CanonicalPermission,
  type BaseRole,
  type StaffAssignmentType,
  getBaseRoleGrants,
  getAssignmentGrants,
  getPermissionDefinition,
} from '@/lib/auth/permissions-registry';

import {
  evaluateAuthorization,
  createTestSecurityContext,
  type ResourceTarget,
  type ResolvedStaffAssignment,
} from '@/lib/auth/authorization-engine';

describe('Canonical Authorization Contract — Matrix-Driven Verification', () => {

  // --------------------------------------------------------------------------
  // 1. BASE ROLES: POSITIVE & NEGATIVE CONTRACT
  // --------------------------------------------------------------------------
  describe('Group 1 — Base Roles Full Matrix (Positive Grants & Negative Space)', () => {
    for (const role of BASE_ROLES) {
      test(`Base Role [${role}] strictly enforces declared grants and denies unentitled permissions`, () => {
        const grants = getBaseRoleGrants(role);
        const grantedPerms = new Set(grants.map((g) => g.permission));

        const ctx = createTestSecurityContext({
          actorId: `usr-${role}-contract`,
          baseRole: role,
          tenantId: 'ten-school-contract',
          isSuperAdmin: role === 'super_admin',
          verifiedChildStudentIds: ['stu-verified-child'],
          activeAssignments: [],
        });

        for (const perm of CANONICAL_PERMISSIONS) {
          const permDef = getPermissionDefinition(perm);
          const isGranted = grantedPerms.has(perm);

          // Build appropriate valid target for the permission
          const target: ResourceTarget = {
            tenantId: 'ten-school-contract',
            departmentId: 'dept-contract',
            sectionId: 'sec-contract',
            subjectOfferingId: 'off-contract',
            ownerId: role === 'parent' ? 'stu-verified-child' : `usr-${role}-contract`,
            submitterId: 'other-actor-id',
            stage: 'draft',
          };

          const decision = evaluateAuthorization(ctx, perm, target);

          if (isGranted) {
            // Must ALLOW
            assert.equal(
              decision.allowed,
              true,
              `Base role [${role}] MUST be allowed permission [${perm}]`
            );
            assert.equal(decision.decision, 'ALLOW');
            assert.equal(decision.code, 'AUTHORIZED');
          } else {
            // Must DENY (Default Deny / Negative Space)
            assert.equal(
              decision.allowed,
              false,
              `Base role [${role}] MUST be denied unentitled permission [${perm}] (Negative Space Violation!)`
            );
            assert.equal(decision.decision, 'DENY');
            assert.ok(
              decision.code === 'PERMISSION_NOT_GRANTED' ||
                decision.code === 'OUT_OF_SCOPE' ||
                decision.code === 'TENANT_CONTEXT_MISSING',
              `Expected denial code for [${role}] on [${perm}], got: ${decision.code}`
            );
          }
        }
      });
    }
  });

  // --------------------------------------------------------------------------
  // 2. FUNCTIONAL ASSIGNMENTS: POSITIVE & NEGATIVE CONTRACT
  // --------------------------------------------------------------------------
  describe('Group 2 — Functional Assignments Full Matrix (Positive Grants & Negative Space)', () => {
    for (const assignmentType of STAFF_ASSIGNMENT_TYPES) {
      test(`Functional Assignment [${assignmentType}] strictly grants declared permissions and denies unentitled permissions`, () => {
        const grants = getAssignmentGrants(assignmentType);
        const grantedPerms = new Set(grants.map((g) => g.permission));

        const activeAssignment: ResolvedStaffAssignment = {
          id: `asg-${assignmentType}-contract`,
          assignmentType,
          tenantId: 'ten-school-contract',
          academicYearId: 'ay-contract-current',
          departmentId: 'dept-contract',
          sectionId: 'sec-contract',
          subjectOfferingId: 'off-contract',
          status: 'active',
          isActive: true,
          effectiveFrom: '2026-09-01',
          effectiveUntil: '2027-06-30',
        };

        // Teacher holding ONLY this specific functional assignment
        const ctx = createTestSecurityContext({
          actorId: `usr-${assignmentType}-contract`,
          baseRole: 'teacher',
          tenantId: 'ten-school-contract',
          evaluationDate: '2026-10-15',
          activeAssignments: [activeAssignment],
        });

        // Base teacher permissions (inherent)
        const baseTeacherPerms = new Set(
          getBaseRoleGrants('teacher').map((g) => g.permission)
        );

        for (const perm of CANONICAL_PERMISSIONS) {
          const isExplicitlyGranted =
            grantedPerms.has(perm) || baseTeacherPerms.has(perm);

          const target: ResourceTarget = {
            tenantId: 'ten-school-contract',
            departmentId: 'dept-contract',
            sectionId: 'sec-contract',
            subjectOfferingId: 'off-contract',
            ownerId: `usr-${assignmentType}-contract`,
            submitterId: 'other-colleague-id',
            stage: 'draft',
          };

          const decision = evaluateAuthorization(ctx, perm, target);

          if (isExplicitlyGranted) {
            assert.equal(
              decision.allowed,
              true,
              `Assignment [${assignmentType}] MUST be allowed permission [${perm}]`
            );
            assert.equal(decision.decision, 'ALLOW');
          } else {
            // Must DENY (Default Deny / Negative Space)
            assert.equal(
              decision.allowed,
              false,
              `Assignment [${assignmentType}] MUST be denied unentitled permission [${perm}]`
            );
            assert.equal(decision.decision, 'DENY');
          }
        }
      });
    }
  });

  // --------------------------------------------------------------------------
  // 3. SEPARATION OF DUTIES CONSTITUTIONAL INVARIANTS
  // --------------------------------------------------------------------------
  describe('Group 3 — Constitutional SoD Invariants across All 33 Permissions', () => {
    test('exams.results.approve is NEVER held by any teacher assignment (VP, EO, HOD, FM, ST, AT)', () => {
      for (const assignmentType of STAFF_ASSIGNMENT_TYPES) {
        const assignmentGrants = getAssignmentGrants(assignmentType);
        const hasApproval = assignmentGrants.some(
          (g) => g.permission === 'exams.results.approve'
        );
        assert.equal(
          hasApproval,
          false,
          `Constitutional Violation: Assignment [${assignmentType}] must NEVER hold exams.results.approve`
        );
      }
    });

    test('exams.results.publish is NEVER held by any teacher assignment (VP, EO, HOD, FM, ST, AT)', () => {
      for (const assignmentType of STAFF_ASSIGNMENT_TYPES) {
        const assignmentGrants = getAssignmentGrants(assignmentType);
        const hasPublish = assignmentGrants.some(
          (g) => g.permission === 'exams.results.publish'
        );
        assert.equal(
          hasPublish,
          false,
          `Constitutional Violation: Assignment [${assignmentType}] must NEVER hold exams.results.publish`
        );
      }
    });

    test('exams.results.approve and publish: among base roles, strictly held ONLY by super_admin, org_admin, school_admin; strictly denied to teacher, student, parent', () => {
      const allowedRoles: BaseRole[] = ['super_admin', 'org_admin', 'school_admin'];
      const deniedRoles: BaseRole[] = ['teacher', 'student', 'parent'];

      for (const role of allowedRoles) {
        const grants = getBaseRoleGrants(role);
        const hasApprove = grants.some((g) => g.permission === 'exams.results.approve');
        const hasPublish = grants.some((g) => g.permission === 'exams.results.publish');
        assert.equal(
          hasApprove,
          true,
          `Administrative role [${role}] MUST hold exams.results.approve`
        );
        assert.equal(
          hasPublish,
          true,
          `Administrative role [${role}] MUST hold exams.results.publish`
        );
      }

      for (const role of deniedRoles) {
        const grants = getBaseRoleGrants(role);
        const hasApprove = grants.some((g) => g.permission === 'exams.results.approve');
        const hasPublish = grants.some((g) => g.permission === 'exams.results.publish');
        assert.equal(
          hasApprove,
          false,
          `Non-administrative role [${role}] must NEVER hold exams.results.approve`
        );
        assert.equal(
          hasPublish,
          false,
          `Non-administrative role [${role}] must NEVER hold exams.results.publish`
        );
      }
    });

    test('curriculum.version.publish is held by school_admin and org_admin, NEVER by VP or HOD', () => {
      for (const assignmentType of ['vice_principal', 'hod'] as StaffAssignmentType[]) {
        const assignmentGrants = getAssignmentGrants(assignmentType);
        const hasPublish = assignmentGrants.some(
          (g) => g.permission === 'curriculum.version.publish'
        );
        assert.equal(
          hasPublish,
          false,
          `Constitutional Violation: Assignment [${assignmentType}] must NEVER hold curriculum.version.publish`
        );
      }
    });

    test('platform management permissions are NEVER granted to any role other than super_admin', () => {
      const platformPerms: CanonicalPermission[] = [
        'platform.tenants.manage',
        'platform.billing.manage',
        'platform.leads.manage',
      ];

      for (const role of BASE_ROLES) {
        if (role === 'super_admin') continue;
        const grants = getBaseRoleGrants(role);
        for (const pp of platformPerms) {
          const has = grants.some((g) => g.permission === pp);
          assert.equal(
            has,
            false,
            `Role [${role}] must NEVER hold platform permission [${pp}]`
          );
        }
      }

      for (const asg of STAFF_ASSIGNMENT_TYPES) {
        const grants = getAssignmentGrants(asg);
        for (const pp of platformPerms) {
          const has = grants.some((g) => g.permission === pp);
          assert.equal(
            has,
            false,
            `Staff assignment [${asg}] must NEVER hold platform permission [${pp}]`
          );
        }
      }
    });
  });

  // --------------------------------------------------------------------------
  // 4. PHASE 3C COHORT 1: 39-PERMISSION CANONICAL EXTENSION & DEMARCATION
  // --------------------------------------------------------------------------
  describe('Group 4 — Phase 3C Cohort 1 Catalog & Demarcation Invariants', () => {
    const PHASE_3A_PERMISSIONS: CanonicalPermission[] = [
      'admissions.applicants.view',
      'admissions.applicants.create',
      'admissions.applicants.approve',
      'students.records.view',
      'students.records.manage',
      'students.welfare.manage',
      'attendance.sessions.mark',
      'attendance.sessions.approve',
      'attendance.records.view',
      'curriculum.version.create',
      'curriculum.version.review',
      'curriculum.version.approve',
      'curriculum.version.publish',
      'curriculum.coverage.log',
      'exams.sessions.manage',
      'exams.schedules.manage',
      'exams.results.enter',
      'exams.results.moderate',
      'exams.results.approve',
      'exams.results.publish',
      'exams.results.view',
      'exams.malpractice.manage',
      'exams.appeals.submit',
      'exams.appeals.resolve',
      'exams.cass.export',
      'finance.invoices.view',
      'finance.invoices.manage',
      'finance.waivers.approve',
      'staff.directory.view',
      'staff.allocations.manage',
      'staff.accounts.manage',
      'platform.tenants.manage',
      'platform.billing.manage',
    ];

    const PHASE_3C_NEW_PERMISSIONS: CanonicalPermission[] = [
      'admissions.applicants.manage',
      'admissions.applicants.evaluate',
      'admissions.applicants.place',
      'admissions.letters.dispatch',
      'admissions.applicants.enroll',
      'curriculum.lesson_plan.generate',
    ];

    const ADR_0004_COMMUNICATIONS_PERMISSIONS: CanonicalPermission[] = [
      'notifications.self.view',
      'notifications.self.manage',
      'communications.templates.manage',
      'communications.rules.manage',
      'communications.broadcast.send',
      'communications.broadcast.view',
    ];

    const ADR_0005_LEADS_PERMISSIONS: CanonicalPermission[] = [
      'platform.leads.manage',
    ];

    const EXAM_CATEGORIES_PERMISSIONS: CanonicalPermission[] = [
      'exams.categories.manage',
    ];

    const GRAD_001_PERMISSIONS: CanonicalPermission[] = [
      'graduation.policies.manage',
      'graduation.sessions.manage',
      'graduation.eligibility.verify',
      'graduation.clearance.manage',
      'graduation.decisions.approve',
      'graduation.records.view',
      'graduation.certificates.issue',
    ];

    const ALUMNI_PERMISSIONS: CanonicalPermission[] = [
      'alumni.records.view',
      'alumni.records.manage',
      'alumni.requests.manage',
      'alumni.events.manage',
      'alumni.donations.manage',
    ];

    const HEALTH_PERMISSIONS: CanonicalPermission[] = [
      'health.records.view',
      'health.records.manage',
      'health.visits.manage',
      'health.medications.manage',
    ];

    const DOCUMENTS_PERMISSIONS: CanonicalPermission[] = [
      'documents.records.view',
      'documents.records.manage',
      'documents.records.verify',
      'documents.records.archive',
    ];

    const CALENDAR_PERMISSIONS: CanonicalPermission[] = [
      'calendar.events.manage',
    ];

    test('canonical catalog contains exactly 70 permissions including the two discipline permissions', () => {
      assert.equal(
        CANONICAL_PERMISSIONS.length,
        70,
        `Expected exactly 70 canonical permissions, but found ${CANONICAL_PERMISSIONS.length}`
      );
      assert.equal(PHASE_3A_PERMISSIONS.length, 33);
      assert.equal(PHASE_3C_NEW_PERMISSIONS.length, 6);
      assert.equal(ADR_0004_COMMUNICATIONS_PERMISSIONS.length, 6);
      assert.equal(ADR_0005_LEADS_PERMISSIONS.length, 1);
      assert.equal(EXAM_CATEGORIES_PERMISSIONS.length, 1);
      assert.equal(GRAD_001_PERMISSIONS.length, 7);
      assert.equal(ALUMNI_PERMISSIONS.length, 5);
      assert.equal(HEALTH_PERMISSIONS.length, 4);
      assert.equal(DOCUMENTS_PERMISSIONS.length, 4);
      assert.equal(CALENDAR_PERMISSIONS.length, 1);
      assert.ok(CANONICAL_PERMISSIONS.includes('discipline.records.view'));
      assert.ok(CANONICAL_PERMISSIONS.includes('discipline.records.manage'));

      // Verify every Phase 3A permission is present
      for (const calendarPerm of CALENDAR_PERMISSIONS) {
        assert.ok(CANONICAL_PERMISSIONS.includes(calendarPerm), `Missing calendar permission: ${calendarPerm}`);
      }

      for (const p3aPerm of PHASE_3A_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(p3aPerm),
          `Missing frozen Phase 3A permission: ${p3aPerm}`
        );
      }

      // Verify every Phase 3C new permission is present
      for (const newPerm of PHASE_3C_NEW_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(newPerm),
          `Missing Phase 3C permission: ${newPerm}`
        );
      }

      // Verify every ADR-0004 permission is present
      for (const commsPerm of ADR_0004_COMMUNICATIONS_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(commsPerm),
          `Missing ADR-0004 permission: ${commsPerm}`
        );
      }

      // Verify ADR-0005 leads permission is present
      for (const leadsPerm of ADR_0005_LEADS_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(leadsPerm),
          `Missing ADR-0005 permission: ${leadsPerm}`
        );
      }

      // Verify exams.categories.manage is present and properly scoped
      for (const examCatPerm of EXAM_CATEGORIES_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(examCatPerm),
          `Missing exams category permission: ${examCatPerm}`
        );
      }

      // Verify GRAD-001 permissions are present
      for (const gradPerm of GRAD_001_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(gradPerm),
          `Missing GRAD-001 permission: ${gradPerm}`
        );
      }

      // Verify Alumni Network permissions are present
      for (const alumniPerm of ALUMNI_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(alumniPerm),
          `Missing Alumni permission: ${alumniPerm}`
        );
      }

      // Verify Medical & Health Center permissions are present
      for (const healthPerm of HEALTH_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(healthPerm),
          `Missing Health permission: ${healthPerm}`
        );
      }

      // Verify Digital Document Vault permissions are present
      for (const docPerm of DOCUMENTS_PERMISSIONS) {
        assert.ok(
          CANONICAL_PERMISSIONS.includes(docPerm),
          `Missing Document permission: ${docPerm}`
        );
      }
    });

    test('exams.categories.manage is granted to executive admins, exam_officer, and vice_principal; denied to base teacher, student, parent, and instructional/pastoral assignments', () => {
      const def = getPermissionDefinition('exams.categories.manage');
      assert.equal(def.canonicalScope, 'school');
      assert.deepEqual(def.allowedScopes, ['platform', 'organization', 'school']);

      for (const role of ['super_admin', 'org_admin', 'school_admin'] as BaseRole[]) {
        assert.ok(
          getBaseRoleGrants(role).some((g) => g.permission === 'exams.categories.manage'),
          `Base role [${role}] MUST hold exams.categories.manage`
        );
      }

      for (const role of ['teacher', 'student', 'parent'] as BaseRole[]) {
        assert.equal(
          getBaseRoleGrants(role).some((g) => g.permission === 'exams.categories.manage'),
          false,
          `Base role [${role}] must NEVER hold exams.categories.manage`
        );
      }

      for (const asg of ['exam_officer', 'vice_principal'] as StaffAssignmentType[]) {
        assert.ok(
          getAssignmentGrants(asg).some(
            (g) => g.permission === 'exams.categories.manage' && g.scope === 'school'
          ),
          `Staff assignment [${asg}] MUST hold exams.categories.manage at school scope`
        );
      }

      for (const asg of ['hod', 'form_master', 'subject_teacher', 'assistant_teacher'] as StaffAssignmentType[]) {
        assert.equal(
          getAssignmentGrants(asg).some((g) => g.permission === 'exams.categories.manage'),
          false,
          `Staff assignment [${asg}] must NEVER hold exams.categories.manage`
        );
      }
    });

    test('GRAD-001 graduation.decisions.approve is strictly denied to exam_officer, vice_principal, hod, form_master, teacher, student, and parent', () => {
      for (const role of ['super_admin', 'org_admin', 'school_admin'] as BaseRole[]) {
        assert.ok(
          getBaseRoleGrants(role).some((g) => g.permission === 'graduation.decisions.approve'),
          `Executive role [${role}] must hold graduation.decisions.approve`
        );
      }
      for (const role of ['teacher', 'student', 'parent'] as BaseRole[]) {
        assert.equal(
          getBaseRoleGrants(role).some((g) => g.permission === 'graduation.decisions.approve'),
          false,
          `Base role [${role}] must NOT hold graduation.decisions.approve`
        );
      }
      for (const asg of STAFF_ASSIGNMENT_TYPES) {
        assert.equal(
          getAssignmentGrants(asg).some((g) => g.permission === 'graduation.decisions.approve'),
          false,
          `Staff assignment [${asg}] must NOT hold graduation.decisions.approve`
        );
      }
    });

    test('admissions.applicants.manage, letters.dispatch, applicants.enroll are executive-only (held by super/org/school_admin; denied to teacher/student/parent and all staff assignments)', () => {
      const executivePerms: CanonicalPermission[] = [
        'admissions.applicants.manage',
        'admissions.letters.dispatch',
        'admissions.applicants.enroll',
      ];

      // Base roles allowed
      for (const role of ['super_admin', 'org_admin', 'school_admin'] as BaseRole[]) {
        const grants = getBaseRoleGrants(role);
        for (const perm of executivePerms) {
          assert.ok(
            grants.some((g) => g.permission === perm),
            `Administrative role [${role}] MUST hold ${perm}`
          );
        }
      }

      // Base roles denied
      for (const role of ['teacher', 'student', 'parent'] as BaseRole[]) {
        const grants = getBaseRoleGrants(role);
        for (const perm of executivePerms) {
          assert.equal(
            grants.some((g) => g.permission === perm),
            false,
            `Non-administrative role [${role}] must NEVER hold ${perm}`
          );
        }
      }

      // Staff assignments denied (CRITICAL: exam_officer must NOT receive these)
      for (const asg of STAFF_ASSIGNMENT_TYPES) {
        const grants = getAssignmentGrants(asg);
        for (const perm of executivePerms) {
          assert.equal(
            grants.some((g) => g.permission === perm),
            false,
            `Staff assignment [${asg}] must NEVER receive ${perm}`
          );
        }
      }
    });

    test('admissions.applicants.evaluate and admissions.applicants.place are held by exam_officer and executive admins; denied to other staff and unassigned roles', () => {
      const evalAndPlacePerms: CanonicalPermission[] = [
        'admissions.applicants.evaluate',
        'admissions.applicants.place',
      ];

      // Exam Officer receives both
      const eoGrants = getAssignmentGrants('exam_officer');
      for (const perm of evalAndPlacePerms) {
        assert.ok(
          eoGrants.some((g) => g.permission === perm && g.scope === 'school'),
          `exam_officer MUST hold ${perm} at school scope`
        );
      }

      // Executive admins receive both
      for (const role of ['super_admin', 'org_admin', 'school_admin'] as BaseRole[]) {
        const grants = getBaseRoleGrants(role);
        for (const perm of evalAndPlacePerms) {
          assert.ok(
            grants.some((g) => g.permission === perm),
            `Admin role [${role}] MUST hold ${perm}`
          );
        }
      }

      // Other staff assignments strictly denied
      const otherStaffAssignments: StaffAssignmentType[] = [
        'vice_principal',
        'hod',
        'form_master',
        'subject_teacher',
        'assistant_teacher',
      ];
      for (const asg of otherStaffAssignments) {
        const grants = getAssignmentGrants(asg);
        for (const perm of evalAndPlacePerms) {
          assert.equal(
            grants.some((g) => g.permission === perm),
            false,
            `Staff assignment [${asg}] must NEVER receive ${perm}`
          );
        }
      }

      // Non-admin base roles denied
      for (const role of ['teacher', 'student', 'parent'] as BaseRole[]) {
        const grants = getBaseRoleGrants(role);
        for (const perm of evalAndPlacePerms) {
          assert.equal(
            grants.some((g) => g.permission === perm),
            false,
            `Base role [${role}] must NEVER receive ${perm}`
          );
        }
      }
    });

    test('curriculum.lesson_plan.generate is held by subject_teacher (offering), hod (department), and executive admins; denied to base teacher, exam_officer, form_master, vp, student, parent', () => {
      // subject_teacher holds at offering scope
      const stGrants = getAssignmentGrants('subject_teacher');
      assert.ok(
        stGrants.some(
          (g) => g.permission === 'curriculum.lesson_plan.generate' && g.scope === 'offering'
        ),
        'subject_teacher MUST hold curriculum.lesson_plan.generate at offering scope'
      );

      // hod holds at department scope
      const hodGrants = getAssignmentGrants('hod');
      assert.ok(
        hodGrants.some(
          (g) => g.permission === 'curriculum.lesson_plan.generate' && g.scope === 'department'
        ),
        'hod MUST hold curriculum.lesson_plan.generate at department scope'
      );

      // Executive admins hold
      for (const role of ['super_admin', 'org_admin', 'school_admin'] as BaseRole[]) {
        const grants = getBaseRoleGrants(role);
        assert.ok(
          grants.some((g) => g.permission === 'curriculum.lesson_plan.generate'),
          `Admin role [${role}] MUST hold curriculum.lesson_plan.generate`
        );
      }

      // Denied staff assignments
      const deniedAssignments: StaffAssignmentType[] = [
        'exam_officer',
        'vice_principal',
        'form_master',
        'assistant_teacher',
      ];
      for (const asg of deniedAssignments) {
        const grants = getAssignmentGrants(asg);
        assert.equal(
          grants.some((g) => g.permission === 'curriculum.lesson_plan.generate'),
          false,
          `Staff assignment [${asg}] must NEVER receive curriculum.lesson_plan.generate`
        );
      }

      // Denied base roles
      for (const role of ['teacher', 'student', 'parent'] as BaseRole[]) {
        const grants = getBaseRoleGrants(role);
        assert.equal(
          grants.some((g) => g.permission === 'curriculum.lesson_plan.generate'),
          false,
          `Base role [${role}] must NEVER receive curriculum.lesson_plan.generate`
        );
      }
    });

    test('ADR-0005: platform.leads.manage is strictly platform-scoped, granted ONLY to super_admin, and denied to all other base roles and staff assignments', () => {
      const def = getPermissionDefinition('platform.leads.manage');
      assert.equal(def.key, 'platform.leads.manage');
      assert.equal(def.canonicalScope, 'platform');
      assert.deepEqual(def.allowedScopes, ['platform']);

      // super_admin holds it
      const superGrants = getBaseRoleGrants('super_admin');
      assert.ok(
        superGrants.some((g) => g.permission === 'platform.leads.manage' && g.scope === 'platform'),
        'super_admin MUST hold platform.leads.manage at platform scope'
      );

      // All other base roles denied
      for (const role of BASE_ROLES) {
        if (role === 'super_admin') continue;
        const grants = getBaseRoleGrants(role);
        assert.equal(
          grants.some((g) => g.permission === 'platform.leads.manage'),
          false,
          `Base role [${role}] must NEVER hold platform.leads.manage`
        );
      }

      // All staff assignments denied
      for (const asg of STAFF_ASSIGNMENT_TYPES) {
        const grants = getAssignmentGrants(asg);
        assert.equal(
          grants.some((g) => g.permission === 'platform.leads.manage'),
          false,
          `Staff assignment [${asg}] must NEVER hold platform.leads.manage`
        );
      }
    });
  });
});

