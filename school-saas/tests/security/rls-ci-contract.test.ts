import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const appRoot = process.cwd();
const workflow = fs.readFileSync(path.join(appRoot, '..', '.github/workflows/node.js.yml'), 'utf8');
const rlsTest = fs.readFileSync(path.join(appRoot, 'tests/security/rls-database-boundary.test.ts'), 'utf8');
const calendarRlsTest = fs.readFileSync(path.join(appRoot, 'tests/security/calendar-rls-tenant-isolation.test.ts'), 'utf8');
const calendarIntegrityTest = fs.readFileSync(path.join(appRoot, 'tests/security/calendar-tenant-integrity.test.ts'), 'utf8');
const bootstrap = fs.readFileSync(path.join(appRoot, 'tests/security/postgres-ci-bootstrap.sql'), 'utf8');
const hierarchyMigration = fs.readFileSync(path.join(appRoot, 'supabase/migrations/011_hierarchy_columns.sql'), 'utf8');
const migrationRunner = fs.readFileSync(path.join(appRoot, 'scripts/run-migrations.cjs'), 'utf8');

test('TASK-0009: CI provisions PostgreSQL 17 and applies repository migrations before tests', () => {
  assert.match(workflow, /image:\s*postgres:17/);
  assert.match(workflow, /TASK_0007_TEST_DATABASE_URL:\s*postgresql:\/\/postgres:postgres@localhost:5432\/school_saas_security_test/);
  assert.match(workflow, /psql "\$TASK_0007_TEST_DATABASE_URL".*-f tests\/security\/postgres-ci-bootstrap\.sql/);
  assert.match(workflow, /DATABASE_URL="\$TASK_0007_TEST_DATABASE_URL" node scripts\/run-migrations\.cjs/);
  assert.match(workflow, /CALENDAR_TEST_DATABASE_URL:\s*postgresql:\/\/postgres:postgres@localhost:5432\/school_saas_calendar_test/);
  assert.match(workflow, /CREATE DATABASE school_saas_calendar_test/);
  assert.match(workflow, /CI:\s*"true"/);
});

test('TASK-0009: calendar database tests use an isolated disposable database', () => {
    assert.match(calendarRlsTest, /process\.env\.CALENDAR_TEST_DATABASE_URL/);
    assert.match(calendarIntegrityTest, /process\.env\.CALENDAR_TEST_DATABASE_URL/);
    assert.doesNotMatch(calendarRlsTest, /process\.env\.TASK_0007_TEST_DATABASE_URL/);
    assert.doesNotMatch(calendarIntegrityTest, /process\.env\.TASK_0007_TEST_DATABASE_URL/);
});

test('TASK-0009: broad RLS test uses canonical CI URL and rejects remote databases', () => {
  assert.match(rlsTest, /process\.env\.TASK_0007_TEST_DATABASE_URL/);
  assert.match(rlsTest, /isCi && !dbUrl/);
  assert.match(rlsTest, /only permits a loopback disposable PostgreSQL database/);
  assert.equal(rlsTest.includes('const envFile'), false);
  assert.equal(rlsTest.includes('readFileSync(envFile'), false);
  assert.match(rlsTest, /server_version_num/);
});

test('TASK-0009: migration runner strips a leading UTF-8 BOM before SQL execution', () => {
  assert.ok(migrationRunner.includes(".replace(/^\\uFEFF/, '')"));
});

test('TASK-0009: clean migration path handles the tenant slug unique constraint correctly', () => {
  assert.ok(hierarchyMigration.includes('ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_slug_key'));
  assert.match(hierarchyMigration, /DROP INDEX IF EXISTS tenants_slug_key/);
  assert.match(hierarchyMigration, /CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_slug_unique/);
});

test('TASK-0009: bootstrap creates only required Supabase Auth primitives', () => {
  assert.match(bootstrap, /CREATE SCHEMA IF NOT EXISTS auth/);
  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS auth\.users/);
  assert.match(bootstrap, /CREATE OR REPLACE FUNCTION auth\.uid\(\)/);
  assert.match(bootstrap, /CREATE OR REPLACE FUNCTION auth\.role\(\)/);
  assert.match(bootstrap, /CREATE ROLE service_role NOLOGIN BYPASSRLS/);
  assert.doesNotMatch(bootstrap, /CREATE POLICY|ENABLE ROW LEVEL SECURITY/i);
});

