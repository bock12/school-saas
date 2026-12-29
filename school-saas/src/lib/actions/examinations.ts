'use server';

import crypto from 'node:crypto';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import {
  type AssessmentComponentRecord,
  type ExamMarkComponentInput,
  type ExamMarkComponentRecord,
  computeScoresFromConfiguredComponents,
  isValidCategory,
  synthesizeComponentsFromLegacyRule,
} from '@/lib/academics/assessment-scoring';
import { readOfficerSignaturesByTenantId } from '@/lib/actions/officer-signatures';
import { sanitizeSignatureDataUrl } from '@/lib/types/officer-signatures';

function getErrorMessage(err: unknown, fallback = 'Unexpected error occurred.'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export type { AssessmentComponentRecord, ExamMarkComponentInput, ExamMarkComponentRecord };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === '42703') return true;
  const msg = String(e.message || '');
  return msg.includes('does not exist') && (msg.includes('relation') || msg.includes('column'));
}

function validUuidOrNull(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return UUID_PATTERN.test(trimmed) ? trimmed : null;
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export interface ExamSessionRecord {
  id: string;
  tenant_id: string;
  name: string;
  academic_year: string;
  term: string;
  type: string;
  mode: string;
  weightage: string;
  start_date: string | null;
  end_date: string | null;
  status: string;
  classes_count: number;
  candidates_count: number;
  clearance_required: boolean;
  mark_deadline: string | null;
  assessment_rule_id?: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExamScheduleRecord {
  id: string;
  session_id: string;
  tenant_id: string;
  class_name: string;
  subject_id: string | null;
  subject_name: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  room_number: string | null;
  invigilator_name: string | null;
  status: string;
  created_at: string;
}

export interface ExamApprovalRecord {
  id: string;
  session_id: string | null;
  tenant_id: string;
  subject_id: string | null;
  subject_name: string;
  class_name: string;
  marks_entered_by: string | null;
  hod_approved: boolean;
  hod_approved_by: string | null;
  hod_approved_at: string | null;
  principal_approved: boolean;
  principal_approved_by: string | null;
  principal_approved_at: string | null;
  status: string;
  created_at: string;
}

export interface ExamMalpracticeRecord {
  id: string;
  session_id: string | null;
  student_id: string | null;
  student_name: string;
  exam_schedule_id: string | null;
  subject_name: string;
  class_name: string | null;
  candidate_no: string | null;
  hall_name: string | null;
  offense_type: string;
  description: string | null;
  reported_by: string | null;
  status: string;
  resolution: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  resolved: boolean | null;
  reported_at: string;
  created_at: string;
}

export interface ExamAppealRecord {
  id: string;
  session_id: string | null;
  tenant_id: string;
  student_name: string;
  subject_name: string;
  original_score: number | null;
  requested_score: number | null;
  reason: string | null;
  status: string;
  created_at: string;
}

export interface ExamSessionPayload {
  name: string;
  academic_year: string;
  term: string;
  type?: string;
  mode?: string;
  weightage?: string;
  start_date?: string | null;
  end_date?: string | null;
  status?: string;
  clearance_required?: boolean;
  mark_deadline?: string | null;
  assessment_rule_id?: string | null;
}

export interface ExamSchedulePayload {
  session_id: string;
  class_name: string;
  subject_id?: string | null;
  subject_name: string;
  exam_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  room_number?: string | null;
  invigilator_name?: string | null;
  status?: string;
}

// ─────────────────────────────────────────────────────────────
// EXAM SESSIONS ACTIONS
// ─────────────────────────────────────────────────────────────

export async function getExamSessions(
  tenantSlug: string,
  filters: { search?: string; status?: string; academic_year?: string; term?: string } = {}
): Promise<{ success: boolean; data: ExamSessionRecord[]; total: number; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], total: 0, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], total: 0, error: 'Tenant not found.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const conditions: string[] = ['tenant_id = $1'];
      const params: unknown[] = [tenantId];
      let pIdx = 2;

      if (filters.search) {
        conditions.push(`(name ILIKE $${pIdx} OR type ILIKE $${pIdx})`);
        params.push(`%${filters.search}%`);
        pIdx++;
      }
      if (filters.status) {
        conditions.push(`status = $${pIdx}`);
        params.push(filters.status);
        pIdx++;
      }
      if (filters.academic_year) {
        conditions.push(`academic_year = $${pIdx}`);
        params.push(filters.academic_year);
        pIdx++;
      }
      if (filters.term) {
        conditions.push(`term = $${pIdx}`);
        params.push(filters.term);
        pIdx++;
      }

      const where = conditions.join(' AND ');

      const countRes = await pool.query(`SELECT COUNT(*) FROM exam_sessions WHERE ${where}`, params);
      const total = parseInt(countRes.rows[0].count);

      const dataRes = await pool.query(
        `SELECT * FROM exam_sessions WHERE ${where} ORDER BY created_at DESC`,
        params
      );

      const formatted = dataRes.rows.map((row: Record<string, unknown>) => ({
        ...row,
        start_date: row.start_date instanceof Date ? row.start_date.toISOString().split('T')[0] : row.start_date,
        end_date: row.end_date instanceof Date ? row.end_date.toISOString().split('T')[0] : row.end_date,
        mark_deadline: row.mark_deadline instanceof Date ? row.mark_deadline.toISOString() : row.mark_deadline,
        approved_at: row.approved_at instanceof Date ? row.approved_at.toISOString() : row.approved_at,
        created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
        updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
      })) as ExamSessionRecord[];

      return { success: true, data: formatted, total };
    }

    let query = createAdminClient()
      .from('exam_sessions')
      .select('*', { count: 'exact' })
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (filters.search) query = query.ilike('name', `%${filters.search.replace(/[,()%*\\]/g, '').trim().slice(0, 100)}%`);
    if (filters.status) query = query.eq('status', filters.status);
    if (filters.academic_year) query = query.eq('academic_year', filters.academic_year);
    if (filters.term) query = query.eq('term', filters.term);

    const { data, count, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as unknown as ExamSessionRecord[], total: count || 0 };
  } catch (err: unknown) {
    console.error('getExamSessions error:', err);
    return { success: false, data: [], total: 0, error: getErrorMessage(err) };
  }
}

