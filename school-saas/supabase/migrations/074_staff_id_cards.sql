-- CR80 Staff ID Card issuance/revocation tracking, missing ID complaints, and campus/facility gate access logs

CREATE TABLE IF NOT EXISTS public.staff_id_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  staff_source TEXT NOT NULL CHECK (staff_source IN ('teacher', 'profile')),
  staff_record_id UUID NOT NULL,
  employee_id TEXT,
  card_serial TEXT NOT NULL,
  card_version INTEGER NOT NULL DEFAULT 1,
  orientation TEXT NOT NULL DEFAULT 'landscape' CHECK (orientation IN ('portrait', 'landscape')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reissued', 'revoked', 'expired')),
  issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at DATE,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revocation_reason TEXT,
  replaces_card_id UUID REFERENCES public.staff_id_cards(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_id_cards_tenant_serial
  ON public.staff_id_cards (tenant_id, card_serial);

CREATE INDEX IF NOT EXISTS idx_staff_id_cards_tenant_staff
  ON public.staff_id_cards (tenant_id, staff_record_id, card_version DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_id_cards_one_active_per_staff
  ON public.staff_id_cards (tenant_id, staff_record_id)
  WHERE status = 'active';

ALTER TABLE public.staff_id_cards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage staff_id_cards" ON public.staff_id_cards;
CREATE POLICY "Admins manage staff_id_cards"
  ON public.staff_id_cards FOR ALL
  USING (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  )
  WITH CHECK (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  );

CREATE TABLE IF NOT EXISTS public.staff_id_card_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  staff_source TEXT NOT NULL CHECK (staff_source IN ('teacher', 'profile')),
  staff_record_id UUID NOT NULL,
  card_id UUID REFERENCES public.staff_id_cards(id) ON DELETE SET NULL,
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

CREATE INDEX IF NOT EXISTS idx_staff_id_card_incidents_tenant_status
  ON public.staff_id_card_incidents (tenant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_staff_id_card_incidents_staff
  ON public.staff_id_card_incidents (tenant_id, staff_record_id, created_at DESC);

ALTER TABLE public.staff_id_card_incidents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage staff_id_card_incidents" ON public.staff_id_card_incidents;
CREATE POLICY "Admins manage staff_id_card_incidents"
  ON public.staff_id_card_incidents FOR ALL
  USING (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  )
  WITH CHECK (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  );

CREATE TABLE IF NOT EXISTS public.staff_id_card_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  staff_source TEXT CHECK (staff_source IN ('teacher', 'profile')),
  staff_record_id UUID,
  card_id UUID REFERENCES public.staff_id_cards(id) ON DELETE SET NULL,
  scanned_identifier TEXT NOT NULL,
  card_serial TEXT,
  facility_name TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('granted', 'flagged')),
  flag_reason TEXT,
  scanned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_id_card_access_logs_tenant
  ON public.staff_id_card_access_logs (tenant_id, created_at DESC);

ALTER TABLE public.staff_id_card_access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage staff_id_card_access_logs" ON public.staff_id_card_access_logs;
CREATE POLICY "Admins manage staff_id_card_access_logs"
  ON public.staff_id_card_access_logs FOR ALL
  USING (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  )
  WITH CHECK (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND (is_school_admin() OR is_org_admin())
  );
