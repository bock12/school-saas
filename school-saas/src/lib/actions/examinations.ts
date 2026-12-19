'use server';

import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';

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

    const res = await pool.query(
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
}

export interface ExamMarkPayload {
  ca_score?: number | null;
  exam_score?: number | null;
  total_score?: number | null;
  grade?: string | null;
  status?: string;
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
      return { success: true, data: res.rows };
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

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let pIdx = 1;

    if (payload.ca_score !== undefined) {
      sets.push(`ca_score = $${pIdx++}`);
      params.push(payload.ca_score);
    }
    if (payload.exam_score !== undefined) {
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
  }
): Promise<{ success: boolean; mark?: ExamMarkRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'exams.results.enter',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const scheduleCheck = await pool.query(
      'SELECT id, session_id FROM exam_schedules WHERE id = $1 AND tenant_id = $2 LIMIT 1',
      [scheduleId, tenantId]
    );
    if (scheduleCheck.rows.length === 0) {
      return { success: false, error: 'Exam schedule not found for this school.' };
    }

    // total_score is a GENERATED ALWAYS column in exam_marks and must not be inserted directly.
    const res = await pool.query(
      `INSERT INTO exam_marks (
        tenant_id, session_id, schedule_id, student_id, student_name, admission_number,
        class_name, subject_name, ca_score, exam_score, grade, status, marked_by, marked_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'Pending Finalization', $12, NOW())
      RETURNING *`,
      [
        tenantId,
        scheduleCheck.rows[0].session_id,
        scheduleId,
        payload.student_id,
        payload.student_name,
        payload.admission_number || null,
        payload.class_name,
        payload.subject_name,
        payload.ca_score ?? 0,
        payload.exam_score ?? 0,
        payload.grade || null,
        authorization.authContext.actorId,
      ]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/examinations/marks`);

    return { success: true, mark: res.rows[0] };
  } catch (err: any) {
    return { success: false, error: err.message };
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
