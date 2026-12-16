/**
 * Server Actions for Job Vacancies
 * Used by admin pages and public API routes
 */

'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { JobVacancy, CreateVacancyInput, UpdateVacancyInput, VacancyStatus, VacancyType } from '@/lib/types/vacancy';

/**
 * Get a single vacancy by slug (public access for published vacancies)
 */
export async function getVacancyBySlug(slug: string): Promise<JobVacancy | null> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from('job_vacancies')
    .select(`
      *,
      department:departments(id, name, code),
      tenant:tenants(id, name, slug, logo_url)
    `)
    .eq('slug', slug)
    .eq('status', 'published')
    .single();

  if (error || !data) return null;
  return data as JobVacancy;
}

/**
 * Get a single vacancy by ID (admin access)
 */
export async function getVacancyById(id: string): Promise<JobVacancy | null> {
  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from('job_vacancies')
    .select(`
      *,
      department:departments(id, name, code),
      tenant:tenants(id, name, slug, logo_url)
    `)
    .eq('id', id)
    .single();

  if (error || !data) return null;
  return data as JobVacancy;
}

/**
 * List published vacancies for public landing page
 */
export async function getPublishedVacancies(params: {
  featured?: boolean;
  show_on_landing?: boolean;
  status?: VacancyStatus;
  limit?: number;
  offset?: number;
  type?: VacancyType;
  order_by?: 'published_at' | 'created_at' | 'application_deadline' | 'title';
  order_direction?: 'asc' | 'desc';
} = {}): Promise<JobVacancy[]> {
  const supabase = await createClient();
  const { featured, show_on_landing = true, limit = 10, offset = 0, type, order_by = 'published_at', order_direction = 'desc' } = params;

  let query = supabase
    .from('job_vacancies')
    .select(`
      *,
      department:departments(id, name, code),
      tenant:tenants(id, name, slug, logo_url)
    `)
    .eq('status', params.status ?? 'published')
    .eq('show_on_landing', show_on_landing)
    .order(order_by, { ascending: order_direction === 'asc' })
    .range(offset, offset + limit - 1);

  if (featured !== undefined) {
    query = query.eq('featured', featured);
  }

  if (type) {
    query = query.eq('type', type);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching published vacancies:', error);
    return [];
  }

  return (data || []) as JobVacancy[];
}

/**
 * List vacancies for a specific school (public school page)
 */
export async function getSchoolVacancies(tenantSlug: string, params: {
  show_on_school_page?: boolean;
  limit?: number;
  offset?: number;
} = {}): Promise<{ vacancies: JobVacancy[]; tenant: { id: string; name: string; slug: string } | null }> {
  const supabase = await createClient();
  const { show_on_school_page = true, limit = 20, offset = 0 } = params;

  // First resolve tenant
  const { data: tenant } = await supabase
    .from('tenants')
    .select('id, name, slug')
    .eq('slug', tenantSlug)
    .single();

  if (!tenant) {
    return { vacancies: [], tenant: null };
  }

  const { data, error } = await supabase
    .from('job_vacancies')
    .select(`
      *,
      department:departments(id, name, code)
    `)
    .eq('tenant_id', tenant.id)
    .eq('status', 'published')
    .eq('show_on_school_page', show_on_school_page)
    .order('published_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    console.error('Error fetching school vacancies:', error);
    return { vacancies: [], tenant };
  }

  return { vacancies: (data || []) as JobVacancy[], tenant };
}

/**
 * List all vacancies for admin (with filters)
 */
export async function getAdminVacancies(params: {
  tenantId: string;
  status?: VacancyStatus;
  type?: VacancyType;
  search?: string;
  limit?: number;
  offset?: number;
  order_by?: 'published_at' | 'created_at' | 'application_deadline' | 'title';
  order_direction?: 'asc' | 'desc';
} = { tenantId: '' }): Promise<{ vacancies: JobVacancy[]; count: number }> {
  const supabase = await createAdminClient();
  const { tenantId, status, type, search, limit = 20, offset = 0, order_by = 'created_at', order_direction = 'desc' } = params;

  if (!tenantId) return { vacancies: [], count: 0 };

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId);
  let resolvedTenantId = tenantId;
  if (!isUuid) {
    const { data: tenant } = await supabase.from('tenants').select('id').eq('slug', tenantId).maybeSingle();
    if (!tenant) return { vacancies: [], count: 0 };
    resolvedTenantId = tenant.id;
  }

  const buildQuery = (includeDepartment: boolean) => {
    let query: any = supabase
      .from('job_vacancies')
      .select(includeDepartment ? '*, department:departments(id, name, code)' : '*', { count: 'exact' })
      .eq('tenant_id', resolvedTenantId);

    if (status) query = query.eq('status', status);
    if (type) query = query.eq('type', type);
    if (search) query = query.ilike('title', `%${search}%`);

    return query.order(order_by, { ascending: order_direction === 'asc' }).range(offset, offset + limit - 1);
  };

  let result = await buildQuery(true);
  const relationshipUnavailable = result.error && (
    result.error.message?.toLowerCase().includes('relationship') ||
    result.error.message?.toLowerCase().includes('departments')
  );

  // Older databases may have the vacancy table but not the PostgREST
  // relationship cache yet. The list still works without department data.
  if (relationshipUnavailable) {
    result = await buildQuery(false);
  }

  const { data, error, count } = result;

  if (error) {
    console.error('Error fetching admin vacancies:', {
      message: error?.message ?? String(error),
      code: error?.code ?? null,
      details: error?.details ?? null,
      hint: error?.hint ?? null,
      serialized: (() => {
        try {
          return JSON.stringify(error);
        } catch {
          return null;
        }
      })(),
    });
    return { vacancies: [], count: 0 };
  }

  return { vacancies: (data || []) as JobVacancy[], count: count || 0 };
}

