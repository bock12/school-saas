import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import {
  getPgPool,
  isPgPoolBusy,
  isPgPoolExhaustedError,
  markPgPoolBusy,
} from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import { TenantLoginForm } from './login-form';
import { tenantPath } from '@/lib/tenant-url';

export default async function TenantLoginPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const supabase = await createClient();

  // ── If already logged in and belongs to this tenant, skip login ──
  const { data: { user } } = await supabase.auth.getUser();

  if (user) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('tenant_id, requires_password_change')
      .eq('id', user.id)
      .single();

    const { data: school } = await supabase
      .from('tenants')
      .select('id')
      .eq('slug', tenant)
      .single();

    if (profile && school && profile.tenant_id === school.id && !profile.requires_password_change) {
      redirect(tenantPath(tenant, '/dashboard'));
    }
  }

  // ── Fetch real school name from DB (prefer Supabase REST to preserve PG session pool) ──
  let school: { id: string; name: string } | null = null;
  let adminLookupSucceeded = false;

  try {
    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase
      .from('tenants')
      .select('id, name')
      .eq('slug', tenant)
      .maybeSingle();
    if (!error) {
      adminLookupSucceeded = true;
      school = data;
    }
  } catch {
    // Fall back to direct PG or anon client below
  }

  if (!adminLookupSucceeded && !school && !isPgPoolBusy()) {
    const pool = getPgPool();
    if (pool) {
      try {
        const res = await pool.query('SELECT id, name FROM tenants WHERE slug = $1 LIMIT 1', [tenant]);
        if (res.rows.length > 0) {
          school = res.rows[0];
        }
      } catch (err) {
        if (isPgPoolExhaustedError(err)) {
          markPgPoolBusy();
        } else {
          console.warn(
            '[TenantLoginPage] PG query failed:',
            err instanceof Error ? err.message : String(err)
          );
        }
      }
    }
  }

  const tenantName =
    school?.name ||
    tenant.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return <TenantLoginForm tenantSlug={tenant} tenantName={tenantName} schoolId={school?.id ?? ''} />;
}