const calendarPolicyMigration = fs.readFileSync(path.join(appRoot, 'supabase/migrations/040_academic_calendar_events.sql'), 'utf8');
const calendarHardeningMigration = fs.readFileSync(path.join(appRoot, 'supabase/migrations/068_academic_calendar_visibility_and_constraints.sql'), 'utf8');

test('TASK-0009: calendar RLS supports tenant-scoped profile roles and conditionally handles legacy role tables', () => {
  // Migration 040 is the baseline and must not depend on legacy role tables.
  assert.doesNotMatch(calendarPolicyMigration, /public\.user_roles|public\.roles\b/);
  assert.match(calendarPolicyMigration, /p\.tenant_id = public\.academic_calendar_events\.tenant_id/);
  assert.match(calendarPolicyMigration, /p\.role::text/);

  // Migration 068 deliberately preserves compatibility for installations that
  // already have both legacy tables. The compatibility branch is conditional,
  // tenant-scoped, and still includes the profiles-based authorization path.
  assert.match(calendarHardeningMigration, /to_regclass\('public\.user_roles'\) IS NOT NULL/);
  assert.match(calendarHardeningMigration, /to_regclass\('public\.roles'\) IS NOT NULL/);
  assert.match(calendarHardeningMigration, /ur\.tenant_id = public\.academic_calendar_events\.tenant_id/);
  assert.match(calendarHardeningMigration, /p\.tenant_id = public\.academic_calendar_events\.tenant_id/);
  assert.match(calendarHardeningMigration, /p\.role::text/);
});

const academicEngineMigration = fs.readFileSync(path.join(appRoot, 'supabase/migrations/043_academic_engine_phase1.sql'), 'utf8');

test('TASK-0009: academic stream-rule uniqueness uses valid PostgreSQL partial indexes', () => {
  assert.equal(academicEngineMigration.includes('UNIQUE (stream_id, subject_id, COALESCE('), false);
  assert.match(academicEngineMigration, /CREATE UNIQUE INDEX IF NOT EXISTS idx_ssr_stream_subject_year_unique/);
  assert.match(academicEngineMigration, /WHERE academic_year_id IS NOT NULL/);
  assert.match(academicEngineMigration, /CREATE UNIQUE INDEX IF NOT EXISTS idx_ssr_stream_subject_all_years_unique/);
  assert.match(academicEngineMigration, /WHERE academic_year_id IS NULL/);
});

const examFieldsMigration = fs.readFileSync(path.join(appRoot, 'supabase/migrations/052_add_exam_fields.sql'), 'utf8');
const examSecurityMigration = fs.readFileSync(path.join(appRoot, 'supabase/migrations/046_fix_rls_boundaries_and_exam_security.sql'), 'utf8');

test('TASK-0009: exam malpractice subject index has a corresponding idempotent column', () => {
  assert.ok(examFieldsMigration.includes('ALTER TABLE public.exam_malpractices ADD COLUMN IF NOT EXISTS subject_id TEXT'));
});

test('TASK-0009: exam fields migration does not recreate or weaken privileged exam-data RLS policies', () => {
  assert.equal(/CREATE POLICY[\s\S]*?ON public\.exam_(?:results_approval|malpractices)/i.test(examFieldsMigration), false);
  for (const table of ['exam_results_approval', 'exam_malpractices']) {
    assert.match(examSecurityMigration, new RegExp('CREATE POLICY "Privileged roles view ' + table + '"'));
    assert.match(examSecurityMigration, new RegExp('public\\.is_school_admin\\(\\) OR public\\.is_org_admin\\(\\) OR public\\.is_super_admin\\(\\)'));
  }
});

test('TASK-0009: calendar audience policy compares role enum values through text casts', () => {
  assert.ok(calendarHardeningMigration.includes("p.role::text IN ('parent', 'guardian')"));
  assert.equal(/p\.role\s*(?:=|IN\s*\()/.test(calendarHardeningMigration), false);
});

const inquiryMigration = fs.readFileSync(path.join(appRoot, 'supabase/migrations/070_school_inquiries.sql'), 'utf8');

test('TASK-0009: school inquiry RLS compares role enum values through text casts', () => {
  assert.match(inquiryMigration, /p\.role::text IN \('school_admin', 'org_admin', 'super_admin', 'registrar'\)/);
  assert.doesNotMatch(inquiryMigration, /p\.role\s+IN\s*\(/);
});
