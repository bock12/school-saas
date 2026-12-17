import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { tenantPath } from '@/lib/tenant-url';

export default async function TenantDashboardRedirectPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect(tenantPath(tenant, '/login'));
  }

  // Fetch tenant info
  const { data: tenantData } = await supabase
    .from('tenants')
    .select('id')
    .eq('slug', tenant)
    .single();

  if (!tenantData) {
    redirect('/login');
  }

  // Fetch authoritative profile role from DB (do not fall back to user_metadata).
  // Omit tenant_id filter here so org_admin (parent org) and super_admin (null) resolve;
  // destination route guards enforce tenant isolation.
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile?.role) {
    redirect(tenantPath(tenant, '/login'));
  }

  const role = profile.role;

  if (role === 'teacher') {
    redirect(tenantPath(tenant, '/teacher'));
  } else if (role === 'student') {
    redirect(tenantPath(tenant, '/student'));
  } else if (role === 'parent') {
    redirect(tenantPath(tenant, '/parent'));
  } else if (role === 'exam_officer') {
    redirect(tenantPath(tenant, '/exam-office'));
  } else {
    // Default to tenant admin dashboard (super_admin also lands here for a selected tenant)
    redirect(tenantPath(tenant, '/admin'));
  }
}
