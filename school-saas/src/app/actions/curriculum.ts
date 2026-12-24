'use server';

import { revalidatePath } from 'next/cache';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { assertTenantOwnedRecords } from '@/lib/actions/tenant-owned-records';
import { getPgPool } from '@/lib/db/pg-fallback';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export type CurriculumStatus =
  | 'draft'
  | 'pending_review'
  | 'changes_requested'
  | 'approved'
  | 'published'
  | 'archived';

export type CognitiveLevel =
  | 'remember'
  | 'understand'
  | 'apply'
  | 'analyze'
  | 'evaluate'
  | 'create';

export interface CurriculumVersionRecord {
  id: string;
  tenant_id: string;
  subject_id: string;
  subject_name?: string;
  academic_year_id: string;
  academic_year_name?: string;
  grade_level: string;
  version: number;
  version_label?: string;
  status: CurriculumStatus;
  effective_from?: string;
  effective_to?: string;
  notes?: string;
  review_notes?: string;
  rejection_reason?: string;
  submitted_by?: string;
  submitted_at?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  approved_by?: string;
  approved_at?: string;
  published_by?: string;
  published_at?: string;
  archived_by?: string;
  archived_at?: string;
  created_at: string;
  updated_at: string;
  topic_count?: number;
  outcome_count?: number;
}

export interface CurriculumTopicRecord {
  id: string;
  curriculum_version_id: string;
  parent_topic_id?: string;
  title: string;
  description?: string;
  sequence: number;
  term?: number;
  estimated_periods: number;
  created_at: string;
  updated_at: string;
  children?: CurriculumTopicRecord[];
  outcomes?: LearningOutcomeRecord[];
  progress?: string;
}

export interface LearningOutcomeRecord {
  id: string;
  curriculum_version_id: string;
  topic_id?: string;
  code?: string;
  description: string;
  cognitive_level?: string;
  sequence: number;
  created_at: string;
}

export interface LearningOutcomeWithContext extends LearningOutcomeRecord {
  subject_id: string;
  subject_name: string;
  subject_code?: string;
  grade_level: string;
  version: number;
  version_status: CurriculumStatus;
  academic_year_id: string;
  academic_year_name: string;
  topic_title?: string;
  topic_term?: number | null;
}

