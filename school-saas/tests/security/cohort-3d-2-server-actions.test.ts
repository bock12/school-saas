import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  evaluateAuthorization,
  createTestSecurityContext,
} from '@/lib/auth/authorization-engine';
import { CANONICAL_PERMISSIONS } from '@/lib/auth/permissions-registry';

const ROOT = process.cwd();
const ACTIONS = [
  'src/lib/actions/students.ts',
  'src/lib/actions/examinations.ts',
  'src/lib/actions/graduation.ts',
  'src/app/[tenant]/admin/teachers/actions.ts',
  'src/app/[tenant]/admin/parents/actions.ts',
  'src/app/[tenant]/admin/classes/actions.ts',
  'src/app/[tenant]/admin/bursary/actions.ts',
  'src/lib/actions/subjects.ts',
  'src/app/actions/curriculum.ts',
  'src/lib/actions/offerings.ts',
  'src/app/actions/academic-calendar.ts',
];

const ACTION_SHIMS = [
  { shim: 'src/app/[tenant]/admin/students/actions.ts', target: '@/lib/actions/students' },
  { shim: 'src/app/actions/students.ts', target: '@/lib/actions/students' },
  { shim: 'src/app/actions/examinations.ts', target: '@/lib/actions/examinations' },
  { shim: 'src/app/actions/subjects.ts', target: '@/lib/actions/subjects' },
  { shim: 'src/app/actions/offerings.ts', target: '@/lib/actions/offerings' },
];

