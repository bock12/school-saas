-- 055_calendar_events_permission.sql
-- Dedicated least-privilege permission for institutional calendar mutations.
-- Read access remains governed by the authenticated tenant RLS policy in migration 040.

INSERT INTO public.permissions_catalog (
  permission_key, module, resource, action, description, scope
)
VALUES (
  'calendar.events.manage',
  'calendar',
  'events',
  'manage',
  'Create, update, and delete school academic calendar events',
  'school'
)
ON CONFLICT (permission_key) DO UPDATE SET
  module = EXCLUDED.module,
  resource = EXCLUDED.resource,
  action = EXCLUDED.action,
  description = EXCLUDED.description,
  scope = EXCLUDED.scope,
  updated_at = NOW();
