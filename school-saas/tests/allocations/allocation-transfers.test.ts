import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSiblingKey,
  csvEscapeCell,
  normalizeStudentGender,
  planAutoAllocations,
  validateSingleAllocationConstraints,
  validateTransferCompletion,
} from '@/lib/allocations/engine';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Class Allocation & Transfers Module — Engine, Migration, RBAC & UI Safety', () => {
  test('normalizeStudentGender and buildSiblingKey handle edge inputs cleanly', () => {
    assert.equal(normalizeStudentGender('male'), 'Male');
    assert.equal(normalizeStudentGender('F'), 'Female');
    assert.equal(normalizeStudentGender(null), 'Other');
    assert.equal(normalizeStudentGender('Non-binary'), 'Other');

    assert.equal(buildSiblingKey('+234 801 234 5678', 'Parent@Example.COM'), 'email:parent@example.com');
    assert.equal(buildSiblingKey('+234-801-234-5678', null), 'phone:012345678');
    assert.equal(buildSiblingKey('123', ''), null);
  });

  test('validateSingleAllocationConstraints enforces section/hostel capacity locks, overrides, and hostel gender policy', () => {
    const blockedSection = validateSingleAllocationConstraints({
      sectionCapacity: 30,
      sectionCurrentCount: 30,
      studentAlreadyInTargetSection: false,
      capacityOverride: false,
    });
    assert.equal(blockedSection.ok, false);
    assert.equal(blockedSection.requiresCapacityOverride, true);
    assert.match(blockedSection.error ?? '', /Target section is full/);

    const allowedSectionOverride = validateSingleAllocationConstraints({
      sectionCapacity: 30,
      sectionCurrentCount: 30,
      studentAlreadyInTargetSection: false,
      capacityOverride: true,
    });
    assert.equal(allowedSectionOverride.ok, true);
    assert.equal(allowedSectionOverride.requiresCapacityOverride, true);
    assert.equal(allowedSectionOverride.warnings.length, 1);

    const blockedHostelCapacity = validateSingleAllocationConstraints({
      sectionCapacity: 30,
      sectionCurrentCount: 20,
      studentAlreadyInTargetSection: false,
      capacityOverride: false,
      hostelRoomCapacity: 4,
      hostelRoomCurrentCount: 4,
      studentAlreadyInTargetHostel: false,
    });
    assert.equal(blockedHostelCapacity.ok, false);
    assert.match(blockedHostelCapacity.error ?? '', /hostel room is full/i);

    const genderConflict = validateSingleAllocationConstraints({
      sectionCapacity: 30,
      sectionCurrentCount: 10,
      studentAlreadyInTargetSection: false,
      capacityOverride: false,
      hostelRoomCapacity: 4,
      hostelRoomCurrentCount: 1,
      studentAlreadyInTargetHostel: false,
      hostelGenderPolicy: 'female',
      studentGender: 'Male',
    });
    assert.equal(genderConflict.ok, false);
    assert.match(genderConflict.error ?? '', /conflicts with hostel room policy/i);
  });

  test('planAutoAllocations balances gender, enforces capacity overflow, and aligns sibling houses', () => {
    const sections = [
      {
        id: 'sec-a',
        classId: 'cls-1',
        className: 'Grade 7',
        sectionName: 'A',
        capacity: 2,
        currentCount: 0,
        maleCount: 0,
        femaleCount: 0,
        otherCount: 0,
      },
      {
        id: 'sec-b',
        classId: 'cls-1',
        className: 'Grade 7',
        sectionName: 'B',
        capacity: 2,
        currentCount: 0,
        maleCount: 0,
        femaleCount: 0,
        otherCount: 0,
      },
    ];

    const houses = [
      { id: 'h-red', name: 'Red House', capacity: 10, currentCount: 0 },
      { id: 'h-blue', name: 'Blue House', capacity: 10, currentCount: 0 },
    ];

    const candidates = [
      {
        studentId: 'st-1',
        fullName: 'Adaeze Okafor',
        admissionNumber: 'ADM-001',
        gender: 'Female',
        currentSectionId: null,
        currentHouseId: null,
        siblingKey: 'email:okafor@example.com',
      },
      {
        studentId: 'st-2',
        fullName: 'Chinedu Okafor',
        admissionNumber: 'ADM-002',
        gender: 'Male',
        currentSectionId: null,
        currentHouseId: null,
        siblingKey: 'email:okafor@example.com',
      },
      {
        studentId: 'st-3',
        fullName: 'Bola Adeyemi',
        admissionNumber: 'ADM-003',
        gender: 'Female',
        currentSectionId: null,
        currentHouseId: null,
        siblingKey: null,
      },
      {
        studentId: 'st-4',
        fullName: 'Tunde Bello',
        admissionNumber: 'ADM-004',
        gender: 'Male',
        currentSectionId: null,
        currentHouseId: null,
        siblingKey: null,
      },
      {
        studentId: 'st-5',
        fullName: 'Zainab Musa',
        admissionNumber: 'ADM-005',
        gender: 'Female',
        currentSectionId: null,
        currentHouseId: null,
        siblingKey: null,
      },
    ];

    const plan = planAutoAllocations(
      candidates,
      sections,
      houses,
      {
        balanceGender: true,
        respectCapacity: true,
        alignSiblingHouses: true,
        assignHouses: true,
      },
      { 'email:okafor@example.com': 'h-red' },
    );

    // Total capacity = 4 across sec-a and sec-b; 5th student overflows cleanly
    assert.equal(plan.assignments.length, 4);
    assert.equal(plan.unassignedDueToCapacity.length, 1);
    assert.equal(plan.unassignedDueToCapacity[0].studentId, 'st-5');

    // Siblings are locked into Red House
    const okafor1 = plan.assignments.find((a) => a.studentId === 'st-1');
    const okafor2 = plan.assignments.find((a) => a.studentId === 'st-2');
    assert.equal(okafor1?.targetHouseId, 'h-red');
    assert.equal(okafor2?.targetHouseId, 'h-red');
    assert.equal(okafor1?.siblingAligned, true);
    assert.equal(okafor2?.siblingAligned, true);

    // Gender balance: both sections should end with 1 male and 1 female
    for (const proj of plan.projectedSections) {
      assert.equal(proj.afterCount, 2);
      assert.equal(proj.maleAfter, 1);
      assert.equal(proj.femaleAfter, 1);
    }
  });

  test('validateTransferCompletion enforces clearance gates for outgoing and record verification for incoming', () => {
    const blockedOutgoing = validateTransferCompletion({
      direction: 'outgoing',
      nextStatus: 'completed',
      clearanceFees: 'hold',
      clearanceLibrary: 'cleared',
      clearanceDocuments: 'pending',
      previousRecordsVerified: false,
    });
    assert.equal(blockedOutgoing.ok, false);
    assert.match(blockedOutgoing.error ?? '', /Fees, Documents/);

    const allowedOutgoing = validateTransferCompletion({
      direction: 'outgoing',
      nextStatus: 'completed',
      clearanceFees: 'cleared',
      clearanceLibrary: 'waived',
      clearanceDocuments: 'cleared',
      previousRecordsVerified: false,
    });
    assert.equal(allowedOutgoing.ok, true);

    const blockedIncoming = validateTransferCompletion({
      direction: 'incoming',
      nextStatus: 'completed',
      clearanceFees: 'pending',
      clearanceLibrary: 'pending',
      clearanceDocuments: 'pending',
      previousRecordsVerified: false,
    });
    assert.equal(blockedIncoming.ok, false);
    assert.match(blockedIncoming.error ?? '', /previous school records/i);

    const allowedIncoming = validateTransferCompletion({
      direction: 'incoming',
      nextStatus: 'completed',
      clearanceFees: 'pending',
      clearanceLibrary: 'pending',
      clearanceDocuments: 'pending',
      previousRecordsVerified: true,
    });
    assert.equal(allowedIncoming.ok, true);
  });

  test('csvEscapeCell neutralizes formula injection payloads', () => {
    assert.equal(csvEscapeCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(csvEscapeCell('+CMD|calc'), "'+CMD|calc");
    assert.equal(csvEscapeCell('-100'), "'-100");
    assert.equal(csvEscapeCell('@evil'), "'@evil");
    assert.equal(csvEscapeCell('Jane, Doe'), '"Jane, Doe"');
  });

  test('migration 059 defines required tables, strict RLS policies, cross-tenant triggers, and ON DELETE RESTRICT', () => {
    const sql = read('supabase/migrations/059_allocation_and_transfers_module.sql');
    for (const table of [
      'school_houses',
      'hostel_rooms',
      'student_resource_allocations',
      'student_transfers',
    ]) {
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}`));
      assert.match(sql, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`));
    }
    assert.match(sql, /REFERENCES public\.students\(id\) ON DELETE RESTRICT/);
    assert.match(sql, /validate_allocation_transfer_tenant_integrity/);
    assert.match(sql, /WITH CHECK/);
    assert.match(sql, /get_user_tenant_id\(\)/);
    assert.doesNotMatch(sql, /can_access_tenant\s*\(/);
    assert.match(sql, /is_school_admin\(\)/);
    assert.match(sql, /is_org_admin\(\)/);
    assert.doesNotMatch(sql, /INSERT INTO public\.permissions/i);
  });

  test('server actions and pages enforce RBAC, transactions, print styles, and zero mock data', () => {
    const allocActions = read('src/lib/actions/allocations.ts');
    assert.match(allocActions, /authorizeServerAction\(/);
    assert.match(allocActions, /requireServerActionAuthorization\(/);
    assert.match(allocActions, /BEGIN/);
    assert.match(allocActions, /COMMIT/);
    assert.match(allocActions, /ROLLBACK/);
    assert.doesNotMatch(allocActions, /Math\.random\(/);

    const transferActions = read('src/lib/actions/transfers.ts');
    assert.match(transferActions, /authorizeServerAction\(/);
    assert.match(transferActions, /requireServerActionAuthorization\(/);
    assert.match(transferActions, /BEGIN/);
    assert.match(transferActions, /COMMIT/);
    assert.match(transferActions, /ROLLBACK/);
    assert.match(transferActions, /crypto\.randomBytes/);
    assert.doesNotMatch(transferActions, /Math\.random\(/);

    const allocPage = read('src/app/[tenant]/admin/students/allocation/page.tsx');
    assert.doesNotMatch(allocPage, /mockStreams|Amara Johnson|Oliver Twist/);
    assert.doesNotMatch(allocPage, /dangerouslySetInnerHTML|window\.open|window\.alert|window\.confirm|Math\.random\(/);
    assert.match(allocPage, /getAllocationWorkspace/);
    assert.match(allocPage, /allocateSingleStudent/);
    assert.match(allocPage, /bulkAllocateStudents/);
    assert.match(allocPage, /commitAutoAllocationPlan/);
    assert.match(allocPage, /papaparse/);
    assert.match(allocPage, /csvEscapeCell/);

    const transfersPage = read('src/app/[tenant]/admin/students/transfers/page.tsx');
    assert.doesNotMatch(transfersPage, /INITIAL_TRANSFERS|Amara Johnson|Oliver Twist/);
    assert.doesNotMatch(transfersPage, /dangerouslySetInnerHTML|window\.open|window\.alert|window\.confirm|Math\.random\(/);
    assert.match(transfersPage, /getTransfersWorkspace/);
    assert.match(transfersPage, /createTransferRecord/);
    assert.match(transfersPage, /updateTransferRecord/);
    assert.match(transfersPage, /issueTransferCertificate/);
    assert.match(transfersPage, /printable-certificate/);
    assert.match(transfersPage, /csvEscapeCell/);
  });
});
