-- ============================================================
-- Migration: 065_customizable_assessment_components.sql
-- Purpose:
--   Enable customizable Continuous Assessment (CA) & exam components
--   per tenant assessment rule while preserving full backward compatibility
--   with historical aggregate exam_marks (ca_score / exam_score / total_score).
--
--   1. Create public.assessment_components (child of public.assessment_rules)
--      so schools can define any mix of CAs, tests, assignments, projects,
--      practicals, and final exams summing to 100%.
--   2. Backfill assessment_components ONLY for existing assessment_rules
--      definitions (faithful to their configured 4-weight percentages).
--   3. Non-destructively extend public.exam_sessions with nullable
--      assessment_rule_id and public.exam_marks with assessment_rule_id
--      and score_mode ('legacy_aggregate' | 'components').
--      Existing historical exam_marks rows remain untouched as
--      'legacy_aggregate' — NO CA1/CA2/CA3 scores are invented.
--   4. Create public.exam_mark_components to store real per-component scores
--      and snapshot label/code/category/max_score/weight for audit-safe
--      reporting and CASS exports.
--   5. Enforce cross-tenant FK integrity triggers, updated_at triggers,
--      and strict RLS policies matching repository helpers.
-- ============================================================

-- ------------------------------------------------------------
-- 1. CUSTOMIZABLE ASSESSMENT COMPONENTS (per assessment_rule)
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.assessment_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    rule_id UUID NOT NULL REFERENCES public.assessment_rules(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    label TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'ca'
        CHECK (category IN ('ca', 'assignment', 'project', 'test', 'practical', 'exam')),
    max_score NUMERIC(6,2) NOT NULL DEFAULT 10
        CHECK (max_score > 0 AND max_score <= 1000),
    weight NUMERIC(5,2) NOT NULL DEFAULT 10
        CHECK (weight >= 0 AND weight <= 100),
    is_exam BOOLEAN NOT NULL DEFAULT false,
    is_required BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_assessment_component_code UNIQUE (rule_id, code),
    CONSTRAINT chk_assessment_component_code_nonempty CHECK (btrim(code) <> ''),
    CONSTRAINT chk_assessment_component_label_nonempty CHECK (btrim(label) <> '')
);

CREATE INDEX IF NOT EXISTS idx_assessment_components_tenant_rule
    ON public.assessment_components (tenant_id, rule_id, sort_order, code);

-- Faithfully seed component rows for any existing assessment_rules that have none yet.
-- Does NOT fabricate any student marks.
WITH unseeded_rules AS (
    SELECT r.id, r.tenant_id, r.assignments_weight, r.project_weight, r.ca_weight, r.final_exam_weight
      FROM public.assessment_rules r
     WHERE NOT EXISTS (
         SELECT 1 FROM public.assessment_components c WHERE c.rule_id = r.id
     )
)
INSERT INTO public.assessment_components (
    tenant_id, rule_id, code, label, category, max_score, weight, is_exam, is_required, sort_order
)
SELECT
    u.tenant_id,
    u.id,
    v.code,
    v.label,
    v.category,
    v.weight,
    v.weight,
    v.is_exam,
    true,
    v.sort_order
FROM unseeded_rules u
CROSS JOIN LATERAL (
    VALUES
        ('ASSIGNMENTS', 'Assignments', 'assignment', u.assignments_weight, false, 10),
        ('PROJECT', 'Project', 'project', u.project_weight, false, 20),
        ('CA', 'Continuous Assessment', 'ca', u.ca_weight, false, 30),
        ('EXAM', 'Final Examination', 'exam', u.final_exam_weight, true, 90)
) AS v(code, label, category, weight, is_exam, sort_order)
WHERE v.weight > 0
ON CONFLICT (rule_id, code) DO NOTHING;

-- ------------------------------------------------------------
-- 2. EXTEND public.exam_sessions & public.exam_marks (non-destructive)
-- ------------------------------------------------------------

