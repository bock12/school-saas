/**
 * Server Actions for Job Applications
 * Used by public apply form and admin review interface
 */

'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import type { JobApplication, CreateApplicationInput, UpdateApplicationInput, ApplicationStatus } from '@/lib/types/application';

/**
 * Submit a job application (public)
 */
export async function submitApplication(input: CreateApplicationInput): Promise<{ application: JobApplication | null; error: string | null }> {
  const supabase = await createClient();

  // Verify vacancy exists and is published and not past deadline
  const { data: vacancy, error: vacancyError } = await supabase
    .from('job_vacancies')
    .select('id, status, application_deadline, max_applications')
    .eq('id', input.vacancy_id)
    .single();

  if (vacancyError || !vacancy) {
    return { application: null, error: 'Vacancy not found' };
  }

  if (vacancy.status !== 'published') {
    return { application: null, error: 'This vacancy is no longer accepting applications' };
  }

  if (vacancy.application_deadline && new Date(vacancy.application_deadline) < new Date()) {
    return { application: null, error: 'Application deadline has passed' };
  }

  // Check max applications limit
  if (vacancy.max_applications) {
    const { count } = await supabase
      .from('job_applications')
      .select('id', { count: 'exact', head: true })
      .eq('vacancy_id', input.vacancy_id);

    if (count && count >= vacancy.max_applications) {
      return { application: null, error: 'Maximum number of applications reached' };
    }
  }

  // Check for duplicate email
  const { data: existing } = await supabase
    .from('job_applications')
    .select('id')
    .eq('vacancy_id', input.vacancy_id)
    .eq('email', input.email)
    .maybeSingle();

  if (existing) {
    return { application: null, error: 'An application with this email already exists for this vacancy' };
  }

  // Get tenant_id from vacancy
  const { data: vacancyWithTenant } = await supabase
    .from('job_vacancies')
    .select('tenant_id')
    .eq('id', input.vacancy_id)
    .single();

  const { data, error } = await supabase
    .from('job_applications')
    .insert({
      ...input,
      tenant_id: vacancyWithTenant?.tenant_id,
      status: 'submitted',
    })
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id)
    `)
    .single();

  if (error) {
    console.error('Error submitting application:', error);
    return { application: null, error: error.message };
  }

  return { application: data as JobApplication, error: null };
}

/**
 * Get application by ID (for applicant viewing their own)
 */
export async function getApplicationById(id: string, email?: string): Promise<JobApplication | null> {
  const supabase = await createClient();

  let query = supabase
    .from('job_applications')
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, department_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, first_name, last_name, email)
    `)
    .eq('id', id);

  // If email provided, verify ownership
  if (email) {
    query = query.eq('email', email);
  }

  const { data, error } = await query.single();

  if (error || !data) return null;
  return data as JobApplication;
}

/**
 * List applications for a vacancy (admin)
 */
export async function getApplicationsForVacancy(vacancyId: string, params: {
  tenantId: string;
  status?: ApplicationStatus;
  search?: string;
  limit?: number;
  offset?: number;
} = { tenantId: '' }): Promise<{ applications: JobApplication[]; count: number }> {
  const supabase = await createAdminClient();
  const { tenantId, status, search, limit = 50, offset = 0 } = params;

  if (!tenantId) return { applications: [], count: 0 };

  // Verify vacancy belongs to tenant
  const { data: vacancy } = await supabase
    .from('job_vacancies')
    .select('id')
    .eq('id', vacancyId)
    .eq('tenant_id', tenantId)
    .single();

  if (!vacancy) return { applications: [], count: 0 };

  let query = supabase
    .from('job_applications')
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, department_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, first_name, last_name, email)
    `, { count: 'exact' })
    .eq('vacancy_id', vacancyId)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (status) query = query.eq('status', status);
  if (search) query = query.or(`first_name.ilike.%${search}%,last_name.ilike.%${search}%,email.ilike.%${search}%`);

  const { data, error, count } = await query;

  if (error) {
    console.error('Error fetching applications:', error);
    return { applications: [], count: 0 };
  }

  return { applications: (data || []) as JobApplication[], count: count || 0 };
}

/**
 * List all applications for a tenant (admin)
 */
export async function getAllApplications(tenantId: string, params: {
  status?: ApplicationStatus;
  vacancyId?: string;
  search?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<{ applications: JobApplication[]; count: number }> {
  const supabase = await createAdminClient();
  const { status, vacancyId, search, limit = 50, offset = 0 } = params;

  if (!tenantId) return { applications: [], count: 0 };

  let query = supabase
    .from('job_applications')
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, first_name, last_name, email)
    `, { count: 'exact' })
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (status) query = query.eq('status', status);
  if (vacancyId) query = query.eq('vacancy_id', vacancyId);
  if (search) {
    query = query.or(`first_name.ilike.%${search}%,last_name.ilike.%${search}%,email.ilike.%${search}%`);
  }

  const { data, error, count } = await query;

  if (error) {
    console.error('Error fetching all applications:', error);
    return { applications: [], count: 0 };
  }

  return { applications: (data || []) as JobApplication[], count: count || 0 };
}

/**
 * Update application status (admin)
 */
