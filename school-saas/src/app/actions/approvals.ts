'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export type ApprovalType = 'admission' | 'leave' | 'grade_change' | 'purchase' | 'fee_waiver' | 'custom';
export type ApprovalPriority = 'low' | 'medium' | 'high' | 'urgent';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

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
 * Uses admin client since no authenticated user session exists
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
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from('approval_requests')
    .insert({
      tenant_id: tenantId,
      title: payload.title,
      description: payload.description ?? null,
      type: payload.type,
      priority: payload.priority ?? 'medium',
      status: 'pending',
      requester_id: null, // No authenticated user in public context
      requester_name: payload.requester_name ?? 'Public User',
      current_stage: payload.current_stage ?? 'Stage 1: Initial Review',
      notes: payload.notes ?? null,
      due_at: payload.due_at ?? null,
      metadata: payload.metadata ?? {},
    })
    .select()
    .single();

  if (error) return { success: false, error: error.message };
  return { success: true, data: data as ApprovalRequest };
}

/**
 * Get approval requests for a tenant and its schools
 * Uses admin client for server-side operations (no user session required in some contexts)
 */
export async function getApprovalRequests(tenantId: string, schoolIds: string[]) {
  // Use admin client for server-side operations
  const supabase = createAdminClient();

  const allTenantIds = [tenantId, ...schoolIds].filter(id => id);

  const { data, error } = await supabase
    .from('approval_requests')
    .select('*')
    .in('tenant_id', allTenantIds.length > 0 ? allTenantIds : [tenantId])
    .order('created_at', { ascending: false });

  if (error) return { data: null, error: error.message };
  return { data: data as ApprovalRequest[], error: null };
}

/**
 * Get approval requests for a specific applicant by application_id
 * This is useful for the application status page to show the approval workflow
 */
export async function getApprovalWorkflowByApplicationId(
  tenantId: string,
  applicationId: string
) {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from('approval_requests')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('metadata->application_id', applicationId)
    .order('created_at', { ascending: true });

  if (error) return { data: null, error: error.message };
  return { data: data as ApprovalRequest[], error: null };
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
