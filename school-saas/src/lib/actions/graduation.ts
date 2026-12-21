'use server';

import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  assessStudentEligibility,
  canTransitionSessionStatus,
  getNextStudentLifecycleStatus,
  summarizeClearances,
  validateDualControl,
  type ClearanceStatus,
  type CompletionOutcome,
  type GraduationSessionStatus,
  type LifecyclePolicyRules,
  type LifecyclePolicyType,
} from '@/lib/graduation/eligibility-engine';
import { loadStudentMetricsBatch } from '@/lib/lifecycle/student-metrics';
import { revalidatePath } from 'next/cache';
import crypto from 'node:crypto';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface LifecyclePolicyRecord {
  id: string;
  tenant_id: string;
  policy_type: LifecyclePolicyType;
  name: string;
  stage_code: string | null;
  version: number;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  rule_payload: LifecyclePolicyRules;
  created_at: string;
  updated_at: string;
}

export interface GraduationSessionRecord {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  policy_id: string;
  name: string;
  graduation_type: string;
  stage_code: string;
  eligible_class_ids: string[];
  completion_period: string | null;
  approval_deadline: string | null;
  graduation_date: string | null;
  venue: string | null;
  status: GraduationSessionStatus;
  cancellation_reason: string | null;
  finalized_at: string | null;
  created_at: string;
}

export interface GraduationCandidateRecord {
  id: string;
  tenant_id: string;
  graduation_session_id: string;
  student_id: string;
  student_name?: string;
  admission_number?: string;
  class_name?: string;
  academic_year_id: string;
  class_id: string;
  stage_code: string;
  policy_id: string;
  academic_eligibility: string;
  clearance_summary: string;
  approval_status: string;
  eligibility_reasons: string[];
  policy_snapshot: Record<string, unknown>;
  results_snapshot: Record<string, unknown>;
  override_reason: string | null;
  verified_by: string | null;
  approved_by: string | null;
  is_finalized: boolean;
  finalized_at: string | null;
}

export interface CycleCompletionRecord {
  id: string;
  tenant_id: string;
  student_id: string;
  student_name?: string;
  class_name?: string;
  academic_year_id: string;
  class_id: string;
  stage_code: string;
  policy_id: string;
  automated_outcome: CompletionOutcome;
  final_outcome: CompletionOutcome;
  eligibility_reasons: string[];
  override_reason: string | null;
  verified_by: string | null;
  approved_by: string | null;
  is_finalized: boolean;
  finalized_at: string | null;
}

export interface GraduationCertificateRecord {
  id: string;
  tenant_id: string;
  candidate_id: string;
  student_id: string;
  student_name?: string;
  admission_number?: string | null;
  certificate_number: string;
  verification_code: string;
  template_key: string;
  programme_name: string;
  graduation_date: string;
  status: 'issued' | 'reissued' | 'revoked';
  reissued_from_id?: string | null;
  issued_at: string;
  revocation_reason: string | null;
}

export interface GraduationClearanceRecord {
  id: string;
  tenant_id: string;
  candidate_id: string;
  category: 'financial' | 'library' | 'laboratory' | 'administrative' | 'custom';
  label: string;
  status: ClearanceStatus;
  notes: string | null;
  cleared_by: string | null;
  cleared_at: string | null;
}

export interface GraduationWorkspaceMeta {
  actorId: string | null;
  academicYears: Array<{ id: string; name: string; is_current: boolean }>;
  classes: Array<{ id: string; name: string; sort_order: number }>;
  formalPolicies: LifecyclePolicyRecord[];
  stagePolicies: LifecyclePolicyRecord[];
  alumniStudentIds: string[];
  permissions: {
    canManagePolicies: boolean;
    canManageSessions: boolean;
    canVerifyEligibility: boolean;
    canManageClearance: boolean;
    canApproveDecisions: boolean;
    canIssueCertificates: boolean;
    canManageAlumni: boolean;
  };
}

// ─────────────────────────────────────────────────────────────
// LIFECYCLE POLICIES (shared for promotion, stage_completion, formal_graduation)
// ─────────────────────────────────────────────────────────────

export async function getLifecyclePolicies(
  tenantSlug: string,
  policyType?: LifecyclePolicyType,
): Promise<{ success: boolean; data: LifecyclePolicyRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'graduation.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], error: 'Tenant not found.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const params: unknown[] = [tenantId];
      let query = 'SELECT * FROM public.lifecycle_policies WHERE tenant_id = $1';
      if (policyType) {
        query += ' AND policy_type = $2';
        params.push(policyType);
      }
      query += ' ORDER BY policy_type ASC, name ASC, version DESC';
      const res = await pool.query(query, params);
      return { success: true, data: res.rows as LifecyclePolicyRecord[] };
    }

    let query = createAdminClient()
      .from('lifecycle_policies')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('policy_type', { ascending: true })
      .order('name', { ascending: true })
      .order('version', { ascending: false });
    if (policyType) query = query.eq('policy_type', policyType);
    const { data, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as LifecyclePolicyRecord[] };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}

