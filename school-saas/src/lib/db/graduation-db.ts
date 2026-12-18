'use server';

import { getPgPool } from './pg-fallback';
import { DbRow } from './admissions-db';

export interface GraduationSession {
  id: string;
  tenantId: string;
  academicYearId: string;
  name: string;
  displayName: string;
  status: string;
  startsAt: string | null;
  endsAt: string | null;
  graduationRequirements: Record<string, unknown>;
  certificateTemplate: Record<string, unknown>;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GraduationCandidate {
  id: string;
  tenantId: string;
  sessionId: string;
  studentId: string;
  classId: string;
  sectionId: string | null;
  nominatingTermId: string | null;
  totalCredits: number | null;
  cumulativeGpa: number | null;
  gpaCalculationMethod: string;
  eligibilityStatus: string;
  academicReviewNotes: string | null;
  nominatedAt: string | null;
  lastEligibilityCheck: string;
  feeClearanceStatus: string;
  attendanceClearanceStatus: string;
  behaviorClearanceStatus: string;
  otherClearances: Record<string, unknown>;
  totalFeeAmount: number;
  paidAmount: number;
  outstandingBalance: number;
  approvalStatus: string;
  approvalNotes: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  createdAt: string;
  updatedAt: string;
  firstName?: string;
  lastName?: string;
  studentName?: string;
  admissionNumber?: string | null;
  className?: string;
  sectionName?: string | null;
  isFinalized?: boolean;
}

export interface GraduationClearance {
  id: string;
  tenantId: string;
  candidateId: string;
  clearanceType: string;
  departmentId: string | null;
  status: string;
  required: boolean;
  waived: boolean;
  waivedReason: string | null;
  waivedBy: string | null;
  waivedAt: string | null;
  completedAt: string | null;
  completedBy: string | null;
  notes: string | null;
  evidenceUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GraduationApproval {
  id: string;
  tenantId: string;
  candidateId: string;
  sessionId: string;
  approvalStep: string;
  approverType: string;
  approverId: string | null;
  approverName: string | null;
  status: string;
  decisionNotes: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface Certificate {
  id: string;
  tenantId: string;
  candidateId: string;
  sessionId: string;
  certificateType: string;
  certificateNumber: string;
  title: string;
  awardedDate: string;
  validFrom: string;
  validTo: string | null;
  studentName: string;
  studentIdNumber: string | null;
  admissionNumber: string | null;
  classAttended: string | null;
  graduationGpa: number | null;
  totalCredits: number | null;
  subjects: Record<string, unknown> | null;
  status: string;
  issuedAt: string | null;
  issuedBy: string | null;
  issuedTo: string | null;
  deliveryMethod: string;
  verificationCode: string;
  qrCodeData: Record<string, unknown> | null;
  pdfUrl: string | null;
  fileHash: string | null;
  createdAt: string;
}

export interface CompletionRecord {
  id: string;
  tenantId: string;
  studentId: string;
  sessionId: string | null;
  completionType: string;
  levelCompleted: string;
  classAttended: string | null;
  cumulativeGpa: number | null;
  totalCredits: number | null;
  completionDate: string;
  nextLevel: string | null;
  nextClassId: string | null;
  isGraduating: boolean;
  isFinalized?: boolean;
  createdAt: string;
  firstName?: string;
  lastName?: string;
  studentName?: string;
  admissionNumber?: string | null;
  className?: string;
  automatedOutcome?: string | null;
  finalOutcome?: string | null;
}

function mapSession(row: DbRow): GraduationSession {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    academicYearId: String(row.academic_year_id),
    name: String(row.name),
    displayName: String(row.display_name),
    status: String(row.status),
    startsAt: row.starts_at ? String(row.starts_at) : null,
    endsAt: row.ends_at ? String(row.ends_at) : null,
    graduationRequirements: (row.graduation_requirements as Record<string, unknown>) || {},
    certificateTemplate: (row.certificate_template as Record<string, unknown>) || {},
    createdBy: row.created_by ? String(row.created_by) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapCandidate(row: DbRow): GraduationCandidate {
  const firstName = row.first_name ? String(row.first_name) : '';
  const lastName = row.last_name ? String(row.last_name) : '';
  const studentName = `${firstName} ${lastName}`.trim() || String(row.student_id);
  const isFinalized = row.is_finalized ? Boolean(row.is_finalized) : false;

  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    sessionId: String(row.session_id),
    studentId: String(row.student_id),
    classId: String(row.class_id),
    sectionId: row.section_id ? String(row.section_id) : null,
    nominatingTermId: row.nominating_term_id ? String(row.nominating_term_id) : null,
    totalCredits: row.total_credits ? Number(row.total_credits) : null,
    cumulativeGpa: row.cumulative_gpa ? Number(row.cumulative_gpa) : null,
    gpaCalculationMethod: String(row.gpa_calculation_method),
    eligibilityStatus: String(row.eligibility_status),
    academicReviewNotes: row.academic_review_notes ? String(row.academic_review_notes) : null,
    nominatedAt: row.nominated_at ? String(row.nominated_at) : null,
    lastEligibilityCheck: String(row.last_eligibility_check),
    feeClearanceStatus: String(row.fee_clearance_status),
    attendanceClearanceStatus: String(row.attendance_clearance_status),
    behaviorClearanceStatus: String(row.behavior_clearance_status),
    otherClearances: (row.other_clearances as Record<string, unknown>) || {},
    totalFeeAmount: row.total_fee_amount ? Number(row.total_fee_amount) : 0,
    paidAmount: row.paid_amount ? Number(row.paid_amount) : 0,
    outstandingBalance: row.outstanding_balance ? Number(row.outstanding_balance) : 0,
    approvalStatus: String(row.approval_status),
    approvalNotes: row.approval_notes ? String(row.approval_notes) : null,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    isFinalized,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    firstName,
    lastName,
    studentName,
    admissionNumber: row.admission_number ? String(row.admission_number) : null,
    className: row.class_name ? String(row.class_name) : '',
    sectionName: row.section_name ? String(row.section_name) : null,
  };
}

function mapClearance(row: DbRow): GraduationClearance {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    candidateId: String(row.candidate_id),
    clearanceType: String(row.clearance_type),
    departmentId: row.department_id ? String(row.department_id) : null,
    status: String(row.status),
    required: Boolean(row.required),
    waived: Boolean(row.waived),
    waivedReason: row.waived_reason ? String(row.waived_reason) : null,
    waivedBy: row.waived_by ? String(row.waived_by) : null,
    waivedAt: row.waived_at ? String(row.waived_at) : null,
    completedAt: row.completed_at ? String(row.completed_at) : null,
    completedBy: row.completed_by ? String(row.completed_by) : null,
    notes: row.notes ? String(row.notes) : null,
    evidenceUrl: row.evidence_url ? String(row.evidence_url) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapApproval(row: DbRow): GraduationApproval {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    candidateId: String(row.candidate_id),
    sessionId: String(row.session_id),
    approvalStep: String(row.approval_step),
    approverType: String(row.approver_type),
    approverId: row.approver_id ? String(row.approver_id) : null,
    approverName: row.approver_name ? String(row.approver_name) : null,
    status: String(row.status),
    decisionNotes: row.decision_notes ? String(row.decision_notes) : null,
    decidedAt: row.decided_at ? String(row.decided_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapCertificate(row: DbRow): Certificate {
  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    candidateId: String(row.candidate_id),
    sessionId: String(row.session_id),
    certificateType: String(row.certificate_type),
    certificateNumber: String(row.certificate_number),
    title: String(row.title),
    awardedDate: String(row.awarded_date),
    validFrom: String(row.valid_from),
    validTo: row.valid_to ? String(row.valid_to) : null,
    studentName: String(row.student_name),
    studentIdNumber: row.student_id_number ? String(row.student_id_number) : null,
    admissionNumber: row.admission_number ? String(row.admission_number) : null,
    classAttended: row.class_attended ? String(row.class_attended) : null,
    graduationGpa: row.graduation_gpa ? Number(row.graduation_gpa) : null,
    totalCredits: row.total_credits ? Number(row.total_credits) : null,
    subjects: (row.subjects as Record<string, unknown>) || null,
    status: String(row.status),
    issuedAt: row.issued_at ? String(row.issued_at) : null,
    issuedBy: row.issued_by ? String(row.issued_by) : null,
    issuedTo: row.issued_to ? String(row.issued_to) : null,
    deliveryMethod: String(row.delivery_method),
    verificationCode: String(row.verification_code),
    qrCodeData: (row.qr_code_data as Record<string, unknown>) || null,
    pdfUrl: row.pdf_url ? String(row.pdf_url) : null,
    fileHash: row.file_hash ? String(row.file_hash) : null,
    createdAt: String(row.created_at),
  };
}

function mapCompletionRecord(row: DbRow): CompletionRecord {
  const firstName = row.first_name ? String(row.first_name) : '';
  const lastName = row.last_name ? String(row.last_name) : '';
  const studentName = `${firstName} ${lastName}`.trim() || String(row.student_id);

  return {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    studentId: String(row.student_id),
    sessionId: row.session_id ? String(row.session_id) : null,
    completionType: String(row.completion_type),
    levelCompleted: String(row.level_completed),
    classAttended: row.class_attended ? String(row.class_attended) : null,
    cumulativeGpa: row.cumulative_gpa ? Number(row.cumulative_gpa) : null,
    totalCredits: row.total_credits ? Number(row.total_credits) : null,
    completionDate: String(row.completion_date),
    nextLevel: row.next_level ? String(row.next_level) : null,
    nextClassId: row.next_class_id ? String(row.next_class_id) : null,
    isGraduating: Boolean(row.is_graduating),
    isFinalized: row.is_finalized ? Boolean(row.is_finalized) : false,
    createdAt: String(row.created_at),
    firstName,
    lastName,
    studentName,
    admissionNumber: row.admission_number ? String(row.admission_number) : null,
    className: row.class_name ? String(row.class_name) : '',
    automatedOutcome: typeof row.automated_outcome === 'string' ? row.automated_outcome : null,
    finalOutcome: typeof row.final_outcome === 'string' ? row.final_outcome : null,
  };
}

// ============================================================
// GRADUATION SESSIONS
// ============================================================

export async function getGraduationSessions(tenantId: string): Promise<GraduationSession[]> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT * FROM public.graduation_sessions WHERE tenant_id = $1 ORDER BY created_at DESC`,
    [tenantId]
  );
  return result.rows.map(mapSession);
}

export async function getGraduationSessionById(tenantId: string, sessionId: string): Promise<GraduationSession | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT * FROM public.graduation_sessions WHERE tenant_id = $1 AND id = $2`,
    [tenantId, sessionId]
  );
  return result.rows[0] ? mapSession(result.rows[0]) : null;
}

export async function createGraduationSession(
  tenantId: string,
  data: {
    academicYearId: string;
    name: string;
    displayName: string;
    startsAt?: string;
    endsAt?: string;
    graduationRequirements?: Record<string, unknown>;
    certificateTemplate?: Record<string, unknown>;
    createdBy?: string;
  }
): Promise<GraduationSession> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `INSERT INTO public.graduation_sessions
      (tenant_id, academic_year_id, name, display_name, starts_at, ends_at, graduation_requirements, certificate_template, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      tenantId,
      data.academicYearId,
      data.name,
      data.displayName,
      data.startsAt || null,
      data.endsAt || null,
      JSON.stringify(data.graduationRequirements || { credits_required: 24, minimum_gpa: 2.0, fee_clearance_required: true }),
      JSON.stringify(data.certificateTemplate || { layout: 'traditional', include_transcript: true }),
      data.createdBy || null,
    ]
  );
  return mapSession(result.rows[0]);
}

export async function updateGraduationSession(
  tenantId: string,
  sessionId: string,
  data: Partial<{
    name: string;
    displayName: string;
    status: string;
    startsAt: string | null;
    endsAt: string | null;
    graduationRequirements: Record<string, unknown>;
    certificateTemplate: Record<string, unknown>;
  }>
): Promise<GraduationSession | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const fields: string[] = [];
  const values: unknown[] = [tenantId, sessionId];
  let paramIndex = 3;

  if (data.name !== undefined) { fields.push(`name = $${paramIndex++}`); values.push(data.name); }
  if (data.displayName !== undefined) { fields.push(`display_name = $${paramIndex++}`); values.push(data.displayName); }
  if (data.status !== undefined) { fields.push(`status = $${paramIndex++}`); values.push(data.status); }
  if (data.startsAt !== undefined) { fields.push(`starts_at = $${paramIndex++}`); values.push(data.startsAt); }
  if (data.endsAt !== undefined) { fields.push(`ends_at = $${paramIndex++}`); values.push(data.endsAt); }
  if (data.graduationRequirements !== undefined) { fields.push(`graduation_requirements = $${paramIndex++}`); values.push(JSON.stringify(data.graduationRequirements)); }
  if (data.certificateTemplate !== undefined) { fields.push(`certificate_template = $${paramIndex++}`); values.push(JSON.stringify(data.certificateTemplate)); }

  if (fields.length === 0) return getGraduationSessionById(tenantId, sessionId);

  fields.push(`updated_at = NOW()`);
  const result = await pool.query(
    `UPDATE public.graduation_sessions SET ${fields.join(', ')} WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    values
  );
  return result.rows[0] ? mapSession(result.rows[0]) : null;
}

// ============================================================
// GRADUATION CANDIDATES
// ============================================================

export async function getGraduationCandidates(tenantId: string, sessionId: string): Promise<GraduationCandidate[]> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT gc.*, s.first_name, s.last_name, s.admission_number, s.student_id,
            c.name as class_name, sec.name as section_name
     FROM public.graduation_candidates gc
     JOIN public.students s ON s.id = gc.student_id
     JOIN public.classes c ON c.id = gc.class_id
     LEFT JOIN public.sections sec ON sec.id = gc.section_id
     WHERE gc.tenant_id = $1 AND gc.session_id = $2
     ORDER BY s.last_name, s.first_name`,
    [tenantId, sessionId]
  );
  return result.rows.map(mapCandidate);
}

export async function getGraduationCandidateById(tenantId: string, candidateId: string): Promise<GraduationCandidate | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT gc.*, s.first_name, s.last_name, s.admission_number, s.student_id,
            c.name as class_name, sec.name as section_name
     FROM public.graduation_candidates gc
     JOIN public.students s ON s.id = gc.student_id
     JOIN public.classes c ON c.id = gc.class_id
     LEFT JOIN public.sections sec ON sec.id = gc.section_id
     WHERE gc.tenant_id = $1 AND gc.id = $2`,
    [tenantId, candidateId]
  );
  return result.rows[0] ? mapCandidate(result.rows[0]) : null;
}

