-- ============================================================
-- Migration: 062_academics_config_and_timetable.sql
-- Purpose:
--   Persist the remaining Academic Administration modules (non-destructive, tenant-scoped):
--   1. Extend public.classes with optional tier/division & supervisor fields
--   2. Create assessment_rules (CA/Assignment/Project/Exam weighting rules summing to 100%)
--   3. Create grading_schemes & grading_bands (WAEC 9-point, GPA 4.0, custom scales)
--   4. Create timetable_templates, timetable_rules, timetable_engine_settings,
--      timetables, and timetable_entries (master weekly scheduling engine)
--   5. Add cross-tenant FK integrity triggers & updated_at triggers
--   6. Enable strict RLS using existing helpers (is_super_admin, get_user_tenant_id,
--      is_school_admin, is_org_admin, is_teacher)
--   7. Seed no new permission keys (reuses canonical permissions)
-- ============================================================

-- ------------------------------------------------------------
-- 1. EXTEND public.classes NON-DESTRUCTIVELY
-- ------------------------------------------------------------

ALTER TABLE public.classes
    ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'Senior Secondary';

ALTER TABLE public.classes
    ADD COLUMN IF NOT EXISTS supervisor_teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL;

ALTER TABLE public.classes
    ADD COLUMN IF NOT EXISTS supervisor_name TEXT;

CREATE INDEX IF NOT EXISTS idx_classes_tenant_sort
    ON public.classes (tenant_id, sort_order, name);

-- ------------------------------------------------------------
-- 2. ASSESSMENT WEIGHTING RULES
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.assessment_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    description TEXT,
    assignments_weight INTEGER NOT NULL DEFAULT 0 CHECK (assignments_weight BETWEEN 0 AND 100),
    project_weight INTEGER NOT NULL DEFAULT 0 CHECK (project_weight BETWEEN 0 AND 100),
    ca_weight INTEGER NOT NULL DEFAULT 40 CHECK (ca_weight BETWEEN 0 AND 100),
    final_exam_weight INTEGER NOT NULL DEFAULT 60 CHECK (final_exam_weight BETWEEN 0 AND 100),
    pass_mark INTEGER NOT NULL DEFAULT 50 CHECK (pass_mark BETWEEN 0 AND 100),
    applicable_class_levels TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    is_default BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_assessment_rule_name UNIQUE (tenant_id, name),
    CONSTRAINT chk_assessment_rule_total CHECK (
        assignments_weight + project_weight + ca_weight + final_exam_weight = 100
    )
);

CREATE INDEX IF NOT EXISTS idx_assessment_rules_tenant
    ON public.assessment_rules (tenant_id, is_active, is_default DESC, name);

-- ------------------------------------------------------------
-- 3. GRADING SCHEMES & GRADE BANDS
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.grading_schemes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    scale_type TEXT NOT NULL DEFAULT 'waec_9'
        CHECK (scale_type IN ('waec_9', 'gpa_4', 'gpa_5', 'percentage', 'custom')),
    description TEXT,
    is_default BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_grading_scheme_name UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_grading_schemes_tenant
    ON public.grading_schemes (tenant_id, is_active, is_default DESC, name);

CREATE TABLE IF NOT EXISTS public.grading_bands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    scheme_id UUID NOT NULL REFERENCES public.grading_schemes(id) ON DELETE CASCADE,
    letter TEXT NOT NULL,
    min_score NUMERIC(5,2) NOT NULL CHECK (min_score >= 0 AND min_score <= 100),
    max_score NUMERIC(5,2) NOT NULL CHECK (max_score >= 0 AND max_score <= 100),
    gpa_points NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (gpa_points >= 0 AND gpa_points <= 10),
    remark TEXT NOT NULL DEFAULT '',
    is_pass BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_grading_band_letter UNIQUE (scheme_id, letter),
    CONSTRAINT chk_grading_band_range CHECK (max_score >= min_score)
);

CREATE INDEX IF NOT EXISTS idx_grading_bands_scheme
    ON public.grading_bands (tenant_id, scheme_id, sort_order, max_score DESC);

