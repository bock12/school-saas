'use server';

import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { evaluateAuthorization } from '@/lib/auth/authorization-engine';
import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import {
  canTransitionDisciplineStatus,
  computeConductStanding,
  DEFAULT_DISCIPLINE_CATEGORIES,
  DISCIPLINE_NOTE_TYPES,
  DISCIPLINE_RECORD_TYPES,
  DISCIPLINE_SEVERITIES,
  POSITIVE_RECORD_TYPES,
  requiresFormalSanctionManage,
  resolveStudentLifecycleForSanction,
  validateIncidentPayload,
  type DisciplineNoteType,
  type DisciplineRecordType,
  type DisciplineSanctionType,
  type DisciplineSeverity,
  type DisciplineStatus,
  type StudentConductStanding,
} from '@/lib/discipline/engine';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DisciplineCategoryItem {
  id: string;
  name: string;
  record_type: DisciplineRecordType;
  default_severity: DisciplineSeverity;
  default_points: number;
  requires_parent_notice: boolean;
  is_active: boolean;
}

export interface DisciplineCaseNoteItem {
  id: string;
  incident_id: string;
  note_type: DisciplineNoteType;
  body: string;
  is_confidential: boolean;
  created_by_name: string | null;
  created_at: string;
}

export interface DisciplineIncidentItem {
  id: string;
  case_number: string;
  student_id: string;
  student_name: string;
  admission_number: string | null;
  class_label: string | null;
  student_lifecycle_status: string;
  academic_year_id: string | null;
  academic_year_name: string | null;
  category_id: string | null;
  category_name: string | null;
  record_type: DisciplineRecordType;
  severity: DisciplineSeverity;
  title: string;
  description: string;
  incident_date: string;
  location: string | null;
  witnesses: string | null;
  merit_points: number;
  demerit_points: number;
  action_taken: string | null;
  sanction_type: DisciplineSanctionType;
  suspension_start: string | null;
  suspension_end: string | null;
  status: DisciplineStatus;
  is_confidential: boolean;
  release_to_guardian: boolean;
  guardian_notified_at: string | null;
  guardian_acknowledged_at: string | null;
  appeal_notes: string | null;
  resolution_notes: string | null;
  resolved_at: string | null;
  resolved_by_name: string | null;
  reported_by: string | null;
  reported_by_name: string | null;
  created_at: string;
  notes: DisciplineCaseNoteItem[];
}

export interface DisciplineStudentOption {
  id: string;
  full_name: string;
  admission_number: string | null;
  class_label: string | null;
  lifecycle_status: string;
  guardian_name: string | null;
  guardian_phone: string | null;
  standing: StudentConductStanding;
}

export interface DisciplineAcademicYearOption {
  id: string;
  name: string;
  is_current: boolean;
}

export interface DisciplineWorkspaceData {
  academicYears: DisciplineAcademicYearOption[];
  selectedAcademicYearId: string;
  categories: DisciplineCategoryItem[];
  incidents: DisciplineIncidentItem[];
  students: DisciplineStudentOption[];
  permissions: {
    canLogWelfare: boolean;
    canManageSanctions: boolean;
  };
  migrationNotice: string | null;
}

export interface StudentDisciplineSummaryData {
  incidents: DisciplineIncidentItem[];
  standing: StudentConductStanding;
  canLogWelfare: boolean;
  canManageSanctions: boolean;
  migrationNotice: string | null;
}

export interface TeacherBehaviourWorkspaceData {
  incidents: DisciplineIncidentItem[];
  categories: DisciplineCategoryItem[];
  students: Array<{
    id: string;
    full_name: string;
    admission_number: string | null;
    class_label: string | null;
  }>;
  canLogWelfare: boolean;
  canManageSanctions: boolean;
  migrationNotice: string | null;
}

export interface PortalConductStudentView {
  student_id: string;
  student_name: string;
  admission_number: string | null;
  class_label: string | null;
  lifecycle_status: string;
  standing: StudentConductStanding;
  records: Array<{
    id: string;
    case_number: string;
    record_type: DisciplineRecordType;
    severity: DisciplineSeverity;
    title: string;
    description: string;
    category_name: string | null;
    incident_date: string;
    merit_points: number;
    demerit_points: number;
    action_taken: string | null;
    sanction_type: DisciplineSanctionType;
    suspension_start: string | null;
    suspension_end: string | null;
    status: DisciplineStatus;
    reported_by_name: string | null;
    guardian_acknowledged_at: string | null;
  }>;
}

function generateCaseNumber(incidentDate: string): string {
  const year = incidentDate.slice(0, 4) || String(new Date().getUTCFullYear());
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `DSC-${year}-${code}`;
}

function revalidateDisciplinePaths(tenantSlug: string, studentId?: string): void {
  revalidatePath(`/${tenantSlug}/admin/students/discipline`);
  revalidatePath(`/${tenantSlug}/admin/welfare`);
  revalidatePath(`/${tenantSlug}/teacher`);
  revalidatePath(`/${tenantSlug}/student`);
  revalidatePath(`/${tenantSlug}/parent`);
  if (studentId) {
    revalidatePath(`/${tenantSlug}/admin/students/${studentId}`);
  }
}

async function appendDisciplineLifecycleEventSafe(
  client: { query: (sql: string, params?: unknown[]) => Promise<unknown> },
  input: {
    tenantId: string;
    studentId: string;
    fromStatus: string;
    toStatus: 'suspended' | 'expelled' | 'active';
    eventType: string;
    sourceId: string;
    reason: string;
    actorId: string | null;
  },
): Promise<void> {
  try {
    await client.query('SAVEPOINT sp_disc_lifecycle');
    await client.query(
      `INSERT INTO public.student_lifecycle_events (
         tenant_id, student_id, from_status, to_status,
         event_type, source_entity, source_id, reason, actor_id
       ) VALUES ($1, $2, $3::public.student_lifecycle_status, $4::public.student_lifecycle_status, $5, 'discipline_incidents', $6, $7, $8)`,
      [
        input.tenantId,
        input.studentId,
        input.fromStatus,
        input.toStatus,
        input.eventType,
        input.sourceId,
        input.reason.slice(0, 400),
        input.actorId,
      ],
    );
    await client.query('RELEASE SAVEPOINT sp_disc_lifecycle');
  } catch {
    await client.query('ROLLBACK TO SAVEPOINT sp_disc_lifecycle').catch(() => {});
  }
}