/**
 * Create a new vacancy (admin only)
 */
export async function createVacancy(input: CreateVacancyInput & { tenantId: string; createdBy: string }): Promise<{ vacancy: JobVacancy | null; error: string | null }> {
  const supabase = await createAdminClient();

  const { data, error } = await supabase
    .from('job_vacancies')
    .insert({
      ...input,
      tenant_id: input.tenantId,
      created_by: input.createdBy,
      status: 'draft',
    })
    .select(`
      *,
      department:departments(id, name, code)
    `)
    .single();

  if (error) {
    console.error('Error creating vacancy:', error);
    return { vacancy: null, error: error.message };
  }

  revalidatePath(`/${input.tenantId}/admin/staff/recruitment`);
  return { vacancy: data as JobVacancy, error: null };
}

/**
 * Update a vacancy (admin only)
 */
export async function updateVacancy(id: string, input: UpdateVacancyInput): Promise<{ vacancy: JobVacancy | null; error: string | null }> {
  const supabase = await createAdminClient();

  const updateData: Record<string, unknown> = { ...input };

  // Handle status transitions
  if (input.status === 'published' && !updateData.published_at) {
    updateData.published_at = new Date().toISOString();
    updateData.published_by = (await supabase.auth.getUser()).data.user?.id;
  }
  if (input.status === 'closed' && !updateData.closed_at) {
    updateData.closed_at = new Date().toISOString();
    updateData.closed_by = (await supabase.auth.getUser()).data.user?.id;
  }

  const { data, error } = await supabase
    .from('job_vacancies')
    .update(updateData)
    .eq('id', id)
    .select(`
      *,
      department:departments(id, name, code)
    `)
    .single();

  if (error) {
    console.error('Error updating vacancy:', error);
    return { vacancy: null, error: error.message };
  }

  // Revalidate paths
  const tenantId = data.tenant_id;
  revalidatePath(`/${tenantId}/admin/staff/recruitment`);
  revalidatePath(`/${tenantId}/admin/staff/recruitment/${id}`);

  return { vacancy: data as JobVacancy, error: null };
}

/**
 * Delete a vacancy (admin only)
 */
export async function deleteVacancy(id: string, tenantId: string): Promise<{ success: boolean; error: string | null }> {
  const supabase = await createAdminClient();

  const { error } = await supabase
    .from('job_vacancies')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Error deleting vacancy:', error);
    return { success: false, error: error.message };
  }

  revalidatePath(`/${tenantId}/admin/staff/recruitment`);
  return { success: true, error: null };
}

/**
 * Publish a vacancy (admin only)
 */
export async function publishVacancy(id: string, tenantId: string): Promise<{ vacancy: JobVacancy | null; error: string | null }> {
  return updateVacancy(id, { status: 'published' });
}

/**
 * Close a vacancy (admin only)
 */
export async function closeVacancy(id: string, tenantId: string): Promise<{ vacancy: JobVacancy | null; error: string | null }> {
  return updateVacancy(id, { status: 'closed' });
}

/**
 * Get vacancy statistics for admin dashboard
 */
export async function getVacancyStats(tenantId: string): Promise<{
  total: number;
  published: number;
  draft: number;
  closed: number;
  filled: number;
  totalApplications: number;
  pendingApplications: number;
}> {
  const supabase = await createAdminClient();

  const [
    { count: total },
    { count: published },
    { count: draft },
    { count: closed },
    { count: filled },
    { count: totalApplications },
    { count: pendingApplications },
  ] = await Promise.all([
    supabase.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    supabase.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'published'),
    supabase.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'draft'),
    supabase.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'closed'),
    supabase.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'filled'),
    supabase.from('job_applications').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    supabase.from('job_applications').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'submitted'),
  ]);

  return {
    total: total || 0,
    published: published || 0,
    draft: draft || 0,
    closed: closed || 0,
    filled: filled || 0,
    totalApplications: totalApplications || 0,
    pendingApplications: pendingApplications || 0,
  };
}