const GUARD_PATTERN = /(requireServerActionAuthorization|authorizeServerAction)\(/;

function read(relativePath: string) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('Phase 3D-2 Server Actions contain the canonical authorization boundary', () => {
  for (const relativePath of ACTIONS) {
    const source = read(relativePath);
    if (relativePath === 'src/app/actions/academic-calendar.ts' || relativePath === 'src/lib/actions/offerings.ts') {
      assert.match(
        source,
        /executeAuthorizedServerAction\([\s\S]*?requireServerActionAuthorization/,
        'calendar actions must execute protected work through the shared canonical authorization boundary',
      );
    } else {
      assert.match(
        source,
        GUARD_PATTERN,
        `${relativePath} must use the canonical Server Action authorization boundary`,
      );
    }
  }
  for (const { shim, target } of ACTION_SHIMS) {
    const source = read(shim);
    assert.ok(source.includes(`from '${target}'`), `${shim} must delegate to ${target}`);
    assert.doesNotMatch(source, /getPgPool\(|createAdminClient\(/, `${shim} must not perform direct privileged DB access`);
  }
});

test('Phase 3D-2 mutation and student read actions authorize before privileged DB access', () => {
  const checkedFiles = ACTIONS;
  for (const relativePath of checkedFiles) {
    const source = read(relativePath);
    const functionMatches = [...source.matchAll(/export async function\s+([A-Za-z0-9_]+)[\s\S]*?(?=\nexport async function|$)/g)];

    for (const match of functionMatches) {
      const fnName = match[1];
      const body = match[0];

      const isCalendarMutation =
        relativePath === 'src/app/actions/academic-calendar.ts' &&
        ['createCalendarEvent', 'updateCalendarEvent', 'deleteCalendarEvent'].includes(fnName);
      const requiresEveryFunction =
        relativePath === 'src/lib/actions/students.ts' ||
        relativePath === 'src/lib/actions/examinations.ts' ||
        relativePath === 'src/lib/actions/graduation.ts' ||
        relativePath === 'src/lib/actions/offerings.ts' ||
        isCalendarMutation;
      const actionBoundaryPattern =
        relativePath === 'src/lib/actions/offerings.ts' || isCalendarMutation
          ? /executeAuthorizedServerAction\([\s\S]*?requireServerActionAuthorization/
          : GUARD_PATTERN;
      if (requiresEveryFunction) {
        assert.match(
          body,
          actionBoundaryPattern,
          `${relativePath}:${fnName} must invoke canonical authorization before any read or mutation`,
        );
      } else if (!actionBoundaryPattern.test(body)) {
        continue;
      }

      const authMatch = actionBoundaryPattern.exec(body);
      const authIndex = authMatch ? authMatch.index : -1;
      const privilegedIndexes = [
        body.indexOf('getPgPool('),
        body.indexOf('createAdminClient('),
      ].filter((index) => index >= 0);

      for (const privilegedIndex of privilegedIndexes) {
        assert.ok(
          authIndex >= 0 && authIndex < privilegedIndex,
          `${relativePath}:${fnName} reaches privileged DB access before authorization`,
        );
      }
    }
  }
});

test('student Server Actions eliminate unguarded tenant resolution and mismatched enrollment upsert', () => {
  const source = read('src/lib/actions/students.ts');

  assert.doesNotMatch(source, /async function resolveTenantId\(/, 'unguarded resolveTenantId must be removed from students.ts');
  assert.doesNotMatch(
    source,
    /onConflict:\s*'student_id,academic_year_id'/,
    'class_enrollments upsert must not target a non-existent unique constraint',
  );
  assert.match(
    source,
    /\.from\('sections'\)\s*\.select\('id'\)\s*\.eq\('id', sectionId\)\s*\.eq\('tenant_id', tenantId\)/,
    'section assignments must verify section belongs to the authorized tenant',
  );

  // Verify read actions explicitly fail closed when authorization returns !ok before any DB query
  for (const readFn of ['getStudents', 'getStudentById']) {
    const start = source.indexOf(`export async function ${readFn}(`);
    assert.ok(start >= 0, `Missing ${readFn}`);
    const nextExport = source.indexOf('\nexport async function ', start + 1);
    const body = source.slice(start, nextExport >= 0 ? nextExport : source.length);
    const guardIdx = body.indexOf('authorizeServerAction(');
    const failClosedIdx = body.indexOf('if (!authorization.ok)');
    const pgIdx = body.indexOf('getPgPool(');
    const adminIdx = body.indexOf('createAdminClient(');

    assert.ok(guardIdx >= 0, `${readFn} must call authorizeServerAction`);
    assert.ok(failClosedIdx > guardIdx, `${readFn} must check !authorization.ok immediately after guard`);
    assert.ok(pgIdx > failClosedIdx, `${readFn} must not call getPgPool before passing authorization`);
    assert.ok(adminIdx > failClosedIdx, `${readFn} must not call createAdminClient before passing authorization`);
  }
});

test('students.records.view authorization policy denies unauthenticated, inactive, insufficient-role, and cross-tenant requests', () => {
  const targetTenantA = { tenantId: 'ten-school-a' };

  // Unauthenticated
  const unauthCtx = createTestSecurityContext({
    actorId: '',
    baseRole: 'school_admin',
    tenantId: 'ten-school-a',
  });
  assert.equal(evaluateAuthorization(unauthCtx, 'students.records.view', targetTenantA).allowed, false);

  // Inactive account
  const inactiveCtx = createTestSecurityContext({
    actorId: 'usr-inactive',
    baseRole: 'school_admin',
    tenantId: 'ten-school-a',
    isActive: false,
  });
  assert.equal(evaluateAuthorization(inactiveCtx, 'students.records.view', targetTenantA).allowed, false);

  // Insufficient roles on school-wide tenant target (no ownerId / no active assignment)
  for (const role of ['teacher', 'student', 'parent'] as const) {
    const ctx = createTestSecurityContext({
      actorId: `usr-${role}`,
      baseRole: role,
      tenantId: 'ten-school-a',
      activeAssignments: [],
    });
    const decision = evaluateAuthorization(ctx, 'students.records.view', targetTenantA);
    assert.equal(decision.allowed, false, `Role [${role}] must be denied school-wide students.records.view`);
  }

  // Cross-tenant school_admin denied
  const crossTenantCtx = createTestSecurityContext({
    actorId: 'usr-admin-b',
    baseRole: 'school_admin',
    tenantId: 'ten-school-b',
  });
  assert.equal(evaluateAuthorization(crossTenantCtx, 'students.records.view', targetTenantA).allowed, false);

  // Authorized same-tenant school_admin allowed
  const sameTenantAdminCtx = createTestSecurityContext({
    actorId: 'usr-admin-a',
    baseRole: 'school_admin',
    tenantId: 'ten-school-a',
  });
  assert.equal(evaluateAuthorization(sameTenantAdminCtx, 'students.records.view', targetTenantA).allowed, true);
});

test('examination Server Actions fail closed on reads and fix SQL/tenant bugs', () => {
  const source = read('src/lib/actions/examinations.ts');

  assert.doesNotMatch(source, /async function resolveTenantId\(/, 'unguarded resolveTenantId must be removed from examinations.ts');
  assert.doesNotMatch(source, /=\s*\$\{pIdx/, 'SQL placeholders must include the leading $ sign');
  assert.doesNotMatch(source, /SET[\s\S]{0,400}\btotal_score\s*=/, 'updateExamMark must not write directly to generated total_score');
  assert.doesNotMatch(source, /INSERT INTO exam_marks\s*\([^)]*\btotal_score\b/, 'createExamMark must not insert generated total_score');
  assert.match(source, /SELECT id FROM exam_sessions WHERE id = \$1 AND tenant_id = \$2/, 'createExamSchedule must verify session ownership');
  assert.match(source, /SELECT id FROM exam_schedules WHERE id = \$1 AND tenant_id = \$2/, 'assignInvigilator must verify schedule ownership');
  assert.match(source, /SELECT es\.id, es\.session_id, es\.class_name, es\.subject_name,\s+s\.assessment_rule_id[\s\S]*FROM public\.exam_schedules es[\s\S]*WHERE es\.id = \$1 AND es\.tenant_id = \$2/, 'createExamMark must verify schedule and session ownership');
  assert.match(source, /WHEN principal_approved THEN 'Approved' ELSE status END/, 'hod approval must check principal_approved flag');
  assert.match(source, /WHEN hod_approved THEN 'Approved' ELSE status END/, 'principal approval must check hod_approved flag');

  const readFunctions = [
    'getExamSessions',
    'getExamSchedules',
    'getExamApprovals',
    'getExamMalpractices',
    'getExamAppeals',
    'getInvigilationAssignments',
    'getExamMarks',
    'getExamPublications',
    'getExamCategories',
  ];

  for (const readFn of readFunctions) {
    const start = source.indexOf(`export async function ${readFn}(`);
    assert.ok(start >= 0, `Missing ${readFn}`);
    const nextExport = source.indexOf('\nexport async function ', start + 1);
    const body = source.slice(start, nextExport >= 0 ? nextExport : source.length);
    const guardIdx = body.indexOf('authorizeServerAction(');
    const failClosedIdx = body.indexOf('if (!authorization.ok)');
    const pgIdx = body.indexOf('getPgPool(');
    const adminIdx = body.indexOf('createAdminClient(');

    assert.ok(guardIdx >= 0, `${readFn} must call authorizeServerAction`);
    assert.ok(failClosedIdx > guardIdx, `${readFn} must check !authorization.ok immediately after guard`);
    if (pgIdx >= 0) {
      assert.ok(pgIdx > failClosedIdx, `${readFn} must not call getPgPool before passing authorization`);
    }
    if (adminIdx >= 0) {
      assert.ok(adminIdx > failClosedIdx, `${readFn} must not call createAdminClient before passing authorization`);
    }
  }
});

test('migrations 047, 054 and 060 reconcile the canonical pre-GRAD permission catalog and harden exam RLS', () => {
  const sql047 = read('supabase/migrations/047_rbac_database_foundation.sql');
  const sql054 = read('supabase/migrations/054_exam_rls_and_schema_alignment.sql');
  const sql060 = read('supabase/migrations/060_calendar_events_permission.sql');
  const sql062 = read('supabase/migrations/062_discipline_permissions_catalog.sql');

  const extractSeededKeys = (sql: string): string[] => {
    const blockMatch = sql.match(/INSERT INTO public\.permissions_catalog[\s\S]*?VALUES([\s\S]*?)ON CONFLICT/i);
    assert.ok(blockMatch, 'Expected INSERT INTO public.permissions_catalog ... VALUES ... ON CONFLICT block');
    return [...blockMatch[1].matchAll(/\('([a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+)'/g)].map((m) => m[1]);
  };

  const keys047 = extractSeededKeys(sql047);
  const keys054 = extractSeededKeys(sql054);
  const keys060 = extractSeededKeys(sql060);
  const keys061 = extractSeededKeys(sql062);
  const unionKeys = new Set([...keys047, ...keys054, ...keys060, ...keys061]);
  const preGradCanonical = CANONICAL_PERMISSIONS.filter(
    (k) =>
      !k.startsWith('graduation.') &&
      !k.startsWith('alumni.') &&
      !k.startsWith('health.') &&
      !k.startsWith('documents.'),
  );
  const expectedKeys = new Set<string>(preGradCanonical);

  assert.equal(keys047.length, 33, '047 must remain untouched with its original 33 permissions');
  assert.equal(keys054.length, 14, '054 must add the 14 post-047 canonical permissions');
  assert.equal(keys060.length, 1, '060 must add the dedicated calendar management permission');
  assert.equal(keys061.length, 2, '061 must add the two canonical discipline permissions');
  assert.deepEqual(
    [...unionKeys].sort(),
    [...expectedKeys].sort(),
    '047 + 054 + 060 + 061 permissions_catalog seed must match all 50 pre-GRAD-001 canonical permissions exactly',
  );

  // Missing tables created with RLS enabled
  assert.match(sql054, /CREATE TABLE IF NOT EXISTS public\.exam_results_publication/);
  assert.match(sql054, /CREATE TABLE IF NOT EXISTS public\.exam_invigilation/);
  assert.match(sql054, /ALTER TABLE public\.exam_results_publication ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql054, /ALTER TABLE public\.exam_invigilation ENABLE ROW LEVEL SECURITY;/);

  // Regressed 052 policies dropped & replaced with privileged admin boundaries
  assert.match(sql054, /DROP POLICY IF EXISTS "Tenant users view exam_results_approval" ON public\.exam_results_approval;/);
  assert.match(sql054, /DROP POLICY IF EXISTS "Tenant users view exam_malpractices" ON public\.exam_malpractices;/);

  // Every policy containing WITH CHECK must enforce an explicit admin role check
  const policyBlocks = sql054.split(/CREATE POLICY\s+/i).slice(1);
  assert.ok(policyBlocks.length >= 10, 'Expected hardened RLS policies in migration 054');
  for (const block of policyBlocks) {
    const endIdx = block.indexOf(';');
    const stmt = endIdx >= 0 ? block.slice(0, endIdx) : block;
    if (/WITH CHECK/i.test(stmt)) {
      const withCheckPart = stmt.slice(stmt.search(/WITH CHECK/i));
      assert.match(
        withCheckPart,
        /public\.is_(school_admin|org_admin|super_admin)\(\)/,
        `WITH CHECK clause must enforce an explicit admin role check:\n${stmt}`,
      );
    }
  }
});

test('academic calendar has no arbitrary tenant fallback or module-level admin client', () => {
  const source = read('src/app/actions/academic-calendar.ts');

  assert.doesNotMatch(source, /const\s+supabaseAdmin\s*=\s*createAdminClient\(\)/);
  assert.doesNotMatch(source, /SELECT id FROM tenants\s+LIMIT 1/i);
  assert.doesNotMatch(source, /SELECT id FROM tenants[\s\S]*?LIMIT 1/i);
  assert.doesNotMatch(source, /ILIKE '%|ilike\(.*%/i);
  assert.match(source, /requireServerActionAuthorization/);
});


test('academic calendar reads use authenticated RLS and never seed through privileged writes', () => {
  const source = read('src/app/actions/academic-calendar.ts');
  const start = source.indexOf('export async function getAcademicCalendarEvents(');
  const end = source.indexOf('Create a new calendar event', start);
  assert.ok(start >= 0 && end > start, 'getAcademicCalendarEvents must exist');
  const body = source.slice(start, end);
  assert.ok(body.includes('supabase.auth.getUser()'), 'calendar reads must require an authenticated session');
  assert.ok(body.includes(".from('academic_calendar_events')"), 'calendar reads must use the session Supabase client');
  assert.doesNotMatch(body, /getPgPool\(|createAdminClient\(|INSERT INTO/i, 'calendar reads must not access privileged DB paths or seed rows');
  assert.ok(source.includes("permission: 'calendar.events.manage'"), 'calendar mutations must use the dedicated canonical permission');
  assert.ok(source.includes('validateCalendarEventReferences('), 'calendar create/update must validate references before either database path');
  assert.ok(source.includes('assertCalendarEventReferences'), 'calendar actions must use the tested reference validator');
  assert.ok(source.includes(".eq('tenant_id', authorizedTenantId)"), 'Supabase fallback reference lookups must enforce authorized tenant ownership');
  assert.ok(!source.includes("permission: 'curriculum.version.create'"), 'calendar mutations must not reuse curriculum permissions');
});


test('offering Server Actions authorize before privileged access and tenant-scope related records', () => {
  const source = read('src/lib/actions/offerings.ts');
  assert.ok(!source.includes('async function resolveTenantId('), 'offering actions must not resolve caller-selected tenants through privileged access');
  const ownershipHelper = read('src/lib/actions/tenant-owned-records.ts');
  assert.ok(source.includes("from './tenant-owned-records'"), 'offering actions must use the shared tenant ownership validator');
  assert.ok(ownershipHelper.includes('export async function assertTenantOwnedRecords('), 'mutations must validate related record ownership');
  assert.ok(ownershipHelper.includes('WHERE id = $1 AND tenant_id = $2'), 'related-record checks must scope IDs to the authorized tenant');
  assert.ok(source.includes('sse.tenant_id = so.tenant_id'), 'enrollment checks must be scoped through tenant-owned offerings');
  assert.ok(source.includes('tro.tenant_id = $1'), 'term workload calculations must include the authorized tenant');
  assert.ok(source.includes('so.id = tro.subject_offering_id AND so.tenant_id = tro.tenant_id'), 'term offering joins must enforce tenant equality');
});


test('calendar mutations execute protected database work only through the shared authorization boundary', () => {
  const source = read('src/app/actions/academic-calendar.ts');
  for (const actionName of ['createCalendarEvent', 'updateCalendarEvent', 'deleteCalendarEvent']) {
    const start = source.indexOf(`export async function ${actionName}(`);
    assert.ok(start >= 0, `Missing ${actionName}`);
    const nextExport = source.indexOf('\nexport async function ', start + 1);
    const body = source.slice(start, nextExport >= 0 ? nextExport : source.length);
    const boundaryIndex = body.indexOf('executeAuthorizedServerAction(');
    const privilegedIndex = body.indexOf('getPgPool(');
    assert.ok(boundaryIndex >= 0, `${actionName} must use the tested authorization execution boundary`);
    assert.ok(body.includes('requireServerActionAuthorization'), `${actionName} must bind the production authorization guard`);
    assert.ok(body.includes("permission: 'calendar.events.manage'"), `${actionName} must use calendar.events.manage`);
    assert.ok(privilegedIndex > boundaryIndex, `${actionName} must not reach privileged database work before authorization`);
  }
});
