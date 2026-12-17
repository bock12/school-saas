-- ============================================================
-- Migration 050: Job Vacancy & Application System
-- Enables schools to advertise job openings publicly,
-- display on landing page & school pages, and accept online applications
-- ============================================================

-- ============================================================
-- 0. ENUMS
-- ============================================================

DO $$ BEGIN
  CREATE TYPE vacancy_status AS ENUM (
    'draft', 'published', 'closed', 'filled', 'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE vacancy_type AS ENUM (
    'teaching', 'non_teaching', 'leadership', 'support'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE application_status AS ENUM (
    'submitted', 'under_review', 'shortlisted', 'interviewed',
    'offered', 'rejected', 'withdrawn'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- 1. JOB VACANCIES TABLE
-- ============================================================

CREATE TABLE IF NOT EXISTS public.job_vacancies (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  title                 TEXT NOT NULL,
  slug                  TEXT NOT NULL,
  type                  vacancy_type NOT NULL,
  department_id         UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  description           TEXT NOT NULL,
  requirements          TEXT,
  responsibilities      TEXT,
  qualifications        TEXT,
  experience_required   TEXT,
  salary_range_min      NUMERIC(12,2),
  salary_range_max      NUMERIC(12,2),
  salary_period         TEXT, -- 'monthly', 'annually', 'hourly'
  employment_type       TEXT, -- 'full_time', 'part_time', 'contract', 'internship'
  location              TEXT,
  is_remote             BOOLEAN DEFAULT false,
  application_deadline  DATE,
  max_applications      INTEGER,
  status                vacancy_status DEFAULT 'draft',
  featured              BOOLEAN DEFAULT false,       -- Show on system landing page
  show_on_landing       BOOLEAN DEFAULT true,        -- Show on system landing page
  show_on_school_page   BOOLEAN DEFAULT true,        -- Show on school's public page
  meta_title            TEXT,
  meta_description      TEXT,
  published_at          TIMESTAMPTZ,
  published_by          UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at             TIMESTAMPTZ,
  closed_by             UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by            UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, slug)
);

-- ============================================================
-- 2. JOB APPLICATIONS TABLE
-- ============================================================

CREATE TABLE IF NOT EXISTS public.job_applications (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  vacancy_id            UUID NOT NULL REFERENCES public.job_vacancies(id) ON DELETE CASCADE,
  first_name            TEXT NOT NULL,
  last_name             TEXT NOT NULL,
  email                 TEXT NOT NULL,
  phone                 TEXT,
  address               TEXT,
  city                  TEXT,
  country               TEXT DEFAULT 'Sierra Leone',
  cover_letter          TEXT,
  resume_url            TEXT,
  portfolio_url         TEXT,
  linkedin_url          TEXT,
  current_employer      TEXT,
  current_position      TEXT,
  notice_period         TEXT,
  expected_salary       NUMERIC(12,2),
  status                application_status DEFAULT 'submitted',
  reviewed_by           UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at           TIMESTAMPTZ,
  review_notes          TEXT,
  interview_date        TIMESTAMPTZ,
  interview_location    TEXT,
  interview_notes       TEXT,
  offer_details         JSONB,
  offer_sent_at         TIMESTAMPTZ,
  offer_accepted_at     TIMESTAMPTZ,
  metadata              JSONB DEFAULT '{}',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (vacancy_id, email)
);

-- ============================================================
-- 3. INDEXES
-- ============================================================

-- Job Vacancies
CREATE INDEX IF NOT EXISTS idx_job_vacancies_tenant        ON public.job_vacancies(tenant_id);
CREATE INDEX IF NOT EXISTS idx_job_vacancies_status        ON public.job_vacancies(status);
CREATE INDEX IF NOT EXISTS idx_job_vacancies_featured      ON public.job_vacancies(featured) WHERE featured = true;
CREATE INDEX IF NOT EXISTS idx_job_vacancies_show_landing  ON public.job_vacancies(show_on_landing) WHERE show_on_landing = true;
CREATE INDEX IF NOT EXISTS idx_job_vacancies_show_school   ON public.job_vacancies(show_on_school_page) WHERE show_on_school_page = true;
CREATE INDEX IF NOT EXISTS idx_job_vacancies_deadline      ON public.job_vacancies(application_deadline);
CREATE INDEX IF NOT EXISTS idx_job_vacancies_type          ON public.job_vacancies(type);
CREATE INDEX IF NOT EXISTS idx_job_vacancies_department    ON public.job_vacancies(department_id);
CREATE INDEX IF NOT EXISTS idx_job_vacancies_published_at  ON public.job_vacancies(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_vacancies_slug          ON public.job_vacancies(slug);

-- Job Applications
CREATE INDEX IF NOT EXISTS idx_job_applications_tenant     ON public.job_applications(tenant_id);
CREATE INDEX IF NOT EXISTS idx_job_applications_vacancy    ON public.job_applications(vacancy_id);
CREATE INDEX IF NOT EXISTS idx_job_applications_status     ON public.job_applications(status);
CREATE INDEX IF NOT EXISTS idx_job_applications_email      ON public.job_applications(email);
CREATE INDEX IF NOT EXISTS idx_job_applications_created_at ON public.job_applications(created_at DESC);

-- ============================================================
-- 4. UPDATED_AT TRIGGERS
-- ============================================================

DROP TRIGGER IF EXISTS set_updated_at_job_vacancies ON public.job_vacancies;
CREATE TRIGGER set_updated_at_job_vacancies
  BEFORE UPDATE ON public.job_vacancies
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_updated_at_job_applications ON public.job_applications;
CREATE TRIGGER set_updated_at_job_applications
  BEFORE UPDATE ON public.job_applications
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- 5. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.job_vacancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_applications ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 5.1 JOB VACANCIES POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Public read published vacancies" ON public.job_vacancies;
DROP POLICY IF EXISTS "Tenant users view vacancies" ON public.job_vacancies;
DROP POLICY IF EXISTS "School admins manage vacancies" ON public.job_vacancies;
DROP POLICY IF EXISTS "Super admins manage vacancies" ON public.job_vacancies;

-- Public read access for published vacancies (landing page, school page, job board)
CREATE POLICY "Public read published vacancies"
  ON public.job_vacancies FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    AND (show_on_landing = true OR show_on_school_page = true)
  );

-- Tenant users can view all vacancies for their tenant
CREATE POLICY "Tenant users view vacancies"
  ON public.job_vacancies FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id());