async function emitDisciplineNotificationSafe(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> },
  input: {
    tenantId: string;
    studentId: string;
    actorId: string | null;
    title: string;
    body: string;
    priority: 'normal' | 'high' | 'urgent';
    deepLink: string;
    metadata: Record<string, unknown>;
  },
): Promise<number> {
  try {
    await client.query('SAVEPOINT sp_disc_notify');
    const recipientIds = new Set<string>();

    const stuRes = await client.query(
      `SELECT profile_id FROM public.students WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [input.studentId, input.tenantId],
    );
    const stuProfileId = stuRes.rows[0]?.profile_id as string | null | undefined;
    if (stuProfileId) recipientIds.add(stuProfileId);

    const parRes = await client.query(
      `SELECT DISTINCT pa.profile_id
         FROM public.student_parents sp
         JOIN public.parents pa ON pa.id = sp.parent_id AND pa.tenant_id = sp.tenant_id
        WHERE sp.tenant_id = $1
          AND sp.student_id = $2
          AND COALESCE(pa.is_active, true) = true
          AND pa.profile_id IS NOT NULL`,
      [input.tenantId, input.studentId],
    );
    for (const row of parRes.rows) {
      if (row.profile_id) recipientIds.add(String(row.profile_id));
    }

    if (recipientIds.size === 0) {
      await client.query('RELEASE SAVEPOINT sp_disc_notify');
      return 0;
    }

    const notifRes = await client.query(
      `INSERT INTO public.notifications (
         tenant_id, title, body, notification_type, priority, audience_type,
         deep_link, created_by, sent_at, status, is_mandatory, metadata
       ) VALUES ($1, $2, $3, 'discipline_notice', $4, 'custom', $5, $6, NOW(), 'sent', false, $7::jsonb)
       RETURNING id`,
      [
        input.tenantId,
        input.title.trim().slice(0, 180),
        input.body.trim().slice(0, 1200),
        input.priority,
        input.deepLink,
        input.actorId,
        JSON.stringify(input.metadata),
      ],
    );

    const notificationId = notifRes.rows[0]?.id as string | undefined;
    if (notificationId) {
      for (const userId of recipientIds) {
        await client.query(
          `INSERT INTO public.notification_recipients (notification_id, user_id, status)
           VALUES ($1, $2, 'unread')
           ON CONFLICT (notification_id, user_id) DO NOTHING`,
          [notificationId, userId],
        );
      }
    }
    await client.query('RELEASE SAVEPOINT sp_disc_notify');
    return recipientIds.size;
  } catch {
    await client.query('ROLLBACK TO SAVEPOINT sp_disc_notify').catch(() => {});
    return 0;
  }
}

function mapIncidentRow(
  row: Record<string, unknown>,
  notesByIncident: Map<string, DisciplineCaseNoteItem[]>,
): DisciplineIncidentItem {
  const id = String(row.id);
  return {
    id,
    case_number: String(row.case_number),
    student_id: String(row.student_id),
    student_name: String(row.student_name || 'Student'),
    admission_number: row.admission_number ? String(row.admission_number) : null,
    class_label: row.class_label ? String(row.class_label) : null,
    student_lifecycle_status: String(row.student_lifecycle_status || 'active'),
    academic_year_id: row.academic_year_id ? String(row.academic_year_id) : null,
    academic_year_name: row.academic_year_name ? String(row.academic_year_name) : null,
    category_id: row.category_id ? String(row.category_id) : null,
    category_name: row.category_name ? String(row.category_name) : null,
    record_type: String(row.record_type) as DisciplineRecordType,
    severity: String(row.severity) as DisciplineSeverity,
    title: String(row.title),
    description: String(row.description),
    incident_date: String(row.incident_date),
    location: row.location ? String(row.location) : null,
    witnesses: row.witnesses ? String(row.witnesses) : null,
    merit_points: Number(row.merit_points || 0),
    demerit_points: Number(row.demerit_points || 0),
    action_taken: row.action_taken ? String(row.action_taken) : null,
    sanction_type: String(row.sanction_type || 'none') as DisciplineSanctionType,
    suspension_start: row.suspension_start ? String(row.suspension_start) : null,
    suspension_end: row.suspension_end ? String(row.suspension_end) : null,
    status: String(row.status || 'open') as DisciplineStatus,
    is_confidential: Boolean(row.is_confidential),
    release_to_guardian: Boolean(row.release_to_guardian),
    guardian_notified_at: row.guardian_notified_at ? String(row.guardian_notified_at) : null,
    guardian_acknowledged_at: row.guardian_acknowledged_at ? String(row.guardian_acknowledged_at) : null,
    appeal_notes: row.appeal_notes ? String(row.appeal_notes) : null,
    resolution_notes: row.resolution_notes ? String(row.resolution_notes) : null,
    resolved_at: row.resolved_at ? String(row.resolved_at) : null,
    resolved_by_name: row.resolved_by_name ? String(row.resolved_by_name) : null,
    reported_by: row.reported_by ? String(row.reported_by) : null,
    reported_by_name: row.reported_by_name ? String(row.reported_by_name) : null,
    created_at: String(row.created_at),
    notes: notesByIncident.get(id) || [],
  };
}

export async function getDisciplineWorkspace(
  tenantSlug: string,
  requestedYearId?: string,
): Promise<{ success: boolean; data?: DisciplineWorkspaceData; error?: string }> {
  const { authContext, target } = await requireServerActionAuthorization({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = target.tenantId;
  if (!tenantId) {
    return { success: false, error: 'Tenant not found.' };
  }

  const canLogWelfare = evaluateAuthorization(authContext, 'students.welfare.manage', target).allowed;
  const canManageSanctions = evaluateAuthorization(authContext, 'students.records.manage', target).allowed;

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  try {
    const yearsRes = await pool.query(
      `SELECT id, name, is_current
         FROM public.academic_years
        WHERE tenant_id = $1
        ORDER BY is_current DESC, start_date DESC NULLS LAST, name DESC`,
      [tenantId],
    );
    const academicYears: DisciplineAcademicYearOption[] = yearsRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      is_current: Boolean(r.is_current),
    }));

    const selectedAcademicYearId =
      (requestedYearId && academicYears.some((y) => y.id === requestedYearId)
        ? requestedYearId
        : academicYears.find((y) => y.is_current)?.id || academicYears[0]?.id) || '';

    let migrationNotice: string | null = null;
    try {
      await pool.query('SELECT 1 FROM public.discipline_incidents LIMIT 1');
    } catch {
      migrationNotice =
        'Database migration 061_discipline_module.sql has not been applied yet. Run npm run migrate inside school-saas to enable Discipline & Conduct storage.';
    }

    let categories: DisciplineCategoryItem[] = [];
    let incidents: DisciplineIncidentItem[] = [];

    if (!migrationNotice) {
      const catRes = await pool.query(
        `SELECT id, name, record_type, default_severity, default_points, requires_parent_notice, is_active
           FROM public.discipline_categories
          WHERE tenant_id = $1
          ORDER BY record_type ASC, name ASC`,
        [tenantId],
      );
      categories = catRes.rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        record_type: String(r.record_type) as DisciplineRecordType,
        default_severity: String(r.default_severity) as DisciplineSeverity,
        default_points: Number(r.default_points || 0),
        requires_parent_notice: Boolean(r.requires_parent_notice),
        is_active: Boolean(r.is_active),
      }));

      const incParams: unknown[] = [tenantId];
      let yearFilterSql = '';
      if (selectedAcademicYearId && UUID_PATTERN.test(selectedAcademicYearId)) {
        incParams.push(selectedAcademicYearId);
        yearFilterSql = `AND (di.academic_year_id = $2 OR di.academic_year_id IS NULL)`;
      }

      let confidentialitySql = '';
      if (!canManageSanctions) {
        incParams.push(authContext.actorId);
        confidentialitySql = `AND (di.is_confidential = false OR di.reported_by = $${incParams.length})`;
      }

      const incRes = await pool.query(
        `SELECT di.*,
                TRIM(s.first_name || ' ' || s.last_name) AS student_name,
                s.admission_number,
                COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS student_lifecycle_status,
                cls_info.class_label,
                ay.name AS academic_year_name,
                dc.name AS category_name,
                rep.full_name AS reported_by_name,
                res.full_name AS resolved_by_name
           FROM public.discipline_incidents di
           JOIN public.students s ON s.id = di.student_id AND s.tenant_id = di.tenant_id
           LEFT JOIN LATERAL (
             SELECT TRIM(c.name || COALESCE(' - ' || sec.name, '')) AS class_label
               FROM public.class_enrollments ce
               JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
               JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
              WHERE ce.tenant_id = di.tenant_id
                AND ce.student_id = di.student_id
              ORDER BY ce.enrolled_at DESC
              LIMIT 1
           ) cls_info ON true
           LEFT JOIN public.academic_years ay ON ay.id = di.academic_year_id AND ay.tenant_id = di.tenant_id
           LEFT JOIN public.discipline_categories dc ON dc.id = di.category_id AND dc.tenant_id = di.tenant_id
           LEFT JOIN public.profiles rep ON rep.id = di.reported_by
           LEFT JOIN public.profiles res ON res.id = di.resolved_by
          WHERE di.tenant_id = $1
            ${yearFilterSql}
            ${confidentialitySql}
          ORDER BY di.incident_date DESC, di.created_at DESC
          LIMIT 400`,
        incParams,
      );

      const incidentIds = incRes.rows.map((r) => String(r.id));
      const notesByIncident = new Map<string, DisciplineCaseNoteItem[]>();
      if (incidentIds.length > 0) {
        const noteParams: unknown[] = [tenantId, incidentIds];
        const noteConfSql = canManageSanctions ? '' : 'AND dcn.is_confidential = false';
        const noteRes = await pool.query(
          `SELECT dcn.id, dcn.incident_id, dcn.note_type, dcn.body, dcn.is_confidential,
                  dcn.created_at::text AS created_at,
                  p.full_name AS created_by_name
             FROM public.discipline_case_notes dcn
             LEFT JOIN public.profiles p ON p.id = dcn.created_by
            WHERE dcn.tenant_id = $1
              AND dcn.incident_id = ANY($2::uuid[])
              ${noteConfSql}
            ORDER BY dcn.created_at ASC`,
          noteParams,
        );
        for (const nr of noteRes.rows) {
          const iid = String(nr.incident_id);
          const list = notesByIncident.get(iid) || [];
          list.push({
            id: String(nr.id),
            incident_id: iid,
            note_type: String(nr.note_type) as DisciplineNoteType,
            body: String(nr.body),
            is_confidential: Boolean(nr.is_confidential),
            created_by_name: nr.created_by_name ? String(nr.created_by_name) : null,
            created_at: String(nr.created_at),
          });
          notesByIncident.set(iid, list);
        }
      }

      incidents = incRes.rows.map((r) => mapIncidentRow(r, notesByIncident));
    }

    const stuRes = await pool.query(
      `SELECT s.id,
              TRIM(s.first_name || ' ' || s.last_name) AS full_name,
              s.admission_number,
              s.guardian_name,
              s.guardian_phone,
              COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS lifecycle_status,
              cls_info.class_label
         FROM public.students s
         LEFT JOIN LATERAL (
           SELECT TRIM(c.name || COALESCE(' - ' || sec.name, '')) AS class_label
             FROM public.class_enrollments ce
             JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
             JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
            WHERE ce.tenant_id = s.tenant_id
              AND ce.student_id = s.id
            ORDER BY ce.enrolled_at DESC
            LIMIT 1
         ) cls_info ON true
        WHERE s.tenant_id = $1
          AND COALESCE(s.lifecycle_status::text, 'active') NOT IN ('graduated', 'transferred_out', 'withdrawn', 'deceased')
        ORDER BY full_name ASC
        LIMIT 800`,
      [tenantId],
    );

    const recordsByStudent = new Map<string, DisciplineIncidentItem[]>();
    for (const inc of incidents) {
      const list = recordsByStudent.get(inc.student_id) || [];
      list.push(inc);
      recordsByStudent.set(inc.student_id, list);
    }

    const students: DisciplineStudentOption[] = stuRes.rows.map((s) => {
      const sid = String(s.id);
      const stuRecords = recordsByStudent.get(sid) || [];
      const standing = computeConductStanding(
        stuRecords.map((r) => ({
          recordType: r.record_type,
          meritPoints: r.merit_points,
          demeritPoints: r.demerit_points,
          sanctionType: r.sanction_type,
          status: r.status,
        })),
      );
      return {
        id: sid,
        full_name: String(s.full_name),
        admission_number: s.admission_number ? String(s.admission_number) : null,
        class_label: s.class_label ? String(s.class_label) : null,
        lifecycle_status: String(s.lifecycle_status || 'active'),
        guardian_name: s.guardian_name ? String(s.guardian_name) : null,
        guardian_phone: s.guardian_phone ? String(s.guardian_phone) : null,
        standing,
      };
    });

    return {
      success: true,
      data: {
        academicYears,
        selectedAcademicYearId,
        categories,
        incidents,
        students,
        permissions: {
          canLogWelfare,
          canManageSanctions,
        },
        migrationNotice,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load discipline workspace.',
    };
  }
}

export async function getStudentDisciplineSummary(
  tenantSlug: string,
  studentId: string,
): Promise<{ success: boolean; data?: StudentDisciplineSummaryData; error?: string }> {
  const { authContext, target } = await requireServerActionAuthorization({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!target.tenantId || !UUID_PATTERN.test(studentId)) {
    return { success: false, error: 'Invalid student or tenant.' };
  }

  const canLogWelfare = evaluateAuthorization(authContext, 'students.welfare.manage', target).allowed;
  const canManageSanctions = evaluateAuthorization(authContext, 'students.records.manage', target).allowed;

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  try {
    await pool.query('SELECT 1 FROM public.discipline_incidents LIMIT 1');
  } catch {
    return {
      success: true,
      data: {
        incidents: [],
        standing: computeConductStanding([]),
        canLogWelfare,
        canManageSanctions,
        migrationNotice: 'Discipline module migration 061 has not been applied yet.',
      },
    };
  }

  try {
    const params: unknown[] = [target.tenantId, studentId];
    let confSql = '';
    if (!canManageSanctions) {
      params.push(authContext.actorId);
      confSql = `AND (di.is_confidential = false OR di.reported_by = $3)`;
    }

    const res = await pool.query(
      `SELECT di.*,
              TRIM(s.first_name || ' ' || s.last_name) AS student_name,
              s.admission_number,
              COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS student_lifecycle_status,
              ay.name AS academic_year_name,
              dc.name AS category_name,
              rep.full_name AS reported_by_name,
              res.full_name AS resolved_by_name
         FROM public.discipline_incidents di
         JOIN public.students s ON s.id = di.student_id AND s.tenant_id = di.tenant_id
         LEFT JOIN public.academic_years ay ON ay.id = di.academic_year_id AND ay.tenant_id = di.tenant_id
         LEFT JOIN public.discipline_categories dc ON dc.id = di.category_id AND dc.tenant_id = di.tenant_id
         LEFT JOIN public.profiles rep ON rep.id = di.reported_by
         LEFT JOIN public.profiles res ON res.id = di.resolved_by
        WHERE di.tenant_id = $1
          AND di.student_id = $2
          ${confSql}
        ORDER BY di.incident_date DESC, di.created_at DESC`,
      params,
    );

    const incidentIds = res.rows.map((r) => String(r.id));
    const notesByIncident = new Map<string, DisciplineCaseNoteItem[]>();
    if (incidentIds.length > 0) {
      const noteConfSql = canManageSanctions ? '' : 'AND dcn.is_confidential = false';
      const noteRes = await pool.query(
        `SELECT dcn.id, dcn.incident_id, dcn.note_type, dcn.body, dcn.is_confidential,
                dcn.created_at::text AS created_at, p.full_name AS created_by_name
           FROM public.discipline_case_notes dcn
           LEFT JOIN public.profiles p ON p.id = dcn.created_by
          WHERE dcn.tenant_id = $1
            AND dcn.incident_id = ANY($2::uuid[])
            ${noteConfSql}
          ORDER BY dcn.created_at ASC`,
        [target.tenantId, incidentIds],
      );
      for (const nr of noteRes.rows) {
        const iid = String(nr.incident_id);
        const list = notesByIncident.get(iid) || [];
        list.push({
          id: String(nr.id),
          incident_id: iid,
          note_type: String(nr.note_type) as DisciplineNoteType,
          body: String(nr.body),
          is_confidential: Boolean(nr.is_confidential),
          created_by_name: nr.created_by_name ? String(nr.created_by_name) : null,
          created_at: String(nr.created_at),
        });
        notesByIncident.set(iid, list);
      }
    }

    const incidents = res.rows.map((r) => mapIncidentRow(r, notesByIncident));
    const standing = computeConductStanding(
      incidents.map((r) => ({
        recordType: r.record_type,
        meritPoints: r.merit_points,
        demeritPoints: r.demerit_points,
        sanctionType: r.sanction_type,
        status: r.status,
      })),
    );

    return {
      success: true,
      data: {
        incidents,
        standing,
        canLogWelfare,
        canManageSanctions,
        migrationNotice: null,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load student discipline records.',
    };
  }
}

export async function getTeacherBehaviourWorkspace(
  tenantSlug: string,
): Promise<{ success: boolean; data?: TeacherBehaviourWorkspaceData; error?: string }> {
  const authResult = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authResult.ok) {
    return { success: false, error: authResult.error };
  }

  const { authContext, target } = authResult;
  const tenantId = target.tenantId;
  if (!tenantId) {
    return { success: false, error: 'Tenant not found.' };
  }

  const canLogWelfare = evaluateAuthorization(authContext, 'students.welfare.manage', target).allowed;
  const canManageSanctions = evaluateAuthorization(authContext, 'students.records.manage', target).allowed;

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  try {
    const stuRes = await pool.query(
      `SELECT s.id,
              TRIM(s.first_name || ' ' || s.last_name) AS full_name,
              s.admission_number,
              cls_info.class_label
         FROM public.students s
         LEFT JOIN LATERAL (
           SELECT TRIM(c.name || COALESCE(' - ' || sec.name, '')) AS class_label
             FROM public.class_enrollments ce
             JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
             JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
            WHERE ce.tenant_id = s.tenant_id AND ce.student_id = s.id
            ORDER BY ce.enrolled_at DESC
            LIMIT 1
         ) cls_info ON true
        WHERE s.tenant_id = $1
          AND COALESCE(s.lifecycle_status::text, 'active') NOT IN ('graduated', 'transferred_out', 'withdrawn', 'deceased')
        ORDER BY full_name ASC
        LIMIT 600`,
      [tenantId],
    );

    const students = stuRes.rows.map((r) => ({
      id: String(r.id),
      full_name: String(r.full_name),
      admission_number: r.admission_number ? String(r.admission_number) : null,
      class_label: r.class_label ? String(r.class_label) : null,
    }));

    try {
      await pool.query('SELECT 1 FROM public.discipline_incidents LIMIT 1');
    } catch {
      return {
        success: true,
        data: {
          incidents: [],
          categories: [],
          students,
          canLogWelfare,
          canManageSanctions,
          migrationNotice: 'Discipline database migration 061_discipline_module.sql has not been applied yet.',
        },
      };
    }

    const catRes = await pool.query(
      `SELECT id, name, record_type, default_severity, default_points, requires_parent_notice, is_active
         FROM public.discipline_categories
        WHERE tenant_id = $1 AND is_active = true
        ORDER BY record_type ASC, name ASC`,
      [tenantId],
    );
    const categories: DisciplineCategoryItem[] = catRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      record_type: String(r.record_type) as DisciplineRecordType,
      default_severity: String(r.default_severity) as DisciplineSeverity,
      default_points: Number(r.default_points || 0),
      requires_parent_notice: Boolean(r.requires_parent_notice),
      is_active: Boolean(r.is_active),
    }));

    const params: unknown[] = [tenantId];
    let confSql = '';
    if (!canManageSanctions) {
      params.push(authContext.actorId);
      confSql = `AND (di.is_confidential = false OR di.reported_by = $2)`;
    }

    const incRes = await pool.query(
      `SELECT di.*,
              TRIM(s.first_name || ' ' || s.last_name) AS student_name,
              s.admission_number,
              COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS student_lifecycle_status,
              cls_info.class_label,
              ay.name AS academic_year_name,
              dc.name AS category_name,
              rep.full_name AS reported_by_name,
              res.full_name AS resolved_by_name
         FROM public.discipline_incidents di
         JOIN public.students s ON s.id = di.student_id AND s.tenant_id = di.tenant_id
         LEFT JOIN LATERAL (
           SELECT TRIM(c.name || COALESCE(' - ' || sec.name, '')) AS class_label
             FROM public.class_enrollments ce
             JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
             JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
            WHERE ce.tenant_id = di.tenant_id AND ce.student_id = di.student_id
            ORDER BY ce.enrolled_at DESC
            LIMIT 1
         ) cls_info ON true
         LEFT JOIN public.academic_years ay ON ay.id = di.academic_year_id AND ay.tenant_id = di.tenant_id
         LEFT JOIN public.discipline_categories dc ON dc.id = di.category_id AND dc.tenant_id = di.tenant_id
         LEFT JOIN public.profiles rep ON rep.id = di.reported_by
         LEFT JOIN public.profiles res ON res.id = di.resolved_by
        WHERE di.tenant_id = $1
          ${confSql}
        ORDER BY di.incident_date DESC, di.created_at DESC
        LIMIT 200`,
      params,
    );

    const incidentIds = incRes.rows.map((r) => String(r.id));
    const notesByIncident = new Map<string, DisciplineCaseNoteItem[]>();
    if (incidentIds.length > 0) {
      const noteConfSql = canManageSanctions ? '' : 'AND dcn.is_confidential = false';
      const noteRes = await pool.query(
        `SELECT dcn.id, dcn.incident_id, dcn.note_type, dcn.body, dcn.is_confidential,
                dcn.created_at::text AS created_at, p.full_name AS created_by_name
           FROM public.discipline_case_notes dcn
           LEFT JOIN public.profiles p ON p.id = dcn.created_by
          WHERE dcn.tenant_id = $1
            AND dcn.incident_id = ANY($2::uuid[])
            ${noteConfSql}
          ORDER BY dcn.created_at ASC`,
        [tenantId, incidentIds],
      );
      for (const nr of noteRes.rows) {
        const iid = String(nr.incident_id);
        const list = notesByIncident.get(iid) || [];
        list.push({
          id: String(nr.id),
          incident_id: iid,
          note_type: String(nr.note_type) as DisciplineNoteType,
          body: String(nr.body),
          is_confidential: Boolean(nr.is_confidential),
          created_by_name: nr.created_by_name ? String(nr.created_by_name) : null,
          created_at: String(nr.created_at),
        });
        notesByIncident.set(iid, list);
      }
    }

    return {
      success: true,
      data: {
        incidents: incRes.rows.map((r) => mapIncidentRow(r, notesByIncident)),
        categories,
        students,
        canLogWelfare,
        canManageSanctions,
        migrationNotice: null,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load teacher behaviour workspace.',
    };
  }
}

/**
 * Session-scoped conduct reader for Student & Parent portals.
 * Derives ownership strictly from `supabase.auth.getUser()` and excludes confidential
 * or unreleased records.
 */
export async function getPortalConductRecords(
  tenantSlug: string,
  portalRole: 'student' | 'parent',
): Promise<{ success: boolean; data: PortalConductStudentView[]; error?: string }> {
  const cleanSlug = String(tenantSlug || '').trim().toLowerCase();
  if (!cleanSlug) {
    return { success: false, data: [], error: 'School not found.' };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, data: [], error: 'Please sign in to view conduct records.' };
    }

    const pool = getPgPool();
    if (!pool) {
      return { success: false, data: [], error: 'Database pool is unavailable.' };
    }

    const tenantRes = await pool.query(
      `SELECT id FROM public.tenants WHERE LOWER(slug) = $1 LIMIT 1`,
      [cleanSlug],
    );
    const tenantId = tenantRes.rows[0]?.id ? String(tenantRes.rows[0].id) : null;
    if (!tenantId) {
      return { success: false, data: [], error: 'School not found.' };
    }

    let studentRows: Array<{
      id: string;
      student_name: string;
      admission_number: string | null;
      class_label: string | null;
      lifecycle_status: string;
    }> = [];

    if (portalRole === 'student') {
      const res = await pool.query(
        `SELECT s.id,
                TRIM(s.first_name || ' ' || s.last_name) AS student_name,
                s.admission_number,
                COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS lifecycle_status,
                cls_info.class_label
           FROM public.students s
           LEFT JOIN LATERAL (
             SELECT TRIM(c.name || COALESCE(' - ' || sec.name, '')) AS class_label
               FROM public.class_enrollments ce
               JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
               JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
              WHERE ce.tenant_id = s.tenant_id AND ce.student_id = s.id
              ORDER BY ce.enrolled_at DESC
              LIMIT 1
           ) cls_info ON true
          WHERE s.tenant_id = $1 AND s.profile_id = $2
          LIMIT 5`,
        [tenantId, user.id],
      );
      studentRows = res.rows;
    } else {
      const res = await pool.query(
        `SELECT DISTINCT s.id,
                TRIM(s.first_name || ' ' || s.last_name) AS student_name,
                s.admission_number,
                COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS lifecycle_status,
                cls_info.class_label
           FROM public.parents pa
           JOIN public.student_parents sp ON sp.parent_id = pa.id AND sp.tenant_id = pa.tenant_id
           JOIN public.students s ON s.id = sp.student_id AND s.tenant_id = pa.tenant_id
           LEFT JOIN LATERAL (
             SELECT TRIM(c.name || COALESCE(' - ' || sec.name, '')) AS class_label
               FROM public.class_enrollments ce
               JOIN public.sections sec ON sec.id = ce.section_id AND sec.tenant_id = ce.tenant_id
               JOIN public.classes c ON c.id = sec.class_id AND c.tenant_id = ce.tenant_id
              WHERE ce.tenant_id = s.tenant_id AND ce.student_id = s.id
              ORDER BY ce.enrolled_at DESC
              LIMIT 1
           ) cls_info ON true
          WHERE pa.tenant_id = $1
            AND pa.profile_id = $2
            AND COALESCE(pa.is_active, true) = true
          ORDER BY student_name ASC`,
        [tenantId, user.id],
      );
      studentRows = res.rows;
    }

    if (studentRows.length === 0) {
      return { success: true, data: [] };
    }

    const studentIds = studentRows.map((s) => String(s.id));
    let incidentRows: Array<Record<string, unknown>> = [];
    try {
      const incRes = await pool.query(
        `SELECT di.id, di.student_id, di.case_number, di.record_type, di.severity,
                di.title, di.description, di.incident_date::text AS incident_date,
                di.merit_points, di.demerit_points, di.action_taken, di.sanction_type,
                di.suspension_start::text AS suspension_start,
                di.suspension_end::text AS suspension_end,
                di.status, di.guardian_acknowledged_at::text AS guardian_acknowledged_at,
                dc.name AS category_name,
                rep.full_name AS reported_by_name
           FROM public.discipline_incidents di
           LEFT JOIN public.discipline_categories dc ON dc.id = di.category_id AND dc.tenant_id = di.tenant_id
           LEFT JOIN public.profiles rep ON rep.id = di.reported_by
          WHERE di.tenant_id = $1
            AND di.student_id = ANY($2::uuid[])
            AND di.is_confidential = false
            AND di.release_to_guardian = true
          ORDER BY di.incident_date DESC, di.created_at DESC`,
        [tenantId, studentIds],
      );
      incidentRows = incRes.rows;
    } catch {
      incidentRows = [];
    }

    const data: PortalConductStudentView[] = studentRows.map((s) => {
      const sid = String(s.id);
      const records = incidentRows
        .filter((r) => String(r.student_id) === sid)
        .map((r) => ({
          id: String(r.id),
          case_number: String(r.case_number),
          record_type: String(r.record_type) as DisciplineRecordType,
          severity: String(r.severity) as DisciplineSeverity,
          title: String(r.title),
          description: String(r.description),
          category_name: r.category_name ? String(r.category_name) : null,
          incident_date: String(r.incident_date),
          merit_points: Number(r.merit_points || 0),
          demerit_points: Number(r.demerit_points || 0),
          action_taken: r.action_taken ? String(r.action_taken) : null,
          sanction_type: String(r.sanction_type || 'none') as DisciplineSanctionType,
          suspension_start: r.suspension_start ? String(r.suspension_start) : null,
          suspension_end: r.suspension_end ? String(r.suspension_end) : null,
          status: String(r.status || 'open') as DisciplineStatus,
          reported_by_name: r.reported_by_name ? String(r.reported_by_name) : null,
          guardian_acknowledged_at: r.guardian_acknowledged_at ? String(r.guardian_acknowledged_at) : null,
        }));

      const standing = computeConductStanding(
        records.map((r) => ({
          recordType: r.record_type,
          meritPoints: r.merit_points,
          demeritPoints: r.demerit_points,
          sanctionType: r.sanction_type,
          status: r.status,
        })),
      );

      return {
        student_id: sid,
        student_name: String(s.student_name),
        admission_number: s.admission_number ? String(s.admission_number) : null,
        class_label: s.class_label ? String(s.class_label) : null,
        lifecycle_status: String(s.lifecycle_status || 'active'),
        standing,
        records,
      };
    });

    return { success: true, data };
  } catch (err: unknown) {
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Could not load conduct records.',
    };
  }
}

export interface CreateDisciplineRecordInput {
  studentId: string;
  academicYearId?: string | null;
  categoryId?: string | null;
  recordType: DisciplineRecordType;
  severity: DisciplineSeverity;
  title: string;
  description: string;
  incidentDate: string;
  location?: string | null;
  witnesses?: string | null;
  meritPoints?: number;
  demeritPoints?: number;
  actionTaken?: string | null;
  sanctionType: DisciplineSanctionType;
  suspensionStart?: string | null;
  suspensionEnd?: string | null;
  isConfidential?: boolean;
  releaseToGuardian?: boolean;
  notifyGuardian?: boolean;
}

export async function createDisciplineRecord(
  tenantSlug: string,
  input: CreateDisciplineRecordInput,
): Promise<{ success: boolean; caseNumber?: string; error?: string }> {
  const authResult = await authorizeServerAction({
    permission: 'students.welfare.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authResult.ok) {
    return { success: false, error: authResult.error };
  }

  const { authContext, target } = authResult;
  const tenantId = target.tenantId;
  if (!tenantId) {
    return { success: false, error: 'Tenant not found.' };
  }

  if (!UUID_PATTERN.test(input.studentId || '')) {
    return { success: false, error: 'Please select a valid student.' };
  }

  if (requiresFormalSanctionManage(input.sanctionType)) {
    const sanctionAuth = evaluateAuthorization(authContext, 'students.records.manage', target);
    if (!sanctionAuth.allowed) {
      return {
        success: false,
        error: 'Only school administrators can impose formal suspensions or expulsions.',
      };
    }
  }

  const validation = validateIncidentPayload({
    recordType: input.recordType,
    severity: input.severity,
    title: input.title,
    description: input.description,
    incidentDate: input.incidentDate,
    meritPoints: input.meritPoints,
    demeritPoints: input.demeritPoints,
    sanctionType: input.sanctionType,
    suspensionStart: input.suspensionStart,
    suspensionEnd: input.suspensionEnd,
  });

  if (!validation.valid) {
    return { success: false, error: validation.error || 'Invalid discipline payload.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const stuCheck = await client.query(
      `SELECT id,
              TRIM(first_name || ' ' || last_name) AS student_name,
              COALESCE(lifecycle_status::text, CASE WHEN is_active THEN 'active' ELSE 'withdrawn' END) AS lifecycle_status
         FROM public.students
        WHERE id = $1 AND tenant_id = $2
        LIMIT 1`,
      [input.studentId, tenantId],
    );
    if (stuCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Selected student does not belong to this school.' };
    }

    const currentLifecycle = String(stuCheck.rows[0].lifecycle_status || 'active');
    const studentName = String(stuCheck.rows[0].student_name || 'Student');

    let academicYearId: string | null =
      input.academicYearId && UUID_PATTERN.test(input.academicYearId) ? input.academicYearId : null;
    if (!academicYearId) {
      const ayRes = await client.query(
        `SELECT id FROM public.academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
        [tenantId],
      );
      academicYearId = ayRes.rows[0]?.id ? String(ayRes.rows[0].id) : null;
    }

    const categoryId =
      input.categoryId && UUID_PATTERN.test(input.categoryId) ? input.categoryId : null;

    const isConfidential = Boolean(input.isConfidential);
    const releaseToGuardian = isConfidential
      ? false
      : input.releaseToGuardian !== undefined
        ? Boolean(input.releaseToGuardian)
        : true;
    const shouldNotify = !isConfidential && releaseToGuardian && Boolean(input.notifyGuardian);

    const caseNumber = generateCaseNumber(input.incidentDate);
    const {
      meritPoints,
      demeritPoints,
      suspensionStart,
      suspensionEnd,
      defaultStatus,
    } = validation.normalized;

    const resolvedAtSql = defaultStatus === 'resolved' ? 'NOW()' : 'NULL';
    const resolvedByValue = defaultStatus === 'resolved' ? authContext.actorId : null;

    const insertRes = await client.query(
      `INSERT INTO public.discipline_incidents (
         tenant_id, case_number, student_id, academic_year_id, category_id,
         record_type, severity, title, description, incident_date,
         location, witnesses, merit_points, demerit_points,
         action_taken, sanction_type, suspension_start, suspension_end,
         status, is_confidential, release_to_guardian,
         guardian_notified_at, resolved_at, resolved_by, reported_by
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10::date,
         $11, $12, $13, $14,
         $15, $16, $17::date, $18::date,
         $19, $20, $21,
         ${shouldNotify ? 'NOW()' : 'NULL'}, ${resolvedAtSql}, $22, $23
       )
       RETURNING id`,
      [
        tenantId,
        caseNumber,
        input.studentId,
        academicYearId,
        categoryId,
        input.recordType,
        input.severity,
        input.title.trim(),
        input.description.trim(),
        input.incidentDate.trim(),
        input.location?.trim() || null,
        input.witnesses?.trim() || null,
        meritPoints,
        demeritPoints,
        input.actionTaken?.trim() || null,
        input.sanctionType,
        suspensionStart,
        suspensionEnd,
        defaultStatus,
        isConfidential,
        releaseToGuardian,
        resolvedByValue,
        authContext.actorId,
      ],
    );

    const incidentId = String(insertRes.rows[0].id);

    await client.query(
      `INSERT INTO public.discipline_case_notes (
         tenant_id, incident_id, note_type, body, is_confidential, created_by
       ) VALUES ($1, $2, 'status_change', $3, $4, $5)`,
      [
        tenantId,
        incidentId,
        `Case ${caseNumber} logged as ${input.recordType.toUpperCase()} (${input.severity})${
          input.sanctionType !== 'none' ? ` with sanction: ${input.sanctionType.replace(/_/g, ' ')}` : ''
        }.`,
        isConfidential,
        authContext.actorId,
      ],
    );

    const targetLifecycle = resolveStudentLifecycleForSanction(
      input.sanctionType,
      currentLifecycle,
      'impose',
    );
    if (targetLifecycle) {
      await client.query(
        `UPDATE public.students
            SET lifecycle_status = $3::public.student_lifecycle_status,
                is_active = CASE WHEN $3 = 'expelled' THEN false ELSE is_active END,
                updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [input.studentId, tenantId, targetLifecycle],
      );

      await appendDisciplineLifecycleEventSafe(client, {
        tenantId,
        studentId: input.studentId,
        fromStatus: currentLifecycle,
        toStatus: targetLifecycle,
        eventType: targetLifecycle === 'expelled' ? 'discipline_expulsion' : 'discipline_suspension',
        sourceId: incidentId,
        reason: `${caseNumber}: ${input.title.trim()}`,
        actorId: authContext.actorId,
      });
    }

    if (shouldNotify) {
      const isPositive = POSITIVE_RECORD_TYPES.has(input.recordType);
      await emitDisciplineNotificationSafe(client, {
        tenantId,
        studentId: input.studentId,
        actorId: authContext.actorId,
        title: isPositive
          ? `Commendation Awarded: ${input.title.trim()}`
          : `Conduct Notice (${caseNumber}): ${input.title.trim()}`,
        body: isPositive
          ? `${studentName} received +${meritPoints} merit points for ${input.title.trim()}.`
          : `A conduct record (${caseNumber}) was logged on ${input.incidentDate}. Action: ${
              input.actionTaken?.trim() || input.sanctionType.replace(/_/g, ' ')
            }.`,
        priority:
          input.sanctionType === 'suspension' || input.sanctionType === 'expulsion' || input.severity === 'critical'
            ? 'urgent'
            : input.severity === 'high'
              ? 'high'
              : 'normal',
        deepLink: `/${tenantSlug}/student?tab=welfare`,
        metadata: {
          case_number: caseNumber,
          incident_id: incidentId,
          record_type: input.recordType,
          sanction_type: input.sanctionType,
        },
      });
    }

    await client.query('COMMIT');
    revalidateDisciplinePaths(tenantSlug, input.studentId);
    return { success: true, caseNumber };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create discipline record.',
    };
  } finally {
    client.release();
  }
}

export interface UpdateDisciplineCaseInput {
  status?: DisciplineStatus;
  sanctionType?: DisciplineSanctionType;
  actionTaken?: string | null;
  resolutionNotes?: string | null;
  appealNotes?: string | null;
  releaseToGuardian?: boolean;
  markGuardianAcknowledged?: boolean;
  liftSuspension?: boolean;
}

export async function updateDisciplineCase(
  tenantSlug: string,
  incidentId: string,
  input: UpdateDisciplineCaseInput,
): Promise<{ success: boolean; error?: string }> {
  const authResult = await authorizeServerAction({
    permission: 'students.welfare.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authResult.ok) {
    return { success: false, error: authResult.error };
  }

  const { authContext, target } = authResult;
  const tenantId = target.tenantId;
  if (!tenantId || !UUID_PATTERN.test(incidentId)) {
    return { success: false, error: 'Invalid discipline case reference.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      `SELECT di.*,
              COALESCE(s.lifecycle_status::text, CASE WHEN s.is_active THEN 'active' ELSE 'withdrawn' END) AS current_lifecycle_status
         FROM public.discipline_incidents di
         JOIN public.students s ON s.id = di.student_id AND s.tenant_id = di.tenant_id
        WHERE di.id = $1 AND di.tenant_id = $2
        FOR UPDATE`,
      [incidentId, tenantId],
    );

    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Discipline case not found.' };
    }

    const existing = existingRes.rows[0];
    const currentStatus = String(existing.status) as DisciplineStatus;
    const currentSanction = String(existing.sanction_type) as DisciplineSanctionType;
    const studentId = String(existing.student_id);
    const caseNumber = String(existing.case_number);
    const currentLifecycle = String(existing.current_lifecycle_status || 'active');

    const nextSanction = input.sanctionType || currentSanction;
    const nextStatus: DisciplineStatus = input.liftSuspension
      ? 'resolved'
      : input.status || currentStatus;

    if (
      requiresFormalSanctionManage(currentSanction) ||
      requiresFormalSanctionManage(nextSanction) ||
      input.liftSuspension
    ) {
      const manageAuth = evaluateAuthorization(authContext, 'students.records.manage', target);
      if (!manageAuth.allowed) {
        await client.query('ROLLBACK');
        return {
          success: false,
          error: 'Only school administrators can modify or lift formal suspensions and expulsions.',
        };
      }
    }

    if (!canTransitionDisciplineStatus(currentStatus, nextStatus)) {
      await client.query('ROLLBACK');
      return {
        success: false,
        error: `Cannot transition discipline case from ${currentStatus} to ${nextStatus}.`,
      };
    }

    const isResolved = nextStatus === 'resolved' || nextStatus === 'dismissed';

    await client.query(
      `UPDATE public.discipline_incidents
          SET status = $3,
              sanction_type = $4,
              action_taken = COALESCE($5, action_taken),
              resolution_notes = COALESCE($6, resolution_notes),
              appeal_notes = COALESCE($7, appeal_notes),
              release_to_guardian = COALESCE($8, release_to_guardian),
              guardian_acknowledged_at = CASE
                WHEN $9::boolean THEN COALESCE(guardian_acknowledged_at, NOW())
                ELSE guardian_acknowledged_at
              END,
              resolved_at = CASE
                WHEN $10::boolean THEN COALESCE(resolved_at, NOW())
                ELSE NULL
              END,
              resolved_by = CASE
                WHEN $10::boolean THEN COALESCE(resolved_by, $11)
                ELSE NULL
              END,
              updated_at = NOW()
        WHERE id = $1 AND tenant_id = $2`,
      [
        incidentId,
        tenantId,
        nextStatus,
        nextSanction,
        input.actionTaken !== undefined ? input.actionTaken?.trim() || null : null,
        input.resolutionNotes !== undefined ? input.resolutionNotes?.trim() || null : null,
        input.appealNotes !== undefined ? input.appealNotes?.trim() || null : null,
        input.releaseToGuardian !== undefined ? input.releaseToGuardian : null,
        Boolean(input.markGuardianAcknowledged),
        isResolved,
        authContext.actorId,
      ],
    );

    const noteParts: string[] = [];
    if (nextStatus !== currentStatus) {
      noteParts.push(`Status changed from ${currentStatus.replace(/_/g, ' ')} to ${nextStatus.replace(/_/g, ' ')}.`);
    }
    if (input.liftSuspension) {
      noteParts.push('Active suspension lifted.');
    }
    if (input.resolutionNotes?.trim()) {
      noteParts.push(`Resolution: ${input.resolutionNotes.trim()}`);
    }
    if (input.appealNotes?.trim()) {
      noteParts.push(`Appeal logged: ${input.appealNotes.trim()}`);
    }
    if (input.markGuardianAcknowledged) {
      noteParts.push('Guardian acknowledgement recorded.');
    }

    if (noteParts.length > 0) {
      const noteType: DisciplineNoteType = input.liftSuspension
        ? 'sanction_lifted'
        : input.appealNotes?.trim()
          ? 'appeal'
          : 'status_change';
      await client.query(
        `INSERT INTO public.discipline_case_notes (
           tenant_id, incident_id, note_type, body, is_confidential, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          tenantId,
          incidentId,
          noteType,
          noteParts.join(' '),
          Boolean(existing.is_confidential),
          authContext.actorId,
        ],
      );
    }

    if (input.liftSuspension) {
      const otherActiveRes = await client.query(
        `SELECT COUNT(*)::int AS cnt
           FROM public.discipline_incidents
          WHERE tenant_id = $1
            AND student_id = $2
            AND id <> $3
            AND sanction_type IN ('suspension', 'expulsion')
            AND status NOT IN ('resolved', 'dismissed')`,
        [tenantId, studentId, incidentId],
      );
      const otherActive = Number(otherActiveRes.rows[0]?.cnt || 0);
      if (otherActive === 0) {
        const targetLifecycle = resolveStudentLifecycleForSanction(
          currentSanction,
          currentLifecycle,
          'lift',
        );
        if (targetLifecycle) {
          await client.query(
            `UPDATE public.students
                SET lifecycle_status = $3::public.student_lifecycle_status,
                    updated_at = NOW()
              WHERE id = $1 AND tenant_id = $2`,
            [studentId, tenantId, targetLifecycle],
          );
          await appendDisciplineLifecycleEventSafe(client, {
            tenantId,
            studentId,
            fromStatus: currentLifecycle,
            toStatus: targetLifecycle,
            eventType: 'discipline_suspension_lifted',
            sourceId: incidentId,
            reason: `Suspension lifted for case ${caseNumber}`,
            actorId: authContext.actorId,
          });
        }
      }
    }

    await client.query('COMMIT');
    revalidateDisciplinePaths(tenantSlug, studentId);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update discipline case.',
    };
  } finally {
    client.release();
  }
}

