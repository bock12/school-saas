/**
 * Server Actions for Job Vacancies
 * Used by admin pages and public API routes
 */

'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import type {
  JobVacancy,
  CreateVacancyInput,
  UpdateVacancyInput,
  VacancyStatus,
  VacancyType,
  EmploymentType,
  SalaryPeriod,
} from '@/lib/types/vacancy';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,159}$/i;

const VALID_STATUSES = new Set<VacancyStatus>(['draft', 'published', 'closed', 'filled', 'cancelled']);
const VALID_TYPES = new Set<VacancyType>(['teaching', 'non_teaching', 'leadership', 'support']);
const VALID_EMPLOYMENT_TYPES = new Set<EmploymentType>(['full_time', 'part_time', 'contract', 'internship']);
const VALID_SALARY_PERIODS = new Set<SalaryPeriod>(['monthly', 'annually', 'hourly']);
const VALID_ORDER_BY = new Set(['published_at', 'created_at', 'application_deadline', 'title'] as const);
const ADMIN_ROLES = new Set(['super_admin', 'org_admin', 'school_admin']);

const PUBLIC_VACANCY_COLUMNS = [
  'id',
  'tenant_id',
  'title',
  'slug',
  'type',
  'department_id',
  'description',
  'requirements',
  'responsibilities',
  'qualifications',
  'experience_required',
  'salary_range_min',
  'salary_range_max',
  'salary_period',
  'employment_type',
  'location',
  'is_remote',
  'application_deadline',
  'max_applications',
  'status',
  'featured',
  'show_on_landing',
  'show_on_school_page',
  'meta_title',
  'meta_description',
  'published_at',
  'created_at',
  'updated_at',
].join(', ');

type AdminClient = ReturnType<typeof createAdminClient>;

interface AuthorizedTenantAdmin {
  admin: AdminClient;
  userId: string;
  role: string;
  tenantId: string;
  tenantSlug: string;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function sanitizeIlike(value: string): string {
  return value.trim().slice(0, 120).replace(/[\\%_]/g, '\\$&');
}

function formatDbError(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error);
  const err = error as { code?: string; message?: string; details?: string | null; hint?: string | null };
  return [err.code, err.message, err.details, err.hint].filter(Boolean).join(' | ') || 'Unknown database error';
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  return code === '42P01' || code === 'PGRST205';
}

function normalizeOptionalString(value: unknown, maxLen: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

function normalizeOptionalNumber(value: unknown, min = 0, max = 1_000_000_000_000): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return undefined;
  return num;
}

function normalizeVacancy(row: Record<string, unknown>, isPublic = false): JobVacancy {
  const department = unwrapSingle(row.department as JobVacancy['department'] | JobVacancy['department'][]);
  const tenant = unwrapSingle(row.tenant as JobVacancy['tenant'] | JobVacancy['tenant'][]);
  const countRel = unwrapSingle(row.applications_count as { count?: number } | { count?: number }[] | null | undefined);
  const applicationCount =
    typeof countRel?.count === 'number'
      ? countRel.count
      : typeof row.application_count === 'number'
        ? row.application_count
        : undefined;

  const rest = { ...row };
  delete rest.applications_count;

  const normalized: Record<string, unknown> = {
    position: null,
    ...rest,
    department: department ? { id: department.id, name: department.name } : null,
    tenant: tenant
      ? { id: tenant.id, name: tenant.name, slug: tenant.slug, logo_url: tenant.logo_url ?? null }
      : null,
  };

  if (isPublic) {
    normalized.published_by = null;
    normalized.closed_at = null;
    normalized.closed_by = null;
    normalized.created_by = null;
  }

  if (applicationCount !== undefined) {
    normalized.application_count = applicationCount;
    normalized._count = { applications: applicationCount };
  }

  return normalized as unknown as JobVacancy;
}

