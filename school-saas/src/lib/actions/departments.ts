'use server';

import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  normalizeDepartmentCode,
  normalizeSubjectCode,
  wouldCreateDepartmentCycle,
  type DepartmentSubjectNode,
  type DepartmentSubjectTeacherNode,
  type SubjectClassAssignment,
} from '@/lib/academics/department-utils';
import { formatSectionDisplayName } from '@/lib/academics/class-structure';
import { revalidatePath } from 'next/cache';

function getErrorMessage(err: unknown, fallback = 'Unexpected error occurred.'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function getErrorCode(err: unknown): string | undefined {
  return typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code?: unknown }).code === 'string'
    ? (err as { code: string }).code
    : undefined;
}

function sanitizePostgrestSearch(value: string): string {
  return value.replace(/[,()%*\\]/g, '').trim().slice(0, 100);
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export type DepartmentSubjectTeacher = DepartmentSubjectTeacherNode;
export type DepartmentSubjectItem = DepartmentSubjectNode;
export type { SubjectClassAssignment };

export interface DepartmentRecord {
  id: string;
  tenant_id: string;
  name: string;
  code: string;
  head_teacher_id: string | null;
  parent_id: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  head_teacher_name?: string | null;
  parent_name?: string | null;
  teacher_count?: number;
  subject_count?: number;
  subject_head_count?: number;
  child_count?: number;
  subject_names?: string[];
  subjects?: DepartmentSubjectItem[];
}

export interface DepartmentPayload {
  name: string;
  code: string;
  head_teacher_id?: string | null;
  parent_id?: string | null;
  description?: string | null;
  is_active?: boolean;
}

export interface DepartmentSubjectCreatePayload {
  name: string;
  code?: string;
  category?: string;
  head_teacher_id?: string | null;
  is_elective?: boolean;
  is_examinable?: boolean;
}

export interface DepartmentFilters {
  search?: string;
  parent_id?: string;
  is_active?: boolean;
  limit?: number;
  offset?: number;
}

export interface DepartmentMemberTeacher {
  id: string;
  name: string;
  email: string | null;
  employee_id?: string | null;
  specialization?: string | null;
  department_id?: string | null;
}

export interface DepartmentDetailData {
  department: DepartmentRecord;
  teachers: DepartmentMemberTeacher[];
  allTeachers: DepartmentMemberTeacher[];
  subjects: DepartmentSubjectItem[];
  children: DepartmentRecord[];
  availableTeachers: DepartmentMemberTeacher[];
  availableSubjects: DepartmentSubjectItem[];
}

interface DepartmentSchemaFlags {
  hasCode: boolean;
  hasParentId: boolean;
  hasIsActive: boolean;
  hasSubjectHeadTeacher: boolean;
  hasSectionStream: boolean;
  hasTeacherQualifications: boolean;
  hasSubjectOfferings: boolean;
}

function isMissingColumnError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42703' || e.code === '42P01') return true;
  const msg = String(e.message || '');
  return (msg.includes('column') || msg.includes('relation')) && msg.includes('does not exist');
}

async function getDepartmentSchemaFlags(
  pool: NonNullable<ReturnType<typeof getPgPool>>
): Promise<DepartmentSchemaFlags> {
  try {
    const [colRes, regRes] = await Promise.all([
      pool.query(
        `SELECT table_name, column_name
           FROM information_schema.columns
          WHERE table_schema = 'public'
            AND (
              (table_name = 'departments' AND column_name = ANY($1::text[]))
              OR (table_name = 'subjects' AND column_name = 'head_teacher_id')
              OR (table_name = 'sections' AND column_name = 'stream_id')
            )`,
        [['code', 'parent_id', 'is_active']]
      ),
      pool.query(
        `SELECT
            to_regclass('public.teacher_subject_qualifications') IS NOT NULL AS has_tsq,
            to_regclass('public.subject_offerings') IS NOT NULL AS has_so`
      ),
    ]);

    const colKeys = new Set(
      colRes.rows.map((r: { table_name: string; column_name: string }) => `${r.table_name}.${r.column_name}`)
    );
    const regRow = (regRes.rows[0] ?? {}) as { has_tsq?: boolean; has_so?: boolean };

    return {
      hasCode: colKeys.has('departments.code'),
      hasParentId: colKeys.has('departments.parent_id'),
      hasIsActive: colKeys.has('departments.is_active'),
      hasSubjectHeadTeacher: colKeys.has('subjects.head_teacher_id'),
      hasSectionStream: colKeys.has('sections.stream_id'),
      hasTeacherQualifications: Boolean(regRow.has_tsq),
      hasSubjectOfferings: Boolean(regRow.has_so),
    };
  } catch {
    return {
      hasCode: false,
      hasParentId: false,
      hasIsActive: false,
      hasSubjectHeadTeacher: false,
      hasSectionStream: false,
      hasTeacherQualifications: false,
      hasSubjectOfferings: false,
    };
  }
}

function extractJoinObject(val: unknown): Record<string, unknown> | null {
  const item = Array.isArray(val) ? val[0] : val;
  return item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
}

function formatTeacherName(first: unknown, last: unknown): string {
  return `${String(first ?? '')} ${String(last ?? '')}`.trim();
}

function normalizeDepartmentRow(d: Record<string, unknown>): DepartmentRecord {
  const teacherJoin = extractJoinObject(d.teachers);
  const parentJoin = extractJoinObject(d.departments);

  const headName =
    (typeof d.head_teacher_name === 'string' && d.head_teacher_name.trim()
      ? d.head_teacher_name.trim()
      : null) ??
    (teacherJoin ? formatTeacherName(teacherJoin.first_name, teacherJoin.last_name) || null : null);

  return {
    id: String(d.id),
    tenant_id: String(d.tenant_id),
    name: String(d.name ?? ''),
    code: d.code ? String(d.code) : '',
    head_teacher_id: d.head_teacher_id ? String(d.head_teacher_id) : null,
    parent_id: d.parent_id ? String(d.parent_id) : null,
    description: d.description ? String(d.description) : null,
    is_active: typeof d.is_active === 'boolean' ? d.is_active : true,
    head_teacher_name: headName,
    parent_name:
      (typeof d.parent_name === 'string' ? d.parent_name : null) ??
      (typeof parentJoin?.name === 'string' ? parentJoin.name : null),
    teacher_count: d.teacher_count !== undefined ? Number(d.teacher_count) : 0,
    subject_count: d.subject_count !== undefined ? Number(d.subject_count) : 0,
    subject_head_count: d.subject_head_count !== undefined ? Number(d.subject_head_count) : 0,
    child_count: d.child_count !== undefined ? Number(d.child_count) : 0,
    subject_names: Array.isArray(d.subject_names) ? d.subject_names.filter(Boolean).map(String) : undefined,
    created_at:
      d.created_at instanceof Date
        ? d.created_at.toISOString()
        : d.created_at
          ? String(d.created_at)
          : '',
    updated_at:
      d.updated_at instanceof Date
        ? d.updated_at.toISOString()
        : d.updated_at
          ? String(d.updated_at)
          : '',
  };
}

async function ensureUniqueCode(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  base: string,
  excludeId?: string
): Promise<string> {
  let candidate = base;
  let suffix = 1;
  while (true) {
    const res = excludeId
      ? await pool.query(
          'SELECT id FROM departments WHERE tenant_id = $1 AND UPPER(code) = UPPER($2) AND id <> $3 LIMIT 1',
          [tenantId, candidate, excludeId]
        )
      : await pool.query(
          'SELECT id FROM departments WHERE tenant_id = $1 AND UPPER(code) = UPPER($2) LIMIT 1',
          [tenantId, candidate]
        );
    if (res.rows.length === 0) return candidate;
    candidate = `${base.slice(0, 12)}${String(suffix).padStart(3, '0')}`;
    suffix++;
  }
}

async function ensureUniqueSubjectCode(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  base: string
): Promise<string> {
  let candidate = base;
  let suffix = 1;
  while (suffix < 500) {
    const res = await pool.query(
      'SELECT id FROM subjects WHERE tenant_id = $1 AND UPPER(code) = UPPER($2) LIMIT 1',
      [tenantId, candidate]
    );
    if (res.rows.length === 0) return candidate;
    candidate = `${base.slice(0, 12)}${String(suffix).padStart(3, '0')}`;
    suffix++;
  }
  return `${base.slice(0, 10)}-${Date.now().toString().slice(-4)}`;
}

