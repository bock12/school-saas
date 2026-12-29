-- ============================================================
-- Migration: 075_section_streams.sql
-- Purpose:
--   Native Level -> Stream -> Section support (non-breaking, tenant-scoped):
--   1. Add optional stream_id FK on public.sections -> public.curriculum_streams(id)
--      so streamed classes (e.g. SS 1 -> Science / Art / Commercial -> free-text arms)
--      share one parent class level while non-streamed classes stay stream_id = NULL.
--   2. Replace UNIQUE (class_id, name) with a stream-aware unique index on
--      (class_id, COALESCE(stream_id, zero-uuid), LOWER(BTRIM(name))) so different
--      streams in the same class level can reuse arm labels (e.g. "1", "A", "Gold").
--   3. Add cross-tenant FK integrity trigger ensuring class_id and stream_id belong
--      to the same tenant as public.sections.
--   4. Reload PostgREST schema cache.
-- ============================================================

-- 1. Add nullable stream_id column to public.sections
ALTER TABLE public.sections
  ADD COLUMN IF NOT EXISTS stream_id UUID REFERENCES public.curriculum_streams(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sections_tenant_stream
  ON public.sections (tenant_id, stream_id)
  WHERE stream_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sections_class_stream
  ON public.sections (class_id, stream_id);

-- 2. Replace flat UNIQUE (class_id, name) with stream-aware case-insensitive unique index
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  -- Find any single-table UNIQUE constraint strictly covering (class_id, name) on public.sections
  FOR v_conname IN
    SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class rel ON rel.oid = c.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE nsp.nspname = 'public'
       AND rel.relname = 'sections'
       AND c.contype = 'u'
       AND (
         SELECT ARRAY_AGG(a.attname::text ORDER BY a.attname::text)
           FROM unnest(c.conkey) AS k(attnum)
           JOIN pg_attribute a ON a.attrelid = rel.oid AND a.attnum = k.attnum
       ) = ARRAY['class_id', 'name']
  LOOP
    EXECUTE format('ALTER TABLE public.sections DROP CONSTRAINT %I', v_conname);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sections_class_stream_name
  ON public.sections (
    class_id,
    COALESCE(stream_id, '00000000-0000-0000-0000-000000000000'::uuid),
    LOWER(BTRIM(name))
  );

-- 3. Cross-tenant integrity trigger for sections (class_id + optional stream_id)
CREATE OR REPLACE FUNCTION public.validate_section_stream_tenant_integrity()
RETURNS TRIGGER LANGUAGE plpgsql AS $func$
DECLARE
  v_tenant UUID;
BEGIN
  SELECT tenant_id INTO v_tenant
    FROM public.classes
   WHERE id = NEW.class_id;
  IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'Cross-tenant violation: class_id % does not belong to tenant %', NEW.class_id, NEW.tenant_id;
  END IF;

  IF NEW.stream_id IS NOT NULL THEN
    SELECT tenant_id INTO v_tenant
      FROM public.curriculum_streams
     WHERE id = NEW.stream_id;
    IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
      RAISE EXCEPTION 'Cross-tenant violation: stream_id % does not belong to tenant %', NEW.stream_id, NEW.tenant_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS trg_tenant_integrity_sections ON public.sections;
CREATE TRIGGER trg_tenant_integrity_sections
  BEFORE INSERT OR UPDATE OF tenant_id, class_id, stream_id ON public.sections
  FOR EACH ROW EXECUTE FUNCTION public.validate_section_stream_tenant_integrity();

-- 4. Notify PostgREST to reload schema cache
NOTIFY pgrst, 'reload schema';