export async function createExamSession(
  tenantSlug: string,
  payload: ExamSessionPayload
): Promise<{ success: boolean; session?: ExamSessionRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.sessions.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    let resolvedRuleId: string | null = null;
    if (payload.assessment_rule_id) {
      const candidateRuleId = validUuidOrNull(payload.assessment_rule_id);
      if (!candidateRuleId) {
        return { success: false, error: 'Invalid assessment scheme identifier.' };
      }
      try {
        const ruleCheck = await pool.query(
          `SELECT id FROM public.assessment_rules WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [candidateRuleId, tenantId]
        );
        if (ruleCheck.rows.length === 0) {
          return { success: false, error: 'Selected assessment scheme does not belong to this school.' };
        }
        resolvedRuleId = candidateRuleId;
      } catch (err) {
        if (isMissingSchemaError(err)) {
          return {
            success: false,
            error: 'Run migration 065_customizable_assessment_components.sql before linking an assessment scheme.',
          };
        }
        throw err;
      }
    }

    let res;
    try {
      res = await pool.query(
        `INSERT INTO exam_sessions (
          tenant_id, name, academic_year, term, type, mode, weightage,
          start_date, end_date, status, clearance_required, mark_deadline,
          assessment_rule_id, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING *`,
        [
          tenantId,
          payload.name.trim(),
          payload.academic_year.trim(),
          payload.term.trim(),
          payload.type || 'EXAM',
          payload.mode || 'OFFLINE',
          payload.weightage || '-',
          payload.start_date || null,
          payload.end_date || null,
          payload.status || 'Upcoming',
          payload.clearance_required ?? true,
          payload.mark_deadline || null,
          resolvedRuleId,
          authorization.user.id,
        ]
      );
    } catch (insertErr) {
      if (!isMissingSchemaError(insertErr) || resolvedRuleId) {
        throw insertErr;
      }
      res = await pool.query(
        `INSERT INTO exam_sessions (
          tenant_id, name, academic_year, term, type, mode, weightage,
          start_date, end_date, status, clearance_required, mark_deadline, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        RETURNING *`,
        [
          tenantId,
          payload.name.trim(),
          payload.academic_year.trim(),
          payload.term.trim(),
          payload.type || 'EXAM',
          payload.mode || 'OFFLINE',
          payload.weightage || '-',
          payload.start_date || null,
          payload.end_date || null,
          payload.status || 'Upcoming',
          payload.clearance_required ?? true,
          payload.mark_deadline || null,
          authorization.user.id,
        ]
      );
    }

    const session = res.rows[0];
    revalidatePath(`/${tenantSlug}/admin/academics/examinations`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/list`);

    return { success: true, session };
  } catch (err: unknown) {
    console.error('createExamSession error:', err);
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function updateExamSession(
  tenantSlug: string,
  sessionId: string,
  payload: Partial<ExamSessionPayload>
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.sessions.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let pIdx = 1;

    if (payload.name !== undefined) { sets.push(`name = $${pIdx++}`); params.push(payload.name.trim()); }
    if (payload.academic_year !== undefined) { sets.push(`academic_year = $${pIdx++}`); params.push(payload.academic_year.trim()); }
    if (payload.term !== undefined) { sets.push(`term = $${pIdx++}`); params.push(payload.term.trim()); }
    if (payload.type !== undefined) { sets.push(`type = $${pIdx++}`); params.push(payload.type); }
    if (payload.mode !== undefined) { sets.push(`mode = $${pIdx++}`); params.push(payload.mode); }
    if (payload.weightage !== undefined) { sets.push(`weightage = $${pIdx++}`); params.push(payload.weightage); }
    if (payload.start_date !== undefined) { sets.push(`start_date = $${pIdx++}`); params.push(payload.start_date); }
    if (payload.end_date !== undefined) { sets.push(`end_date = $${pIdx++}`); params.push(payload.end_date); }
    if (payload.status !== undefined) { sets.push(`status = $${pIdx++}`); params.push(payload.status); }
    if (payload.clearance_required !== undefined) { sets.push(`clearance_required = $${pIdx++}`); params.push(payload.clearance_required); }
    if (payload.mark_deadline !== undefined) { sets.push(`mark_deadline = $${pIdx++}`); params.push(payload.mark_deadline); }

    if (payload.assessment_rule_id !== undefined) {
      if (payload.assessment_rule_id === null || payload.assessment_rule_id === '') {
        sets.push(`assessment_rule_id = $${pIdx++}`);
        params.push(null);
      } else {
        const candidateRuleId = validUuidOrNull(payload.assessment_rule_id);
        if (!candidateRuleId) {
          return { success: false, error: 'Invalid assessment scheme identifier.' };
        }
        const ruleCheck = await pool.query(
          `SELECT id FROM public.assessment_rules WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [candidateRuleId, tenantId]
        );
        if (ruleCheck.rows.length === 0) {
          return { success: false, error: 'Selected assessment scheme does not belong to this school.' };
        }
        sets.push(`assessment_rule_id = $${pIdx++}`);
        params.push(candidateRuleId);
      }
    }

    params.push(sessionId, tenantId);

    await pool.query(
      `UPDATE exam_sessions SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
      params
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/list`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function deleteExamSession(
  tenantSlug: string,
  sessionId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.sessions.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    await pool.query(
      'DELETE FROM exam_sessions WHERE id = $1 AND tenant_id = $2',
      [sessionId, tenantId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/list`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM SCHEDULES ACTIONS
// ─────────────────────────────────────────────────────────────

export async function getExamSchedules(
  tenantSlug: string,
  sessionId?: string
): Promise<{ success: boolean; data: ExamScheduleRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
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
      let query = 'SELECT * FROM exam_schedules WHERE tenant_id = $1';
      const params: unknown[] = [tenantId];
      if (sessionId) {
        query += ' AND session_id = $2';
        params.push(sessionId);
      }
      query += ' ORDER BY exam_date ASC, start_time ASC';
      const res = await pool.query(query, params);
      return { success: true, data: res.rows };
    }

    let query = createAdminClient()
      .from('exam_schedules')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('exam_date', { ascending: true });

    if (sessionId) query = query.eq('session_id', sessionId);

    const { data, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as unknown as ExamScheduleRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

export async function createExamSchedule(
  tenantSlug: string,
  payload: ExamSchedulePayload
): Promise<{ success: boolean; schedule?: ExamScheduleRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.schedules.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const sessionCheck = await pool.query(
      'SELECT id FROM exam_sessions WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [payload.session_id, tenantId]
    );
    if (sessionCheck.rows.length === 0) {
      return { success: false, error: 'Exam session not found for this school.' };
    }

    const res = await pool.query(
      `INSERT INTO exam_schedules (
        session_id, tenant_id, class_name, subject_id, subject_name,
        exam_date, start_time, end_time, room_number, invigilator_name, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        payload.session_id,
        tenantId,
        payload.class_name,
        payload.subject_id || null,
        payload.subject_name,
        payload.exam_date || null,
        payload.start_time || null,
        payload.end_time || null,
        payload.room_number || null,
        payload.invigilator_name || null,
        payload.status || 'Scheduled',
      ]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/timetable`);

    return { success: true, schedule: res.rows[0] };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM APPROVALS & MODERATION ACTIONS
// ─────────────────────────────────────────────────────────────

export async function getExamApprovals(
  tenantSlug: string,
  sessionId?: string
): Promise<{ success: boolean; data: ExamApprovalRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.moderate',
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
      let query = 'SELECT * FROM exam_results_approval WHERE tenant_id = $1';
      const params: unknown[] = [tenantId];
      if (sessionId) {
        query += ' AND session_id = $2';
        params.push(sessionId);
      }
      query += ' ORDER BY submitted_at DESC';
      const res = await pool.query(query, params);
      return { success: true, data: res.rows };
    }

    let query = createAdminClient()
      .from('exam_results_approval')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('submitted_at', { ascending: false });

    if (sessionId) query = query.eq('session_id', sessionId);

    const { data, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as unknown as ExamApprovalRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

export async function approveExamResult(
  tenantSlug: string,
  approvalId: string,
  approvalType: 'hod' | 'principal'
): Promise<{ success: boolean; error?: string }> {
  const permissionKey = approvalType === 'hod' ? 'exams.results.moderate' : 'exams.results.approve';
  const authorization = await requireServerActionAuthorization({
    permission: permissionKey,
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const userId = authorization.authContext.actorId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const now = new Date().toISOString();

    if (approvalType === 'hod') {
      await pool.query(
        `UPDATE exam_results_approval
         SET hod_approved = true,
             hod_approved_by = $3,
             hod_approved_at = $4,
             status = CASE WHEN principal_approved THEN 'Approved' ELSE status END
         WHERE id = $1 AND tenant_id = $2`,
        [approvalId, tenantId, userId, now]
      );
    } else {
      await pool.query(
        `UPDATE exam_results_approval
         SET principal_approved = true,
             principal_approved_by = $3,
             principal_approved_at = $4,
             status = CASE WHEN hod_approved THEN 'Approved' ELSE status END
         WHERE id = $1 AND tenant_id = $2`,
        [approvalId, tenantId, userId, now]
      );
    }

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/approval`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/moderation`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM MALPRACTICES ACTIONS
// ─────────────────────────────────────────────────────────────

export async function getExamMalpractices(
  tenantSlug: string,
  sessionId?: string
): Promise<{ success: boolean; data: ExamMalpracticeRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.malpractice.manage',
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
      let query = 'SELECT * FROM exam_malpractices WHERE tenant_id = $1';
      const params: unknown[] = [tenantId];
      if (sessionId) {
        query += ' AND session_id = $2';
        params.push(sessionId);
      }
      query += ' ORDER BY reported_at DESC';
      const res = await pool.query(query, params);
      return { success: true, data: res.rows };
    }

    let query = createAdminClient()
      .from('exam_malpractices')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('reported_at', { ascending: false });

    if (sessionId) query = query.eq('session_id', sessionId);

    const { data, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as unknown as ExamMalpracticeRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM APPEALS ACTIONS
// ─────────────────────────────────────────────────────────────

export async function getExamAppeals(
  tenantSlug: string
): Promise<{ success: boolean; data: ExamAppealRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.appeals.resolve',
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
        'SELECT * FROM exam_appeals WHERE tenant_id = $1 ORDER BY created_at DESC',
        [tenantId]
      );
      return { success: true, data: res.rows };
    }

    const { data, error } = await createAdminClient()
      .from('exam_appeals')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return { success: true, data: (data || []) as unknown as ExamAppealRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM SCHEDULES EXTENDED ACTIONS
// ─────────────────────────────────────────────────────────────

export async function updateExamSchedule(
  tenantSlug: string,
  scheduleId: string,
  payload: Partial<ExamSchedulePayload>
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.schedules.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const sets: string[] = [];
    const params: unknown[] = [];
    let pIdx = 1;

    if (payload.class_name !== undefined) { sets.push(`class_name = $${pIdx++}`); params.push(payload.class_name); }
    if (payload.subject_id !== undefined) { sets.push(`subject_id = $${pIdx++}`); params.push(payload.subject_id); }
    if (payload.subject_name !== undefined) { sets.push(`subject_name = $${pIdx++}`); params.push(payload.subject_name); }
    if (payload.exam_date !== undefined) { sets.push(`exam_date = $${pIdx++}`); params.push(payload.exam_date); }
    if (payload.start_time !== undefined) { sets.push(`start_time = $${pIdx++}`); params.push(payload.start_time); }
    if (payload.end_time !== undefined) { sets.push(`end_time = $${pIdx++}`); params.push(payload.end_time); }
    if (payload.room_number !== undefined) { sets.push(`room_number = $${pIdx++}`); params.push(payload.room_number); }
    if (payload.invigilator_name !== undefined) { sets.push(`invigilator_name = $${pIdx++}`); params.push(payload.invigilator_name); }
    if (payload.status !== undefined) { sets.push(`status = $${pIdx++}`); params.push(payload.status); }

    if (sets.length === 0) return { success: true };

    params.push(scheduleId, tenantId);

    await pool.query(
      `UPDATE exam_schedules SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
      params
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/timetable`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function deleteExamSchedule(
  tenantSlug: string,
  scheduleId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.schedules.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    await pool.query(
      'DELETE FROM exam_schedules WHERE id = $1 AND tenant_id = $2',
      [scheduleId, tenantId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/timetable`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM RESULTS PUBLICATION ACTIONS
// ─────────────────────────────────────────────────────────────

export interface ExamPublishRecord {
  id: string;
  session_id: string;
  tenant_id: string;
  name: string;
  release_date: string | null;
  published: boolean;
  portal_visibility: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExamMarkRecord {
  id: string;
  session_id: string;
  schedule_id: string;
  tenant_id: string;
  student_id: string;
  student_name: string;
  admission_number: string | null;
  class_name: string;
  subject_name: string;
  ca_score: number | null;
  exam_score: number | null;
  total_score: number | null;
  grade: string | null;
  status: string;
  marked_by: string | null;
  marked_at: string | null;
  created_at: string;
  updated_at: string;
  assessment_rule_id?: string | null;
  score_mode?: 'legacy_aggregate' | 'components';
  components?: ExamMarkComponentRecord[];
}

export interface ExamMarkPayload {
  ca_score?: number | null;
  exam_score?: number | null;
  total_score?: number | null;
  grade?: string | null;
  status?: string;
  assessment_rule_id?: string | null;
  components?: ExamMarkComponentInput[];
}

export interface ScheduleAssessmentConfig {
  ruleId: string | null;
  ruleName: string | null;
  passMark: number;
  version?: number;
  isLocked?: boolean;
  components: AssessmentComponentRecord[];
  migrationNotice?: string;
}

export async function getExamPublications(
  tenantSlug: string
): Promise<{ success: boolean; data: ExamPublishRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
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
        'SELECT * FROM exam_results_publication WHERE tenant_id = $1 ORDER BY created_at DESC',
        [tenantId]
      );
      return { success: true, data: res.rows };
    }

    const { data, error } = await createAdminClient()
      .from('exam_results_publication')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return { success: true, data: (data || []) as unknown as ExamPublishRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

export async function toggleExamPublication(
  tenantSlug: string,
  publicationId: string,
  published: boolean,
  portalVisibility?: boolean
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.results.publish',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    await pool.query(
      `UPDATE exam_results_publication
       SET published = $1, portal_visibility = $2, updated_at = NOW()
       WHERE id = $3 AND tenant_id = $4`,
      [published, portalVisibility ?? published, publicationId, tenantId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/publish`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM INVIGILATION ACTIONS
// ─────────────────────────────────────────────────────────────

export interface InvigilationRecord {
  id: string;
  schedule_id: string;
  tenant_id: string;
  teacher_id: string;
  teacher_name: string;
  assigned_at: string;
  status: string;
  session_id?: string | null;
  session_name?: string | null;
  subject_name?: string | null;
  class_name?: string | null;
  exam_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  room_number?: string | null;
  workload_count?: number;
}

export async function getInvigilationAssignments(
  tenantSlug: string,
  sessionId?: string
): Promise<{ success: boolean; data: InvigilationRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.schedules.manage',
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
      const validSessionId = sessionId ? validUuidOrNull(sessionId) : null;
      const params: unknown[] = [tenantId];
      let sessionFilter = '';
      if (validSessionId) {
        sessionFilter = 'AND es.session_id = $2';
        params.push(validSessionId);
      }

      const res = await pool.query(
        `SELECT ei.*,
                es.session_id,
                s.name AS session_name,
                es.subject_name,
                es.class_name,
                es.exam_date::text AS exam_date,
                es.start_time,
                es.end_time,
                es.room_number,
                COUNT(*) OVER (PARTITION BY ei.tenant_id, ei.teacher_id)::int AS workload_count
           FROM public.exam_invigilation ei
           JOIN public.exam_schedules es
             ON ei.schedule_id = es.id AND es.tenant_id = ei.tenant_id
           LEFT JOIN public.exam_sessions s
             ON s.id = es.session_id AND s.tenant_id = ei.tenant_id
          WHERE ei.tenant_id = $1 ${sessionFilter}
          ORDER BY es.exam_date ASC NULLS LAST, ei.assigned_at DESC`,
        params
      );
      return { success: true, data: res.rows };
    }

    return { success: true, data: [] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

export async function getInvigilationWorkspace(
  tenantSlug: string,
  sessionId?: string
): Promise<{
  success: boolean;
  assignments: InvigilationRecord[];
  schedules: ExamScheduleRecord[];
  sessions: ExamSessionRecord[];
  teachers: Array<{ id: string; full_name: string; department_name?: string | null }>;
  error?: string;
}> {
  const authorization = await authorizeServerAction({
    permission: 'exams.schedules.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return {
      success: false,
      assignments: [],
      schedules: [],
      sessions: [],
      teachers: [],
      error: authorization.error,
    };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return {
      success: false,
      assignments: [],
      schedules: [],
      sessions: [],
      teachers: [],
      error: 'Tenant not found.',
    };
  }

  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      assignments: [],
      schedules: [],
      sessions: [],
      teachers: [],
      error: 'Database connection unavailable.',
    };
  }

  try {
    const validSessionId = sessionId ? validUuidOrNull(sessionId) : null;
    const [sessionsRes, schedulesRes, assignmentsRes, teachersRes] = await Promise.all([
      pool.query(
        `SELECT * FROM public.exam_sessions WHERE tenant_id = $1 ORDER BY created_at DESC`,
        [tenantId]
      ),
      pool.query(
        validSessionId
          ? `SELECT * FROM public.exam_schedules WHERE tenant_id = $1 AND session_id = $2 ORDER BY exam_date ASC NULLS LAST, start_time ASC NULLS LAST`
          : `SELECT * FROM public.exam_schedules WHERE tenant_id = $1 ORDER BY exam_date ASC NULLS LAST, start_time ASC NULLS LAST`,
        validSessionId ? [tenantId, validSessionId] : [tenantId]
      ),
      pool.query(
        validSessionId
          ? `SELECT ei.*,
                    es.session_id,
                    s.name AS session_name,
                    es.subject_name,
                    es.class_name,
                    es.exam_date::text AS exam_date,
                    es.start_time,
                    es.end_time,
                    es.room_number,
                    COUNT(*) OVER (PARTITION BY ei.tenant_id, ei.teacher_id)::int AS workload_count
               FROM public.exam_invigilation ei
               JOIN public.exam_schedules es ON ei.schedule_id = es.id AND es.tenant_id = ei.tenant_id
               LEFT JOIN public.exam_sessions s ON s.id = es.session_id AND s.tenant_id = ei.tenant_id
              WHERE ei.tenant_id = $1 AND es.session_id = $2
              ORDER BY es.exam_date ASC NULLS LAST, ei.assigned_at DESC`
          : `SELECT ei.*,
                    es.session_id,
                    s.name AS session_name,
                    es.subject_name,
                    es.class_name,
                    es.exam_date::text AS exam_date,
                    es.start_time,
                    es.end_time,
                    es.room_number,
                    COUNT(*) OVER (PARTITION BY ei.tenant_id, ei.teacher_id)::int AS workload_count
               FROM public.exam_invigilation ei
               JOIN public.exam_schedules es ON ei.schedule_id = es.id AND es.tenant_id = ei.tenant_id
               LEFT JOIN public.exam_sessions s ON s.id = es.session_id AND s.tenant_id = ei.tenant_id
              WHERE ei.tenant_id = $1
              ORDER BY es.exam_date ASC NULLS LAST, ei.assigned_at DESC`,
        validSessionId ? [tenantId, validSessionId] : [tenantId]
      ),
      pool.query(
        `SELECT t.id,
                TRIM(CONCAT_WS(' ', t.first_name, t.last_name)) AS full_name,
                d.name AS department_name
           FROM public.teachers t
           LEFT JOIN public.departments d ON d.id = t.department_id AND d.tenant_id = t.tenant_id
          WHERE t.tenant_id = $1 AND COALESCE(t.is_active, true) = true
          ORDER BY t.first_name ASC, t.last_name ASC`,
        [tenantId]
      ),
    ]);

    return {
      success: true,
      sessions: sessionsRes.rows,
      schedules: schedulesRes.rows.map(
        (row: Omit<ExamScheduleRecord, 'exam_date'> & { exam_date: Date | string | null }) => ({
          ...row,
          exam_date:
            row.exam_date instanceof Date ? row.exam_date.toISOString().split('T')[0] : row.exam_date,
        })
      ),
      assignments: assignmentsRes.rows,
      teachers: teachersRes.rows,
    };
  } catch (err: unknown) {
    return {
      success: false,
      assignments: [],
      schedules: [],
      sessions: [],
      teachers: [],
      error: err instanceof Error ? err.message : 'Failed to load invigilation workspace.',
    };
  }
}

export async function assignInvigilator(
  tenantSlug: string,
  scheduleId: string,
  teacherId: string,
  teacherName: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.schedules.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const scheduleCheck = await pool.query(
      'SELECT id FROM exam_schedules WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [scheduleId, tenantId]
    );
    if (scheduleCheck.rows.length === 0) {
      return { success: false, error: 'Exam schedule not found for this school.' };
    }

    let resolvedTeacherName = String(teacherName || '').trim();
    const validTeacherId = validUuidOrNull(teacherId);
    if (validTeacherId) {
      const teacherCheck = await pool.query(
        `SELECT id, TRIM(CONCAT_WS(' ', first_name, last_name)) AS full_name
           FROM public.teachers
          WHERE id = $1 AND tenant_id = $2
          LIMIT 1`,
        [validTeacherId, tenantId]
      );
      if (teacherCheck.rows.length === 0) {
        return { success: false, error: 'Selected teacher does not belong to this school.' };
      }
      resolvedTeacherName = String(teacherCheck.rows[0].full_name || resolvedTeacherName);
    }

    if (!resolvedTeacherName) {
      return { success: false, error: 'Invigilator name is required.' };
    }

    const dupCheck = await pool.query(
      `SELECT id FROM public.exam_invigilation
        WHERE tenant_id = $1 AND schedule_id = $2 AND teacher_id = $3
        LIMIT 1`,
      [tenantId, scheduleId, teacherId]
    );
    if (dupCheck.rows.length > 0) {
      return { success: false, error: `${resolvedTeacherName} is already assigned to this schedule.` };
    }

    await pool.query(
      `INSERT INTO exam_invigilation (schedule_id, tenant_id, teacher_id, teacher_name, status)
       VALUES ($1, $2, $3, $4, 'Assigned')`,
      [scheduleId, tenantId, teacherId, resolvedTeacherName]
    );

    await pool.query(
      `UPDATE public.exam_schedules
          SET invigilator_name = COALESCE(NULLIF(invigilator_name, ''), $1)
        WHERE id = $2 AND tenant_id = $3`,
      [resolvedTeacherName, scheduleId, tenantId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/invigilation`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/timetable`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function removeInvigilationAssignment(
  tenantSlug: string,
  assignmentId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.schedules.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const id = validUuidOrNull(assignmentId);
  if (!tenantId || !id) {
    return { success: false, error: 'Invalid invigilation assignment identifier.' };
  }

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    await pool.query(
      `DELETE FROM public.exam_invigilation WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/invigilation`);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to remove invigilation assignment.') };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM MARKS ACTIONS
// ─────────────────────────────────────────────────────────────

export async function getScheduleAssessmentConfig(
  tenantSlug: string,
  scheduleId: string
): Promise<{ success: boolean; data: ScheduleAssessmentConfig | null; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: null, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  const schedId = validUuidOrNull(scheduleId);
  if (!tenantId || !schedId) {
    return { success: false, data: null, error: 'Invalid schedule identifier.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, data: null, error: 'Database connection unavailable.' };
  }

  try {
    let className = '';
    let subjectName = '';
    let sessionRuleId: string | null = null;
    let sessionTermId: string | null = null;
    let sessionAcademicYearId: string | null = null;

    try {
      const schedRes = await pool.query(
        `SELECT es.class_name, es.subject_name, s.assessment_rule_id, s.term_id, s.academic_year_id
           FROM public.exam_schedules es
           LEFT JOIN public.exam_sessions s ON s.id = es.session_id AND s.tenant_id = es.tenant_id
          WHERE es.id = $1 AND es.tenant_id = $2
          LIMIT 1`,
        [schedId, tenantId]
      );
      if (schedRes.rows.length > 0) {
        className = String(schedRes.rows[0].class_name || '').trim();
        subjectName = String(schedRes.rows[0].subject_name || '').trim();
        sessionRuleId = validUuidOrNull(schedRes.rows[0].assessment_rule_id);
        sessionTermId = validUuidOrNull(schedRes.rows[0].term_id);
        sessionAcademicYearId = validUuidOrNull(schedRes.rows[0].academic_year_id);
      }
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      try {
        const schedRes = await pool.query(
          `SELECT es.class_name, es.subject_name, s.assessment_rule_id
             FROM public.exam_schedules es
             LEFT JOIN public.exam_sessions s ON s.id = es.session_id AND s.tenant_id = es.tenant_id
            WHERE es.id = $1 AND es.tenant_id = $2
            LIMIT 1`,
          [schedId, tenantId]
        );
        if (schedRes.rows.length > 0) {
          className = String(schedRes.rows[0].class_name || '').trim();
          subjectName = String(schedRes.rows[0].subject_name || '').trim();
          sessionRuleId = validUuidOrNull(schedRes.rows[0].assessment_rule_id);
        }
      } catch (err2) {
        if (!isMissingSchemaError(err2)) throw err2;
        const schedRes = await pool.query(
          `SELECT class_name, subject_name FROM public.exam_schedules WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [schedId, tenantId]
        );
        if (schedRes.rows.length > 0) {
          className = String(schedRes.rows[0].class_name || '').trim();
          subjectName = String(schedRes.rows[0].subject_name || '').trim();
        }
      }
    }

    type RuleCandidate = {
      id: string;
      name: string;
      pass_mark: number;
      assignments_weight: number;
      project_weight: number;
      ca_weight: number;
      final_exam_weight: number;
      is_default?: boolean;
      is_active?: boolean;
      term_id?: string | null;
      academic_year_id?: string | null;
      applicable_class_levels?: string[] | null;
      applicable_subject_names?: string[] | null;
      version?: number;
      is_locked?: boolean;
      updated_at?: string | Date | null;
    };

    let ruleRow: RuleCandidate | null = null;

    try {
      // Priority 1: Explicit scheme bound to the exam session (allow locked historical versions)
      if (sessionRuleId) {
        try {
          const res = await pool.query(
            `SELECT id, name, pass_mark, assignments_weight, project_weight, ca_weight, final_exam_weight,
                    is_default, is_active, term_id, academic_year_id,
                    applicable_class_levels, applicable_subject_names, version, is_locked, updated_at
               FROM public.assessment_rules
              WHERE id = $1 AND tenant_id = $2
              LIMIT 1`,
            [sessionRuleId, tenantId]
          );
          if (res.rows.length > 0) ruleRow = res.rows[0];
        } catch (err) {
          if (!isMissingSchemaError(err)) throw err;
          const res = await pool.query(
            `SELECT id, name, pass_mark, assignments_weight, project_weight, ca_weight, final_exam_weight
               FROM public.assessment_rules
              WHERE id = $1 AND tenant_id = $2
              LIMIT 1`,
            [sessionRuleId, tenantId]
          );
          if (res.rows.length > 0) ruleRow = res.rows[0];
        }
      }

      // Priority 2+: Scoped resolution across active rules
      if (!ruleRow) {
        let candidates: RuleCandidate[] = [];
        try {
          const res = await pool.query(
            `SELECT id, name, pass_mark, assignments_weight, project_weight, ca_weight, final_exam_weight,
                    is_default, is_active, term_id, academic_year_id,
                    applicable_class_levels, applicable_subject_names, version, is_locked, updated_at
               FROM public.assessment_rules
              WHERE tenant_id = $1 AND is_active = true
              ORDER BY is_default DESC, updated_at DESC`,
            [tenantId]
          );
          candidates = res.rows;
        } catch (err) {
          if (!isMissingSchemaError(err)) throw err;
          const res = await pool.query(
            `SELECT id, name, pass_mark, assignments_weight, project_weight, ca_weight, final_exam_weight,
                    is_default, is_active, academic_year_id, applicable_class_levels, updated_at
               FROM public.assessment_rules
              WHERE tenant_id = $1 AND is_active = true
              ORDER BY is_default DESC, updated_at DESC`,
            [tenantId]
          );
          candidates = res.rows;
        }

        const classLower = className.toLowerCase();
        const subjectLower = subjectName.toLowerCase();

        const hasMatch = (list: string[] | null | undefined, target: string) =>
          Boolean(target) &&
          Array.isArray(list) &&
          list.some((item) => String(item || '').trim().toLowerCase() === target);

        const scoreRule = (r: RuleCandidate): number => {
          const classes = Array.isArray(r.applicable_class_levels)
            ? r.applicable_class_levels.filter(Boolean)
            : [];
          const subjects = Array.isArray(r.applicable_subject_names)
            ? r.applicable_subject_names.filter(Boolean)
            : [];

          // Exclude rules explicitly restricted to a different term/year/class/subject
          if (r.term_id && r.term_id !== sessionTermId) return -1;
          if (r.academic_year_id && r.academic_year_id !== sessionAcademicYearId) return -1;
          if (classes.length > 0 && !hasMatch(classes, classLower)) return -1;
          if (subjects.length > 0 && !hasMatch(subjects, subjectLower)) return -1;

          const termMatch = Boolean(r.term_id && sessionTermId && r.term_id === sessionTermId);
          const yearMatch = Boolean(
            r.academic_year_id && sessionAcademicYearId && r.academic_year_id === sessionAcademicYearId
          );
          const classMatch = classes.length > 0 && hasMatch(classes, classLower);
          const subjectMatch = subjects.length > 0 && hasMatch(subjects, subjectLower);

          if (termMatch && classMatch && subjectMatch) return 100;
          if (termMatch && classMatch) return 90;
          if (termMatch && subjectMatch) return 85;
          if (termMatch) return 80;
          if (yearMatch && classMatch && subjectMatch) return 70;
          if (yearMatch && classMatch) return 65;
          if (yearMatch && subjectMatch) return 60;
          if (yearMatch) return 55;
          if (classMatch && subjectMatch) return 50;
          if (classMatch) return 40;
          if (subjectMatch) return 30;
          return r.is_default ? 20 : candidates.length === 1 ? 10 : -1;
        };

        let bestScore = -1;
        for (const c of candidates) {
          const s = scoreRule(c);
          if (s > bestScore) {
            bestScore = s;
            ruleRow = c;
          }
        }
      }
    } catch (err) {
      if (isMissingSchemaError(err)) {
        return {
          success: true,
          data: {
            ruleId: null,
            ruleName: null,
            passMark: 50,
            components: [],
            migrationNotice:
              'Run migrations 062_academics_config_and_timetable.sql and 065_customizable_assessment_components.sql to enable customizable CA components.',
          },
        };
      }
      throw err;
    }

    if (!ruleRow) {
      return {
        success: true,
        data: {
          ruleId: null,
          ruleName: null,
          passMark: 50,
          components: [],
        },
      };
    }

    let components: AssessmentComponentRecord[] = [];
    let migrationNotice: string | undefined;

    try {
      const compRes = await pool.query(
        `SELECT id, rule_id, code, label, category, max_score, weight, is_exam, is_required, sort_order
           FROM public.assessment_components
          WHERE tenant_id = $1 AND rule_id = $2
          ORDER BY sort_order ASC, code ASC`,
        [tenantId, ruleRow.id]
      );
      components = compRes.rows.map((c) => ({
        id: c.id,
        rule_id: c.rule_id,
        code: String(c.code),
        label: String(c.label),
        category: isValidCategory(String(c.category))
          ? (String(c.category) as AssessmentComponentRecord['category'])
          : 'ca',
        max_score: Number(c.max_score) || 0,
        weight: Number(c.weight) || 0,
        is_exam: Boolean(c.is_exam),
        is_required: c.is_required !== false,
        sort_order: Number(c.sort_order) || 0,
      }));
    } catch (err) {
      if (isMissingSchemaError(err)) {
        migrationNotice =
          'Run migration 065_customizable_assessment_components.sql in Supabase to enable customizable per-component score entry.';
      } else {
        throw err;
      }
    }

    if (components.length === 0) {
      components = synthesizeComponentsFromLegacyRule({
        id: ruleRow.id,
        assignments_weight: Number(ruleRow.assignments_weight) || 0,
        project_weight: Number(ruleRow.project_weight) || 0,
        ca_weight: Number(ruleRow.ca_weight) || 0,
        final_exam_weight: Number(ruleRow.final_exam_weight) || 0,
      });
    }

    return {
      success: true,
      data: {
        ruleId: ruleRow.id,
        ruleName: ruleRow.name,
        passMark: Number(ruleRow.pass_mark) || 50,
        version: ruleRow.version !== undefined ? Number(ruleRow.version) : undefined,
        isLocked: ruleRow.is_locked !== undefined ? Boolean(ruleRow.is_locked) : undefined,
        components,
        migrationNotice,
      },
    };
  } catch (err: unknown) {
    return { success: false, data: null, error: getErrorMessage(err) };
  }
}

export async function getExamMarks(
  tenantSlug: string,
  scheduleId: string
): Promise<{ success: boolean; data: ExamMarkRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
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
        `SELECT * FROM exam_marks
         WHERE tenant_id = $1 AND schedule_id = $2
         ORDER BY student_name ASC`,
        [tenantId, scheduleId]
      );

      const markRows: ExamMarkRecord[] = res.rows.map((r) => ({
        ...r,
        ca_score: r.ca_score !== null && r.ca_score !== undefined ? Number(r.ca_score) : null,
        exam_score: r.exam_score !== null && r.exam_score !== undefined ? Number(r.exam_score) : null,
        total_score: r.total_score !== null && r.total_score !== undefined ? Number(r.total_score) : null,
        score_mode: r.score_mode === 'components' ? 'components' : 'legacy_aggregate',
        components: [],
      }));

      if (markRows.length > 0) {
        try {
          const markIds = markRows.map((m) => m.id);
          const compRes = await pool.query(
            `SELECT id, exam_mark_id, component_id, component_code, component_label,
                    category, is_exam, raw_score, max_score, weight, weighted_score, sort_order
               FROM public.exam_mark_components
              WHERE tenant_id = $1 AND exam_mark_id = ANY($2::uuid[])
              ORDER BY sort_order ASC, component_code ASC`,
            [tenantId, markIds]
          );
          const map = new Map<string, ExamMarkComponentRecord[]>();
          for (const c of compRes.rows) {
            const list = map.get(c.exam_mark_id) || [];
            list.push({
              id: c.id,
              exam_mark_id: c.exam_mark_id,
              component_id: c.component_id || null,
              component_code: String(c.component_code),
              component_label: String(c.component_label),
              category: isValidCategory(String(c.category))
                ? (String(c.category) as ExamMarkComponentRecord['category'])
                : 'ca',
              is_exam: Boolean(c.is_exam),
              raw_score: c.raw_score !== null && c.raw_score !== undefined ? Number(c.raw_score) : null,
              max_score: Number(c.max_score) || 0,
              weight: Number(c.weight) || 0,
              weighted_score:
                c.weighted_score !== null && c.weighted_score !== undefined
                  ? Number(c.weighted_score)
                  : null,
              sort_order: Number(c.sort_order) || 0,
            });
            map.set(c.exam_mark_id, list);
          }
          for (const m of markRows) {
            m.components = map.get(m.id) || [];
          }
        } catch (compErr) {
          if (!isMissingSchemaError(compErr)) throw compErr;
        }
      }

      return { success: true, data: markRows };
    }

    const { data, error } = await createAdminClient()
      .from('exam_marks')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('schedule_id', scheduleId)
      .order('student_name', { ascending: true });

    if (error) throw error;
    return { success: true, data: (data || []) as unknown as ExamMarkRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

export async function updateExamMark(
  tenantSlug: string,
  markId: string,
  payload: ExamMarkPayload
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.results.enter',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    // Component-based scoring path (validates every score against max_score & snapshots metadata)
    if (Array.isArray(payload.components) && payload.components.length > 0) {
      const ruleId = validUuidOrNull(payload.assessment_rule_id);
      if (!ruleId) {
        return { success: false, error: 'A valid assessment scheme is required for component-based marks.' };
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const ruleCheck = await client.query(
          `SELECT id FROM public.assessment_rules WHERE id = $1 AND tenant_id = $2 FOR SHARE`,
          [ruleId, tenantId]
        );
        if (ruleCheck.rows.length === 0) {
          await client.query('ROLLBACK');
          return { success: false, error: 'Selected assessment rule does not belong to this school.' };
        }

        const configuredRes = await client.query(
          `SELECT id, rule_id, code, label, category, max_score, weight, is_exam, is_required, sort_order
             FROM public.assessment_components
            WHERE tenant_id = $1 AND rule_id = $2
            ORDER BY sort_order ASC, code ASC`,
          [tenantId, ruleId]
        );
        const configuredComponents: AssessmentComponentRecord[] = configuredRes.rows.map((component: Record<string, unknown>) => ({
          id: String(component.id),
          rule_id: String(component.rule_id),
          code: String(component.code),
          label: String(component.label),
          category: isValidCategory(String(component.category))
            ? (String(component.category) as AssessmentComponentRecord['category'])
            : 'ca',
          max_score: Number(component.max_score),
          weight: Number(component.weight),
          is_exam: Boolean(component.is_exam),
          is_required: component.is_required !== false,
          sort_order: Number(component.sort_order) || 0,
        }));
        const computed = computeScoresFromConfiguredComponents(configuredComponents, payload.components);
        if (!computed.ok || !computed.totals) {
          await client.query('ROLLBACK');
          return { success: false, error: computed.error || 'Invalid component scores for the selected assessment scheme.' };
        }

        const markCheck = await client.query(
          `SELECT id, schedule_id, assessment_rule_id
             FROM public.exam_marks
            WHERE id = $1 AND tenant_id = $2
            FOR UPDATE`,
          [markId, tenantId]
        );
        if (markCheck.rows.length === 0) {
          await client.query('ROLLBACK');
          return { success: false, error: 'Exam mark record not found for this school.' };
        }

        const existingRuleId = validUuidOrNull(markCheck.rows[0].assessment_rule_id);
        if (existingRuleId && existingRuleId !== ruleId) {
          await client.query('ROLLBACK');
          return { success: false, error: 'This mark is already tied to a different assessment scheme version.' };
        }
        if (!existingRuleId) {
          const scheduleConfig = await getScheduleAssessmentConfig(
            tenantSlug,
            String(markCheck.rows[0].schedule_id)
          );
          if (!scheduleConfig.success || scheduleConfig.data?.ruleId !== ruleId) {
            await client.query('ROLLBACK');
            return { success: false, error: 'Selected assessment scheme does not match the scheme assigned to this exam schedule.' };
          }
        }

        // total_score is a GENERATED ALWAYS column in exam_marks and must not be written directly.
        const sets: string[] = [
          'updated_at = NOW()',
          'ca_score = $1',
          'exam_score = $2',
          "score_mode = 'components'",
          'assessment_rule_id = $3',
          'marked_by = $4',
          'marked_at = NOW()',
        ];
        const params: unknown[] = [
          computed.totals.ca_score,
          computed.totals.exam_score,
          ruleId,
          authorization.authContext.actorId,
        ];
        let pIdx = 5;

        if (payload.grade !== undefined) {
          sets.push(`grade = $${pIdx++}`);
          params.push(payload.grade);
        }
        if (payload.status !== undefined) {
          sets.push(`status = $${pIdx++}`);
          params.push(payload.status);
        }
        params.push(markId, tenantId);

        await client.query(
          `UPDATE exam_marks SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
          params
        );

        const keepCodes = computed.totals.components.map((c) => c.component_code);
        await client.query(
          `DELETE FROM public.exam_mark_components
            WHERE tenant_id = $1 AND exam_mark_id = $2 AND NOT (component_code = ANY($3::text[]))`,
          [tenantId, markId, keepCodes]
        );

        for (const c of computed.totals.components) {
          const verifiedCompId = c.component_id || null;
          await client.query(
            `INSERT INTO public.exam_mark_components
               (tenant_id, exam_mark_id, component_id, component_code, component_label,
                category, is_exam, raw_score, max_score, weight, sort_order)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT (exam_mark_id, component_code) DO UPDATE SET
               component_id = EXCLUDED.component_id,
               component_label = EXCLUDED.component_label,
               category = EXCLUDED.category,
               is_exam = EXCLUDED.is_exam,
               raw_score = EXCLUDED.raw_score,
               max_score = EXCLUDED.max_score,
               weight = EXCLUDED.weight,
               sort_order = EXCLUDED.sort_order,
               updated_at = NOW()`,
            [
              tenantId,
              markId,
              verifiedCompId,
              c.component_code,
              c.component_label,
              c.category,
              c.is_exam,
              c.raw_score,
              c.max_score,
              c.weight,
              c.sort_order,
            ]
          );
        }

        await client.query('COMMIT');
        revalidatePath(`/${tenantSlug}/admin/academics/examinations/marks`);
        return { success: true };
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        if (isMissingSchemaError(err)) {
          return {
            success: false,
            error:
              'Run migration 065_customizable_assessment_components.sql in Supabase to save per-component marks.',
          };
        }
        throw err;
      } finally {
        client.release();
      }
    }

    // Legacy aggregate path (preserves existing ca_score/exam_score records without fabricating CA1/CA2/CA3)
    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let pIdx = 1;

    if (payload.ca_score !== undefined) {
      if (
        payload.ca_score !== null &&
        (!Number.isFinite(Number(payload.ca_score)) || Number(payload.ca_score) < 0 || Number(payload.ca_score) > 30)
      ) {
        return { success: false, error: 'Legacy aggregate CA score must be between 0 and 30.' };
      }
      sets.push(`ca_score = $${pIdx++}`);
      params.push(payload.ca_score);
    }
    if (payload.exam_score !== undefined) {
      if (
        payload.exam_score !== null &&
        (!Number.isFinite(Number(payload.exam_score)) || Number(payload.exam_score) < 0 || Number(payload.exam_score) > 70)
      ) {
        return { success: false, error: 'Legacy aggregate exam score must be between 0 and 70.' };
      }
      sets.push(`exam_score = $${pIdx++}`);
      params.push(payload.exam_score);
    }
    // total_score is a GENERATED ALWAYS column in exam_marks and must not be written directly.
    if (payload.grade !== undefined) {
      sets.push(`grade = $${pIdx++}`);
      params.push(payload.grade);
    }
    if (payload.status !== undefined) {
      sets.push(`status = $${pIdx++}`);
      params.push(payload.status);
    }

    sets.push(`marked_by = $${pIdx++}`);
    params.push(authorization.authContext.actorId);
    sets.push('marked_at = NOW()');

    params.push(markId, tenantId);

    await pool.query(
      `UPDATE exam_marks SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
      params
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/marks`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function createExamMark(
  tenantSlug: string,
  scheduleId: string,
  payload: {
    student_id: string;
    student_name: string;
    admission_number?: string;
    class_name: string;
    subject_name: string;
    ca_score?: number | null;
    exam_score?: number | null;
    total_score?: number | null;
    grade?: string | null;
    assessment_rule_id?: string | null;
    components?: ExamMarkComponentInput[];
  }
): Promise<{ success: boolean; mark?: ExamMarkRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.results.enter',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const schedId = validUuidOrNull(scheduleId);
  if (!tenantId || !schedId) {
    return { success: false, error: 'Invalid exam schedule.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let scheduleCheck;
    try {
      scheduleCheck = await client.query(
        `SELECT es.id, es.session_id, es.class_name, es.subject_name,
                s.assessment_rule_id
           FROM public.exam_schedules es
           JOIN public.exam_sessions s
             ON s.id = es.session_id AND s.tenant_id = es.tenant_id
          WHERE es.id = $1 AND es.tenant_id = $2
          FOR SHARE OF es, s`,
        [schedId, tenantId]
      );
    } catch (scheduleErr) {
      if (!isMissingSchemaError(scheduleErr)) throw scheduleErr;
      // Preserve legacy aggregate entry on databases that have not applied migration 065.
      scheduleCheck = await client.query(
        `SELECT es.id, es.session_id, es.class_name, es.subject_name,
                NULL::uuid AS assessment_rule_id
           FROM public.exam_schedules es
          WHERE es.id = $1 AND es.tenant_id = $2
          FOR SHARE`,
        [schedId, tenantId]
      );
    }
    if (scheduleCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Exam schedule not found for this school.' };
    }

    const schedule = scheduleCheck.rows[0];
    let caScore = payload.ca_score ?? 0;
    let examScore = payload.exam_score ?? 0;
    let computedComponents: ReturnType<typeof computeScoresFromConfiguredComponents>['totals'] | null = null;
    let assessmentRuleId: string | null = null;

    if (Array.isArray(payload.components) && payload.components.length > 0) {
      assessmentRuleId = validUuidOrNull(schedule.assessment_rule_id);
      if (!assessmentRuleId) {
        await client.query('ROLLBACK');
        return {
          success: false,
          error: 'Assign an assessment scheme to this exam session before entering component marks.',
        };
      }
      if (payload.assessment_rule_id && validUuidOrNull(payload.assessment_rule_id) !== assessmentRuleId) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Submitted assessment scheme does not match this exam session.' };
      }

      const ruleCheck = await client.query(
        `SELECT id FROM public.assessment_rules WHERE id = $1 AND tenant_id = $2 FOR SHARE`,
        [assessmentRuleId, tenantId]
      );
      if (ruleCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'The exam session assessment scheme is not available to this school.' };
      }

      const configuredRes = await client.query(
        `SELECT id, rule_id, code, label, category, max_score, weight, is_exam, is_required, sort_order
           FROM public.assessment_components
          WHERE tenant_id = $1 AND rule_id = $2
          ORDER BY sort_order ASC, code ASC`,
        [tenantId, assessmentRuleId]
      );
      const configuredComponents: AssessmentComponentRecord[] = configuredRes.rows.map((component: Record<string, unknown>) => ({
        id: String(component.id),
        rule_id: String(component.rule_id),
        code: String(component.code),
        label: String(component.label),
        category: isValidCategory(String(component.category))
          ? (String(component.category) as AssessmentComponentRecord['category'])
          : 'ca',
        max_score: Number(component.max_score),
        weight: Number(component.weight),
        is_exam: Boolean(component.is_exam),
        is_required: component.is_required !== false,
        sort_order: Number(component.sort_order) || 0,
      }));
      const computed = computeScoresFromConfiguredComponents(configuredComponents, payload.components);
      if (!computed.ok || !computed.totals) {
        await client.query('ROLLBACK');
        return { success: false, error: computed.error || 'Invalid component scores for the exam session scheme.' };
      }
      computedComponents = computed.totals;
      caScore = computed.totals.ca_score;
      examScore = computed.totals.exam_score;
    } else {
      if (!Number.isFinite(Number(caScore)) || Number(caScore) < 0 || Number(caScore) > 30) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Legacy aggregate CA score must be between 0 and 30.' };
      }
      if (!Number.isFinite(Number(examScore)) || Number(examScore) < 0 || Number(examScore) > 70) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Legacy aggregate exam score must be between 0 and 70.' };
      }
    }

    let createdMark;
    if (computedComponents) {
      const res = await client.query(
        `INSERT INTO public.exam_marks (
          tenant_id, session_id, schedule_id, student_id, student_name, admission_number,
          class_name, subject_name, ca_score, exam_score, assessment_rule_id, score_mode,
          grade, status, marked_by, marked_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'components', $12, 'Pending Finalization', $13, NOW())
        RETURNING *`,
        [
          tenantId,
          schedule.session_id,
          schedId,
          payload.student_id,
          payload.student_name,
          payload.admission_number || null,
          schedule.class_name,
          schedule.subject_name,
          caScore,
          examScore,
          assessmentRuleId,
          payload.grade || null,
          authorization.authContext.actorId,
        ]
      );
      createdMark = res.rows[0];

      for (const component of computedComponents.components) {
        await client.query(
          `INSERT INTO public.exam_mark_components
             (tenant_id, exam_mark_id, component_id, component_code, component_label,
              category, is_exam, raw_score, max_score, weight, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            tenantId,
            createdMark.id,
            component.component_id || null,
            component.component_code,
            component.component_label,
            component.category,
            component.is_exam,
            component.raw_score,
            component.max_score,
            component.weight,
            component.sort_order,
          ]
        );
      }
    } else {
      const res = await client.query(
        `INSERT INTO public.exam_marks (
          tenant_id, session_id, schedule_id, student_id, student_name, admission_number,
          class_name, subject_name, ca_score, exam_score, grade, status, marked_by, marked_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Pending Finalization', $12, NOW())
        RETURNING *`,
        [
          tenantId,
          schedule.session_id,
          schedId,
          payload.student_id,
          payload.student_name,
          payload.admission_number || null,
          schedule.class_name,
          schedule.subject_name,
          caScore,
          examScore,
          payload.grade || null,
          authorization.authContext.actorId,
        ]
      );
      createdMark = res.rows[0];
    }

    await client.query('COMMIT');
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/marks`);
    return { success: true, mark: createdMark };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => {});
    if (isMissingSchemaError(err)) {
      return {
        success: false,
        error: 'Run migration 065_customizable_assessment_components.sql before saving component-based marks.',
      };
    }
    return { success: false, error: getErrorMessage(err) };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// EXAM CATEGORIES ACTIONS
// ─────────────────────────────────────────────────────────────

export interface ExamCategoryRecord {
  id: string;
  tenant_id: string;
  name: string;
  weight: number;
  max_score: number;
  pass_score: number;
  type: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExamCategoryPayload {
  name: string;
  weight?: number;
  max_score?: number;
  pass_score?: number;
  type?: string;
  description?: string | null;
  is_active?: boolean;
}

export async function getExamCategories(
  tenantSlug: string
): Promise<{ success: boolean; data: ExamCategoryRecord[]; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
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
        'SELECT * FROM exam_categories WHERE tenant_id = $1 ORDER BY name ASC',
        [tenantId]
      );
      return { success: true, data: res.rows };
    }

    const { data, error } = await createAdminClient()
      .from('exam_categories')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('name', { ascending: true });

    if (error) throw error;
    return { success: true, data: (data || []) as unknown as ExamCategoryRecord[] };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err) };
  }
}

export async function createExamCategory(
  tenantSlug: string,
  payload: ExamCategoryPayload
): Promise<{ success: boolean; category?: ExamCategoryRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.categories.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const res = await pool.query(
      `INSERT INTO exam_categories (
        tenant_id, name, weight, max_score, pass_score, type, description, is_active
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [
        tenantId,
        payload.name.trim(),
        payload.weight ?? 0,
        payload.max_score ?? 100,
        payload.pass_score ?? 50,
        payload.type || 'General',
        payload.description?.trim() || null,
        payload.is_active ?? true,
      ]
    );

    const category = res.rows[0];
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/categories`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations`);

    return { success: true, category };
  } catch (err: unknown) {
    console.error('createExamCategory error:', err);
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function updateExamCategory(
  tenantSlug: string,
  categoryId: string,
  payload: Partial<ExamCategoryPayload>
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.categories.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let pIdx = 1;

    if (payload.name !== undefined) { sets.push(`name = $${pIdx++}`); params.push(payload.name.trim()); }
    if (payload.weight !== undefined) { sets.push(`weight = $${pIdx++}`); params.push(payload.weight); }
    if (payload.max_score !== undefined) { sets.push(`max_score = $${pIdx++}`); params.push(payload.max_score); }
    if (payload.pass_score !== undefined) { sets.push(`pass_score = $${pIdx++}`); params.push(payload.pass_score); }
    if (payload.type !== undefined) { sets.push(`type = $${pIdx++}`); params.push(payload.type); }
    if (payload.description !== undefined) { sets.push(`description = $${pIdx++}`); params.push(payload.description?.trim() || null); }
    if (payload.is_active !== undefined) { sets.push(`is_active = $${pIdx++}`); params.push(payload.is_active); }

    params.push(categoryId, tenantId);

    await pool.query(
      `UPDATE exam_categories SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
      params
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/categories`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function deleteExamCategory(
  tenantSlug: string,
  categoryId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.categories.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    await pool.query(
      'DELETE FROM exam_categories WHERE id = $1 AND tenant_id = $2',
      [categoryId, tenantId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/categories`);

    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

// ─────────────────────────────────────────────────────────────
// INTERNAL GRADING BAND RESOLUTION HELPER
// ─────────────────────────────────────────────────────────────

interface ResolvedGradeBand {
  letter: string;
  min_score: number;
  max_score: number;
  gpa_points: number;
  remark: string;
  is_pass: boolean;
}

const DEFAULT_FALLBACK_BANDS: ResolvedGradeBand[] = [
  { letter: 'A', min_score: 80, max_score: 100, gpa_points: 4.0, remark: 'Excellent', is_pass: true },
  { letter: 'B', min_score: 70, max_score: 79.99, gpa_points: 3.3, remark: 'Very Good', is_pass: true },
  { letter: 'C', min_score: 60, max_score: 69.99, gpa_points: 2.7, remark: 'Credit', is_pass: true },
  { letter: 'D', min_score: 50, max_score: 59.99, gpa_points: 2.0, remark: 'Pass', is_pass: true },
  { letter: 'F', min_score: 0, max_score: 49.99, gpa_points: 0.0, remark: 'Fail', is_pass: false },
];

async function loadTenantDefaultGradeBands(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string
): Promise<{ schemeName: string; passThreshold: number; bands: ResolvedGradeBand[] }> {
  try {
    const schemeRes = await pool.query(
      `SELECT id, name
         FROM public.grading_schemes
        WHERE tenant_id = $1 AND COALESCE(is_active, true) = true
        ORDER BY is_default DESC, created_at ASC
        LIMIT 1`,
      [tenantId]
    );
    if (schemeRes.rows.length > 0) {
      const scheme = schemeRes.rows[0];
      const bandsRes = await pool.query(
        `SELECT letter, min_score, max_score, gpa_points, remark, is_pass
           FROM public.grading_bands
          WHERE tenant_id = $1 AND scheme_id = $2
          ORDER BY max_score DESC, sort_order ASC`,
        [tenantId, scheme.id]
      );
      if (bandsRes.rows.length > 0) {
        const bands: ResolvedGradeBand[] = bandsRes.rows.map((b: Record<string, unknown>) => ({
          letter: String(b.letter),
          min_score: Number(b.min_score) || 0,
          max_score: Number(b.max_score) || 100,
          gpa_points: Number(b.gpa_points) || 0,
          remark: String(b.remark || ''),
          is_pass: Boolean(b.is_pass),
        }));
        const passingBands = bands.filter((b) => b.is_pass);
        const minPass = passingBands.length > 0 ? Math.min(...passingBands.map((b) => b.min_score)) : 50;
        return { schemeName: String(scheme.name), passThreshold: minPass, bands };
      }
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }
  return { schemeName: 'Standard 4.0 Scale', passThreshold: 50, bands: DEFAULT_FALLBACK_BANDS };
}

function mapScoreToBand(score: number, bands: ResolvedGradeBand[]): ResolvedGradeBand {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const found = bands.find((b) => clamped >= b.min_score && clamped <= b.max_score);
  if (found) return found;
  const sorted = [...bands].sort((a, b) => b.min_score - a.min_score);
  for (const band of sorted) {
    if (clamped >= band.min_score) return band;
  }
  return sorted[sorted.length - 1] || DEFAULT_FALLBACK_BANDS[DEFAULT_FALLBACK_BANDS.length - 1];
}

// ─────────────────────────────────────────────────────────────
// EXAMINATION DASHBOARD OVERVIEW
// ─────────────────────────────────────────────────────────────

export interface ExaminationDashboardOverview {
  activeSession: {
    id: string;
    name: string;
    status: string;
    academic_year: string;
    term: string;
  } | null;
  totalSessions: number;
  totalSchedules: number;
  markedCount: number;
  totalMarksCount: number;
  marksCompletionPct: number;
  pendingModerationCount: number;
  pendingPrincipalApprovalCount: number;
  openMalpracticeCount: number;
  publishedCount: number;
  averageScore: number | null;
  averageGpa: number | null;
  passRatePct: number | null;
  gradingSchemeName: string;
  distribution: Array<{
    label: string;
    range: string;
    count: number;
    pct: number;
  }>;
}

export async function getExaminationDashboardOverview(
  tenantSlug: string
): Promise<{ success: boolean; data: ExaminationDashboardOverview | null; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: null, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: null, error: 'Tenant not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, data: null, error: 'Database connection unavailable.' };
  }

  try {
    const [sessionsRes, gradeConfig] = await Promise.all([
      pool.query(
        `SELECT id, name, status, academic_year, term, created_at
           FROM public.exam_sessions
          WHERE tenant_id = $1
          ORDER BY
            CASE
              WHEN status IN ('Ongoing', 'Active') THEN 0
              WHEN status IN ('Upcoming', 'Timetabled') THEN 1
              ELSE 2
            END ASC,
            created_at DESC`,
        [tenantId]
      ),
      loadTenantDefaultGradeBands(pool, tenantId),
    ]);

    const activeSessionRow = sessionsRes.rows[0] || null;
    const activeSessionId: string | null = activeSessionRow ? String(activeSessionRow.id) : null;

    const [schedulesRes, marksRes, approvalsRes, malpracticesRes, pubsRes] = await Promise.all([
      pool.query(
        activeSessionId
          ? `SELECT COUNT(*)::int AS cnt FROM public.exam_schedules WHERE tenant_id = $1 AND session_id = $2`
          : `SELECT COUNT(*)::int AS cnt FROM public.exam_schedules WHERE tenant_id = $1`,
        activeSessionId ? [tenantId, activeSessionId] : [tenantId]
      ),
      pool.query(
        activeSessionId
          ? `SELECT COALESCE(total_score, COALESCE(ca_score, 0) + COALESCE(exam_score, 0))::numeric AS score,
                    status, ca_score, exam_score
               FROM public.exam_marks
              WHERE tenant_id = $1 AND session_id = $2`
          : `SELECT COALESCE(total_score, COALESCE(ca_score, 0) + COALESCE(exam_score, 0))::numeric AS score,
                    status, ca_score, exam_score
               FROM public.exam_marks
              WHERE tenant_id = $1`,
        activeSessionId ? [tenantId, activeSessionId] : [tenantId]
      ),
      pool.query(
        `SELECT hod_approved, principal_approved, status
           FROM public.exam_results_approval
          WHERE tenant_id = $1`,
        [tenantId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS cnt
           FROM public.exam_malpractices
          WHERE tenant_id = $1 AND COALESCE(resolved, false) = false`,
        [tenantId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS cnt
           FROM public.exam_results_publication
          WHERE tenant_id = $1 AND published = true`,
        [tenantId]
      ).catch((err) => (isMissingSchemaError(err) ? { rows: [{ cnt: 0 }] } : Promise.reject(err))),
    ]);

    const markRows = marksRes.rows as Array<{ status?: string; ca_score?: number; exam_score?: number; score?: number }>;
    const totalMarksCount = markRows.length;
    const markedRows = markRows.filter(
      (r) =>
        ['Finalized', 'Approved', 'Published'].includes(String(r.status || '')) ||
        Number(r.ca_score || 0) > 0 ||
        Number(r.exam_score || 0) > 0
    );
    const markedCount = markedRows.length;
    const marksCompletionPct =
      totalMarksCount > 0 ? Math.round((markedCount / totalMarksCount) * 1000) / 10 : 0;

    let failBucket = 0;
    let cBucket = 0;
    let bBucket = 0;
    let aBucket = 0;
    let scoreSum = 0;
    let gpaSum = 0;
    let passCount = 0;

    for (const row of markedRows) {
      const score = Number(row.score || 0);
      scoreSum += score;
      const band = mapScoreToBand(score, gradeConfig.bands);
      gpaSum += band.gpa_points;
      if (band.is_pass) passCount += 1;
      if (score < 50) failBucket += 1;
      else if (score < 70) cBucket += 1;
      else if (score < 80) bBucket += 1;
      else aBucket += 1;
    }

    const averageScore = markedCount > 0 ? Math.round((scoreSum / markedCount) * 10) / 10 : null;
    const averageGpa = markedCount > 0 ? Math.round((gpaSum / markedCount) * 100) / 100 : null;
    const passRatePct = markedCount > 0 ? Math.round((passCount / markedCount) * 1000) / 10 : null;

    const approvalRows = approvalsRes.rows as Array<{ hod_approved?: boolean; principal_approved?: boolean }>;
    const pendingModerationCount = approvalRows.filter((a) => !a.hod_approved).length;
    const pendingPrincipalApprovalCount = approvalRows.filter(
      (a) => a.hod_approved && !a.principal_approved
    ).length;

    const denom = markedCount > 0 ? markedCount : 1;
    const distribution = [
      { label: 'Fail Range (<50%)', range: '<50%', count: failBucket, pct: markedCount > 0 ? Math.round((failBucket / denom) * 100) : 0 },
      { label: 'Credit / Pass (50%-69%)', range: '50-69%', count: cBucket, pct: markedCount > 0 ? Math.round((cBucket / denom) * 100) : 0 },
      { label: 'High Credit (70%-79%)', range: '70-79%', count: bBucket, pct: markedCount > 0 ? Math.round((bBucket / denom) * 100) : 0 },
      { label: 'Distinction (80%-100%)', range: '80-100%', count: aBucket, pct: markedCount > 0 ? Math.round((aBucket / denom) * 100) : 0 },
    ];

    return {
      success: true,
      data: {
        activeSession: activeSessionRow
          ? {
              id: String(activeSessionRow.id),
              name: String(activeSessionRow.name),
              status: String(activeSessionRow.status),
              academic_year: String(activeSessionRow.academic_year),
              term: String(activeSessionRow.term),
            }
          : null,
        totalSessions: sessionsRes.rows.length,
        totalSchedules: Number(schedulesRes.rows[0]?.cnt) || 0,
        markedCount,
        totalMarksCount,
        marksCompletionPct,
        pendingModerationCount,
        pendingPrincipalApprovalCount,
        openMalpracticeCount: Number(malpracticesRes.rows[0]?.cnt) || 0,
        publishedCount: Number(pubsRes.rows[0]?.cnt) || 0,
        averageScore,
        averageGpa,
        passRatePct,
        gradingSchemeName: gradeConfig.schemeName,
        distribution,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: null,
      error: err instanceof Error ? err.message : 'Failed to load examination dashboard overview.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// DIGITAL GRADEBOOKS OVERVIEW
// ─────────────────────────────────────────────────────────────

export interface ExamGradebookRow {
  schedule_id: string;
  session_id: string;
  session_name: string;
  subject_name: string;
  class_name: string;
  teacher_name: string;
  total_entries: number;
  marked_entries: number;
  completion_pct: number;
  average_score: number | null;
  status: string;
  approval_status: string | null;
}

export async function getExamGradebooks(
  tenantSlug: string,
  sessionId?: string
): Promise<{
  success: boolean;
  data: ExamGradebookRow[];
  sessions: ExamSessionRecord[];
  error?: string;
}> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], sessions: [], error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], sessions: [], error: 'Tenant not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, data: [], sessions: [], error: 'Database connection unavailable.' };
  }

  try {
    const validSessionId = sessionId ? validUuidOrNull(sessionId) : null;
    const [sessionsRes, gradebooksRes] = await Promise.all([
      pool.query(
        `SELECT * FROM public.exam_sessions WHERE tenant_id = $1 ORDER BY created_at DESC`,
        [tenantId]
      ),
      pool.query(
        `SELECT es.id AS schedule_id,
                es.session_id,
                COALESCE(s.name, 'Session') AS session_name,
                es.subject_name,
                es.class_name,
                COALESCE(NULLIF(TRIM(es.invigilator_name), ''), MAX(era.teacher_name), 'Assigned Staff') AS teacher_name,
                COUNT(em.id)::int AS total_entries,
                COUNT(em.id) FILTER (
                  WHERE em.status IN ('Finalized', 'Approved', 'Published')
                     OR COALESCE(em.ca_score, 0) > 0
                     OR COALESCE(em.exam_score, 0) > 0
                )::int AS marked_entries,
                ROUND(AVG(
                  CASE
                    WHEN em.status IN ('Finalized', 'Approved', 'Published')
                      OR COALESCE(em.ca_score, 0) > 0
                      OR COALESCE(em.exam_score, 0) > 0
                    THEN COALESCE(em.total_score, COALESCE(em.ca_score, 0) + COALESCE(em.exam_score, 0))
                    ELSE NULL
                  END
                ), 1) AS average_score,
                MAX(era.status) AS approval_status
           FROM public.exam_schedules es
           LEFT JOIN public.exam_sessions s
             ON s.id = es.session_id AND s.tenant_id = es.tenant_id
           LEFT JOIN public.exam_marks em
             ON em.schedule_id = es.id AND em.tenant_id = es.tenant_id
           LEFT JOIN public.exam_results_approval era
             ON era.session_id = es.session_id
            AND era.tenant_id = es.tenant_id
            AND LOWER(TRIM(era.class_name)) = LOWER(TRIM(es.class_name))
            AND LOWER(TRIM(era.subject_name)) = LOWER(TRIM(es.subject_name))
          WHERE es.tenant_id = $1
            ${validSessionId ? 'AND es.session_id = $2' : ''}
          GROUP BY es.id, es.session_id, s.name, es.subject_name, es.class_name, es.invigilator_name
          ORDER BY es.class_name ASC, es.subject_name ASC`,
        validSessionId ? [tenantId, validSessionId] : [tenantId]
      ),
    ]);

    const rows: ExamGradebookRow[] = gradebooksRes.rows.map((r: Record<string, unknown>) => {
      const total = Number(r.total_entries) || 0;
      const marked = Number(r.marked_entries) || 0;
      const pct = total > 0 ? Math.round((marked / total) * 100) : 0;
      let status = 'Open';
      if (r.approval_status === 'Approved') status = 'Approved';
      else if (total > 0 && marked >= total) status = 'Submitted';
      else if (marked > 0) status = 'In Progress';
      else if (total === 0) status = 'No Students';

      return {
        schedule_id: String(r.schedule_id),
        session_id: String(r.session_id),
        session_name: String(r.session_name),
        subject_name: String(r.subject_name),
        class_name: String(r.class_name),
        teacher_name: String(r.teacher_name || 'Assigned Staff'),
        total_entries: total,
        marked_entries: marked,
        completion_pct: pct,
        average_score: r.average_score !== null ? Number(r.average_score) : null,
        status,
        approval_status: r.approval_status ? String(r.approval_status) : null,
      };
    });

    return {
      success: true,
      data: rows,
      sessions: sessionsRes.rows,
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      sessions: [],
      error: err instanceof Error ? err.message : 'Failed to load digital gradebooks.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// STUDENT MERIT RANKINGS
// ─────────────────────────────────────────────────────────────

export interface StudentMeritRankingRow {
  rank: number;
  student_key: string;
  student_name: string;
  admission_number: string | null;
  class_name: string;
  subjects_count: number;
  average_score: number;
  gpa: number;
  top_grade: string;
}

export async function getStudentMeritRankings(
  tenantSlug: string,
  filters: { sessionId?: string; className?: string } = {}
): Promise<{
  success: boolean;
  data: StudentMeritRankingRow[];
  sessions: ExamSessionRecord[];
  classes: string[];
  schemeName: string;
  error?: string;
}> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return {
      success: false,
      data: [],
      sessions: [],
      classes: [],
      schemeName: 'Standard 4.0 Scale',
      error: authorization.error,
    };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return {
      success: false,
      data: [],
      sessions: [],
      classes: [],
      schemeName: 'Standard 4.0 Scale',
      error: 'Tenant not found.',
    };
  }

  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      data: [],
      sessions: [],
      classes: [],
      schemeName: 'Standard 4.0 Scale',
      error: 'Database connection unavailable.',
    };
  }

  try {
    const validSessionId = filters.sessionId ? validUuidOrNull(filters.sessionId) : null;
    const [sessionsRes, classesRes, gradeConfig] = await Promise.all([
      pool.query(
        `SELECT * FROM public.exam_sessions WHERE tenant_id = $1 ORDER BY created_at DESC`,
        [tenantId]
      ),
      pool.query(
        `SELECT DISTINCT class_name FROM public.exam_marks WHERE tenant_id = $1 ORDER BY class_name ASC`,
        [tenantId]
      ),
      loadTenantDefaultGradeBands(pool, tenantId),
    ]);

    const params: unknown[] = [tenantId];
    const conds: string[] = [
      'tenant_id = $1',
      `(status IN ('Finalized', 'Approved', 'Published') OR COALESCE(ca_score, 0) > 0 OR COALESCE(exam_score, 0) > 0)`,
    ];
    let pIdx = 2;
    if (validSessionId) {
      conds.push(`session_id = $${pIdx++}`);
      params.push(validSessionId);
    }
    if (filters.className && filters.className.trim()) {
      conds.push(`LOWER(TRIM(class_name)) = LOWER(TRIM($${pIdx++}))`);
      params.push(filters.className.trim());
    }

    const marksRes = await pool.query(
      `SELECT COALESCE(student_uuid::text, NULLIF(TRIM(admission_number), ''), student_id, student_name) AS student_key,
              MAX(student_name) AS student_name,
              MAX(admission_number) AS admission_number,
              MAX(class_name) AS class_name,
              COUNT(*)::int AS subjects_count,
              AVG(COALESCE(total_score, COALESCE(ca_score, 0) + COALESCE(exam_score, 0)))::numeric AS avg_score
         FROM public.exam_marks
        WHERE ${conds.join(' AND ')}
        GROUP BY student_key
        ORDER BY avg_score DESC, MAX(student_name) ASC`,
      params
    );

    let prevAvg: number | null = null;
    let currentRank = 0;
    const ranked: StudentMeritRankingRow[] = marksRes.rows.map((row: Record<string, unknown>, idx: number) => {
      const avg = Math.round(Number(row.avg_score || 0) * 10) / 10;
      if (prevAvg === null || avg < prevAvg) {
        currentRank = idx + 1;
        prevAvg = avg;
      }
      const band = mapScoreToBand(avg, gradeConfig.bands);
      return {
        rank: currentRank,
        student_key: String(row.student_key),
        student_name: String(row.student_name),
        admission_number: row.admission_number ? String(row.admission_number) : null,
        class_name: String(row.class_name),
        subjects_count: Number(row.subjects_count) || 0,
        average_score: avg,
        gpa: Math.round(band.gpa_points * 100) / 100,
        top_grade: band.letter,
      };
    });

    return {
      success: true,
      data: ranked,
      sessions: sessionsRes.rows,
      classes: classesRes.rows.map((c: { class_name: unknown }) => String(c.class_name)),
      schemeName: gradeConfig.schemeName,
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      sessions: [],
      classes: [],
      schemeName: 'Standard 4.0 Scale',
      error: err instanceof Error ? err.message : 'Failed to compute merit rankings.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// EXAMINATION ANALYTICS & REPORTS
// ─────────────────────────────────────────────────────────────

export interface ExaminationAnalyticsData {
  sessions: ExamSessionRecord[];
  schemeName: string;
  passThreshold: number;
  averageScore: number | null;
  averageGpa: number | null;
  assessedSubjectsCount: number;
  assessedStudentsCount: number;
  overallPassRate: number | null;
  markingCompletionPct: number;
  gpaBuckets: Array<{ label: string; count: number; pct: number }>;
  subjectStats: Array<{
    subject_name: string;
    total_entries: number;
    marked_entries: number;
    completion_pct: number;
    pass_count: number;
    pass_rate_pct: number;
    average_score: number;
  }>;
  classStats: Array<{
    class_name: string;
    student_count: number;
    average_score: number;
    pass_rate_pct: number;
  }>;
}

export async function getExaminationAnalytics(
  tenantSlug: string,
  sessionId?: string
): Promise<{ success: boolean; data: ExaminationAnalyticsData | null; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: null, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: null, error: 'Tenant not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, data: null, error: 'Database connection unavailable.' };
  }

  try {
    const validSessionId = sessionId ? validUuidOrNull(sessionId) : null;
    const [sessionsRes, marksRes, gradeConfig] = await Promise.all([
      pool.query(
        `SELECT * FROM public.exam_sessions WHERE tenant_id = $1 ORDER BY created_at DESC`,
        [tenantId]
      ),
      pool.query(
        validSessionId
          ? `SELECT COALESCE(student_uuid::text, NULLIF(TRIM(admission_number), ''), student_id, student_name) AS student_key,
                    class_name,
                    subject_name,
                    status,
                    ca_score,
                    exam_score,
                    COALESCE(total_score, COALESCE(ca_score, 0) + COALESCE(exam_score, 0))::numeric AS score
               FROM public.exam_marks
              WHERE tenant_id = $1 AND session_id = $2`
          : `SELECT COALESCE(student_uuid::text, NULLIF(TRIM(admission_number), ''), student_id, student_name) AS student_key,
                    class_name,
                    subject_name,
                    status,
                    ca_score,
                    exam_score,
                    COALESCE(total_score, COALESCE(ca_score, 0) + COALESCE(exam_score, 0))::numeric AS score
               FROM public.exam_marks
              WHERE tenant_id = $1`,
        validSessionId ? [tenantId, validSessionId] : [tenantId]
      ),
      loadTenantDefaultGradeBands(pool, tenantId),
    ]);

    const rows = marksRes.rows as Array<{
      student_key: unknown;
      class_name: unknown;
      subject_name: unknown;
      status: unknown;
      ca_score: unknown;
      exam_score: unknown;
      score: unknown;
    }>;
    const totalEntries = rows.length;
    const markedRows = rows.filter(
      (r) =>
        ['Finalized', 'Approved', 'Published'].includes(String(r.status || '')) ||
        Number(r.ca_score || 0) > 0 ||
        Number(r.exam_score || 0) > 0
    );

    const subjectAcc = new Map<
      string,
      { totalEntries: number; markedEntries: number; scoreSum: number; passCount: number }
    >();
    const classAcc = new Map<
      string,
      { studentKeys: Set<string>; scoreSum: number; count: number; passCount: number }
    >();
    const studentAcc = new Map<string, { scoreSum: number; gpaSum: number; count: number }>();

    for (const r of rows) {
      const subj = String(r.subject_name || 'Unknown');
      const sEntry = subjectAcc.get(subj) || {
        totalEntries: 0,
        markedEntries: 0,
        scoreSum: 0,
        passCount: 0,
      };
      sEntry.totalEntries += 1;
      const isMarked =
        ['Finalized', 'Approved', 'Published'].includes(String(r.status || '')) ||
        Number(r.ca_score || 0) > 0 ||
        Number(r.exam_score || 0) > 0;
      if (isMarked) {
        const score = Number(r.score || 0);
        const band = mapScoreToBand(score, gradeConfig.bands);
        sEntry.markedEntries += 1;
        sEntry.scoreSum += score;
        if (band.is_pass) sEntry.passCount += 1;

        const cls = String(r.class_name || 'Unassigned');
        const cEntry = classAcc.get(cls) || {
          studentKeys: new Set<string>(),
          scoreSum: 0,
          count: 0,
          passCount: 0,
        };
        cEntry.studentKeys.add(String(r.student_key));
        cEntry.scoreSum += score;
        cEntry.count += 1;
        if (band.is_pass) cEntry.passCount += 1;
        classAcc.set(cls, cEntry);

        const stKey = String(r.student_key);
        const stEntry = studentAcc.get(stKey) || { scoreSum: 0, gpaSum: 0, count: 0 };
        stEntry.scoreSum += score;
        stEntry.gpaSum += band.gpa_points;
        stEntry.count += 1;
        studentAcc.set(stKey, stEntry);
      }
      subjectAcc.set(subj, sEntry);
    }

    const bucketDefs = [
      { label: '3.5 - 4.0 GPA', min: 3.5, max: 10 },
      { label: '3.0 - 3.49 GPA', min: 3.0, max: 3.4999 },
      { label: '2.5 - 2.99 GPA', min: 2.5, max: 2.9999 },
      { label: '2.0 - 2.49 GPA', min: 2.0, max: 2.4999 },
      { label: '< 2.0 GPA', min: 0, max: 1.9999 },
    ];
    const bucketCounts = bucketDefs.map(() => 0);

    let studentGpaSum = 0;
    for (const st of studentAcc.values()) {
      const gpa = st.count > 0 ? st.gpaSum / st.count : 0;
      studentGpaSum += gpa;
      const bIdx = bucketDefs.findIndex((b) => gpa >= b.min && gpa <= b.max);
      if (bIdx >= 0) bucketCounts[bIdx] += 1;
    }

    const studentCount = studentAcc.size;
    const totalMarked = markedRows.length;
    const totalScoreSum = markedRows.reduce((s: number, r) => s + Number(r.score || 0), 0);
    const totalPassCount = markedRows.filter((r) =>
      mapScoreToBand(Number(r.score || 0), gradeConfig.bands).is_pass
    ).length;

    return {
      success: true,
      data: {
        sessions: sessionsRes.rows,
        schemeName: gradeConfig.schemeName,
        passThreshold: gradeConfig.passThreshold,
        averageScore: totalMarked > 0 ? Math.round((totalScoreSum / totalMarked) * 10) / 10 : null,
        averageGpa: studentCount > 0 ? Math.round((studentGpaSum / studentCount) * 100) / 100 : null,
        assessedSubjectsCount: subjectAcc.size,
        assessedStudentsCount: studentCount,
        overallPassRate: totalMarked > 0 ? Math.round((totalPassCount / totalMarked) * 1000) / 10 : null,
        markingCompletionPct:
          totalEntries > 0 ? Math.round((totalMarked / totalEntries) * 1000) / 10 : 0,
        gpaBuckets: bucketDefs.map((b, i) => ({
          label: b.label,
          count: bucketCounts[i],
          pct: studentCount > 0 ? Math.round((bucketCounts[i] / studentCount) * 100) : 0,
        })),
        subjectStats: [...subjectAcc.entries()]
          .map(([subject_name, s]) => ({
            subject_name,
            total_entries: s.totalEntries,
            marked_entries: s.markedEntries,
            completion_pct:
              s.totalEntries > 0 ? Math.round((s.markedEntries / s.totalEntries) * 100) : 0,
            pass_count: s.passCount,
            pass_rate_pct:
              s.markedEntries > 0 ? Math.round((s.passCount / s.markedEntries) * 100) : 0,
            average_score:
              s.markedEntries > 0 ? Math.round((s.scoreSum / s.markedEntries) * 10) / 10 : 0,
          }))
          .sort((a, b) => b.average_score - a.average_score),
        classStats: [...classAcc.entries()]
          .map(([class_name, c]) => ({
            class_name,
            student_count: c.studentKeys.size,
            average_score: c.count > 0 ? Math.round((c.scoreSum / c.count) * 10) / 10 : 0,
            pass_rate_pct: c.count > 0 ? Math.round((c.passCount / c.count) * 100) : 0,
          }))
          .sort((a, b) => b.average_score - a.average_score),
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: null,
      error: err instanceof Error ? err.message : 'Failed to compute examination analytics.',
    };
  }
}

// ─────────────────────────────────────────────────────────────
// REPORT CARDS COMPILATION & GRADING SCALE ACTIVATION
// ─────────────────────────────────────────────────────────────

export interface ReportCardSubjectLine {
  subject_name: string;
  ca_score: number;
  exam_score: number;
  total_score: number;
  grade: string;
  gpa_points: number;
  remark: string;
  status: string;
}

export interface CompiledStudentReportCard {
  student_key: string;
  student_name: string;
  admission_number: string | null;
  class_name: string;
  session_name: string;
  academic_year: string;
  term: string;
  subjects: ReportCardSubjectLine[];
  average_score: number;
  gpa: number;
  rank: number;
  cohort_size: number;
  passed_subjects: number;
  total_subjects: number;
}

export interface ReportCardsWorkspaceData {
  school: {
    name: string;
    address: string | null;
    motto: string | null;
    principal_name: string;
    logo_url: string | null;
    principal_signature_url?: string | null;
    exam_officer_name?: string | null;
    exam_officer_signature_url?: string | null;
    form_master_name?: string | null;
    form_master_signature_url?: string | null;
  };
  sessions: ExamSessionRecord[];
  classes: string[];
  schemes: Array<{
    id: string;
    name: string;
    scale_type: string;
    description: string | null;
    is_default: boolean;
    band_count: number;
  }>;
  cards: CompiledStudentReportCard[];
}

export async function getReportCardsWorkspace(
  tenantSlug: string,
  filters: { sessionId?: string; className?: string } = {}
): Promise<{ success: boolean; data: ReportCardsWorkspaceData | null; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: null, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: null, error: 'Tenant not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, data: null, error: 'Database connection unavailable.' };
  }

  try {
    const [tenantRes, sessionsRes, classesRes, gradeConfig, officerSigs] = await Promise.all([
      pool.query(
        `SELECT name, address, logo_url FROM public.tenants WHERE id = $1 LIMIT 1`,
        [tenantId]
      ),
      pool.query(
        `SELECT * FROM public.exam_sessions WHERE tenant_id = $1 ORDER BY created_at DESC`,
        [tenantId]
      ),
      pool.query(
        `SELECT DISTINCT class_name FROM public.exam_marks WHERE tenant_id = $1 ORDER BY class_name ASC`,
        [tenantId]
      ),
      loadTenantDefaultGradeBands(pool, tenantId),
      readOfficerSignaturesByTenantId(tenantId),
    ]);

    let schemesRows: Array<Record<string, unknown>> = [];
    try {
      const sRes = await pool.query(
        `SELECT gs.id, gs.name, gs.scale_type, gs.description, gs.is_default,
                COUNT(gb.id)::int AS band_count
           FROM public.grading_schemes gs
           LEFT JOIN public.grading_bands gb ON gb.scheme_id = gs.id AND gb.tenant_id = gs.tenant_id
          WHERE gs.tenant_id = $1 AND COALESCE(gs.is_active, true) = true
          GROUP BY gs.id
          ORDER BY gs.is_default DESC, gs.name ASC`,
        [tenantId]
      );
      schemesRows = sRes.rows;
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    let motto: string | null = null;
    let principalName = 'The Principal';
    try {
      const tmplRes = await pool.query(
        `SELECT school_motto, principal_name
           FROM public.sl_admission_templates
          WHERE tenant_id = $1
          ORDER BY updated_at DESC
          LIMIT 1`,
        [tenantId]
      );
      if (tmplRes.rows.length > 0) {
        motto = tmplRes.rows[0].school_motto || null;
        principalName = tmplRes.rows[0].principal_name || 'The Principal';
      }
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    const activeSessionId =
      (filters.sessionId ? validUuidOrNull(filters.sessionId) : null) ||
      (sessionsRes.rows[0]?.id ? String(sessionsRes.rows[0].id) : null);

    const activeSessionObj = sessionsRes.rows.find((s: ExamSessionRecord) => String(s.id) === activeSessionId) || null;

    const params: unknown[] = [tenantId];
    const conds: string[] = [
      'em.tenant_id = $1',
      `(em.status IN ('Finalized', 'Approved', 'Published') OR COALESCE(em.ca_score, 0) > 0 OR COALESCE(em.exam_score, 0) > 0)`,
    ];
    let pIdx = 2;
    if (activeSessionId) {
      conds.push(`em.session_id = $${pIdx++}`);
      params.push(activeSessionId);
    }
    if (filters.className && filters.className.trim()) {
      conds.push(`LOWER(TRIM(em.class_name)) = LOWER(TRIM($${pIdx++}))`);
      params.push(filters.className.trim());
    }

    const marksRes = await pool.query(
      `SELECT COALESCE(em.student_uuid::text, NULLIF(TRIM(em.admission_number), ''), em.student_id, em.student_name) AS student_key,
              em.student_name,
              em.admission_number,
              em.class_name,
              em.subject_name,
              COALESCE(em.ca_score, 0)::numeric AS ca_score,
              COALESCE(em.exam_score, 0)::numeric AS exam_score,
              COALESCE(em.total_score, COALESCE(em.ca_score, 0) + COALESCE(em.exam_score, 0))::numeric AS total_score,
              em.grade,
              em.status
         FROM public.exam_marks em
        WHERE ${conds.join(' AND ')}
        ORDER BY em.student_name ASC, em.subject_name ASC`,
      params
    );

    const byStudent = new Map<
      string,
      {
        student_name: string;
        admission_number: string | null;
        class_name: string;
        subjects: ReportCardSubjectLine[];
      }
    >();

    for (const r of marksRes.rows) {
      const key = String(r.student_key);
      const totalScore = Math.round(Number(r.total_score || 0) * 10) / 10;
      const band = mapScoreToBand(totalScore, gradeConfig.bands);
      const existing = byStudent.get(key) || {
        student_name: String(r.student_name),
        admission_number: r.admission_number ? String(r.admission_number) : null,
        class_name: String(r.class_name),
        subjects: [],
      };
      existing.subjects.push({
        subject_name: String(r.subject_name),
        ca_score: Math.round(Number(r.ca_score || 0) * 10) / 10,
        exam_score: Math.round(Number(r.exam_score || 0) * 10) / 10,
        total_score: totalScore,
        grade: r.grade ? String(r.grade) : band.letter,
        gpa_points: band.gpa_points,
        remark: band.remark,
        status: String(r.status || 'Finalized'),
      });
      byStudent.set(key, existing);
    }

    const preliminary = [...byStudent.entries()].map(([student_key, item]) => {
      const totalSubj = item.subjects.length;
      const avg =
        totalSubj > 0
          ? Math.round((item.subjects.reduce((s, x) => s + x.total_score, 0) / totalSubj) * 10) / 10
          : 0;
      const gpa =
        totalSubj > 0
          ? Math.round((item.subjects.reduce((s, x) => s + x.gpa_points, 0) / totalSubj) * 100) / 100
          : 0;
      const passedSubjects = item.subjects.filter(
        (x) => mapScoreToBand(x.total_score, gradeConfig.bands).is_pass
      ).length;

      return {
        student_key,
        student_name: item.student_name,
        admission_number: item.admission_number,
        class_name: item.class_name,
        session_name: activeSessionObj ? String(activeSessionObj.name) : 'All Recorded Sessions',
        academic_year: activeSessionObj ? String(activeSessionObj.academic_year) : 'Current Year',
        term: activeSessionObj ? String(activeSessionObj.term) : 'All Terms',
        subjects: item.subjects,
        average_score: avg,
        gpa,
        passed_subjects: passedSubjects,
        total_subjects: totalSubj,
      };
    });

    preliminary.sort((a, b) => b.average_score - a.average_score);
    const cohortSize = preliminary.length;
    let prevAvg: number | null = null;
    let currentRank = 0;

    const cards: CompiledStudentReportCard[] = preliminary.map((item, idx) => {
      if (prevAvg === null || item.average_score < prevAvg) {
        currentRank = idx + 1;
        prevAvg = item.average_score;
      }
      return {
        ...item,
        rank: currentRank,
        cohort_size: cohortSize,
      };
    });

    const tenantRow = tenantRes.rows[0] || {};
    const principalSig =
      officerSigs.find((s) => s.roleDesignation === 'principal') ||
      officerSigs.find((s) => s.roleDesignation === 'vice_principal') ||
      officerSigs.find((s) => s.roleDesignation === 'school_admin') ||
      null;
    const examOfficerSig = officerSigs.find((s) => s.roleDesignation === 'exam_officer') || null;
    const formMasterSig = officerSigs.find((s) => s.roleDesignation === 'form_master') || null;

    return {
      success: true,
      data: {
        school: {
          name: String(tenantRow.name || 'School'),
          address: tenantRow.address ? String(tenantRow.address) : null,
          motto,
          principal_name:
            principalName === 'The Principal' && principalSig?.officerName
              ? principalSig.officerName
              : principalName,
          logo_url: tenantRow.logo_url ? String(tenantRow.logo_url) : null,
          principal_signature_url: principalSig?.signatureDataUrl || null,
          exam_officer_name: examOfficerSig?.officerName || null,
          exam_officer_signature_url: examOfficerSig?.signatureDataUrl || null,
          form_master_name: formMasterSig?.officerName || null,
          form_master_signature_url: formMasterSig?.signatureDataUrl || null,
        },
        sessions: sessionsRes.rows,
        classes: classesRes.rows.map((c: { class_name: unknown }) => String(c.class_name)),
        schemes: schemesRows.map((s) => ({
          id: String(s.id),
          name: String(s.name),
          scale_type: String(s.scale_type),
          description: s.description ? String(s.description) : null,
          is_default: Boolean(s.is_default),
          band_count: Number(s.band_count) || 0,
        })),
        cards,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: null,
      error: err instanceof Error ? err.message : 'Failed to compile report cards.',
    };
  }
}

export async function activateDefaultGradingScheme(
  tenantSlug: string,
  schemeId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.categories.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const validId = validUuidOrNull(schemeId);
  if (!tenantId || !validId) {
    return { success: false, error: 'Invalid grading scheme identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const check = await client.query(
      `SELECT id FROM public.grading_schemes WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [validId, tenantId]
    );
    if (check.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Grading scheme not found for this school.' };
    }
    await client.query(
      `UPDATE public.grading_schemes SET is_default = false WHERE tenant_id = $1`,
      [tenantId]
    );
    await client.query(
      `UPDATE public.grading_schemes SET is_default = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
      [validId, tenantId]
    );
    await client.query('COMMIT');
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/report-cards`);
    revalidatePath(`/${tenantSlug}/admin/academics/examinations/gpa`);
    revalidatePath(`/${tenantSlug}/admin/academics/grading`);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => {});
    return { success: false, error: err instanceof Error ? err.message : 'Failed to activate grading scheme.' };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// VERIFIED ACADEMIC TRANSCRIPTS
// ─────────────────────────────────────────────────────────────

export interface TranscriptSubjectEntry {
  academic_year: string;
  term: string;
  session_name: string;
  subject_name: string;
  total_score: number;
  grade: string;
  gpa_points: number;
}

export interface StudentTranscriptRecord {
  student_id: string;
  student_name: string;
  admission_number: string | null;
  class_name: string | null;
  transcript_code: string;
  document_id: string | null;
  issued_on: string | null;
  verification_hash: string;
  cumulative_average: number;
  cumulative_gpa: number;
  subjects_completed: number;
  entries: TranscriptSubjectEntry[];
}

export interface TranscriptsWorkspaceData {
  school: {
    name: string;
    address: string | null;
    principal_name: string;
    principal_signature_url?: string | null;
    registrar_name?: string | null;
    registrar_signature_url?: string | null;
  };
  transcripts: StudentTranscriptRecord[];
  candidateStudents: Array<{
    id: string;
    full_name: string;
    admission_number: string | null;
    subjects_recorded: number;
  }>;
}

export async function getTranscriptsWorkspace(
  tenantSlug: string
): Promise<{ success: boolean; data: TranscriptsWorkspaceData | null; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'exams.results.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: null, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: null, error: 'Tenant not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, data: null, error: 'Database connection unavailable.' };
  }

  try {
    const [tenantRes, studentsRes, marksRes, gradeConfig] = await Promise.all([
      pool.query(`SELECT name, address FROM public.tenants WHERE id = $1 LIMIT 1`, [tenantId]),
      pool.query(
        `SELECT s.id,
                TRIM(CONCAT_WS(' ', s.first_name, s.last_name)) AS full_name,
                s.admission_number
           FROM public.students s
          WHERE s.tenant_id = $1
          ORDER BY s.first_name ASC, s.last_name ASC`,
        [tenantId]
      ),
      pool.query(
        `SELECT em.student_uuid,
                em.student_id,
                em.student_name,
                em.admission_number,
                em.class_name,
                em.subject_name,
                COALESCE(em.total_score, COALESCE(em.ca_score, 0) + COALESCE(em.exam_score, 0))::numeric AS total_score,
                em.grade,
                COALESCE(s.academic_year, 'Current Year') AS academic_year,
                COALESCE(s.term, 'Term') AS term,
                COALESCE(s.name, 'Examination') AS session_name
           FROM public.exam_marks em
           LEFT JOIN public.exam_sessions s ON s.id = em.session_id AND s.tenant_id = em.tenant_id
          WHERE em.tenant_id = $1
            AND (
              em.status IN ('Finalized', 'Approved', 'Published')
              OR COALESCE(em.ca_score, 0) > 0
              OR COALESCE(em.exam_score, 0) > 0
            )
          ORDER BY academic_year ASC, term ASC, em.subject_name ASC`,
        [tenantId]
      ),
      loadTenantDefaultGradeBands(pool, tenantId),
    ]);
    const officerSigs = await readOfficerSignaturesByTenantId(tenantId);

    const docsByStudent = new Map<string, { id: string; document_number: string; issued_on: string | null }>();
    try {
      const docsRes = await pool.query(
        `SELECT id, student_id, document_number, issued_on::text AS issued_on
           FROM public.school_documents
          WHERE tenant_id = $1 AND entity_type = 'student' AND category = 'transcript' AND student_id IS NOT NULL
          ORDER BY created_at DESC`,
        [tenantId]
      );
      for (const d of docsRes.rows) {
        const sid = String(d.student_id);
        if (!docsByStudent.has(sid)) {
          docsByStudent.set(sid, {
            id: String(d.id),
            document_number: String(d.document_number),
            issued_on: d.issued_on ? String(d.issued_on) : null,
          });
        }
      }
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    const admToStudentId = new Map<string, string>();
    const studentById = new Map<string, { id: string; full_name: string; admission_number: string | null }>();
    for (const st of studentsRes.rows) {
      const id = String(st.id);
      const adm = st.admission_number ? String(st.admission_number).trim() : null;
      studentById.set(id, { id, full_name: String(st.full_name), admission_number: adm });
      if (adm) admToStudentId.set(adm.toLowerCase(), id);
    }

    const entriesByStudent = new Map<string, { className: string | null; entries: TranscriptSubjectEntry[] }>();
    for (const m of marksRes.rows) {
      const matchedId =
        (m.student_uuid && studentById.has(String(m.student_uuid)) ? String(m.student_uuid) : null) ||
        (studentById.has(String(m.student_id)) ? String(m.student_id) : null) ||
        (m.admission_number ? admToStudentId.get(String(m.admission_number).trim().toLowerCase()) || null : null);
      if (!matchedId) continue;

      const score = Math.round(Number(m.total_score || 0) * 10) / 10;
      const band = mapScoreToBand(score, gradeConfig.bands);
      const holder = entriesByStudent.get(matchedId) || {
        className: m.class_name ? String(m.class_name) : null,
        entries: [],
      };
      holder.className = holder.className || (m.class_name ? String(m.class_name) : null);
      holder.entries.push({
        academic_year: String(m.academic_year),
        term: String(m.term),
        session_name: String(m.session_name),
        subject_name: String(m.subject_name),
        total_score: score,
        grade: m.grade ? String(m.grade) : band.letter,
        gpa_points: band.gpa_points,
      });
      entriesByStudent.set(matchedId, holder);
    }

    const transcripts: StudentTranscriptRecord[] = [];
    for (const st of studentsRes.rows) {
      const id = String(st.id);
      const doc = docsByStudent.get(id);
      const markData = entriesByStudent.get(id);
      if (!doc && (!markData || markData.entries.length === 0)) continue;

      const entries = markData?.entries || [];
      const subjCount = entries.length;
      const cumAvg =
        subjCount > 0
          ? Math.round((entries.reduce((s, e) => s + e.total_score, 0) / subjCount) * 10) / 10
          : 0;
      const cumGpa =
        subjCount > 0
          ? Math.round((entries.reduce((s, e) => s + e.gpa_points, 0) / subjCount) * 100) / 100
          : 0;

      const canonicalPayload = JSON.stringify({
        tenantId,
        studentId: id,
        entries: entries.map((e) => `${e.academic_year}|${e.term}|${e.subject_name}|${e.total_score}`),
      });
      const digest = `sha256-${crypto.createHash('sha256').update(canonicalPayload).digest('hex').slice(0, 16)}`;
      const fallbackCode = `TR-${(st.admission_number || id.slice(0, 6)).replace(/[^A-Za-z0-9-]/g, '').toUpperCase()}-${digest.slice(-5).toUpperCase()}`;

      transcripts.push({
        student_id: id,
        student_name: String(st.full_name),
        admission_number: st.admission_number ? String(st.admission_number) : null,
        class_name: markData?.className || null,
        transcript_code: doc?.document_number || fallbackCode,
        document_id: doc?.id || null,
        issued_on: doc?.issued_on || null,
        verification_hash: digest,
        cumulative_average: cumAvg,
        cumulative_gpa: cumGpa,
        subjects_completed: subjCount,
        entries,
      });
    }

    let principalName = 'The Principal';
    try {
      const tmplRes = await pool.query(
        `SELECT principal_name FROM public.sl_admission_templates WHERE tenant_id = $1 ORDER BY updated_at DESC LIMIT 1`,
        [tenantId]
      );
      if (tmplRes.rows.length > 0 && tmplRes.rows[0].principal_name) {
        principalName = String(tmplRes.rows[0].principal_name);
      }
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    const tenantRow = tenantRes.rows[0] || {};
    const principalSig =
      officerSigs.find((s) => s.roleDesignation === 'principal') ||
      officerSigs.find((s) => s.roleDesignation === 'vice_principal') ||
      officerSigs.find((s) => s.roleDesignation === 'school_admin') ||
      null;
    const registrarSig =
      officerSigs.find((s) => s.roleDesignation === 'registrar') ||
      officerSigs.find((s) => s.roleDesignation === 'exam_officer') ||
      null;

    return {
      success: true,
      data: {
        school: {
          name: String(tenantRow.name || 'School'),
          address: tenantRow.address ? String(tenantRow.address) : null,
          principal_name:
            principalName === 'The Principal' && principalSig?.officerName
              ? principalSig.officerName
              : principalName,
          principal_signature_url: principalSig?.signatureDataUrl || null,
          registrar_name: registrarSig?.officerName || null,
          registrar_signature_url: registrarSig?.signatureDataUrl || null,
        },
        transcripts,
        candidateStudents: studentsRes.rows.map((st: Record<string, unknown>) => ({
          id: String(st.id),
          full_name: String(st.full_name),
          admission_number: st.admission_number ? String(st.admission_number) : null,
          subjects_recorded: entriesByStudent.get(String(st.id))?.entries.length || 0,
        })),
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: null,
      error: err instanceof Error ? err.message : 'Failed to load transcripts workspace.',
    };
  }
}

export async function issueStudentTranscript(
  tenantSlug: string,
  studentId: string
): Promise<{ success: boolean; documentNumber?: string; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.results.approve',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const validStudentId = validUuidOrNull(studentId);
  if (!tenantId || !validStudentId) {
    return { success: false, error: 'Invalid student identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  try {
    const stRes = await pool.query(
      `SELECT id, TRIM(CONCAT_WS(' ', first_name, last_name)) AS full_name, admission_number
         FROM public.students
        WHERE id = $1 AND tenant_id = $2
        LIMIT 1`,
      [validStudentId, tenantId]
    );
    if (stRes.rows.length === 0) {
      return { success: false, error: 'Student not found for this school.' };
    }
    const student = stRes.rows[0];
    const codeSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const admSlug = String(student.admission_number || validStudentId.slice(0, 6))
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase();
    const documentNumber = `TR-${admSlug}-${codeSuffix}`;

    const docRes = await pool.query(
      `INSERT INTO public.school_documents (
        tenant_id, document_number, title, description, entity_type, student_id,
        category, status, visibility, issued_on, verified_by, verified_at, uploaded_by
      ) VALUES ($1, $2, $3, $4, 'student', $5, 'transcript', 'verified', 'admin_only', CURRENT_DATE, $6, NOW(), $6)
      RETURNING id`,
      [
        tenantId,
        documentNumber,
        `Official Academic Transcript — ${student.full_name}`,
        `Compiled academic transcript generated by Examination Office.`,
        validStudentId,
        authorization.authContext.actorId,
      ]
    );

    if (docRes.rows[0]?.id) {
      await pool
        .query(
          `INSERT INTO public.document_access_logs (tenant_id, document_id, action, actor_id, notes)
           VALUES ($1, $2, 'verified', $3, 'Issued verified official academic transcript')`,
          [tenantId, docRes.rows[0].id, authorization.authContext.actorId]
        )
        .catch(() => {});
    }

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/transcripts`);
    return { success: true, documentNumber };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to record official transcript.' };
  }
}

// ─────────────────────────────────────────────────────────────
// MALPRACTICE RESOLUTION & PUBLICATION REGISTRATION
// ─────────────────────────────────────────────────────────────

export async function resolveExamMalpractice(
  tenantSlug: string,
  malpracticeId: string,
  payload: { status: string; resolution?: string; resolved?: boolean }
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.malpractice.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const validId = validUuidOrNull(malpracticeId);
  if (!tenantId || !validId) {
    return { success: false, error: 'Invalid malpractice case identifier.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  try {
    const cleanStatus = String(payload.status || 'Investigating').trim();
    const isResolved = payload.resolved ?? cleanStatus === 'Resolved';
    await pool.query(
      `UPDATE public.exam_malpractices
          SET status = $1,
              resolution = COALESCE($2, resolution),
              resolved = $3,
              resolved_by = CASE WHEN $3 THEN $4 ELSE resolved_by END,
              resolved_at = CASE WHEN $3 THEN NOW() ELSE resolved_at END
        WHERE id = $5 AND tenant_id = $6`,
      [
        cleanStatus,
        payload.resolution?.trim() || null,
        isResolved,
        authorization.authContext.actorId,
        validId,
        tenantId,
      ]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/moderation`);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update malpractice case.' };
  }
}

export async function createExamPublication(
  tenantSlug: string,
  payload: { session_id: string; name: string; release_date?: string | null }
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.results.publish',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const validSessionId = validUuidOrNull(payload.session_id);
  if (!tenantId || !validSessionId) {
    return { success: false, error: 'Valid examination session is required.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  try {
    const sessionCheck = await pool.query(
      `SELECT id, name FROM public.exam_sessions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [validSessionId, tenantId]
    );
    if (sessionCheck.rows.length === 0) {
      return { success: false, error: 'Exam session not found for this school.' };
    }

    const pubName = String(payload.name || '').trim() || String(sessionCheck.rows[0].name);
    await pool.query(
      `INSERT INTO public.exam_results_publication (
        session_id, tenant_id, name, release_date, published, portal_visibility
      ) VALUES ($1, $2, $3, $4, false, false)`,
      [validSessionId, tenantId, pubName, payload.release_date || null]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/publish`);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to register result publication.' };
  }
}