async function recordDepartmentAudit(
  pool: NonNullable<ReturnType<typeof getPgPool>> | null,
  tenantId: string,
  actorId: string | null,
  action: string,
  entityId: string,
  newValues?: Record<string, unknown>
): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, $3, 'department', $4, $5)`,
      [tenantId, actorId, action, entityId, newValues ? JSON.stringify(newValues) : null]
    );
  } catch {
    // Audit logging must not block primary department operation if table schema varies
  }
}

function revalidateDepartmentPaths(tenantSlug: string, subjectId?: string): void {
  revalidatePath(`/${tenantSlug}/admin/academics/departments`);
  revalidatePath(`/${tenantSlug}/admin/academics`);
  revalidatePath(`/${tenantSlug}/admin/staff/departments`);
  revalidatePath(`/${tenantSlug}/admin/staff`);
  revalidatePath(`/${tenantSlug}/admin/academics/subjects`);
  if (subjectId) {
    revalidatePath(`/${tenantSlug}/admin/academics/subjects/${subjectId}`);
  }
  revalidatePath(`/${tenantSlug}/admin/subjects`);
  revalidatePath(`/${tenantSlug}/admin/teachers`);
}

interface RawSubjectBuildInput {
  id: string;
  name: string;
  code: string | null;
  category: string | null;
  is_active: boolean;
  department_id: string | null;
  head_teacher_id: string | null;
  head_teacher_name: string | null;
  head_teacher_email: string | null;
  head_teacher_specialization: string | null;
}

interface RawQualificationBuildInput {
  subject_id: string;
  teacher_id: string;
  name: string;
  email: string | null;
  specialization: string | null;
  is_primary: boolean;
  qualification_level: string | null;
}

interface RawOfferingBuildInput {
  offering_id: string;
  subject_id: string;
  teacher_id: string | null;
  teacher_name: string | null;
  teacher_email: string | null;
  teacher_specialization: string | null;
  class_name: string;
  section_name: string;
  stream_name: string | null;
  periods_per_week: number;
}

function assembleSubjectHierarchies(
  rawSubjects: RawSubjectBuildInput[],
  qualifications: RawQualificationBuildInput[],
  offerings: RawOfferingBuildInput[]
): {
  allSubjects: DepartmentSubjectItem[];
  subjectsByDept: Map<string, DepartmentSubjectItem[]>;
} {
  const qualBySubject = new Map<string, RawQualificationBuildInput[]>();
  for (const q of qualifications) {
    const arr = qualBySubject.get(q.subject_id) ?? [];
    arr.push(q);
    qualBySubject.set(q.subject_id, arr);
  }

  const offeringsBySubject = new Map<string, RawOfferingBuildInput[]>();
  for (const off of offerings) {
    const arr = offeringsBySubject.get(off.subject_id) ?? [];
    arr.push(off);
    offeringsBySubject.set(off.subject_id, arr);
  }

  const allSubjects: DepartmentSubjectItem[] = [];
  const subjectsByDept = new Map<string, DepartmentSubjectItem[]>();

  for (const subj of rawSubjects) {
    const teacherMap = new Map<string, DepartmentSubjectTeacher>();

    // 1. Ensure Subject Head appears in the subject's teacher team if assigned
    if (subj.head_teacher_id && subj.head_teacher_name) {
      teacherMap.set(subj.head_teacher_id, {
        teacher_id: subj.head_teacher_id,
        name: subj.head_teacher_name,
        email: subj.head_teacher_email,
        specialization: subj.head_teacher_specialization,
        is_subject_head: true,
        is_primary: true,
        qualification_level: null,
        class_assignments: [],
      });
    }

    // 2. Merge qualified/assigned teachers for this subject
    for (const q of qualBySubject.get(subj.id) ?? []) {
      const existing = teacherMap.get(q.teacher_id);
      if (existing) {
        existing.is_primary = existing.is_primary || q.is_primary;
        existing.qualification_level = q.qualification_level ?? existing.qualification_level;
      } else {
        teacherMap.set(q.teacher_id, {
          teacher_id: q.teacher_id,
          name: q.name,
          email: q.email,
          specialization: q.specialization,
          is_subject_head: subj.head_teacher_id === q.teacher_id,
          is_primary: q.is_primary,
          qualification_level: q.qualification_level,
          class_assignments: [],
        });
      }
    }

    // 3. Merge active class allocations (one teacher teaches one class per subject)
    const subjectOfferings = offeringsBySubject.get(subj.id) ?? [];
    const seenOfferingIds = new Set<string>();
    for (const off of subjectOfferings) {
      seenOfferingIds.add(off.offering_id);
      if (!off.teacher_id || !off.teacher_name) continue;

      const classLabel =
        formatSectionDisplayName(off.class_name, off.section_name, off.stream_name) || 'Assigned Class';

      let teacherEntry = teacherMap.get(off.teacher_id);
      if (!teacherEntry) {
        teacherEntry = {
          teacher_id: off.teacher_id,
          name: off.teacher_name,
          email: off.teacher_email,
          specialization: off.teacher_specialization,
          is_subject_head: subj.head_teacher_id === off.teacher_id,
          is_primary: false,
          qualification_level: null,
          class_assignments: [],
        };
        teacherMap.set(off.teacher_id, teacherEntry);
      }

      if (!teacherEntry.class_assignments.some((ca) => ca.offering_id === off.offering_id)) {
        teacherEntry.class_assignments.push({
          offering_id: off.offering_id,
          class_label: classLabel,
          periods_per_week: off.periods_per_week,
        });
      }
    }

    const assignedTeachers = Array.from(teacherMap.values())
      .map((t) => ({
        ...t,
        class_assignments: [...t.class_assignments].sort((a, b) =>
          a.class_label.localeCompare(b.class_label, undefined, { numeric: true, sensitivity: 'base' })
        ),
      }))
      .sort((a, b) => {
        if (a.is_subject_head !== b.is_subject_head) return a.is_subject_head ? -1 : 1;
        if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    const item: DepartmentSubjectItem = {
      id: subj.id,
      name: subj.name,
      code: subj.code,
      category: subj.category,
      is_active: subj.is_active,
      department_id: subj.department_id,
      head_teacher_id: subj.head_teacher_id,
      head_teacher_name: subj.head_teacher_name,
      assigned_teachers: assignedTeachers,
      class_count: seenOfferingIds.size,
    };

    allSubjects.push(item);
    if (subj.department_id) {
      const list = subjectsByDept.get(subj.department_id) ?? [];
      list.push(item);
      subjectsByDept.set(subj.department_id, list);
    }
  }

  return { allSubjects, subjectsByDept };
}

async function loadTenantSubjectHierarchiesPg(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  schema: DepartmentSchemaFlags
) {
  const headSelect = schema.hasSubjectHeadTeacher
    ? `s.head_teacher_id,
       TRIM(COALESCE(sh.first_name, '') || ' ' || COALESCE(sh.last_name, '')) AS head_teacher_name,
       sh.email AS head_teacher_email,
       sh.specialization AS head_teacher_specialization`
    : `NULL::uuid AS head_teacher_id,
       NULL::text AS head_teacher_name,
       NULL::text AS head_teacher_email,
       NULL::text AS head_teacher_specialization`;

  const headJoin = schema.hasSubjectHeadTeacher
    ? `LEFT JOIN teachers sh ON sh.id = s.head_teacher_id AND sh.tenant_id = s.tenant_id AND sh.is_active = true`
    : '';

  const streamExpr = schema.hasSectionStream
    ? 'COALESCE(sec.stream_id, so.stream_id)'
    : 'so.stream_id';

  const currentYearRes = await pool.query(
    `SELECT id FROM academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
    [tenantId]
  );
  const currentAcademicYearId = (currentYearRes.rows[0]?.id as string | undefined) ?? null;

  const [subjectsRes, qualRes, offeringsRes, directTeachersRes] = await Promise.all([
    pool.query(
      `SELECT s.id, s.name, s.code, s.category, s.is_active, s.department_id, ${headSelect}
         FROM subjects s
         ${headJoin}
        WHERE s.tenant_id = $1 AND s.is_active = true
        ORDER BY s.name ASC`,
      [tenantId]
    ),
    schema.hasTeacherQualifications
      ? pool.query(
          `SELECT tsq.subject_id, tsq.teacher_id, tsq.is_primary, tsq.qualification_level,
                  t.first_name, t.last_name, t.email, t.specialization
             FROM teacher_subject_qualifications tsq
             JOIN teachers t ON t.id = tsq.teacher_id AND t.tenant_id = tsq.tenant_id
            WHERE tsq.tenant_id = $1 AND t.is_active = true
            ORDER BY tsq.is_primary DESC, t.first_name ASC, t.last_name ASC`,
          [tenantId]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    schema.hasSubjectOfferings
      ? pool.query(
          `SELECT so.id AS offering_id, so.subject_id, so.teacher_id, so.periods_per_week,
                  cl.name AS class_name, sec.name AS section_name, cs.name AS stream_name,
                  te.first_name, te.last_name, te.email AS teacher_email, te.specialization AS teacher_specialization
             FROM subject_offerings so
             JOIN sections sec ON sec.id = so.section_id AND sec.tenant_id = so.tenant_id
             JOIN classes cl ON cl.id = sec.class_id AND cl.tenant_id = sec.tenant_id
             LEFT JOIN curriculum_streams cs ON cs.id = ${streamExpr} AND cs.tenant_id = so.tenant_id
             LEFT JOIN teachers te ON te.id = so.teacher_id AND te.tenant_id = so.tenant_id AND te.is_active = true
            WHERE so.tenant_id = $1
              AND so.status = 'active'
              ${currentAcademicYearId ? 'AND so.academic_year_id = $2' : ''}
            ORDER BY cl.sort_order ASC, sec.name ASC`,
          currentAcademicYearId ? [tenantId, currentAcademicYearId] : [tenantId]
        )
      : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    pool.query(
      `SELECT id, department_id FROM teachers WHERE tenant_id = $1 AND is_active = true AND department_id IS NOT NULL`,
      [tenantId]
    ),
  ]);

  const rawSubjects: RawSubjectBuildInput[] = subjectsRes.rows.map((r: Record<string, unknown>) => ({
    id: String(r.id),
    name: String(r.name ?? ''),
    code: typeof r.code === 'string' ? r.code : null,
    category: typeof r.category === 'string' ? r.category : null,
    is_active: Boolean(r.is_active ?? true),
    department_id: typeof r.department_id === 'string' ? r.department_id : null,
    head_teacher_id: typeof r.head_teacher_id === 'string' ? r.head_teacher_id : null,
    head_teacher_name:
      typeof r.head_teacher_name === 'string' && r.head_teacher_name.trim()
        ? r.head_teacher_name.trim()
        : null,
    head_teacher_email: typeof r.head_teacher_email === 'string' ? r.head_teacher_email : null,
    head_teacher_specialization:
      typeof r.head_teacher_specialization === 'string' ? r.head_teacher_specialization : null,
  }));

  const rawQuals: RawQualificationBuildInput[] = qualRes.rows.map((q: Record<string, unknown>) => ({
    subject_id: String(q.subject_id),
    teacher_id: String(q.teacher_id),
    name: formatTeacherName(q.first_name, q.last_name),
    email: typeof q.email === 'string' ? q.email : null,
    specialization: typeof q.specialization === 'string' ? q.specialization : null,
    is_primary: Boolean(q.is_primary),
    qualification_level: typeof q.qualification_level === 'string' ? q.qualification_level : null,
  }));

  const rawOfferings: RawOfferingBuildInput[] = offeringsRes.rows.map((o: Record<string, unknown>) => ({
    offering_id: String(o.offering_id),
    subject_id: String(o.subject_id),
    teacher_id: typeof o.teacher_id === 'string' ? o.teacher_id : null,
    teacher_name: o.teacher_id ? formatTeacherName(o.first_name, o.last_name) || null : null,
    teacher_email: typeof o.teacher_email === 'string' ? o.teacher_email : null,
    teacher_specialization:
      typeof o.teacher_specialization === 'string' ? o.teacher_specialization : null,
    class_name: String(o.class_name ?? ''),
    section_name: String(o.section_name ?? ''),
    stream_name: typeof o.stream_name === 'string' ? o.stream_name : null,
    periods_per_week: Number(o.periods_per_week ?? 4),
  }));

  const directTeacherIdsByDept = new Map<string, Set<string>>();
  for (const row of directTeachersRes.rows as Array<{ id: string; department_id: string }>) {
    const set = directTeacherIdsByDept.get(row.department_id) ?? new Set<string>();
    set.add(row.id);
    directTeacherIdsByDept.set(row.department_id, set);
  }

  const { allSubjects, subjectsByDept } = assembleSubjectHierarchies(rawSubjects, rawQuals, rawOfferings);
  return { allSubjects, subjectsByDept, directTeacherIdsByDept };
}

