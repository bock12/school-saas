import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Client } = pg;
const migrationPath = path.join(process.cwd(), 'supabase/migrations/063_academic_calendar_tenant_integrity.sql');
const migrationSql = fs.readFileSync(migrationPath, 'utf8');
const databaseUrl = process.env.CALENDAR_TEST_DATABASE_URL;

test('calendar tenant-integrity migration declares all tenant-aware foreign keys', () => {
  assert.match(migrationSql, /terms_tenant_academic_year_fk/);
  assert.match(migrationSql, /FOREIGN KEY \(tenant_id, academic_year_id\)[\s\S]*?REFERENCES public\.academic_years \(tenant_id, id\)/);
  assert.match(migrationSql, /calendar_events_tenant_academic_year_fk/);
  assert.match(migrationSql, /calendar_events_tenant_term_fk/);
  assert.match(migrationSql, /calendar_events_tenant_year_term_fk/);
  assert.match(migrationSql, /REFERENCES public\.terms \(tenant_id, academic_year_id, id\)/);
  assert.match(migrationSql, /VALIDATE CONSTRAINT calendar_events_tenant_year_term_fk/);
  assert.match(migrationSql, /ON DELETE SET NULL \(academic_year_id\)/);
  assert.match(migrationSql, /ON DELETE SET NULL \(term_id\)/);
});