export async function addDisciplineFollowUpNote(
  tenantSlug: string,
  incidentId: string,
  input: { noteType: DisciplineNoteType; body: string; isConfidential?: boolean },
): Promise<{ success: boolean; error?: string }> {
  const authResult = await authorizeServerAction({
    permission: 'students.welfare.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authResult.ok) {
    return { success: false, error: authResult.error };
  }

  const { authContext, target } = authResult;
  const tenantId = target.tenantId;
  if (!tenantId || !UUID_PATTERN.test(incidentId)) {
    return { success: false, error: 'Invalid discipline case reference.' };
  }

  if (!DISCIPLINE_NOTE_TYPES.includes(input.noteType)) {
    return { success: false, error: 'Invalid follow-up note type.' };
  }

  const cleanBody = (input.body || '').trim();
  if (cleanBody.length < 3 || cleanBody.length > 2000) {
    return { success: false, error: 'Follow-up note must be between 3 and 2000 characters.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  try {
    const checkRes = await pool.query(
      `SELECT student_id FROM public.discipline_incidents WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [incidentId, tenantId],
    );
    if (checkRes.rows.length === 0) {
      return { success: false, error: 'Discipline case not found.' };
    }
    const studentId = String(checkRes.rows[0].student_id);

    await pool.query(
      `INSERT INTO public.discipline_case_notes (
         tenant_id, incident_id, note_type, body, is_confidential, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        tenantId,
        incidentId,
        input.noteType,
        cleanBody,
        Boolean(input.isConfidential),
        authContext.actorId,
      ],
    );

    revalidateDisciplinePaths(tenantSlug, studentId);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to add follow-up note.',
    };
  }
}

export async function upsertDisciplineCategory(
  tenantSlug: string,
  input: {
    id?: string;
    name: string;
    recordType: DisciplineRecordType;
    defaultSeverity: DisciplineSeverity;
    defaultPoints: number;
    requiresParentNotice: boolean;
    isActive?: boolean;
  },
): Promise<{ success: boolean; error?: string }> {
  const authResult = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authResult.ok) {
    return { success: false, error: authResult.error };
  }

  const tenantId = authResult.target.tenantId;
  if (!tenantId) {
    return { success: false, error: 'Tenant not found.' };
  }

  const name = (input.name || '').trim();
  if (name.length < 2 || name.length > 100) {
    return { success: false, error: 'Category name must be between 2 and 100 characters.' };
  }

  if (!DISCIPLINE_RECORD_TYPES.includes(input.recordType) || !DISCIPLINE_SEVERITIES.includes(input.defaultSeverity)) {
    return { success: false, error: 'Invalid category record type or severity.' };
  }

  const points = Math.max(-500, Math.min(500, Math.round(Number(input.defaultPoints) || 0)));

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  try {
    if (input.id && UUID_PATTERN.test(input.id)) {
      const res = await pool.query(
        `UPDATE public.discipline_categories
            SET name = $3,
                record_type = $4,
                default_severity = $5,
                default_points = $6,
                requires_parent_notice = $7,
                is_active = COALESCE($8, is_active),
                updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2
          RETURNING id`,
        [
          input.id,
          tenantId,
          name,
          input.recordType,
          input.defaultSeverity,
          points,
          Boolean(input.requiresParentNotice),
          input.isActive !== undefined ? input.isActive : null,
        ],
      );
      if (res.rows.length === 0) {
        return { success: false, error: 'Category not found.' };
      }
    } else {
      await pool.query(
        `INSERT INTO public.discipline_categories (
           tenant_id, name, record_type, default_severity, default_points, requires_parent_notice
         ) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_id, name) DO UPDATE
           SET record_type = EXCLUDED.record_type,
               default_severity = EXCLUDED.default_severity,
               default_points = EXCLUDED.default_points,
               requires_parent_notice = EXCLUDED.requires_parent_notice,
               is_active = true,
               updated_at = NOW()`,
        [
          tenantId,
          name,
          input.recordType,
          input.defaultSeverity,
          points,
          Boolean(input.requiresParentNotice),
        ],
      );
    }

    revalidateDisciplinePaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save conduct category.',
    };
  }
}