async function resolveAndAuthorizeTenantAdmin(tenantIdOrSlug: string): Promise<AuthorizedTenantAdmin | null> {
  const raw = typeof tenantIdOrSlug === 'string' ? tenantIdOrSlug.trim() : '';
  if (!raw) return null;

  const sessionClient = await createClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError || !user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from('profiles')
    .select('id, role, tenant_id, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile || !Boolean(profile.is_active) || !ADMIN_ROLES.has(String(profile.role))) {
    return null;
  }

  let tenantQuery = admin.from('tenants').select('id, slug, parent_id');
  if (UUID_REGEX.test(raw)) {
    tenantQuery = tenantQuery.eq('id', raw);
  } else if (SLUG_REGEX.test(raw)) {
    tenantQuery = tenantQuery.eq('slug', raw.toLowerCase());
  } else {
    return null;
  }

  const { data: tenant } = await tenantQuery.maybeSingle();
  if (!tenant) return null;

  const role = String(profile.role);
  const isAuthorized =
    role === 'super_admin' ||
    profile.tenant_id === tenant.id ||
    (role === 'org_admin' && tenant.parent_id !== null && profile.tenant_id === tenant.parent_id);

  if (!isAuthorized) return null;

  return {
    admin,
    userId: user.id,
    role,
    tenantId: String(tenant.id),
    tenantSlug: String(tenant.slug),
  };
}

/**
 * Get a single vacancy by slug (public access for published vacancies)
 */
export async function getVacancyBySlug(slug: string): Promise<JobVacancy | null> {
  const cleanSlug = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
  if (!cleanSlug || !SLUG_REGEX.test(cleanSlug)) return null;

  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from('job_vacancies')
    .select(`
      ${PUBLIC_VACANCY_COLUMNS},
      department:departments(id, name),
      tenant:tenants(id, name, slug, logo_url)
    `)
    .eq('slug', cleanSlug)
    .eq('status', 'published')
    .or('show_on_landing.eq.true,show_on_school_page.eq.true')
    .maybeSingle();

  if (error) {
    if (!isMissingTableError(error)) {
      console.error('Error fetching vacancy by slug:', formatDbError(error));
    }
    return null;
  }

  if (!data) return null;
  return normalizeVacancy(data as unknown as Record<string, unknown>, true);
}

/**
 * Get a single vacancy by ID (admin access, scoped to authorized tenant)
 */
export async function getVacancyById(id: string): Promise<JobVacancy | null> {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!UUID_REGEX.test(cleanId)) return null;

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('job_vacancies')
    .select('id, tenant_id')
    .eq('id', cleanId)
    .maybeSingle();

  if (!existing) return null;

  const auth = await resolveAndAuthorizeTenantAdmin(String(existing.tenant_id));
  if (!auth) return null;

  const { data, error } = await auth.admin
    .from('job_vacancies')
    .select(`
      *,
      department:departments(id, name),
      tenant:tenants(id, name, slug, logo_url),
      applications_count:job_applications(count)
    `)
    .eq('id', cleanId)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();

  if (error) {
    if (!isMissingTableError(error)) {
      console.error('Error fetching vacancy by id:', formatDbError(error));
    }
    return null;
  }

  if (!data) return null;
  return normalizeVacancy(data as unknown as Record<string, unknown>, false);
}

/**
 * List published vacancies for public landing page and job board
 */
export async function getPublishedVacancies(params: {
  featured?: boolean;
  show_on_landing?: boolean;
  status?: VacancyStatus;
  tenantSlug?: string;
  limit?: number;
  offset?: number;
  type?: VacancyType;
  order_by?: 'published_at' | 'created_at' | 'application_deadline' | 'title';
  order_direction?: 'asc' | 'desc';
} = {}): Promise<JobVacancy[]> {
  const supabase = createAdminClient();
  const {
    featured,
    show_on_landing,
    tenantSlug,
    type,
    order_by = 'published_at',
    order_direction = 'desc',
  } = params;

  const limit = clampInt(params.limit, 10, 1, 100);
  const offset = clampInt(params.offset, 0, 0, 10000);
  const safeOrderBy = VALID_ORDER_BY.has(order_by) ? order_by : 'published_at';
  const ascending = order_direction === 'asc';

  let resolvedTenantId: string | null = null;
  if (tenantSlug !== undefined && tenantSlug !== '') {
    const cleanSlug = tenantSlug.trim().toLowerCase();
    if (!SLUG_REGEX.test(cleanSlug)) return [];

    const { data: tenant, error: tenantError } = await supabase
      .from('tenants')
      .select('id')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (tenantError || !tenant) return [];
    resolvedTenantId = String(tenant.id);
  }

  let query = supabase
    .from('job_vacancies')
    .select(`
      ${PUBLIC_VACANCY_COLUMNS},
      department:departments(id, name),
      tenant:tenants(id, name, slug, logo_url)
    `)
    .eq('status', 'published');

  if (resolvedTenantId) {
    query = query.eq('tenant_id', resolvedTenantId);
  }

  if (show_on_landing === true) {
    query = query.eq('show_on_landing', true);
  } else if (show_on_landing === false) {
    query = query.eq('show_on_school_page', true);
  } else if (resolvedTenantId) {
    query = query.or('show_on_landing.eq.true,show_on_school_page.eq.true');
  } else {
    query = query.eq('show_on_landing', true);
  }

  if (featured !== undefined) {
    query = query.eq('featured', Boolean(featured));
  }

  if (type && VALID_TYPES.has(type)) {
    query = query.eq('type', type);
  }

  const { data, error } = await query
    .order(safeOrderBy, { ascending, nullsFirst: false })
    .range(offset, offset + limit - 1);

  if (error) {
    if (!isMissingTableError(error)) {
      console.error('Error fetching published vacancies:', formatDbError(error));
    }
    return [];
  }

  return (data ?? []).map((row) => normalizeVacancy(row as unknown as Record<string, unknown>, true));
}

