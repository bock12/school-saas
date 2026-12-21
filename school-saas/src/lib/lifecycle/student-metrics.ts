import type { Pool } from 'pg';
import {
  percentageToGpa,
  type PromotionStudentMetrics,
  type PromotionSubjectMetric,
} from '@/lib/promotions/evaluator';

export interface StudentIdentityRow {
  id: string;
  admission_number: string | null;
  first_name: string;
  last_name: string;
  full_name: string;
  lifecycle_status: string;
}

/**
 * Loads real academic metrics (marks, approval state, attendance, malpractice holds,
 * and unpaid fee balances) for a tenant-scoped list of students.
 * Never fabricates missing scores or assumes missing results pass.
 */
export async function loadStudentMetricsBatch(
  pool: Pool,
  params: {
    tenantId: string;
    studentIds: string[];
    admissionNumbersByStudentId: Map<string, string | null>;
    lifecycleByStudentId: Map<string, string>;
    academicYearId?: string | null;
    className?: string | null;
  },
): Promise<Map<string, PromotionStudentMetrics>> {
  const result = new Map<string, PromotionStudentMetrics>();
  const { tenantId, studentIds, admissionNumbersByStudentId, lifecycleByStudentId } = params;

  for (const sid of studentIds) {
    const lifecycle = lifecycleByStudentId.get(sid) || 'active';
    result.set(sid, {
      studentId: sid,
      averagePercentage: null,
      gpa: null,
      attendanceRate: null,
      subjects: [],
      hasMissingResults: true,
      hasUnapprovedResults: false,
      hasMalpracticeHold: false,
      isSuspended: lifecycle === 'suspended',
      feesCleared: null,
      outstandingFeeBalance: 0,
      creditsEarned: null,
    });
  }

  if (studentIds.length === 0) return result;

  // Build reverse lookup for legacy text student_id / admission_number matching in exam_marks / exam_malpractices
  const legacyKeyToStudentId = new Map<string, string>();
  const allLegacyKeys: string[] = [];
  for (const sid of studentIds) {
    legacyKeyToStudentId.set(sid, sid);
    allLegacyKeys.push(sid);
    const adm = admissionNumbersByStudentId.get(sid);
    if (adm && adm.trim()) {
      legacyKeyToStudentId.set(adm.trim().toLowerCase(), sid);
      allLegacyKeys.push(adm.trim());
    }
  }

  // 1. Approved class/subject sheets from exam_results_approval
  const approvalLookup = new Map<string, boolean>();
  try {
    const approvalRes = await pool.query(
      `SELECT LOWER(TRIM(class_name)) AS class_key,
              LOWER(TRIM(subject_name)) AS subject_key,
              COALESCE(hod_approved, false) AS hod_approved,
              COALESCE(principal_approved, false) AS principal_approved,
              LOWER(COALESCE(status, '')) AS status
         FROM public.exam_results_approval
        WHERE tenant_id = $1`,
      [tenantId],
    );
    for (const row of approvalRes.rows) {
      const isApproved =
        row.status === 'approved' ||
        (Boolean(row.hod_approved) && Boolean(row.principal_approved));
      const key = `${row.class_key}::${row.subject_key}`;
      approvalLookup.set(key, Boolean(approvalLookup.get(key)) || isApproved);
    }
  } catch {
    // Table may be absent in stripped environments — keep fail-safe unapproved state.
  }

  // 2. Marks from exam_marks (prefer student_uuid, fall back to legacy student_id/admission_number)
  const marksByStudent = new Map<string, Map<string, PromotionSubjectMetric>>();
  try {
    const marksRes = await pool.query(
      `SELECT student_uuid,
              student_id,
              admission_number,
              class_name,
              subject_name,
              ca_score,
              exam_score,
              total_score,
              status
         FROM public.exam_marks
        WHERE tenant_id = $1
          AND (
            student_uuid = ANY($2::uuid[])
            OR student_id = ANY($3::text[])
            OR (admission_number IS NOT NULL AND LOWER(admission_number) = ANY(SELECT LOWER(x) FROM UNNEST($3::text[]) AS x))
          )`,
      [tenantId, studentIds, allLegacyKeys],
    );

    for (const row of marksRes.rows) {
      const matchedId =
        (row.student_uuid && result.has(row.student_uuid) ? row.student_uuid : null) ||
        legacyKeyToStudentId.get(String(row.student_id || '').trim()) ||
        legacyKeyToStudentId.get(String(row.student_id || '').trim().toLowerCase()) ||
        legacyKeyToStudentId.get(String(row.admission_number || '').trim().toLowerCase());

      if (!matchedId) continue;

      const subjectName = String(row.subject_name || '').trim();
      if (!subjectName) continue;

      const classKey = String(row.class_name || params.className || '').trim().toLowerCase();
      const subjectKey = subjectName.toLowerCase();
      const rawStatus = String(row.status || '').toLowerCase();
      const sheetApproved = approvalLookup.get(`${classKey}::${subjectKey}`);
      const isApproved =
        sheetApproved === true ||
        rawStatus === 'approved' ||
        rawStatus === 'finalized' ||
        rawStatus === 'published';

      const totalVal =
        row.total_score !== null && row.total_score !== undefined
          ? Number(row.total_score)
          : row.ca_score !== null || row.exam_score !== null
            ? Number(row.ca_score || 0) + Number(row.exam_score || 0)
            : null;

      let studentMap = marksByStudent.get(matchedId);
      if (!studentMap) {
        studentMap = new Map();
        marksByStudent.set(matchedId, studentMap);
      }

      const prev = studentMap.get(subjectKey);
      if (!prev) {
        studentMap.set(subjectKey, {
          subjectName,
          score: totalVal !== null && Number.isFinite(totalVal) ? totalVal : null,
          maxScore: 100,
          isApproved,
        });
      } else {
        // Average multiple sessions for the same subject while failing closed on approval
        const combinedScore =
          prev.score !== null && totalVal !== null && Number.isFinite(totalVal)
            ? Number(((prev.score + totalVal) / 2).toFixed(2))
            : totalVal ?? prev.score;
        studentMap.set(subjectKey, {
          subjectName: prev.subjectName,
          score: combinedScore,
          maxScore: 100,
          isApproved: prev.isApproved && isApproved,
        });
      }
    }
  } catch {
    // Missing exam_marks table leaves hasMissingResults = true (fail-safe incomplete).
  }

  for (const [sid, subjectMap] of marksByStudent.entries()) {
    const entry = result.get(sid);
    if (!entry) continue;
    const subjects = [...subjectMap.values()].sort((a, b) =>
      a.subjectName.localeCompare(b.subjectName),
    );
    const validScores = subjects.filter((s) => s.score !== null && !Number.isNaN(s.score));
    const avg =
      validScores.length > 0
        ? Number(
            (
              validScores.reduce((acc, s) => acc + ((s.score || 0) / (s.maxScore || 100)) * 100, 0) /
              validScores.length
            ).toFixed(1),
          )
        : null;

    const approvedScoredSubjects = subjects.filter(
      (s) => s.isApproved && s.score !== null && !Number.isNaN(s.score),
    );
    const passedApprovedCount = approvedScoredSubjects.filter(
      (s) => ((s.score || 0) / (s.maxScore || 100)) * 100 >= 50,
    ).length;

    entry.subjects = subjects;
    entry.hasMissingResults = subjects.length === 0 || validScores.length < subjects.length;
    entry.hasUnapprovedResults = subjects.some((s) => !s.isApproved);
    entry.averagePercentage = avg;
    entry.gpa = percentageToGpa(avg);
    entry.creditsEarned = approvedScoredSubjects.length > 0 ? passedApprovedCount : null;
  }

  // 3. Attendance rate from public.attendance
  try {
    const attParams: unknown[] = [tenantId, studentIds];
    let attQuery = `
      SELECT a.student_id,
             COUNT(*)::int AS total_days,
             COUNT(*) FILTER (WHERE a.status IN ('present', 'late', 'excused'))::int AS attended_days
        FROM public.attendance a
       WHERE a.tenant_id = $1
         AND a.student_id = ANY($2::uuid[])`;
    if (params.academicYearId) {
      attQuery += `
         AND a.date BETWEEN (SELECT start_date FROM public.academic_years WHERE id = $3 AND tenant_id = $1)
                        AND (SELECT end_date FROM public.academic_years WHERE id = $3 AND tenant_id = $1)`;
      attParams.push(params.academicYearId);
    }
    attQuery += ' GROUP BY a.student_id';

    const attRes = await pool.query(attQuery, attParams);
    for (const row of attRes.rows) {
      const entry = result.get(row.student_id);
      if (!entry) continue;
      const total = Number(row.total_days || 0);
      if (total > 0) {
        entry.attendanceRate = Number(((Number(row.attended_days || 0) / total) * 100).toFixed(1));
      }
    }
  } catch {
    // Missing attendance keeps attendanceRate as null.
  }

  // 4. Unresolved exam malpractice holds
  try {
    const malRes = await pool.query(
      `SELECT student_id, candidate_no
         FROM public.exam_malpractices
        WHERE tenant_id = $1
          AND COALESCE(resolved, false) = false
          AND LOWER(COALESCE(status, '')) NOT IN ('resolved', 'dismissed', 'cleared')`,
      [tenantId],
    );
    for (const row of malRes.rows) {
      const matched =
        legacyKeyToStudentId.get(String(row.student_id || '').trim()) ||
        legacyKeyToStudentId.get(String(row.student_id || '').trim().toLowerCase()) ||
        legacyKeyToStudentId.get(String(row.candidate_no || '').trim().toLowerCase());
      if (matched) {
        const entry = result.get(matched);
        if (entry) entry.hasMalpracticeHold = true;
      }
    }
  } catch {
    // Optional table fallback.
  }

  // 5. Fee invoice balances (real outstanding amount)
  try {
    const feeRes = await pool.query(
      `SELECT student_id,
              COUNT(*)::int AS invoice_count,
              COALESCE(SUM(GREATEST(COALESCE(total_amount, 0) - COALESCE(paid_amount, 0), 0)), 0)::numeric AS balance
         FROM public.fee_invoices
        WHERE tenant_id = $1
          AND student_id = ANY($2::uuid[])
        GROUP BY student_id`,
      [tenantId, studentIds],
    );
    for (const row of feeRes.rows) {
      const entry = result.get(row.student_id);
      if (!entry) continue;
      const count = Number(row.invoice_count || 0);
      const balance = Number(row.balance || 0);
      if (count > 0) {
        entry.outstandingFeeBalance = Number(balance.toFixed(2));
        entry.feesCleared = balance <= 0;
      }
    }
  } catch {
    // Optional table fallback.
  }

  return result;
}