-- School admins manage vacancies (full CRUD)
CREATE POLICY "School admins manage vacancies"
  ON public.job_vacancies FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND public.is_school_admin());

-- Super admins manage all vacancies
CREATE POLICY "Super admins manage vacancies"
  ON public.job_vacancies FOR ALL TO authenticated
  USING (public.is_super_admin());

-- ============================================================
-- 5.2 JOB APPLICATIONS POLICIES
-- ============================================================

DROP POLICY IF EXISTS "Public submit applications" ON public.job_applications;
DROP POLICY IF EXISTS "Applicants view own applications" ON public.job_applications;
DROP POLICY IF EXISTS "Tenant users view applications" ON public.job_applications;
DROP POLICY IF EXISTS "School admins manage applications" ON public.job_applications;
DROP POLICY IF EXISTS "Super admins manage applications" ON public.job_applications;

-- Public can submit applications to published vacancies
CREATE POLICY "Public submit applications"
  ON public.job_applications FOR INSERT TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.job_vacancies v
      WHERE v.id = vacancy_id
        AND (job_applications.tenant_id IS NULL OR v.tenant_id = job_applications.tenant_id)
        AND v.status = 'published'
        AND (v.show_on_landing = true OR v.show_on_school_page = true)
        AND (v.application_deadline IS NULL OR v.application_deadline >= CURRENT_DATE)
    )
  );

-- Applicants can view their own applications (by verified authenticated email match)
CREATE POLICY "Applicants view own applications"
  ON public.job_applications FOR SELECT TO authenticated
  USING (
    lower(email) = lower(NULLIF(auth.jwt()->>'email', ''))
    OR auth.uid() = reviewed_by
  );

-- Tenant users can view applications for their tenant's vacancies
CREATE POLICY "Tenant users view applications"
  ON public.job_applications FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id());

-- School admins manage applications (update status, review, etc.)
CREATE POLICY "School admins manage applications"
  ON public.job_applications FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND public.is_school_admin());

-- Super admins manage all applications
CREATE POLICY "Super admins manage applications"
  ON public.job_applications FOR ALL TO authenticated
  USING (public.is_super_admin());