async function loadTenantSubjectHierarchiesSupabase(
  admin: ReturnType<typeof createAdminClient>,
  tenantId: string
) {
  const { data: currentYear } = await admin
    .from('academic_years')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('is_current', true)
    .maybeSingle();

  let subjectsQuery = await admin
    .from('subjects')
    .select('id, name, code, category, is_active, department_id, head_teacher_id')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('name');

  if (subjectsQuery.error && isMissingColumnError(subjectsQuery.error)) {
    subjectsQuery = (await admin
      .from('subjects')
      .select('id, name, code, category, is_active, department_id')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name')) as typeof subjectsQuery;
  }

  const [teachersRes, qualRes, offeringsRes] = await Promise.all([
    admin
      .from('teachers')
      .select('id, first_name, last_name, email, specialization, department_id')
      .eq('tenant_id', tenantId)
      .eq('is_active', true),
    admin
      .from('teacher_subject_qualifications')
      .select('subject_id, teacher_id, is_primary, qualification_level')
      .eq('tenant_id', tenantId),
    (() => {
      let q = admin
        .from('subject_offerings')
        .select(
          'id, subject_id, teacher_id, periods_per_week, sections(name, classes(name), curriculum_streams(name)), curriculum_streams(name)'
        )
        .eq('tenant_id', tenantId)
        .eq('status', 'active');
      if (currentYear?.id) q = q.eq('academic_year_id', currentYear.id);
      return q;
    })(),
  ]);

  const teacherLookup = new Map<
    string,
    { id: string; name: string; email: string | null; specialization: string | null; department_id: string | null }
  >();
  const directTeacherIdsByDept = new Map<string, Set<string>>();

  for (const t of (teachersRes.data || []) as Record<string, unknown>[]) {
    const id = String(t.id);
    const deptId = typeof t.department_id === 'string' ? t.department_id : null;
    teacherLookup.set(id, {
      id,
      name: formatTeacherName(t.first_name, t.last_name),
      email: typeof t.email === 'string' ? t.email : null,
      specialization: typeof t.specialization === 'string' ? t.specialization : null,
      department_id: deptId,
    });
    if (deptId) {
      const set = directTeacherIdsByDept.get(deptId) ?? new Set<string>();
      set.add(id);
      directTeacherIdsByDept.set(deptId, set);
    }
  }

  const rawSubjects: RawSubjectBuildInput[] = ((subjectsQuery.data || []) as Record<string, unknown>[]).map((s) => {
    const headId = typeof s.head_teacher_id === 'string' ? s.head_teacher_id : null;
    const headTeacher = headId ? teacherLookup.get(headId) : undefined;
    return {
      id: String(s.id),
      name: String(s.name ?? ''),
      code: typeof s.code === 'string' ? s.code : null,
      category: typeof s.category === 'string' ? s.category : null,
      is_active: Boolean(s.is_active ?? true),
      department_id: typeof s.department_id === 'string' ? s.department_id : null,
      head_teacher_id: headTeacher ? headTeacher.id : headId,
      head_teacher_name: headTeacher ? headTeacher.name : null,
      head_teacher_email: headTeacher ? headTeacher.email : null,
      head_teacher_specialization: headTeacher ? headTeacher.specialization : null,
    };
  });

  const rawQuals: RawQualificationBuildInput[] = [];
  if (!qualRes.error) {
    for (const q of (qualRes.data || []) as Record<string, unknown>[]) {
      const tId = String(q.teacher_id);
      const tInfo = teacherLookup.get(tId);
      if (!tInfo) continue;
      rawQuals.push({
        subject_id: String(q.subject_id),
        teacher_id: tId,
        name: tInfo.name,
        email: tInfo.email,
        specialization: tInfo.specialization,
        is_primary: Boolean(q.is_primary),
        qualification_level: typeof q.qualification_level === 'string' ? q.qualification_level : null,
      });
    }
  }

  // Retry offerings without sections.curriculum_streams if 075 wasn't applied yet
  let offeringRows = offeringsRes.data as Record<string, unknown>[] | null;
  if (offeringsRes.error && isMissingColumnError(offeringsRes.error)) {
    let qFallback = admin
      .from('subject_offerings')
      .select('id, subject_id, teacher_id, periods_per_week, sections(name, classes(name)), curriculum_streams(name)')
      .eq('tenant_id', tenantId)
      .eq('status', 'active');
    if (currentYear?.id) qFallback = qFallback.eq('academic_year_id', currentYear.id);
    const retry = await qFallback;
    offeringRows = (retry.data || []) as Record<string, unknown>[];
  }

  const rawOfferings: RawOfferingBuildInput[] = (offeringRows || []).map((o) => {
    const secJoin = extractJoinObject(o.sections);
    const clsJoin = secJoin ? extractJoinObject(secJoin.classes) : null;
    const secStreamJoin = secJoin ? extractJoinObject(secJoin.curriculum_streams) : null;
    const soStreamJoin = extractJoinObject(o.curriculum_streams);
    const tId = typeof o.teacher_id === 'string' ? o.teacher_id : null;
    const tInfo = tId ? teacherLookup.get(tId) : undefined;
    return {
      offering_id: String(o.id),
      subject_id: String(o.subject_id),
      teacher_id: tId,
      teacher_name: tInfo ? tInfo.name : null,
      teacher_email: tInfo ? tInfo.email : null,
      teacher_specialization: tInfo ? tInfo.specialization : null,
      class_name: typeof clsJoin?.name === 'string' ? clsJoin.name : '',
      section_name: typeof secJoin?.name === 'string' ? secJoin.name : '',
      stream_name:
        (typeof secStreamJoin?.name === 'string' ? secStreamJoin.name : null) ??
        (typeof soStreamJoin?.name === 'string' ? soStreamJoin.name : null),
      periods_per_week: Number(o.periods_per_week ?? 4),
    };
  });

  const { allSubjects, subjectsByDept } = assembleSubjectHierarchies(rawSubjects, rawQuals, rawOfferings);
  return { allSubjects, subjectsByDept, directTeacherIdsByDept };
}

function enrichDepartmentWithHierarchy(
  dept: DepartmentRecord,
  subjectsByDept: Map<string, DepartmentSubjectItem[]>,
  directTeacherIdsByDept: Map<string, Set<string>>
): DepartmentRecord {
  const deptSubjects = subjectsByDept.get(dept.id) ?? [];
  const teacherIds = new Set<string>(directTeacherIdsByDept.get(dept.id) ?? []);
  if (dept.head_teacher_id) {
    teacherIds.add(dept.head_teacher_id);
  }
  let subjectHeadCount = 0;
  for (const s of deptSubjects) {
    if (s.head_teacher_id) {
      subjectHeadCount++;
      teacherIds.add(s.head_teacher_id);
    }
    for (const t of s.assigned_teachers) {
      teacherIds.add(t.teacher_id);
    }
  }

  return {
    ...dept,
    subjects: deptSubjects,
    subject_count: deptSubjects.length,
    subject_head_count: subjectHeadCount,
    teacher_count: teacherIds.size,
    subject_names: deptSubjects.slice(0, 8).map((s) => s.name),
  };
}

// ─────────────────────────────────────────────────────────────
// ACTION: getDepartments
// ─────────────────────────────────────────────────────────────

export async function getDepartments(
  tenantSlug: string,
  filters: DepartmentFilters = {}
): Promise<{ success: boolean; data: DepartmentRecord[]; total: number; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.directory.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);
      const conditions: string[] = ['d.tenant_id = $1'];
      const params: unknown[] = [tenantId];
      let pIdx = 2;

      if (filters.search) {
        if (schema.hasCode) {
          conditions.push(
            `(d.name ILIKE $${pIdx} OR d.code ILIKE $${pIdx} OR d.description ILIKE $${pIdx})`
          );
        } else {
          conditions.push(`(d.name ILIKE $${pIdx} OR d.description ILIKE $${pIdx})`);
        }
        params.push(`%${filters.search}%`);
        pIdx++;
      }
      if (filters.parent_id && schema.hasParentId) {
        if (filters.parent_id === 'root') {
          conditions.push('d.parent_id IS NULL');
        } else {
          conditions.push(`d.parent_id = $${pIdx}`);
          params.push(filters.parent_id);
          pIdx++;
        }
      }
      if (filters.is_active !== undefined && schema.hasIsActive) {
        conditions.push(`d.is_active = $${pIdx}`);
        params.push(filters.is_active);
        pIdx++;
      }

      const where = conditions.join(' AND ');
      const limit = Math.min(Math.max(filters.limit ?? 100, 1), 500);
      const offset = Math.max(filters.offset ?? 0, 0);

      const parentSelect = schema.hasParentId
        ? 'p.name AS parent_name,'
        : 'NULL::text AS parent_name,';
      const childCountSelect = schema.hasParentId
        ? '(SELECT COUNT(*) FROM departments c WHERE c.parent_id = d.id AND c.tenant_id = d.tenant_id) AS child_count,'
        : '0 AS child_count,';
      const parentJoin = schema.hasParentId
        ? 'LEFT JOIN departments p ON p.id = d.parent_id AND p.tenant_id = d.tenant_id'
        : '';

      const [countRes, dataRes, hierarchy] = await Promise.all([
        pool.query(`SELECT COUNT(*) FROM departments d WHERE ${where}`, params),
        pool.query(
          `SELECT
              d.*,
              TRIM(COALESCE(ht.first_name, '') || ' ' || COALESCE(ht.last_name, '')) AS head_teacher_name,
              ${parentSelect}
              ${childCountSelect}
              0 AS teacher_count,
              0 AS subject_count
            FROM departments d
            LEFT JOIN teachers ht ON ht.id = d.head_teacher_id AND ht.tenant_id = d.tenant_id
            ${parentJoin}
            WHERE ${where}
            ORDER BY d.name ASC
            LIMIT $${pIdx} OFFSET $${pIdx + 1}`,
          [...params, limit, offset]
        ),
        loadTenantSubjectHierarchiesPg(pool, tenantId, schema),
      ]);

      const total = parseInt(countRes.rows[0].count, 10) || 0;
      const enriched = dataRes.rows
        .map(normalizeDepartmentRow)
        .map((d) =>
          enrichDepartmentWithHierarchy(d, hierarchy.subjectsByDept, hierarchy.directTeacherIdsByDept)
        );

      return { success: true, data: enriched, total };
    }

    const admin = createAdminClient();
    const runFallback = async (withExtendedColumns: boolean) => {
      let query = admin
        .from('departments')
        .select(
          withExtendedColumns
            ? `*, teachers!head_teacher_id(first_name, last_name), departments!parent_id(name)`
            : `*, teachers!head_teacher_id(first_name, last_name)`,
          { count: 'exact' }
        )
        .eq('tenant_id', tenantId)
        .order('name');

      if (filters.search) {
        const safeSearch = sanitizePostgrestSearch(filters.search);
        if (safeSearch) {
          query = withExtendedColumns
            ? query.or(`name.ilike.%${safeSearch}%,code.ilike.%${safeSearch}%`)
            : query.ilike('name', `%${safeSearch}%`);
        }
      }
      if (filters.parent_id && withExtendedColumns) {
        query =
          filters.parent_id === 'root'
            ? query.is('parent_id', null)
            : query.eq('parent_id', filters.parent_id);
      }
      if (filters.is_active !== undefined && withExtendedColumns) {
        query = query.eq('is_active', filters.is_active);
      }
      if (filters.limit) query = query.limit(filters.limit);
      return query;
    };

    let { data, count, error } = await runFallback(true);
    if (error && isMissingColumnError(error)) {
      ({ data, count, error } = await runFallback(false));
    }
    if (error) throw error;

    const normalized = ((data || []) as unknown as Record<string, unknown>[]).map(normalizeDepartmentRow);
    const hierarchy = await loadTenantSubjectHierarchiesSupabase(admin, tenantId);

    const childCountMap = new Map<string, number>();
    for (const d of normalized) {
      if (d.parent_id) {
        childCountMap.set(d.parent_id, (childCountMap.get(d.parent_id) ?? 0) + 1);
      }
    }

    const enriched = normalized.map((d) => ({
      ...enrichDepartmentWithHierarchy(d, hierarchy.subjectsByDept, hierarchy.directTeacherIdsByDept),
      child_count: childCountMap.get(d.id) ?? 0,
    }));

    return { success: true, data: enriched, total: count || enriched.length };
  } catch (err: unknown) {
    console.error('getDepartments error:', err);
    return { success: false, data: [], total: 0, error: getErrorMessage(err, 'Failed to load departments.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getDepartmentById
// ─────────────────────────────────────────────────────────────

export async function getDepartmentById(
  tenantSlug: string,
  departmentId: string
): Promise<{ success: boolean; data?: DepartmentRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.directory.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);
      const parentSelect = schema.hasParentId
        ? 'p.name AS parent_name,'
        : 'NULL::text AS parent_name,';
      const parentJoin = schema.hasParentId
        ? 'LEFT JOIN departments p ON p.id = d.parent_id AND p.tenant_id = d.tenant_id'
        : '';

      const res = await pool.query(
        `SELECT d.*,
            TRIM(COALESCE(ht.first_name, '') || ' ' || COALESCE(ht.last_name, '')) AS head_teacher_name,
            ${parentSelect}
            (SELECT COUNT(*) FROM teachers t WHERE t.department_id = d.id AND t.tenant_id = d.tenant_id AND t.is_active = true) AS teacher_count,
            (SELECT COUNT(*) FROM subjects s WHERE s.department_id = d.id AND s.tenant_id = d.tenant_id AND s.is_active = true) AS subject_count
          FROM departments d
          LEFT JOIN teachers ht ON ht.id = d.head_teacher_id AND ht.tenant_id = d.tenant_id
          ${parentJoin}
          WHERE d.id = $1 AND d.tenant_id = $2`,
        [departmentId, tenantId]
      );
      if (res.rows.length === 0) return { success: false, error: 'Department not found.' };
      return { success: true, data: normalizeDepartmentRow(res.rows[0]) };
    }

    const admin = createAdminClient();
    let { data, error } = await admin
      .from('departments')
      .select('*, teachers!head_teacher_id(first_name, last_name), departments!parent_id(name)')
      .eq('id', departmentId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error && isMissingColumnError(error)) {
      ({ data, error } = await admin
        .from('departments')
        .select('*, teachers!head_teacher_id(first_name, last_name)')
        .eq('id', departmentId)
        .eq('tenant_id', tenantId)
        .maybeSingle());
    }
    if (error) throw error;
    if (!data) return { success: false, error: 'Department not found.' };
    return { success: true, data: normalizeDepartmentRow(data) };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to load department.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getDepartmentDetail (Subjects / Sub-departments & Teachers)
// ─────────────────────────────────────────────────────────────

export async function getDepartmentDetail(
  tenantSlug: string,
  departmentId: string
): Promise<{ success: boolean; data?: DepartmentDetailData; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.directory.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;

    const deptRes = await getDepartmentById(tenantSlug, departmentId);
    if (!deptRes.success || !deptRes.data) {
      return { success: false, error: deptRes.error || 'Department not found.' };
    }

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);
      const [teachersRes, hierarchy, childrenRes] = await Promise.all([
        pool.query(
          `SELECT id, first_name, last_name, email, employee_id, specialization, department_id
             FROM teachers
            WHERE tenant_id = $1 AND is_active = true
            ORDER BY first_name ASC, last_name ASC`,
          [tenantId]
        ),
        loadTenantSubjectHierarchiesPg(pool, tenantId, schema),
        schema.hasParentId
          ? pool.query(
              `SELECT d.*,
                  TRIM(COALESCE(ht.first_name, '') || ' ' || COALESCE(ht.last_name, '')) AS head_teacher_name,
                  (SELECT COUNT(*) FROM teachers t WHERE t.department_id = d.id AND t.tenant_id = d.tenant_id AND t.is_active = true) AS teacher_count,
                  (SELECT COUNT(*) FROM subjects s WHERE s.department_id = d.id AND s.tenant_id = d.tenant_id AND s.is_active = true) AS subject_count
                 FROM departments d
                 LEFT JOIN teachers ht ON ht.id = d.head_teacher_id AND ht.tenant_id = d.tenant_id
                WHERE d.tenant_id = $1 AND d.parent_id = $2
                ORDER BY d.name ASC`,
              [tenantId, departmentId]
            )
          : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      ]);

      const allTeachers: DepartmentMemberTeacher[] = teachersRes.rows.map((t: Record<string, unknown>) => ({
        id: String(t.id),
        name: formatTeacherName(t.first_name, t.last_name),
        email: typeof t.email === 'string' ? t.email : null,
        employee_id: typeof t.employee_id === 'string' ? t.employee_id : null,
        specialization: typeof t.specialization === 'string' ? t.specialization : null,
        department_id: typeof t.department_id === 'string' ? t.department_id : null,
      }));

      const deptEnriched = enrichDepartmentWithHierarchy(
        deptRes.data,
        hierarchy.subjectsByDept,
        hierarchy.directTeacherIdsByDept
      );

      const deptSubjects = deptEnriched.subjects ?? [];
      const memberIds = new Set<string>(hierarchy.directTeacherIdsByDept.get(departmentId) ?? []);
      if (deptEnriched.head_teacher_id) memberIds.add(deptEnriched.head_teacher_id);
      for (const s of deptSubjects) {
        if (s.head_teacher_id) memberIds.add(s.head_teacher_id);
        for (const t of s.assigned_teachers) memberIds.add(t.teacher_id);
      }

      return {
        success: true,
        data: {
          department: deptEnriched,
          teachers: allTeachers.filter((t) => memberIds.has(t.id)),
          allTeachers,
          availableTeachers: allTeachers.filter((t) => t.department_id !== departmentId),
          subjects: deptSubjects,
          availableSubjects: hierarchy.allSubjects.filter((s) => s.department_id !== departmentId),
          children: childrenRes.rows.map(normalizeDepartmentRow),
        },
      };
    }

    const admin = createAdminClient();
    const [teachersRes, hierarchy, childrenRes] = await Promise.all([
      admin
        .from('teachers')
        .select('id, first_name, last_name, email, employee_id, specialization, department_id')
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .order('first_name'),
      loadTenantSubjectHierarchiesSupabase(admin, tenantId),
      admin
        .from('departments')
        .select('*, teachers!head_teacher_id(first_name, last_name)')
        .eq('tenant_id', tenantId)
        .eq('parent_id', departmentId)
        .order('name'),
    ]);

    const allTeachers: DepartmentMemberTeacher[] = ((teachersRes.data || []) as Record<string, unknown>[]).map(
      (t) => ({
        id: String(t.id),
        name: formatTeacherName(t.first_name, t.last_name),
        email: typeof t.email === 'string' ? t.email : null,
        employee_id: typeof t.employee_id === 'string' ? t.employee_id : null,
        specialization: typeof t.specialization === 'string' ? t.specialization : null,
        department_id: typeof t.department_id === 'string' ? t.department_id : null,
      })
    );

    const deptEnriched = enrichDepartmentWithHierarchy(
      deptRes.data,
      hierarchy.subjectsByDept,
      hierarchy.directTeacherIdsByDept
    );

    const deptSubjects = deptEnriched.subjects ?? [];
    const memberIds = new Set<string>(hierarchy.directTeacherIdsByDept.get(departmentId) ?? []);
    if (deptEnriched.head_teacher_id) memberIds.add(deptEnriched.head_teacher_id);
    for (const s of deptSubjects) {
      if (s.head_teacher_id) memberIds.add(s.head_teacher_id);
      for (const t of s.assigned_teachers) memberIds.add(t.teacher_id);
    }

    const children =
      childrenRes.error && isMissingColumnError(childrenRes.error)
        ? []
        : ((childrenRes.data || []) as Record<string, unknown>[]).map(normalizeDepartmentRow);

    return {
      success: true,
      data: {
        department: deptEnriched,
        teachers: allTeachers.filter((t) => memberIds.has(t.id)),
        allTeachers,
        availableTeachers: allTeachers.filter((t) => t.department_id !== departmentId),
        subjects: deptSubjects,
        availableSubjects: hierarchy.allSubjects.filter((s) => s.department_id !== departmentId),
        children,
      },
    };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to load department details.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: createDepartment
// ─────────────────────────────────────────────────────────────

export async function createDepartment(
  tenantSlug: string,
  payload: DepartmentPayload
): Promise<{ success: boolean; department?: DepartmentRecord; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const trimmedName = payload.name?.trim();
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 120) {
      return { success: false, error: 'Department name must be between 2 and 120 characters.' };
    }

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);

      if (payload.parent_id && schema.hasParentId) {
        const parentCheck = await pool.query(
          'SELECT id FROM departments WHERE id = $1 AND tenant_id = $2 LIMIT 1',
          [payload.parent_id, tenantId]
        );
        if (parentCheck.rows.length === 0) {
          return { success: false, error: 'Selected parent department does not belong to this school.' };
        }
      }

      if (payload.head_teacher_id) {
        const teacherCheck = await pool.query(
          'SELECT id FROM teachers WHERE id = $1 AND tenant_id = $2 AND is_active = true LIMIT 1',
          [payload.head_teacher_id, tenantId]
        );
        if (teacherCheck.rows.length === 0) {
          return { success: false, error: 'Selected Head of Department must be an active teacher in this school.' };
        }
      }

      const cols: string[] = ['tenant_id', 'name', 'head_teacher_id', 'description'];
      const values: unknown[] = [
        tenantId,
        trimmedName,
        payload.head_teacher_id || null,
        payload.description?.trim() || null,
      ];

      if (schema.hasCode) {
        const baseCode = normalizeDepartmentCode(payload.code, trimmedName);
        const code = await ensureUniqueCode(pool, tenantId, baseCode);
        cols.push('code');
        values.push(code);
      }
      if (schema.hasParentId) {
        cols.push('parent_id');
        values.push(payload.parent_id || null);
      }
      if (schema.hasIsActive) {
        cols.push('is_active');
        values.push(payload.is_active ?? true);
      }

      const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
      const res = await pool.query(
        `INSERT INTO departments (${cols.join(', ')}) VALUES (${placeholders}) RETURNING *`,
        values
      );

      const department = normalizeDepartmentRow(res.rows[0]);
      await recordDepartmentAudit(pool, tenantId, actorId, 'department.created', department.id, {
        name: department.name,
        code: department.code,
      });

      revalidateDepartmentPaths(tenantSlug);
      return { success: true, department };
    }

    const admin = createAdminClient();
    const baseCode = normalizeDepartmentCode(payload.code, trimmedName);

    if (payload.parent_id) {
      const { data: parent } = await admin
        .from('departments')
        .select('id')
        .eq('id', payload.parent_id)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (!parent) {
        return { success: false, error: 'Selected parent department does not belong to this school.' };
      }
    }

    if (payload.head_teacher_id) {
      const { data: hod } = await admin
        .from('teachers')
        .select('id')
        .eq('id', payload.head_teacher_id)
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .maybeSingle();
      if (!hod) {
        return { success: false, error: 'Selected Head of Department must be an active teacher in this school.' };
      }
    }

    let { data, error } = await admin
      .from('departments')
      .insert({
        tenant_id: tenantId,
        name: trimmedName,
        code: baseCode,
        head_teacher_id: payload.head_teacher_id || null,
        parent_id: payload.parent_id || null,
        description: payload.description?.trim() || null,
        is_active: payload.is_active ?? true,
      })
      .select('*')
      .single();

    if (error && isMissingColumnError(error)) {
      ({ data, error } = await admin
        .from('departments')
        .insert({
          tenant_id: tenantId,
          name: trimmedName,
          head_teacher_id: payload.head_teacher_id || null,
          description: payload.description?.trim() || null,
        })
        .select('*')
        .single());
    }

    if (error) throw error;

    revalidateDepartmentPaths(tenantSlug);
    return { success: true, department: normalizeDepartmentRow(data) };
  } catch (err: unknown) {
    console.error('createDepartment error:', err);
    if (getErrorCode(err) === '23505') {
      return { success: false, error: 'A department with that name or code already exists in this school.' };
    }
    return { success: false, error: getErrorMessage(err, 'Failed to create department.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: updateDepartment
// ─────────────────────────────────────────────────────────────

export async function updateDepartment(
  tenantSlug: string,
  departmentId: string,
  payload: Partial<DepartmentPayload>
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    if (payload.name !== undefined) {
      const trimmedName = payload.name.trim();
      if (trimmedName.length < 2 || trimmedName.length > 120) {
        return { success: false, error: 'Department name must be between 2 and 120 characters.' };
      }
    }

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);

      if (payload.parent_id && schema.hasParentId) {
        if (payload.parent_id === departmentId) {
          return { success: false, error: 'A department cannot be its own parent.' };
        }
        const allDeptsRes = await pool.query(
          'SELECT id, parent_id FROM departments WHERE tenant_id = $1',
          [tenantId]
        );
        const parentMap = new Map<string, string | null>(
          allDeptsRes.rows.map((r: { id: string; parent_id: string | null }) => [r.id, r.parent_id])
        );
        if (!parentMap.has(payload.parent_id)) {
          return { success: false, error: 'Selected parent department does not belong to this school.' };
        }
        if (wouldCreateDepartmentCycle(departmentId, payload.parent_id, parentMap)) {
          return { success: false, error: 'Cannot set parent: this would create a circular hierarchy.' };
        }
      }

      if (payload.head_teacher_id) {
        const teacherCheck = await pool.query(
          'SELECT id FROM teachers WHERE id = $1 AND tenant_id = $2 AND is_active = true LIMIT 1',
          [payload.head_teacher_id, tenantId]
        );
        if (teacherCheck.rows.length === 0) {
          return { success: false, error: 'Selected Head of Department must be an active teacher in this school.' };
        }
      }

      const sets: string[] = ['updated_at = NOW()'];
      const params: unknown[] = [];
      let pIdx = 1;

      if (payload.name !== undefined) {
        sets.push(`name = $${pIdx++}`);
        params.push(payload.name.trim());
      }
      if (payload.code !== undefined && schema.hasCode) {
        const trimmedCode = payload.code.trim();
        if (trimmedCode) {
          const normalizedCode = normalizeDepartmentCode(trimmedCode, payload.name || 'DEPT');
          sets.push(`code = $${pIdx++}`);
          params.push(normalizedCode);
        }
      }
      if (payload.head_teacher_id !== undefined) {
        sets.push(`head_teacher_id = $${pIdx++}`);
        params.push(payload.head_teacher_id || null);
      }
      if (payload.parent_id !== undefined && schema.hasParentId) {
        sets.push(`parent_id = $${pIdx++}`);
        params.push(payload.parent_id || null);
      }
      if (payload.description !== undefined) {
        sets.push(`description = $${pIdx++}`);
        params.push(payload.description?.trim() || null);
      }
      if (payload.is_active !== undefined && schema.hasIsActive) {
        sets.push(`is_active = $${pIdx++}`);
        params.push(payload.is_active);
      }

      params.push(departmentId, tenantId);
      const updateRes = await pool.query(
        `UPDATE departments SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1} RETURNING id`,
        params
      );

      if (updateRes.rows.length === 0) {
        return { success: false, error: 'Department not found.' };
      }

      await recordDepartmentAudit(pool, tenantId, actorId, 'department.updated', departmentId, payload);
      revalidateDepartmentPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    if (payload.parent_id) {
      if (payload.parent_id === departmentId) {
        return { success: false, error: 'A department cannot be its own parent.' };
      }
      const { data: allDepts } = await admin
        .from('departments')
        .select('id, parent_id')
        .eq('tenant_id', tenantId);
      const parentMap = new Map<string, string | null>(
        ((allDepts || []) as Array<{ id: string; parent_id: string | null }>).map((r) => [
          r.id,
          r.parent_id,
        ])
      );
      if (!parentMap.has(payload.parent_id)) {
        return { success: false, error: 'Selected parent department does not belong to this school.' };
      }
      if (wouldCreateDepartmentCycle(departmentId, payload.parent_id, parentMap)) {
        return { success: false, error: 'Cannot set parent: this would create a circular hierarchy.' };
      }
    }

    const updateObj: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.name !== undefined) updateObj.name = payload.name.trim();
    if (payload.code !== undefined && payload.code.trim()) {
      updateObj.code = normalizeDepartmentCode(payload.code, payload.name || 'DEPT');
    }
    if (payload.head_teacher_id !== undefined) updateObj.head_teacher_id = payload.head_teacher_id || null;
    if (payload.parent_id !== undefined) updateObj.parent_id = payload.parent_id || null;
    if (payload.description !== undefined) updateObj.description = payload.description?.trim() || null;
    if (payload.is_active !== undefined) updateObj.is_active = payload.is_active;

    let { data: updated, error } = await admin
      .from('departments')
      .update(updateObj)
      .eq('id', departmentId)
      .eq('tenant_id', tenantId)
      .select('id')
      .maybeSingle();

    if (error && isMissingColumnError(error)) {
      const legacyObj: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (payload.name !== undefined) legacyObj.name = payload.name.trim();
      if (payload.head_teacher_id !== undefined) legacyObj.head_teacher_id = payload.head_teacher_id || null;
      if (payload.description !== undefined) legacyObj.description = payload.description?.trim() || null;
      ({ data: updated, error } = await admin
        .from('departments')
        .update(legacyObj)
        .eq('id', departmentId)
        .eq('tenant_id', tenantId)
        .select('id')
        .maybeSingle());
    }

    if (error) throw error;
    if (!updated) return { success: false, error: 'Department not found.' };

    revalidateDepartmentPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    if (getErrorCode(err) === '23505') return { success: false, error: 'A department with that name or code already exists.' };
    return { success: false, error: getErrorMessage(err, 'Failed to update department.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: toggleDepartmentStatus
// ─────────────────────────────────────────────────────────────

export async function toggleDepartmentStatus(
  tenantSlug: string,
  departmentId: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  return updateDepartment(tenantSlug, departmentId, { is_active: isActive });
}

// ─────────────────────────────────────────────────────────────
// ACTION: promoteLegacySubdepartment
// ─────────────────────────────────────────────────────────────

export async function promoteLegacySubdepartment(
  tenantSlug: string,
  departmentId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);
      if (!schema.hasParentId) {
        return { success: true };
      }
      const res = await pool.query(
        `UPDATE departments SET parent_id = NULL, updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2
          RETURNING id`,
        [departmentId, tenantId]
      );
      if (res.rows.length === 0) {
        return { success: false, error: 'Department not found in this school.' };
      }
      await recordDepartmentAudit(pool, tenantId, actorId, 'department.promoted_top_level', departmentId);
      revalidateDepartmentPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('departments')
      .update({ parent_id: null, updated_at: new Date().toISOString() })
      .eq('id', departmentId)
      .eq('tenant_id', tenantId)
      .select('id')
      .maybeSingle();

    if (error && !isMissingColumnError(error)) throw error;
    if (!data && !error) return { success: false, error: 'Department not found in this school.' };

    revalidateDepartmentPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to move department to top level.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: assignTeacherToDepartment
// ─────────────────────────────────────────────────────────────

export async function assignTeacherToDepartment(
  tenantSlug: string,
  teacherId: string,
  departmentId: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const pool = getPgPool();
    if (pool) {
      if (departmentId) {
        const deptRes = await pool.query(
          'SELECT id FROM departments WHERE id = $1 AND tenant_id = $2 LIMIT 1',
          [departmentId, tenantId]
        );
        if (deptRes.rows.length === 0) {
          return { success: false, error: 'Target department does not belong to this school.' };
        }
      }

      const upd = await pool.query(
        `UPDATE teachers SET department_id = $1, updated_at = NOW()
          WHERE id = $2 AND tenant_id = $3
          RETURNING id`,
        [departmentId, teacherId, tenantId]
      );
      if (upd.rows.length === 0) {
        return { success: false, error: 'Teacher not found in this school.' };
      }

      await recordDepartmentAudit(
        pool,
        tenantId,
        actorId,
        departmentId ? 'department.teacher_assigned' : 'department.teacher_unassigned',
        departmentId || teacherId,
        { teacher_id: teacherId, department_id: departmentId }
      );
      revalidateDepartmentPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    if (departmentId) {
      const { data: dept } = await admin
        .from('departments')
        .select('id')
        .eq('id', departmentId)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (!dept) return { success: false, error: 'Target department does not belong to this school.' };
    }

    const { data: updated, error } = await admin
      .from('teachers')
      .update({ department_id: departmentId, updated_at: new Date().toISOString() })
      .eq('id', teacherId)
      .eq('tenant_id', tenantId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!updated) return { success: false, error: 'Teacher not found in this school.' };

    revalidateDepartmentPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to update teacher department assignment.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: assignSubjectToDepartment
// ─────────────────────────────────────────────────────────────

export async function assignSubjectToDepartment(
  tenantSlug: string,
  subjectId: string,
  departmentId: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const pool = getPgPool();
    if (pool) {
      if (departmentId) {
        const deptRes = await pool.query(
          'SELECT id FROM departments WHERE id = $1 AND tenant_id = $2 LIMIT 1',
          [departmentId, tenantId]
        );
        if (deptRes.rows.length === 0) {
          return { success: false, error: 'Target department does not belong to this school.' };
        }
      }

      const upd = await pool.query(
        `UPDATE subjects SET department_id = $1, updated_at = NOW()
          WHERE id = $2 AND tenant_id = $3
          RETURNING id`,
        [departmentId, subjectId, tenantId]
      );
      if (upd.rows.length === 0) {
        return { success: false, error: 'Subject not found in this school.' };
      }

      await recordDepartmentAudit(
        pool,
        tenantId,
        actorId,
        departmentId ? 'department.subject_assigned' : 'department.subject_unassigned',
        departmentId || subjectId,
        { subject_id: subjectId, department_id: departmentId }
      );
      revalidateDepartmentPaths(tenantSlug, subjectId);
      return { success: true };
    }

    const admin = createAdminClient();
    if (departmentId) {
      const { data: dept } = await admin
        .from('departments')
        .select('id')
        .eq('id', departmentId)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (!dept) return { success: false, error: 'Target department does not belong to this school.' };
    }

    const { data: updated, error } = await admin
      .from('subjects')
      .update({ department_id: departmentId, updated_at: new Date().toISOString() })
      .eq('id', subjectId)
      .eq('tenant_id', tenantId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!updated) return { success: false, error: 'Subject not found in this school.' };

    revalidateDepartmentPaths(tenantSlug, subjectId);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to update subject department link.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: createDepartmentSubject
// ─────────────────────────────────────────────────────────────

export async function createDepartmentSubject(
  tenantSlug: string,
  departmentId: string,
  payload: DepartmentSubjectCreatePayload
): Promise<{ success: boolean; subjectId?: string; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const trimmedName = payload.name?.trim();
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 120) {
      return { success: false, error: 'Subject name must be between 2 and 120 characters.' };
    }

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);

      const deptCheck = await pool.query(
        'SELECT id FROM departments WHERE id = $1 AND tenant_id = $2 LIMIT 1',
        [departmentId, tenantId]
      );
      if (deptCheck.rows.length === 0) {
        return { success: false, error: 'Target department does not belong to this school.' };
      }

      if (payload.head_teacher_id) {
        if (!schema.hasSubjectHeadTeacher) {
          return {
            success: false,
            error:
              'Please run migration 077_subject_heads_and_department_simplification.sql in Supabase before assigning Subject Heads.',
          };
        }
        const teacherCheck = await pool.query(
          'SELECT id FROM teachers WHERE id = $1 AND tenant_id = $2 AND is_active = true LIMIT 1',
          [payload.head_teacher_id, tenantId]
        );
        if (teacherCheck.rows.length === 0) {
          return { success: false, error: 'Selected Subject Head must be an active teacher in this school.' };
        }
      }

      const baseCode = normalizeSubjectCode(payload.code, trimmedName);
      const code = await ensureUniqueSubjectCode(pool, tenantId, baseCode);

      const cols = [
        'tenant_id',
        'name',
        'code',
        'category',
        'subject_type_col',
        'department_id',
        'is_elective',
        'is_examinable',
        'default_periods_per_week',
        'default_period_duration',
        'is_active',
      ];
      const values: unknown[] = [
        tenantId,
        trimmedName,
        code,
        payload.category || 'general',
        'academic',
        departmentId,
        payload.is_elective ?? false,
        payload.is_examinable ?? false,
        4,
        40,
        true,
      ];

      if (schema.hasSubjectHeadTeacher) {
        cols.push('head_teacher_id');
        values.push(payload.head_teacher_id || null);
      }

      const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
      const insRes = await pool.query(
        `INSERT INTO subjects (${cols.join(', ')}) VALUES (${placeholders}) RETURNING id`,
        values
      );
      const subjectId = String(insRes.rows[0].id);

      if (payload.head_teacher_id && schema.hasTeacherQualifications) {
        await pool.query(
          `INSERT INTO teacher_subject_qualifications (tenant_id, teacher_id, subject_id, is_primary)
           VALUES ($1, $2, $3, true)
           ON CONFLICT (teacher_id, subject_id)
           DO UPDATE SET is_primary = true, updated_at = NOW()`,
          [tenantId, payload.head_teacher_id, subjectId]
        );
      }

      await recordDepartmentAudit(pool, tenantId, actorId, 'department.subject_created', departmentId, {
        subject_id: subjectId,
        name: trimmedName,
        code,
        head_teacher_id: payload.head_teacher_id || null,
      });

      revalidateDepartmentPaths(tenantSlug, subjectId);
      return { success: true, subjectId };
    }

    const admin = createAdminClient();
    const { data: dept } = await admin
      .from('departments')
      .select('id')
      .eq('id', departmentId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (!dept) return { success: false, error: 'Target department does not belong to this school.' };

    if (payload.head_teacher_id) {
      const { data: headTeacher } = await admin
        .from('teachers')
        .select('id')
        .eq('id', payload.head_teacher_id)
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .maybeSingle();
      if (!headTeacher) {
        return { success: false, error: 'Selected Subject Head must be an active teacher in this school.' };
      }
    }

    const baseCode = normalizeSubjectCode(payload.code, trimmedName);
    const insertData: Record<string, unknown> = {
      tenant_id: tenantId,
      name: trimmedName,
      code: baseCode,
      category: payload.category || 'general',
      subject_type_col: 'academic',
      department_id: departmentId,
      is_elective: payload.is_elective ?? false,
      is_examinable: payload.is_examinable ?? false,
      default_periods_per_week: 4,
      default_period_duration: 40,
      is_active: true,
      head_teacher_id: payload.head_teacher_id || null,
    };

    let { data: inserted, error } = await admin.from('subjects').insert(insertData).select('id').single();
    if (error && isMissingColumnError(error)) {
      if (payload.head_teacher_id) {
        return {
          success: false,
          error:
            'Please run migration 077_subject_heads_and_department_simplification.sql in Supabase before assigning Subject Heads.',
        };
      }
      delete insertData.head_teacher_id;
      ({ data: inserted, error } = await admin.from('subjects').insert(insertData).select('id').single());
    }
    if (error) throw error;
    if (!inserted?.id) {
      return { success: false, error: 'Subject creation did not return an identifier.' };
    }

    const subjectId = String(inserted.id);
    if (payload.head_teacher_id) {
      await admin.from('teacher_subject_qualifications').upsert(
        {
          tenant_id: tenantId,
          teacher_id: payload.head_teacher_id,
          subject_id: subjectId,
          is_primary: true,
        },
        { onConflict: 'teacher_id,subject_id' }
      );
    }

    revalidateDepartmentPaths(tenantSlug, subjectId);
    return { success: true, subjectId };
  } catch (err: unknown) {
    if (getErrorCode(err) === '23505') {
      return { success: false, error: 'A subject with that code already exists in this school.' };
    }
    return { success: false, error: getErrorMessage(err, 'Failed to create subject in department.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: setSubjectHead
// ─────────────────────────────────────────────────────────────

export async function setSubjectHead(
  tenantSlug: string,
  subjectId: string,
  headTeacherId: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);
      if (!schema.hasSubjectHeadTeacher) {
        return {
          success: false,
          error:
            'Please run migration 077_subject_heads_and_department_simplification.sql in Supabase before assigning Subject Heads.',
        };
      }

      if (headTeacherId) {
        const teacherCheck = await pool.query(
          'SELECT id FROM teachers WHERE id = $1 AND tenant_id = $2 AND is_active = true LIMIT 1',
          [headTeacherId, tenantId]
        );
        if (teacherCheck.rows.length === 0) {
          return { success: false, error: 'Selected Subject Head must be an active teacher in this school.' };
        }
      }

      const upd = await pool.query(
        `UPDATE subjects SET head_teacher_id = $1, updated_at = NOW()
          WHERE id = $2 AND tenant_id = $3
          RETURNING id, department_id`,
        [headTeacherId || null, subjectId, tenantId]
      );
      if (upd.rows.length === 0) {
        return { success: false, error: 'Subject not found in this school.' };
      }

      if (headTeacherId && schema.hasTeacherQualifications) {
        await pool.query(
          `INSERT INTO teacher_subject_qualifications (tenant_id, teacher_id, subject_id, is_primary)
           VALUES ($1, $2, $3, true)
           ON CONFLICT (teacher_id, subject_id)
           DO UPDATE SET is_primary = true, updated_at = NOW()`,
          [tenantId, headTeacherId, subjectId]
        );
      }

      await recordDepartmentAudit(pool, tenantId, actorId, 'subject.head_assigned', subjectId, {
        subject_id: subjectId,
        head_teacher_id: headTeacherId || null,
      });

      revalidateDepartmentPaths(tenantSlug, subjectId);
      return { success: true };
    }

    const admin = createAdminClient();
    if (headTeacherId) {
      const { data: teacher } = await admin
        .from('teachers')
        .select('id')
        .eq('id', headTeacherId)
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .maybeSingle();
      if (!teacher) {
        return { success: false, error: 'Selected Subject Head must be an active teacher in this school.' };
      }
    }

    const { data: updated, error } = await admin
      .from('subjects')
      .update({ head_teacher_id: headTeacherId || null, updated_at: new Date().toISOString() })
      .eq('id', subjectId)
      .eq('tenant_id', tenantId)
      .select('id')
      .maybeSingle();

    if (error && isMissingColumnError(error)) {
      return {
        success: false,
        error:
          'Please run migration 077_subject_heads_and_department_simplification.sql in Supabase before assigning Subject Heads.',
      };
    }
    if (error) throw error;
    if (!updated) return { success: false, error: 'Subject not found in this school.' };

    if (headTeacherId) {
      await admin.from('teacher_subject_qualifications').upsert(
        {
          tenant_id: tenantId,
          teacher_id: headTeacherId,
          subject_id: subjectId,
          is_primary: true,
        },
        { onConflict: 'teacher_id,subject_id' }
      );
    }

    revalidateDepartmentPaths(tenantSlug, subjectId);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to update Subject Head.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: assignTeacherToSubject
// ─────────────────────────────────────────────────────────────

export async function assignTeacherToSubject(
  tenantSlug: string,
  subjectId: string,
  teacherId: string,
  options?: { is_primary?: boolean; qualification_level?: string | null }
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);
      if (!schema.hasTeacherQualifications) {
        return { success: false, error: 'Teacher subject qualifications table is not available.' };
      }

      const [subjRes, teacherRes] = await Promise.all([
        pool.query('SELECT id FROM subjects WHERE id = $1 AND tenant_id = $2 LIMIT 1', [subjectId, tenantId]),
        pool.query('SELECT id FROM teachers WHERE id = $1 AND tenant_id = $2 AND is_active = true LIMIT 1', [
          teacherId,
          tenantId,
        ]),
      ]);

      if (subjRes.rows.length === 0) return { success: false, error: 'Subject not found in this school.' };
      if (teacherRes.rows.length === 0) {
        return { success: false, error: 'Selected teacher must be active in this school.' };
      }

      await pool.query(
        `INSERT INTO teacher_subject_qualifications (tenant_id, teacher_id, subject_id, qualification_level, is_primary)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (teacher_id, subject_id)
         DO UPDATE SET
           qualification_level = COALESCE(EXCLUDED.qualification_level, teacher_subject_qualifications.qualification_level),
           is_primary = EXCLUDED.is_primary OR teacher_subject_qualifications.is_primary,
           updated_at = NOW()`,
        [tenantId, teacherId, subjectId, options?.qualification_level ?? null, options?.is_primary ?? false]
      );

      await recordDepartmentAudit(pool, tenantId, actorId, 'subject.teacher_assigned', subjectId, {
        subject_id: subjectId,
        teacher_id: teacherId,
      });

      revalidateDepartmentPaths(tenantSlug, subjectId);
      return { success: true };
    }

    const admin = createAdminClient();
    const [subjRes, teacherRes] = await Promise.all([
      admin.from('subjects').select('id').eq('id', subjectId).eq('tenant_id', tenantId).maybeSingle(),
      admin
        .from('teachers')
        .select('id')
        .eq('id', teacherId)
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .maybeSingle(),
    ]);
    if (!subjRes.data) return { success: false, error: 'Subject not found in this school.' };
    if (!teacherRes.data) return { success: false, error: 'Selected teacher must be active in this school.' };

    const { error } = await admin.from('teacher_subject_qualifications').upsert(
      {
        tenant_id: tenantId,
        teacher_id: teacherId,
        subject_id: subjectId,
        qualification_level: options?.qualification_level ?? null,
        is_primary: options?.is_primary ?? false,
      },
      { onConflict: 'teacher_id,subject_id' }
    );
    if (error) throw error;

    revalidateDepartmentPaths(tenantSlug, subjectId);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to assign teacher to subject.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: removeTeacherFromSubject
// ─────────────────────────────────────────────────────────────

export async function removeTeacherFromSubject(
  tenantSlug: string,
  subjectId: string,
  teacherId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);
      const subjRes = await pool.query('SELECT id FROM subjects WHERE id = $1 AND tenant_id = $2 LIMIT 1', [
        subjectId,
        tenantId,
      ]);
      if (subjRes.rows.length === 0) return { success: false, error: 'Subject not found in this school.' };

      if (schema.hasTeacherQualifications) {
        await pool.query(
          `DELETE FROM teacher_subject_qualifications
            WHERE tenant_id = $1 AND subject_id = $2 AND teacher_id = $3`,
          [tenantId, subjectId, teacherId]
        );
      }

      if (schema.hasSubjectHeadTeacher) {
        await pool.query(
          `UPDATE subjects
              SET head_teacher_id = NULL, updated_at = NOW()
            WHERE id = $1 AND tenant_id = $2 AND head_teacher_id = $3`,
          [subjectId, tenantId, teacherId]
        );
      }

      await recordDepartmentAudit(pool, tenantId, actorId, 'subject.teacher_removed', subjectId, {
        subject_id: subjectId,
        teacher_id: teacherId,
      });

      revalidateDepartmentPaths(tenantSlug, subjectId);
      return { success: true };
    }

    const admin = createAdminClient();
    const { data: subj } = await admin
      .from('subjects')
      .select('id')
      .eq('id', subjectId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (!subj) return { success: false, error: 'Subject not found in this school.' };

    await admin
      .from('teacher_subject_qualifications')
      .delete()
      .eq('tenant_id', tenantId)
      .eq('subject_id', subjectId)
      .eq('teacher_id', teacherId);

    const clearHead = await admin
      .from('subjects')
      .update({ head_teacher_id: null, updated_at: new Date().toISOString() })
      .eq('id', subjectId)
      .eq('tenant_id', tenantId)
      .eq('head_teacher_id', teacherId);
    if (clearHead.error && !isMissingColumnError(clearHead.error)) {
      throw clearHead.error;
    }

    revalidateDepartmentPaths(tenantSlug, subjectId);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to remove teacher from subject.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: deleteDepartment
// ─────────────────────────────────────────────────────────────

export async function deleteDepartment(
  tenantSlug: string,
  departmentId: string
): Promise<{ success: boolean; blocked?: boolean; reason?: string; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.allocations.manage',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;
    const actorId = authorization.authContext.actorId;

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);

      const checkRes = await pool.query(
        `SELECT COUNT(*) FROM teachers WHERE department_id = $1 AND tenant_id = $2 AND is_active = true`,
        [departmentId, tenantId]
      );
      const activeTeachers = parseInt(checkRes.rows[0].count, 10) || 0;

      let subDepartments = 0;
      if (schema.hasParentId) {
        const subDeptRes = await pool.query(
          `SELECT COUNT(*) FROM departments WHERE parent_id = $1 AND tenant_id = $2`,
          [departmentId, tenantId]
        );
        subDepartments = parseInt(subDeptRes.rows[0].count, 10) || 0;
      }

      const subjectRes = await pool.query(
        `SELECT COUNT(*) FROM subjects WHERE department_id = $1 AND tenant_id = $2 AND is_active = true`,
        [departmentId, tenantId]
      );
      const subjects = parseInt(subjectRes.rows[0].count, 10) || 0;

      if (activeTeachers > 0 || subDepartments > 0 || subjects > 0) {
        const reasons = [];
        if (subjects > 0) reasons.push(`${subjects} subject(s)`);
        if (activeTeachers > 0) reasons.push(`${activeTeachers} active teacher(s)`);
        if (subDepartments > 0) reasons.push(`${subDepartments} legacy nested department(s)`);
        return {
          success: false,
          blocked: true,
          reason: `Cannot delete department: it still has ${reasons.join(', ')}. Unlink or move them first.`,
        };
      }

      const delRes = await pool.query(
        `DELETE FROM departments WHERE id = $1 AND tenant_id = $2 RETURNING id`,
        [departmentId, tenantId]
      );
      if (delRes.rows.length === 0) {
        return { success: false, error: 'Department not found.' };
      }

      await recordDepartmentAudit(pool, tenantId, actorId, 'department.deleted', departmentId);
      revalidateDepartmentPaths(tenantSlug);
      return { success: true };
    }

    const admin = createAdminClient();
    const [teacherRes, subDeptRes, subjectRes] = await Promise.all([
      admin
        .from('teachers')
        .select('id', { count: 'exact', head: true })
        .eq('department_id', departmentId)
        .eq('tenant_id', tenantId)
        .eq('is_active', true),
      admin
        .from('departments')
        .select('id', { count: 'exact', head: true })
        .eq('parent_id', departmentId)
        .eq('tenant_id', tenantId),
      admin
        .from('subjects')
        .select('id', { count: 'exact', head: true })
        .eq('department_id', departmentId)
        .eq('tenant_id', tenantId)
        .eq('is_active', true),
    ]);

    const activeTeachers = teacherRes.count || 0;
    const subDepartments =
      subDeptRes.error && isMissingColumnError(subDeptRes.error) ? 0 : subDeptRes.count || 0;
    const subjects = subjectRes.count || 0;

    if (activeTeachers > 0 || subDepartments > 0 || subjects > 0) {
      const reasons = [];
      if (subjects > 0) reasons.push(`${subjects} subject(s)`);
      if (activeTeachers > 0) reasons.push(`${activeTeachers} active teacher(s)`);
      if (subDepartments > 0) reasons.push(`${subDepartments} legacy nested department(s)`);
      return {
        success: false,
        blocked: true,
        reason: `Cannot delete department: it still has ${reasons.join(', ')}. Unlink or move them first.`,
      };
    }

    const { data: deleted, error } = await admin
      .from('departments')
      .delete()
      .eq('id', departmentId)
      .eq('tenant_id', tenantId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!deleted) return { success: false, error: 'Department not found.' };

    revalidateDepartmentPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to delete department.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getDepartmentTeachers (for HOD & Subject Head selection)
// ─────────────────────────────────────────────────────────────

export async function getDepartmentTeachers(
  tenantSlug: string
): Promise<{ success: boolean; data: { id: string; name: string; email: string | null }[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.directory.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;

    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT id, first_name, last_name, email
         FROM teachers
         WHERE tenant_id = $1 AND is_active = true
         ORDER BY first_name, last_name`,
        [tenantId]
      );
      const formatted = res.rows.map((t: Record<string, unknown>) => ({
        id: String(t.id),
        name: formatTeacherName(t.first_name, t.last_name),
        email: typeof t.email === 'string' ? t.email : '',
      }));
      return { success: true, data: formatted };
    }

    const { data, error } = await createAdminClient()
      .from('teachers')
      .select('id, first_name, last_name, email')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('first_name');
    if (error) throw error;
    return {
      success: true,
      data: ((data || []) as Record<string, unknown>[]).map((t) => ({
        id: String(t.id),
        name: formatTeacherName(t.first_name, t.last_name),
        email: typeof t.email === 'string' ? t.email : '',
      })),
    };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err, 'Failed to load teachers.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getParentDepartments (legacy compatibility)
// ─────────────────────────────────────────────────────────────

export async function getParentDepartments(
  tenantSlug: string,
  excludeId?: string
): Promise<{ success: boolean; data: { id: string; name: string; code: string }[]; error?: string }> {
  try {
    const authorization = await requireServerActionAuthorization({
      permission: 'staff.directory.view',
      requestedTenantSlug: tenantSlug,
    });
    const tenantId = authorization.target.tenantId;

    const pool = getPgPool();
    if (pool) {
      const schema = await getDepartmentSchemaFlags(pool);
      const codeSelect = schema.hasCode ? 'code' : `''::text AS code`;
      const activeClause = schema.hasIsActive ? ' AND is_active = true' : '';
      let query = `SELECT id, name, ${codeSelect} FROM departments WHERE tenant_id = $1${activeClause}`;
      const params: unknown[] = [tenantId];
      if (excludeId) {
        query += ' AND id != $2';
        params.push(excludeId);
      }
      query += ' ORDER BY name';
      const res = await pool.query(query, params);
      return {
        success: true,
        data: res.rows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          name: String(r.name ?? ''),
          code: typeof r.code === 'string' ? r.code : '',
        })),
      };
    }

    const admin = createAdminClient();
    const runFallback = async (withExtendedColumns: boolean) => {
      let query = admin
        .from('departments')
        .select(withExtendedColumns ? 'id, name, code' : 'id, name')
        .eq('tenant_id', tenantId)
        .order('name');
      if (withExtendedColumns) query = query.eq('is_active', true);
      if (excludeId) query = query.neq('id', excludeId);
      return query;
    };

    let { data, error } = await runFallback(true);
    if (error && isMissingColumnError(error)) {
      ({ data, error } = await runFallback(false));
    }
    if (error) throw error;
    return {
      success: true,
      data: ((data || []) as unknown as Record<string, unknown>[]).map((r) => ({
        id: String(r.id),
        name: String(r.name ?? ''),
        code: typeof r.code === 'string' ? r.code : '',
      })),
    };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err, 'Failed to load parent departments.') };
  }
}
