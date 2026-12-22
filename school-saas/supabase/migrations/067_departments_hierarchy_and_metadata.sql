-- ============================================================
-- Migration: 067_departments_hierarchy_and_metadata.sql
-- Purpose:
--   Align public.departments with the Academics > Departments module
--   (non-destructive, idempotent):
--   1. Add optional code (unique per tenant when present), parent_id
--      (self-referencing faculty hierarchy), and is_active flag.
--   2. Backfill deterministic unique codes for existing rows lacking one.
--   3. Prevent self-parenting and enforce same-tenant integrity for
--      parent_id and head_teacher_id via trigger.
--   4. Add tenant-scoped lookup indexes.
-- ============================================================

-- ------------------------------------------------------------
-- 1. EXTEND public.departments (non-destructive)
-- ------------------------------------------------------------

ALTER TABLE public.departments
    ADD COLUMN IF NOT EXISTS code TEXT,
    ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- Backfill unique per-tenant codes for any existing rows with NULL/blank code
WITH ranked AS (
    SELECT
        id,
        tenant_id,
        COALESCE(
            NULLIF(UPPER(REGEXP_REPLACE(LEFT(TRIM(name), 6), '[^A-Za-z0-9]+', '', 'g')), ''),
            'DEPT'
        ) AS base_code,
        ROW_NUMBER() OVER (
            PARTITION BY tenant_id,
                COALESCE(
                    NULLIF(UPPER(REGEXP_REPLACE(LEFT(TRIM(name), 6), '[^A-Za-z0-9]+', '', 'g')), ''),
                    'DEPT'
                )
            ORDER BY created_at ASC, id ASC
        ) AS rn
    FROM public.departments
    WHERE code IS NULL OR BTRIM(code) = ''
),
existing_codes AS (
    SELECT tenant_id, UPPER(code) AS code
    FROM public.departments
    WHERE code IS NOT NULL AND BTRIM(code) <> ''
)
UPDATE public.departments d
SET code = CASE
    WHEN r.rn = 1 AND NOT EXISTS (
        SELECT 1 FROM existing_codes e WHERE e.tenant_id = r.tenant_id AND e.code = r.base_code
    ) THEN r.base_code
    ELSE r.base_code || LPAD(r.rn::TEXT, 3, '0')
END
FROM ranked r
WHERE d.id = r.id;

-- ------------------------------------------------------------
-- 2. CONSTRAINTS & INDEXES
-- ------------------------------------------------------------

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

-- ------------------------------------------------------------
-- 3. CROSS-TENANT INTEGRITY TRIGGER
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_department_tenant_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_ref_tenant UUID;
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

-- ============================================================
-- END OF MIGRATION 067
-- ============================================================
