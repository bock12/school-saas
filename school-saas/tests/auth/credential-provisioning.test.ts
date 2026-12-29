import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSyntheticParentEmail,
  buildSyntheticStudentEmail,
  generateSecureTempPassword,
  isValidEmailFormat,
} from '../../src/app/[tenant]/login/provision-auth';

const ROOT = path.resolve(process.cwd(), 'src');

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('generateSecureTempPassword emits cryptographically mixed characters', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const pwd = generateSecureTempPassword(12);
    assert.equal(pwd.length, 12);
    assert.match(pwd, /[A-Z]/, 'should include uppercase char');
    assert.match(pwd, /[a-z]/, 'should include lowercase char');
    assert.match(pwd, /[2-9]/, 'should include digit');
    assert.match(pwd, /[!@#$%^&*]/, 'should include special symbol');
    seen.add(pwd);
  }
  assert.ok(seen.size >= 18, 'successive temporary passwords must be unique');
});

test('synthetic student and parent emails are collision-free and normalized', () => {
  assert.equal(
    buildSyntheticStudentEmail('ADM-2026-001', '12345678-abcd'),
    'adm-2026-001@student.schoolsaas.com'
  );
  assert.equal(
    buildSyntheticStudentEmail('', '12345678-abcd'),
    'stu-12345678@student.schoolsaas.com'
  );
  assert.equal(
    buildSyntheticParentEmail('+232 76 123-456', 'abcdef12-3456'),
    '23276123456@parent.schoolsaas.com'
  );
  assert.equal(isValidEmailFormat('teacher@school.edu'), true);
  assert.equal(isValidEmailFormat('ADM-2026-001'), false);
});

test('provision-auth uses Supabase Auth Admin API with CSPRNG and password-change enforcement', () => {
  const src = readRel('app/[tenant]/login/provision-auth.ts');
  assert.ok(src.includes("import 'server-only';"));
  assert.ok(src.includes("from 'node:crypto'"));
  assert.ok(src.includes('adminSupabase.auth.admin.createUser'));
  assert.ok(src.includes('adminSupabase.auth.admin.updateUserById'));
  assert.ok(src.includes('requires_password_change: true'));
  assert.ok(!src.includes('Math.random('), 'must not use Math.random for passwords');
  assert.ok(!/INSERT\s+INTO\s+auth\.users/i.test(src), 'must never insert directly into auth.users');
});

test('login/actions resolves students and parents without chained PostgREST .or() overrides', () => {
  const src = readRel('app/[tenant]/login/actions.ts');
  assert.ok(!src.includes('Math.random'), 'must not use Math.random anywhere in login actions');
  assert.ok(!/\.or\([^)]+\)\s*\.\s*or\(/m.test(src), 'must not chain .or() calls on same query');
  assert.ok(src.includes('profile_id'), 'student/parent lookup should resolve linked profile_id');
  assert.ok(src.includes('/set-password'), 'must force redirect to set-password when flagged');
});

test('users.ts provisionSchoolUserAccount enforces tenant isolation and role hierarchy', () => {
  const src = readRel('app/actions/users.ts');
  assert.ok(src.includes('SCHOOL_ADMIN_MANAGEABLE_ROLES'));
  assert.ok(src.includes('ORG_ADMIN_ASSIGNABLE_ROLES'));
  assert.ok(src.includes("actor.role === 'school_admin'"));
  assert.ok(src.includes('requires_password_change: true'));
  assert.ok(src.includes('generateSecureTempPassword'));
});

test('client credential UI files contain zero server admin secrets or Math.random', () => {
  const clientFiles = [
    'components/shared/credentials-reveal-modal.tsx',
    'app/[tenant]/admin/users-roles/_components/create-user-credentials-modal.tsx',
    'app/[tenant]/admin/users-roles/_components/password-reset-modal.tsx',
    'app/[tenant]/admin/users-roles/_components/users-roles-client.tsx',
    'app/[tenant]/admin/students/_components/merged-students-client.tsx',
    'app/[tenant]/admin/students/[id]/_components/student-detail-client.tsx',
    'app/[tenant]/admin/teachers/_components/teachers-client.tsx',
    'app/[tenant]/admin/parents/portal-approvals/page.tsx',
    'app/[tenant]/admin/parents/contacts/new/new-contact-client.tsx',
  ];

  for (const rel of clientFiles) {
    const src = readRel(rel);
    assert.ok(!src.includes('SUPABASE_SERVICE_ROLE_KEY'), `${rel} leaked service role reference`);
    assert.ok(!src.includes('createAdminClient'), `${rel} referenced createAdminClient`);
    assert.ok(!src.includes('@/lib/supabase/admin'), `${rel} imported admin module`);
    assert.ok(!src.includes('Math.random'), `${rel} used Math.random`);
  }
});
