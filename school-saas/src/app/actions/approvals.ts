'use server';

import { createClient } from '@/lib/supabase/server';
import {
  findTenantBySlug,
  insertApprovalRequestsBatch,
  isValidUuid,
  listApprovalRequestsByTenants,
  listApprovalWorkflowByApplicationId,
} from '@/lib/db/admissions-db';

export type ApprovalType = 'admission' | 'leave' | 'grade_change' | 'purchase' | 'fee_waiver' | 'custom';
export type ApprovalPriority = 'low' | 'medium' | 'high' | 'urgent';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

const VALID_APPROVAL_TYPES = new Set<ApprovalType>([
  'admission',
  'leave',
  'grade_change',
  'purchase',
  'fee_waiver',
  'custom',
]);
const VALID_APPROVAL_PRIORITIES = new Set<ApprovalPriority>(['low', 'medium', 'high', 'urgent']);

export interface ApprovalRequest {
  id: string;
  tenant_id: string;
  title: string;
  description: string | null;
  type: ApprovalType;
  priority: ApprovalPriority;
  status: ApprovalStatus;
  requester_id: string | null;
  requester_name: string | null;
  assignee_id: string | null;
  current_stage: string | null;
  notes: string | null;
  due_at: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ApprovalRequestDisplay {
  id: string;
  title: string;
  details: string;
  type: ApprovalType;
  priority: ApprovalPriority;
  stage: string;
  status: ApprovalStatus;
  date: string;
  due: string;
  requester: string;
  applicantId?: string | null;
  tenant_id: string;
}

/**
 * Create an approval request from public context (e.g., online applications)
 * Routes through admissions-db (PG primary + Supabase fallback) since no authenticated user session exists.
 */
export async function createApprovalRequestPublic(
  tenantId: string,
  payload: {
    title: string;
    description?: string;
    type: ApprovalType;
    priority?: ApprovalPriority;
    requester_name?: string;
    current_stage?: string;
    due_at?: string;
    notes?: string;
    metadata?: Record<string, unknown>;
  }
) {
  if (!isValidUuid(tenantId)) {
    return { success: false, error: 'Invalid tenant identifier.' };
  }
  const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 240) : '';
  if (!title) {
    return { success: false, error: 'Approval request title is required.' };
  }
  const type = VALID_APPROVAL_TYPES.has(payload.type) ? payload.type : 'admission';
  const priority =
    payload.priority && VALID_APPROVAL_PRIORITIES.has(payload.priority)
      ? payload.priority
      : 'medium';

  const [result] = await insertApprovalRequestsBatch([
    {
      tenant_id: tenantId,
      title,
      description: payload.description ? String(payload.description).slice(0, 2000) : null,
      type,
      priority,
      status: 'pending',
      requester_id: null,
      requester_name: payload.requester_name ? String(payload.requester_name).slice(0, 160) : 'Public User',
      current_stage: payload.current_stage ? String(payload.current_stage).slice(0, 160) : 'Stage 1: Initial Review',
      notes: payload.notes ? String(payload.notes).slice(0, 2000) : null,
      due_at: payload.due_at ?? null,
      metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
    },
  ]);

  if (!result || result.error || !result.data) {
    return { success: false, error: result?.error || 'Failed to create approval request.' };
  }
  return { success: true, data: result.data as unknown as ApprovalRequest };
}

/**
 * Get approval requests for an authenticated tenant and its authorized schools.
 * Accepts either a tenant UUID or URL slug for `tenantId`.
 */
export async function getApprovalRequests(tenantId: string, schoolIds: string[]) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: 'Authentication required.' };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, tenant_id')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile) {
    return { data: null, error: 'Unauthorized.' };
  }

  const rawTenant = typeof tenantId === 'string' ? tenantId.trim() : '';
  const uuidCandidate: string | null = rawTenant || null;
  let resolvedTenantId: string | null = null;
  if (isValidUuid(uuidCandidate)) {
    resolvedTenantId = uuidCandidate;
  } else if (rawTenant) {
    const tenantRes = await findTenantBySlug(rawTenant);
    if (tenantRes.data?.id) {
      resolvedTenantId = String(tenantRes.data.id);
    }
  }

  if (!resolvedTenantId) {
    return { data: [], error: null };
  }

  const candidateIds = Array.from(
    new Set([resolvedTenantId, ...(Array.isArray(schoolIds) ? schoolIds : [])].filter(isValidUuid))
  );

  let allowedTenantIds: string[] = [];
  if (profile.role === 'super_admin') {
    allowedTenantIds = candidateIds;
  } else if (profile.role === 'org_admin' && profile.tenant_id) {
    const { data: children } = await supabase
      .from('tenants')
      .select('id')
      .eq('parent_id', profile.tenant_id);
    const permitted = new Set<string>([
      String(profile.tenant_id),
      ...(children || []).map((c) => String(c.id)),
    ]);
    allowedTenantIds = candidateIds.filter((id) => permitted.has(id));
  } else if (
    profile.tenant_id &&
    (profile.role === 'school_admin' || profile.role === 'teacher' || profile.role === 'exam_officer')
  ) {
    allowedTenantIds = candidateIds.filter((id) => id === String(profile.tenant_id));
  }

  if (allowedTenantIds.length === 0) {
    return { data: [], error: null };
  }

  const { data, error } = await listApprovalRequestsByTenants(allowedTenantIds, supabase);
  if (error) return { data: null, error };
  return { data: (data || []) as unknown as ApprovalRequest[], error: null };
}

/**
 * Get approval requests for a specific applicant by application_id.
 * Used by the application status page and applicant detail view.
 */
export async function getApprovalWorkflowByApplicationId(
  tenantId: string,
  applicationId: string
) {
  if (!isValidUuid(tenantId) || !isValidUuid(applicationId)) {
    return { data: [] as ApprovalRequest[], error: null };
  }

  const { data, error } = await listApprovalWorkflowByApplicationId(tenantId, applicationId);
  if (error) return { data: null, error };
  return { data: (data || []) as unknown as ApprovalRequest[], error: null };
}

export async function createApprovalRequest(
  tenantId: string,
  payload: {
    title: string;
    description?: string;
    type: ApprovalType;
    priority?: ApprovalPriority;
    requester_name?: string;
    current_stage?: string;
    due_at?: string;
    notes?: string;
  }
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from('approval_requests')
    .insert({
      tenant_id: tenantId,
      title: payload.title,
      description: payload.description ?? null,
      type: payload.type,
      priority: payload.priority ?? 'medium',
      status: 'pending',
      requester_id: user?.id ?? null,
      requester_name: payload.requester_name ?? user?.user_metadata?.full_name ?? 'Unknown',
      current_stage: payload.current_stage ?? 'Stage 1: Initial Review',
      notes: payload.notes ?? null,
      due_at: payload.due_at ?? null,
    })
    .select()
    .single();

  if (error) return { success: false, error: error.message };
  return { success: true, data };
}

export async function resolveApprovalRequest(
  requestId: string,
  resolution: 'approved' | 'rejected',
  notes?: string
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { error } = await supabase
    .from('approval_requests')
    .update({
      status: resolution,
      resolved_at: new Date().toISOString(),
      resolved_by: user?.id ?? null,
      notes: notes ?? null,
    })
    .eq('id', requestId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteApprovalRequest(requestId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from('approval_requests')
    .delete()
    .eq('id', requestId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}
