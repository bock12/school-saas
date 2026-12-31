-- ============================================================
-- 070_school_inquiries.sql
-- Public website contact inquiries per tenant school
-- ============================================================

CREATE TABLE IF NOT EXISTS public.school_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  sender_email TEXT NOT NULL,
  sender_phone TEXT,
  topic TEXT NOT NULL DEFAULT 'General Inquiry',
  message TEXT NOT NULL,
  reference_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_inquiries_tenant
  ON public.school_inquiries(tenant_id, created_at DESC);

ALTER TABLE public.school_inquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can submit school inquiries" ON public.school_inquiries;
CREATE POLICY "Public can submit school inquiries"
  ON public.school_inquiries
  FOR INSERT
  TO public
  WITH CHECK (true);

DROP POLICY IF EXISTS "School admins view tenant inquiries" ON public.school_inquiries;
CREATE POLICY "School admins view tenant inquiries"
  ON public.school_inquiries
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR (
      tenant_id = public.get_user_tenant_id()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = public.school_inquiries.tenant_id
          AND p.role::text IN ('school_admin', 'org_admin', 'super_admin', 'registrar')
      )
    )
  );

NOTIFY pgrst, 'reload schema';
