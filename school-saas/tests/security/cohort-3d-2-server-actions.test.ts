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

test('student Server Action wrapper delegates to the shared implementation', () => {
  const source = read('src/app/[tenant]/admin/students/actions.ts');
  assert.ok(source.includes("from '@/lib/actions/students'"));
  assert.doesNotMatch(source, /getPgPool\(|createAdminClient\(/);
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

test('academic calendar reads authorize before privileged reads and session seeding', () => {
  const source = read('src/app/actions/academic-calendar.ts');
  const match = source.match(
    /export async function\s+getAcademicCalendarEvents[\s\S]*?(?=\nexport async function|$)/,
  );
  assert.ok(match, 'getAcademicCalendarEvents must remain an exported Server Action');
  const authIndex = match[0].indexOf('requireServerActionAuthorization');
  assert.ok(authIndex >= 0, 'calendar reads must require authorization');
  for (const privileged of ['getPgPool(', 'getAcademicSessions(']) {
    const index = match[0].indexOf(privileged);
    if (index >= 0) assert.ok(authIndex < index, privileged + ' must occur after authorization');
  }
  assert.match(match[0], /permission:\s*'calendar\.events\.manage'/);
  assert.match(match[0], /authorization\.target\.tenantId/);
  assert.match(match[0], /authorization\.supabase/);
});

test('academic calendar mutations require the dedicated calendar permission', () => {
  const source = read('src/app/actions/academic-calendar.ts');
  for (const actionName of ['createCalendarEvent', 'updateCalendarEvent', 'deleteCalendarEvent']) {
    const match = source.match(
      new RegExp('export async function\\s+' + actionName + '[\\s\\S]*?(?=\\nexport async function|$)'),
    );
    assert.ok(match, actionName + ' must remain an exported Server Action');
    assert.match(match[0], /permission:\s*'calendar\.events\.manage'/, actionName + ' must require calendar.events.manage');
    assert.doesNotMatch(match[0], /permission:\s*'curriculum\.version\.create'/, actionName + ' must not reuse curriculum permission');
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
