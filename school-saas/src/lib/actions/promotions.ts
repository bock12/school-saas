'use server';

import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { loadStudentMetricsBatch } from '@/lib/lifecycle/student-metrics';
import {
  buildPromotionEventReason,
  parsePromotionEventReason,
  validatePromotionDecisionOverride,
  type PromotionDecisionAction,
  type PromotionOutcome,
  type PromotionStudentMetrics,
} from '@/lib/promotions/evaluator';
import type { LifecyclePolicyRecord } from '@/lib/actions/graduation';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AcademicYearOption {
  id: string;
  name: string;
  is_current: boolean;
}

export interface ClassOption {
  id: string;
  name: string;
  sort_order: number;
}

export interface SectionOption {
  id: string;
  class_id: string;
  name: string;
}

export interface PromotionCandidateRow {
  studentId: string;
  admissionNumber: string | null;
  fullName: string;
  classId: string;
  className: string;
  sectionId: string;
  sectionName: string;
  lifecycleStatus: string;
  metrics: PromotionStudentMetrics;
}

export interface PromotionRunSummary {
  runId: string;
  executedAt: string;
  actorName: string | null;
  sourceClass: string;
  targetClass: string;
  targetYear: string;
  total: number;
  promoted: number;
  repeated: number;
  deferred: number;
}

export interface PromotionWorkspaceData {
  academicYears: AcademicYearOption[];
  classes: ClassOption[];
  sections: SectionOption[];
  policies: LifecyclePolicyRecord[];
  candidates: PromotionCandidateRow[];
  runs: PromotionRunSummary[];
  permissions: {
    canManage: boolean;
    canManagePolicies: boolean;
  };
  migrationNotice: string | null;
}