ALTER TABLE public.exam_sessions
    ADD COLUMN IF NOT EXISTS assessment_rule_id UUID REFERENCES public.assessment_rules(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_exam_sessions_assessment_rule
    ON public.exam_sessions (assessment_rule_id)
    WHERE assessment_rule_id IS NOT NULL;

ALTER TABLE public.exam_marks
    ADD COLUMN IF NOT EXISTS assessment_rule_id UUID REFERENCES public.assessment_rules(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS score_mode TEXT NOT NULL DEFAULT 'legacy_aggregate';

DO $$ BEGIN
    ALTER TABLE public.exam_marks
        ADD CONSTRAINT chk_exam_marks_score_mode
        CHECK (score_mode IN ('legacy_aggregate', 'components'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_exam_marks_assessment_rule
    ON public.exam_marks (assessment_rule_id)
    WHERE assessment_rule_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_exam_marks_score_mode
    ON public.exam_marks (tenant_id, score_mode);

-- ------------------------------------------------------------
-- 3. PER-COMPONENT STUDENT MARK RECORDS
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.exam_mark_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    exam_mark_id UUID NOT NULL REFERENCES public.exam_marks(id) ON DELETE CASCADE,
    component_id UUID REFERENCES public.assessment_components(id) ON DELETE SET NULL,
    component_code TEXT NOT NULL,
    component_label TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'ca'
        CHECK (category IN ('ca', 'assignment', 'project', 'test', 'practical', 'exam')),
    is_exam BOOLEAN NOT NULL DEFAULT false,
    raw_score NUMERIC(6,2) CHECK (raw_score IS NULL OR raw_score >= 0),
    max_score NUMERIC(6,2) NOT NULL CHECK (max_score > 0 AND max_score <= 1000),
    weight NUMERIC(5,2) NOT NULL CHECK (weight >= 0 AND weight <= 100),
    weighted_score NUMERIC(6,2) GENERATED ALWAYS AS (
        CASE
            WHEN raw_score IS NULL THEN NULL
            ELSE ROUND((raw_score / max_score) * weight, 2)
        END
    ) STORED,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uniq_exam_mark_component_code UNIQUE (exam_mark_id, component_code),
    CONSTRAINT chk_exam_mark_component_score_range CHECK (raw_score IS NULL OR raw_score <= max_score),
    CONSTRAINT chk_exam_mark_component_code_nonempty CHECK (btrim(component_code) <> '')
);

CREATE INDEX IF NOT EXISTS idx_exam_mark_components_tenant_mark
    ON public.exam_mark_components (tenant_id, exam_mark_id, sort_order, component_code);

CREATE INDEX IF NOT EXISTS idx_exam_mark_components_component
    ON public.exam_mark_components (component_id)
    WHERE component_id IS NOT NULL;

-- ------------------------------------------------------------
-- 4. CROSS-TENANT INTEGRITY & UPDATED_AT TRIGGERS
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_assessment_component_tenant_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_parent_tenant UUID;
    v_comp_tenant UUID;
BEGIN
    IF TG_TABLE_NAME = 'assessment_components' THEN
        SELECT tenant_id INTO v_parent_tenant
          FROM public.assessment_rules
         WHERE id = NEW.rule_id;
        IF v_parent_tenant IS NULL OR v_parent_tenant <> NEW.tenant_id THEN
            RAISE EXCEPTION 'assessment_components.rule_id must belong to the same tenant';
        END IF;
    ELSIF TG_TABLE_NAME = 'exam_mark_components' THEN
        SELECT tenant_id INTO v_parent_tenant
          FROM public.exam_marks
         WHERE id = NEW.exam_mark_id;
        IF v_parent_tenant IS NULL OR v_parent_tenant <> NEW.tenant_id THEN
            RAISE EXCEPTION 'exam_mark_components.exam_mark_id must belong to the same tenant';
        END IF;

        IF NEW.component_id IS NOT NULL THEN
            SELECT tenant_id INTO v_comp_tenant
              FROM public.assessment_components
             WHERE id = NEW.component_id;
            IF v_comp_tenant IS NULL OR v_comp_tenant <> NEW.tenant_id THEN
                RAISE EXCEPTION 'exam_mark_components.component_id must belong to the same tenant';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_assessment_components ON public.assessment_components;
CREATE TRIGGER trg_tenant_integrity_assessment_components
    BEFORE INSERT OR UPDATE ON public.assessment_components
    FOR EACH ROW EXECUTE FUNCTION public.enforce_assessment_component_tenant_integrity();

DROP TRIGGER IF EXISTS trg_tenant_integrity_exam_mark_components ON public.exam_mark_components;
CREATE TRIGGER trg_tenant_integrity_exam_mark_components
    BEFORE INSERT OR UPDATE ON public.exam_mark_components
    FOR EACH ROW EXECUTE FUNCTION public.enforce_assessment_component_tenant_integrity();

DROP TRIGGER IF EXISTS set_updated_at_assessment_components ON public.assessment_components;
CREATE TRIGGER set_updated_at_assessment_components
    BEFORE UPDATE ON public.assessment_components
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_exam_mark_components ON public.exam_mark_components;
CREATE TRIGGER set_updated_at_exam_mark_components
    BEFORE UPDATE ON public.exam_mark_components
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------
-- 5. STRICT TENANT-SCOPED RLS POLICIES
-- ------------------------------------------------------------

ALTER TABLE public.assessment_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_mark_components ENABLE ROW LEVEL SECURITY;

-- assessment_components
DROP POLICY IF EXISTS "Staff view assessment_components" ON public.assessment_components;
CREATE POLICY "Staff view assessment_components"
    ON public.assessment_components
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

DROP POLICY IF EXISTS "Admins manage assessment_components" ON public.assessment_components;
CREATE POLICY "Admins manage assessment_components"
    ON public.assessment_components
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

-- exam_mark_components
DROP POLICY IF EXISTS "Staff view exam_mark_components" ON public.exam_mark_components;
CREATE POLICY "Staff view exam_mark_components"
    ON public.exam_mark_components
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

DROP POLICY IF EXISTS "Admins manage exam_mark_components" ON public.exam_mark_components;
CREATE POLICY "Admins manage exam_mark_components"
    ON public.exam_mark_components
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
-- END OF MIGRATION 065
-- ============================================================