export async function deleteDisciplineCategory(
  tenantSlug: string,
  categoryId: string,
): Promise<{ success: boolean; error?: string }> {
  const authResult = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authResult.ok) {
    return { success: false, error: authResult.error };
  }

  const tenantId = authResult.target.tenantId;
  if (!tenantId || !UUID_PATTERN.test(categoryId)) {
    return { success: false, error: 'Invalid category reference.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  try {
    await pool.query(
      `DELETE FROM public.discipline_categories WHERE id = $1 AND tenant_id = $2`,
      [categoryId, tenantId],
    );
    revalidateDisciplinePaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete conduct category.',
    };
  }
}

export async function seedDefaultDisciplineCategories(
  tenantSlug: string,
): Promise<{ success: boolean; inserted?: number; error?: string }> {
  const authResult = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authResult.ok) {
    return { success: false, error: authResult.error };
  }

  const tenantId = authResult.target.tenantId;
  if (!tenantId) {
    return { success: false, error: 'Tenant not found.' };
  }

  const pool = getPgPool();
  if (!pool) {
    return { success: false, error: 'Database pool is not configured.' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let inserted = 0;
    for (const cat of DEFAULT_DISCIPLINE_CATEGORIES) {
      const res = await client.query(
        `INSERT INTO public.discipline_categories (
           tenant_id, name, record_type, default_severity, default_points, requires_parent_notice
         ) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (tenant_id, name) DO NOTHING
         RETURNING id`,
        [
          tenantId,
          cat.name,
          cat.record_type,
          cat.default_severity,
          cat.default_points,
          cat.requires_parent_notice,
        ],
      );
      if (res.rows.length > 0) inserted += 1;
    }
    await client.query('COMMIT');
    revalidateDisciplinePaths(tenantSlug);
    return { success: true, inserted };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => {});
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load default conduct rubric.',
    };
  } finally {
    client.release();
  }
}
