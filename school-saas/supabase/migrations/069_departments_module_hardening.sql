-- ============================================================
-- Migration: 069_departments_module_hardening.sql
-- Purpose:
--   Harden public.departments for the full Academics & Staff
--   Department module (idempotent, non-destructive):
--   1. Ensure code, parent_id, is_active columns and indexes exist.
--   2. Upgrade enforce_department_tenant_integrity() to also reject
--      multi-hop parent_id hierarchy cycles (A -> B -> A).
--   3. Add tenant-scoped lookup indexes on teachers(department_id) and
--      subjects(department_id) for fast department detail queries.
--   4. Reload PostgREST schema cache.
-- ============================================================

ALTER TABLE public.departments
    ADD COLUMN IF NOT EXISTS code TEXT,
    ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

DO $$ BEGIN
    ALTER TABLE public.departments
        ADD CONSTRAINT chk_departments_no_self_parent
        CHECK (parent_id IS NULL OR parent_id <> id);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_departments_tenant_code
    ON public.departments (tenant_id, UPPER(code))
    WHERE code IS NOT NULL AND BTRIM(code) <> '';

CREATE INDEX IF NOT EXISTS idx_departments_tenant_parent
    ON public.departments (tenant_id, parent_id)
    WHERE parent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_departments_tenant_active
    ON public.departments (tenant_id, is_active, name);

CREATE INDEX IF NOT EXISTS idx_teachers_tenant_department
    ON public.teachers (tenant_id, department_id)
    WHERE department_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_subjects_tenant_department
    ON public.subjects (tenant_id, department_id)
    WHERE department_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.enforce_department_tenant_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_ref_tenant UUID;
    v_cursor UUID;
    v_hops INTEGER := 0;
BEGIN
    IF NEW.parent_id IS NOT NULL THEN
        IF NEW.parent_id = NEW.id THEN
            RAISE EXCEPTION 'Department cannot be its own parent';
        END IF;

        SELECT tenant_id INTO v_ref_tenant
          FROM public.departments
         WHERE id = NEW.parent_id;

        IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
            RAISE EXCEPTION 'departments.parent_id must belong to the same tenant';
        END IF;

        -- Prevent multi-hop cycles (A -> B -> A)
        v_cursor := NEW.parent_id;
        WHILE v_cursor IS NOT NULL AND v_hops < 50 LOOP
            IF v_cursor = NEW.id THEN
                RAISE EXCEPTION 'Department hierarchy cycle detected';
            END IF;
            SELECT parent_id INTO v_cursor
              FROM public.departments
             WHERE id = v_cursor AND tenant_id = NEW.tenant_id;
            v_hops := v_hops + 1;
        END LOOP;
    END IF;

    IF NEW.head_teacher_id IS NOT NULL THEN
        SELECT tenant_id INTO v_ref_tenant
          FROM public.teachers
         WHERE id = NEW.head_teacher_id;

        IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
            RAISE EXCEPTION 'departments.head_teacher_id must belong to the same tenant';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_departments_tenant_integrity ON public.departments;
CREATE TRIGGER trg_departments_tenant_integrity
    BEFORE INSERT OR UPDATE ON public.departments
    FOR EACH ROW EXECUTE FUNCTION public.enforce_department_tenant_integrity();

NOTIFY pgrst, 'reload schema';
