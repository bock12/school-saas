/**
 * Server Actions for Job Applications
 * Used by public apply form and admin review interface
 */

'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import type {
  JobApplication,
  CreateApplicationInput,
  UpdateApplicationInput,
  ApplicationStatus,
} from '@/lib/types/application';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,159}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const ALL_STATUSES: ApplicationStatus[] = [
  'submitted',
  'under_review',
  'shortlisted',
  'interviewed',
  'offered',
  'rejected',
  'withdrawn',
];
const VALID_STATUSES = new Set<ApplicationStatus>(ALL_STATUSES);
const ADMIN_ROLES = new Set(['super_admin', 'org_admin', 'school_admin']);

type AdminClient = ReturnType<typeof createAdminClient>;

interface AuthenticatedCaller {
  admin: AdminClient;
  userId: string;
  email: string | null;
  role: string;
  profileTenantId: string | null;
  isActive: boolean;
}

interface AuthorizedTenantAdmin extends AuthenticatedCaller {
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

function sanitizePostgrestSearch(value: string): string {
  return value
    .trim()
    .slice(0, 120)
    .replace(/[,()*\\]/g, ' ')
    .replace(/[%_]/g, '\\$&')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDbError(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error);
  const err = error as { code?: string; message?: string; details?: string | null };
  return [err.code, err.message, err.details].filter(Boolean).join(' | ') || 'Unknown database error';
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  return code === '42P01' || code === 'PGRST205';
}

function normalizeOptionalString(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

function validateHttpUrl(value: unknown, label: string): { url: string | null; error: string | null } {
  if (value === undefined || value === null) return { url: null, error: null };
  if (typeof value !== 'string') return { url: null, error: `${label} must be a valid URL` };
  const trimmed = value.trim();
  if (!trimmed) return { url: null, error: null };
  if (trimmed.length > 2048) return { url: null, error: `${label} is too long` };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { url: null, error: `${label} must start with http:// or https://` };
    }
    return { url: parsed.toString(), error: null };
  } catch {
    return { url: null, error: `${label} must be a valid URL` };
  }
}

function validatePlainMetadata(value: unknown): { data: Record<string, unknown>; error: string | null } {
  if (value === undefined || value === null) return { data: {}, error: null };
  if (typeof value !== 'object' || Array.isArray(value)) {
    return { data: {}, error: 'Invalid metadata format' };
  }
  try {
    const serialized = JSON.stringify(value);
    if (!serialized || serialized.length > 16384) {
      return { data: {}, error: 'Metadata payload is too large' };
    }
    return { data: JSON.parse(serialized) as Record<string, unknown>, error: null };
  } catch {
    return { data: {}, error: 'Invalid metadata format' };
  }
}

function isDeadlinePassed(deadline: string | null | undefined): boolean {
  if (!deadline) return false;
  const parsed = DATE_ONLY_REGEX.test(deadline)
    ? new Date(`${deadline}T23:59:59.999Z`)
    : new Date(deadline);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() < Date.now();
}

function formatReviewer(raw: unknown): JobApplication['reviewer'] {
  const reviewer = unwrapSingle(
    raw as { id?: string; full_name?: string | null; email?: string | null } | { id?: string; full_name?: string | null; email?: string | null }[] | null | undefined
  );
  if (!reviewer || !reviewer.id) return null;
  const fullName = typeof reviewer.full_name === 'string' ? reviewer.full_name.trim() : '';
  const parts = fullName ? fullName.split(/\s+/) : [];
  return {
    id: reviewer.id,
    full_name: fullName || null,
    first_name: parts[0] ?? null,
    last_name: parts.length > 1 ? parts.slice(1).join(' ') : null,
    email: reviewer.email ?? null,
  };
}

