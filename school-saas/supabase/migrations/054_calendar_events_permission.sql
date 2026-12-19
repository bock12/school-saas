-- Migration 054: Canonical academic calendar management permission
-- Task: TASK-0007 / Issue #33
-- Approved permission contract: calendar.events.manage
-- Canonical scope: school; allowed authorization scopes are enforced by the TypeScript registry.
-- Idempotent seed only: no role grants are stored in this catalog table.

INSERT INTO public.permissions_catalog (
    permission_key,
    module,
    resource,
    action,
    description,
    scope,
    status
)
VALUES (
    'calendar.events.manage',
    'calendar',
    'events',
    'manage',
    'Create, update, and delete academic calendar events for an authorized school',
    'school',
    'active'
)
ON CONFLICT (permission_key) DO UPDATE SET
    module = EXCLUDED.module,
    resource = EXCLUDED.resource,
    action = EXCLUDED.action,
    description = EXCLUDED.description,
    scope = EXCLUDED.scope,
    status = 'active',
    updated_at = now();