export async function createLifecyclePolicy(
  tenantSlug: string,
  payload: {
    policy_type: LifecyclePolicyType;
    name: string;
    stage_code?: string | null;
    effective_from?: string;
    rule_payload: LifecyclePolicyRules;
  },
): Promise<{ success: boolean; policy?: LifecyclePolicyRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.policies.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const trimmedName = payload.name.trim();
  if (!trimmedName) {
    return { success: false, error: 'Policy name is required.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const versionRes = await pool.query(
      `SELECT COALESCE(MAX(version), 0)::int AS max_version
         FROM public.lifecycle_policies
        WHERE tenant_id = $1 AND policy_type = $2 AND name = $3`,
      [tenantId, payload.policy_type, trimmedName],
    );
    const nextVersion = (versionRes.rows[0]?.max_version ?? 0) + 1;

    const res = await pool.query(
      `INSERT INTO public.lifecycle_policies (
        tenant_id, policy_type, name, stage_code, version, effective_from, is_active, rule_payload, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, true, $7::jsonb, $8)
      RETURNING *`,
      [
        tenantId,
        payload.policy_type,
        trimmedName,
        payload.stage_code || null,
        nextVersion,
        payload.effective_from || new Date().toISOString().split('T')[0],
        JSON.stringify(payload.rule_payload),
        authorization.authContext.actorId,
      ],
    );

    revalidatePath(`/${tenantSlug}/admin/academics/graduation-rules`);
    revalidatePath(`/${tenantSlug}/admin/academics/promotion-rules`);
    revalidatePath(`/${tenantSlug}/admin/graduation/rules`);
    return { success: true, policy: res.rows[0] as LifecyclePolicyRecord };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
export async function updateLifecyclePolicy(
  tenantSlug: string,
  policyId: string,
  payload: {
    policy_type: LifecyclePolicyType;
    name: string;
    stage_code?: string | null;
    rule_payload: LifecyclePolicyRules;
  },
): Promise<{ success: boolean; policy?: LifecyclePolicyRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.policies.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!UUID_PATTERN.test(policyId)) return { success: false, error: 'Invalid policy identifier.' };
  const trimmedName = payload.name.trim();
  if (!trimmedName) return { success: false, error: 'Policy name is required.' };

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        'UPDATE public.lifecycle_policies SET policy_type = $1, name = $2, stage_code = $3, rule_payload = $4::jsonb, updated_at = NOW() WHERE id = $5 AND tenant_id = $6 RETURNING *',
        [payload.policy_type, trimmedName, payload.stage_code || null, JSON.stringify(payload.rule_payload), policyId, authorization.target.tenantId],
      );
      if (res.rows.length === 0) return { success: false, error: 'Policy not found for this school.' };
      revalidatePath('/' + tenantSlug + '/admin/academics/graduation-rules');
      revalidatePath('/' + tenantSlug + '/admin/academics/promotion-rules');
      revalidatePath('/' + tenantSlug + '/admin/graduation/rules');
      return { success: true, policy: res.rows[0] as LifecyclePolicyRecord };
    }

    const { data, error } = await createAdminClient()
      .from('lifecycle_policies')
      .update({
        policy_type: payload.policy_type,
        name: trimmedName,
        stage_code: payload.stage_code || null,
        rule_payload: payload.rule_payload,
        updated_at: new Date().toISOString(),
      })
      .eq('id', policyId)
      .eq('tenant_id', authorization.target.tenantId)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) return { success: false, error: 'Policy not found for this school.' };
    revalidatePath('/' + tenantSlug + '/admin/academics/graduation-rules');
    revalidatePath('/' + tenantSlug + '/admin/academics/promotion-rules');
    revalidatePath('/' + tenantSlug + '/admin/graduation/rules');
    return { success: true, policy: data as LifecyclePolicyRecord };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteLifecyclePolicy(
  tenantSlug: string,
  policyId: string,
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.policies.manage',
    requestedTenantSlug: tenantSlug,
  });
  if (!UUID_PATTERN.test(policyId)) return { success: false, error: 'Invalid policy identifier.' };

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        'DELETE FROM public.lifecycle_policies WHERE id = $1 AND tenant_id = $2 RETURNING id',
        [policyId, authorization.target.tenantId],
      );
      if (res.rows.length === 0) return { success: false, error: 'Policy not found for this school.' };
    } else {
      const { data, error } = await createAdminClient()
        .from('lifecycle_policies')
        .delete()
        .eq('id', policyId)
        .eq('tenant_id', authorization.target.tenantId)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) return { success: false, error: 'Policy not found for this school.' };
    }
    revalidatePath('/' + tenantSlug + '/admin/academics/graduation-rules');
    revalidatePath('/' + tenantSlug + '/admin/academics/promotion-rules');
    revalidatePath('/' + tenantSlug + '/admin/graduation/rules');
    return { success: true };
  } catch (err: any) {
    const message = String(err?.message || '');
    if (message.includes('foreign key') || message.includes('lifecycle_policies')) {
      return { success: false, error: 'This policy is already used by graduation records and cannot be deleted.' };
    }
    return { success: false, error: message || 'Could not delete policy.' };
  }
}

// GRADUATION SESSIONS
// ─────────────────────────────────────────────────────────────

export async function getGraduationSessions(
  tenantSlug: string,
): Promise<{ success: boolean; data: GraduationSessionRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'graduation.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], error: 'Tenant not found.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        'SELECT * FROM public.graduation_sessions WHERE tenant_id = $1 ORDER BY created_at DESC',
        [tenantId],
      );
      return { success: true, data: res.rows as GraduationSessionRecord[] };
    }

    const { data, error } = await createAdminClient()
      .from('graduation_sessions')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return { success: true, data: (data || []) as GraduationSessionRecord[] };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}

