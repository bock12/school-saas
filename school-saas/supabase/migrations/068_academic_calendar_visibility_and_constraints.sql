-- ============================================================
-- 068_academic_calendar_visibility_and_constraints.sql
-- Purpose:
--   1. Enforce database-level date and time range integrity on
--      public.academic_calendar_events (end_date >= start_date, and
--      end_time > start_time for timed single-day events).
--   2. Harden the SELECT RLS policy so only authorized managers see
--      drafts (is_published = false) and restricted-audience events,
--      while students/parents/teachers/staff only see published events
--      targeted at 'all' or their role audience.
--   3. Add helpful composite index for tenant/term/published queries.
-- ============================================================

-- ------------------------------------------------------------
-- 1. DATE & TIME CHECK CONSTRAINTS (NOT VALID + VALIDATE)
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_calendar_events_date_range'
      AND conrelid = 'public.academic_calendar_events'::regclass
  ) THEN
    ALTER TABLE public.academic_calendar_events
      ADD CONSTRAINT chk_calendar_events_date_range
      CHECK (end_date >= start_date) NOT VALID;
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
      ) NOT VALID;
  END IF;
END
$$;

ALTER TABLE public.academic_calendar_events
  VALIDATE CONSTRAINT chk_calendar_events_date_range;

ALTER TABLE public.academic_calendar_events
  VALIDATE CONSTRAINT chk_calendar_events_time_range;

-- Helpful lookup index for portal queries
CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant_pub_audience
  ON public.academic_calendar_events (tenant_id, is_published, audience, start_date);

-- ------------------------------------------------------------
-- 2. AUDIENCE & PUBLICATION VISIBILITY RLS HARDENING
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "Tenant users view calendar events" ON public.academic_calendar_events;

CREATE POLICY "Tenant users view calendar events" ON public.academic_calendar_events
  FOR SELECT TO authenticated
  USING (
    tenant_id = public.get_user_tenant_id()
    AND (
      -- Super admins and school/org calendar managers see drafts & all audiences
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
          AND p.role IN ('school_admin', 'org_admin', 'super_admin')
      )
      -- Regular tenant users only see published events intended for them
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
                (audience = 'students' AND p.role = 'student')
                OR (audience = 'parents' AND p.role IN ('parent', 'guardian'))
                OR (audience = 'teachers' AND p.role IN ('teacher', 'faculty', 'hod', 'academic_director'))
                OR (audience = 'staff' AND p.role IN ('staff', 'teacher', 'faculty', 'hod', 'bursar', 'accountant', 'registrar', 'exam_officer', 'librarian', 'counselor', 'nurse', 'academic_director'))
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
  );