function normalizeApplication(row: Record<string, unknown>): JobApplication {
  const vacancy = unwrapSingle(row.vacancy as JobApplication['vacancy'] | JobApplication['vacancy'][]);
  return {
    ...row,
    vacancy: vacancy ?? null,
    reviewer: formatReviewer(row.reviewer),
  } as unknown as JobApplication;
}

async function getAuthenticatedCaller(): Promise<AuthenticatedCaller | null> {
  const sessionClient = await createClient();
  const { data: { user }, error: authError } = await sessionClient.auth.getUser();
  if (authError || !user) return null;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from('profiles')
    .select('id, role, tenant_id, is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile) return null;

  return {
    admin,
    userId: user.id,
    email: user.email ? user.email.trim().toLowerCase() : null,
    role: String(profile.role),
    profileTenantId: profile.tenant_id ? String(profile.tenant_id) : null,
    isActive: Boolean(profile.is_active),
  };
}

function canAdminTenant(
  caller: AuthenticatedCaller,
  tenant: { id: string; parent_id: string | null }
): boolean {
  if (!caller.isActive || !ADMIN_ROLES.has(caller.role)) return false;
  if (caller.role === 'super_admin') return true;
  if (caller.profileTenantId === tenant.id) return true;
  return caller.role === 'org_admin' && tenant.parent_id !== null && caller.profileTenantId === tenant.parent_id;
}

async function resolveAndAuthorizeTenantAdmin(tenantIdOrSlug: string): Promise<AuthorizedTenantAdmin | null> {
  const raw = typeof tenantIdOrSlug === 'string' ? tenantIdOrSlug.trim() : '';
  if (!raw) return null;

  const caller = await getAuthenticatedCaller();
  if (!caller || !caller.isActive || !ADMIN_ROLES.has(caller.role)) return null;

  let tenantQuery = caller.admin.from('tenants').select('id, slug, parent_id');
  if (UUID_REGEX.test(raw)) {
    tenantQuery = tenantQuery.eq('id', raw);
  } else if (SLUG_REGEX.test(raw)) {
    tenantQuery = tenantQuery.eq('slug', raw.toLowerCase());
  } else {
    return null;
  }

  const { data: tenant } = await tenantQuery.maybeSingle();
  if (!tenant) return null;

  const normalizedTenant = {
    id: String(tenant.id),
    slug: String(tenant.slug),
    parent_id: tenant.parent_id ? String(tenant.parent_id) : null,
  };

  if (!canAdminTenant(caller, normalizedTenant)) return null;

  return {
    ...caller,
    tenantId: normalizedTenant.id,
    tenantSlug: normalizedTenant.slug,
  };
}

function revalidateApplicationPaths(tenantSlug: string, vacancyId?: string | null) {
  revalidatePath(`/${tenantSlug}/admin/staff/recruitment`);
  revalidatePath(`/${tenantSlug}/admin/staff/applicants`);
  if (vacancyId) {
    revalidatePath(`/${tenantSlug}/admin/staff/recruitment/${vacancyId}/applications`);
  }
}

/**
 * Submit a job application (public)
 */
export async function submitApplication(
  input: CreateApplicationInput
): Promise<{ application: JobApplication | null; error: string | null }> {
  const vacancyId = typeof input?.vacancy_id === 'string' ? input.vacancy_id.trim() : '';
  const firstName = typeof input?.first_name === 'string' ? input.first_name.trim().slice(0, 120) : '';
  const lastName = typeof input?.last_name === 'string' ? input.last_name.trim().slice(0, 120) : '';
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';

  if (!UUID_REGEX.test(vacancyId)) {
    return { application: null, error: 'Vacancy not found' };
  }
  if (!firstName || !lastName || !email) {
    return { application: null, error: 'First name, last name, and email are required' };
  }
  if (email.length > 254 || !EMAIL_REGEX.test(email)) {
    return { application: null, error: 'Please provide a valid email address' };
  }

  const resumeCheck = validateHttpUrl(input.resume_url, 'Resume URL');
  if (resumeCheck.error) return { application: null, error: resumeCheck.error };

  const portfolioCheck = validateHttpUrl(input.portfolio_url, 'Portfolio URL');
  if (portfolioCheck.error) return { application: null, error: portfolioCheck.error };

  const linkedinCheck = validateHttpUrl(input.linkedin_url, 'LinkedIn URL');
  if (linkedinCheck.error) return { application: null, error: linkedinCheck.error };

  let expectedSalary: number | null = null;
  if (input.expected_salary !== undefined && input.expected_salary !== null && String(input.expected_salary) !== '') {
    const parsed = typeof input.expected_salary === 'number' ? input.expected_salary : Number(input.expected_salary);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000_000_000) {
      return { application: null, error: 'Expected salary must be a valid non-negative number' };
    }
    expectedSalary = parsed;
  }

  const metadataCheck = validatePlainMetadata(input.metadata);
  if (metadataCheck.error) return { application: null, error: metadataCheck.error };

  const supabase = createAdminClient();

  const { data: vacancy, error: vacancyError } = await supabase
    .from('job_vacancies')
    .select('id, tenant_id, status, application_deadline, max_applications, show_on_landing, show_on_school_page')
    .eq('id', vacancyId)
    .maybeSingle();

  if (vacancyError || !vacancy) {
    return { application: null, error: 'Vacancy not found' };
  }

  if (vacancy.status !== 'published' || (!vacancy.show_on_landing && !vacancy.show_on_school_page)) {
    return { application: null, error: 'This vacancy is no longer accepting applications' };
  }

  if (isDeadlinePassed(vacancy.application_deadline)) {
    return { application: null, error: 'Application deadline has passed' };
  }

  if (vacancy.max_applications) {
    const { count } = await supabase
      .from('job_applications')
      .select('id', { count: 'exact', head: true })
      .eq('vacancy_id', vacancyId);

    if (count !== null && count >= vacancy.max_applications) {
      return { application: null, error: 'Maximum number of applications reached' };
    }
  }

  const { data: existing } = await supabase
    .from('job_applications')
    .select('id')
    .eq('vacancy_id', vacancyId)
    .eq('email', email)
    .maybeSingle();

  if (existing) {
    return { application: null, error: 'An application with this email already exists for this vacancy' };
  }

  const insertPayload = {
    vacancy_id: vacancy.id,
    tenant_id: vacancy.tenant_id,
    first_name: firstName,
    last_name: lastName,
    email,
    phone: normalizeOptionalString(input.phone, 40),
    address: normalizeOptionalString(input.address, 300),
    city: normalizeOptionalString(input.city, 120),
    country: normalizeOptionalString(input.country, 120) ?? 'Sierra Leone',
    cover_letter: normalizeOptionalString(input.cover_letter, 10000),
    resume_url: resumeCheck.url,
    portfolio_url: portfolioCheck.url,
    linkedin_url: linkedinCheck.url,
    current_employer: normalizeOptionalString(input.current_employer, 200),
    current_position: normalizeOptionalString(input.current_position, 200),
    notice_period: normalizeOptionalString(input.notice_period, 100),
    expected_salary: expectedSalary,
    metadata: metadataCheck.data,
    status: 'submitted' as ApplicationStatus,
  };

  const { data, error } = await supabase
    .from('job_applications')
    .insert(insertPayload)
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, location)
    `)
    .single();

  if (error) {
    if (error.code === '23505') {
      return { application: null, error: 'An application with this email already exists for this vacancy' };
    }
    console.error('Error submitting application:', formatDbError(error));
    return { application: null, error: 'Unable to submit application right now. Please try again.' };
  }

  return { application: normalizeApplication(data as unknown as Record<string, unknown>), error: null };
}

/**
 * Get application by ID (requires authenticated applicant owner or authorized tenant admin)
 */
export async function getApplicationById(id: string, email?: string): Promise<JobApplication | null> {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!UUID_REGEX.test(cleanId)) return null;

  const caller = await getAuthenticatedCaller();
  if (!caller || !caller.isActive) return null;

  const { data, error } = await caller.admin
    .from('job_applications')
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, department_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, full_name, email)
    `)
    .eq('id', cleanId)
    .maybeSingle();

  if (error || !data) return null;

  const { data: tenant } = await caller.admin
    .from('tenants')
    .select('id, parent_id')
    .eq('id', data.tenant_id)
    .maybeSingle();

  const isAdmin = tenant
    ? canAdminTenant(caller, { id: String(tenant.id), parent_id: tenant.parent_id ? String(tenant.parent_id) : null })
    : false;

  const rowEmail = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const isOwner = Boolean(caller.email && rowEmail && caller.email === rowEmail);

  if (!isAdmin && !isOwner) return null;

  if (email !== undefined && email.trim() !== '') {
    if (email.trim().toLowerCase() !== rowEmail) return null;
  }

  const normalized = normalizeApplication(data as unknown as Record<string, unknown>);
  if (!isAdmin) {
    normalized.review_notes = null;
    normalized.interview_notes = null;
  }
  return normalized;
}