export async function createGraduationSession(
  tenantSlug: string,
  payload: {
    academic_year_id: string;
    policy_id: string;
    name: string;
    stage_code: string;
    eligible_class_ids?: string[];
    completion_period?: string | null;
    graduation_date?: string | null;
    venue?: string | null;
  },
): Promise<{ success: boolean; session?: GraduationSessionRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.sessions.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  if (!UUID_PATTERN.test(payload.academic_year_id) || !UUID_PATTERN.test(payload.policy_id)) {
    return { success: false, error: 'Invalid academic year or policy identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const yearCheck = await pool.query(
      'SELECT id FROM public.academic_years WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [payload.academic_year_id, tenantId],
    );
    if (yearCheck.rows.length === 0) {
      return { success: false, error: 'Academic year not found for this school.' };
    }

    const policyCheck = await pool.query(
      'SELECT id FROM public.lifecycle_policies WHERE id = $1 AND tenant_id = $2 AND policy_type = $3 LIMIT 1',
      [payload.policy_id, tenantId, 'formal_graduation'],
    );
    if (policyCheck.rows.length === 0) {
      return { success: false, error: 'Formal graduation policy not found for this school.' };
    }

    const res = await pool.query(
      `INSERT INTO public.graduation_sessions (
        tenant_id, academic_year_id, policy_id, name, graduation_type, stage_code,
        eligible_class_ids, completion_period, graduation_date, venue, status, created_by
      ) VALUES ($1, $2, $3, $4, 'formal_graduation', $5, $6::uuid[], $7, $8, $9, 'draft', $10)
      RETURNING *`,
      [
        tenantId,
        payload.academic_year_id,
        payload.policy_id,
        payload.name.trim(),
        payload.stage_code.trim(),
        payload.eligible_class_ids ?? [],
        payload.completion_period || null,
        payload.graduation_date || null,
        payload.venue || null,
        authorization.authContext.actorId,
      ],
    );

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true, session: res.rows[0] as GraduationSessionRecord };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function transitionGraduationSessionStatus(
  tenantSlug: string,
  sessionId: string,
  nextStatus: GraduationSessionStatus,
  cancellationReason?: string,
): Promise<{ success: boolean; error?: string }> {
  const permissionKey =
    nextStatus === 'finalized' || nextStatus === 'completed'
      ? 'graduation.decisions.approve'
      : 'graduation.sessions.manage';

  const authorization = await requireServerActionAuthorization({
    permission: permissionKey,
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  if (!UUID_PATTERN.test(sessionId)) {
    return { success: false, error: 'Invalid session identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const currentRes = await pool.query(
      'SELECT status FROM public.graduation_sessions WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [sessionId, tenantId],
    );
    if (currentRes.rows.length === 0) {
      return { success: false, error: 'Graduation session not found for this school.' };
    }

    const currentStatus = currentRes.rows[0].status as GraduationSessionStatus;
    if (!canTransitionSessionStatus(currentStatus, nextStatus)) {
      return {
        success: false,
        error: `Cannot move session from "${currentStatus}" to "${nextStatus}".`,
      };
    }

    await pool.query(
      `UPDATE public.graduation_sessions
          SET status = $3,
              cancellation_reason = COALESCE($4, cancellation_reason),
              finalized_at = CASE WHEN $3 = 'finalized' THEN NOW() ELSE finalized_at END,
              updated_at = NOW()
        WHERE id = $1 AND tenant_id = $2`,
      [sessionId, tenantId, nextStatus, nextStatus === 'cancelled' ? cancellationReason || null : null],
    );

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// GRADUATION CANDIDATES, VERIFICATION, CLEARANCE & APPROVAL
// ─────────────────────────────────────────────────────────────

export async function getGraduationCandidates(
  tenantSlug: string,
  sessionId?: string,
): Promise<{ success: boolean; data: GraduationCandidateRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'graduation.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], error: 'Tenant not found.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const params: unknown[] = [tenantId];
      let query = `
        SELECT gc.*,
               s.admission_number,
               COALESCE(p.full_name, s.first_name || ' ' || s.last_name) AS student_name,
               c.name AS class_name
          FROM public.graduation_candidates gc
          JOIN public.students s ON s.id = gc.student_id AND s.tenant_id = gc.tenant_id
          LEFT JOIN public.profiles p ON p.id = s.profile_id
          LEFT JOIN public.classes c ON c.id = gc.class_id AND c.tenant_id = gc.tenant_id
         WHERE gc.tenant_id = $1`;
      if (sessionId && UUID_PATTERN.test(sessionId)) {
        query += ' AND gc.graduation_session_id = $2';
        params.push(sessionId);
      }
      query += ' ORDER BY gc.created_at DESC';
      const res = await pool.query(query, params);
      return { success: true, data: res.rows as GraduationCandidateRecord[] };
    }

    let query = createAdminClient()
      .from('graduation_candidates')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });
    if (sessionId && UUID_PATTERN.test(sessionId)) {
      query = query.eq('graduation_session_id', sessionId);
    }
    const { data, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as GraduationCandidateRecord[] };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}

export async function verifyGraduationCandidate(
  tenantSlug: string,
  candidateId: string,
  decision: {
    outcome: 'verified' | 'exception_recommended' | 'deferred';
    override_reason?: string;
  },
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.eligibility.verify',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  if (!UUID_PATTERN.test(candidateId)) {
    return { success: false, error: 'Invalid candidate identifier.' };
  }

  if (decision.outcome === 'exception_recommended' && !decision.override_reason?.trim()) {
    return { success: false, error: 'An explanation is required when recommending an exception.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const check = await pool.query(
      'SELECT is_finalized FROM public.graduation_candidates WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [candidateId, tenantId],
    );
    if (check.rows.length === 0) {
      return { success: false, error: 'Graduation candidate not found for this school.' };
    }
    if (check.rows[0].is_finalized) {
      return { success: false, error: 'Finalized graduation records are immutable.' };
    }

    const nextApprovalStatus = decision.outcome === 'deferred' ? 'deferred' : 'verified';
    const nextEligibility =
      decision.outcome === 'exception_recommended' ? 'exception_recommended' : undefined;

    // Never modifies source grades or exam_marks — stores verification & optional reason only.
    await pool.query(
      `UPDATE public.graduation_candidates
          SET approval_status = $3,
              academic_eligibility = COALESCE($4, academic_eligibility),
              override_reason = COALESCE($5, override_reason),
              verified_by = $6,
              verified_at = NOW(),
              updated_at = NOW()
        WHERE id = $1 AND tenant_id = $2 AND is_finalized = false`,
      [
        candidateId,
        tenantId,
        nextApprovalStatus,
        nextEligibility ?? null,
        decision.override_reason?.trim() || null,
        authorization.authContext.actorId,
      ],
    );

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function updateGraduationClearance(
  tenantSlug: string,
  payload: {
    candidate_id: string;
    category: 'financial' | 'library' | 'laboratory' | 'administrative' | 'custom';
    label: string;
    status: ClearanceStatus;
    notes?: string;
  },
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.clearance.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  if (!UUID_PATTERN.test(payload.candidate_id)) {
    return { success: false, error: 'Invalid candidate identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const candidateCheck = await pool.query(
      'SELECT id FROM public.graduation_candidates WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [payload.candidate_id, tenantId],
    );
    if (candidateCheck.rows.length === 0) {
      return { success: false, error: 'Graduation candidate not found for this school.' };
    }

    await pool.query(
      `INSERT INTO public.graduation_clearances (
        tenant_id, candidate_id, category, label, status, notes, cleared_by, cleared_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      ON CONFLICT (tenant_id, candidate_id, category, label)
      DO UPDATE SET
        status = EXCLUDED.status,
        notes = EXCLUDED.notes,
        cleared_by = EXCLUDED.cleared_by,
        cleared_at = NOW(),
        updated_at = NOW()`,
      [
        tenantId,
        payload.candidate_id,
        payload.category,
        payload.label.trim(),
        payload.status,
        payload.notes?.trim() || null,
        authorization.authContext.actorId,
      ],
    );

    // Recompute independent clearance summary without touching academic eligibility
    const allClearances = await pool.query(
      'SELECT status FROM public.graduation_clearances WHERE tenant_id = $1 AND candidate_id = $2',
      [tenantId, payload.candidate_id],
    );
    const summary = summarizeClearances(
      allClearances.rows.map((r: { status: ClearanceStatus }) => r.status),
    );

    await pool.query(
      `UPDATE public.graduation_candidates
          SET clearance_summary = $3, updated_at = NOW()
        WHERE id = $1 AND tenant_id = $2 AND is_finalized = false`,
      [payload.candidate_id, tenantId, summary],
    );

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function finalizeGraduationCandidate(
  tenantSlug: string,
  candidateId: string,
  action: 'approve' | 'defer' | 'reject' | 'finalize',
  reason?: string,
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.decisions.approve',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.authContext.actorId;
  if (!UUID_PATTERN.test(candidateId)) {
    return { success: false, error: 'Invalid candidate identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const candidateRes = await client.query(
        'SELECT * FROM public.graduation_candidates WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
        [candidateId, tenantId],
      );
      if (candidateRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Graduation candidate not found for this school.' };
      }

      const candidate = candidateRes.rows[0];
      if (candidate.is_finalized) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Finalized graduation records are immutable.' };
      }

      const dualControlEnabled = Boolean(candidate.policy_snapshot?.dual_control);
      const dualCheck = validateDualControl(dualControlEnabled, candidate.verified_by, actorId);
      if (!dualCheck.ok) {
        await client.query('ROLLBACK');
        return { success: false, error: dualCheck.error };
      }

      const statusMap = {
        approve: 'approved',
        defer: 'deferred',
        reject: 'rejected',
        finalize: 'finalized',
      } as const;
      const nextStatus = statusMap[action];
      const isFinalizing = action === 'finalize';

      await client.query(
        `UPDATE public.graduation_candidates
            SET approval_status = $3,
                override_reason = COALESCE($4, override_reason),
                approved_by = $5,
                approved_at = NOW(),
                is_finalized = $6,
                finalized_at = CASE WHEN $6 THEN NOW() ELSE finalized_at END,
                updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [candidateId, tenantId, nextStatus, reason?.trim() || null, actorId, isFinalizing],
      );

      // Only finalized formal graduation updates student lifecycle_status to 'graduated'
      // (original student record & academic history are permanently preserved).
      if (isFinalizing) {
        const nextLifecycleStatus = getNextStudentLifecycleStatus('formal_graduation', true);
        const studentRes = await client.query(
          'SELECT lifecycle_status FROM public.students WHERE id = $1 AND tenant_id = $2 LIMIT 1',
          [candidate.student_id, tenantId],
        );
        const prevStatus = studentRes.rows[0]?.lifecycle_status ?? 'active';

        await client.query(
          `UPDATE public.students
              SET lifecycle_status = $3, lifecycle_updated_at = NOW()
            WHERE id = $1 AND tenant_id = $2`,
          [candidate.student_id, tenantId, nextLifecycleStatus],
        );

        await client.query(
          `INSERT INTO public.student_lifecycle_events (
            tenant_id, student_id, from_status, to_status, event_type,
            source_entity, source_id, reason, actor_id
          ) VALUES ($1, $2, $3, $4, 'formal_graduation_finalized', 'graduation_candidates', $5, $6, $7)`,
          [
            tenantId,
            candidate.student_id,
            prevStatus,
            nextLifecycleStatus,
            candidateId,
            reason?.trim() || 'Formal graduation decision finalized.',
            actorId,
          ],
        );
      }

      await client.query('COMMIT');
      revalidatePath(`/${tenantSlug}/admin/students/graduation`);
      revalidatePath(`/${tenantSlug}/admin/students`);
      return { success: true };
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// INTERMEDIATE ACADEMIC CYCLE COMPLETIONS (Primary 6, JSS 3, etc.)
// ─────────────────────────────────────────────────────────────

export async function getAcademicCycleCompletions(
  tenantSlug: string,
): Promise<{ success: boolean; data: CycleCompletionRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'graduation.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], error: 'Tenant not found.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT acc.*,
                COALESCE(p.full_name, s.first_name || ' ' || s.last_name) AS student_name,
                c.name AS class_name
           FROM public.academic_cycle_completions acc
           JOIN public.students s ON s.id = acc.student_id AND s.tenant_id = acc.tenant_id
           LEFT JOIN public.profiles p ON p.id = s.profile_id
           LEFT JOIN public.classes c ON c.id = acc.class_id AND c.tenant_id = acc.tenant_id
          WHERE acc.tenant_id = $1
          ORDER BY acc.created_at DESC`,
        [tenantId],
      );
      return { success: true, data: res.rows as CycleCompletionRecord[] };
    }

    const { data, error } = await createAdminClient()
      .from('academic_cycle_completions')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return { success: true, data: (data || []) as CycleCompletionRecord[] };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}

export async function finalizeAcademicCycleCompletion(
  tenantSlug: string,
  completionId: string,
  finalOutcome: CompletionOutcome,
  reason?: string,
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.decisions.approve',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.authContext.actorId;
  if (!UUID_PATTERN.test(completionId)) {
    return { success: false, error: 'Invalid completion record identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const checkRes = await pool.query(
      'SELECT * FROM public.academic_cycle_completions WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [completionId, tenantId],
    );
    if (checkRes.rows.length === 0) {
      return { success: false, error: 'Completion record not found for this school.' };
    }

    const record = checkRes.rows[0];
    if (record.is_finalized) {
      return { success: false, error: 'Finalized completion records are immutable.' };
    }

    const dualCheck = validateDualControl(
      Boolean(record.policy_snapshot?.dual_control),
      record.verified_by,
      actorId,
    );
    if (!dualCheck.ok) {
      return { success: false, error: dualCheck.error };
    }

    await pool.query(
      `UPDATE public.academic_cycle_completions
          SET final_outcome = $3,
              override_reason = COALESCE($4, override_reason),
              approved_by = $5,
              approved_at = NOW(),
              is_finalized = true,
              finalized_at = NOW(),
              updated_at = NOW()
        WHERE id = $1 AND tenant_id = $2`,
      [completionId, tenantId, finalOutcome, reason?.trim() || null, actorId],
    );

    // Intermediate stage completion intentionally preserves active student status!
    const preservedStatus = getNextStudentLifecycleStatus('stage_completion', true);
    await pool.query(
      `INSERT INTO public.student_lifecycle_events (
        tenant_id, student_id, from_status, to_status, event_type,
        source_entity, source_id, reason, actor_id
      ) VALUES ($1, $2, 'active', $3, 'stage_completion_finalized', 'academic_cycle_completions', $4, $5, $6)`,
      [
        tenantId,
        record.student_id,
        preservedStatus,
        completionId,
        reason?.trim() || `Academic stage ${record.stage_code} finalized as ${finalOutcome}.`,
        actorId,
      ],
    );

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// GRADUATION CERTIFICATES (distinct from transcripts; finalized-only)
// ─────────────────────────────────────────────────────────────

export async function getGraduationCertificates(
  tenantSlug: string,
): Promise<{ success: boolean; data: GraduationCertificateRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'graduation.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], error: 'Tenant not found.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT gc.*,
                COALESCE(p.full_name, TRIM(s.first_name || ' ' || s.last_name)) AS student_name,
                s.admission_number
           FROM public.graduation_certificates gc
           JOIN public.students s ON s.id = gc.student_id AND s.tenant_id = gc.tenant_id
           LEFT JOIN public.profiles p ON p.id = s.profile_id
          WHERE gc.tenant_id = $1
          ORDER BY gc.issued_at DESC`,
        [tenantId],
      );
      return { success: true, data: res.rows as GraduationCertificateRecord[] };
    }

    const { data, error } = await createAdminClient()
      .from('graduation_certificates')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('issued_at', { ascending: false });
    if (error) throw error;
    return { success: true, data: (data || []) as GraduationCertificateRecord[] };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}

export async function issueGraduationCertificate(
  tenantSlug: string,
  payload: {
    candidate_id: string;
    programme_name: string;
    graduation_date: string;
    template_key?: string;
    signatories?: Array<{ name: string; title: string }>;
  },
): Promise<{ success: boolean; certificate?: GraduationCertificateRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.certificates.issue',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  if (!UUID_PATTERN.test(payload.candidate_id)) {
    return { success: false, error: 'Invalid candidate identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const candidateRes = await pool.query(
      `SELECT id, student_id, is_finalized, approval_status
         FROM public.graduation_candidates
        WHERE id = $1 AND tenant_id = $2
        LIMIT 1`,
      [payload.candidate_id, tenantId],
    );
    if (candidateRes.rows.length === 0) {
      return { success: false, error: 'Graduation candidate not found for this school.' };
    }
    const candidate = candidateRes.rows[0];
    if (!candidate.is_finalized || candidate.approval_status !== 'finalized') {
      return {
        success: false,
        error: 'Certificates can only be issued after formal graduation is finalized.',
      };
    }

    const year = new Date(payload.graduation_date).getFullYear();
    const randomSuffix = crypto.randomBytes(4).toString('hex').toUpperCase();
    const certificateNumber = `CERT-${year}-${randomSuffix}`;
    const verificationCode = crypto.randomBytes(12).toString('hex');

    const res = await pool.query(
      `INSERT INTO public.graduation_certificates (
        tenant_id, candidate_id, student_id, certificate_number, verification_code,
        template_key, programme_name, graduation_date, signatories, status, issued_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, 'issued', $10)
      RETURNING *`,
      [
        tenantId,
        candidate.id,
        candidate.student_id,
        certificateNumber,
        verificationCode,
        payload.template_key || 'standard_graduation',
        payload.programme_name.trim(),
        payload.graduation_date,
        JSON.stringify(payload.signatories ?? []),
        authorization.authContext.actorId,
      ],
    );

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true, certificate: res.rows[0] as GraduationCertificateRecord };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// WORKSPACE METADATA, LIVE ENROLLMENT/ASSESSMENT, CLEARANCE READS
// & CERTIFICATE REISSUE / REVOKE / VERIFY
// ─────────────────────────────────────────────────────────────

export async function getGraduationWorkspaceMeta(
  tenantSlug: string,
): Promise<{ success: boolean; data: GraduationWorkspaceMeta; error?: string }> {
  const emptyPermissions = {
    canManagePolicies: false,
    canManageSessions: false,
    canVerifyEligibility: false,
    canManageClearance: false,
    canApproveDecisions: false,
    canIssueCertificates: false,
    canManageAlumni: false,
  };
  const empty: GraduationWorkspaceMeta = {
    actorId: null,
    academicYears: [],
    classes: [],
    formalPolicies: [],
    stagePolicies: [],
    alumniStudentIds: [],
    permissions: emptyPermissions,
  };

  const authorization = await authorizeServerAction({
    permission: 'graduation.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: empty, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: empty, error: 'Tenant not found.' };
  }

  const [
    polAuth,
    sessAuth,
    verAuth,
    clrAuth,
    appAuth,
    certAuth,
    alumAuth,
  ] = await Promise.all([
    authorizeServerAction({ permission: 'graduation.policies.manage', requestedTenantSlug: tenantSlug }),
    authorizeServerAction({ permission: 'graduation.sessions.manage', requestedTenantSlug: tenantSlug }),
    authorizeServerAction({ permission: 'graduation.eligibility.verify', requestedTenantSlug: tenantSlug }),
    authorizeServerAction({ permission: 'graduation.clearance.manage', requestedTenantSlug: tenantSlug }),
    authorizeServerAction({ permission: 'graduation.decisions.approve', requestedTenantSlug: tenantSlug }),
    authorizeServerAction({ permission: 'graduation.certificates.issue', requestedTenantSlug: tenantSlug }),
    authorizeServerAction({ permission: 'alumni.records.manage', requestedTenantSlug: tenantSlug }),
  ]);

  const permissions = {
    canManagePolicies: polAuth.ok,
    canManageSessions: sessAuth.ok,
    canVerifyEligibility: verAuth.ok,
    canManageClearance: clrAuth.ok,
    canApproveDecisions: appAuth.ok,
    canIssueCertificates: certAuth.ok,
    canManageAlumni: alumAuth.ok,
  };

  try {
    const pool = getPgPool();
    if (!pool) {
      return {
        success: false,
        data: { ...empty, actorId: authorization.authContext.actorId, permissions },
        error: 'Database connection unavailable.',
      };
    }

    const [yearsRes, classesRes] = await Promise.all([
      pool.query(
        `SELECT id, name, COALESCE(is_current, false) AS is_current
           FROM public.academic_years
          WHERE tenant_id = $1
          ORDER BY is_current DESC, start_date DESC, name DESC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, name, COALESCE(sort_order, 0) AS sort_order
           FROM public.classes
          WHERE tenant_id = $1
          ORDER BY sort_order ASC, name ASC`,
        [tenantId],
      ),
    ]);

    let formalPolicies: LifecyclePolicyRecord[] = [];
    let stagePolicies: LifecyclePolicyRecord[] = [];
    try {
      const polRes = await pool.query(
        `SELECT * FROM public.lifecycle_policies
          WHERE tenant_id = $1 AND is_active = true
            AND policy_type IN ('formal_graduation', 'stage_completion')
          ORDER BY policy_type ASC, name ASC, version DESC`,
        [tenantId],
      );
      const all = polRes.rows as LifecyclePolicyRecord[];
      formalPolicies = all.filter((p) => p.policy_type === 'formal_graduation');
      stagePolicies = all.filter((p) => p.policy_type === 'stage_completion');
    } catch {
      // Migration 055 not applied yet.
    }

    let alumniStudentIds: string[] = [];
    try {
      const alumRes = await pool.query(
        `SELECT student_id FROM public.alumni_profiles
          WHERE tenant_id = $1 AND student_id IS NOT NULL`,
        [tenantId],
      );
      alumniStudentIds = alumRes.rows.map((r: { student_id: string }) => r.student_id);
    } catch {
      // Migration 056 (alumni_profiles) is optional.
    }

    return {
      success: true,
      data: {
        actorId: authorization.authContext.actorId,
        academicYears: yearsRes.rows,
        classes: classesRes.rows,
        formalPolicies,
        stagePolicies,
        alumniStudentIds,
        permissions,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: { ...empty, actorId: authorization.authContext.actorId, permissions },
      error: err instanceof Error ? err.message : 'Could not load graduation metadata.',
    };
  }
}

export async function enrollAndAssessGraduationCandidates(
  tenantSlug: string,
  sessionId: string,
  classIdsOverride?: string[],
): Promise<{
  success: boolean;
  assessed?: number;
  eligible?: number;
  incomplete?: number;
  ineligible?: number;
  error?: string;
}> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.sessions.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  if (!UUID_PATTERN.test(sessionId)) {
    return { success: false, error: 'Invalid graduation session identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const sessionRes = await pool.query(
      `SELECT gs.*, lp.version AS policy_version, lp.rule_payload, lp.policy_type
         FROM public.graduation_sessions gs
         JOIN public.lifecycle_policies lp ON lp.id = gs.policy_id AND lp.tenant_id = gs.tenant_id
        WHERE gs.id = $1 AND gs.tenant_id = $2
        LIMIT 1`,
      [sessionId, tenantId],
    );
    if (sessionRes.rows.length === 0) {
      return { success: false, error: 'Graduation session or linked policy not found for this school.' };
    }

    const session = sessionRes.rows[0];
    if (session.status === 'finalized' || session.status === 'completed' || session.status === 'cancelled') {
      return { success: false, error: `Cannot assess candidates while session is "${session.status}".` };
    }

    const classIds = (
      classIdsOverride && classIdsOverride.length > 0
        ? classIdsOverride
        : (session.eligible_class_ids || [])
    ).filter((id: string) => UUID_PATTERN.test(id));

    if (classIds.length === 0) {
      return {
        success: false,
        error: 'Select at least one eligible class to enroll and assess graduation candidates.',
      };
    }

    const enrolledRes = await pool.query(
      `SELECT DISTINCT ON (s.id)
              s.id AS student_id,
              s.admission_number,
              COALESCE(s.lifecycle_status::text, 'active') AS lifecycle_status,
              c.id AS class_id,
              c.name AS class_name
         FROM public.class_enrollments ce
         JOIN public.students s ON s.id = ce.student_id AND s.tenant_id = ce.tenant_id
         JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
         JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
        WHERE ce.tenant_id = $1
          AND ce.academic_year_id = $2
          AND c.id = ANY($3::uuid[])
          AND COALESCE(ce.is_current, true) = true
          AND COALESCE(s.lifecycle_status::text, 'active') IN ('active', 'repeating', 'deferred', 'suspended')
        ORDER BY s.id`,
      [tenantId, session.academic_year_id, classIds],
    );

    if (enrolledRes.rows.length === 0) {
      return {
        success: false,
        error: 'No active enrolled students were found in the selected class(es) for this academic year.',
      };
    }

    const studentIds = enrolledRes.rows.map((r: { student_id: string }) => r.student_id);
    const admMap = new Map<string, string | null>();
    const lifecycleMap = new Map<string, string>();
    for (const r of enrolledRes.rows) {
      admMap.set(r.student_id, r.admission_number || null);
      lifecycleMap.set(r.student_id, r.lifecycle_status || 'active');
    }

    const metricsMap = await loadStudentMetricsBatch(pool, {
      tenantId,
      studentIds,
      admissionNumbersByStudentId: admMap,
      lifecycleByStudentId: lifecycleMap,
      academicYearId: session.academic_year_id,
    });

    const rules = (session.rule_payload || { thresholdMode: 'combined' }) as LifecyclePolicyRules;
    let eligible = 0;
    let incomplete = 0;
    let ineligible = 0;

    for (const row of enrolledRes.rows) {
      const m = metricsMap.get(row.student_id)!;
      const assessment = assessStudentEligibility(
        {
          studentId: row.student_id,
          averagePercentage: m.averagePercentage,
          gpa: m.gpa,
          attendanceRate: m.attendanceRate,
          creditsEarned: null,
          hasUnapprovedResults: m.hasUnapprovedResults,
          hasMissingResults: m.hasMissingResults,
          hasMalpracticeHold: m.hasMalpracticeHold,
          subjects: m.subjects.map((s) => ({
            subjectName: s.subjectName,
            score: s.score,
            maxScore: s.maxScore,
            isApproved: s.isApproved,
          })),
        },
        rules,
        {
          policyId: session.policy_id,
          version: Number(session.policy_version || 1),
          policyType: 'formal_graduation',
        },
      );

      if (assessment.academicEligibility === 'eligible') eligible += 1;
      else if (assessment.academicEligibility === 'ineligible') ineligible += 1;
      else incomplete += 1;

      await pool.query(
        `INSERT INTO public.graduation_candidates (
           tenant_id, graduation_session_id, student_id, academic_year_id, class_id, stage_code, policy_id,
           academic_eligibility, clearance_summary, approval_status,
           eligibility_reasons, policy_snapshot, results_snapshot
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', 'pending', $9::jsonb, $10::jsonb, $11::jsonb)
         ON CONFLICT (tenant_id, student_id, graduation_session_id)
         DO UPDATE SET
           academic_eligibility = EXCLUDED.academic_eligibility,
           eligibility_reasons = EXCLUDED.eligibility_reasons,
           policy_snapshot = EXCLUDED.policy_snapshot,
           results_snapshot = EXCLUDED.results_snapshot,
           updated_at = NOW()
         WHERE public.graduation_candidates.is_finalized = false`,
        [
          tenantId,
          sessionId,
          row.student_id,
          session.academic_year_id,
          row.class_id,
          session.stage_code || row.class_name,
          session.policy_id,
          assessment.academicEligibility,
          JSON.stringify(assessment.reasons),
          JSON.stringify(assessment.policySnapshot),
          JSON.stringify(assessment.resultsSnapshot),
        ],
      );
    }

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return {
      success: true,
      assessed: enrolledRes.rows.length,
      eligible,
      incomplete,
      ineligible,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to assess graduation candidates.',
    };
  }
}

export async function runStageCompletionAssessment(
  tenantSlug: string,
  payload: {
    academic_year_id: string;
    class_id: string;
    policy_id: string;
    stage_code: string;
  },
): Promise<{
  success: boolean;
  assessed?: number;
  completed?: number;
  incomplete?: number;
  repeating?: number;
  error?: string;
}> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.sessions.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  if (
    !UUID_PATTERN.test(payload.academic_year_id) ||
    !UUID_PATTERN.test(payload.class_id) ||
    !UUID_PATTERN.test(payload.policy_id)
  ) {
    return { success: false, error: 'Please choose a valid academic year, class, and stage completion policy.' };
  }

  const trimmedStage = payload.stage_code.trim();
  if (!trimmedStage) {
    return { success: false, error: 'Stage code (e.g., P6, JSS3) is required.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const polRes = await pool.query(
      `SELECT id, version, rule_payload
         FROM public.lifecycle_policies
        WHERE id = $1 AND tenant_id = $2 AND policy_type = 'stage_completion'
        LIMIT 1`,
      [payload.policy_id, tenantId],
    );
    if (polRes.rows.length === 0) {
      return { success: false, error: 'Stage completion policy not found for this school.' };
    }

    const clsRes = await pool.query(
      'SELECT id, name FROM public.classes WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [payload.class_id, tenantId],
    );
    if (clsRes.rows.length === 0) {
      return { success: false, error: 'Selected class not found for this school.' };
    }

    const enrolledRes = await pool.query(
      `SELECT DISTINCT ON (s.id)
              s.id AS student_id,
              s.admission_number,
              COALESCE(s.lifecycle_status::text, 'active') AS lifecycle_status
         FROM public.class_enrollments ce
         JOIN public.students s ON s.id = ce.student_id AND s.tenant_id = ce.tenant_id
         JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
        WHERE ce.tenant_id = $1
          AND ce.academic_year_id = $2
          AND sec.class_id = $3
          AND COALESCE(ce.is_current, true) = true
          AND COALESCE(s.lifecycle_status::text, 'active') IN ('active', 'repeating', 'deferred', 'suspended')
        ORDER BY s.id`,
      [tenantId, payload.academic_year_id, payload.class_id],
    );

    if (enrolledRes.rows.length === 0) {
      return { success: false, error: 'No active enrolled students found in that class and academic year.' };
    }

    const studentIds = enrolledRes.rows.map((r: { student_id: string }) => r.student_id);
    const admMap = new Map<string, string | null>();
    const lifecycleMap = new Map<string, string>();
    for (const r of enrolledRes.rows) {
      admMap.set(r.student_id, r.admission_number || null);
      lifecycleMap.set(r.student_id, r.lifecycle_status || 'active');
    }

    const metricsMap = await loadStudentMetricsBatch(pool, {
      tenantId,
      studentIds,
      admissionNumbersByStudentId: admMap,
      lifecycleByStudentId: lifecycleMap,
      academicYearId: payload.academic_year_id,
      className: String(clsRes.rows[0].name),
    });

    const rules = (polRes.rows[0].rule_payload || { thresholdMode: 'percentage' }) as LifecyclePolicyRules;
    let completed = 0;
    let incomplete = 0;
    let repeating = 0;

    for (const row of enrolledRes.rows) {
      const m = metricsMap.get(row.student_id)!;
      const assessment = assessStudentEligibility(
        {
          studentId: row.student_id,
          averagePercentage: m.averagePercentage,
          gpa: m.gpa,
          attendanceRate: m.attendanceRate,
          creditsEarned: null,
          hasUnapprovedResults: m.hasUnapprovedResults,
          hasMissingResults: m.hasMissingResults,
          hasMalpracticeHold: m.hasMalpracticeHold,
          subjects: m.subjects.map((s) => ({
            subjectName: s.subjectName,
            score: s.score,
            maxScore: s.maxScore,
            isApproved: s.isApproved,
          })),
        },
        rules,
        {
          policyId: payload.policy_id,
          version: Number(polRes.rows[0].version || 1),
          policyType: 'stage_completion',
        },
      );

      if (assessment.completionOutcome === 'completed') completed += 1;
      else if (assessment.completionOutcome === 'repeating') repeating += 1;
      else incomplete += 1;

      // Avoid duplicating an existing finalized record or stacking duplicates for unfinalized runs
      const existing = await pool.query(
        `SELECT id, is_finalized FROM public.academic_cycle_completions
          WHERE tenant_id = $1 AND student_id = $2 AND academic_year_id = $3 AND class_id = $4
          ORDER BY created_at DESC LIMIT 1`,
        [tenantId, row.student_id, payload.academic_year_id, payload.class_id],
      );

      if (existing.rows.length > 0 && existing.rows[0].is_finalized) {
        continue;
      }

      if (existing.rows.length > 0) {
        await pool.query(
          `UPDATE public.academic_cycle_completions
              SET stage_code = $2,
                  policy_id = $3,
                  automated_outcome = $4,
                  final_outcome = $4,
                  eligibility_reasons = $5::jsonb,
                  policy_snapshot = $6::jsonb,
                  results_snapshot = $7::jsonb,
                  updated_at = NOW()
            WHERE id = $1 AND is_finalized = false`,
          [
            existing.rows[0].id,
            trimmedStage,
            payload.policy_id,
            assessment.completionOutcome,
            JSON.stringify(assessment.reasons),
            JSON.stringify(assessment.policySnapshot),
            JSON.stringify(assessment.resultsSnapshot),
          ],
        );
      } else {
        await pool.query(
          `INSERT INTO public.academic_cycle_completions (
             tenant_id, student_id, academic_year_id, class_id, stage_code, policy_id,
             automated_outcome, final_outcome, eligibility_reasons, policy_snapshot, results_snapshot
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8::jsonb, $9::jsonb, $10::jsonb)`,
          [
            tenantId,
            row.student_id,
            payload.academic_year_id,
            payload.class_id,
            trimmedStage,
            payload.policy_id,
            assessment.completionOutcome,
            JSON.stringify(assessment.reasons),
            JSON.stringify(assessment.policySnapshot),
            JSON.stringify(assessment.resultsSnapshot),
          ],
        );
      }
    }

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return {
      success: true,
      assessed: enrolledRes.rows.length,
      completed,
      incomplete,
      repeating,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to run stage completion assessment.',
    };
  }
}

export async function getCandidateClearances(
  tenantSlug: string,
  candidateId: string,
): Promise<{ success: boolean; data: GraduationClearanceRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'graduation.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], error: authorization.error };
  }

  if (!UUID_PATTERN.test(candidateId)) {
    return { success: false, data: [], error: 'Invalid candidate identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database connection unavailable.' };
    const res = await pool.query(
      `SELECT * FROM public.graduation_clearances
        WHERE tenant_id = $1 AND candidate_id = $2
        ORDER BY category ASC, label ASC`,
      [authorization.target.tenantId, candidateId],
    );
    return { success: true, data: res.rows as GraduationClearanceRecord[] };
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Could not load clearances.',
    };
  }
}

export async function revokeGraduationCertificate(
  tenantSlug: string,
  certificateId: string,
  reason: string,
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.certificates.issue',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const trimmedReason = reason.trim();
  if (!UUID_PATTERN.test(certificateId)) {
    return { success: false, error: 'Invalid certificate identifier.' };
  }
  if (!trimmedReason) {
    return { success: false, error: 'A revocation reason is required.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const res = await pool.query(
      `UPDATE public.graduation_certificates
          SET status = 'revoked',
              revocation_reason = $3,
              revoked_by = $4,
              revoked_at = NOW()
        WHERE id = $1 AND tenant_id = $2 AND status <> 'revoked'
        RETURNING id`,
      [certificateId, tenantId, trimmedReason, authorization.authContext.actorId],
    );

    if (res.rows.length === 0) {
      return { success: false, error: 'Certificate not found or already revoked.' };
    }

    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Could not revoke certificate.',
    };
  }
}

export async function reissueGraduationCertificate(
  tenantSlug: string,
  certificateId: string,
  reason: string,
): Promise<{ success: boolean; certificate?: GraduationCertificateRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'graduation.certificates.issue',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.authContext.actorId;
  const trimmedReason = reason.trim();
  if (!UUID_PATTERN.test(certificateId)) {
    return { success: false, error: 'Invalid certificate identifier.' };
  }
  if (!trimmedReason) {
    return { success: false, error: 'A reason is required to reissue a certificate.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const prevRes = await client.query(
      'SELECT * FROM public.graduation_certificates WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
      [certificateId, tenantId],
    );
    if (prevRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Original certificate not found for this school.' };
    }

    const prev = prevRes.rows[0];
    if (prev.status !== 'revoked') {
      await client.query(
        `UPDATE public.graduation_certificates
            SET status = 'revoked',
                revocation_reason = $3,
                revoked_by = $4,
                revoked_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [certificateId, tenantId, `Superseded by reissue: ${trimmedReason}`, actorId],
      );
    }

    const year = new Date(prev.graduation_date).getFullYear() || new Date().getFullYear();
    const certificateNumber = `CERT-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const verificationCode = crypto.randomBytes(12).toString('hex');

    const insertRes = await client.query(
      `INSERT INTO public.graduation_certificates (
         tenant_id, candidate_id, student_id, certificate_number, verification_code,
         template_key, programme_name, graduation_date, signatories, status,
         reissued_from_id, issued_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, 'reissued', $10, $11)
       RETURNING *`,
      [
        tenantId,
        prev.candidate_id,
        prev.student_id,
        certificateNumber,
        verificationCode,
        prev.template_key || 'standard_graduation',
        prev.programme_name,
        prev.graduation_date,
        JSON.stringify(prev.signatories || []),
        certificateId,
        actorId,
      ],
    );

    await client.query('COMMIT');
    revalidatePath(`/${tenantSlug}/admin/students/graduation`);
    return { success: true, certificate: insertRes.rows[0] as GraduationCertificateRecord };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Could not reissue certificate.',
    };
  } finally {
    client.release();
  }
}

export async function verifyGraduationCertificateCode(
  tenantSlug: string,
  codeOrNumber: string,
): Promise<{ success: boolean; found?: boolean; certificate?: GraduationCertificateRecord; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'graduation.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  const needle = codeOrNumber.trim();
  if (!needle) {
    return { success: false, error: 'Enter a certificate number or verification code.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const res = await pool.query(
      `SELECT gc.*,
              COALESCE(p.full_name, TRIM(s.first_name || ' ' || s.last_name)) AS student_name,
              s.admission_number
         FROM public.graduation_certificates gc
         JOIN public.students s ON s.id = gc.student_id AND s.tenant_id = gc.tenant_id
         LEFT JOIN public.profiles p ON p.id = s.profile_id
        WHERE gc.tenant_id = $1
          AND (LOWER(gc.verification_code) = LOWER($2) OR LOWER(gc.certificate_number) = LOWER($2))
        LIMIT 1`,
      [authorization.target.tenantId, needle],
    );

    if (res.rows.length === 0) {
      return { success: true, found: false };
    }
    return { success: true, found: true, certificate: res.rows[0] as GraduationCertificateRecord };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Verification lookup failed.',
    };
  }
}

