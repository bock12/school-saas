import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('calendar permission migration seeds the canonical school-scoped permission idempotently', () => {
  const migrationPath = path.join(process.cwd(), 'supabase/migrations/054_calendar_events_permission.sql');
  const source = fs.readFileSync(migrationPath, 'utf8');

  assert.match(source, /INSERT INTO public\\.permissions_catalog/i);
  assert.match(source, /'calendar\\.events\\.manage'/);
  assert.match(source, /'calendar',\\s*'events',\\s*'manage'/);
  assert.match(source, /'school'/);
  assert.match(source, /ON CONFLICT \\(permission_key\\) DO UPDATE/i);
  assert.doesNotMatch(source, /GRANT\\s+(SELECT|INSERT|UPDATE|DELETE|ALL)/i);
});
