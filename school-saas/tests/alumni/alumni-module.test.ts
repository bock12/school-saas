import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  canTransitionDonationStatus,
  canTransitionEventStatus,
  canTransitionRequestStatus,
  csvEscapeCell,
  groupDonationsByCurrency,
  isValidEmailAddress,
  isValidGraduationYear,
  normalizeCurrencyCode,
  parsePositiveAmount,
  sanitizeSafeHttpUrl,
} from '@/lib/alumni/validation';
import {
  BASE_ROLES,
  STAFF_ASSIGNMENT_TYPES,
  getAssignmentGrants,
  getBaseRoleGrants,
  type BaseRole,
  type CanonicalPermission,
} from '@/lib/auth/permissions-registry';

function read(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
}

describe('Alumni Network Module — Schema, Security, RBAC & Workflows', () => {
  test('state machines enforce valid request, event, and donation lifecycle transitions', () => {
    assert.equal(canTransitionRequestStatus('pending', 'in_progress'), true);
    assert.equal(canTransitionRequestStatus('in_progress', 'ready'), true);
    assert.equal(canTransitionRequestStatus('ready', 'fulfilled'), true);
    assert.equal(canTransitionRequestStatus('fulfilled', 'pending'), false);
    assert.equal(canTransitionRequestStatus('rejected', 'fulfilled'), false);

    assert.equal(canTransitionEventStatus('draft', 'published'), true);
    assert.equal(canTransitionEventStatus('published', 'completed'), true);
    assert.equal(canTransitionEventStatus('completed', 'published'), false);
    assert.equal(canTransitionEventStatus('cancelled', 'draft'), false);

    assert.equal(canTransitionDonationStatus('pledged', 'completed'), true);
    assert.equal(canTransitionDonationStatus('completed', 'refunded'), true);
    assert.equal(canTransitionDonationStatus('refunded', 'completed'), false);
    assert.equal(canTransitionDonationStatus('cancelled', 'completed'), false);
  });

  test('input sanitization blocks unsafe URL schemes, invalid emails/years/amounts, and CSV formula injection', () => {
    assert.equal(sanitizeSafeHttpUrl('https://linkedin.com/in/example'), 'https://linkedin.com/in/example');
    assert.equal(sanitizeSafeHttpUrl('http://example.org/doc.pdf'), 'http://example.org/doc.pdf');
    assert.equal(sanitizeSafeHttpUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeSafeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeSafeHttpUrl('not a url'), null);

    assert.equal(isValidEmailAddress('alumni@school.edu'), true);
    assert.equal(isValidEmailAddress(''), true);
    assert.equal(isValidEmailAddress('bad-email'), false);

    assert.equal(isValidGraduationYear(2024), true);
    assert.equal(isValidGraduationYear(1800), false);
    assert.equal(isValidGraduationYear(2024.5), false);

    assert.equal(parsePositiveAmount('125.456'), 125.46);
    assert.equal(parsePositiveAmount(0), null);
    assert.equal(parsePositiveAmount(-10), null);
    assert.equal(normalizeCurrencyCode('sll'), 'SLL');
    assert.equal(normalizeCurrencyCode('12$'), 'USD');

    assert.equal(csvEscapeCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
    assert.equal(csvEscapeCell('Normal "Name"'), `"Normal ""Name"""`);
  });

  test('groupDonationsByCurrency sums only completed donations grouped by currency', () => {
    const grouped = groupDonationsByCurrency([
      { amount: 500, currency: 'USD', status: 'completed' },
      { amount: 250.5, currency: 'usd', status: 'completed' },
      { amount: 1000, currency: 'USD', status: 'pledged' },
      { amount: 300, currency: 'USD', status: 'refunded' },
      { amount: 120000, currency: 'SLL', status: 'completed' },
    ]);
    assert.deepEqual(grouped, [
      { currency: 'SLL', total: 120000 },
      { currency: 'USD', total: 750.5 },
    ]);
  });

  test('RBAC permissions enforce least privilege across base roles and staff assignments', () => {
    const managePerms: CanonicalPermission[] = [
      'alumni.records.manage',
      'alumni.requests.manage',
      'alumni.events.manage',
      'alumni.donations.manage',
    ];

    for (const role of ['super_admin', 'org_admin', 'school_admin'] as BaseRole[]) {
      const grants = getBaseRoleGrants(role);
      for (const perm of ['alumni.records.view', ...managePerms] as CanonicalPermission[]) {
        assert.ok(grants.some((g) => g.permission === perm), `${role} must hold ${perm}`);
      }
    }

    for (const role of ['teacher', 'student', 'parent'] as BaseRole[]) {
      const grants = getBaseRoleGrants(role);
      for (const perm of ['alumni.records.view', ...managePerms] as CanonicalPermission[]) {
        assert.equal(grants.some((g) => g.permission === perm), false, `${role} must NOT hold ${perm}`);
      }
    }

    assert.ok(
      getAssignmentGrants('vice_principal').some((g) => g.permission === 'alumni.records.view'),
      'vice_principal must hold alumni.records.view',
    );
    for (const asg of STAFF_ASSIGNMENT_TYPES) {
      for (const perm of managePerms) {
        assert.equal(
          getAssignmentGrants(asg).some((g) => g.permission === perm),
          false,
          `Staff assignment ${asg} must NOT hold ${perm}`,
        );
      }
    }
    assert.ok(BASE_ROLES.length === 6);
  });

  test('migration 056 creates all 5 tables with strict RLS, cross-tenant triggers, and ON DELETE RESTRICT', () => {
    const sql056 = read('supabase/migrations/056_alumni_network_module.sql');
    const tables = [
      'alumni_profiles',
      'alumni_requests',
      'alumni_events',
      'alumni_event_rsvps',
      'alumni_donations',
    ];
    for (const tbl of tables) {
      assert.match(sql056, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}\\b`));
      assert.match(sql056, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY;`));
    }
    assert.match(sql056, /REFERENCES public\.students\(id\) ON DELETE RESTRICT/);
    assert.match(sql056, /validate_alumni_tenant_integrity/);

    const policyBlocks = sql056.split(/CREATE POLICY\s+/i).slice(1);
    assert.ok(policyBlocks.length >= 10);
    for (const block of policyBlocks) {
      const stmt = block.slice(0, block.indexOf(';'));
      if (/WITH CHECK/i.test(stmt)) {
        const withCheckPart = stmt.slice(stmt.search(/WITH CHECK/i));
        assert.match(withCheckPart, /public\.is_(school_admin|org_admin|super_admin)\(\)/);
      }
    }
  });

  test('alumni UI removes mockAlumni array and server actions guard every endpoint', () => {
    const pageSrc = read('src/app/[tenant]/admin/students/alumni/page.tsx');
    assert.doesNotMatch(pageSrc, /mockAlumni/);
    assert.doesNotMatch(pageSrc, /Elizabeth Blackwell/);
    assert.doesNotMatch(pageSrc, /dangerouslySetInnerHTML/);

    const actionsSrc = read('src/lib/actions/alumni.ts');
    assert.match(actionsSrc, /authorizeServerAction/);
    assert.match(actionsSrc, /requireServerActionAuthorization/);
    assert.match(actionsSrc, /sanitizeSafeHttpUrl/);
  });
});