export interface CoverageStats {
  total_topics: number;
  planned: number;
  started: number;
  completed: number;
  deferred: number;
  skipped: number;
  coverage_percent: number;
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

const VALID_COGNITIVE_LEVELS = new Set<string>([
  'remember',
  'understand',
  'apply',
  'analyze',
  'evaluate',
  'create',
]);

const VALID_PROGRESS_STATUSES = new Set<string>([
  'planned',
  'started',
  'completed',
  'deferred',
  'skipped',
  'revised',
]);

function formatDateStr(d: any): string | undefined {
  if (!d) return undefined;
  if (typeof d === 'string') return d.split('T')[0];
  if (d instanceof Date) return d.toISOString().split('T')[0];
  return String(d);
}

function formatIsoStr(d: any): string | undefined {
  if (!d) return undefined;
  if (d instanceof Date) return d.toISOString();
  return String(d);
}

function formatVersionRow(cv: any): CurriculumVersionRecord {
  return {
    ...cv,
    topic_count: cv.topic_count !== undefined ? Number(cv.topic_count) : undefined,
    outcome_count: cv.outcome_count !== undefined ? Number(cv.outcome_count) : undefined,
    effective_from: formatDateStr(cv.effective_from),
    effective_to: formatDateStr(cv.effective_to),
    submitted_at: formatIsoStr(cv.submitted_at),
    reviewed_at: formatIsoStr(cv.reviewed_at),
    approved_at: formatIsoStr(cv.approved_at),
    published_at: formatIsoStr(cv.published_at),
    archived_at: formatIsoStr(cv.archived_at),
    created_at: formatIsoStr(cv.created_at) || new Date().toISOString(),
    updated_at: formatIsoStr(cv.updated_at) || new Date().toISOString(),
  };
}

function revalidateCurriculumPaths(tenantSlug: string, versionId?: string) {
  revalidatePath(`/${tenantSlug}/admin/academics/curriculum`);
  revalidatePath(`/${tenantSlug}/admin/academics/outcomes`);
  revalidatePath(`/${tenantSlug}/admin/academics/coverage`);
  if (versionId) {
    revalidatePath(`/${tenantSlug}/admin/academics/curriculum/${versionId}`);
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getCurriculumVersions
// ─────────────────────────────────────────────────────────────

export async function getCurriculumVersions(
  tenantSlug: string,
  filters: {
    subject_id?: string;
    academic_year_id?: string;
    grade_level?: string;
    status?: CurriculumStatus;
  } = {}
): Promise<{ success: boolean; data: CurriculumVersionRecord[]; error?: string }> {
  try {
    let authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
    if (!authorization.ok) {
      authorization = await authorizeServerAction({
        permission: 'curriculum.version.create',
        requestedTenantSlug: tenantSlug,
      });
    }
    if (!authorization.ok) {
      return { success: false, data: [], error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

    const conditions = ['cv.tenant_id = $1'];
    const params: unknown[] = [tenantId];
    let p = 2;

    if (filters.subject_id) {
      conditions.push(`cv.subject_id = $${p++}`);
      params.push(filters.subject_id);
    }
    if (filters.academic_year_id) {
      conditions.push(`cv.academic_year_id = $${p++}`);
      params.push(filters.academic_year_id);
    }
    if (filters.grade_level) {
      conditions.push(`cv.grade_level = $${p++}`);
      params.push(filters.grade_level);
    }
    if (filters.status) {
      conditions.push(`cv.status = $${p++}`);
      params.push(filters.status);
    }

    const res = await pool.query(
      `SELECT cv.*,
          s.name AS subject_name,
          ay.name AS academic_year_name,
          (SELECT COUNT(*)::int FROM curriculum_topics WHERE curriculum_version_id = cv.id) AS topic_count,
          (SELECT COUNT(*)::int FROM learning_outcomes WHERE curriculum_version_id = cv.id) AS outcome_count
        FROM curriculum_versions cv
        JOIN subjects s ON s.id = cv.subject_id AND s.tenant_id = cv.tenant_id
        JOIN academic_years ay ON ay.id = cv.academic_year_id AND ay.tenant_id = cv.tenant_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY s.name, ay.start_date DESC, cv.version DESC`,
      params
    );

    return { success: true, data: res.rows.map(formatVersionRow) };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: createCurriculumVersion
// ─────────────────────────────────────────────────────────────

export async function createCurriculumVersion(
  tenantSlug: string,
  payload: {
    subject_id: string;
    academic_year_id: string;
    grade_level: string;
    effective_from?: string;
    effective_to?: string;
    notes?: string;
  }
): Promise<{ success: boolean; version?: CurriculumVersionRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    if (!payload.subject_id || !payload.academic_year_id || !payload.grade_level?.trim()) {
      return { success: false, error: 'Subject, academic year, and grade level are required.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subjects', id: payload.subject_id, label: 'Subject' },
      { table: 'academic_years', id: payload.academic_year_id, label: 'Academic year' },
    ]);

    const gradeLevel = payload.grade_level.trim();

    const vRes = await pool.query(
      `SELECT COALESCE(MAX(version), 0) + 1 AS next_version
       FROM curriculum_versions
       WHERE tenant_id = $1 AND subject_id = $2 AND academic_year_id = $3 AND grade_level = $4`,
      [tenantId, payload.subject_id, payload.academic_year_id, gradeLevel]
    );
    const nextVersion = Number(vRes.rows[0].next_version);

    const res = await pool.query(
      `INSERT INTO curriculum_versions (
          tenant_id, subject_id, academic_year_id, grade_level, version,
          status, effective_from, effective_to, notes
        ) VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8)
        RETURNING *`,
      [
        tenantId,
        payload.subject_id,
        payload.academic_year_id,
        gradeLevel,
        nextVersion,
        payload.effective_from || null,
        payload.effective_to || null,
        payload.notes?.trim() || null,
      ]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'curriculum.created', 'curriculum_version', $3, $4)`,
      [
        tenantId,
        actorId,
        res.rows[0].id,
        JSON.stringify({
          subject_id: payload.subject_id,
          academic_year_id: payload.academic_year_id,
          grade_level: gradeLevel,
          version: nextVersion,
        }),
      ]
    );

    revalidateCurriculumPaths(tenantSlug, res.rows[0].id);
    return { success: true, version: formatVersionRow(res.rows[0]) };
  } catch (err: any) {
    if (err.code === '23505') {
      return { success: false, error: 'A curriculum version with these parameters already exists.' };
    }
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: updateCurriculumVersion (only allowed on non-locked)
// ─────────────────────────────────────────────────────────────

export async function updateCurriculumVersion(
  tenantSlug: string,
  versionId: string,
  payload: {
    notes?: string;
    effective_from?: string;
    effective_to?: string;
    grade_level?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const check = await pool.query(
      `SELECT status FROM curriculum_versions WHERE id = $1 AND tenant_id = $2`,
      [versionId, tenantId]
    );
    if (check.rows.length === 0) return { success: false, error: 'Curriculum version not found.' };
    if (check.rows[0].status === 'published' || check.rows[0].status === 'archived') {
      return {
        success: false,
        error: `${check.rows[0].status === 'published' ? 'Published' : 'Archived'} curriculum cannot be edited. Create or clone a new version instead.`,
      };
    }

    await pool.query(
      `UPDATE curriculum_versions
       SET notes = COALESCE($1, notes),
           effective_from = COALESCE($2, effective_from),
           effective_to = COALESCE($3, effective_to),
           grade_level = COALESCE($4, grade_level),
           updated_at = NOW()
       WHERE id = $5 AND tenant_id = $6`,
      [
        payload.notes ?? null,
        payload.effective_from || null,
        payload.effective_to || null,
        payload.grade_level?.trim() || null,
        versionId,
        tenantId,
      ]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'curriculum.updated', 'curriculum_version', $3, $4)`,
      [tenantId, actorId, versionId, JSON.stringify(payload)]
    );

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: submitCurriculumForReview
// ─────────────────────────────────────────────────────────────

export async function submitCurriculumForReview(
  tenantSlug: string,
  versionId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const check = await pool.query(
      `SELECT status FROM curriculum_versions WHERE id = $1 AND tenant_id = $2`,
      [versionId, tenantId]
    );
    if (!check.rows[0]) return { success: false, error: 'Curriculum version not found.' };
    if (!['draft', 'changes_requested'].includes(check.rows[0].status)) {
      return {
        success: false,
        error: `Cannot submit a curriculum in "${check.rows[0].status}" status.`,
      };
    }

    const topicCheck = await pool.query(
      `SELECT COUNT(*)::int AS count FROM curriculum_topics WHERE curriculum_version_id = $1`,
      [versionId]
    );
    if (Number(topicCheck.rows[0].count) === 0) {
      return { success: false, error: 'Add at least one topic before submitting for review.' };
    }

    await pool.query(
      `UPDATE curriculum_versions
       SET status = 'pending_review', submitted_by = $1, submitted_at = NOW(), updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3`,
      [actorId, versionId, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id)
       VALUES ($1, $2, 'curriculum.submitted', 'curriculum_version', $3)`,
      [tenantId, actorId, versionId]
    );

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: requestCurriculumChanges
// ─────────────────────────────────────────────────────────────

export async function requestCurriculumChanges(
  tenantSlug: string,
  versionId: string,
  reason: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;
    const trimmedReason = reason?.trim() || '';

    if (!trimmedReason) {
      return { success: false, error: 'Please enter a brief note explaining the requested changes.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const check = await pool.query(
      `SELECT status FROM curriculum_versions WHERE id = $1 AND tenant_id = $2`,
      [versionId, tenantId]
    );
    if (!check.rows[0]) return { success: false, error: 'Curriculum version not found.' };
    if (check.rows[0].status !== 'pending_review') {
      return {
        success: false,
        error: 'Changes can only be requested for a curriculum that is pending review.',
      };
    }

    await pool.query(
      `UPDATE curriculum_versions
       SET status = 'changes_requested',
           review_notes = $1,
           rejection_reason = $1,
           reviewed_by = $2,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $3 AND tenant_id = $4`,
      [trimmedReason, actorId, versionId, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, 'curriculum.changes_requested', 'curriculum_version', $3, $4)`,
      [tenantId, actorId, versionId, JSON.stringify({ reason: trimmedReason })]
    );

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: approveCurriculum
// ─────────────────────────────────────────────────────────────

export async function approveCurriculum(
  tenantSlug: string,
  versionId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.approve',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const updated = await pool.query(
      `UPDATE curriculum_versions
       SET status = 'approved',
           approved_by = $1,
           approved_at = NOW(),
           reviewed_by = $1,
           reviewed_at = NOW(),
           updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3 AND status = 'pending_review'
       RETURNING id`,
      [actorId, versionId, tenantId]
    );

    if (updated.rows.length === 0) {
      return { success: false, error: 'Only curriculum versions pending review can be approved.' };
    }

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id)
       VALUES ($1, $2, 'curriculum.approved', 'curriculum_version', $3)`,
      [tenantId, actorId, versionId]
    );

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: publishCurriculum (immutable after this)
// ─────────────────────────────────────────────────────────────

export async function publishCurriculum(
  tenantSlug: string,
  versionId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.publish',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const check = await pool.query(
      `SELECT status FROM curriculum_versions WHERE id = $1 AND tenant_id = $2`,
      [versionId, tenantId]
    );
    if (check.rows[0]?.status !== 'approved') {
      return { success: false, error: 'Only approved curricula can be published.' };
    }

    await pool.query(
      `UPDATE curriculum_versions
       SET status = 'published', published_by = $1, published_at = NOW(), updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3`,
      [actorId, versionId, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id)
       VALUES ($1, $2, 'curriculum.published', 'curriculum_version', $3)`,
      [tenantId, actorId, versionId]
    );

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: archiveCurriculumVersion
// ─────────────────────────────────────────────────────────────

export async function archiveCurriculumVersion(
  tenantSlug: string,
  versionId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.publish',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const check = await pool.query(
      `SELECT status FROM curriculum_versions WHERE id = $1 AND tenant_id = $2`,
      [versionId, tenantId]
    );
    if (!check.rows[0]) return { success: false, error: 'Curriculum version not found.' };
    if (check.rows[0].status === 'archived') {
      return { success: false, error: 'Curriculum version is already archived.' };
    }

    await pool.query(
      `UPDATE curriculum_versions
       SET status = 'archived', archived_by = $1, archived_at = NOW(), updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3`,
      [actorId, versionId, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, old_values)
       VALUES ($1, $2, 'curriculum.archived', 'curriculum_version', $3, $4)`,
      [tenantId, actorId, versionId, JSON.stringify({ previous_status: check.rows[0].status })]
    );

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: cloneCurriculumVersion
// Copies topics, nested subtopics, and learning outcomes into a new draft version.
// ─────────────────────────────────────────────────────────────

export async function cloneCurriculumVersion(
  tenantSlug: string,
  sourceVersionId: string,
  payload: {
    academic_year_id?: string;
    grade_level?: string;
    notes?: string;
  } = {}
): Promise<{ success: boolean; version?: CurriculumVersionRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: sourceVersionId, label: 'Source curriculum version' },
      ...(payload.academic_year_id
        ? [{ table: 'academic_years' as const, id: payload.academic_year_id, label: 'Target academic year' }]
        : []),
    ]);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const srcRes = await client.query(
        `SELECT * FROM curriculum_versions WHERE id = $1 AND tenant_id = $2`,
        [sourceVersionId, tenantId]
      );
      if (srcRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Source curriculum version not found.' };
      }

      const src = srcRes.rows[0];
      const targetYearId = payload.academic_year_id || src.academic_year_id;
      const targetGrade = payload.grade_level?.trim() || src.grade_level;

      const vRes = await client.query(
        `SELECT COALESCE(MAX(version), 0) + 1 AS next_version
         FROM curriculum_versions
         WHERE tenant_id = $1 AND subject_id = $2 AND academic_year_id = $3 AND grade_level = $4`,
        [tenantId, src.subject_id, targetYearId, targetGrade]
      );
      const nextVersion = Number(vRes.rows[0].next_version);

      const insRes = await client.query(
        `INSERT INTO curriculum_versions (
            tenant_id, subject_id, academic_year_id, grade_level, version,
            status, notes
          ) VALUES ($1,$2,$3,$4,$5,'draft',$6)
          RETURNING *`,
        [
          tenantId,
          src.subject_id,
          targetYearId,
          targetGrade,
          nextVersion,
          payload.notes?.trim() || `Cloned from v${src.version} (${src.grade_level})`,
        ]
      );
      const newVersion = insRes.rows[0];

      // Fetch all topics from source ordered so parents are inserted first
      const topicsRes = await client.query(
        `SELECT * FROM curriculum_topics
         WHERE curriculum_version_id = $1
         ORDER BY (parent_topic_id IS NOT NULL) ASC, sequence ASC, created_at ASC`,
        [sourceVersionId]
      );

      const topicIdMap = new Map<string, string>();
      let remaining = [...topicsRes.rows];
      let safety = 0;

      while (remaining.length > 0 && safety < 10) {
        safety++;
        const nextRemaining: any[] = [];
        for (const t of remaining) {
          if (t.parent_topic_id && !topicIdMap.has(t.parent_topic_id)) {
            nextRemaining.push(t);
            continue;
          }
          const newParentId = t.parent_topic_id ? topicIdMap.get(t.parent_topic_id) || null : null;
          const insertedTopic = await client.query(
            `INSERT INTO curriculum_topics
               (curriculum_version_id, parent_topic_id, title, description, sequence, term, estimated_periods)
             VALUES ($1,$2,$3,$4,$5,$6,$7)
             RETURNING id`,
            [
              newVersion.id,
              newParentId,
              t.title,
              t.description || null,
              t.sequence,
              t.term || null,
              t.estimated_periods || 1,
            ]
          );
          topicIdMap.set(t.id, insertedTopic.rows[0].id);
        }
        if (nextRemaining.length === remaining.length) break;
        remaining = nextRemaining;
      }

      // Clone learning outcomes mapped to the newly created topics
      const outcomesRes = await client.query(
        `SELECT * FROM learning_outcomes
         WHERE curriculum_version_id = $1
         ORDER BY sequence ASC, created_at ASC`,
        [sourceVersionId]
      );
      for (const o of outcomesRes.rows) {
        const mappedTopicId = o.topic_id ? topicIdMap.get(o.topic_id) || null : null;
        await client.query(
          `INSERT INTO learning_outcomes
             (curriculum_version_id, topic_id, code, description, cognitive_level, sequence)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [
            newVersion.id,
            mappedTopicId,
            o.code || null,
            o.description,
            o.cognitive_level || null,
            o.sequence,
          ]
        );
      }

      await client.query(
        `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
         VALUES ($1, $2, 'curriculum.cloned', 'curriculum_version', $3, $4)`,
        [
          tenantId,
          actorId,
          newVersion.id,
          JSON.stringify({
            source_version_id: sourceVersionId,
            target_academic_year_id: targetYearId,
            target_grade_level: targetGrade,
            topics_cloned: topicIdMap.size,
            outcomes_cloned: outcomesRes.rows.length,
          }),
        ]
      );

      await client.query('COMMIT');
      revalidateCurriculumPaths(tenantSlug, newVersion.id);
      return { success: true, version: formatVersionRow(newVersion) };
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err: any) {
    if (err.code === '23505') {
      return { success: false, error: 'A curriculum version with these parameters already exists.' };
    }
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getCurriculumTopics (nested tree)
// ─────────────────────────────────────────────────────────────

export async function getCurriculumTopics(
  tenantSlug: string,
  versionId: string
): Promise<{ success: boolean; data: CurriculumTopicRecord[]; error?: string }> {
  try {
    let authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
    if (!authorization.ok) {
      authorization = await authorizeServerAction({
        permission: 'curriculum.version.create',
        requestedTenantSlug: tenantSlug,
      });
    }
    if (!authorization.ok) {
      return { success: false, data: [], error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const topicsRes = await pool.query(
      `SELECT t.*,
          COALESCE(
            json_agg(
              json_build_object(
                'id', lo.id,
                'curriculum_version_id', lo.curriculum_version_id,
                'topic_id', lo.topic_id,
                'code', lo.code,
                'description', lo.description,
                'cognitive_level', lo.cognitive_level,
                'sequence', lo.sequence,
                'created_at', lo.created_at
              ) ORDER BY lo.sequence
            ) FILTER (WHERE lo.id IS NOT NULL), '[]'
          ) AS outcomes
        FROM curriculum_topics t
        LEFT JOIN learning_outcomes lo ON lo.topic_id = t.id
        WHERE t.curriculum_version_id = $1
        GROUP BY t.id
        ORDER BY t.sequence ASC`,
      [versionId]
    );

    const flat = topicsRes.rows as CurriculumTopicRecord[];
    const byId = new Map(flat.map((t) => [t.id, { ...t, children: [] as CurriculumTopicRecord[] }]));
    const roots: CurriculumTopicRecord[] = [];

    for (const topic of byId.values()) {
      if (topic.parent_topic_id && byId.has(topic.parent_topic_id)) {
        byId.get(topic.parent_topic_id)!.children!.push(topic);
      } else {
        roots.push(topic);
      }
    }

    return { success: true, data: roots };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getAllLearningOutcomes (tenant-wide outcomes catalog)
// ─────────────────────────────────────────────────────────────

export async function getAllLearningOutcomes(
  tenantSlug: string,
  filters: {
    subject_id?: string;
    grade_level?: string;
    cognitive_level?: string;
    version_id?: string;
    search?: string;
  } = {}
): Promise<{ success: boolean; data: LearningOutcomeWithContext[]; error?: string }> {
  try {
    let authorization = await authorizeServerAction({
      permission: 'curriculum.version.review',
      requestedTenantSlug: tenantSlug,
    });
    if (!authorization.ok) {
      authorization = await authorizeServerAction({
        permission: 'curriculum.version.create',
        requestedTenantSlug: tenantSlug,
      });
    }
    if (!authorization.ok) {
      return { success: false, data: [], error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

    const conditions = ['cv.tenant_id = $1'];
    const params: unknown[] = [tenantId];
    let p = 2;

    if (filters.subject_id) {
      conditions.push(`cv.subject_id = $${p++}`);
      params.push(filters.subject_id);
    }
    if (filters.grade_level) {
      conditions.push(`cv.grade_level = $${p++}`);
      params.push(filters.grade_level);
    }
    if (filters.cognitive_level && VALID_COGNITIVE_LEVELS.has(filters.cognitive_level)) {
      conditions.push(`lo.cognitive_level = $${p++}`);
      params.push(filters.cognitive_level);
    }
    if (filters.version_id) {
      conditions.push(`cv.id = $${p++}`);
      params.push(filters.version_id);
    }
    if (filters.search?.trim()) {
      conditions.push(
        `(lo.description ILIKE $${p} OR lo.code ILIKE $${p} OR s.name ILIKE $${p} OR ct.title ILIKE $${p})`
      );
      params.push(`%${filters.search.trim()}%`);
      p++;
    }

    const res = await pool.query(
      `SELECT
          lo.id,
          lo.curriculum_version_id,
          lo.topic_id,
          lo.code,
          lo.description,
          lo.cognitive_level,
          lo.sequence,
          lo.created_at,
          cv.subject_id,
          s.name AS subject_name,
          s.code AS subject_code,
          cv.grade_level,
          cv.version,
          cv.status AS version_status,
          cv.academic_year_id,
          ay.name AS academic_year_name,
          ct.title AS topic_title,
          ct.term AS topic_term
        FROM learning_outcomes lo
        JOIN curriculum_versions cv ON cv.id = lo.curriculum_version_id
        JOIN subjects s ON s.id = cv.subject_id AND s.tenant_id = cv.tenant_id
        JOIN academic_years ay ON ay.id = cv.academic_year_id AND ay.tenant_id = cv.tenant_id
        LEFT JOIN curriculum_topics ct ON ct.id = lo.topic_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY s.name ASC, cv.grade_level ASC, cv.version DESC, ct.sequence ASC NULLS LAST, lo.sequence ASC`,
      params
    );

    const rows: LearningOutcomeWithContext[] = res.rows.map((r: any) => ({
      ...r,
      created_at: formatIsoStr(r.created_at) || new Date().toISOString(),
    }));

    return { success: true, data: rows };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: upsertCurriculumTopic
// ─────────────────────────────────────────────────────────────

export async function upsertCurriculumTopic(
  tenantSlug: string,
  versionId: string,
  payload: {
    id?: string;
    parent_topic_id?: string;
    title: string;
    description?: string;
    sequence: number;
    term?: number;
    estimated_periods?: number;
  }
): Promise<{ success: boolean; topic?: CurriculumTopicRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    if (!payload.title?.trim()) {
      return { success: false, error: 'Topic title is required.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const check = await pool.query(
      `SELECT status FROM curriculum_versions WHERE id = $1 AND tenant_id = $2`,
      [versionId, tenantId]
    );
    if (!check.rows[0]) return { success: false, error: 'Curriculum version not found.' };
    if (check.rows[0].status === 'published' || check.rows[0].status === 'archived') {
      return {
        success: false,
        error: `${check.rows[0].status === 'published' ? 'Published' : 'Archived'} curriculum is immutable. Clone a new version to edit.`,
      };
    }

    if (payload.parent_topic_id) {
      const parentCheck = await pool.query(
        `SELECT id FROM curriculum_topics WHERE id = $1 AND curriculum_version_id = $2`,
        [payload.parent_topic_id, versionId]
      );
      if (parentCheck.rows.length === 0) {
        return { success: false, error: 'Parent topic does not belong to this curriculum version.' };
      }
    }

    let res;
    if (payload.id) {
      res = await pool.query(
        `UPDATE curriculum_topics
         SET title = $1, description = $2, sequence = $3, term = $4,
             estimated_periods = $5, parent_topic_id = $6, updated_at = NOW()
         WHERE id = $7 AND curriculum_version_id = $8
         RETURNING *`,
        [
          payload.title.trim(),
          payload.description?.trim() || null,
          payload.sequence,
          payload.term || null,
          payload.estimated_periods || 1,
          payload.parent_topic_id || null,
          payload.id,
          versionId,
        ]
      );
      if (res.rows.length === 0) {
        return { success: false, error: 'Topic not found in this curriculum version.' };
      }
    } else {
      res = await pool.query(
        `INSERT INTO curriculum_topics
           (curriculum_version_id, parent_topic_id, title, description, sequence, term, estimated_periods)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING *`,
        [
          versionId,
          payload.parent_topic_id || null,
          payload.title.trim(),
          payload.description?.trim() || null,
          payload.sequence,
          payload.term || null,
          payload.estimated_periods || 1,
        ]
      );
    }

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true, topic: res.rows[0] };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: deleteCurriculumTopic
// ─────────────────────────────────────────────────────────────

export async function deleteCurriculumTopic(
  tenantSlug: string,
  topicId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    const topicCheck = await pool.query(
      `SELECT ct.id, ct.curriculum_version_id, cv.status
       FROM curriculum_topics ct
       JOIN curriculum_versions cv ON cv.id = ct.curriculum_version_id
       WHERE ct.id = $1 AND cv.tenant_id = $2`,
      [topicId, tenantId]
    );
    if (topicCheck.rows.length === 0) {
      return { success: false, error: 'Topic not found or access denied.' };
    }
    const { status, curriculum_version_id: versionId } = topicCheck.rows[0];
    if (status === 'published' || status === 'archived') {
      return {
        success: false,
        error: `Cannot delete topics from a ${status} curriculum version.`,
      };
    }

    const progressCheck = await pool.query(
      `SELECT COUNT(*)::int AS count FROM curriculum_coverage_log WHERE topic_id = $1 AND status != 'planned'`,
      [topicId]
    );
    if (Number(progressCheck.rows[0].count) > 0) {
      return {
        success: false,
        error: 'Cannot delete a topic that has been started or completed. Mark it as skipped instead.',
      };
    }

    await pool.query(
      `DELETE FROM curriculum_topics WHERE id = $1 AND curriculum_version_id = $2`,
      [topicId, versionId]
    );

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: upsertLearningOutcome
// ─────────────────────────────────────────────────────────────

export async function upsertLearningOutcome(
  tenantSlug: string,
  versionId: string,
  topicId: string | null,
  payload: {
    id?: string;
    code?: string;
    description: string;
    cognitive_level?: string;
    sequence: number;
  }
): Promise<{ success: boolean; outcome?: LearningOutcomeRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    if (!payload.description?.trim()) {
      return { success: false, error: 'Learning outcome description is required.' };
    }

    const cognitiveLevel = payload.cognitive_level?.trim() || null;
    if (cognitiveLevel && !VALID_COGNITIVE_LEVELS.has(cognitiveLevel)) {
      return { success: false, error: 'Invalid cognitive level.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const check = await pool.query(
      `SELECT status FROM curriculum_versions WHERE id = $1 AND tenant_id = $2`,
      [versionId, tenantId]
    );
    if (!check.rows[0]) return { success: false, error: 'Curriculum version not found.' };
    if (check.rows[0].status === 'published' || check.rows[0].status === 'archived') {
      return {
        success: false,
        error: `${check.rows[0].status === 'published' ? 'Published' : 'Archived'} curriculum is immutable.`,
      };
    }

    if (topicId) {
      const topicCheck = await pool.query(
        `SELECT id FROM curriculum_topics WHERE id = $1 AND curriculum_version_id = $2`,
        [topicId, versionId]
      );
      if (topicCheck.rows.length === 0) {
        return { success: false, error: 'Topic does not belong to this curriculum version.' };
      }
    }

    let res;
    if (payload.id) {
      res = await pool.query(
        `UPDATE learning_outcomes
         SET topic_id = COALESCE($1, topic_id),
             code = $2,
             description = $3,
             cognitive_level = $4,
             sequence = $5,
             updated_at = NOW()
         WHERE id = $6 AND curriculum_version_id = $7
         RETURNING *`,
        [
          topicId || null,
          payload.code?.trim() || null,
          payload.description.trim(),
          cognitiveLevel,
          payload.sequence,
          payload.id,
          versionId,
        ]
      );
      if (res.rows.length === 0) {
        return { success: false, error: 'Learning outcome not found in this curriculum version.' };
      }
    } else {
      res = await pool.query(
        `INSERT INTO learning_outcomes (curriculum_version_id, topic_id, code, description, cognitive_level, sequence)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING *`,
        [
          versionId,
          topicId || null,
          payload.code?.trim() || null,
          payload.description.trim(),
          cognitiveLevel,
          payload.sequence,
        ]
      );
    }

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true, outcome: res.rows[0] };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: deleteLearningOutcome
// ─────────────────────────────────────────────────────────────

export async function deleteLearningOutcome(
  tenantSlug: string,
  outcomeId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.version.create',
      requestedTenantSlug: tenantSlug,
    });

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    const check = await pool.query(
      `SELECT lo.id, lo.curriculum_version_id, cv.status
       FROM learning_outcomes lo
       JOIN curriculum_versions cv ON cv.id = lo.curriculum_version_id
       WHERE lo.id = $1 AND cv.tenant_id = $2`,
      [outcomeId, tenantId]
    );
    if (check.rows.length === 0) {
      return { success: false, error: 'Learning outcome not found or access denied.' };
    }

    const { status, curriculum_version_id: versionId } = check.rows[0];
    if (status === 'published' || status === 'archived') {
      return {
        success: false,
        error: `Cannot delete learning outcomes from a ${status} curriculum version.`,
      };
    }

    await pool.query(
      `DELETE FROM learning_outcomes WHERE id = $1 AND curriculum_version_id = $2`,
      [outcomeId, versionId]
    );

    revalidateCurriculumPaths(tenantSlug, versionId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getCurriculumCoverage
// ─────────────────────────────────────────────────────────────

export async function getCurriculumCoverage(
  tenantSlug: string,
  offeringId: string
): Promise<{ success: boolean; data?: CoverageStats; error?: string }> {
  try {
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
    if (!authorization.ok) {
      return { success: false, error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subject_offerings', id: offeringId, label: 'Subject offering' },
    ]);

    const res = await pool.query(
      `SELECT
          COUNT(DISTINCT t.id) AS total_topics,
          COUNT(DISTINCT CASE WHEN cl.status = 'planned' THEN t.id END) AS planned,
          COUNT(DISTINCT CASE WHEN cl.status = 'started' THEN t.id END) AS started,
          COUNT(DISTINCT CASE WHEN cl.status = 'completed' THEN t.id END) AS completed,
          COUNT(DISTINCT CASE WHEN cl.status = 'deferred' THEN t.id END) AS deferred,
          COUNT(DISTINCT CASE WHEN cl.status = 'skipped' THEN t.id END) AS skipped
        FROM subject_offerings so
        JOIN curriculum_versions cv ON cv.id = so.curriculum_version_id AND cv.tenant_id = so.tenant_id
        JOIN curriculum_topics t ON t.curriculum_version_id = cv.id
        LEFT JOIN curriculum_coverage_log cl ON cl.offering_id = so.id AND cl.topic_id = t.id
        WHERE so.id = $1 AND so.tenant_id = $2`,
      [offeringId, tenantId]
    );

    const row = res.rows[0];
    const total = parseInt(row.total_topics, 10) || 0;
    const completed = parseInt(row.completed, 10) || 0;

    return {
      success: true,
      data: {
        total_topics: total,
        planned: parseInt(row.planned, 10) || 0,
        started: parseInt(row.started, 10) || 0,
        completed,
        deferred: parseInt(row.deferred, 10) || 0,
        skipped: parseInt(row.skipped, 10) || 0,
        coverage_percent: total > 0 ? Math.round((completed / total) * 100) : 0,
      },
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: logTopicProgress
// ─────────────────────────────────────────────────────────────

export async function logTopicProgress(
  tenantSlug: string,
  offeringId: string,
  topicId: string,
  status: string,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'curriculum.coverage.log',
      requestedTenantSlug: tenantSlug,
      resolveResource: { type: 'subject_offering', id: offeringId },
    });

    const tenantId = authorization.target.tenantId;
    const actorId = authorization.user.id;

    if (!VALID_PROGRESS_STATUSES.has(status)) {
      return { success: false, error: 'Invalid topic progress status.' };
    }

    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'subject_offerings', id: offeringId, label: 'Subject offering' },
    ]);

    const topicCheck = await pool.query(
      `SELECT ct.id FROM curriculum_topics ct
       JOIN curriculum_versions cv ON cv.id = ct.curriculum_version_id
       WHERE ct.id = $1 AND cv.tenant_id = $2`,
      [topicId, tenantId]
    );
    if (topicCheck.rows.length === 0) {
      return { success: false, error: 'Topic does not belong to the authorized school.' };
    }

    await pool.query(
      `INSERT INTO curriculum_coverage_log (offering_id, topic_id, status, logged_by, logged_at, notes)
       VALUES ($1, $2, $3::topic_progress, $4, NOW(), $5)
       ON CONFLICT (offering_id, topic_id) DO UPDATE
         SET status = EXCLUDED.status,
             logged_by = EXCLUDED.logged_by,
             logged_at = EXCLUDED.logged_at,
             notes = EXCLUDED.notes`,
      [offeringId, topicId, status, actorId, notes || null]
    );

    revalidateCurriculumPaths(tenantSlug);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export interface CurriculumOfferingOption {
  id: string;
  label: string;
  duration_minutes: number;
  is_direct_link: boolean;
}

export async function getCurriculumVersionOfferings(
  tenantSlug: string,
  versionId: string
): Promise<{ success: boolean; data: CurriculumOfferingOption[]; error?: string }> {
  try {
    let authorization = await authorizeServerAction({
      permission: 'curriculum.lesson_plan.generate',
      requestedTenantSlug: tenantSlug,
    });
    if (!authorization.ok) {
      authorization = await authorizeServerAction({
        permission: 'curriculum.version.create',
        requestedTenantSlug: tenantSlug,
      });
    }
    if (!authorization.ok) {
      authorization = await authorizeServerAction({
        permission: 'curriculum.version.review',
        requestedTenantSlug: tenantSlug,
      });
    }
    if (!authorization.ok) {
      return { success: false, data: [], error: authorization.error };
    }

    const tenantId = authorization.target.tenantId;
    const pool = getPgPool();
    if (!pool) return { success: false, data: [], error: 'Database unavailable.' };

    await assertTenantOwnedRecords(pool, tenantId, [
      { table: 'curriculum_versions', id: versionId, label: 'Curriculum version' },
    ]);

    const cvRes = await pool.query(
      `SELECT subject_id, academic_year_id FROM curriculum_versions WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [versionId, tenantId]
    );
    if (cvRes.rows.length === 0) {
      return { success: false, data: [], error: 'Curriculum version not found.' };
    }

    const { subject_id: subjectId, academic_year_id: academicYearId } = cvRes.rows[0];
    const offRes = await pool.query(
      `SELECT
         so.id,
         COALESCE(cl.name, 'Class') AS class_name,
         COALESCE(sec.name, '') AS section_name,
         COALESCE(NULLIF(TRIM(te.first_name || ' ' || te.last_name), ''), 'Unassigned') AS teacher_name,
         COALESCE(so.duration_minutes, 40) AS duration_minutes,
         (so.curriculum_version_id = $1) AS is_direct_link
       FROM subject_offerings so
       LEFT JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
       LEFT JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = so.tenant_id
       LEFT JOIN teachers te ON te.id = so.teacher_id AND te.tenant_id = so.tenant_id
       WHERE so.tenant_id = $2
         AND so.status = 'active'
         AND (
           so.curriculum_version_id = $1
           OR (so.curriculum_version_id IS NULL AND so.subject_id = $3 AND so.academic_year_id = $4)
         )
       ORDER BY (so.curriculum_version_id = $1) DESC, cl.sort_order NULLS LAST, sec.name ASC`,
      [versionId, tenantId, subjectId, academicYearId]
    );

    const data: CurriculumOfferingOption[] = offRes.rows.map((r: any) => {
      const classLabel = r.section_name ? `${r.class_name} - ${r.section_name}` : r.class_name;
      return {
        id: r.id,
        label: `${classLabel} (${r.teacher_name})`,
        duration_minutes: Number(r.duration_minutes) || 40,
        is_direct_link: Boolean(r.is_direct_link),
      };
    });

    return { success: true, data };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}