/**
 * List vacancies for a specific school (public school page)
 */
export async function getSchoolVacancies(
  tenantSlug: string,
  params: {
    show_on_school_page?: boolean;
    limit?: number;
    offset?: number;
  } = {}
): Promise<{ vacancies: JobVacancy[]; tenant: { id: string; name: string; slug: string } | null }> {
  const cleanSlug = typeof tenantSlug === 'string' ? tenantSlug.trim().toLowerCase() : '';
  if (!cleanSlug || !SLUG_REGEX.test(cleanSlug)) {
    return { vacancies: [], tenant: null };
  }

  const supabase = createAdminClient();
  const limit = clampInt(params.limit, 20, 1, 100);
  const offset = clampInt(params.offset, 0, 0, 10000);

  const { data: tenant, error: tenantError } = await supabase
    .from('tenants')
    .select('id, name, slug')
    .eq('slug', cleanSlug)
    .maybeSingle();

  if (tenantError || !tenant) {
    return { vacancies: [], tenant: null };
  }

  const { data, error } = await supabase
    .from('job_vacancies')
    .select(`
      ${PUBLIC_VACANCY_COLUMNS},
      department:departments(id, name),
      tenant:tenants(id, name, slug, logo_url)
    `)
    .eq('tenant_id', tenant.id)
    .eq('status', 'published')
    .eq('show_on_school_page', true)
    .order('published_at', { ascending: false, nullsFirst: false })
    .range(offset, offset + limit - 1);

  if (error) {
    if (!isMissingTableError(error)) {
      console.error('Error fetching school vacancies:', formatDbError(error));
    }
    return { vacancies: [], tenant };
  }

  return {
    vacancies: (data ?? []).map((row) => normalizeVacancy(row as unknown as Record<string, unknown>, true)),
    tenant,
  };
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
  const {
    tenantId,
    status,
    type,
    search,
    order_by = 'created_at',
    order_direction = 'desc',
  } = params;

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { vacancies: [], count: 0 };

  const limit = clampInt(params.limit, 20, 1, 100);
  const offset = clampInt(params.offset, 0, 0, 10000);
  const safeOrderBy = VALID_ORDER_BY.has(order_by) ? order_by : 'created_at';
  const ascending = order_direction === 'asc';
  const cleanSearch = typeof search === 'string' && search.trim() ? sanitizeIlike(search) : '';

  const runQuery = (selectClause: string) => {
    let query = auth.admin
      .from('job_vacancies')
      .select(selectClause, { count: 'exact' })
      .eq('tenant_id', auth.tenantId);

    if (status && VALID_STATUSES.has(status)) query = query.eq('status', status);
    if (type && VALID_TYPES.has(type)) query = query.eq('type', type);
    if (cleanSearch) query = query.ilike('title', `%${cleanSearch}%`);

    return query.order(safeOrderBy, { ascending, nullsFirst: false }).range(offset, offset + limit - 1);
  };

  let result = await runQuery('*, department:departments(id, name), applications_count:job_applications(count)');
  if (result.error && !isMissingTableError(result.error)) {
    const msg = result.error.message?.toLowerCase() ?? '';
    if (msg.includes('relationship') || msg.includes('departments') || msg.includes('job_applications')) {
      result = await runQuery('*');
    }
  }

  if (result.error) {
    if (!isMissingTableError(result.error)) {
      console.error('Error fetching admin vacancies:', formatDbError(result.error));
    }
    return { vacancies: [], count: 0 };
  }

  return {
    vacancies: (result.data ?? []).map((row) => normalizeVacancy(row as unknown as Record<string, unknown>, false)),
    count: result.count ?? 0,
  };
}

