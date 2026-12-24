'use server';

import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import {
  validateTransferCompletion,
  type ClearanceState,
  type TransferDirection,
  type TransferStatus,
} from '@/lib/allocations/engine';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface TransferClassOption {
  id: string;
  name: string;
}

export interface TransferSectionOption {
  id: string;
  class_id: string;
  name: string;
  capacity: number;
}

export interface TransferYearOption {
  id: string;
  name: string;
  is_current: boolean;
}

export interface TransferStudentOption {
  id: string;
  admissionNumber: string | null;
  fullName: string;
  classId: string | null;
  className: string | null;
  sectionId: string | null;
  sectionName: string | null;
  outstandingBalance: number;
  isActive: boolean;
}

export interface TransferRecordRow {
  id: string;
  transferNumber: string;
  certificateNumber: string | null;
  direction: TransferDirection;
  studentId: string | null;
  studentName: string;
  studentCode: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
  targetClassId: string | null;
  targetSectionId: string | null;
  academicYearId: string | null;
  classLabel: string;
  associatedSchool: string;
  transferDate: string;
  reason: string | null;
  notes: string | null;
  status: TransferStatus;
  clearanceFees: ClearanceState;
  clearanceLibrary: ClearanceState;
  clearanceDocuments: ClearanceState;
  previousRecordsVerified: boolean;
  certificateIssuedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface TransfersWorkspaceData {
  tenantName: string;
  academicYears: TransferYearOption[];
  classes: TransferClassOption[];
  sections: TransferSectionOption[];
  students: TransferStudentOption[];
  transfers: TransferRecordRow[];
  permissions: {
    canManage: boolean;
  };
  migrationNotice: string | null;
}

function generateTransferNumber(prefix: 'TR' | 'TC'): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${suffix}`;
}

function generateCryptoAdmissionNumber(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ADM-${year}-${suffix}`;
}

function normalizeGender(raw: string | null | undefined): 'male' | 'female' | 'other' | null {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'male' || s === 'm') return 'male';
  if (s === 'female' || s === 'f') return 'female';
  if (s === 'other') return 'other';
  return null;
}