-- ------------------------------------------------------------
-- 4. MASTER TIMETABLE TABLES
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.timetable_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    days_per_week INTEGER NOT NULL DEFAULT 5 CHECK (days_per_week BETWEEN 1 AND 7),
    shift TEXT NOT NULL DEFAULT 'full_day'
        CHECK (shift IN ('morning', 'afternoon', 'full_day')),
    start_time TEXT NOT NULL DEFAULT '07:30',
    slots JSONB NOT NULL DEFAULT '[]'::JSONB,
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_timetable_template_name UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_timetable_templates_tenant
    ON public.timetable_templates (tenant_id, is_default DESC, name);

CREATE TABLE IF NOT EXISTS public.timetable_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    rule_type TEXT NOT NULL DEFAULT 'other'
        CHECK (rule_type IN ('teacher_availability', 'room_capacity', 'subject_consecutive', 'double_period', 'other')),
    priority INTEGER NOT NULL DEFAULT 1 CHECK (priority >= 1),
    is_active BOOLEAN NOT NULL DEFAULT true,
    description TEXT,
    config JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_timetable_rule_name UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_timetable_rules_tenant
    ON public.timetable_rules (tenant_id, priority ASC, name);

CREATE TABLE IF NOT EXISTS public.timetable_engine_settings (
    tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
    strictness TEXT NOT NULL DEFAULT 'balanced'
        CHECK (strictness IN ('relaxed', 'balanced', 'strict')),
    prioritize_teacher_availability BOOLEAN NOT NULL DEFAULT true,
    prioritize_room_capacity BOOLEAN NOT NULL DEFAULT true,
    allow_consecutive_subjects BOOLEAN NOT NULL DEFAULT false,
    optimization_goal TEXT NOT NULL DEFAULT 'balance'
        CHECK (optimization_goal IN ('balance', 'compact', 'spread')),
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.timetables (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
    academic_year_label TEXT NOT NULL DEFAULT '',
    term_id UUID REFERENCES public.terms(id) ON DELETE SET NULL,
    template_id UUID REFERENCES public.timetable_templates(id) ON DELETE SET NULL,
    template_name TEXT,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),
    settings JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timetables_tenant_status
    ON public.timetables (tenant_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.timetable_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    timetable_id UUID NOT NULL REFERENCES public.timetables(id) ON DELETE CASCADE,
    slot_key TEXT NOT NULL,
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    class_section_id UUID REFERENCES public.sections(id) ON DELETE SET NULL,
    class_name TEXT NOT NULL,
    teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
    teacher_name TEXT NOT NULL,
    subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
    subject_name TEXT NOT NULL,
    room_name TEXT NOT NULL DEFAULT '',
    color_class TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timetable_entries_timetable
    ON public.timetable_entries (tenant_id, timetable_id, day_of_week, slot_key);

CREATE INDEX IF NOT EXISTS idx_timetable_entries_teacher
    ON public.timetable_entries (tenant_id, teacher_id, day_of_week, slot_key)
    WHERE teacher_id IS NOT NULL;

-- ------------------------------------------------------------
-- 5. CROSS-TENANT INTEGRITY & UPDATED_AT TRIGGERS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_academics_config_tenant_integrity()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
    v_tenant UUID;
BEGIN
    IF TG_TABLE_NAME = 'classes' THEN
        IF NEW.supervisor_teacher_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.teachers WHERE id = NEW.supervisor_teacher_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: supervisor_teacher_id % does not belong to tenant %', NEW.supervisor_teacher_id, NEW.tenant_id;
            END IF;
        END IF;

    ELSIF TG_TABLE_NAME = 'assessment_rules' THEN
        IF NEW.academic_year_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.academic_years WHERE id = NEW.academic_year_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: academic_year_id % does not belong to tenant %', NEW.academic_year_id, NEW.tenant_id;
            END IF;
        END IF;

    ELSIF TG_TABLE_NAME = 'grading_bands' THEN
        SELECT tenant_id INTO v_tenant FROM public.grading_schemes WHERE id = NEW.scheme_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: scheme_id % does not belong to tenant %', NEW.scheme_id, NEW.tenant_id;
        END IF;

    ELSIF TG_TABLE_NAME = 'timetables' THEN
        IF NEW.academic_year_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.academic_years WHERE id = NEW.academic_year_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: academic_year_id % does not belong to tenant %', NEW.academic_year_id, NEW.tenant_id;
            END IF;
        END IF;
        IF NEW.term_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.terms WHERE id = NEW.term_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: term_id % does not belong to tenant %', NEW.term_id, NEW.tenant_id;
            END IF;
        END IF;
        IF NEW.template_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.timetable_templates WHERE id = NEW.template_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: template_id % does not belong to tenant %', NEW.template_id, NEW.tenant_id;
            END IF;
        END IF;

    ELSIF TG_TABLE_NAME = 'timetable_entries' THEN
        SELECT tenant_id INTO v_tenant FROM public.timetables WHERE id = NEW.timetable_id;
        IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
            RAISE EXCEPTION 'Cross-tenant violation: timetable_id % does not belong to tenant %', NEW.timetable_id, NEW.tenant_id;
        END IF;
        IF NEW.class_section_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.sections WHERE id = NEW.class_section_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: class_section_id % does not belong to tenant %', NEW.class_section_id, NEW.tenant_id;
            END IF;
        END IF;
        IF NEW.teacher_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.teachers WHERE id = NEW.teacher_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: teacher_id % does not belong to tenant %', NEW.teacher_id, NEW.tenant_id;
            END IF;
        END IF;
        IF NEW.subject_id IS NOT NULL THEN
            SELECT tenant_id INTO v_tenant FROM public.subjects WHERE id = NEW.subject_id;
            IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
                RAISE EXCEPTION 'Cross-tenant violation: subject_id % does not belong to tenant %', NEW.subject_id, NEW.tenant_id;
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_classes_supervisor ON public.classes;
CREATE TRIGGER trg_tenant_integrity_classes_supervisor
    BEFORE INSERT OR UPDATE ON public.classes
    FOR EACH ROW EXECUTE FUNCTION public.validate_academics_config_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_assessment_rules ON public.assessment_rules;
CREATE TRIGGER trg_tenant_integrity_assessment_rules
    BEFORE INSERT OR UPDATE ON public.assessment_rules
    FOR EACH ROW EXECUTE FUNCTION public.validate_academics_config_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_grading_bands ON public.grading_bands;
CREATE TRIGGER trg_tenant_integrity_grading_bands
    BEFORE INSERT OR UPDATE ON public.grading_bands
    FOR EACH ROW EXECUTE FUNCTION public.validate_academics_config_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_timetables ON public.timetables;
CREATE TRIGGER trg_tenant_integrity_timetables
    BEFORE INSERT OR UPDATE ON public.timetables
    FOR EACH ROW EXECUTE FUNCTION public.validate_academics_config_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_timetable_entries ON public.timetable_entries;
CREATE TRIGGER trg_tenant_integrity_timetable_entries
    BEFORE INSERT OR UPDATE ON public.timetable_entries
    FOR EACH ROW EXECUTE FUNCTION public.validate_academics_config_tenant_integrity();

DROP TRIGGER IF EXISTS set_updated_at_assessment_rules ON public.assessment_rules;
CREATE TRIGGER set_updated_at_assessment_rules
    BEFORE UPDATE ON public.assessment_rules
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_grading_schemes ON public.grading_schemes;
CREATE TRIGGER set_updated_at_grading_schemes
    BEFORE UPDATE ON public.grading_schemes
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_grading_bands ON public.grading_bands;
CREATE TRIGGER set_updated_at_grading_bands
    BEFORE UPDATE ON public.grading_bands
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_timetable_templates ON public.timetable_templates;
CREATE TRIGGER set_updated_at_timetable_templates
    BEFORE UPDATE ON public.timetable_templates
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_timetable_rules ON public.timetable_rules;
CREATE TRIGGER set_updated_at_timetable_rules
    BEFORE UPDATE ON public.timetable_rules
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_timetable_engine_settings ON public.timetable_engine_settings;
CREATE TRIGGER set_updated_at_timetable_engine_settings
    BEFORE UPDATE ON public.timetable_engine_settings
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_timetables ON public.timetables;
CREATE TRIGGER set_updated_at_timetables
    BEFORE UPDATE ON public.timetables
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_timetable_entries ON public.timetable_entries;
CREATE TRIGGER set_updated_at_timetable_entries
    BEFORE UPDATE ON public.timetable_entries
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 6. STRICT RLS POLICIES
-- ------------------------------------------------------------

ALTER TABLE public.assessment_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_schemes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_bands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_engine_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_entries ENABLE ROW LEVEL SECURITY;

-- assessment_rules
DROP POLICY IF EXISTS "Staff can view assessment rules in tenant" ON public.assessment_rules;
CREATE POLICY "Staff can view assessment rules in tenant" ON public.assessment_rules
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin() OR public.is_teacher())
        )
    );

