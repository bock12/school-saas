-- 061_discipline_permissions_catalog.sql
-- Reconcile the canonical permission catalog with the two discipline permissions
-- added to permissions-registry.ts on main.

INSERT INTO public.permissions_catalog (
  permission_key, module, resource, action, description, scope
)
VALUES
  ('discipline.records.view', 'discipline', 'records', 'view', 'View student discipline records, incident reports, and violation history', 'school'),
  ('discipline.records.manage', 'discipline', 'records', 'manage', 'Create, update, and resolve student discipline incidents and sanctions', 'school')
ON CONFLICT (permission_key) DO UPDATE SET
  module = EXCLUDED.module,
  resource = EXCLUDED.resource,
  action = EXCLUDED.action,
  description = EXCLUDED.description,
  scope = EXCLUDED.scope,
  updated_at = NOW();