export async function updateApplicationStatus(
  id: string,
  input: UpdateApplicationInput
): Promise<{ application: JobApplication | null; error: string | null }> {
  const supabase = await createAdminClient();

  const updateData: Record<string, unknown> = { ...input };

  // Auto-set reviewed_at when status changes from submitted
  if (input.status && input.status !== 'submitted' && !updateData.reviewed_at) {
    updateData.reviewed_at = new Date().toISOString();
    updateData.reviewed_by = (await supabase.auth.getUser()).data.user?.id;
  }

  // Auto-set offer_sent_at when status becomes offered
  if (input.status === 'offered' && !updateData.offer_sent_at) {
    updateData.offer_sent_at = new Date().toISOString();
  }

  // Auto-set offer_accepted_at when status becomes accepted (if we add that status)
  if (input.status === 'offered' && input.offer_accepted_at) {
    updateData.offer_accepted_at = input.offer_accepted_at;
  }

  const { data, error } = await supabase
    .from('job_applications')
    .update(updateData)
    .eq('id', id)
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, first_name, last_name, email)
    `)
    .single();

  if (error) {
    console.error('Error updating application:', error);
    return { application: null, error: error.message };
  }

  // Revalidate admin paths
  const tenantId = data.vacancy?.tenant_id;
  if (tenantId) {
    revalidatePath(`/${tenantId}/admin/staff/recruitment`);
    revalidatePath(`/${tenantId}/admin/staff/recruitment/${data.vacancy_id}/applications`);
  }

  return { application: data as JobApplication, error: null };
}

/**
 * Bulk update application statuses (admin)
 */
export async function bulkUpdateApplications(
  ids: string[],
  status: ApplicationStatus,
  reviewNotes?: string
): Promise<{ success: number; failed: number; errors: string[] }> {
  const supabase = await createAdminClient();
  const user = (await supabase.auth.getUser()).data.user;
  const reviewerId = user?.id;

  let success = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const id of ids) {
    const updateData: Record<string, unknown> = {
      status,
      reviewed_by: reviewerId,
      reviewed_at: new Date().toISOString(),
    };

    if (reviewNotes) {
      updateData.review_notes = reviewNotes;
    }

    const { error } = await supabase
      .from('job_applications')
      .update(updateData)
      .eq('id', id);

    if (error) {
      failed++;
      errors.push(`${id}: ${error.message}`);
    } else {
      success++;
    }
  }

  return { success, failed, errors };
}

/**
 * Get application statistics for a vacancy
 */
export async function getApplicationStats(vacancyId: string, tenantId: string): Promise<{
  total: number;
  byStatus: Record<ApplicationStatus, number>;
}> {
  const supabase = await createAdminClient();

  // Verify vacancy belongs to tenant
  const { data: vacancy } = await supabase
    .from('job_vacancies')
    .select('id')
    .eq('id', vacancyId)
    .eq('tenant_id', tenantId)
    .single();

  if (!vacancy) {
    return { total: 0, byStatus: {} as Record<ApplicationStatus, number> };
  }

  const statuses: ApplicationStatus[] = [
    'submitted', 'under_review', 'shortlisted', 'interviewed', 'offered', 'rejected', 'withdrawn'
  ];

  const byStatus: Record<ApplicationStatus, number> = {} as Record<ApplicationStatus, number>;

  const [{ count: total }, ...statusCounts] = await Promise.all([
    supabase.from('job_applications').select('id', { count: 'exact', head: true }).eq('vacancy_id', vacancyId),
    ...statuses.map(status =>
      supabase.from('job_applications').select('id', { count: 'exact', head: true }).eq('vacancy_id', vacancyId).eq('status', status)
    ),
  ]);

  statuses.forEach((status, index) => {
    byStatus[status] = statusCounts[index].count || 0;
  });

  return { total: total || 0, byStatus };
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
  const supabase = await createAdminClient();
  const user = (await supabase.auth.getUser()).data.user;
  const reviewerId = user?.id;

  const updateData: Record<string, unknown> = {};

  // Set status
  updateData.status = status;

  // Add review notes if provided
  if (reviewNotes) {
    updateData.review_notes = reviewNotes;
  }

  // Auto-set reviewer info
  if (reviewerId) {
    updateData.reviewed_by = reviewerId;
    updateData.reviewed_at = new Date().toISOString();
  }

  // Auto-set interview_date if status is under_review
  if (status === 'under_review') {
    updateData.interview_date = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  }

  const { data, error } = await supabase
    .from('job_applications')
    .update(updateData)
    .eq('id', id)
    .select(`
      *,
      vacancy:job_vacancies(id, title, slug, type, tenant_id, department_id, location),
      reviewer:profiles!job_applications_reviewed_by_fkey(id, first_name, last_name, email)
    `)
    .single();

  if (error) {
    console.error('Error reviewing application:', error);
    return { application: null, error: error.message };
  }

  // Revalidate relevant paths
  const appData = data as JobApplication;
  const tenantId = appData.vacancy?.tenant_id;
  if (tenantId) {
    revalidatePath(`/${tenantId}/admin/staff/recruitment`);
    revalidatePath(`/${tenantId}/admin/staff/applicants`);
    if (appData.vacancy_id) {
      revalidatePath(`/${tenantId}/admin/staff/recruitment/${appData.vacancy_id}/applications`);
    }
  }

  return { application: data as JobApplication, error: null };
}
