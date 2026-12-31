import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Client } = pg;
const databaseUrl = process.env.CALENDAR_TEST_DATABASE_URL;
const calendarMigration = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/040_academic_calendar_events.sql'),
  'utf8',
);
const integrityMigration = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/063_academic_calendar_tenant_integrity.sql'),
  'utf8',
);

(databaseUrl ? test : test.skip)(
  'PostgreSQL 17 enforces calendar RLS tenant isolation for reads and writes',
  async () => {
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
      assert.ok(
        versionNum >= 170000 && versionNum < 180000,
        'CALENDAR_TEST_DATABASE_URL must point to PostgreSQL 17',
      );

      await client.query('BEGIN');
      try {
        await client.query(`
          DO $$
          BEGIN
            CREATE ROLE authenticated NOLOGIN;
          EXCEPTION WHEN duplicate_object THEN
            NULL;
          END
          $$;

          CREATE SCHEMA auth;
          CREATE OR REPLACE FUNCTION auth.uid()
          RETURNS uuid
          LANGUAGE sql
          STABLE
          AS $fn$
            SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
          $fn$;

          CREATE OR REPLACE FUNCTION public.uuid_generate_v4()
          RETURNS uuid
          LANGUAGE sql
          VOLATILE
          AS $fn$ SELECT gen_random_uuid() $fn$;

          CREATE TABLE public.tenants (
            id uuid PRIMARY KEY
          );
          CREATE TABLE public.profiles (
            id uuid PRIMARY KEY,
            tenant_id uuid REFERENCES public.tenants(id),
            role text NOT NULL
          );
          CREATE TABLE public.roles (
            id uuid PRIMARY KEY,
            name text NOT NULL UNIQUE
          );
          CREATE TABLE public.user_roles (
            user_id uuid NOT NULL,
            role_id uuid NOT NULL REFERENCES public.roles(id),
            tenant_id uuid NOT NULL REFERENCES public.tenants(id),
            PRIMARY KEY (user_id, tenant_id, role_id)
          );
          -- Match the production helper semantics from migration 001.
          CREATE OR REPLACE FUNCTION public.get_user_tenant_id()
          RETURNS uuid
          LANGUAGE plpgsql
          SECURITY DEFINER
          SET search_path = public
          AS $fn$
          BEGIN
            RETURN (
              SELECT tenant_id FROM public.profiles
               WHERE id = auth.uid()
               LIMIT 1
            );
          END;
          $fn$;
          CREATE OR REPLACE FUNCTION public.is_super_admin()
          RETURNS boolean
          LANGUAGE plpgsql
          SECURITY DEFINER
          SET search_path = public
          AS $fn$
          BEGIN
            RETURN EXISTS (
              SELECT 1 FROM public.profiles
               WHERE id = auth.uid() AND role = 'super_admin'
            );
          END;
          $fn$;

          CREATE TABLE public.academic_years (
            id uuid PRIMARY KEY,
            tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
            name text NOT NULL,
            UNIQUE (tenant_id, id)
          );
          CREATE TABLE public.terms (
            id uuid PRIMARY KEY,
            tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
            academic_year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
            name text NOT NULL
          );
        `);

        await client.query(calendarMigration);
        await client.query(integrityMigration);

        const ids = {
          tenantA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          tenantB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          adminA: 'aaaaaaaa-1000-4000-8000-aaaaaaaaaaaa',
          teacherA: 'aaaaaaaa-1001-4000-8000-aaaaaaaaaaaa',
          adminB: 'bbbbbbbb-1000-4000-8000-bbbbbbbbbbbb',
          schoolAdminRole: 'cccccccc-1000-4000-8000-cccccccccccc',
          teacherRole: 'cccccccc-1001-4000-8000-cccccccccccc',
          yearA: 'aaaaaaaa-2000-4000-8000-aaaaaaaaaaaa',
          yearB: 'bbbbbbbb-2000-4000-8000-bbbbbbbbbbbb',
          eventA: 'aaaaaaaa-3000-4000-8000-aaaaaaaaaaaa',
          eventB: 'bbbbbbbb-3000-4000-8000-bbbbbbbbbbbb',
        };

        await client.query('INSERT INTO public.tenants (id) VALUES ($1), ($2)', [ids.tenantA, ids.tenantB]);
        await client.query(
          'INSERT INTO public.profiles (id, tenant_id, role) VALUES ($1, $2, $3), ($4, $5, $6), ($7, $8, $9)',
          [ids.adminA, ids.tenantA, 'school_admin', ids.teacherA, ids.tenantA, 'teacher', ids.adminB, ids.tenantB, 'school_admin'],
        );
        await client.query(
          'INSERT INTO public.roles (id, name) VALUES ($1, $2), ($3, $4)',
          [ids.schoolAdminRole, 'school_admin', ids.teacherRole, 'teacher'],
        );
        await client.query(
          'INSERT INTO public.user_roles (user_id, role_id, tenant_id) VALUES ($1, $2, $3), ($4, $5, $3), ($6, $2, $7)',
          [ids.adminA, ids.schoolAdminRole, ids.tenantA, ids.teacherA, ids.teacherRole, ids.adminB, ids.tenantB],
        );
        await client.query(
          'INSERT INTO public.academic_years (id, tenant_id, name) VALUES ($1, $2, $3), ($4, $5, $6)',
          [ids.yearA, ids.tenantA, 'Tenant A Year', ids.yearB, ids.tenantB, 'Tenant B Year'],
        );
        await client.query(
          'INSERT INTO public.terms (id, tenant_id, academic_year_id, name) VALUES ($1, $2, $3, $4), ($5, $6, $7, $8)',
          ['aaaaaaaa-2100-4000-8000-aaaaaaaaaaaa', ids.tenantA, ids.yearA, 'Tenant A Term',
           'bbbbbbbb-2100-4000-8000-bbbbbbbbbbbb', ids.tenantB, ids.yearB, 'Tenant B Term'],
        );
        await client.query(
          'INSERT INTO public.academic_calendar_events (id, tenant_id, academic_year_id, title, start_date, end_date) VALUES ($1, $2, $3, $4, CURRENT_DATE, CURRENT_DATE), ($5, $6, $7, $8, CURRENT_DATE, CURRENT_DATE)',
          [ids.eventA, ids.tenantA, ids.yearA, 'Tenant A event', ids.eventB, ids.tenantB, ids.yearB, 'Tenant B event'],
        );

        await client.query(`
          GRANT USAGE ON SCHEMA public, auth TO authenticated;
          GRANT SELECT ON public.profiles, public.roles, public.user_roles TO authenticated;
          GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_calendar_events TO authenticated;
          GRANT EXECUTE ON FUNCTION auth.uid(), public.get_user_tenant_id(), public.is_super_admin() TO authenticated;
        `);

        async function assumeUser(userId: string) {
          await client.query('SET LOCAL ROLE authenticated');
          await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
          await client.query("SELECT set_config('request.jwt.claim.role', 'authenticated', true)");
        }

        async function expectRlsDenial(sql: string, params: unknown[]) {
          await client.query('SAVEPOINT expected_calendar_rls_denial');
          let code: string | undefined;
          try {
            await client.query(sql, params);
          } catch (error) {
            code = (error as { code?: string }).code;
          }
          await client.query('ROLLBACK TO SAVEPOINT expected_calendar_rls_denial');
          await client.query('RELEASE SAVEPOINT expected_calendar_rls_denial');
          assert.equal(code, '42501', 'unauthorized calendar writes must be rejected by PostgreSQL RLS');
        }

        await assumeUser(ids.adminA);
        const visibleToAdminA = await client.query(
          'SELECT tenant_id, id FROM public.academic_calendar_events ORDER BY id',
        );
        assert.deepEqual(visibleToAdminA.rows.map((row) => row.id), [ids.eventA]);

        await client.query(
          'INSERT INTO public.academic_calendar_events (id, tenant_id, title, start_date, end_date) VALUES ($1, $2, $3, CURRENT_DATE, CURRENT_DATE)',
          ['aaaaaaaa-3001-4000-8000-aaaaaaaaaaaa', ids.tenantA, 'Tenant A new event'],
        );
        await expectRlsDenial(
          'INSERT INTO public.academic_calendar_events (id, tenant_id, title, start_date, end_date) VALUES ($1, $2, $3, CURRENT_DATE, CURRENT_DATE)',
          ['aaaaaaaa-3002-4000-8000-aaaaaaaaaaaa', ids.tenantB, 'Forged tenant B event'],
        );

        const foreignUpdate = await client.query(
          'UPDATE public.academic_calendar_events SET title = $1 WHERE id = $2',
          ['tampered by tenant A', ids.eventB],
        );
        assert.equal(foreignUpdate.rowCount, 0, 'tenant A must not update tenant B calendar events');
        const foreignDelete = await client.query(
          'DELETE FROM public.academic_calendar_events WHERE id = $1',
          [ids.eventB],
        );
        assert.equal(foreignDelete.rowCount, 0, 'tenant A must not delete tenant B calendar events');

        await assumeUser(ids.teacherA);
        const visibleToTeacherA = await client.query(
          'SELECT tenant_id, id FROM public.academic_calendar_events ORDER BY id',
        );
        assert.deepEqual(
          visibleToTeacherA.rows.map((row) => row.tenant_id),
          [ids.tenantA, ids.tenantA],
          'tenant users can read only their own tenant calendar events',
        );
        await expectRlsDenial(
          'INSERT INTO public.academic_calendar_events (id, tenant_id, title, start_date, end_date) VALUES ($1, $2, $3, CURRENT_DATE, CURRENT_DATE)',
          ['aaaaaaaa-3003-4000-8000-aaaaaaaaaaaa', ids.tenantA, 'Teacher unauthorized event'],
        );

        await assumeUser(ids.adminB);
        const visibleToAdminB = await client.query(
          'SELECT tenant_id, id FROM public.academic_calendar_events ORDER BY id',
        );
        assert.deepEqual(visibleToAdminB.rows.map((row) => row.id), [ids.eventB]);
      } finally {
        await client.query('ROLLBACK');
      }
    } finally {
      await client.end();
    }
  },
);