DROP POLICY IF EXISTS "Admins manage assessment rules" ON public.assessment_rules;
CREATE POLICY "Admins manage assessment rules" ON public.assessment_rules
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

-- grading_schemes
DROP POLICY IF EXISTS "Staff can view grading schemes in tenant" ON public.grading_schemes;
CREATE POLICY "Staff can view grading schemes in tenant" ON public.grading_schemes
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin() OR public.is_teacher())
        )
    );

DROP POLICY IF EXISTS "Admins manage grading schemes" ON public.grading_schemes;
CREATE POLICY "Admins manage grading schemes" ON public.grading_schemes
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

-- grading_bands
DROP POLICY IF EXISTS "Staff can view grading bands in tenant" ON public.grading_bands;
CREATE POLICY "Staff can view grading bands in tenant" ON public.grading_bands
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin() OR public.is_teacher())
        )
    );

DROP POLICY IF EXISTS "Admins manage grading bands" ON public.grading_bands;
CREATE POLICY "Admins manage grading bands" ON public.grading_bands
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

-- timetable_templates
DROP POLICY IF EXISTS "Staff can view timetable templates in tenant" ON public.timetable_templates;
CREATE POLICY "Staff can view timetable templates in tenant" ON public.timetable_templates
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin() OR public.is_teacher())
        )
    );