export async function createGraduationCandidate(
  tenantId: string,
  sessionId: string,
  data: {
    studentId: string;
    classId: string;
    sectionId?: string;
    nominatingTermId?: string;
    totalCredits?: number;
    cumulativeGpa?: number;
    gpaCalculationMethod?: string;
    totalFeeAmount?: number;
  }
): Promise<GraduationCandidate> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `INSERT INTO public.graduation_candidates
      (tenant_id, session_id, student_id, class_id, section_id, nominating_term_id,
       total_credits, cumulative_gpa, gpa_calculation_method, total_fee_amount)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      tenantId,
      sessionId,
      data.studentId,
      data.classId,
      data.sectionId || null,
      data.nominatingTermId || null,
      data.totalCredits || null,
      data.cumulativeGpa || null,
      data.gpaCalculationMethod || 'weighted',
      data.totalFeeAmount || 0,
    ]
  );
  return mapCandidate(result.rows[0]);
}

export async function updateGraduationCandidate(
  tenantId: string,
  candidateId: string,
  data: Partial<{
    totalCredits: number;
    cumulativeGpa: number;
    gpaCalculationMethod: string;
    eligibilityStatus: string;
    academicReviewNotes: string;
    nominatedAt: string;
    lastEligibilityCheck: string;
    feeClearanceStatus: string;
    attendanceClearanceStatus: string;
    behaviorClearanceStatus: string;
    otherClearances: Record<string, unknown>;
    totalFeeAmount: number;
    paidAmount: number;
    outstandingBalance: number;
    approvalStatus: string;
    approvalNotes: string;
    approvedAt: string;
    approvedBy: string;
  }>
): Promise<GraduationCandidate | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const fields: string[] = [];
  const values: unknown[] = [tenantId, candidateId];
  let paramIndex = 3;

  const fieldMap: Record<string, string> = {
    totalCredits: 'total_credits',
    cumulativeGpa: 'cumulative_gpa',
    gpaCalculationMethod: 'gpa_calculation_method',
    eligibilityStatus: 'eligibility_status',
    academicReviewNotes: 'academic_review_notes',
    nominatedAt: 'nominated_at',
    lastEligibilityCheck: 'last_eligibility_check',
    feeClearanceStatus: 'fee_clearance_status',
    attendanceClearanceStatus: 'attendance_clearance_status',
    behaviorClearanceStatus: 'behavior_clearance_status',
    otherClearances: 'other_clearances',
    totalFeeAmount: 'total_fee_amount',
    paidAmount: 'paid_amount',
    outstandingBalance: 'outstanding_balance',
    approvalStatus: 'approval_status',
    approvalNotes: 'approval_notes',
    approvedAt: 'approved_at',
    approvedBy: 'approved_by',
  };

  for (const [key, dbField] of Object.entries(fieldMap)) {
    const value = data[key as keyof typeof data];
    if (value !== undefined) {
      fields.push(`${dbField} = $${paramIndex++}`);
      values.push(key === 'otherClearances' ? JSON.stringify(value) : value);
    }
  }

  if (fields.length === 0) return getGraduationCandidateById(tenantId, candidateId);

  fields.push(`updated_at = NOW()`);
  const result = await pool.query(
    `UPDATE public.graduation_candidates SET ${fields.join(', ')} WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    values
  );
  return result.rows[0] ? mapCandidate(result.rows[0]) : null;
}