/**
 * Create a new vacancy (admin only)
 */
export async function createVacancy(
  input: CreateVacancyInput & { tenantId: string; createdBy?: string }
): Promise<{ vacancy: JobVacancy | null; error: string | null }> {
  const auth = await resolveAndAuthorizeTenantAdmin(input.tenantId);
  if (!auth) return { vacancy: null, error: 'Unauthorized' };

  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 200) : '';
  const description = typeof input.description === 'string' ? input.description.trim().slice(0, 20000) : '';
  if (!title || !description) {
    return { vacancy: null, error: 'Title and description are required' };
  }
  if (!VALID_TYPES.has(input.type)) {
    return { vacancy: null, error: 'Invalid vacancy type' };
  }

  let departmentId: string | null = null;
  if (input.department_id) {
    if (!UUID_REGEX.test(input.department_id)) {
      return { vacancy: null, error: 'Invalid department ID' };
    }
    const { data: dept } = await auth.admin
      .from('departments')
      .select('id')
      .eq('id', input.department_id)
      .eq('tenant_id', auth.tenantId)
      .maybeSingle();
    if (!dept) {
      return { vacancy: null, error: 'Department not found for this school' };
    }
    departmentId = input.department_id;
  }

  const salaryMin = normalizeOptionalNumber(input.salary_range_min);
  const salaryMax = normalizeOptionalNumber(input.salary_range_max);
  const maxApps = normalizeOptionalNumber(input.max_applications, 1, 100000);
  const salaryPeriod =
    input.salary_period && VALID_SALARY_PERIODS.has(input.salary_period) ? input.salary_period : null;
  const employmentType =
    input.employment_type && VALID_EMPLOYMENT_TYPES.has(input.employment_type) ? input.employment_type : null;

  const insertPayload = {
    tenant_id: auth.tenantId,
    created_by: auth.userId,
    status: 'draft' as VacancyStatus,
    title,
    type: input.type,
    department_id: departmentId,
    description,
    requirements: normalizeOptionalString(input.requirements, 20000) ?? null,
    responsibilities: normalizeOptionalString(input.responsibilities, 20000) ?? null,
    qualifications: normalizeOptionalString(input.qualifications, 20000) ?? null,
    experience_required: normalizeOptionalString(input.experience_required, 500) ?? null,
    salary_range_min: salaryMin ?? null,
    salary_range_max: salaryMax ?? null,
    salary_period: salaryPeriod,
    employment_type: employmentType,
    location: normalizeOptionalString(input.location, 250) ?? null,
    is_remote: Boolean(input.is_remote),
    application_deadline: normalizeOptionalString(input.application_deadline, 40) ?? null,
    max_applications: maxApps !== undefined && maxApps !== null ? Math.trunc(maxApps) : null,
    featured: Boolean(input.featured),
    show_on_landing: input.show_on_landing === undefined ? true : Boolean(input.show_on_landing),
    show_on_school_page: input.show_on_school_page === undefined ? true : Boolean(input.show_on_school_page),
    meta_title: normalizeOptionalString(input.meta_title, 160) ?? null,
    meta_description: normalizeOptionalString(input.meta_description, 320) ?? null,
  };

  const { data, error } = await auth.admin
    .from('job_vacancies')
    .insert(insertPayload)
    .select(`
      *,
      department:departments(id, name),
      tenant:tenants(id, name, slug, logo_url)
    `)
    .single();

  if (error) {
    console.error('Error creating vacancy:', formatDbError(error));
    return { vacancy: null, error: 'Failed to create vacancy' };
  }

  revalidatePath(`/${auth.tenantSlug}/admin/staff/recruitment`);
  return { vacancy: normalizeVacancy(data as unknown as Record<string, unknown>, false), error: null };
}

/**
 * Update a vacancy (admin only)
 */
