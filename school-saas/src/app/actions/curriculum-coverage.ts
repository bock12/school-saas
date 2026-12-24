'use server';

import { revalidatePath } from 'next/cache';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { assertTenantOwnedRecords } from '@/lib/actions/tenant-owned-records';
import { getPgPool } from '@/lib/db/pg-fallback';
import {
  OfferingCoverageSummary,
  TopicWithCoverage,
  LogTopicProgressPayload,
  TopicProgressStatus,
} from '@/lib/types/curriculum';

const VALID_PROGRESS_STATUSES = new Set<TopicProgressStatus>([
  'planned',
  'started',
  'completed',
  'deferred',
  'skipped',
  'revised',
]);

function getScopedCoverageGrants(
  authContext: {
    tenantId: string | null;
    evaluationDate?: string;
    activeAssignments: readonly {
      assignmentType: string;
      tenantId: string;
      departmentId?: string | null;
      subjectOfferingId?: string | null;
      status: string;
      isActive: boolean;
      effectiveFrom: string;
      effectiveUntil?: string | null;
    }[];
  },
  tenantId: string
) {
  const evalDate = authContext.evaluationDate || new Date().toISOString().slice(0, 10);
  const offeringIds = new Set<string>();
  const departmentIds = new Set<string>();

  for (const a of authContext.activeAssignments) {
    if (a.tenantId !== tenantId) continue;
    if (a.status !== 'active' || !a.isActive) continue;
    if (a.effectiveFrom > evalDate) continue;
    if (a.effectiveUntil && a.effectiveUntil < evalDate) continue;

    if (a.assignmentType === 'subject_teacher' && a.subjectOfferingId) {
      offeringIds.add(a.subjectOfferingId);
    } else if (a.assignmentType === 'hod' && a.departmentId) {
      departmentIds.add(a.departmentId);
    }
  }

  return {
    offeringIds: Array.from(offeringIds),
    departmentIds: Array.from(departmentIds),
  };
}

async function authorizeCoverageListRead(tenantSlug: string) {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.coverage.log',
    requestedTenantSlug: tenantSlug,
  });
  if (authorization.ok) {
    return { authorization, schoolWide: true as const };
  }

  authorization = await authorizeServerAction({
    permission: 'curriculum.version.review',
    requestedTenantSlug: tenantSlug,
  });
  if (authorization.ok) {
    return { authorization, schoolWide: true as const };
  }

  authorization = await authorizeServerAction({
    permission: 'curriculum.version.create',
    requestedTenantSlug: tenantSlug,
  });
  if (authorization.ok) {
    return { authorization, schoolWide: true as const };
  }

  // Fallback for HODs and subject_teachers accessing their own assigned offerings
  const staffAuth = await authorizeServerAction({
    permission: 'staff.directory.view',
    requestedTenantSlug: tenantSlug,
  });
  if (!staffAuth.ok) {
    return { authorization: staffAuth, schoolWide: false as const };
  }

  return { authorization: staffAuth, schoolWide: false as const };
}

async function authorizeOfferingCoverageRead(tenantSlug: string, offeringId: string) {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.coverage.log',
    requestedTenantSlug: tenantSlug,
    resolveResource: { type: 'subject_offering', id: offeringId },
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
  }
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });
  }
  return authorization;
}

async function authorizeOfferingCoverageWrite(tenantSlug: string, offeringId: string) {
  let authorization = await authorizeServerAction({
    permission: 'curriculum.coverage.log',
    requestedTenantSlug: tenantSlug,
    resolveResource: { type: 'subject_offering', id: offeringId },
  });
  if (!authorization.ok) {
    authorization = await authorizeServerAction({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });
  }
  return authorization;
}

// ─────────────────────────────────────────────────────────────
// ACTION: getCohortCoverageSummaries
// ─────────────────────────────────────────────────────────────