export async function identifyGraduationCandidates(
  tenantId: string,
  sessionId: string,
  academicYearId: string,
  targetClassIds: string[]
): Promise<{ created: number; skipped: number }> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');

  // Get students in target classes who are active
  const studentsResult = await pool.query(
    `SELECT s.id, s.first_name, s.last_name, s.admission_number, s.student_id,
            ce.class_id, ce.section_id
     FROM public.students s
     JOIN public.class_enrollments ce ON ce.student_id = s.id
     WHERE s.tenant_id = $1
       AND ce.academic_year_id = $2
       AND ce.class_id = ANY($3)
       AND s.status = 'active'
       AND NOT EXISTS (
         SELECT 1 FROM public.graduation_candidates gc
         WHERE gc.tenant_id = $1 AND gc.session_id = $4 AND gc.student_id = s.id
       )`,
    [tenantId, academicYearId, targetClassIds, sessionId]
  );

  let created = 0;
  let skipped = 0;

  for (const student of studentsResult.rows) {
    // Calculate GPA and credits from grades
    const gradesResult = await pool.query(
      `SELECT g.score, sub.credit_hours, t.id as term_id
       FROM public.grades g
       JOIN public.subjects sub ON sub.id = g.subject_id
       JOIN public.terms t ON t.id = g.term_id
       WHERE g.student_id = $1 AND g.tenant_id = $2`,
      [student.id, tenantId]
    );

    let totalCredits = 0;
    let totalPoints = 0;

    for (const grade of gradesResult.rows) {
      if (grade.score !== null && grade.credit_hours > 0) {
        totalCredits += Number(grade.credit_hours);
        totalPoints += Number(grade.score) * Number(grade.credit_hours);
      }
    }

    const gpa = totalCredits > 0 ? totalPoints / totalCredits : 0;

    try {
      await pool.query(
        `INSERT INTO public.graduation_candidates
          (tenant_id, session_id, student_id, class_id, section_id, nominating_term_id,
           total_credits, cumulative_gpa, gpa_calculation_method, eligibility_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'eligible')`,
        [
          tenantId,
          sessionId,
          student.id,
          student.class_id,
          student.section_id || null,
          null, // nominating_term_id - could be latest term
          totalCredits,
          Math.round(gpa * 100) / 100,
          'weighted',
        ]
      );
      created++;
    } catch (e) {
      skipped++;
    }
  }

  return { created, skipped };
}

