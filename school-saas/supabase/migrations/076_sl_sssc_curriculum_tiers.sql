-- =============================================================================
-- Migration 076: Sierra Leone MBSSE SSSC Curriculum Tiers & Choice Template Mode
-- Additive, non-breaking schema extension supporting:
--   1. Per-tenant SSS curriculum mode ('flexible' default | 'sl_mbsse_sssc')
--   2. Three-tier stream subject classification ('core' | 'applied' | 'everyday')
--      on stream_subject_rules (while keeping rule_type enum backward-compatible)
--   3. Extended subject_offerings.requirement_type values ('applied' | 'everyday')
--   4. Mode-aware auto_create_core_enrollments() trigger that skips blanket
--      auto-enrollment of all stream Core subjects when in 'sl_mbsse_sssc' mode
--      (students choose 3-4 Core via the Choice Template instead).
-- =============================================================================

-- 1. Tenant-level SSS curriculum mode (existing schools stay on 'flexible')
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS sss_curriculum_mode TEXT NOT NULL DEFAULT 'flexible';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.tenants'::regclass
       AND conname = 'chk_tenants_sss_curriculum_mode'
  ) THEN
    ALTER TABLE public.tenants
      ADD CONSTRAINT chk_tenants_sss_curriculum_mode
      CHECK (sss_curriculum_mode IN ('flexible', 'sl_mbsse_sssc'));
  END IF;
END $$;

-- 2. Stream subject tier ('core' | 'applied' | 'everyday'), keeping rule_type enum unchanged
ALTER TABLE public.stream_subject_rules
  ADD COLUMN IF NOT EXISTS subject_tier TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conrelid = 'public.stream_subject_rules'::regclass
       AND conname = 'chk_stream_subject_rules_subject_tier'
  ) THEN
    ALTER TABLE public.stream_subject_rules
      ADD CONSTRAINT chk_stream_subject_rules_subject_tier
      CHECK (subject_tier IS NULL OR subject_tier IN ('core', 'applied', 'everyday'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_stream_subject_rules_tenant_stream_tier
  ON public.stream_subject_rules (tenant_id, stream_id, subject_tier)
  WHERE is_active = true;

-- 3. Extend subject_offerings.requirement_type CHECK constraint to allow 'applied' & 'everyday'
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid
       AND a.attnum = ANY (c.conkey)
     WHERE c.conrelid = 'public.subject_offerings'::regclass
       AND c.contype = 'c'
       AND a.attname = 'requirement_type'
  LOOP
    EXECUTE format('ALTER TABLE public.subject_offerings DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;

  ALTER TABLE public.subject_offerings
    ADD CONSTRAINT chk_subject_offerings_requirement_type
    CHECK (requirement_type IN ('core', 'elective', 'optional', 'applied', 'everyday'));
END $$;

-- 4. Update auto_create_core_enrollments() trigger to respect tenants.sss_curriculum_mode
--    - 'flexible': unchanged legacy behavior (auto-enroll all core subjects in stream)
--    - 'sl_mbsse_sssc': skip blanket auto-enrollment because students choose 3-4 Core subjects
CREATE OR REPLACE FUNCTION public.auto_create_core_enrollments()
RETURNS TRIGGER AS $$
DECLARE
  rule RECORD;
  offering RECORD;
  v_mode TEXT := 'flexible';
BEGIN
  -- Only run on INSERT or when stream changes on UPDATE
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.stream_id IS DISTINCT FROM OLD.stream_id) THEN

    -- If stream changed on update, deactivate old core enrollments
    IF TG_OP = 'UPDATE' AND OLD.stream_id IS NOT NULL THEN
      UPDATE public.student_subject_enrollments sse
      SET status = 'dropped', dropped_at = NOW()
      WHERE sse.student_id = NEW.student_id
        AND sse.enrollment_type = 'stream_core'
        AND sse.stream_assignment_id = NEW.id
        AND sse.status = 'active';
    END IF;

    -- Read tenant curriculum mode; default safely to 'flexible'
    SELECT COALESCE(t.sss_curriculum_mode, 'flexible')
      INTO v_mode
      FROM public.tenants t
     WHERE t.id = NEW.tenant_id
     LIMIT 1;

    -- Under the official MBSSE SSSC Choice Template, students select 3-4 Core subjects
    -- from their specialist stream rather than being auto-enrolled in all 4-8 Core subjects.
    IF v_mode = 'sl_mbsse_sssc' THEN
      RETURN NEW;
    END IF;

    -- Flexible / legacy mode: auto-enroll all active core subjects in the new stream
    FOR rule IN
      SELECT ssr.*
      FROM public.stream_subject_rules ssr
      WHERE ssr.stream_id = NEW.stream_id
        AND ssr.rule_type = 'core'
        AND ssr.is_active = true
        AND (ssr.academic_year_id IS NULL OR ssr.academic_year_id = NEW.academic_year_id)
    LOOP
      SELECT so.id INTO offering
      FROM public.subject_offerings so
      WHERE so.subject_id = rule.subject_id
        AND so.academic_year_id = NEW.academic_year_id
        AND so.tenant_id = NEW.tenant_id
        AND (NEW.section_id IS NULL OR so.section_id = NEW.section_id)
        AND so.status = 'active'
      LIMIT 1;

      IF offering.id IS NOT NULL THEN
        INSERT INTO public.student_subject_enrollments (
          tenant_id, student_id, offering_id,
          status, enrollment_type, approval_status,
          stream_assignment_id, enrolled_at
        ) VALUES (
          NEW.tenant_id, NEW.student_id, offering.id,
          'active', 'stream_core', 'approved',
          NEW.id, NOW()
        )
        ON CONFLICT (student_id, offering_id) DO NOTHING;
      END IF;
    END LOOP;

  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_auto_core_enrollments ON public.student_stream_assignments;
CREATE TRIGGER trg_auto_core_enrollments
  AFTER INSERT OR UPDATE OF stream_id ON public.student_stream_assignments
  FOR EACH ROW EXECUTE FUNCTION public.auto_create_core_enrollments();

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
