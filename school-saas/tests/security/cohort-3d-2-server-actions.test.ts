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

test('offering Server Actions authorize before privileged access and constrain related resources to the tenant', () => {
  const source = read('src/lib/actions/offerings.ts');
  const functions = [...source.matchAll(/export async function\s+([A-Za-z0-9_]+)[\s\S]*?(?=\nexport async function|$)/g)];

  assert.ok(functions.length > 0, 'offering actions must be discoverable');
  for (const match of functions) {
    const body = match[0];
    const authIndex = body.indexOf('requireServerActionAuthorization');
    const poolIndex = body.indexOf('getPgPool(');
    assert.ok(authIndex >= 0, match[1] + ' must authorize');
    if (poolIndex >= 0) {
      assert.ok(authIndex < poolIndex, match[1] + ' must authorize before privileged PostgreSQL access');
    }
  }

  assert.match(source, /WHERE id = \$1 AND tenant_id = \$2/);
  assert.match(source, /sse\.tenant_id = \$2[\s\S]*?so\.tenant_id = \$2/);
  assert.match(source, /WHERE teacher_id = \$1 AND academic_year_id = \$2[\s\S]*?tenant_id = \$3/);
  assert.match(source, /validateSubjectOfferingReferences/);
  assert.match(source, /academic_year_valid/);
  assert.match(source, /subject_valid/);
  assert.match(source, /section_valid/);
  assert.match(source, /assistant_teacher_valid/);
  assert.match(source, /curriculum_version_valid/);
  assert.match(source, /so\.tenant_id = tro\.tenant_id/);
  assert.match(source, /teachers WHERE tenant_id = \$1 AND id = ANY\(\$2::uuid\[\]\)/);
});

test('academic calendar has no arbitrary tenant fallback or module-level admin client', () => {
  const source = read('src/app/actions/academic-calendar.ts');

  assert.doesNotMatch(source, /const\s+supabaseAdmin\s*=\s*createAdminClient\(\)/);
  assert.doesNotMatch(source, /SELECT id FROM tenants\s+LIMIT 1/i);
  assert.doesNotMatch(source, /SELECT id FROM tenants[\s\S]*?LIMIT 1/i);
  assert.doesNotMatch(source, /ILIKE '%|ilike\(.*%/i);
  assert.match(source, /requireServerActionAuthorization/);
});
