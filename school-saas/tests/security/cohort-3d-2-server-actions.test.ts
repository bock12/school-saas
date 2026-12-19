import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ACTIONS = [
  'src/app/[tenant]/admin/teachers/actions.ts',
  'src/app/[tenant]/admin/parents/actions.ts',
  'src/app/[tenant]/admin/classes/actions.ts',
  'src/app/[tenant]/admin/bursary/actions.ts',
  'src/lib/actions/students.ts',
  'src/lib/actions/subjects.ts',
  'src/app/actions/curriculum.ts',
  'src/lib/actions/offerings.ts',
  'src/app/actions/academic-calendar.ts',
];

const ACTION_SHIMS = [
  { shim: 'src/app/[tenant]/admin/students/actions.ts', target: '@/lib/actions/students' },
  { shim: 'src/app/actions/subjects.ts', target: '@/lib/actions/subjects' },
  { shim: 'src/app/actions/offerings.ts', target: '@/lib/actions/offerings' },
];

function read(relativePath: string) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('Phase 3D-2 Server Actions contain the canonical authorization boundary', () => {
  for (const relativePath of ACTIONS) {
    const source = read(relativePath);
    assert.match(
      source,
      /requireServerActionAuthorization/,
      `${relativePath} must use the canonical Server Action authorization boundary`,
    );
  }
  for (const { shim, target } of ACTION_SHIMS) {
    const source = read(shim);
    assert.ok(source.includes(`from '${target}'`), `${shim} must delegate to ${target}`);
    assert.doesNotMatch(source, /getPgPool\(|createAdminClient\(/, `${shim} must not perform direct privileged DB access`);
  }
});

test('student Server Action wrapper delegates to the guarded implementation', () => {
  const source = read('src/app/[tenant]/admin/students/actions.ts');
  assert.ok(
    source.includes("from '@/lib/actions/students'"),
    'student Server Action wrapper must delegate to the shared student action implementation',
  );
  assert.doesNotMatch(
    source,
    /getPgPool\(|createAdminClient\(/,
    'student Server Action wrapper must not perform direct privileged DB access',
  );
});

test('student read actions require view authorization before resolving tenant or accessing privileged data', () => {
  const source = read('src/lib/actions/students.ts');
  for (const actionName of ['getStudents', 'getStudentById']) {
    const match = source.match(
      new RegExp('export async function\\s+' + actionName + '[\\s\\S]*?(?=\\nexport async function|$)'),
    );
    assert.ok(match, actionName + ' must remain an exported Server Action');
    const body = match[0];
    const authIndex = body.indexOf("permission: 'students.records.view'");
    assert.ok(authIndex >= 0, actionName + ' must require students.records.view');
    const privilegedIndexes = [
      body.indexOf('getPgPool('),
      body.indexOf('createAdminClient('),
    ].filter((index) => index >= 0);
    for (const privilegedIndex of privilegedIndexes) {
      assert.ok(
        authIndex < privilegedIndex,
        actionName + ' must authorize before privileged database access',
      );
    }
    assert.ok(
      body.includes('authorization.target.tenantId'),
      actionName + ' must use the trusted tenant resolved by the authorization boundary',
    );
    assert.doesNotMatch(body, /resolveTenantId\(/, actionName + ' must not independently resolve caller-controlled tenant input');
  }
});

test('Phase 3D-2 mutation actions authorize before privileged DB access', () => {
  const mutationFiles = ACTIONS.filter((file) => !file.endsWith('academic-calendar.ts'));
  for (const relativePath of mutationFiles) {
    const source = read(relativePath);
    const functionMatches = [...source.matchAll(/export async function\s+([A-Za-z0-9_]+)[\s\S]*?(?=\nexport async function|$)/g)];

    for (const match of functionMatches) {
      const body = match[0];
      if (!body.includes('requireServerActionAuthorization')) continue;

      const authIndex = body.indexOf('requireServerActionAuthorization');
      const privilegedIndexes = [
        body.indexOf('getPgPool('),
        body.indexOf('createAdminClient('),
      ].filter((index) => index >= 0);

      for (const privilegedIndex of privilegedIndexes) {
        assert.ok(
          authIndex < privilegedIndex,
          `${relativePath}:${match[1]} reaches privileged DB access before authorization`,
        );
      }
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