export async function updateVacancy(
  id: string,
  input: UpdateVacancyInput
): Promise<{ vacancy: JobVacancy | null; error: string | null }> {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!UUID_REGEX.test(cleanId)) {
    return { vacancy: null, error: 'Invalid vacancy ID' };
  }

  const sessionClient = await createClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError || !user) return { vacancy: null, error: 'Unauthorized' };

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from('job_vacancies')
    .select('id, tenant_id, status, published_at, closed_at')
    .eq('id', cleanId)
    .maybeSingle();

  if (!existing) {
    return { vacancy: null, error: 'Vacancy not found' };
  }

  const auth = await resolveAndAuthorizeTenantAdmin(String(existing.tenant_id));
  if (!auth) return { vacancy: null, error: 'Unauthorized' };

  const updateData: Record<string, unknown> = {};

  if (input.title !== undefined) {
    const title = typeof input.title === 'string' ? input.title.trim().slice(0, 200) : '';
    if (!title) return { vacancy: null, error: 'Title cannot be empty' };
    updateData.title = title;
  }
  if (input.description !== undefined) {
    const description = typeof input.description === 'string' ? input.description.trim().slice(0, 20000) : '';
    if (!description) return { vacancy: null, error: 'Description cannot be empty' };
    updateData.description = description;
  }
  if (input.type !== undefined) {
    if (!VALID_TYPES.has(input.type)) return { vacancy: null, error: 'Invalid vacancy type' };
    updateData.type = input.type;
  }
  if (input.department_id !== undefined) {
    if (!input.department_id) {
      updateData.department_id = null;
    } else if (!UUID_REGEX.test(input.department_id)) {
      return { vacancy: null, error: 'Invalid department ID' };
    } else {
      const { data: dept } = await auth.admin
        .from('departments')
        .select('id')
        .eq('id', input.department_id)
        .eq('tenant_id', auth.tenantId)
        .maybeSingle();
      if (!dept) return { vacancy: null, error: 'Department not found for this school' };
      updateData.department_id = input.department_id;
    }
  }
  if (input.requirements !== undefined) updateData.requirements = normalizeOptionalString(input.requirements, 20000) ?? null;
  if (input.responsibilities !== undefined) updateData.responsibilities = normalizeOptionalString(input.responsibilities, 20000) ?? null;
  if (input.qualifications !== undefined) updateData.qualifications = normalizeOptionalString(input.qualifications, 20000) ?? null;
  if (input.experience_required !== undefined) updateData.experience_required = normalizeOptionalString(input.experience_required, 500) ?? null;
  if (input.salary_range_min !== undefined) updateData.salary_range_min = normalizeOptionalNumber(input.salary_range_min) ?? null;
  if (input.salary_range_max !== undefined) updateData.salary_range_max = normalizeOptionalNumber(input.salary_range_max) ?? null;
  if (input.salary_period !== undefined) {
    updateData.salary_period =
      input.salary_period && VALID_SALARY_PERIODS.has(input.salary_period) ? input.salary_period : null;
  }
  if (input.employment_type !== undefined) {
    updateData.employment_type =
      input.employment_type && VALID_EMPLOYMENT_TYPES.has(input.employment_type) ? input.employment_type : null;
  }
  if (input.location !== undefined) updateData.location = normalizeOptionalString(input.location, 250) ?? null;
  if (input.is_remote !== undefined) updateData.is_remote = Boolean(input.is_remote);
  if (input.application_deadline !== undefined) {
    updateData.application_deadline = normalizeOptionalString(input.application_deadline, 40) ?? null;
  }
  if (input.max_applications !== undefined) {
    const maxApps = normalizeOptionalNumber(input.max_applications, 1, 100000);
    updateData.max_applications = maxApps !== undefined && maxApps !== null ? Math.trunc(maxApps) : null;
  }
  if (input.featured !== undefined) updateData.featured = Boolean(input.featured);
  if (input.show_on_landing !== undefined) updateData.show_on_landing = Boolean(input.show_on_landing);
  if (input.show_on_school_page !== undefined) updateData.show_on_school_page = Boolean(input.show_on_school_page);
  if (input.meta_title !== undefined) updateData.meta_title = normalizeOptionalString(input.meta_title, 160) ?? null;
  if (input.meta_description !== undefined) updateData.meta_description = normalizeOptionalString(input.meta_description, 320) ?? null;

  if (input.status !== undefined) {
    if (!VALID_STATUSES.has(input.status)) return { vacancy: null, error: 'Invalid vacancy status' };
    updateData.status = input.status;
    if (input.status === 'published' && !existing.published_at) {
      updateData.published_at = new Date().toISOString();
      updateData.published_by = auth.userId;
    }
    if (input.status === 'closed' && !existing.closed_at) {
      updateData.closed_at = new Date().toISOString();
      updateData.closed_by = auth.userId;
    }
  }

  const { data, error } = await auth.admin
    .from('job_vacancies')
    .update(updateData)
    .eq('id', cleanId)
    .eq('tenant_id', auth.tenantId)
    .select(`
      *,
      department:departments(id, name),
      tenant:tenants(id, name, slug, logo_url)
    `)
    .single();

  if (error) {
    console.error('Error updating vacancy:', formatDbError(error));
    return { vacancy: null, error: 'Failed to update vacancy' };
  }

  revalidatePath(`/${auth.tenantSlug}/admin/staff/recruitment`);
  revalidatePath(`/${auth.tenantSlug}/admin/staff/recruitment/${cleanId}`);
  revalidatePath(`/${auth.tenantSlug}/jobs`);
  revalidatePath('/jobs');

  return { vacancy: normalizeVacancy(data as unknown as Record<string, unknown>, false), error: null };
}

