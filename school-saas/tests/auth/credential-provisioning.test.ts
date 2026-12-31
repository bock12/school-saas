import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSyntheticParentEmail,
  buildSyntheticStudentEmail,
  generateSecureTempPassword,
  isValidEmailFormat,
  provisionPortalAccountWithPassword,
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

test('generateStudentPortalCredentials authorizes fail-closed, uses pgPool first, and avoids masking DB errors as Student not found', () => {
  const src = readRel('lib/actions/students.ts');
  const start = src.indexOf('export async function generateStudentPortalCredentials(');
  assert.ok(start >= 0, 'generateStudentPortalCredentials must exist');
  const body = src.slice(start);

  const authIdx = body.indexOf('authorizeServerAction(');
  const failClosedIdx = body.indexOf('if (!authorization.ok)');
  const lookupIdx = body.indexOf('resolveAuthorizedStudentRecord(');
  const adminIdx = body.indexOf('createAdminClient(');

  assert.ok(authIdx >= 0, 'must invoke authorizeServerAction');
  assert.ok(failClosedIdx > authIdx, 'must fail closed on !authorization.ok');
  assert.ok(lookupIdx > failClosedIdx, 'must resolve student only after authorization passes');
  assert.ok(adminIdx > failClosedIdx, 'must not instantiate admin client before authorization passes');
  assert.ok(body.includes('if (lookupError)'), 'must surface lookup errors instead of returning Student not found');

  const helperStart = src.indexOf('async function resolveAuthorizedStudentRecord(');
  const helperEnd = src.indexOf('export async function toggleStudentActive(');
  const helperBody = src.slice(helperStart, helperEnd);
  assert.ok(helperBody.includes('getPgPool()'), 'student lookup helper must check pgPool first');
  assert.ok(helperBody.includes('tenant_id = ANY($2::uuid[])'), 'pgPool lookup must parameterize tenant scope');
  assert.ok(helperBody.includes('authorization.supabase'), 'student lookup helper must support authenticated session fallback');
});

test('provisionPortalAccountWithPassword recovers from stale profile_id and disambiguates colliding synthetic student emails', async () => {
  const updatesToStudents: Array<Record<string, unknown>> = [];
  const createdEmails: string[] = [];

  const mockAdmin = {
    auth: {
      admin: {
        createUser: async ({ email }: { email: string }) => {
          createdEmails.push(email);
          if (email === 'adm-001@student.schoolsaas.com') {
            return {
              data: { user: null },
              error: { status: 422, message: 'A user with this email address has already been registered' },
            };
          }
          return {
            data: { user: { id: 'new-user-123' } },
            error: null,
          };
        },
        updateUserById: async () => ({ error: null }),
      },
    },
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
              ilike: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
          upsert: async () => ({ error: null }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      if (table === 'students') {
        return {
          update: (fields: Record<string, unknown>) => {
            updatesToStudents.push(fields);
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const result = await provisionPortalAccountWithPassword({
    adminSupabase: mockAdmin as unknown as Parameters<typeof provisionPortalAccountWithPassword>[0]['adminSupabase'],
    tenantId: '11111111-2222-3333-4444-555555555555',
    role: 'student',
    fullName: 'Ada Lovelace',
    email: null,
    phone: null,
    identifier: 'ADM-001',
    recordTable: 'students',
    recordId: 'abcdef12-3456-7890-abcd-ef1234567890',
    existingProfileId: '99999999-9999-9999-9999-999999999999',
    resetExistingPassword: true,
  });

  assert.equal(result.userId, 'new-user-123');
  assert.equal(result.loginId, 'ADM-001');
  assert.equal(result.mode, 'created');
  assert.equal(createdEmails.length, 2);
  assert.equal(createdEmails[0], 'adm-001@student.schoolsaas.com');
  assert.match(createdEmails[1], /^adm-001-[a-z0-9]+@student\.schoolsaas\.com$/);
  assert.deepEqual(updatesToStudents[0], { profile_id: null });
  assert.deepEqual(updatesToStudents[1], { profile_id: 'new-user-123' });
});