// ============================================================
// GRADUATION CLEARANCES
// ============================================================

export async function getGraduationClearances(tenantId: string, candidateId: string): Promise<GraduationClearance[]> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT * FROM public.graduation_clearances WHERE tenant_id = $1 AND candidate_id = $2 ORDER BY clearance_type`,
    [tenantId, candidateId]
  );
  return result.rows.map(mapClearance);
}

export async function createGraduationClearancesForCandidate(tenantId: string, candidateId: string): Promise<GraduationClearance[]> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const clearanceTypes = ['finance', 'attendance', 'behavior', 'academic'];
  const clearances: GraduationClearance[] = [];

  for (const type of clearanceTypes) {
    const result = await pool.query(
      `INSERT INTO public.graduation_clearances
        (tenant_id, candidate_id, clearance_type, required)
       VALUES ($1, $2, $3, true)
       ON CONFLICT (tenant_id, candidate_id, clearance_type) DO NOTHING
       RETURNING *`,
      [tenantId, candidateId, type]
    );
    if (result.rows[0]) {
      clearances.push(mapClearance(result.rows[0]));
    }
  }
  return clearances;
}

export async function updateGraduationClearance(
  tenantId: string,
  clearanceId: string,
  data: {
    status?: string;
    waived?: boolean;
    waivedReason?: string;
    waivedBy?: string;
    completedBy?: string;
    notes?: string;
    evidenceUrl?: string;
  }
): Promise<GraduationClearance | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const fields: string[] = [];
  const values: unknown[] = [tenantId, clearanceId];
  let paramIndex = 3;

  if (data.status !== undefined) { fields.push(`status = $${paramIndex++}`); values.push(data.status); }
  if (data.waived !== undefined) { fields.push(`waived = $${paramIndex++}`); values.push(data.waived); }
  if (data.waivedReason !== undefined) { fields.push(`waived_reason = $${paramIndex++}`); values.push(data.waivedReason); }
  if (data.waivedBy !== undefined) { fields.push(`waived_by = $${paramIndex++}`); values.push(data.waivedBy); }
  if (data.completedBy !== undefined) { fields.push(`completed_by = $${paramIndex++}`); values.push(data.completedBy); }
  if (data.notes !== undefined) { fields.push(`notes = $${paramIndex++}`); values.push(data.notes); }
  if (data.evidenceUrl !== undefined) { fields.push(`evidence_url = $${paramIndex++}`); values.push(data.evidenceUrl); }

  if (data.status === 'cleared' || data.status === 'waived') {
    fields.push(`completed_at = NOW()`);
    if (!data.completedBy) {
      fields.push(`completed_by = $${paramIndex++}`);
      values.push(data.waivedBy || null);
    }
  }

  if (fields.length === 0) return null;

  fields.push(`updated_at = NOW()`);
  const result = await pool.query(
    `UPDATE public.graduation_clearances SET ${fields.join(', ')} WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    values
  );
  return result.rows[0] ? mapClearance(result.rows[0]) : null;
}

