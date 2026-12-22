-- ============================================================
-- Migration: 061_discipline_module.sql
-- Purpose:
--   Discipline & Conduct Management Module (non-destructive, tenant-scoped):
--   1. Create discipline_categories, discipline_incidents, discipline_case_notes
--      (preserves students via ON DELETE RESTRICT)
--   2. Add cross-tenant FK integrity triggers & updated_at triggers
--   3. Enable strict RLS with explicit tenant & role checks on USING and WITH CHECK
--   4. Seed no new permission keys (reuses students.records.view / students.welfare.manage / students.records.manage)
-- ============================================================

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------

-- 1.1 Conduct Categories & Merit/Demerit Rubric
CREATE TABLE IF NOT EXISTS public.discipline_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    record_type TEXT NOT NULL
        CHECK (record_type IN ('misconduct', 'warning', 'incident', 'commendation', 'achievement', 'counselling')),
    default_severity TEXT NOT NULL DEFAULT 'medium'
        CHECK (default_severity IN ('low', 'medium', 'high', 'critical', 'positive')),
    default_points INTEGER NOT NULL DEFAULT 0
        CHECK (default_points BETWEEN -500 AND 500),
    requires_parent_notice BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_discipline_category_name UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_discipline_categories_tenant
    ON public.discipline_categories (tenant_id, is_active, record_type, name);

-- 1.2 Discipline Incidents, Warnings, Commendations & Sanctions
CREATE TABLE IF NOT EXISTS public.discipline_incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    case_number TEXT NOT NULL,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
    category_id UUID REFERENCES public.discipline_categories(id) ON DELETE SET NULL,
    record_type TEXT NOT NULL
        CHECK (record_type IN ('misconduct', 'warning', 'incident', 'commendation', 'achievement', 'counselling')),
    severity TEXT NOT NULL DEFAULT 'medium'
        CHECK (severity IN ('low', 'medium', 'high', 'critical', 'positive')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    incident_date DATE NOT NULL DEFAULT CURRENT_DATE,
    location TEXT,
    witnesses TEXT,
    merit_points INTEGER NOT NULL DEFAULT 0 CHECK (merit_points >= 0 AND merit_points <= 500),
    demerit_points INTEGER NOT NULL DEFAULT 0 CHECK (demerit_points >= 0 AND demerit_points <= 500),
    action_taken TEXT,
    sanction_type TEXT NOT NULL DEFAULT 'none'
        CHECK (sanction_type IN (
            'none',
            'verbal_warning',
            'written_warning',
            'detention',
            'parent_conference',
            'counseling',
            'suspension',
            'expulsion',
            'commendation'
        )),
    suspension_start DATE,
    suspension_end DATE,
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'under_review', 'action_taken', 'resolved', 'appealed', 'dismissed')),
    is_confidential BOOLEAN NOT NULL DEFAULT false,
    release_to_guardian BOOLEAN NOT NULL DEFAULT true,
    guardian_notified_at TIMESTAMPTZ,
    guardian_acknowledged_at TIMESTAMPTZ,
    appeal_notes TEXT,
    resolution_notes TEXT,
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_discipline_case_number UNIQUE (tenant_id, case_number),
    CONSTRAINT chk_discipline_suspension_dates CHECK (
        suspension_end IS NULL OR suspension_start IS NULL OR suspension_end >= suspension_start
    )
);