export async function getCohortCoverageSummaries(
  tenantSlug: string,
  filters: {
    academic_year_id?: string;
    class_id?: string;
    section_id?: string;
    teacher_id?: string;
    search?: string;
  } = {}
): Promise<{
  success: boolean;
  data: OfferingCoverageSummary[];
  totalOfferings: number;
  averageCoverage: number;
  onTrackCount: number;
  behindCount: number;
  completedTopicsTotal: number;
  error?: string;
}> {
  const empty = {
    success: false,
    data: [] as OfferingCoverageSummary[],
    totalOfferings: 0,
    averageCoverage: 0,
    onTrackCount: 0,
    behindCount: 0,
    completedTopicsTotal: 0,
  };

  try {
    const { authorization, schoolWide } = await authorizeCoverageListRead(tenantSlug);
    if (!authorization.ok) {
      return { ...empty, error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) {
      return { ...empty, error: 'Database unavailable.' };
    }

    let scopedOfferingIds: string[] = [];
    let scopedDepartmentIds: string[] = [];
    if (!schoolWide) {
      const grants = getScopedCoverageGrants(authorization.authContext, tenantId);
      scopedOfferingIds = grants.offeringIds;
      scopedDepartmentIds = grants.departmentIds;

      if (scopedOfferingIds.length === 0 && scopedDepartmentIds.length === 0) {
        return {
          success: true,
          data: [],
          totalOfferings: 0,
          averageCoverage: 0,
          onTrackCount: 0,
          behindCount: 0,
          completedTopicsTotal: 0,
        };
      }
    }

    if (filters.academic_year_id) {
      await assertTenantOwnedRecords(pool, tenantId, [
        { table: 'academic_years', id: filters.academic_year_id, label: 'Academic year' },
      ]);
    }
    if (filters.section_id) {
      await assertTenantOwnedRecords(pool, tenantId, [
        { table: 'sections', id: filters.section_id, label: 'Section' },
      ]);
    }
    if (filters.teacher_id) {
      await assertTenantOwnedRecords(pool, tenantId, [
        { table: 'teachers', id: filters.teacher_id, label: 'Teacher' },
      ]);
    }

    let yearId = filters.academic_year_id;
    if (!yearId) {
      const curYear = await pool.query(
        `SELECT id FROM academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
        [tenantId]
      );
      yearId = curYear.rows[0]?.id;
    }

    if (!yearId) {
      return {
        success: true,
        data: [],
        totalOfferings: 0,
        averageCoverage: 0,
        onTrackCount: 0,
        behindCount: 0,
        completedTopicsTotal: 0,
      };
    }

    const conditions = ['so.tenant_id = $1', 'so.academic_year_id = $2', "so.status = 'active'"];
    const params: unknown[] = [tenantId, yearId];
    let p = 3;

    if (!schoolWide) {
      const scopeClauses: string[] = [];
      if (scopedOfferingIds.length > 0) {
        scopeClauses.push(`so.id = ANY($${p++}::uuid[])`);
        params.push(scopedOfferingIds);
      }
      if (scopedDepartmentIds.length > 0) {
        scopeClauses.push(`s.department_id = ANY($${p++}::uuid[])`);
        params.push(scopedDepartmentIds);
      }
      conditions.push(`(${scopeClauses.join(' OR ')})`);
    }

    if (filters.class_id) {
      conditions.push(`sec.class_id = $${p++}`);
      params.push(filters.class_id);
    }
    if (filters.section_id) {
      conditions.push(`so.section_id = $${p++}`);
      params.push(filters.section_id);
    }
    if (filters.teacher_id) {
      conditions.push(`so.teacher_id = $${p++}`);
      params.push(filters.teacher_id);
    }
    if (filters.search?.trim()) {
      conditions.push(`(s.name ILIKE $${p} OR s.code ILIKE $${p} OR sec.name ILIKE $${p})`);
      params.push(`%${filters.search.trim()}%`);
      p++;
    }

    const query = `
      SELECT
        so.id AS offering_id,
        s.id AS subject_id,
        s.name AS subject_name,
        s.code AS subject_code,
        cl.name AS class_name,
        sec.name AS section_name,
        (t.first_name || ' ' || t.last_name) AS teacher_name,
        COALESCE(so.periods_per_week, 4) AS periods_per_week,
        cv.id AS resolved_cv_id,
        cv.version_label AS curriculum_version_label,
        COALESCE(
          (SELECT COUNT(*)::int FROM curriculum_topics ct
           WHERE ct.curriculum_version_id = cv.id),
          0
        ) AS total_topics,
        COALESCE(
          (SELECT COUNT(*)::int FROM curriculum_coverage_log ccl
           WHERE ccl.offering_id = so.id AND ccl.status = 'completed'),
          0
        ) AS completed_topics,
        COALESCE(
          (SELECT COUNT(*)::int FROM curriculum_coverage_log ccl
           WHERE ccl.offering_id = so.id AND ccl.status = 'started'),
          0
        ) AS started_topics,
        COALESCE(
          (SELECT COUNT(*)::int FROM curriculum_coverage_log ccl
           WHERE ccl.offering_id = so.id AND ccl.status = 'deferred'),
          0
        ) AS deferred_topics,
        (SELECT MAX(ccl.logged_at) FROM curriculum_coverage_log ccl WHERE ccl.offering_id = so.id) AS last_logged_at
      FROM subject_offerings so
      JOIN subjects s ON s.id = so.subject_id AND s.tenant_id = so.tenant_id
      LEFT JOIN sections sec ON sec.id = so.section_id
      LEFT JOIN classes cl ON cl.id = sec.class_id
      LEFT JOIN teachers t ON t.id = so.teacher_id
      LEFT JOIN LATERAL (
        SELECT cv_inner.id, cv_inner.version_label
        FROM curriculum_versions cv_inner
        WHERE cv_inner.tenant_id = so.tenant_id
          AND (
            cv_inner.id = so.curriculum_version_id
            OR (
              so.curriculum_version_id IS NULL
              AND cv_inner.subject_id = s.id
              AND cv_inner.academic_year_id = so.academic_year_id
              AND cv_inner.status = 'published'
            )
          )
        ORDER BY
          (cv_inner.id = so.curriculum_version_id) DESC,
          cv_inner.version DESC
        LIMIT 1
      ) cv ON true
      WHERE ${conditions.join(' AND ')}
      ORDER BY cl.sort_order NULLS LAST, sec.name, s.name
    `;

    const res = await pool.query(query, params);

    let totalCompleted = 0;
    let sumPercentage = 0;
    let offeringsWithTopics = 0;
    let onTrack = 0;
    let behind = 0;

    const rows: OfferingCoverageSummary[] = res.rows.map((r: any) => {
      const total = Number(r.total_topics) || 0;
      const completed = Number(r.completed_topics) || 0;
      totalCompleted += completed;

      const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
      if (total > 0) {
        sumPercentage += pct;
        offeringsWithTopics++;
      }

      let pacing: 'on_track' | 'behind' | 'ahead' = 'on_track';
      if (total === 0) {
        pacing = 'on_track';
      } else if (pct >= 75) {
        pacing = 'ahead';
        onTrack++;
      } else if (pct < 30 && completed === 0) {
        pacing = 'behind';
        behind++;
      } else {
        pacing = 'on_track';
        onTrack++;
      }

      return {
        offering_id: r.offering_id,
        subject_id: r.subject_id,
        subject_name: r.subject_name,
        subject_code: r.subject_code,
        class_name: r.class_name || 'General Secondary',
        section_name: r.section_name,
        teacher_name: r.teacher_name || 'Unassigned',
        periods_per_week: Number(r.periods_per_week) || 4,
        curriculum_version_label: r.curriculum_version_label || 'Unlinked',
        total_topics: total,
        completed_topics: completed,
        started_topics: Number(r.started_topics) || 0,
        deferred_topics: Number(r.deferred_topics) || 0,
        coverage_percentage: pct,
        pacing_status: pacing,
        last_logged_at: r.last_logged_at,
      };
    });

    const avgPct = offeringsWithTopics > 0 ? Math.round(sumPercentage / offeringsWithTopics) : 0;

    return {
      success: true,
      data: rows,
      totalOfferings: rows.length,
      averageCoverage: avgPct,
      onTrackCount: onTrack,
      behindCount: behind,
      completedTopicsTotal: totalCompleted,
    };
  } catch (err: any) {
    return { ...empty, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getOfferingCoverageTree
// ─────────────────────────────────────────────────────────────

export async function getOfferingCoverageTree(
  tenantSlug: string,
  offeringId: string,
  termNumber?: number
): Promise<{
  success: boolean;
  offeringInfo?: {
    offering_id: string;
    subject_name: string;
    subject_code: string;
    class_name: string;
    section_name?: string;
    teacher_name?: string;
    curriculum_version_label: string;
    periods_per_week: number;
  };
  topics: TopicWithCoverage[];
  error?: string;
}> {
  try {
    const authorization = await authorizeOfferingCoverageRead(tenantSlug, offeringId);
    if (!authorization.ok) {
      return { success: false, topics: [], error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, topics: [], error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subject_offerings', id: offeringId, label: 'Subject offering' },
    ]);

    const offRes = await pool.query(
      `SELECT
         so.id AS offering_id,
         so.curriculum_version_id,
         s.id AS subject_id,
         s.name AS subject_name,
         s.code AS subject_code,
         cl.name AS class_name,
         sec.name AS section_name,
         (t.first_name || ' ' || t.last_name) AS teacher_name,
         COALESCE(so.periods_per_week, 4) AS periods_per_week,
         cv.id AS resolved_cv_id,
         COALESCE(cv.version_label, 'Unlinked') AS version_label
       FROM subject_offerings so
       JOIN subjects s ON s.id = so.subject_id AND s.tenant_id = so.tenant_id
       LEFT JOIN sections sec ON sec.id = so.section_id
       LEFT JOIN classes cl ON cl.id = sec.class_id
       LEFT JOIN teachers t ON t.id = so.teacher_id
       LEFT JOIN LATERAL (
         SELECT cv_inner.id, cv_inner.version_label
         FROM curriculum_versions cv_inner
         WHERE cv_inner.tenant_id = so.tenant_id
           AND (
             cv_inner.id = so.curriculum_version_id
             OR (
               so.curriculum_version_id IS NULL
               AND cv_inner.subject_id = s.id
               AND cv_inner.academic_year_id = so.academic_year_id
               AND cv_inner.status = 'published'
             )
           )
         ORDER BY
           (cv_inner.id = so.curriculum_version_id) DESC,
           cv_inner.version DESC
         LIMIT 1
       ) cv ON true
       WHERE so.id = $1 AND so.tenant_id = $2
       LIMIT 1`,
      [offeringId, tenantId]
    );

    if (offRes.rows.length === 0) {
      return { success: false, topics: [], error: 'Subject offering not found.' };
    }

    const offInfo = offRes.rows[0];
    const curriculumVersionId = offInfo.curriculum_version_id || offInfo.resolved_cv_id;

    if (!curriculumVersionId) {
      return {
        success: true,
        offeringInfo: {
          offering_id: offInfo.offering_id,
          subject_name: offInfo.subject_name,
          subject_code: offInfo.subject_code,
          class_name: offInfo.class_name || 'Secondary',
          section_name: offInfo.section_name,
          teacher_name: offInfo.teacher_name,
          curriculum_version_label: offInfo.version_label,
          periods_per_week: Number(offInfo.periods_per_week) || 4,
        },
        topics: [],
      };
    }

    const termFilter = termNumber ? 'AND ct.term = $3' : '';
    const queryParams: unknown[] = [curriculumVersionId, offeringId];
    if (termNumber) queryParams.push(termNumber);

    const topicsQuery = `
      SELECT
        ct.id,
        ct.curriculum_version_id,
        ct.title,
        ct.description,
        ct.sequence,
        ct.term,
        COALESCE(ct.estimated_periods, 2) AS estimated_periods,
        ct.parent_topic_id,
        ccl.id AS coverage_id,
        COALESCE(ccl.status, 'planned'::topic_progress) AS status,
        ccl.logged_at,
        ccl.notes,
        (p.first_name || ' ' || p.last_name) AS logged_by_name,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', lo.id,
                'code', lo.code,
                'description', lo.description,
                'cognitive_level', lo.cognitive_level
              ) ORDER BY lo.sequence
            )
            FROM learning_outcomes lo
            WHERE lo.topic_id = ct.id
          ),
          '[]'::json
        ) AS outcomes
      FROM curriculum_topics ct
      LEFT JOIN curriculum_coverage_log ccl ON ccl.topic_id = ct.id AND ccl.offering_id = $2
      LEFT JOIN profiles p ON p.id = ccl.logged_by
      WHERE ct.curriculum_version_id = $1
      ${termFilter}
      ORDER BY ct.term NULLS FIRST, ct.sequence, ct.title
    `;

    const topicsRes = await pool.query(topicsQuery, queryParams);

    return {
      success: true,
      offeringInfo: {
        offering_id: offInfo.offering_id,
        subject_name: offInfo.subject_name,
        subject_code: offInfo.subject_code,
        class_name: offInfo.class_name || 'Secondary',
        section_name: offInfo.section_name,
        teacher_name: offInfo.teacher_name,
        curriculum_version_label: offInfo.version_label,
        periods_per_week: Number(offInfo.periods_per_week) || 4,
      },
      topics: topicsRes.rows,
    };
  } catch (err: any) {
    return { success: false, topics: [], error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: logTopicProgress
// ─────────────────────────────────────────────────────────────

export async function logTopicProgress(
  tenantSlug: string,
  payload: LogTopicProgressPayload
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await authorizeOfferingCoverageWrite(tenantSlug, payload.offering_id);
    if (!authorization.ok) {
      return { success: false, error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    if (!VALID_PROGRESS_STATUSES.has(payload.status)) {
      return { success: false, error: 'Invalid topic progress status.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subject_offerings', id: payload.offering_id, label: 'Subject offering' },
    ]);

    const topicCheck = await pool.query(
      `SELECT ct.id FROM curriculum_topics ct
       JOIN curriculum_versions cv ON cv.id = ct.curriculum_version_id
       WHERE ct.id = $1 AND cv.tenant_id = $2`,
      [payload.topic_id, tenantId]
    );
    if (topicCheck.rows.length === 0) {
      return { success: false, error: 'Topic does not belong to the authorized school.' };
    }

    if (payload.outcome_id) {
      const outcomeCheck = await pool.query(
        `SELECT lo.id FROM learning_outcomes lo
         JOIN curriculum_versions cv ON cv.id = lo.curriculum_version_id
         WHERE lo.id = $1 AND cv.tenant_id = $2`,
        [payload.outcome_id, tenantId]
      );
      if (outcomeCheck.rows.length === 0) {
        return { success: false, error: 'Learning outcome does not belong to the authorized school.' };
      }
    }

    await pool.query(
      `INSERT INTO curriculum_coverage_log (
         offering_id, topic_id, outcome_id, status, notes, logged_by, logged_at
       ) VALUES (
         $1, $2, $3, $4::topic_progress, $5, $6, NOW()
       )
       ON CONFLICT (offering_id, topic_id) DO UPDATE SET
         status = EXCLUDED.status,
         notes = COALESCE(EXCLUDED.notes, curriculum_coverage_log.notes),
         outcome_id = COALESCE(EXCLUDED.outcome_id, curriculum_coverage_log.outcome_id),
         logged_by = EXCLUDED.logged_by,
         logged_at = NOW()`,
      [
        payload.offering_id,
        payload.topic_id,
        payload.outcome_id || null,
        payload.status,
        payload.notes || null,
        actorId,
      ]
    );

    await pool.query(
      `UPDATE term_offerings
       SET lesson_count = (
         SELECT COUNT(*) FROM curriculum_coverage_log
         WHERE offering_id = $1 AND status = 'completed'
       ),
       updated_at = NOW()
       WHERE offering_id = $1 AND tenant_id = $2`,
      [payload.offering_id, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'curriculum.topic_logged', 'curriculum_coverage_log', $3, $4)`,
      [
        tenantId,
        actorId,
        payload.topic_id,
        JSON.stringify({
          offering_id: payload.offering_id,
          status: payload.status,
          notes: payload.notes,
        }),
      ]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/coverage`);
    revalidatePath(`/${tenantSlug}/teacher/coverage`);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: batchUpdateTopicProgress
// ─────────────────────────────────────────────────────────────

export async function batchUpdateTopicProgress(
  tenantSlug: string,
  offeringId: string,
  updates: Array<{ topic_id: string; status: TopicProgressStatus; notes?: string }>
): Promise<{ success: boolean; updatedCount: number; error?: string }> {
  try {
    const authorization = await authorizeOfferingCoverageWrite(tenantSlug, offeringId);
    if (!authorization.ok) {
      return { success: false, updatedCount: 0, error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    if (!updates || updates.length === 0) {
      return { success: true, updatedCount: 0 };
    }

    for (const item of updates) {
      if (!VALID_PROGRESS_STATUSES.has(item.status)) {
        return { success: false, updatedCount: 0, error: `Invalid progress status: ${item.status}` };
      }
    }

    const pool = getPgPool();
    if (!pool) return { success: false, updatedCount: 0, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subject_offerings', id: offeringId, label: 'Subject offering' },
    ]);

    const topicIds = Array.from(new Set(updates.map((u) => u.topic_id)));
    const validTopicsRes = await pool.query(
      `SELECT ct.id FROM curriculum_topics ct
       JOIN curriculum_versions cv ON cv.id = ct.curriculum_version_id
       WHERE ct.id = ANY($1::uuid[]) AND cv.tenant_id = $2`,
      [topicIds, tenantId]
    );
    if (validTopicsRes.rows.length !== topicIds.length) {
      return {
        success: false,
        updatedCount: 0,
        error: 'One or more topics do not belong to the authorized school.',
      };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const item of updates) {
        await client.query(
          `INSERT INTO curriculum_coverage_log (
             offering_id, topic_id, status, notes, logged_by, logged_at
           ) VALUES (
             $1, $2, $3::topic_progress, $4, $5, NOW()
           )
           ON CONFLICT (offering_id, topic_id) DO UPDATE SET
             status = EXCLUDED.status,
             notes = COALESCE(EXCLUDED.notes, curriculum_coverage_log.notes),
             logged_by = EXCLUDED.logged_by,
             logged_at = NOW()`,
          [offeringId, item.topic_id, item.status, item.notes || null, actorId]
        );
      }

      await client.query(
        `UPDATE term_offerings
         SET lesson_count = (
           SELECT COUNT(*) FROM curriculum_coverage_log
           WHERE offering_id = $1 AND status = 'completed'
         ),
         updated_at = NOW()
         WHERE offering_id = $1 AND tenant_id = $2`,
        [offeringId, tenantId]
      );

      await client.query(
        `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
         VALUES ($1, $2, 'curriculum.coverage_batch_logged', 'subject_offering', $3, $4)`,
        [
          tenantId,
          actorId,
          offeringId,
          JSON.stringify({
            updated_count: updates.length,
            topic_ids: topicIds,
          }),
        ]
      );

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    revalidatePath(`/${tenantSlug}/admin/academics/coverage`);
    revalidatePath(`/${tenantSlug}/teacher/coverage`);

    return { success: true, updatedCount: updates.length };
  } catch (err: any) {
    return { success: false, updatedCount: 0, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: seedSampleCurriculumCoverage (dev/test only)
// ─────────────────────────────────────────────────────────────

export async function seedSampleCurriculumCoverage(
  tenantSlug: string
): Promise<{ success: boolean; message: string; error?: string }> {
  try {
    if (process.env.NODE_ENV === 'production') {
      return {
        success: false,
        message: '',
        error: 'Sample curriculum seeding is disabled in production.',
      };
    }

    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, message: '', error: 'Database unavailable.' };

    const yrRes = await pool.query(
      `SELECT id FROM academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
      [tenantId]
    );
    if (yrRes.rows.length === 0) {
      return { success: false, message: '', error: 'No active academic year found.' };
    }
    const yearId = yrRes.rows[0].id;

    const syllabusTemplates = [
      {
        subjectCode: 'MTH-01',
        topics: [
          {
            title: 'Number Base Systems & Conversion',
            term: 1,
            sequence: 1,
            periods: 4,
            outcomes: [
              'Convert numbers between base 10 and other bases',
              'Perform basic operations in binary and octal',
            ],
          },
          {
            title: 'Modular Arithmetic & Applications',
            term: 1,
            sequence: 2,
            periods: 4,
            outcomes: [
              'Understand cyclic patterns and congruence',
              'Solve real-world scheduling problems with clock arithmetic',
            ],
          },
        ],
      },
    ];

    let createdTopicsCount = 0;
    let createdLogsCount = 0;

    for (const tmpl of syllabusTemplates) {
      const subRes = await pool.query(
        `SELECT id FROM subjects WHERE tenant_id = $1 AND code = $2 LIMIT 1`,
        [tenantId, tmpl.subjectCode]
      );
      if (subRes.rows.length === 0) continue;
      const subjectId = subRes.rows[0].id;

      let cvId = (
        await pool.query(
          `SELECT id FROM curriculum_versions WHERE tenant_id = $1 AND subject_id = $2 AND academic_year_id = $3 LIMIT 1`,
          [tenantId, subjectId, yearId]
        )
      ).rows[0]?.id;

      if (!cvId) {
        const cvIns = await pool.query(
          `INSERT INTO curriculum_versions (tenant_id, subject_id, academic_year_id, grade_level, version, version_label, status)
           VALUES ($1, $2, $3, 'SSS 1', 1, 'v2026.1', 'published')
           RETURNING id`,
          [tenantId, subjectId, yearId]
        );
        cvId = cvIns.rows[0].id;
      }

      const offerings = await pool.query(
        `SELECT id FROM subject_offerings WHERE tenant_id = $1 AND subject_id = $2 AND academic_year_id = $3`,
        [tenantId, subjectId, yearId]
      );

      for (const off of offerings.rows) {
        await pool.query(
          `UPDATE subject_offerings SET curriculum_version_id = $1 WHERE id = $2 AND tenant_id = $3`,
          [cvId, off.id, tenantId]
        );
      }

      for (const t of tmpl.topics) {
        let topicId = (
          await pool.query(
            `SELECT id FROM curriculum_topics WHERE curriculum_version_id = $1 AND title = $2 LIMIT 1`,
            [cvId, t.title]
          )
        ).rows[0]?.id;

        if (!topicId) {
          const topIns = await pool.query(
            `INSERT INTO curriculum_topics (curriculum_version_id, title, sequence, term, estimated_periods)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
            [cvId, t.title, t.sequence, t.term, t.periods]
          );
          topicId = topIns.rows[0].id;
          createdTopicsCount++;

          for (let i = 0; i < t.outcomes.length; i++) {
            await pool.query(
              `INSERT INTO learning_outcomes (curriculum_version_id, topic_id, code, description, sequence)
               VALUES ($1, $2, $3, $4, $5)`,
              [cvId, topicId, `LO-${t.sequence}.${i + 1}`, t.outcomes[i], i + 1]
            );
          }
        }

        if (offerings.rows.length > 0 && t.sequence === 1) {
          await pool.query(
            `INSERT INTO curriculum_coverage_log (offering_id, topic_id, status, notes, logged_by, logged_at)
             VALUES ($1, $2, 'completed'::topic_progress, 'Sample initial coverage log.', $3, NOW())
             ON CONFLICT (offering_id, topic_id) DO NOTHING`,
            [offerings.rows[0].id, topicId, authorization.user.id]
          );
          createdLogsCount++;
        }
      }
    }

    revalidatePath(`/${tenantSlug}/admin/academics/coverage`);
    revalidatePath(`/${tenantSlug}/teacher/coverage`);

    return {
      success: true,
      message: `Sample curriculum seeded (${createdTopicsCount} topics, ${createdLogsCount} logs).`,
    };
  } catch (err: any) {
    return { success: false, message: '', error: err.message };
  }
}