/**
 * List applications for a vacancy (admin)
 */
export async function getApplicationsForVacancy(
  vacancyId: string,
  params: {
    tenantId: string;
    status?: ApplicationStatus;
    search?: string;
    limit?: number;
    offset?: number;
  } = { tenantId: '' }
): Promise<{ applications: JobApplication[]; count: number }> {
  const cleanVacancyId = typeof vacancyId === 'string' ? vacancyId.trim() : '';
  if (!UUID_REGEX.test(cleanVacancyId)) return { applications: [], count: 0 };

  const auth = await resolveAndAuthorizeTenantAdmin(params.tenantId);
  if (!auth) return { applications: [], count: 0 };

  const { status, search } = params;
  const limit = clampInt(params.limit, 50, 1, 200);
  const offset = clampInt(params.offset, 0, 0, 10000);

  const { data: vacancy } = await auth.admin
    .from('job_vacancies')
    .select('id')
    .eq('id', cleanVacancyId)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();

  if (!vacancy) return { applications: [], count: 0 };

  let query = auth.admin
    .from('job_applications')
    .select(
      `
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, department_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, full_name, email)
    `,
      { count: 'exact' }
    )
    .eq('vacancy_id', cleanVacancyId)
    .eq('tenant_id', auth.tenantId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (status && VALID_STATUSES.has(status)) query = query.eq('status', status);

  const cleanSearch = typeof search === 'string' ? sanitizePostgrestSearch(search) : '';
  if (cleanSearch) {
    query = query.or(
      `first_name.ilike.%${cleanSearch}%,last_name.ilike.%${cleanSearch}%,email.ilike.%${cleanSearch}%`
    );
  }

  const { data, error, count } = await query;

  if (error) {
    if (!isMissingTableError(error)) {
      console.error('Error fetching applications:', formatDbError(error));
    }
    return { applications: [], count: 0 };
  }

  return {
    applications: (data ?? []).map((row) => normalizeApplication(row as unknown as Record<string, unknown>)),
    count: count ?? 0,
  };
}

/**
 * List all applications for a tenant (admin)
 */
export async function getAllApplications(
  tenantId: string,
  params: {
    status?: ApplicationStatus;
    vacancyId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<{ applications: JobApplication[]; count: number }> {
  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { applications: [], count: 0 };

  const { status, vacancyId, search } = params;
  const limit = clampInt(params.limit, 50, 1, 200);
  const offset = clampInt(params.offset, 0, 0, 10000);

  if (vacancyId && !UUID_REGEX.test(vacancyId.trim())) {
    return { applications: [], count: 0 };
  }

  let query = auth.admin
    .from('job_applications')
    .select(
      `
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, full_name, email)
    `,
      { count: 'exact' }
    )
    .eq('tenant_id', auth.tenantId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (status && VALID_STATUSES.has(status)) query = query.eq('status', status);
  if (vacancyId) query = query.eq('vacancy_id', vacancyId.trim());

  const cleanSearch = typeof search === 'string' ? sanitizePostgrestSearch(search) : '';
  if (cleanSearch) {
    query = query.or(
      `first_name.ilike.%${cleanSearch}%,last_name.ilike.%${cleanSearch}%,email.ilike.%${cleanSearch}%`
    );
  }

  const { data, error, count } = await query;

  if (error) {
    if (!isMissingTableError(error)) {
      console.error('Error fetching all applications:', formatDbError(error));
    }
    return { applications: [], count: 0 };
  }

  return {
    applications: (data ?? []).map((row) => normalizeApplication(row as unknown as Record<string, unknown>)),
    count: count ?? 0,
  };
}

/**
 * Update application status (admin)
 */
export async function updateApplicationStatus(
  id: string,
  input: UpdateApplicationInput
): Promise<{ application: JobApplication | null; error: string | null }> {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!UUID_REGEX.test(cleanId)) {
    return { application: null, error: 'Invalid application ID' };
  }

  const caller = await getAuthenticatedCaller();
  if (!caller || !caller.isActive || !ADMIN_ROLES.has(caller.role)) {
    return { application: null, error: 'Unauthorized' };
  }

  const { data: existing } = await caller.admin
    .from('job_applications')
    .select('id, tenant_id, vacancy_id, reviewed_at, offer_sent_at')
    .eq('id', cleanId)
    .maybeSingle();

  if (!existing) {
    return { application: null, error: 'Application not found' };
  }

  const auth = await resolveAndAuthorizeTenantAdmin(String(existing.tenant_id));
  if (!auth) return { application: null, error: 'Unauthorized' };

  const updateData: Record<string, unknown> = {};

  if (input.status !== undefined) {
    if (!VALID_STATUSES.has(input.status)) {
      return { application: null, error: 'Invalid application status' };
    }
    updateData.status = input.status;
    if (input.status !== 'submitted') {
      updateData.reviewed_by = auth.userId;
      updateData.reviewed_at = existing.reviewed_at ?? new Date().toISOString();
    }
    if (input.status === 'offered' && !existing.offer_sent_at) {
      updateData.offer_sent_at = new Date().toISOString();
    }
  }

  if (input.review_notes !== undefined) updateData.review_notes = normalizeOptionalString(input.review_notes, 5000);
  if (input.interview_date !== undefined) updateData.interview_date = normalizeOptionalString(input.interview_date, 60);
  if (input.interview_location !== undefined) updateData.interview_location = normalizeOptionalString(input.interview_location, 300);
  if (input.interview_notes !== undefined) updateData.interview_notes = normalizeOptionalString(input.interview_notes, 5000);
  if (input.offer_sent_at !== undefined) updateData.offer_sent_at = normalizeOptionalString(input.offer_sent_at, 60);
  if (input.offer_accepted_at !== undefined) updateData.offer_accepted_at = normalizeOptionalString(input.offer_accepted_at, 60);

  if (input.offer_details !== undefined) {
    if (input.offer_details === null) {
      updateData.offer_details = null;
    } else {
      const check = validatePlainMetadata(input.offer_details);
      if (check.error) return { application: null, error: check.error };
      updateData.offer_details = check.data;
    }
  }

  if (input.metadata !== undefined) {
    const check = validatePlainMetadata(input.metadata);
    if (check.error) return { application: null, error: check.error };
    updateData.metadata = check.data;
  }

  const { data, error } = await auth.admin
    .from('job_applications')
    .update(updateData)
    .eq('id', cleanId)
    .eq('tenant_id', auth.tenantId)
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, department_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, full_name, email)
    `)
    .single();

  if (error) {
    console.error('Error updating application:', formatDbError(error));
    return { application: null, error: 'Failed to update application' };
  }

  revalidateApplicationPaths(auth.tenantSlug, existing.vacancy_id);
  return { application: normalizeApplication(data as unknown as Record<string, unknown>), error: null };
}

/**
 * Bulk update application statuses (admin)
 */
export async function bulkUpdateApplications(
  ids: string[],
  status: ApplicationStatus,
  reviewNotes?: string
): Promise<{ success: number; failed: number; errors: string[] }> {
  if (!Array.isArray(ids) || ids.length === 0) {
    return { success: 0, failed: 0, errors: [] };
  }
  if (!VALID_STATUSES.has(status)) {
    return { success: 0, failed: ids.length, errors: ['Invalid application status'] };
  }

  const caller = await getAuthenticatedCaller();
  if (!caller || !caller.isActive || !ADMIN_ROLES.has(caller.role)) {
    return { success: 0, failed: ids.length, errors: ['Unauthorized'] };
  }

  const boundedIds = Array.from(new Set(ids)).slice(0, 100);
  const validIds: string[] = [];
  let failed = 0;
  const errors: string[] = [];

  for (const id of boundedIds) {
    if (typeof id === 'string' && UUID_REGEX.test(id.trim())) {
      validIds.push(id.trim());
    } else {
      failed++;
      errors.push('Invalid application ID');
    }
  }

  if (validIds.length === 0) {
    return { success: 0, failed, errors };
  }

  const { data: rows } = await caller.admin
    .from('job_applications')
    .select('id, tenant_id, vacancy_id')
    .in('id', validIds);

  const rowMap = new Map<string, { id: string; tenant_id: string; vacancy_id: string }>();
  const tenantIds = new Set<string>();
  for (const row of rows ?? []) {
    rowMap.set(String(row.id), {
      id: String(row.id),
      tenant_id: String(row.tenant_id),
      vacancy_id: String(row.vacancy_id),
    });
    tenantIds.add(String(row.tenant_id));
  }

  const tenantMap = new Map<string, { id: string; slug: string; parent_id: string | null }>();
  if (tenantIds.size > 0) {
    const { data: tenants } = await caller.admin
      .from('tenants')
      .select('id, slug, parent_id')
      .in('id', Array.from(tenantIds));
    for (const t of tenants ?? []) {
      tenantMap.set(String(t.id), {
        id: String(t.id),
        slug: String(t.slug),
        parent_id: t.parent_id ? String(t.parent_id) : null,
      });
    }
  }

  const safeNotes = reviewNotes !== undefined ? normalizeOptionalString(reviewNotes, 5000) : undefined;
  const now = new Date().toISOString();
  const revalidated = new Set<string>();
  let success = 0;

  for (const id of validIds) {
    const row = rowMap.get(id);
    const tenant = row ? tenantMap.get(row.tenant_id) : undefined;
    if (!row || !tenant || !canAdminTenant(caller, tenant)) {
      failed++;
      errors.push(`${id}: Not found or unauthorized`);
      continue;
    }

    const updateData: Record<string, unknown> = {
      status,
      reviewed_by: caller.userId,
      reviewed_at: now,
    };
    if (safeNotes !== undefined) {
      updateData.review_notes = safeNotes;
    }

    const { error } = await caller.admin
      .from('job_applications')
      .update(updateData)
      .eq('id', id)
      .eq('tenant_id', row.tenant_id);

    if (error) {
      failed++;
      errors.push(`${id}: Failed to update`);
    } else {
      success++;
      const key = `${tenant.slug}:${row.vacancy_id}`;
      if (!revalidated.has(key)) {
        revalidated.add(key);
        revalidateApplicationPaths(tenant.slug, row.vacancy_id);
      }
    }
  }

  return { success, failed, errors };
}

/**
 * Get application statistics for a vacancy
 */
export async function getApplicationStats(
  vacancyId: string,
  tenantId: string
): Promise<{
  total: number;
  byStatus: Record<ApplicationStatus, number>;
}> {
  const emptyCounts = {} as Record<ApplicationStatus, number>;
  for (const s of ALL_STATUSES) emptyCounts[s] = 0;

  const cleanVacancyId = typeof vacancyId === 'string' ? vacancyId.trim() : '';
  if (!UUID_REGEX.test(cleanVacancyId)) {
    return { total: 0, byStatus: emptyCounts };
  }

  const auth = await resolveAndAuthorizeTenantAdmin(tenantId);
  if (!auth) return { total: 0, byStatus: emptyCounts };

  const { data: vacancy } = await auth.admin
    .from('job_vacancies')
    .select('id')
    .eq('id', cleanVacancyId)
    .eq('tenant_id', auth.tenantId)
    .maybeSingle();

  if (!vacancy) return { total: 0, byStatus: emptyCounts };

  const [{ count: total }, ...statusCounts] = await Promise.all([
    auth.admin
      .from('job_applications')
      .select('id', { count: 'exact', head: true })
      .eq('vacancy_id', cleanVacancyId)
      .eq('tenant_id', auth.tenantId),
    ...ALL_STATUSES.map((status) =>
      auth.admin
        .from('job_applications')
        .select('id', { count: 'exact', head: true })
        .eq('vacancy_id', cleanVacancyId)
        .eq('tenant_id', auth.tenantId)
        .eq('status', status)
    ),
  ]);

  ALL_STATUSES.forEach((status, index) => {
    emptyCounts[status] = statusCounts[index].count ?? 0;
  });

  return { total: total ?? 0, byStatus: emptyCounts };
}

/**
 * Review and update an application (approve/reject/hire)
 * Admin action for the applicants page
 */
export async function reviewApplication(
  id: string,
  status: ApplicationStatus,
  reviewNotes?: string
): Promise<{ application: JobApplication | null; error: string | null }> {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!UUID_REGEX.test(cleanId)) {
    return { application: null, error: 'Invalid application ID' };
  }
  if (!VALID_STATUSES.has(status)) {
    return { application: null, error: 'Invalid application status' };
  }

  const caller = await getAuthenticatedCaller();
  if (!caller || !caller.isActive || !ADMIN_ROLES.has(caller.role)) {
    return { application: null, error: 'Unauthorized' };
  }

  const { data: existing } = await caller.admin
    .from('job_applications')
    .select('id, tenant_id, vacancy_id, interview_date, offer_sent_at')
    .eq('id', cleanId)
    .maybeSingle();

  if (!existing) {
    return { application: null, error: 'Application not found' };
  }

  const auth = await resolveAndAuthorizeTenantAdmin(String(existing.tenant_id));
  if (!auth) return { application: null, error: 'Unauthorized' };

  const updateData: Record<string, unknown> = {
    status,
    reviewed_by: auth.userId,
    reviewed_at: new Date().toISOString(),
  };

  if (reviewNotes !== undefined) {
    updateData.review_notes = normalizeOptionalString(reviewNotes, 5000);
  }

  if (status === 'under_review' && !existing.interview_date) {
    updateData.interview_date = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  }

  if (status === 'offered' && !existing.offer_sent_at) {
    updateData.offer_sent_at = new Date().toISOString();
  }

  const { data, error } = await auth.admin
    .from('job_applications')
    .update(updateData)
    .eq('id', cleanId)
    .eq('tenant_id', auth.tenantId)
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, department_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, full_name, email)
    `)
    .single();

  if (error) {
    console.error('Error reviewing application:', formatDbError(error));
    return { application: null, error: 'Failed to review application' };
  }

  revalidateApplicationPaths(auth.tenantSlug, existing.vacancy_id);
  return { application: normalizeApplication(data as unknown as Record<string, unknown>), error: null };
}
