-- ============================================================
-- Migration 071: Subject Groups Normalization
-- Adds a first-class normalized `public.subject_groups` table,
-- links `public.stream_subject_rules.subject_group_id`, adds
-- lookup indexes on `public.subject_selection_rules`, and
-- backfills existing stream rules safely & idempotently.
-- ============================================================

-- Ensure enum exists if migration is applied in an isolated environment
DO $$ BEGIN
  CREATE TYPE public.stream_rule_type AS ENUM ('core', 'elective');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- 1. SUBJECT GROUPS TABLE
-- ============================================================

CREATE TABLE IF NOT EXISTS public.subject_groups (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  stream_id         UUID REFERENCES public.curriculum_streams(id) ON DELETE CASCADE,
  academic_year_id  UUID REFERENCES public.academic_years(id) ON DELETE CASCADE,
  grade_level       TEXT,
  name              TEXT NOT NULL,
  code              TEXT,
  description       TEXT,
  rule_type         public.stream_rule_type NOT NULL DEFAULT 'elective',
  min_selections    INTEGER NOT NULL DEFAULT 1 CHECK (min_selections >= 0),
  max_selections    INTEGER NOT NULL DEFAULT 1 CHECK (max_selections >= min_selections),
  sort_order        INTEGER NOT NULL DEFAULT 0,
  is_active         BOOLEAN NOT NULL DEFAULT true,
  created_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One unique group name (case-insensitive) per tenant + stream + academic year
CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_groups_scope_name
  ON public.subject_groups (
    tenant_id,
    COALESCE(stream_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(academic_year_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(name)
  );

CREATE INDEX IF NOT EXISTS idx_subject_groups_tenant
  ON public.subject_groups(tenant_id);
CREATE INDEX IF NOT EXISTS idx_subject_groups_stream
  ON public.subject_groups(stream_id);
CREATE INDEX IF NOT EXISTS idx_subject_groups_academic_year
  ON public.subject_groups(academic_year_id);
CREATE INDEX IF NOT EXISTS idx_subject_groups_active
  ON public.subject_groups(tenant_id, is_active);

-- ============================================================
-- 2. UPDATED_AT TRIGGER
-- ============================================================

DROP TRIGGER IF EXISTS set_updated_at_subject_groups ON public.subject_groups;
CREATE TRIGGER set_updated_at_subject_groups
  BEFORE UPDATE ON public.subject_groups
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- 3. LINK stream_subject_rules -> subject_groups
-- ============================================================

ALTER TABLE public.stream_subject_rules
  ADD COLUMN IF NOT EXISTS subject_group_id UUID REFERENCES public.subject_groups(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_ssr_subject_group
  ON public.stream_subject_rules(subject_group_id);

-- ============================================================
-- 4. INDEXES ON subject_selection_rules
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_selection_rules_tenant
  ON public.subject_selection_rules(tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_selection_rules_stream
  ON public.subject_selection_rules(stream_id);
CREATE INDEX IF NOT EXISTS idx_selection_rules_subject
  ON public.subject_selection_rules(subject_id);
CREATE INDEX IF NOT EXISTS idx_selection_rules_target_subject
  ON public.subject_selection_rules(target_subject_id);

-- ============================================================
-- 5. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.subject_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admins manage subject_groups" ON public.subject_groups;
CREATE POLICY "Super admins manage subject_groups"
  ON public.subject_groups FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Tenant users view subject_groups" ON public.subject_groups;
CREATE POLICY "Tenant users view subject_groups"
  ON public.subject_groups FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id());

DROP POLICY IF EXISTS "School admins manage subject_groups" ON public.subject_groups;
CREATE POLICY "School admins manage subject_groups"
  ON public.subject_groups FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND public.is_school_admin())
  WITH CHECK (tenant_id = public.get_user_tenant_id() AND public.is_school_admin());

-- ============================================================
-- 6. BACKFILL FROM EXISTING stream_subject_rules
-- ============================================================

INSERT INTO public.subject_groups (
  tenant_id,
  stream_id,
  academic_year_id,
  name,
  rule_type,
  min_selections,
  max_selections,
  sort_order,
  is_active
)
SELECT
  ssr.tenant_id,
  ssr.stream_id,
  ssr.academic_year_id,
  CASE
    WHEN lower(ssr.rule_type::text) = 'core' THEN 'Core Subjects'
    ELSE COALESCE(NULLIF(trim(ssr.elective_group), ''), 'Group A')
  END AS name,
  CASE
    WHEN lower(ssr.rule_type::text) = 'core' THEN 'core'::public.stream_rule_type
    ELSE 'elective'::public.stream_rule_type
  END AS rule_type,
  GREATEST(LEAST(GREATEST(MIN(ssr.min_selections), 0), MAX(ssr.max_selections)), 0)::int AS min_selections,
  GREATEST(MAX(ssr.max_selections), GREATEST(MIN(ssr.min_selections), 0), 0)::int AS max_selections,
  MIN(ssr.sort_order)::int AS sort_order,
  true AS is_active
FROM public.stream_subject_rules ssr
WHERE ssr.is_active = true
  AND lower(ssr.rule_type::text) IN ('core', 'elective')
GROUP BY
  ssr.tenant_id,
  ssr.stream_id,
  ssr.academic_year_id,
  CASE
    WHEN lower(ssr.rule_type::text) = 'core' THEN 'core'::public.stream_rule_type
    ELSE 'elective'::public.stream_rule_type
  END,
  CASE
    WHEN lower(ssr.rule_type::text) = 'core' THEN 'Core Subjects'
    ELSE COALESCE(NULLIF(trim(ssr.elective_group), ''), 'Group A')
  END
ON CONFLICT DO NOTHING;

-- Backfill subject_group_id foreign key on stream_subject_rules
UPDATE public.stream_subject_rules ssr
SET subject_group_id = sg.id
FROM public.subject_groups sg
WHERE ssr.subject_group_id IS NULL
  AND ssr.tenant_id = sg.tenant_id
  AND ssr.stream_id = sg.stream_id
  AND ssr.academic_year_id IS NOT DISTINCT FROM sg.academic_year_id
  AND lower(ssr.rule_type::text) = sg.rule_type::text
  AND lower(
    CASE
      WHEN lower(ssr.rule_type::text) = 'core' THEN 'Core Subjects'
      ELSE COALESCE(NULLIF(trim(ssr.elective_group), ''), 'Group A')
    END
  ) = lower(sg.name);

NOTIFY pgrst, 'reload schema';
