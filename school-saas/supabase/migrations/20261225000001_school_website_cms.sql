-- School Website CMS per-tenant configuration table
CREATE TABLE IF NOT EXISTS public.school_website_configs (
  tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_website_configs_published
  ON public.school_website_configs(is_published);

ALTER TABLE public.school_website_configs ENABLE ROW LEVEL SECURITY;

-- Public visitors may read published website configs
DROP POLICY IF EXISTS "Public can read published school website configs" ON public.school_website_configs;
CREATE POLICY "Public can read published school website configs"
  ON public.school_website_configs
  FOR SELECT
  USING (is_published = true);

-- Tenant admins (school_admin, org_admin of parent org, super_admin) can read/manage their own config
DROP POLICY IF EXISTS "Admins can manage own school website config" ON public.school_website_configs;
CREATE POLICY "Admins can manage own school website config"
  ON public.school_website_configs
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      LEFT JOIN public.tenants t ON t.id = school_website_configs.tenant_id
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR (p.role IN ('school_admin', 'org_admin') AND p.tenant_id = school_website_configs.tenant_id)
          OR (p.role = 'org_admin' AND t.parent_id = p.tenant_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      LEFT JOIN public.tenants t ON t.id = school_website_configs.tenant_id
      WHERE p.id = auth.uid()
        AND (
          p.role = 'super_admin'
          OR (p.role IN ('school_admin', 'org_admin') AND p.tenant_id = school_website_configs.tenant_id)
          OR (p.role = 'org_admin' AND t.parent_id = p.tenant_id)
        )
    )
  );
