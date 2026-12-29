import 'server-only';
import type { Pool } from 'pg';

const globalForCalendarSchema = globalThis as typeof globalThis & {
  __schoolSaasCalendarSchemaReady?: boolean;
  __schoolSaasCalendarSchemaInflight?: Promise<void> | null;
};

const ACADEMIC_CALENDAR_BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS public.academic_calendar_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
  term_id UUID REFERENCES public.terms(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'Academic',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  start_time TIME,
  end_time TIME,
  is_all_day BOOLEAN DEFAULT true,
  location TEXT,
  audience TEXT DEFAULT 'all',
  is_published BOOLEAN DEFAULT true,
  color TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant
  ON public.academic_calendar_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_year
  ON public.academic_calendar_events(academic_year_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_dates
  ON public.academic_calendar_events(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant_year
  ON public.academic_calendar_events(tenant_id, academic_year_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant_term
  ON public.academic_calendar_events(tenant_id, term_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant_year_term
  ON public.academic_calendar_events(tenant_id, academic_year_id, term_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant_pub_audience
  ON public.academic_calendar_events(tenant_id, is_published, audience, start_date);

CREATE UNIQUE INDEX IF NOT EXISTS academic_years_tenant_id_id_uidx
  ON public.academic_years(tenant_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS terms_tenant_id_id_uidx
  ON public.terms(tenant_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS terms_tenant_year_id_id_uidx
  ON public.terms(tenant_id, academic_year_id, id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calendar_events_tenant_academic_year_fk'
      AND conrelid = 'public.academic_calendar_events'::regclass
  ) THEN
    ALTER TABLE public.academic_calendar_events
      ADD CONSTRAINT calendar_events_tenant_academic_year_fk
      FOREIGN KEY (tenant_id, academic_year_id)
      REFERENCES public.academic_years(tenant_id, id)
      ON DELETE SET NULL (academic_year_id) NOT VALID;
    ALTER TABLE public.academic_calendar_events VALIDATE CONSTRAINT calendar_events_tenant_academic_year_fk;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calendar_events_tenant_term_fk'
      AND conrelid = 'public.academic_calendar_events'::regclass
  ) THEN
    ALTER TABLE public.academic_calendar_events
      ADD CONSTRAINT calendar_events_tenant_term_fk
      FOREIGN KEY (tenant_id, term_id)
      REFERENCES public.terms(tenant_id, id)
      ON DELETE SET NULL (term_id) NOT VALID;
    ALTER TABLE public.academic_calendar_events VALIDATE CONSTRAINT calendar_events_tenant_term_fk;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'calendar_events_tenant_year_term_fk'
      AND conrelid = 'public.academic_calendar_events'::regclass
  ) THEN
    ALTER TABLE public.academic_calendar_events
      ADD CONSTRAINT calendar_events_tenant_year_term_fk
      FOREIGN KEY (tenant_id, academic_year_id, term_id)
      REFERENCES public.terms(tenant_id, academic_year_id, id)
      ON DELETE SET NULL (term_id) NOT VALID;
    ALTER TABLE public.academic_calendar_events VALIDATE CONSTRAINT calendar_events_tenant_year_term_fk;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_calendar_events_date_range'
      AND conrelid = 'public.academic_calendar_events'::regclass
  ) THEN
    ALTER TABLE public.academic_calendar_events
      ADD CONSTRAINT chk_calendar_events_date_range
      CHECK (end_date >= start_date);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_calendar_events_time_range'
      AND conrelid = 'public.academic_calendar_events'::regclass
  ) THEN
    ALTER TABLE public.academic_calendar_events
      ADD CONSTRAINT chk_calendar_events_time_range
      CHECK (
        COALESCE(is_all_day, true) = true
        OR start_date <> end_date
        OR start_time IS NULL
        OR end_time IS NULL
        OR end_time > start_time
      );
  END IF;
EXCEPTION WHEN others THEN
  NULL;
END
$$;

ALTER TABLE public.academic_calendar_events ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_has_user_roles BOOLEAN := (
    to_regclass('public.user_roles') IS NOT NULL
    AND to_regclass('public.roles') IS NOT NULL
  );
BEGIN
  IF to_regprocedure('public.is_super_admin()') IS NOT NULL
     AND to_regprocedure('public.get_user_tenant_id()') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Super admins manage calendar events" ON public.academic_calendar_events;
    CREATE POLICY "Super admins manage calendar events" ON public.academic_calendar_events
      FOR ALL TO authenticated
      USING (public.is_super_admin())
      WITH CHECK (public.is_super_admin());

    DROP POLICY IF EXISTS "School admins manage calendar events" ON public.academic_calendar_events;
    DROP POLICY IF EXISTS "Tenant users view calendar events" ON public.academic_calendar_events;

    IF v_has_user_roles THEN
      EXECUTE $policy$
        CREATE POLICY "School admins manage calendar events" ON public.academic_calendar_events
          FOR ALL TO authenticated
          USING (
            tenant_id = public.get_user_tenant_id()
            AND (
              EXISTS (
                SELECT 1 FROM public.user_roles ur
                JOIN public.roles r ON ur.role_id = r.id
                WHERE ur.user_id = auth.uid()
                  AND ur.tenant_id = public.academic_calendar_events.tenant_id
                  AND r.name IN ('school_admin', 'super_admin', 'org_admin')
              )
              OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = public.academic_calendar_events.tenant_id
                  AND p.role::text IN ('school_admin', 'super_admin', 'org_admin')
              )
            )
          )
          WITH CHECK (
            tenant_id = public.get_user_tenant_id()
            AND (
              EXISTS (
                SELECT 1 FROM public.user_roles ur
                JOIN public.roles r ON ur.role_id = r.id
                WHERE ur.user_id = auth.uid()
                  AND ur.tenant_id = public.academic_calendar_events.tenant_id
                  AND r.name IN ('school_admin', 'super_admin', 'org_admin')
              )
              OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = public.academic_calendar_events.tenant_id
                  AND p.role::text IN ('school_admin', 'super_admin', 'org_admin')
              )
            )
          )
      $policy$;

      EXECUTE $policy$
        CREATE POLICY "Tenant users view calendar events" ON public.academic_calendar_events
          FOR SELECT TO authenticated
          USING (
            tenant_id = public.get_user_tenant_id()
            AND (
              public.is_super_admin()
              OR EXISTS (
                SELECT 1
                FROM public.user_roles ur
                JOIN public.roles r ON ur.role_id = r.id
                WHERE ur.user_id = auth.uid()
                  AND ur.tenant_id = public.academic_calendar_events.tenant_id
                  AND r.name IN ('school_admin', 'org_admin', 'super_admin')
              )
              OR EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = public.academic_calendar_events.tenant_id
                  AND p.role::text IN ('school_admin', 'org_admin', 'super_admin')
              )
              OR (
                COALESCE(is_published, true) = true
                AND (
                  COALESCE(audience, 'all') = 'all'
                  OR EXISTS (
                    SELECT 1
                    FROM public.profiles p
                    WHERE p.id = auth.uid()
                      AND p.tenant_id = public.academic_calendar_events.tenant_id
                      AND (
                        (audience = 'students' AND p.role::text = 'student')
                        OR (audience = 'parents' AND p.role::text IN ('parent', 'guardian'))
                        OR (audience = 'teachers' AND p.role::text IN ('teacher', 'faculty', 'hod', 'academic_director'))
                        OR (audience = 'staff' AND p.role::text IN ('staff', 'teacher', 'faculty', 'hod', 'bursar', 'accountant', 'registrar', 'exam_officer', 'librarian', 'counselor', 'nurse', 'academic_director'))
                      )
                  )
                  OR EXISTS (
                    SELECT 1
                    FROM public.user_roles ur
                    JOIN public.roles r ON ur.role_id = r.id
                    WHERE ur.user_id = auth.uid()
                      AND ur.tenant_id = public.academic_calendar_events.tenant_id
                      AND (
                        (audience = 'students' AND r.name = 'student')
                        OR (audience = 'parents' AND r.name IN ('parent', 'guardian'))
                        OR (audience = 'teachers' AND r.name IN ('teacher', 'hod', 'academic_director'))
                        OR (audience = 'staff' AND r.name IN ('staff', 'teacher', 'hod', 'bursar', 'accountant', 'registrar', 'exam_officer', 'librarian', 'counselor', 'nurse', 'academic_director'))
                      )
                  )
                )
              )
            )
          )
      $policy$;
    ELSE
      EXECUTE $policy$
        CREATE POLICY "School admins manage calendar events" ON public.academic_calendar_events
          FOR ALL TO authenticated
          USING (
            tenant_id = public.get_user_tenant_id()
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.id = auth.uid()
                AND p.tenant_id = public.academic_calendar_events.tenant_id
                AND p.role::text IN ('school_admin', 'super_admin', 'org_admin')
            )
          )
          WITH CHECK (
            tenant_id = public.get_user_tenant_id()
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.id = auth.uid()
                AND p.tenant_id = public.academic_calendar_events.tenant_id
                AND p.role::text IN ('school_admin', 'super_admin', 'org_admin')
            )
          )
      $policy$;

      EXECUTE $policy$
        CREATE POLICY "Tenant users view calendar events" ON public.academic_calendar_events
          FOR SELECT TO authenticated
          USING (
            tenant_id = public.get_user_tenant_id()
            AND (
              public.is_super_admin()
              OR EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = public.academic_calendar_events.tenant_id
                  AND p.role::text IN ('school_admin', 'org_admin', 'super_admin')
              )
              OR (
                COALESCE(is_published, true) = true
                AND (
                  COALESCE(audience, 'all') = 'all'
                  OR EXISTS (
                    SELECT 1
                    FROM public.profiles p
                    WHERE p.id = auth.uid()
                      AND p.tenant_id = public.academic_calendar_events.tenant_id
                      AND (
                        (audience = 'students' AND p.role::text = 'student')
                        OR (audience = 'parents' AND p.role::text IN ('parent', 'guardian'))
                        OR (audience = 'teachers' AND p.role::text IN ('teacher', 'faculty', 'hod', 'academic_director'))
                        OR (audience = 'staff' AND p.role::text IN ('staff', 'teacher', 'faculty', 'hod', 'bursar', 'accountant', 'registrar', 'exam_officer', 'librarian', 'counselor', 'nurse', 'academic_director'))
                      )
                  )
                )
              )
            )
          )
      $policy$;
    END IF;
  END IF;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.permissions_catalog') IS NOT NULL THEN
    INSERT INTO public.permissions_catalog (
      permission_key, module, resource, action, description, scope
    )
    VALUES (
      'calendar.events.manage',
      'calendar',
      'events',
      'manage',
      'Create, update, and delete school academic calendar events',
      'school'
    )
    ON CONFLICT (permission_key) DO UPDATE SET
      module = EXCLUDED.module,
      resource = EXCLUDED.resource,
      action = EXCLUDED.action,
      description = EXCLUDED.description,
      scope = EXCLUDED.scope,
      updated_at = NOW();
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
`;

/**
 * Ensures `public.academic_calendar_events` exists on the target PostgreSQL database
 * before authorized calendar mutation actions execute. Safe and idempotent.
 */
export async function ensureAcademicCalendarSchema(
  pool: Pool,
  options?: { forceCheck?: boolean }
): Promise<void> {
  if (!options?.forceCheck && globalForCalendarSchema.__schoolSaasCalendarSchemaReady) {
    return;
  }

  if (globalForCalendarSchema.__schoolSaasCalendarSchemaInflight) {
    return globalForCalendarSchema.__schoolSaasCalendarSchemaInflight;
  }

  const run = (async () => {
    const checkRes = await pool.query<{ tbl: string | null }>(
      `SELECT to_regclass('public.academic_calendar_events') AS tbl`
    );
    if (checkRes.rows[0]?.tbl) {
      globalForCalendarSchema.__schoolSaasCalendarSchemaReady = true;
      return;
    }

    await pool.query(ACADEMIC_CALENDAR_BOOTSTRAP_SQL);
    globalForCalendarSchema.__schoolSaasCalendarSchemaReady = true;
    // Allow PostgREST a brief moment to reload its schema cache after table creation.
    await new Promise((resolve) => setTimeout(resolve, 150));
  })();

  globalForCalendarSchema.__schoolSaasCalendarSchemaInflight = run;
  try {
    await run;
  } finally {
    globalForCalendarSchema.__schoolSaasCalendarSchemaInflight = null;
  }
}
