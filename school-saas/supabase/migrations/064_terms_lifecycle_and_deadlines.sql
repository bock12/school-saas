-- ============================================================
-- Migration: 064_terms_lifecycle_and_deadlines.sql
-- Purpose:
--   1. Non-destructively extend public.terms with lifecycle status,
--      midterm break window, exam window, mark-entry window, lock state,
--      and optional notes.
--   2. Add CHECK constraints for valid date ranges and a partial unique
--      index enforcing at most one active term per tenant.
--   3. Harden RLS policies on public.academic_years and public.terms
--      with explicit USING and WITH CHECK clauses.
--   4. Seed no new permission keys (reuses students.records.view and
--      calendar.events.manage).
-- ============================================================

-- ------------------------------------------------------------
-- 1. EXTEND public.terms (non-destructive)
-- ------------------------------------------------------------

ALTER TABLE public.terms
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'upcoming',
    ADD COLUMN IF NOT EXISTS midterm_break_start DATE,
    ADD COLUMN IF NOT EXISTS midterm_break_end DATE,
    ADD COLUMN IF NOT EXISTS exam_window_start DATE,
    ADD COLUMN IF NOT EXISTS exam_window_end DATE,
    ADD COLUMN IF NOT EXISTS mark_entry_open_date DATE,
    ADD COLUMN IF NOT EXISTS mark_entry_deadline DATE,
    ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS locked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS notes TEXT;

-- Deduplicate pre-existing tenants with multiple is_current = true terms
-- before syncing status and enforcing uniq_terms_one_current_per_tenant.
-- Keeps the best candidate per tenant (current academic year, date window
-- covering today, most recently updated, latest start date, sort order, id).
WITH ranked_current_terms AS (
    SELECT
        t.id,
        ROW_NUMBER() OVER (
            PARTITION BY t.tenant_id
            ORDER BY
                CASE WHEN ay.is_current = true THEN 0 ELSE 1 END ASC,
                CASE WHEN CURRENT_DATE BETWEEN t.start_date AND t.end_date THEN 0 ELSE 1 END ASC,
                t.updated_at DESC NULLS LAST,
                t.start_date DESC,
                t.sort_order DESC NULLS LAST,
                t.created_at DESC NULLS LAST,
                t.id DESC
        ) AS rn
    FROM public.terms t
    LEFT JOIN public.academic_years ay
        ON ay.id = t.academic_year_id
       AND ay.tenant_id = t.tenant_id
    WHERE t.is_current = true
)
UPDATE public.terms t
SET
    is_current = false,
    status = CASE
        WHEN t.is_locked = true THEN 'locked'
        WHEN t.end_date < CURRENT_DATE THEN 'closed'
        ELSE 'upcoming'
    END
FROM ranked_current_terms r
WHERE t.id = r.id
  AND r.rn > 1;

-- Sync existing active terms to status = 'active'
UPDATE public.terms
SET status = 'active'
WHERE is_current = true AND status = 'upcoming';

-- ------------------------------------------------------------
-- 2. CONSTRAINTS & INDEXES
-- ------------------------------------------------------------

DO $$ BEGIN
    ALTER TABLE public.terms
        ADD CONSTRAINT terms_status_check
        CHECK (status IN ('upcoming', 'active', 'closed', 'locked'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE public.terms
        ADD CONSTRAINT terms_valid_date_range
        CHECK (end_date >= start_date);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE public.terms
        ADD CONSTRAINT terms_valid_midterm_range
        CHECK (
            (midterm_break_start IS NULL AND midterm_break_end IS NULL)
            OR (midterm_break_start IS NOT NULL AND midterm_break_end IS NOT NULL AND midterm_break_end >= midterm_break_start)
        );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE public.terms
        ADD CONSTRAINT terms_valid_exam_window
        CHECK (
            (exam_window_start IS NULL AND exam_window_end IS NULL)
            OR (exam_window_start IS NOT NULL AND exam_window_end IS NOT NULL AND exam_window_end >= exam_window_start)
        );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE public.terms
        ADD CONSTRAINT terms_valid_mark_entry_window
        CHECK (
            mark_entry_open_date IS NULL
            OR mark_entry_deadline IS NULL
            OR mark_entry_deadline >= mark_entry_open_date
        );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Guarantee at most one current term per tenant at the database level
CREATE UNIQUE INDEX IF NOT EXISTS uniq_terms_one_current_per_tenant
    ON public.terms (tenant_id)
    WHERE is_current = true;

-- Helpful lookup index for status and date-range overlap queries
CREATE INDEX IF NOT EXISTS idx_terms_tenant_year_dates
    ON public.terms (tenant_id, academic_year_id, start_date, end_date);

CREATE INDEX IF NOT EXISTS idx_terms_tenant_status
    ON public.terms (tenant_id, status, is_locked);

-- ------------------------------------------------------------
-- 3. HARDEN RLS POLICIES (explicit USING + WITH CHECK)
-- ------------------------------------------------------------

ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.terms ENABLE ROW LEVEL SECURITY;

-- ACADEMIC YEARS
DROP POLICY IF EXISTS "Super admins manage academic_years" ON public.academic_years;
CREATE POLICY "Super admins manage academic_years"
    ON public.academic_years
    FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Tenant users view academic_years" ON public.academic_years;
CREATE POLICY "Tenant users view academic_years"
    ON public.academic_years
    FOR SELECT
    TO authenticated
    USING (tenant_id = public.get_user_tenant_id());

DROP POLICY IF EXISTS "School admins manage academic_years" ON public.academic_years;
CREATE POLICY "School admins manage academic_years"
    ON public.academic_years
    FOR ALL
    TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin())
    );

-- TERMS
DROP POLICY IF EXISTS "Super admins manage terms" ON public.terms;
CREATE POLICY "Super admins manage terms"
    ON public.terms
    FOR ALL
    TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Tenant users view terms" ON public.terms;
CREATE POLICY "Tenant users view terms"
    ON public.terms
    FOR SELECT
    TO authenticated
    USING (tenant_id = public.get_user_tenant_id());

DROP POLICY IF EXISTS "School admins manage terms" ON public.terms;
CREATE POLICY "School admins manage terms"
    ON public.terms
    FOR ALL
    TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin())
    );