export async function getPromotionWorkspace(
  tenantSlug: string,
  filter?: {
    sourceYearId?: string;
    sourceClassId?: string;
    sourceSectionId?: string;
  },
): Promise<{ success: boolean; data: PromotionWorkspaceData; error?: string }> {
  const emptyData: PromotionWorkspaceData = {
    academicYears: [],
    classes: [],
    sections: [],
    policies: [],
    candidates: [],
    runs: [],
    permissions: { canManage: false, canManagePolicies: false },
    migrationNotice: null,
  };

  const authorization = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: emptyData, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: emptyData, error: 'School not found.' };
  }

  const [manageAuth, policyAuth] = await Promise.all([
    authorizeServerAction({
      permission: 'students.records.manage',
      requestedTenantSlug: tenantSlug,
    }),
    authorizeServerAction({
      permission: 'graduation.policies.manage',
      requestedTenantSlug: tenantSlug,
    }),
  ]);

  const permissions = {
    canManage: manageAuth.ok,
    canManagePolicies: policyAuth.ok,
  };

  try {
    const pool = getPgPool();
    if (!pool) {
      return {
        success: false,
        data: { ...emptyData, permissions },
        error: 'Database connection is unavailable right now.',
      };
    }

    const [yearsRes, classesRes, sectionsRes] = await Promise.all([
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
      pool.query(
        `SELECT id, class_id, name
           FROM public.sections
          WHERE tenant_id = $1
          ORDER BY name ASC`,
        [tenantId],
      ),
    ]);

    let migrationNotice: string | null = null;
    let policies: LifecyclePolicyRecord[] = [];
    try {
      const policiesRes = await pool.query(
        `SELECT * FROM public.lifecycle_policies
          WHERE tenant_id = $1 AND policy_type = 'promotion' AND is_active = true
          ORDER BY name ASC, version DESC`,
        [tenantId],
      );
      policies = policiesRes.rows as LifecyclePolicyRecord[];
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (/relation .*lifecycle_policies.* does not exist/i.test(msg)) {
        migrationNotice =
          'Migration 055 has not been applied yet. Promotion policies and run audit logs require running npm run migrate.';
      }
    }

    const academicYears = yearsRes.rows as AcademicYearOption[];
    const classes = classesRes.rows as ClassOption[];
    const sections = sectionsRes.rows as SectionOption[];

    const selectedYearId =
      filter?.sourceYearId && UUID_PATTERN.test(filter.sourceYearId)
        ? filter.sourceYearId
        : academicYears.find((y) => y.is_current)?.id || academicYears[0]?.id || null;

    const selectedClassId =
      filter?.sourceClassId && UUID_PATTERN.test(filter.sourceClassId)
        ? filter.sourceClassId
        : classes[0]?.id || null;

    const selectedSectionId =
      filter?.sourceSectionId && UUID_PATTERN.test(filter.sourceSectionId)
        ? filter.sourceSectionId
        : null;

    let candidates: PromotionCandidateRow[] = [];
    if (selectedYearId && selectedClassId) {
      const params: unknown[] = [tenantId, selectedYearId, selectedClassId];
      let enrollmentQuery = `
        SELECT s.id AS student_id,
               s.admission_number,
               s.first_name,
               s.last_name,
               COALESCE(p.full_name, TRIM(s.first_name || ' ' || s.last_name)) AS full_name,
               COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS lifecycle_status,
               c.id AS class_id,
               c.name AS class_name,
               sec.id AS section_id,
               sec.name AS section_name
          FROM public.class_enrollments ce
          JOIN public.students s ON s.id = ce.student_id AND s.tenant_id = ce.tenant_id
          LEFT JOIN public.profiles p ON p.id = s.profile_id
          JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
          JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
         WHERE ce.tenant_id = $1
           AND ce.academic_year_id = $2
           AND c.id = $3
           AND COALESCE(ce.is_current, true) = true
           AND COALESCE(s.lifecycle_status::text, 'active') IN ('active', 'repeating', 'deferred', 'suspended')`;

      if (selectedSectionId) {
        enrollmentQuery += ' AND sec.id = $4';
        params.push(selectedSectionId);
      }

      enrollmentQuery += ' ORDER BY sec.name ASC, s.last_name ASC, s.first_name ASC';

      let enrollRows: Array<Record<string, unknown>> = [];
      try {
        const enrollRes = await pool.query(enrollmentQuery, params);
        enrollRows = enrollRes.rows;
      } catch {
        // Fallback when migration 055 columns (lifecycle_status / is_current) are not yet applied.
        const fallbackParams: unknown[] = [tenantId, selectedYearId, selectedClassId];
        let fallbackQuery = `
          SELECT s.id AS student_id,
                 s.admission_number,
                 s.first_name,
                 s.last_name,
                 COALESCE(p.full_name, TRIM(s.first_name || ' ' || s.last_name)) AS full_name,
                 CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END AS lifecycle_status,
                 c.id AS class_id,
                 c.name AS class_name,
                 sec.id AS section_id,
                 sec.name AS section_name
            FROM public.class_enrollments ce
            JOIN public.students s ON s.id = ce.student_id AND s.tenant_id = ce.tenant_id
            LEFT JOIN public.profiles p ON p.id = s.profile_id
            JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
            JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
           WHERE ce.tenant_id = $1
             AND ce.academic_year_id = $2
             AND c.id = $3
             AND s.is_active = true`;
        if (selectedSectionId) {
          fallbackQuery += ' AND sec.id = $4';
          fallbackParams.push(selectedSectionId);
        }
        fallbackQuery += ' ORDER BY sec.name ASC, s.last_name ASC, s.first_name ASC';
        const fallbackRes = await pool.query(fallbackQuery, fallbackParams);
        enrollRows = fallbackRes.rows;
        migrationNotice =
          migrationNotice ||
          'Migration 055 has not been applied yet. Read-only class roster loaded without lifecycle history columns.';
      }

      if (enrollRows.length > 0) {
        const studentIds = enrollRows.map((r) => String(r.student_id));
        const admMap = new Map<string, string | null>();
        const lifecycleMap = new Map<string, string>();
        for (const r of enrollRows) {
          const sid = String(r.student_id);
          admMap.set(sid, r.admission_number ? String(r.admission_number) : null);
          lifecycleMap.set(sid, String(r.lifecycle_status || 'active'));
        }

        const className = classes.find((c) => c.id === selectedClassId)?.name || null;
        const metricsMap = await loadStudentMetricsBatch(pool, {
          tenantId,
          studentIds,
          admissionNumbersByStudentId: admMap,
          lifecycleByStudentId: lifecycleMap,
          academicYearId: selectedYearId,
          className,
        });

        candidates = enrollRows.map((r) => {
          const sid = String(r.student_id);
          return {
            studentId: sid,
            admissionNumber: r.admission_number ? String(r.admission_number) : null,
            fullName: String(r.full_name || `${r.first_name} ${r.last_name}`).trim(),
            classId: String(r.class_id),
            className: String(r.class_name),
            sectionId: String(r.section_id),
            sectionName: String(r.section_name),
            lifecycleStatus: String(r.lifecycle_status || 'active'),
            metrics: metricsMap.get(sid)!,
          };
        });
      }
    }

    // Load persisted promotion run history from student_lifecycle_events
    let runs: PromotionRunSummary[] = [];
    try {
      const runsRes = await pool.query(
        `SELECT sle.source_id,
                sle.event_type,
                sle.reason,
                sle.occurred_at,
                p.full_name AS actor_name
           FROM public.student_lifecycle_events sle
           LEFT JOIN public.profiles p ON p.id = sle.actor_id
          WHERE sle.tenant_id = $1
            AND sle.source_entity = 'promotion_run'
            AND sle.source_id IS NOT NULL
          ORDER BY sle.occurred_at DESC
          LIMIT 500`,
        [tenantId],
      );

      const grouped = new Map<string, PromotionRunSummary>();
      for (const row of runsRes.rows) {
        const runId = String(row.source_id);
        const parsed = parsePromotionEventReason(row.reason ? String(row.reason) : null);
        let summary = grouped.get(runId);
        if (!summary) {
          summary = {
            runId,
            executedAt: String(row.occurred_at),
            actorName: row.actor_name ? String(row.actor_name) : null,
            sourceClass: parsed.sourceClass,
            targetClass: parsed.targetClass,
            targetYear: parsed.targetYear,
            total: 0,
            promoted: 0,
            repeated: 0,
            deferred: 0,
          };
          grouped.set(runId, summary);
        }
        summary.total += 1;
        if (row.event_type === 'student_promoted') summary.promoted += 1;
        else if (row.event_type === 'student_repeated') summary.repeated += 1;
        else if (row.event_type === 'student_deferred') summary.deferred += 1;
      }

      runs = [...grouped.values()].slice(0, 30);
    } catch {
      // Missing student_lifecycle_events before migration 055 leaves runs empty.
    }

    return {
      success: true,
      data: {
        academicYears,
        classes,
        sections,
        policies,
        candidates,
        runs,
        permissions,
        migrationNotice,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      data: { ...emptyData, permissions },
      error: err instanceof Error ? err.message : 'Failed to load promotion workspace.',
    };
  }
}