/**
 * Delete a vacancy (admin only)
 */
export async function deleteVacancy(id: string, tenantId: string): Promise<{ success: boolean; error: string | null }> {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!UUID_REGEX.test(cleanId)) return { success: false, error: 'Invalid vacancy ID' };

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { success: false, error: 'Unauthorized' };

  const { data, error } = await auth.admin
    .from('job_vacancies')
    .delete()
    .eq('id', cleanId)
    .eq('tenant_id', auth.tenantId)
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('Error deleting vacancy:', formatDbError(error));
    return { success: false, error: 'Failed to delete vacancy' };
  }

  if (!data) {
    return { success: false, error: 'Vacancy not found' };
  }

  revalidatePath(`/${auth.tenantSlug}/admin/staff/recruitment`);
  revalidatePath(`/${auth.tenantSlug}/jobs`);
  revalidatePath('/jobs');
  return { success: true, error: null };
}

/**
 * Publish a vacancy (admin only)
 */
export async function publishVacancy(id: string, tenantId: string): Promise<{ vacancy: JobVacancy | null; error: string | null }> {
  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { vacancy: null, error: 'Unauthorized' };
  if (!UUID_REGEX.test(id)) return { vacancy: null, error: 'Invalid vacancy ID' };

  const { data: owned } = await auth.admin
    .from('job_vacancies')
    .select('id')
    .eq('id', id)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();
  if (!owned) return { vacancy: null, error: 'Vacancy not found' };

  return updateVacancy(id, { status: 'published' });
}

/**
 * Close a vacancy (admin only)
 */
export async function closeVacancy(id: string, tenantId: string): Promise<{ vacancy: JobVacancy | null; error: string | null }> {
  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { vacancy: null, error: 'Unauthorized' };
  if (!UUID_REGEX.test(id)) return { vacancy: null, error: 'Invalid vacancy ID' };

  const { data: owned } = await auth.admin
    .from('job_vacancies')
    .select('id')
    .eq('id', id)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();
  if (!owned) return { vacancy: null, error: 'Vacancy not found' };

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
  const empty = {
    total: 0,
    published: 0,
    draft: 0,
    closed: 0,
    filled: 0,
    totalApplications: 0,
    pendingApplications: 0,
  };

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return empty;

  const [
    { count: total },
    { count: published },
    { count: draft },
    { count: closed },
    { count: filled },
    { count: totalApplications },
    { count: pendingApplications },
  ] = await Promise.all([
    auth.admin.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', auth.tenantId),
    auth.admin.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', auth.tenantId).eq('status', 'published'),
    auth.admin.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', auth.tenantId).eq('status', 'draft'),
    auth.admin.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', auth.tenantId).eq('status', 'closed'),
    auth.admin.from('job_vacancies').select('id', { count: 'exact', head: true }).eq('tenant_id', auth.tenantId).eq('status', 'filled'),
    auth.admin.from('job_applications').select('id', { count: 'exact', head: true }).eq('tenant_id', auth.tenantId),
    auth.admin.from('job_applications').select('id', { count: 'exact', head: true }).eq('tenant_id', auth.tenantId).eq('status', 'submitted'),
  ]);

  return {
    total: total ?? 0,
    published: published ?? 0,
    draft: draft ?? 0,
    closed: closed ?? 0,
    filled: filled ?? 0,
    totalApplications: totalApplications ?? 0,
    pendingApplications: pendingApplications ?? 0,
  };
}