DROP POLICY IF EXISTS "Admins manage timetable templates" ON public.timetable_templates;
CREATE POLICY "Admins manage timetable templates" ON public.timetable_templates
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

-- timetable_rules
DROP POLICY IF EXISTS "Staff can view timetable rules in tenant" ON public.timetable_rules;
CREATE POLICY "Staff can view timetable rules in tenant" ON public.timetable_rules
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin() OR public.is_teacher())
        )
    );

DROP POLICY IF EXISTS "Admins manage timetable rules" ON public.timetable_rules;
CREATE POLICY "Admins manage timetable rules" ON public.timetable_rules
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

-- timetable_engine_settings
DROP POLICY IF EXISTS "Staff can view timetable engine settings" ON public.timetable_engine_settings;
CREATE POLICY "Staff can view timetable engine settings" ON public.timetable_engine_settings
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (public.is_school_admin() OR public.is_org_admin() OR public.is_teacher())
        )
    );

DROP POLICY IF EXISTS "Admins manage timetable engine settings" ON public.timetable_engine_settings;
CREATE POLICY "Admins manage timetable engine settings" ON public.timetable_engine_settings
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

-- timetables
DROP POLICY IF EXISTS "Tenant members can view published timetables" ON public.timetables;
CREATE POLICY "Tenant members can view published timetables" ON public.timetables
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (
                public.is_school_admin()
                OR public.is_org_admin()
                OR public.is_teacher()
                OR status = 'published'
            )
        )
    );

DROP POLICY IF EXISTS "Admins manage timetables" ON public.timetables;
CREATE POLICY "Admins manage timetables" ON public.timetables
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );

-- timetable_entries
DROP POLICY IF EXISTS "Tenant members can view timetable entries" ON public.timetable_entries;
CREATE POLICY "Tenant members can view timetable entries" ON public.timetable_entries
    FOR SELECT USING (
        public.is_super_admin()
        OR (
            tenant_id = public.get_user_tenant_id()
            AND (
                public.is_school_admin()
                OR public.is_org_admin()
                OR public.is_teacher()
                OR EXISTS (
                    SELECT 1 FROM public.timetables t
                    WHERE t.id = timetable_entries.timetable_id
                      AND t.tenant_id = timetable_entries.tenant_id
                      AND t.status = 'published'
                )
            )
        )
    );

DROP POLICY IF EXISTS "Admins manage timetable entries" ON public.timetable_entries;
CREATE POLICY "Admins manage timetable entries" ON public.timetable_entries
    FOR ALL USING (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    )
    WITH CHECK (
        public.is_super_admin()
        OR (tenant_id = public.get_user_tenant_id() AND (public.is_school_admin() OR public.is_org_admin()))
    );