// ============================================================
// GRADUATION APPROVALS
// ============================================================

export async function getGraduationApprovals(tenantId: string, candidateId: string): Promise<GraduationApproval[]> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT * FROM public.graduation_approvals WHERE tenant_id = $1 AND candidate_id = $2 ORDER BY created_at`,
    [tenantId, candidateId]
  );
  return result.rows.map(mapApproval);
}

export async function createGraduationApprovalsForCandidate(
  tenantId: string,
  sessionId: string,
  candidateId: string
): Promise<GraduationApproval[]> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const steps = [
    { step: 'principal', type: 'principal' },
    { step: 'academic_office', type: 'head_teacher' },
    { step: 'bursar', type: 'bursar' },
    { step: 'registrar', type: 'registrar' },
    { step: 'final', type: 'admin' },
  ];
  const approvals: GraduationApproval[] = [];

  for (const step of steps) {
    const result = await pool.query(
      `INSERT INTO public.graduation_approvals
        (tenant_id, session_id, candidate_id, approval_step, approver_type)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, candidate_id, approval_step) DO NOTHING
       RETURNING *`,
      [tenantId, sessionId, candidateId, step.step, step.type]
    );
    if (result.rows[0]) {
      approvals.push(mapApproval(result.rows[0]));
    }
  }
  return approvals;
}

export async function updateGraduationApproval(
  tenantId: string,
  approvalId: string,
  data: {
    status: string;
    decisionNotes?: string;
    approverId?: string;
    approverName?: string;
  }
): Promise<GraduationApproval | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `UPDATE public.graduation_approvals
     SET status = $3, decision_notes = $4, decided_at = NOW(), approver_id = $5, approver_name = $6
     WHERE tenant_id = $1 AND id = $2
     RETURNING *`,
    [tenantId, approvalId, data.status, data.decisionNotes || null, data.approverId || null, data.approverName || null]
  );
  return result.rows[0] ? mapApproval(result.rows[0]) : null;
}

// ============================================================
// CERTIFICATES
// ============================================================

export async function getCertificates(tenantId: string, sessionId?: string): Promise<Certificate[]> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  let query = `SELECT * FROM public.certificates WHERE tenant_id = $1`;
  const params: unknown[] = [tenantId];

  if (sessionId) {
    query += ` AND session_id = $2`;
    params.push(sessionId);
  }
  query += ` ORDER BY created_at DESC`;

  const result = await pool.query(query, params);
  return result.rows.map(mapCertificate);
}

export async function createCertificate(
  tenantId: string,
  data: {
    candidateId: string;
    sessionId: string;
    certificateType: string;
    certificateNumber: string;
    title: string;
    awardedDate: string;
    validFrom: string;
    validTo?: string;
    studentName: string;
    studentIdNumber?: string;
    admissionNumber?: string;
    classAttended?: string;
    graduationGpa?: number;
    totalCredits?: number;
    subjects?: Record<string, unknown>;
    issuedBy?: string;
    issuedTo?: string;
    deliveryMethod?: string;
    verificationCode: string;
    qrCodeData?: Record<string, unknown>;
  }
): Promise<Certificate> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `INSERT INTO public.certificates
      (tenant_id, candidate_id, session_id, certificate_type, certificate_number, title,
       awarded_date, valid_from, valid_to, student_name, student_id_number, admission_number,
       class_attended, graduation_gpa, total_credits, subjects, issued_by, issued_to,
       delivery_method, verification_code, qr_code_data)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
     RETURNING *`,
    [
      tenantId,
      data.candidateId,
      data.sessionId,
      data.certificateType,
      data.certificateNumber,
      data.title,
      data.awardedDate,
      data.validFrom,
      data.validTo || null,
      data.studentName,
      data.studentIdNumber || null,
      data.admissionNumber || null,
      data.classAttended || null,
      data.graduationGpa || null,
      data.totalCredits || null,
      JSON.stringify(data.subjects || {}),
      data.issuedBy || null,
      data.issuedTo || null,
      data.deliveryMethod || 'email',
      data.verificationCode,
      JSON.stringify(data.qrCodeData || {}),
    ]
  );
  return mapCertificate(result.rows[0]);
}

export async function updateCertificate(
  tenantId: string,
  certificateId: string,
  data: Partial<{
    status: string;
    issuedAt: string;
    issuedBy: string;
    issuedTo: string;
    deliveryMethod: string;
    pdfUrl: string;
    fileHash: string;
  }>
): Promise<Certificate | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const fields: string[] = [];
  const values: unknown[] = [tenantId, certificateId];
  let paramIndex = 3;

  const fieldMap: Record<string, string> = {
    status: 'status',
    issuedAt: 'issued_at',
    issuedBy: 'issued_by',
    issuedTo: 'issued_to',
    deliveryMethod: 'delivery_method',
    pdfUrl: 'pdf_url',
    fileHash: 'file_hash',
  };

  for (const [key, dbField] of Object.entries(fieldMap)) {
    const value = data[key as keyof typeof data];
    if (value !== undefined) {
      fields.push(`${dbField} = $${paramIndex++}`);
      values.push(value);
    }
  }

  if (fields.length === 0) return null;

  const result = await pool.query(
    `UPDATE public.certificates SET ${fields.join(', ')} WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    values
  );
  return result.rows[0] ? mapCertificate(result.rows[0]) : null;
}

