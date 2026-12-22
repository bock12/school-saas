-- ============================================================
-- Migration: 066_assessment_scheme_versioning_and_cass_mapping.sql
-- Purpose:
--   1. Extend public.assessment_rules with term-awareness (term_id),
--      subject scoping (applicable_subject_names), and controlled
--      versioning (version, parent_rule_id, is_locked, locked_at)
--      so modifying a scheme after marks exist creates a new revision
--      instead of silently rewriting historical results.
--   2. Create public.cass_component_mappings to store explicit, validated
--      mappings from a school's internal assessment components to official
--      CASS export slots (CA1, CA2, CA3, EXAM) — keeping internal grading
--      decoupled from external reporting formats.
--   3. Enforce cross-tenant FK integrity triggers, updated_at triggers,
--      and strict RLS policies.
-- ============================================================

-- ------------------------------------------------------------
-- 1. EXTEND public.assessment_rules (non-destructive)
-- ------------------------------------------------------------

ALTER TABLE public.assessment_rules
    ADD COLUMN IF NOT EXISTS term_id UUID REFERENCES public.terms(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS applicable_subject_names TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS parent_rule_id UUID REFERENCES public.assessment_rules(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ;

DO $$ BEGIN
    ALTER TABLE public.assessment_rules
        ADD CONSTRAINT chk_assessment_rules_version_positive
        CHECK (version >= 1);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_assessment_rules_scope
    ON public.assessment_rules (tenant_id, is_active, academic_year_id, term_id, is_default DESC);

CREATE INDEX IF NOT EXISTS idx_assessment_rules_parent
    ON public.assessment_rules (parent_rule_id)
    WHERE parent_rule_id IS NOT NULL;

-- ------------------------------------------------------------
-- 2. EXPLICIT CASS COMPONENT MAPPINGS (separate from internal scheme)
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cass_component_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    rule_id UUID NOT NULL REFERENCES public.assessment_rules(id) ON DELETE CASCADE,
    target_slot TEXT NOT NULL
        CHECK (target_slot IN ('CA1', 'CA2', 'CA3', 'EXAM')),
    source_component_codes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    target_max_score NUMERIC(5,2) NOT NULL
        CHECK (target_max_score > 0 AND target_max_score <= 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_cass_mapping_rule_slot UNIQUE (rule_id, target_slot)
);

CREATE INDEX IF NOT EXISTS idx_cass_mappings_tenant_rule
    ON public.cass_component_mappings (tenant_id, rule_id);

-- ------------------------------------------------------------
-- 3. CROSS-TENANT INTEGRITY & UPDATED_AT TRIGGERS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_assessment_scheme_tenant_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_ref_tenant UUID;
BEGIN
    IF TG_TABLE_NAME = 'assessment_rules' THEN
        IF NEW.academic_year_id IS NOT NULL THEN
            SELECT tenant_id INTO v_ref_tenant
              FROM public.academic_years
             WHERE id = NEW.academic_year_id;
            IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
                RAISE EXCEPTION 'assessment_rules.academic_year_id must belong to the same tenant';
            END IF;
        END IF;

        IF NEW.term_id IS NOT NULL THEN
            SELECT tenant_id INTO v_ref_tenant
              FROM public.terms
             WHERE id = NEW.term_id;
            IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
                RAISE EXCEPTION 'assessment_rules.term_id must belong to the same tenant';
            END IF;
        END IF;

        IF NEW.parent_rule_id IS NOT NULL THEN
            SELECT tenant_id INTO v_ref_tenant
              FROM public.assessment_rules
             WHERE id = NEW.parent_rule_id;
            IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
                RAISE EXCEPTION 'assessment_rules.parent_rule_id must belong to the same tenant';
            END IF;
        END IF;
    ELSIF TG_TABLE_NAME = 'cass_component_mappings' THEN
        SELECT tenant_id INTO v_ref_tenant
          FROM public.assessment_rules
         WHERE id = NEW.rule_id;
        IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
            RAISE EXCEPTION 'cass_component_mappings.rule_id must belong to the same tenant';
        END IF;
    ELSIF TG_TABLE_NAME = 'exam_sessions' THEN
        IF NEW.assessment_rule_id IS NOT NULL THEN
            SELECT tenant_id INTO v_ref_tenant
              FROM public.assessment_rules
             WHERE id = NEW.assessment_rule_id;
            IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
                RAISE EXCEPTION 'exam_sessions.assessment_rule_id must belong to the same tenant';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_scheme_tenant_integrity_rules ON public.assessment_rules;
CREATE TRIGGER trg_scheme_tenant_integrity_rules
    BEFORE INSERT OR UPDATE ON public.assessment_rules
    FOR EACH ROW EXECUTE FUNCTION public.enforce_assessment_scheme_tenant_integrity();

DROP TRIGGER IF EXISTS trg_scheme_tenant_integrity_cass_mappings ON public.cass_component_mappings;
CREATE TRIGGER trg_scheme_tenant_integrity_cass_mappings
    BEFORE INSERT OR UPDATE ON public.cass_component_mappings
    FOR EACH ROW EXECUTE FUNCTION public.enforce_assessment_scheme_tenant_integrity();

DROP TRIGGER IF EXISTS trg_scheme_tenant_integrity_exam_sessions ON public.exam_sessions;
CREATE TRIGGER trg_scheme_tenant_integrity_exam_sessions
    BEFORE INSERT OR UPDATE ON public.exam_sessions
    FOR EACH ROW EXECUTE FUNCTION public.enforce_assessment_scheme_tenant_integrity();

DROP TRIGGER IF EXISTS set_updated_at_cass_component_mappings ON public.cass_component_mappings;
CREATE TRIGGER set_updated_at_cass_component_mappings
    BEFORE UPDATE ON public.cass_component_mappings
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 4. STRICT TENANT-SCOPED RLS POLICIES
-- ------------------------------------------------------------

ALTER TABLE public.cass_component_mappings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff view cass_component_mappings" ON public.cass_component_mappings;
CREATE POLICY "Staff view cass_component_mappings"
    ON public.cass_component_mappings
    FOR SELECT
    TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (
            public.is_school_admin()
            OR public.is_org_admin()
            OR public.is_super_admin()
            OR public.is_teacher()
        )
    );

DROP POLICY IF EXISTS "Admins manage cass_component_mappings" ON public.cass_component_mappings;
CREATE POLICY "Admins manage cass_component_mappings"
    ON public.cass_component_mappings
    FOR ALL
    TO authenticated
    USING (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    )
    WITH CHECK (
        tenant_id = public.get_user_tenant_id()
        AND (public.is_school_admin() OR public.is_org_admin() OR public.is_super_admin())
    );

-- ============================================================
-- END OF MIGRATION 066
-- ============================================================