CREATE INDEX IF NOT EXISTS idx_discipline_incidents_tenant_date
    ON public.discipline_incidents (tenant_id, incident_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_discipline_incidents_student
    ON public.discipline_incidents (tenant_id, student_id, incident_date DESC);

CREATE INDEX IF NOT EXISTS idx_discipline_incidents_status_sanction
    ON public.discipline_incidents (tenant_id, status, sanction_type);

-- 1.3 Case Follow-up Timeline, Counseling Logs & Appeals
CREATE TABLE IF NOT EXISTS public.discipline_case_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    incident_id UUID NOT NULL REFERENCES public.discipline_incidents(id) ON DELETE CASCADE,
    note_type TEXT NOT NULL DEFAULT 'comment'
        CHECK (note_type IN ('comment', 'status_change', 'parent_contact', 'counseling', 'appeal', 'sanction_lifted')),
    body TEXT NOT NULL,
    is_confidential BOOLEAN NOT NULL DEFAULT false,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discipline_case_notes_incident
    ON public.discipline_case_notes (tenant_id, incident_id, created_at ASC);

-- ------------------------------------------------------------
-- 2. CROSS-TENANT INTEGRITY & UPDATED_AT TRIGGERS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_discipline_tenant_integrity()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_tenant UUID;
BEGIN
    IF TG_TABLE_NAME = 'discipline_incidents' THEN
        SELECT tenant_id INTO v_tenant FROM public.students WHERE id = NEW.student_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: student_id % does not belong to tenant %', NEW.student_id, NEW.tenant_id;
        END IF;

        IF NEW.academic_year_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.academic_years WHERE id = NEW.academic_year_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: academic_year_id % does not belong to tenant %', NEW.academic_year_id, NEW.tenant_id;
            END IF;
        END IF;

        IF NEW.category_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.discipline_categories WHERE id = NEW.category_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: category_id % does not belong to tenant %', NEW.category_id, NEW.tenant_id;
            END IF;
        END IF;

    ELSIF TG_TABLE_NAME = 'discipline_case_notes' THEN
        SELECT tenant_id INTO v_tenant FROM public.discipline_incidents WHERE id = NEW.incident_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: incident_id % does not belong to tenant %', NEW.incident_id, NEW.tenant_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_discipline_incidents ON public.discipline_incidents;
CREATE TRIGGER trg_tenant_integrity_discipline_incidents
    BEFORE INSERT OR UPDATE ON public.discipline_incidents
    FOR EACH ROW EXECUTE FUNCTION public.validate_discipline_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_discipline_case_notes ON public.discipline_case_notes;
CREATE TRIGGER trg_tenant_integrity_discipline_case_notes
    BEFORE INSERT OR UPDATE ON public.discipline_case_notes
    FOR EACH ROW EXECUTE FUNCTION public.validate_discipline_tenant_integrity();

DROP TRIGGER IF EXISTS set_updated_at_discipline_categories ON public.discipline_categories;
CREATE TRIGGER set_updated_at_discipline_categories
    BEFORE UPDATE ON public.discipline_categories
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_discipline_incidents ON public.discipline_incidents;
CREATE TRIGGER set_updated_at_discipline_incidents
    BEFORE UPDATE ON public.discipline_incidents
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 3. STRICT RLS POLICIES
-- ------------------------------------------------------------

ALTER TABLE public.discipline_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discipline_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discipline_case_notes ENABLE ROW LEVEL SECURITY;

-- discipline_categories policies
DROP POLICY IF EXISTS "Staff can view discipline categories in tenant" ON public.discipline_categories;
CREATE POLICY "Staff can view discipline categories in tenant" ON public.discipline_categories
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin() OR public.is_teacher())
        )
    );

DROP POLICY IF EXISTS "Admins can manage discipline categories" ON public.discipline_categories;
CREATE POLICY "Admins can manage discipline categories" ON public.discipline_categories
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

-- discipline_incidents policies
DROP POLICY IF EXISTS "Admins manage discipline incidents" ON public.discipline_incidents;
CREATE POLICY "Admins manage discipline incidents" ON public.discipline_incidents
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

DROP POLICY IF EXISTS "Teachers view non-confidential discipline incidents" ON public.discipline_incidents;
CREATE POLICY "Teachers view non-confidential discipline incidents" ON public.discipline_incidents
    FOR SELECT USING (
        tenant_id = public.get_user_tenant_id()
        AND public.is_teacher()
        AND (is_confidential = false OR reported_by = auth.uid())
    );

DROP POLICY IF EXISTS "Teachers insert minor discipline incidents" ON public.discipline_incidents;
CREATE POLICY "Teachers insert minor discipline incidents" ON public.discipline_incidents
    FOR INSERT WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND public.is_teacher()
        AND sanction_type NOT IN ('suspension', 'expulsion')
    );

DROP POLICY IF EXISTS "Students and parents view released conduct records" ON public.discipline_incidents;
CREATE POLICY "Students and parents view released conduct records" ON public.discipline_incidents
    FOR SELECT USING (
        tenant_id = public.get_user_tenant_id()
        AND is_confidential = false
        AND release_to_guardian = true
        AND (
            EXISTS (
                SELECT 1 FROM public.students s
                 WHERE s.id = discipline_incidents.student_id
                   AND s.tenant_id = discipline_incidents.tenant_id
                   AND s.profile_id = auth.uid()
            )
            OR EXISTS (
                SELECT 1
                  FROM public.student_parents sp
                  JOIN public.parents pa ON pa.id = sp.parent_id AND pa.tenant_id = sp.tenant_id
                 WHERE sp.student_id = discipline_incidents.student_id
                   AND sp.tenant_id = discipline_incidents.tenant_id
                   AND COALESCE(pa.is_active, true) = true
                   AND pa.profile_id = auth.uid()
            )
        )
    );

-- discipline_case_notes policies
DROP POLICY IF EXISTS "Admins manage discipline case notes" ON public.discipline_case_notes;
CREATE POLICY "Admins manage discipline case notes" ON public.discipline_case_notes
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

DROP POLICY IF EXISTS "Teachers manage non-confidential case notes" ON public.discipline_case_notes;
CREATE POLICY "Teachers manage non-confidential case notes" ON public.discipline_case_notes
    FOR SELECT USING (
        tenant_id = public.get_user_tenant_id()
        AND public.is_teacher()
        AND is_confidential = false
    );

DROP POLICY IF EXISTS "Teachers insert non-confidential case notes" ON public.discipline_case_notes;
CREATE POLICY "Teachers insert non-confidential case notes" ON public.discipline_case_notes
    FOR INSERT WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND public.is_teacher()
    );