export async function getCertificateByVerificationCode(tenantId: string, verificationCode: string): Promise<Certificate | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT * FROM public.certificates WHERE tenant_id = $1 AND verification_code = $2`,
    [tenantId, verificationCode]
  );
  return result.rows[0] ? mapCertificate(result.rows[0]) : null;
}

// ============================================================
// COMPLETION RECORDS
// ============================================================

export async function getCompletionRecords(tenantId: string, studentId?: string): Promise<CompletionRecord[]> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT cr.*, s.first_name, s.last_name, s.admission_number,
            c.name as class_name
       FROM public.completion_records cr
       JOIN public.students s ON s.id = cr.student_id
       LEFT JOIN public.classes c ON c.id = cr.class_attended
       WHERE cr.tenant_id = $1`,
    [tenantId]
  );

  if (studentId) {
    const filtered = result.rows.filter((row: DbRow) => row.student_id === studentId);
    return filtered.map(mapCompletionRecord);
  }

  return result.rows.map(mapCompletionRecord);
}

export async function createCompletionRecord(
  tenantId: string,
  data: {
    studentId: string;
    sessionId?: string;
    completionType: string;
    levelCompleted: string;
    classAttended?: string;
    cumulativeGpa?: number;
    totalCredits?: number;
    completionDate: string;
    nextLevel?: string;
    nextClassId?: string;
    isGraduating?: boolean;
  }
): Promise<CompletionRecord> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `INSERT INTO public.completion_records
      (tenant_id, student_id, session_id, completion_type, level_completed, class_attended,
       cumulative_gpa, total_credits, completion_date, next_level, next_class_id, is_graduating)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT (tenant_id, student_id, completion_type, level_completed)
     DO UPDATE SET
       session_id = EXCLUDED.session_id,
       class_attended = EXCLUDED.class_attended,
       cumulative_gpa = EXCLUDED.cumulative_gpa,
       total_credits = EXCLUDED.total_credits,
       completion_date = EXCLUDED.completion_date,
       next_level = EXCLUDED.next_level,
       next_class_id = EXCLUDED.next_class_id,
       is_graduating = EXCLUDED.is_graduating
     RETURNING *`,
    [
      tenantId,
      data.studentId,
      data.sessionId || null,
      data.completionType,
      data.levelCompleted,
      data.classAttended || null,
      data.cumulativeGpa || null,
      data.totalCredits || null,
      data.completionDate,
      data.nextLevel || null,
      data.nextClassId || null,
      data.isGraduating || false,
    ]
  );
  return mapCompletionRecord(result.rows[0]);
}