(databaseUrl ? test : test.skip)('PostgreSQL 17 enforces tenant-safe academic calendar references', async () => {
  const testDatabaseUrl = databaseUrl ?? '';
  assert.ok(testDatabaseUrl, 'CALENDAR_TEST_DATABASE_URL is required for isolated calendar integration tests');
  const testHost = new URL(testDatabaseUrl).hostname;
  assert.ok(['localhost', '127.0.0.1', '::1'].includes(testHost), 'CALENDAR_TEST_DATABASE_URL must use a local disposable PostgreSQL instance');

  const client = new Client({
    connectionString: testDatabaseUrl,
    ssl: false,
    connectionTimeoutMillis: 5000,
  });
  await client.connect();

  try {
    const version = await client.query('SHOW server_version_num');
    const versionNum = Number(version.rows[0].server_version_num);
    assert.ok(versionNum >= 170000 && versionNum < 180000, 'CALENDAR_TEST_DATABASE_URL must point to PostgreSQL 17');

    async function createBaselineSchema() {
      await client.query(`
        CREATE TABLE public.tenants (
          id uuid PRIMARY KEY
        );
        CREATE TABLE public.academic_years (
          id uuid PRIMARY KEY,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          name text NOT NULL,
          CONSTRAINT academic_years_tenant_name_key UNIQUE (tenant_id, name)
        );
        CREATE TABLE public.terms (
          id uuid PRIMARY KEY,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          academic_year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
          name text NOT NULL,
          CONSTRAINT terms_year_name_key UNIQUE (academic_year_id, name)
        );
        CREATE TABLE public.academic_calendar_events (
          id uuid PRIMARY KEY,
          tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
          academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
          term_id uuid REFERENCES public.terms(id) ON DELETE SET NULL
        );
      `);
    }

    // Existing inconsistent data must make the migration fail without repair or data loss.
    await client.query('BEGIN');
    await createBaselineSchema();
    await client.query(
      'INSERT INTO public.tenants (id) VALUES ($1), ($2)',
      ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'],
    );
    await client.query(
      'INSERT INTO public.academic_years (id, tenant_id, name) VALUES ($1, $2, $3)',
      ['bbbbbbbb-0001-4000-8000-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Foreign Year'],
    );
    await client.query(
      'INSERT INTO public.terms (id, tenant_id, academic_year_id, name) VALUES ($1, $2, $3, $4)',
      ['aaaaaaaa-0002-4000-8000-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-0001-4000-8000-bbbbbbbbbbbb', 'Legacy cross-tenant term'],
    );
    await assert.rejects(
      client.query(migrationSql),
      (error: { code?: string }) => error.code === '23503',
      'migration must reject pre-existing cross-tenant terms',
    );
    await client.query('ROLLBACK');

    // Existing calendar rows with a term from another year must also block migration.
    await client.query('BEGIN');
    await createBaselineSchema();
    await client.query('INSERT INTO public.tenants (id) VALUES ($1), ($2)', [
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    ]);
    await client.query('INSERT INTO public.academic_years (id, tenant_id, name) VALUES ($1, $2, $3), ($4, $5, $6), ($7, $8, $9)', [
      'aaaaaaaa-0001-4000-8000-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Year A',
      'aaaaaaaa-0008-4000-8000-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Year A2',
      'bbbbbbbb-0001-4000-8000-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Year B',
    ]);
    await client.query('INSERT INTO public.terms (id, tenant_id, academic_year_id, name) VALUES ($1, $2, $3, $4), ($5, $6, $7, $8), ($9, $10, $11, $12)', [
      'aaaaaaaa-0002-4000-8000-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-0001-4000-8000-aaaaaaaaaaaa', 'Term A',
      'aaaaaaaa-0009-4000-8000-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-0008-4000-8000-aaaaaaaaaaaa', 'Term A2',
      'bbbbbbbb-0002-4000-8000-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bbbbbbbb-0001-4000-8000-bbbbbbbbbbbb', 'Term B',
    ]);
    await client.query(
      'INSERT INTO public.academic_calendar_events (id, tenant_id, academic_year_id, term_id) VALUES ($1, $2, $3, $4)',
      ['aaaaaaaa-0003-4000-8000-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-0001-4000-8000-aaaaaaaaaaaa', 'aaaaaaaa-0009-4000-8000-aaaaaaaaaaaa'],
    );
    await assert.rejects(
      client.query(migrationSql),
      (error: { code?: string }) => error.code === '23503',
      'migration must reject pre-existing mismatched calendar year/term references',
    );
    await client.query('ROLLBACK');

    // Reproduce a clean pre-063 schema and verify all new constraints on PostgreSQL 17.
    await client.query('BEGIN');
    await createBaselineSchema();
    await client.query(migrationSql);

    const ids = {
      tenantA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      tenantB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      yearA: 'aaaaaaaa-0001-4000-8000-aaaaaaaaaaaa',
      yearA2: 'aaaaaaaa-0008-4000-8000-aaaaaaaaaaaa',
      yearB: 'bbbbbbbb-0001-4000-8000-bbbbbbbbbbbb',
      termA: 'aaaaaaaa-0002-4000-8000-aaaaaaaaaaaa',
      termA2: 'aaaaaaaa-0009-4000-8000-aaaaaaaaaaaa',
      termB: 'bbbbbbbb-0002-4000-8000-bbbbbbbbbbbb',
    };
    await client.query('INSERT INTO public.tenants (id) VALUES ($1), ($2)', [ids.tenantA, ids.tenantB]);
    await client.query('INSERT INTO public.academic_years (id, tenant_id, name) VALUES ($1, $2, $3), ($4, $5, $6), ($7, $8, $9)', [
      ids.yearA, ids.tenantA, 'Year A', ids.yearA2, ids.tenantA, 'Year A2', ids.yearB, ids.tenantB, 'Year B',
    ]);
    await client.query('INSERT INTO public.terms (id, tenant_id, academic_year_id, name) VALUES ($1, $2, $3, $4), ($5, $6, $7, $8), ($9, $10, $11, $12)', [
      ids.termA, ids.tenantA, ids.yearA, 'Term A', ids.termA2, ids.tenantA, ids.yearA2, 'Term A2', ids.termB, ids.tenantB, ids.yearB, 'Term B',
    ]);

    async function expectForeignKeyViolation(sql: string, params: unknown[]) {
      await client.query('SAVEPOINT expected_fk_violation');
      let errorCode: string | undefined;
      try {
        await client.query(sql, params);
      } catch (error) {
        errorCode = (error as { code?: string }).code;
      }
      await client.query('ROLLBACK TO SAVEPOINT expected_fk_violation');
      assert.equal(errorCode, '23503', 'cross-tenant or mismatched references must fail with FK violation');
      await client.query('RELEASE SAVEPOINT expected_fk_violation');
    }

    // Valid same-tenant, matching year/term reference.
    await client.query(
      'INSERT INTO public.academic_calendar_events (id, tenant_id, academic_year_id, term_id) VALUES ($1, $2, $3, $4)',
      ['aaaaaaaa-0003-4000-8000-aaaaaaaaaaaa', ids.tenantA, ids.yearA, ids.termA],
    );

    // Tenant A cannot reference Tenant B's academic year or term.
    await expectForeignKeyViolation(
      'INSERT INTO public.academic_calendar_events (id, tenant_id, academic_year_id) VALUES ($1, $2, $3)',
      ['aaaaaaaa-0004-4000-8000-aaaaaaaaaaaa', ids.tenantA, ids.yearB],
    );
    await expectForeignKeyViolation(
      'INSERT INTO public.academic_calendar_events (id, tenant_id, term_id) VALUES ($1, $2, $3)',
      ['aaaaaaaa-0005-4000-8000-aaaaaaaaaaaa', ids.tenantA, ids.termB],
    );

    // Same-tenant but mismatched year/term is rejected by the triple-key FK.
    await expectForeignKeyViolation(
      'INSERT INTO public.academic_calendar_events (id, tenant_id, academic_year_id, term_id) VALUES ($1, $2, $3, $4)',
      ['aaaaaaaa-0006-4000-8000-aaaaaaaaaaaa', ids.tenantA, ids.yearA, ids.termA2],
    );

    // A term may be supplied without an explicit event year, but must still belong to the tenant.
    await client.query(
      'INSERT INTO public.academic_calendar_events (id, tenant_id, term_id) VALUES ($1, $2, $3)',
      ['aaaaaaaa-0007-4000-8000-aaaaaaaaaaaa', ids.tenantA, ids.termA],
    );

    // Deleting a term preserves the event year and nulls only term_id.
    await client.query('DELETE FROM public.terms WHERE id = $1', [ids.termA]);
    const afterTermDelete = await client.query(
      'SELECT academic_year_id, term_id FROM public.academic_calendar_events WHERE id = $1',
      ['aaaaaaaa-0003-4000-8000-aaaaaaaaaaaa'],
    );
    assert.equal(afterTermDelete.rows[0].academic_year_id, ids.yearA);
    assert.equal(afterTermDelete.rows[0].term_id, null);
  } finally {
    // The enclosing transaction is rolled back even when an assertion fails.
    try { await client.query('ROLLBACK'); } catch { /* transaction may already be closed */ }
    await client.end();
  }
});