export interface ExecutePromotionInput {
  sourceYearId: string;
  sourceClassId: string;
  targetYearId: string;
  targetClassId: string;
  targetSectionId?: string | null;
  repeatSectionId?: string | null;
  decisions: Array<{
    studentId: string;
    currentSectionId: string;
    automatedOutcome: PromotionOutcome;
    finalAction: PromotionDecisionAction;
    overrideReason?: string | null;
  }>;
}

export async function executePromotionRun(
  tenantSlug: string,
  payload: ExecutePromotionInput,
): Promise<{
  success: boolean;
  runId?: string;
  summary?: { promoted: number; repeated: number; deferred: number };
  error?: string;
}> {
  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;
  const actorId = authorization.authContext.actorId;

  if (
    !UUID_PATTERN.test(payload.sourceYearId) ||
    !UUID_PATTERN.test(payload.sourceClassId) ||
    !UUID_PATTERN.test(payload.targetYearId) ||
    !UUID_PATTERN.test(payload.targetClassId)
  ) {
    return { success: false, error: 'Please select valid source and target academic years and classes.' };
  }

  if (!Array.isArray(payload.decisions) || payload.decisions.length === 0) {
    return { success: false, error: 'Select at least one student to execute a promotion run.' };
  }

  const hasPromote = payload.decisions.some((d) => d.finalAction === 'promote');
  if (hasPromote && payload.sourceYearId === payload.targetYearId && payload.sourceClassId === payload.targetClassId) {
    return {
      success: false,
      error: 'Promoted students must move to a different target class or academic year.',
    };
  }

  for (const decision of payload.decisions) {
    if (!UUID_PATTERN.test(decision.studentId) || !UUID_PATTERN.test(decision.currentSectionId)) {
      return { success: false, error: 'One or more student or section identifiers are invalid.' };
    }
    const overrideCheck = validatePromotionDecisionOverride({
      automatedOutcome: decision.automatedOutcome,
      finalAction: decision.finalAction,
      overrideReason: decision.overrideReason,
    });
    if (!overrideCheck.ok) {
      return { success: false, error: overrideCheck.error };
    }
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database connection is unavailable right now.' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const [sourceYearRes, targetYearRes, sourceClassRes, targetClassRes] = await Promise.all([
      client.query('SELECT id, name FROM public.academic_years WHERE id = $1 AND tenant_id = $2 LIMIT 1', [
        payload.sourceYearId,
        tenantId,
      ]),
      client.query('SELECT id, name FROM public.academic_years WHERE id = $1 AND tenant_id = $2 LIMIT 1', [
        payload.targetYearId,
        tenantId,
      ]),
      client.query('SELECT id, name FROM public.classes WHERE id = $1 AND tenant_id = $2 LIMIT 1', [
        payload.sourceClassId,
        tenantId,
      ]),
      client.query('SELECT id, name FROM public.classes WHERE id = $1 AND tenant_id = $2 LIMIT 1', [
        payload.targetClassId,
        tenantId,
      ]),
    ]);

    if (
      sourceYearRes.rows.length === 0 ||
      targetYearRes.rows.length === 0 ||
      sourceClassRes.rows.length === 0 ||
      targetClassRes.rows.length === 0
    ) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Selected academic year or class does not belong to this school.' };
    }

    const sourceClassName = String(sourceClassRes.rows[0].name);
    const targetClassName = String(targetClassRes.rows[0].name);
    const targetYearName = String(targetYearRes.rows[0].name);

    // Resolve target section for promotions (explicitly chosen or first section in target class)
    let resolvedTargetSectionId: string | null = null;
    if (hasPromote) {
      if (payload.targetSectionId && UUID_PATTERN.test(payload.targetSectionId)) {
        const secRes = await client.query(
          'SELECT id FROM public.sections WHERE id = $1 AND class_id = $2 AND tenant_id = $3 LIMIT 1',
          [payload.targetSectionId, payload.targetClassId, tenantId],
        );
        if (secRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return { success: false, error: 'Target section does not belong to the selected target class.' };
        }
        resolvedTargetSectionId = String(secRes.rows[0].id);
      } else {
        const secRes = await client.query(
          'SELECT id FROM public.sections WHERE class_id = $1 AND tenant_id = $2 ORDER BY name ASC LIMIT 1',
          [payload.targetClassId, tenantId],
        );
        if (secRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return {
            success: false,
            error: `Target class "${targetClassName}" has no sections yet. Create a section first before promoting students.`,
          };
        }
        resolvedTargetSectionId = String(secRes.rows[0].id);
      }
    }

    // Optional explicit repeat section check
    let explicitRepeatSectionId: string | null = null;
    if (payload.repeatSectionId && UUID_PATTERN.test(payload.repeatSectionId)) {
      const repSec = await client.query(
        'SELECT id FROM public.sections WHERE id = $1 AND class_id = $2 AND tenant_id = $3 LIMIT 1',
        [payload.repeatSectionId, payload.sourceClassId, tenantId],
      );
      if (repSec.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'Repeat section does not belong to the source class.' };
      }
      explicitRepeatSectionId = String(repSec.rows[0].id);
    }

    const runId = crypto.randomUUID();
    let promoted = 0;
    let repeated = 0;
    let deferred = 0;

    for (const decision of payload.decisions) {
      const studentRes = await client.query(
        `SELECT id, lifecycle_status
           FROM public.students
          WHERE id = $1 AND tenant_id = $2
          FOR UPDATE`,
        [decision.studentId, tenantId],
      );
      if (studentRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, error: 'One of the selected students does not belong to this school.' };
      }

      const prevLifecycle = String(studentRes.rows[0].lifecycle_status || 'active');
      const nextLifecycle =
        decision.finalAction === 'promote'
          ? 'active'
          : decision.finalAction === 'repeat'
            ? 'repeating'
            : 'deferred';

      const enrollmentOutcome =
        decision.finalAction === 'promote'
          ? 'promoted'
          : decision.finalAction === 'repeat'
            ? 'repeated'
            : 'deferred';

      // Close out current enrollment for the source academic year without deleting history
      await client.query(
        `UPDATE public.class_enrollments
            SET is_current = false,
                enrollment_outcome = $4
          WHERE tenant_id = $1
            AND student_id = $2
            AND academic_year_id = $3
            AND COALESCE(is_current, true) = true`,
        [tenantId, decision.studentId, payload.sourceYearId, enrollmentOutcome],
      );

      if (decision.finalAction === 'promote' && resolvedTargetSectionId) {
        // Ensure no other enrollment in target year stays marked current
        if (payload.targetYearId !== payload.sourceYearId) {
          await client.query(
            `UPDATE public.class_enrollments
                SET is_current = false
              WHERE tenant_id = $1
                AND student_id = $2
                AND academic_year_id = $3
                AND section_id <> $4
                AND COALESCE(is_current, true) = true`,
            [tenantId, decision.studentId, payload.targetYearId, resolvedTargetSectionId],
          );
        }
        await client.query(
          `INSERT INTO public.class_enrollments (
             tenant_id, student_id, section_id, academic_year_id, is_current, enrollment_outcome
           ) VALUES ($1, $2, $3, $4, true, NULL)
           ON CONFLICT (student_id, section_id, academic_year_id)
           DO UPDATE SET is_current = true, enrollment_outcome = NULL`,
          [tenantId, decision.studentId, resolvedTargetSectionId, payload.targetYearId],
        );
        promoted += 1;
      } else if (decision.finalAction === 'repeat') {
        const repeatSecId = explicitRepeatSectionId || decision.currentSectionId;
        if (payload.targetYearId !== payload.sourceYearId) {
          await client.query(
            `UPDATE public.class_enrollments
                SET is_current = false
              WHERE tenant_id = $1
                AND student_id = $2
                AND academic_year_id = $3
                AND section_id <> $4
                AND COALESCE(is_current, true) = true`,
            [tenantId, decision.studentId, payload.targetYearId, repeatSecId],
          );
          await client.query(
            `INSERT INTO public.class_enrollments (
               tenant_id, student_id, section_id, academic_year_id, is_current, enrollment_outcome
             ) VALUES ($1, $2, $3, $4, true, 'repeating_in_progress')
             ON CONFLICT (student_id, section_id, academic_year_id)
             DO UPDATE SET is_current = true, enrollment_outcome = 'repeating_in_progress'`,
            [tenantId, decision.studentId, repeatSecId, payload.targetYearId],
          );
        }
        repeated += 1;
      } else {
        deferred += 1;
      }

      await client.query(
        `UPDATE public.students
            SET lifecycle_status = $3,
                lifecycle_updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [decision.studentId, tenantId, nextLifecycle],
      );

      const eventType =
        decision.finalAction === 'promote'
          ? 'student_promoted'
          : decision.finalAction === 'repeat'
            ? 'student_repeated'
            : 'student_deferred';

      const reasonText = buildPromotionEventReason({
        sourceClass: sourceClassName,
        targetClass: decision.finalAction === 'promote' ? targetClassName : sourceClassName,
        targetYear: targetYearName,
        automatedOutcome: decision.automatedOutcome,
        finalAction: decision.finalAction,
        overrideReason: decision.overrideReason,
      });

      await client.query(
        `INSERT INTO public.student_lifecycle_events (
           tenant_id, student_id, from_status, to_status, event_type,
           source_entity, source_id, reason, actor_id
         ) VALUES ($1, $2, $3, $4, $5, 'promotion_run', $6, $7, $8)`,
        [
          tenantId,
          decision.studentId,
          prevLifecycle,
          nextLifecycle,
          eventType,
          runId,
          reasonText,
          actorId,
        ],
      );
    }

    await client.query('COMMIT');
    revalidatePath(`/${tenantSlug}/admin/students/promotions`);
    revalidatePath(`/${tenantSlug}/admin/students`);
    return {
      success: true,
      runId,
      summary: { promoted, repeated, deferred },
    };
  } catch (err: unknown) {
    await client.query('ROLLBACK');
    const msg = err instanceof Error ? err.message : 'Promotion execution failed.';
    if (/relation .*student_lifecycle_events.* does not exist|column .*lifecycle_status/i.test(msg)) {
      return {
        success: false,
        error: 'Please apply migration 055 (npm run migrate) before executing live promotion runs.',
      };
    }
    return { success: false, error: msg };
  } finally {
    client.release();
  }
}
