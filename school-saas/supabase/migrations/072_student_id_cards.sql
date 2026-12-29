-- ============================================================
-- 072_student_id_cards.sql
-- CR80 Student ID Card issuance, reissuance & revocation tracking
-- ============================================================

CREATE TABLE IF NOT EXISTS public.student_id_cards (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id        UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  card_serial       TEXT NOT NULL,
  card_version      INTEGER NOT NULL DEFAULT 1 CHECK (card_version >= 1),
  orientation       TEXT NOT NULL DEFAULT 'portrait' CHECK (orientation IN ('portrait', 'landscape')),
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'reissued', 'revoked', 'expired')),
  issued_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at        DATE,
  issued_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at        TIMESTAMPTZ,
  revoked_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revocation_reason TEXT,
  replaces_card_id  UUID REFERENCES public.student_id_cards(id) ON DELETE SET NULL,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, card_serial)
);

CREATE INDEX IF NOT EXISTS idx_student_id_cards_tenant_student
  ON public.student_id_cards(tenant_id, student_id, card_version DESC);

CREATE INDEX IF NOT EXISTS idx_student_id_cards_tenant_status
  ON public.student_id_cards(tenant_id, status, issued_at DESC);

ALTER TABLE public.student_id_cards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "School and org admins manage student_id_cards" ON public.student_id_cards;
CREATE POLICY "School and org admins manage student_id_cards"
  ON public.student_id_cards
  FOR ALL
  TO authenticated
  USING (
    public.is_super_admin()
    OR (
      tenant_id = public.get_user_tenant_id()
      AND (public.is_school_admin() OR public.is_org_admin())
    )
  )
  WITH CHECK (
    public.is_super_admin()
    OR (
      tenant_id = public.get_user_tenant_id()
      AND (public.is_school_admin() OR public.is_org_admin())
    )
  );

DROP POLICY IF EXISTS "Students view own student_id_cards" ON public.student_id_cards;
CREATE POLICY "Students view own student_id_cards"
  ON public.student_id_cards
  FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.get_user_tenant_id()
    AND EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = public.student_id_cards.student_id
        AND s.tenant_id = public.student_id_cards.tenant_id
        AND s.profile_id = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