-- ============================================================
-- 6. HELPER FUNCTIONS
-- ============================================================

-- Function to generate unique slug from title
CREATE OR REPLACE FUNCTION public.generate_vacancy_slug(p_title TEXT, p_tenant_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_slug TEXT;
  v_counter INTEGER := 1;
  v_base_slug TEXT;
BEGIN
  -- Generate base slug: lowercase, alphanumeric and hyphens only
  v_base_slug := regexp_replace(lower(p_title), '[^a-z0-9]+', '-', 'g');
  v_base_slug := trim(both '-' from v_base_slug);
  v_base_slug := substring(v_base_slug from 1 for 80);

  v_slug := v_base_slug;

  -- Ensure uniqueness within tenant
  WHILE EXISTS (
    SELECT 1 FROM public.job_vacancies
    WHERE tenant_id = p_tenant_id AND slug = v_slug
  ) LOOP
    v_slug := v_base_slug || '-' || v_counter;
    v_counter := v_counter + 1;
  END LOOP;

  RETURN v_slug;
END;
$$;

-- Trigger to auto-generate slug on insert
CREATE OR REPLACE FUNCTION public.set_vacancy_slug()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    NEW.slug := public.generate_vacancy_slug(NEW.title, NEW.tenant_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_set_vacancy_slug ON public.job_vacancies;
CREATE TRIGGER trigger_set_vacancy_slug
  BEFORE INSERT ON public.job_vacancies
  FOR EACH ROW EXECUTE FUNCTION public.set_vacancy_slug();

-- Function to auto-set tenant_id on job_applications from vacancy
CREATE OR REPLACE FUNCTION public.set_application_tenant()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.tenant_id IS NULL THEN
    SELECT tenant_id INTO NEW.tenant_id
    FROM public.job_vacancies
    WHERE id = NEW.vacancy_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_set_application_tenant ON public.job_applications;
CREATE TRIGGER trigger_set_application_tenant
  BEFORE INSERT ON public.job_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_application_tenant();

-- ============================================================
-- 7. AUDIT LOGGING (Optional - integrates with academic_audit_logs)
-- ============================================================

-- Trigger to log vacancy changes
CREATE OR REPLACE FUNCTION public.log_vacancy_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
    VALUES (NEW.tenant_id, NEW.created_by, 'vacancy.created', 'job_vacancy', NEW.id, to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, old_values, new_values)
    VALUES (NEW.tenant_id, COALESCE(NEW.published_by, NEW.closed_by, NEW.created_by), 'vacancy.updated', 'job_vacancy', NEW.id, to_jsonb(OLD), to_jsonb(NEW));
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, old_values)
    VALUES (OLD.tenant_id, OLD.created_by, 'vacancy.deleted', 'job_vacancy', OLD.id, to_jsonb(OLD));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trigger_log_vacancy_changes ON public.job_vacancies;
CREATE TRIGGER trigger_log_vacancy_changes
  AFTER INSERT OR UPDATE OR DELETE ON public.job_vacancies
  FOR EACH ROW EXECUTE FUNCTION public.log_vacancy_changes();

-- Trigger to log application changes
CREATE OR REPLACE FUNCTION public.log_application_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
    VALUES (NEW.tenant_id, auth.uid(), 'application.submitted', 'job_application', NEW.id, to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, old_values, new_values)
    VALUES (NEW.tenant_id, COALESCE(NEW.reviewed_by, auth.uid()), 'application.updated', 'job_application', NEW.id, to_jsonb(OLD), to_jsonb(NEW));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trigger_log_application_changes ON public.job_applications;
CREATE TRIGGER trigger_log_application_changes
  AFTER INSERT OR UPDATE ON public.job_applications
  FOR EACH ROW EXECUTE FUNCTION public.log_application_changes();

-- ============================================================
-- 8. GRANTS & SCHEMA CACHE RELOAD
-- ============================================================

GRANT SELECT ON public.job_vacancies TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.job_vacancies TO authenticated;
GRANT INSERT ON public.job_applications TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.job_applications TO authenticated;
GRANT ALL ON public.job_vacancies TO service_role;
GRANT ALL ON public.job_applications TO service_role;

NOTIFY pgrst, 'reload schema';