export async function updateCompletionRecord(
  tenantId: string,
  completionId: string,
  data: Partial<{
    sessionId: string | null;
    completionType: string;
    levelCompleted: string;
    classAttended: string | null;
    cumulativeGpa: number | null;
    totalCredits: number | null;
    completionDate: string;
    nextLevel: string | null;
    nextClassId: string | null;
    isGraduating: boolean;
    isFinalized: boolean;
    automatedOutcome: string | null;
    finalOutcome: string | null;
  }>
): Promise<CompletionRecord | null> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');

  const result = await pool.query(
    `UPDATE public.completion_records
       SET session_id = COALESCE($2, session_id),
           completion_type = COALESCE($3, completion_type),
           level_completed = COALESCE($4, level_completed),
           class_attended = COALESCE($5, class_attended),
           cumulative_gpa = COALESCE($6, cumulative_gpa),
           total_credits = COALESCE($7, total_credits),
           completion_date = COALESCE($8, completion_date),
           next_level = COALESCE($9, next_level),
           next_class_id = COALESCE($10, next_class_id),
           is_graduating = COALESCE($11, is_graduating),
           is_finalized = COALESCE($12, is_finalized),
           automated_outcome = COALESCE($13, automated_outcome),
           final_outcome = COALESCE($14, final_outcome),
           updated_at = NOW()
     WHERE tenant_id = $1 AND id = $15
     RETURNING *`,
    [
      tenantId,
      data.sessionId ?? null,
      data.completionType ?? null,
      data.levelCompleted ?? null,
      data.classAttended ?? null,
      data.cumulativeGpa ?? null,
      data.totalCredits ?? null,
      data.completionDate ?? null,
      data.nextLevel ?? null,
      data.nextClassId ?? null,
      data.isGraduating ?? null,
      data.isFinalized ?? null,
      data.automatedOutcome ?? null,
      data.finalOutcome ?? null,
      completionId,
    ]
  );
  return result.rows[0] ? mapCompletionRecord(result.rows[0]) : null;
}