function toIsoDate(val: unknown): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'string') return val.slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function toIsoTimestamp(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function revalidateTransferPaths(tenantSlug: string): void {
  revalidatePath(`/${tenantSlug}/admin/students/transfers`);
  revalidatePath(`/${tenantSlug}/admin/students/allocation`);
  revalidatePath(`/${tenantSlug}/admin/students`);
}

async function appendTransferAuditSafe(
  client: { query: (sql: string, params?: unknown[]) => Promise<unknown> },
  input: {
    tenantId: string;
    studentId: string;
    fromStatus: 'active' | 'transferred_out';
    toStatus: 'active' | 'transferred_out';
    eventType: string;
    sourceId: string;
    reason: string;
    actorId: string | null;
  },
): Promise<void> {
  try {
    await client.query('SAVEPOINT sp_transfer_audit');
    await client.query(
      `INSERT INTO public.student_lifecycle_events (
         tenant_id, student_id, from_status, to_status,
         event_type, source_entity, source_id, reason, actor_id
       ) VALUES ($1, $2, $3, $4, $5, 'student_transfers', $6, $7, $8)`,
      [
        input.tenantId,
        input.studentId,
        input.fromStatus,
        input.toStatus,
        input.eventType,
        input.sourceId,
        input.reason,
        input.actorId,
      ],
    );
    await client.query('RELEASE SAVEPOINT sp_transfer_audit');
  } catch {
    try {
      await client.query('ROLLBACK TO SAVEPOINT sp_transfer_audit');
    } catch {
      // Ignore savepoint rollback failure
    }
  }
}

async function applyTransferLifecycleEffectsInTx(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> },
  input: {
    tenantId: string;
    transferId: string;
    direction: TransferDirection;
    status: TransferStatus;
    studentId: string | null;
    studentName: string;
    studentCode: string | null;
    gender: string | null;
    dateOfBirth: string | null;
    guardianName: string | null;
    guardianPhone: string | null;
    guardianEmail: string | null;
    targetSectionId: string | null;
    academicYearId: string | null;
    associatedSchool: string;
    reason: string | null;
    actorId: string | null;
  },
): Promise<{ linkedStudentId: string | null; issuedCode: string | null }> {
  let linkedStudentId = input.studentId;
  let issuedCode = input.studentCode;

  if (input.status !== 'completed') {
    return { linkedStudentId, issuedCode };
  }

  if (input.direction === 'outgoing') {
    if (!linkedStudentId) {
      throw new Error('Outgoing transfer must be linked to an existing student record before completion.');
    }

    // Close active enrollments for the student
    try {
      await client.query('SAVEPOINT sp_close_enr');
      await client.query(
        `UPDATE public.class_enrollments
            SET is_current = false,
                enrollment_outcome = 'transferred_out'
          WHERE tenant_id = $1 AND student_id = $2 AND COALESCE(is_current, true) = true`,
        [input.tenantId, linkedStudentId],
      );
      await client.query('RELEASE SAVEPOINT sp_close_enr');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_close_enr');
    }

    // Update student lifecycle_status (trigger keeps is_active = false synced; fallback updates is_active directly)
    try {
      await client.query('SAVEPOINT sp_mark_stu_out');
      await client.query(
        `UPDATE public.students
            SET lifecycle_status = 'transferred_out', is_active = false, updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [linkedStudentId, input.tenantId],
      );
      await client.query('RELEASE SAVEPOINT sp_mark_stu_out');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_mark_stu_out');
      await client.query(
        `UPDATE public.students SET is_active = false, updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [linkedStudentId, input.tenantId],
      );
    }

    await appendTransferAuditSafe(client, {
      tenantId: input.tenantId,
      studentId: linkedStudentId,
      fromStatus: 'active',
      toStatus: 'transferred_out',
      eventType: 'student_transferred_out',
      sourceId: input.transferId,
      reason: `Transferred out to ${input.associatedSchool}${input.reason ? ` (${input.reason})` : ''}`,
      actorId: input.actorId,
    });

    return { linkedStudentId, issuedCode };
  }

  // Incoming transfer completed -> ensure student record exists and enroll if target_section_id provided
  if (!linkedStudentId) {
    const parts = input.studentName.trim().split(/\s+/);
    const firstName = parts[0] || input.studentName.trim();
    const lastName = parts.slice(1).join(' ') || 'Student';
    issuedCode = issuedCode?.trim() || generateCryptoAdmissionNumber();

    // Check if admission_number already exists for this tenant (reactivate if previously transferred/archived)
    const existingByCode = await client.query(
      `SELECT id FROM public.students WHERE tenant_id = $1 AND admission_number = $2 LIMIT 1`,
      [input.tenantId, issuedCode],
    );

    if (existingByCode.rows.length > 0) {
      linkedStudentId = String(existingByCode.rows[0].id);
      try {
        await client.query('SAVEPOINT sp_reactivate');
        await client.query(
          `UPDATE public.students
              SET lifecycle_status = 'active', is_active = true, updated_at = NOW()
            WHERE id = $1 AND tenant_id = $2`,
          [linkedStudentId, input.tenantId],
        );
        await client.query('RELEASE SAVEPOINT sp_reactivate');
      } catch {
        await client.query('ROLLBACK TO SAVEPOINT sp_reactivate');
        await client.query(
          `UPDATE public.students SET is_active = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
          [linkedStudentId, input.tenantId],
        );
      }
    } else {
      const inserted = await client.query(
        `INSERT INTO public.students (
           tenant_id, admission_number, first_name, last_name, gender, date_of_birth,
           guardian_name, guardian_phone, guardian_email, is_active, admitted_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, NOW())
         RETURNING id, admission_number`,
        [
          input.tenantId,
          issuedCode,
          firstName,
          lastName,
          normalizeGender(input.gender),
          input.dateOfBirth || null,
          input.guardianName || null,
          input.guardianPhone || null,
          input.guardianEmail || null,
        ],
      );
      linkedStudentId = String(inserted.rows[0].id);
      issuedCode = (inserted.rows[0].admission_number as string | null) ?? issuedCode;
    }
  } else {
    try {
      await client.query('SAVEPOINT sp_mark_stu_in');
      await client.query(
        `UPDATE public.students
            SET lifecycle_status = 'active', is_active = true, updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [linkedStudentId, input.tenantId],
      );
      await client.query('RELEASE SAVEPOINT sp_mark_stu_in');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_mark_stu_in');
      await client.query(
        `UPDATE public.students SET is_active = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
        [linkedStudentId, input.tenantId],
      );
    }
  }

  // Enroll in target section if provided and an academic year is available
  let yearId = input.academicYearId;
  if (!yearId) {
    const yrRes = await client.query(
      `SELECT id FROM public.academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
      [input.tenantId],
    );
    yearId = (yrRes.rows[0]?.id as string | undefined) ?? null;
  }

  if (linkedStudentId && input.targetSectionId && yearId) {
    try {
      await client.query('SAVEPOINT sp_enr_in');
      await client.query(
        `INSERT INTO public.class_enrollments (tenant_id, student_id, section_id, academic_year_id, is_current)
         VALUES ($1, $2, $3, $4, true)
         ON CONFLICT (student_id, section_id, academic_year_id) DO UPDATE SET is_current = true`,
        [input.tenantId, linkedStudentId, input.targetSectionId, yearId],
      );
      await client.query('RELEASE SAVEPOINT sp_enr_in');
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT sp_enr_in');
    }
  }

  if (linkedStudentId) {
    await appendTransferAuditSafe(client, {
      tenantId: input.tenantId,
      studentId: linkedStudentId,
      fromStatus: 'transferred_out',
      toStatus: 'active',
      eventType: 'student_transferred_in',
      sourceId: input.transferId,
      reason: `Incoming transfer completed from ${input.associatedSchool}`,
      actorId: input.actorId,
    });
  }

  return { linkedStudentId, issuedCode };
}

export async function getTransfersWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; data: TransfersWorkspaceData; error?: string }> {
  const empty: TransfersWorkspaceData = {
    tenantName: tenantSlug,
    academicYears: [],
    classes: [],
    sections: [],
    students: [],
    transfers: [],
    permissions: { canManage: false },
    migrationNotice: null,
  };

  const auth = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });
  if (!auth.ok) {
    return { success: false, data: empty, error: auth.error };
  }
  const tenantId = auth.target.tenantId;
  if (!tenantId) {
    return { success: false, data: empty, error: 'School not found.' };
  }

  const manageAuth = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  const pool = getPgPool();
  if (!pool) {
    return {
      success: false,
      data: { ...empty, permissions: { canManage: manageAuth.ok } },
      error: 'Database connection unavailable.',
    };
  }

  try {
    const [tenantRes, yearsRes, classesRes, sectionsRes, studentsRes, feeRes] = await Promise.all([
      pool.query(`SELECT name FROM public.tenants WHERE id = $1 LIMIT 1`, [tenantId]),
      pool.query(
        `SELECT id, name, COALESCE(is_current, false) AS is_current
           FROM public.academic_years
          WHERE tenant_id = $1
          ORDER BY is_current DESC, start_date DESC, name DESC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, name FROM public.classes WHERE tenant_id = $1 ORDER BY sort_order ASC, name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT id, class_id, name, COALESCE(capacity, 40) AS capacity
           FROM public.sections WHERE tenant_id = $1 ORDER BY name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT st.id, st.admission_number, st.first_name, st.last_name, st.is_active,
                enr.class_id, enr.class_name, enr.section_id, enr.section_name
           FROM public.students st
           LEFT JOIN LATERAL (
             SELECT sec.class_id, c.name AS class_name, ce.section_id, sec.name AS section_name
               FROM public.class_enrollments ce
               JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
               JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sec.tenant_id
              WHERE ce.tenant_id = st.tenant_id AND ce.student_id = st.id
              ORDER BY ce.created_at DESC
              LIMIT 1
           ) enr ON true
          WHERE st.tenant_id = $1
          ORDER BY st.is_active DESC, st.last_name ASC, st.first_name ASC`,
        [tenantId],
      ),
      pool.query(
        `SELECT student_id,
                COALESCE(SUM(GREATEST(0, COALESCE(total_amount, 0) - COALESCE(paid_amount, 0))), 0) AS balance
           FROM public.fee_invoices
          WHERE tenant_id = $1 AND status IN ('pending', 'partial', 'overdue')
          GROUP BY student_id`,
        [tenantId],
      ),
    ]);

    const balanceMap = new Map<string, number>();
    for (const r of feeRes.rows) {
      balanceMap.set(r.student_id, Number(r.balance ?? 0));
    }

    const students: TransferStudentOption[] = studentsRes.rows.map((s) => ({
      id: s.id,
      admissionNumber: s.admission_number ?? null,
      fullName: `${s.first_name} ${s.last_name}`.trim(),
      classId: s.class_id ?? null,
      className: s.class_name ?? null,
      sectionId: s.section_id ?? null,
      sectionName: s.section_name ?? null,
      outstandingBalance: balanceMap.get(s.id) ?? 0,
      isActive: Boolean(s.is_active),
    }));

    let transfers: TransferRecordRow[] = [];
    let migrationNotice: string | null = null;
    try {
      const trRes = await pool.query(
        `SELECT * FROM public.student_transfers
          WHERE tenant_id = $1
          ORDER BY transfer_date DESC, created_at DESC`,
        [tenantId],
      );
      transfers = trRes.rows.map((r) => ({
        id: r.id,
        transferNumber: r.transfer_number,
        certificateNumber: r.certificate_number ?? null,
        direction: r.direction,
        studentId: r.student_id ?? null,
        studentName: r.student_name,
        studentCode: r.student_code ?? null,
        gender: r.gender ?? null,
        dateOfBirth: r.date_of_birth ? toIsoDate(r.date_of_birth) : null,
        guardianName: r.guardian_name ?? null,
        guardianPhone: r.guardian_phone ?? null,
        guardianEmail: r.guardian_email ?? null,
        targetClassId: r.target_class_id ?? null,
        targetSectionId: r.target_section_id ?? null,
        academicYearId: r.academic_year_id ?? null,
        classLabel: r.class_label,
        associatedSchool: r.associated_school,
        transferDate: toIsoDate(r.transfer_date),
        reason: r.reason ?? null,
        notes: r.notes ?? null,
        status: r.status,
        clearanceFees: r.clearance_fees,
        clearanceLibrary: r.clearance_library,
        clearanceDocuments: r.clearance_documents,
        previousRecordsVerified: Boolean(r.previous_records_verified),
        certificateIssuedAt: toIsoTimestamp(r.certificate_issued_at),
        completedAt: toIsoTimestamp(r.completed_at),
        createdAt: toIsoTimestamp(r.created_at) ?? '',
      }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (/relation .*student_transfers.* does not exist/i.test(msg)) {
        migrationNotice =
          'Database migration 059_allocation_and_transfers_module.sql has not been applied yet. Run npm run migrate to enable persisted transfer records and clearance workflows.';
      } else {
        throw err;
      }
    }

    return {
      success: true,
      data: {
        tenantName: (tenantRes.rows[0]?.name as string | undefined) ?? tenantSlug,
        academicYears: yearsRes.rows as TransferYearOption[],
        classes: classesRes.rows as TransferClassOption[],
        sections: sectionsRes.rows.map((s) => ({
          id: s.id,
          class_id: s.class_id,
          name: s.name,
          capacity: Number(s.capacity ?? 40),
        })),
        students,
        transfers,
        permissions: { canManage: manageAuth.ok },
        migrationNotice,
      },
    };
  } catch (err: unknown) {
    console.error('getTransfersWorkspace error:', err);
    return {
      success: false,
      data: { ...empty, permissions: { canManage: manageAuth.ok } },
      error: err instanceof Error ? err.message : 'Failed to load transfers workspace.',
    };
  }
}

export async function createTransferRecord(
  tenantSlug: string,
  payload: {
    direction: TransferDirection;
    studentId?: string | null;
    studentName?: string;
    studentCode?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    guardianName?: string | null;
    guardianPhone?: string | null;
    guardianEmail?: string | null;
    targetClassId?: string | null;
    targetSectionId?: string | null;
    academicYearId?: string | null;
    classLabel?: string;
    associatedSchool: string;
    transferDate?: string;
    reason?: string | null;
    notes?: string | null;
    status?: TransferStatus;
    clearanceFees?: ClearanceState;
    clearanceLibrary?: ClearanceState;
    clearanceDocuments?: ClearanceState;
    previousRecordsVerified?: boolean;
  },
): Promise<{ success: boolean; transferId?: string; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = auth.target.tenantId;
  const actorId = auth.user.id;

  const associatedSchool = payload.associatedSchool?.trim();
  if (!associatedSchool) {
    return {
      success: false,
      error:
        payload.direction === 'incoming'
          ? 'Previous school name is required.'
          : 'Destination school name is required.',
    };
  }

  const nextStatus: TransferStatus = payload.status ?? 'verification';
  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const studentId = payload.studentId && UUID_PATTERN.test(payload.studentId) ? payload.studentId : null;
    let studentName = payload.studentName?.trim() || '';
    let studentCode = payload.studentCode?.trim() || null;
    let gender = normalizeGender(payload.gender);
    let dateOfBirth = payload.dateOfBirth || null;
    let guardianName = payload.guardianName?.trim() || null;
    let guardianPhone = payload.guardianPhone?.trim() || null;
    let guardianEmail = payload.guardianEmail?.trim() || null;
    let classLabel = payload.classLabel?.trim() || '';

    let clearanceFees: ClearanceState = payload.clearanceFees ?? 'pending';
    const clearanceLibrary: ClearanceState = payload.clearanceLibrary ?? 'pending';
    const clearanceDocuments: ClearanceState = payload.clearanceDocuments ?? 'pending';
    const previousRecordsVerified = Boolean(payload.previousRecordsVerified);

    if (payload.direction === 'outgoing') {
      if (!studentId) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Select an enrolled student for an outgoing transfer.' };
      }

      const stRes = await client.query(
        `SELECT st.*, enr.class_name, enr.section_name
           FROM public.students st
           LEFT JOIN LATERAL (
             SELECT c.name AS class_name, sec.name AS section_name
               FROM public.class_enrollments ce
               JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
               JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = sec.tenant_id
              WHERE ce.tenant_id = st.tenant_id AND ce.student_id = st.id
              ORDER BY ce.created_at DESC
              LIMIT 1
           ) enr ON true
          WHERE st.id = $1 AND st.tenant_id = $2
          LIMIT 1`,
        [studentId, tenantId],
      );

      if (stRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Selected student not found in this school.' };
      }

      const st = stRes.rows[0];
      studentName = `${st.first_name} ${st.last_name}`.trim();
      studentCode = (st.admission_number as string | null) ?? studentCode;
      gender = normalizeGender(st.gender as string | null);
      dateOfBirth = st.date_of_birth ? toIsoDate(st.date_of_birth) : null;
      guardianName = (st.guardian_name as string | null) ?? null;
      guardianPhone = (st.guardian_phone as string | null) ?? null;
      guardianEmail = (st.guardian_email as string | null) ?? null;
      classLabel =
        classLabel ||
        (st.class_name ? `${st.class_name}${st.section_name ? ` (${st.section_name})` : ''}` : 'Unassigned');

      if (!payload.clearanceFees) {
        const feeRes = await client.query(
          `SELECT COALESCE(SUM(GREATEST(0, COALESCE(total_amount, 0) - COALESCE(paid_amount, 0))), 0) AS bal
             FROM public.fee_invoices
            WHERE tenant_id = $1 AND student_id = $2 AND status IN ('pending', 'partial', 'overdue')`,
          [tenantId, studentId],
        );
        const bal = Number(feeRes.rows[0]?.bal ?? 0);
        clearanceFees = bal > 0 ? 'hold' : 'cleared';
      }
    } else {
      if (!studentName) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Student full name is required.' };
      }
      if (!classLabel && payload.targetClassId && UUID_PATTERN.test(payload.targetClassId)) {
        const clsRes = await client.query(
          `SELECT name FROM public.classes WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [payload.targetClassId, tenantId],
        );
        classLabel = (clsRes.rows[0]?.name as string | undefined) ?? 'Unassigned';
      }
      if (!classLabel) classLabel = 'Pending Placement';
    }

    const completionCheck = validateTransferCompletion({
      direction: payload.direction,
      nextStatus,
      clearanceFees,
      clearanceLibrary,
      clearanceDocuments,
      previousRecordsVerified,
    });
    if (!completionCheck.ok) {
      await client.query('ROLLBACK');
      return { success: false, error: completionCheck.error };
    }

    const transferNumber = generateTransferNumber('TR');
    const certNumber =
      payload.direction === 'outgoing' && (nextStatus === 'approved' || nextStatus === 'completed')
        ? generateTransferNumber('TC')
        : null;

    const targetClassId =
      payload.targetClassId && UUID_PATTERN.test(payload.targetClassId) ? payload.targetClassId : null;
    const targetSectionId =
      payload.targetSectionId && UUID_PATTERN.test(payload.targetSectionId) ? payload.targetSectionId : null;
    const academicYearId =
      payload.academicYearId && UUID_PATTERN.test(payload.academicYearId) ? payload.academicYearId : null;

    const insertRes = await client.query(
      `INSERT INTO public.student_transfers (
         tenant_id, transfer_number, certificate_number, direction, student_id,
         student_name, student_code, gender, date_of_birth,
         guardian_name, guardian_phone, guardian_email,
         target_class_id, target_section_id, academic_year_id, class_label,
         associated_school, transfer_date, reason, notes, status,
         clearance_fees, clearance_library, clearance_documents,
         previous_records_verified, certificate_issued_at, created_by,
         approved_by, completed_at
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9,
         $10, $11, $12,
         $13, $14, $15, $16,
         $17, $18, $19, $20, $21,
         $22, $23, $24,
         $25, $26, $27,
         $28, $29
       ) RETURNING id`,
      [
        tenantId,
        transferNumber,
        certNumber,
        payload.direction,
        studentId,
        studentName,
        studentCode,
        gender,
        dateOfBirth,
        guardianName,
        guardianPhone,
        guardianEmail,
        targetClassId,
        targetSectionId,
        academicYearId,
        classLabel,
        associatedSchool,
        payload.transferDate || new Date().toISOString().slice(0, 10),
        payload.reason?.trim() || null,
        payload.notes?.trim() || null,
        nextStatus,
        clearanceFees,
        clearanceLibrary,
        clearanceDocuments,
        previousRecordsVerified,
        certNumber ? new Date().toISOString() : null,
        actorId,
        nextStatus === 'approved' || nextStatus === 'completed' ? actorId : null,
        nextStatus === 'completed' ? new Date().toISOString() : null,
      ],
    );

    const transferId = String(insertRes.rows[0].id);

    if (nextStatus === 'completed') {
      const effects = await applyTransferLifecycleEffectsInTx(client, {
        tenantId,
        transferId,
        direction: payload.direction,
        status: nextStatus,
        studentId,
        studentName,
        studentCode,
        gender,
        dateOfBirth,
        guardianName,
        guardianPhone,
        guardianEmail,
        targetSectionId,
        academicYearId,
        associatedSchool,
        reason: payload.reason?.trim() || null,
        actorId,
      });

      if (effects.linkedStudentId && (effects.linkedStudentId !== studentId || effects.issuedCode !== studentCode)) {
        await client.query(
          `UPDATE public.student_transfers
              SET student_id = $1, student_code = COALESCE($2, student_code)
            WHERE id = $3 AND tenant_id = $4`,
          [effects.linkedStudentId, effects.issuedCode, transferId, tenantId],
        );
      }
    }

    await client.query('COMMIT');
    revalidateTransferPaths(tenantSlug);
    return { success: true, transferId };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    console.error('createTransferRecord error:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Failed to create transfer record.' };
  } finally {
    client.release();
  }
}

export async function updateTransferRecord(
  tenantSlug: string,
  payload: {
    transferId: string;
    status?: TransferStatus;
    clearanceFees?: ClearanceState;
    clearanceLibrary?: ClearanceState;
    clearanceDocuments?: ClearanceState;
    previousRecordsVerified?: boolean;
    targetClassId?: string | null;
    targetSectionId?: string | null;
    notes?: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = auth.target.tenantId;
  const actorId = auth.user.id;

  if (!UUID_PATTERN.test(payload.transferId)) {
    return { success: false, error: 'Invalid transfer record ID.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const curRes = await client.query(
      `SELECT * FROM public.student_transfers WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [payload.transferId, tenantId],
    );
    if (curRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Transfer record not found.' };
    }

    const cur = curRes.rows[0];
    const currentStatus = cur.status as TransferStatus;
    const nextStatus = payload.status ?? currentStatus;

    if (currentStatus === 'completed' && nextStatus !== 'completed') {
      await client.query('ROLLBACK');
      return { success: false, error: 'Completed transfers cannot be reverted directly.' };
    }

    const nextFees = payload.clearanceFees ?? (cur.clearance_fees as ClearanceState);
    const nextLib = payload.clearanceLibrary ?? (cur.clearance_library as ClearanceState);
    const nextDocs = payload.clearanceDocuments ?? (cur.clearance_documents as ClearanceState);
    const nextPrevVerified =
      payload.previousRecordsVerified !== undefined
        ? payload.previousRecordsVerified
        : Boolean(cur.previous_records_verified);

    const check = validateTransferCompletion({
      direction: cur.direction as TransferDirection,
      nextStatus,
      clearanceFees: nextFees,
      clearanceLibrary: nextLib,
      clearanceDocuments: nextDocs,
      previousRecordsVerified: nextPrevVerified,
    });
    if (!check.ok) {
      await client.query('ROLLBACK');
      return { success: false, error: check.error };
    }

    let nextClassLabel = cur.class_label as string;
    const nextTargetClassId =
      payload.targetClassId !== undefined
        ? payload.targetClassId && UUID_PATTERN.test(payload.targetClassId)
          ? payload.targetClassId
          : null
        : (cur.target_class_id as string | null);
    const nextTargetSectionId =
      payload.targetSectionId !== undefined
        ? payload.targetSectionId && UUID_PATTERN.test(payload.targetSectionId)
          ? payload.targetSectionId
          : null
        : (cur.target_section_id as string | null);

    if (payload.targetClassId && UUID_PATTERN.test(payload.targetClassId)) {
      const clsRes = await client.query(
        `SELECT name FROM public.classes WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [payload.targetClassId, tenantId],
      );
      if (clsRes.rows[0]?.name) nextClassLabel = String(clsRes.rows[0].name);
    }

    let certNumber = cur.certificate_number as string | null;
    let certIssuedAt = cur.certificate_issued_at as string | null;
    if (
      cur.direction === 'outgoing' &&
      !certNumber &&
      (nextStatus === 'approved' || nextStatus === 'completed')
    ) {
      certNumber = generateTransferNumber('TC');
      certIssuedAt = new Date().toISOString();
    }

    await client.query(
      `UPDATE public.student_transfers
          SET status = $1,
              clearance_fees = $2,
              clearance_library = $3,
              clearance_documents = $4,
              previous_records_verified = $5,
              target_class_id = $6,
              target_section_id = $7,
              class_label = $8,
              notes = COALESCE($9, notes),
              certificate_number = COALESCE($10, certificate_number),
              certificate_issued_at = COALESCE($11, certificate_issued_at),
              approved_by = CASE WHEN $1 IN ('approved', 'completed') THEN COALESCE(approved_by, $12) ELSE approved_by END,
              completed_at = CASE WHEN $1 = 'completed' THEN COALESCE(completed_at, NOW()) ELSE completed_at END
        WHERE id = $13 AND tenant_id = $14`,
      [
        nextStatus,
        nextFees,
        nextLib,
        nextDocs,
        nextPrevVerified,
        nextTargetClassId,
        nextTargetSectionId,
        nextClassLabel,
        payload.notes !== undefined ? payload.notes?.trim() || null : null,
        certNumber,
        certIssuedAt,
        actorId,
        payload.transferId,
        tenantId,
      ],
    );

    if (currentStatus !== 'completed' && nextStatus === 'completed') {
      const effects = await applyTransferLifecycleEffectsInTx(client, {
        tenantId,
        transferId: payload.transferId,
        direction: cur.direction as TransferDirection,
        status: nextStatus,
        studentId: (cur.student_id as string | null) ?? null,
        studentName: String(cur.student_name),
        studentCode: (cur.student_code as string | null) ?? null,
        gender: (cur.gender as string | null) ?? null,
        dateOfBirth: cur.date_of_birth ? toIsoDate(cur.date_of_birth) : null,
        guardianName: (cur.guardian_name as string | null) ?? null,
        guardianPhone: (cur.guardian_phone as string | null) ?? null,
        guardianEmail: (cur.guardian_email as string | null) ?? null,
        targetSectionId: nextTargetSectionId,
        academicYearId: (cur.academic_year_id as string | null) ?? null,
        associatedSchool: String(cur.associated_school),
        reason: (cur.reason as string | null) ?? null,
        actorId,
      });

      if (effects.linkedStudentId) {
        await client.query(
          `UPDATE public.student_transfers
              SET student_id = COALESCE(student_id, $1),
                  student_code = COALESCE(student_code, $2)
            WHERE id = $3 AND tenant_id = $4`,
          [effects.linkedStudentId, effects.issuedCode, payload.transferId, tenantId],
        );
      }
    }

    await client.query('COMMIT');
    revalidateTransferPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    console.error('updateTransferRecord error:', err);
    return { success: false, error: err instanceof Error ? err.message : 'Failed to update transfer.' };
  } finally {
    client.release();
  }
}

export async function issueTransferCertificate(
  tenantSlug: string,
  transferId: string,
  destinationOverride?: string,
): Promise<{ success: boolean; certificateNumber?: string; error?: string }> {
  const auth = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = auth.target.tenantId;

  if (!UUID_PATTERN.test(transferId)) {
    return { success: false, error: 'Invalid transfer record ID.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database connection unavailable.' };

  try {
    const curRes = await pool.query(
      `SELECT id, direction, status, certificate_number, associated_school
         FROM public.student_transfers
        WHERE id = $1 AND tenant_id = $2
        LIMIT 1`,
      [transferId, tenantId],
    );
    if (curRes.rows.length === 0) {
      return { success: false, error: 'Transfer record not found.' };
    }
    const row = curRes.rows[0];
    if (row.direction !== 'outgoing') {
      return { success: false, error: 'Transfer certificates are only issued for outgoing transfers.' };
    }
    if (row.status === 'cancelled') {
      return { success: false, error: 'Cannot issue a certificate for a cancelled transfer.' };
    }

    const certNumber = (row.certificate_number as string | null) || generateTransferNumber('TC');
    const nextDest = destinationOverride?.trim() || String(row.associated_school);

    await pool.query(
      `UPDATE public.student_transfers
          SET certificate_number = $1,
              certificate_issued_at = COALESCE(certificate_issued_at, NOW()),
              associated_school = $2
        WHERE id = $3 AND tenant_id = $4`,
      [certNumber, nextDest, transferId, tenantId],
    );

    revalidateTransferPaths(tenantSlug);
    return { success: true, certificateNumber: certNumber };
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : 'Failed to issue transfer certificate.' };
  }
}
