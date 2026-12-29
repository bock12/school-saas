-- Missing ID card complaints, campus/facility gate flagging logs, and staff official signatures

CREATE TABLE IF NOT EXISTS public.student_id_card_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  card_id UUID REFERENCES public.student_id_cards(id) ON DELETE SET NULL,
  card_serial TEXT,
  incident_type TEXT NOT NULL CHECK (
    incident_type IN ('lost_report', 'stolen_report', 'damaged_report', 'flagged_access_attempt')
  ),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'reissued', 'resolved', 'dismissed')),
  facility_name TEXT,
  reported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reported_by_role TEXT,
  reporter_name TEXT,
  description TEXT NOT NULL,
  auto_revoked BOOLEAN NOT NULL DEFAULT false,
  resolution_notes TEXT,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_id_card_incidents_tenant_status
  ON public.student_id_card_incidents (tenant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_id_card_incidents_student
  ON public.student_id_card_incidents (tenant_id, student_id, created_at DESC);

ALTER TABLE public.student_id_card_incidents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage student_id_card_incidents" ON public.student_id_card_incidents;
CREATE POLICY "Admins manage student_id_card_incidents"
  ON public.student_id_card_incidents FOR ALL
  USING (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  )
  WITH CHECK (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  );

DROP POLICY IF EXISTS "Students view and create own id card incidents" ON public.student_id_card_incidents;
CREATE POLICY "Students view and create own id card incidents"
  ON public.student_id_card_incidents FOR SELECT
  USING (
    student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
  );

DROP POLICY IF EXISTS "Students insert own id card incidents" ON public.student_id_card_incidents;
CREATE POLICY "Students insert own id card incidents"
  ON public.student_id_card_incidents FOR INSERT
  WITH CHECK (
    student_id IN (SELECT id FROM public.students WHERE profile_id = auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.student_id_card_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  card_id UUID REFERENCES public.student_id_cards(id) ON DELETE SET NULL,
  scanned_identifier TEXT NOT NULL,
  card_serial TEXT,
  facility_name TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('granted', 'flagged')),
  flag_reason TEXT,
  scanned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_id_card_access_logs_tenant
  ON public.student_id_card_access_logs (tenant_id, created_at DESC);

ALTER TABLE public.student_id_card_access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage student_id_card_access_logs" ON public.student_id_card_access_logs;
CREATE POLICY "Staff manage student_id_card_access_logs"
  ON public.student_id_card_access_logs FOR ALL
  USING (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  )
  WITH CHECK (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  );

CREATE TABLE IF NOT EXISTS public.staff_official_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  officer_role TEXT NOT NULL CHECK (
    officer_role IN ('principal', 'vice_principal', 'exam_officer', 'hod', 'form_master', 'registrar', 'bursar', 'school_admin')
  ),
  officer_name TEXT NOT NULL,
  officer_title TEXT,
  signature_data_url TEXT NOT NULL,
  capture_method TEXT NOT NULL DEFAULT 'drawn' CHECK (capture_method IN ('drawn', 'uploaded', 'typed')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_official_signatures_tenant
  ON public.staff_official_signatures (tenant_id, officer_role, is_active, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_official_signatures_profile_role
  ON public.staff_official_signatures (tenant_id, profile_id, officer_role)
  WHERE profile_id IS NOT NULL;

ALTER TABLE public.staff_official_signatures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage staff_official_signatures" ON public.staff_official_signatures;
CREATE POLICY "Admins manage staff_official_signatures"
  ON public.staff_official_signatures FOR ALL
  USING (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  )
  WITH CHECK (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  );

DROP POLICY IF EXISTS "Staff manage own official signature" ON public.staff_official_signatures;
CREATE POLICY "Staff manage own official signature"
  ON public.staff_official_signatures FOR ALL
  USING (profile_id = auth.uid())
  WITH CHECK (profile_id = auth.uid());
