'use server';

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

      const formatted = dataRes.rows.map((row: any) => ({
        ...row,
        start_date: row.start_date instanceof Date ? row.start_date.toISOString().split('T')[0] : row.start_date,
        end_date: row.end_date instanceof Date ? row.end_date.toISOString().split('T')[0] : row.end_date,
        mark_deadline: row.mark_deadline instanceof Date ? row.mark_deadline.toISOString() : row.mark_deadline,
        approved_at: row.approved_at instanceof Date ? row.approved_at.toISOString() : row.approved_at,
        created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
        updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
      }));

      return { success: true, data: formatted, total };
    }

    let query = createAdminClient()
      .from('exam_sessions')
      .select('*', { count: 'exact' })
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });

    if (filters.search) query = query.ilike('name', `%${filters.search}%`);
    if (filters.status) query = query.eq('status', filters.status);
    if (filters.academic_year) query = query.eq('academic_year', filters.academic_year);
    if (filters.term) query = query.eq('term', filters.term);

    const { data, count, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as any, total: count || 0 };
  } catch (err: any) {
    console.error('getExamSessions error:', err);
    return { success: false, data: [], total: 0, error: err.message };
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
  } catch (err: any) {
    console.error('createExamSession error:', err);
    return { success: false, error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
    return { success: true, data: (data || []) as any };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
    return { success: true, data: (data || []) as any };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
    return { success: true, data: (data || []) as any };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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
    return { success: true, data: (data || []) as any };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
    return { success: true, data: (data || []) as any };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
      let query = 'SELECT * FROM exam_invigilation WHERE tenant_id = $1';
      const params: unknown[] = [tenantId];
      if (sessionId) {
        query = `SELECT ei.* FROM exam_invigilation ei
                 JOIN exam_schedules es ON ei.schedule_id = es.id
                 WHERE ei.tenant_id = $1 AND es.session_id = $2`;
        params.push(sessionId);
      }
      query += ' ORDER BY assigned_at DESC';
      const res = await pool.query(query, params);
      return { success: true, data: res.rows };
    }

    // Supabase fallback would need a different approach - skip for now
    return { success: true, data: [] };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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

    await pool.query(
      `INSERT INTO exam_invigilation (schedule_id, tenant_id, teacher_id, teacher_name, status)
       VALUES ($1, $2, $3, $4, 'Assigned')`,
      [scheduleId, tenantId, teacherId, teacherName]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/invigilation`);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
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
  } catch (err: any) {
    return { success: false, data: null, error: err.message };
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
    return { success: true, data: (data || []) as any };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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
        const configuredComponents: AssessmentComponentRecord[] = configuredRes.rows.map((component: any) => ({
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
      const configuredComponents: AssessmentComponentRecord[] = configuredRes.rows.map((component: any) => ({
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
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    if (isMissingSchemaError(err)) {
      return {
        success: false,
        error: 'Run migration 065_customizable_assessment_components.sql before saving component-based marks.',
      };
    }
    return { success: false, error: err.message };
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
    return { success: true, data: (data || []) as any };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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
  } catch (err: any) {
    console.error('createExamCategory error:', err);
    return { success: false, error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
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
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
