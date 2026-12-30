-- ============================================================
-- Migration: 077_subject_heads_and_department_simplification.sql
-- Purpose:
--   Simplify Departments to:
--     Department (HOD) -> Subjects / Sub-departments (Subject Head) -> Teachers
--   1. Add optional head_teacher_id (Subject Head) to public.subjects.
--   2. Add tenant-scoped lookup index on subjects(tenant_id, head_teacher_id).
--   3. Enforce same-tenant integrity for subjects.head_teacher_id and
--      subjects.department_id via BEFORE INSERT OR UPDATE trigger.
--   4. Reload PostgREST schema cache.
-- ============================================================

ALTER TABLE public.subjects
    ADD COLUMN IF NOT EXISTS head_teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_subjects_tenant_head_teacher
    ON public.subjects (tenant_id, head_teacher_id)
    WHERE head_teacher_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.enforce_subject_tenant_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_ref_tenant UUID;
BEGIN
    IF NEW.head_teacher_id IS NOT NULL THEN
        SELECT tenant_id INTO v_ref_tenant
          FROM public.teachers
         WHERE id = NEW.head_teacher_id;

        IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
            RAISE EXCEPTION 'subjects.head_teacher_id must belong to the same tenant';
        END IF;
    END IF;

    IF NEW.department_id IS NOT NULL THEN
        SELECT tenant_id INTO v_ref_tenant
          FROM public.departments
         WHERE id = NEW.department_id;

        IF v_ref_tenant IS NULL OR v_ref_tenant <> NEW.tenant_id THEN
            RAISE EXCEPTION 'subjects.department_id must belong to the same tenant';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_subjects_tenant_integrity ON public.subjects;
CREATE TRIGGER trg_subjects_tenant_integrity
    BEFORE INSERT OR UPDATE OF tenant_id, department_id, head_teacher_id ON public.subjects
    FOR EACH ROW EXECUTE FUNCTION public.enforce_subject_tenant_integrity();

NOTIFY pgrst, 'reload schema';