// ============================================================
// AUDIT LOG
// ============================================================

export async function createGraduationAuditLog(
  tenantId: string,
  data: {
    sessionId?: string;
    candidateId?: string;
    action: string;
    actionCategory: string;
    actorId?: string;
    actorName?: string;
    actorRole?: string;
    details?: Record<string, unknown>;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<void> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  await pool.query(
    `INSERT INTO public.graduation_audit_log
      (tenant_id, session_id, candidate_id, action, action_category, actor_id, actor_name, actor_role, details, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      tenantId,
      data.sessionId || null,
      data.candidateId || null,
      data.action,
      data.actionCategory,
      data.actorId || null,
      data.actorName || null,
      data.actorRole || null,
      JSON.stringify(data.details || {}),
      data.ipAddress || null,
      data.userAgent || null,
    ]
  );
}

// ============================================================
// ELIGIBILITY CHECK
// ============================================================

export async function checkCandidateEligibility(tenantId: string, candidateId: string): Promise<{
  isEligible: boolean;
  missingClearances: string[];
  feeStatus: string;
  academicStatus: string;
  totalCredits: number;
  gpa: number;
}> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');
  const result = await pool.query(
    `SELECT * FROM public.check_graduation_eligibility($1)`,
    [candidateId]
  );

  if (result.rows[0]) {
    return {
      isEligible: Boolean(result.rows[0].is_eligible),
      missingClearances: result.rows[0].missing_clearances || [],
      feeStatus: String(result.rows[0].fee_status),
      academicStatus: String(result.rows[0].academic_status),
      totalCredits: Number(result.rows[0].total_credits || 0),
      gpa: Number(result.rows[0].gpa || 0),
    };
  }

  return {
    isEligible: false,
    missingClearances: ['unknown'],
    feeStatus: 'unknown',
    academicStatus: 'unknown',
    totalCredits: 0,
    gpa: 0,
  };
}

// ============================================================
// STATISTICS / DASHBOARD
// ============================================================

export async function getGraduationSessionStats(tenantId: string, sessionId: string): Promise<{
  totalCandidates: number;
  eligible: number;
  notEligible: number;
  graduated: number;
  approved: number;
  pendingApproval: number;
  feeCleared: number;
  feePending: number;
  certificatesIssued: number;
}> {
  const pool = getPgPool();
  if (!pool) throw new Error('Database connection not configured');

  const candidatesResult = await pool.query(
    `SELECT
       COUNT(*) as total,
       COUNT(*) FILTER (WHERE eligibility_status = 'eligible') as eligible,
       COUNT(*) FILTER (WHERE eligibility_status = 'not_eligible') as not_eligible,
       COUNT(*) FILTER (WHERE eligibility_status = 'graduated') as graduated,
       COUNT(*) FILTER (WHERE approval_status = 'approved') as approved,
       COUNT(*) FILTER (WHERE approval_status = 'pending') as pending_approval,
       COUNT(*) FILTER (WHERE fee_clearance_status = 'cleared') as fee_cleared,
       COUNT(*) FILTER (WHERE fee_clearance_status = 'pending') as fee_pending
     FROM public.graduation_candidates
     WHERE tenant_id = $1 AND session_id = $2`,
    [tenantId, sessionId]
  );

  const certsResult = await pool.query(
    `SELECT COUNT(*) as certificates_issued
     FROM public.certificates c
     JOIN public.graduation_candidates gc ON gc.id = c.candidate_id
     WHERE gc.tenant_id = $1 AND gc.session_id = $2 AND c.status IN ('issued', 'generated')`,
    [tenantId, sessionId]
  );

  const c = candidatesResult.rows[0];
  return {
    totalCandidates: Number(c.total || 0),
    eligible: Number(c.eligible || 0),
    notEligible: Number(c.not_eligible || 0),
    graduated: Number(c.graduated || 0),
    approved: Number(c.approved || 0),
    pendingApproval: Number(c.pending_approval || 0),
    feeCleared: Number(c.fee_cleared || 0),
    feePending: Number(c.fee_pending || 0),
    certificatesIssued: Number(certsResult.rows[0]?.certificates_issued || 0),
  };
}