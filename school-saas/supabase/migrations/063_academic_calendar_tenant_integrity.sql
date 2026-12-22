-- 063_academic_calendar_tenant_integrity.sql
-- Enforce tenant ownership and academic-year/term consistency for calendar references.
-- Additive only: existing rows are validated; inconsistent rows cause migration failure
-- and must be reconciled explicitly rather than silently rewritten.

-- Composite unique keys are required targets for tenant-aware foreign keys.
CREATE UNIQUE INDEX IF NOT EXISTS academic_years_tenant_id_id_uidx
  ON public.academic_years (tenant_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS terms_tenant_id_id_uidx
  ON public.terms (tenant_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS terms_tenant_year_id_id_uidx
  ON public.terms (tenant_id, academic_year_id, id);

CREATE INDEX IF NOT EXISTS idx_terms_tenant_academic_year
  ON public.terms (tenant_id, academic_year_id);

CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant_year
  ON public.academic_calendar_events (tenant_id, academic_year_id);

CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant_term
  ON public.academic_calendar_events (tenant_id, term_id);

CREATE INDEX IF NOT EXISTS idx_calendar_events_tenant_year_term
  ON public.academic_calendar_events (tenant_id, academic_year_id, term_id);

-- A term's tenant must match its academic year's tenant.
ALTER TABLE public.terms
  ADD CONSTRAINT terms_tenant_academic_year_fk
  FOREIGN KEY (tenant_id, academic_year_id)
  REFERENCES public.academic_years (tenant_id, id)
  ON DELETE CASCADE
  NOT VALID;

-- Calendar academic-year references must belong to the event's tenant.
-- Preserve the prior ON DELETE SET NULL behavior for academic_year_id only.
ALTER TABLE public.academic_calendar_events
  ADD CONSTRAINT calendar_events_tenant_academic_year_fk
  FOREIGN KEY (tenant_id, academic_year_id)
  REFERENCES public.academic_years (tenant_id, id)
  ON DELETE SET NULL (academic_year_id)
  NOT VALID;

-- A calendar term must belong to the event's tenant even when no academic
-- year is explicitly selected on the event.
ALTER TABLE public.academic_calendar_events
  ADD CONSTRAINT calendar_events_tenant_term_fk
  FOREIGN KEY (tenant_id, term_id)
  REFERENCES public.terms (tenant_id, id)
  ON DELETE SET NULL (term_id)
  NOT VALID;

-- When both IDs are supplied, the selected term must belong to the selected
-- academic year. MATCH SIMPLE intentionally permits a NULL term or year.
ALTER TABLE public.academic_calendar_events
  ADD CONSTRAINT calendar_events_tenant_year_term_fk
  FOREIGN KEY (tenant_id, academic_year_id, term_id)
  REFERENCES public.terms (tenant_id, academic_year_id, id)
  ON DELETE SET NULL (term_id)
  NOT VALID;

-- Validate existing data. Any pre-existing cross-tenant or mismatched
-- references abort this migration; no rows are changed automatically.
ALTER TABLE public.terms
  VALIDATE CONSTRAINT terms_tenant_academic_year_fk;

ALTER TABLE public.academic_calendar_events
  VALIDATE CONSTRAINT calendar_events_tenant_academic_year_fk;

ALTER TABLE public.academic_calendar_events
  VALIDATE CONSTRAINT calendar_events_tenant_term_fk;

ALTER TABLE public.academic_calendar_events
  VALIDATE CONSTRAINT calendar_events_tenant_year_term_fk;
