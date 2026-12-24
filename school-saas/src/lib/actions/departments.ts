'use server';

import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  normalizeDepartmentCode,
  wouldCreateDepartmentCycle,
} from '@/lib/academics/department-utils';
import { revalidatePath } from 'next/cache';

function getErrorMessage(err: unknown, fallback = 'Unexpected error occurred.'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function getErrorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
    ? (err as { code: string }).code
    : undefined;
}

function sanitizePostgrestSearch(value: string): string {
  return value.replace(/[,()%*\\]/g, '').trim().slice(0, 100);
}

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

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
  child_count?: number;
  subject_names?: string[];
}

export interface DepartmentPayload {
  name: string;
  code: string;
  head_teacher_id?: string | null;
  parent_id?: string | null;
  description?: string | null;
  is_active?: boolean;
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

export interface DepartmentSubjectItem {
  id: string;
  name: string;
  code: string | null;
  category: string | null;
  is_active: boolean;
  department_id: string | null;
}

export interface DepartmentDetailData {
  department: DepartmentRecord;
  teachers: DepartmentMemberTeacher[];
  subjects: DepartmentSubjectItem[];
  children: DepartmentRecord[];
  availableTeachers: DepartmentMemberTeacher[];
  availableSubjects: DepartmentSubjectItem[];
}

interface DepartmentSchemaFlags {
  hasCode: boolean;
  hasParentId: boolean;
  hasIsActive: boolean;
}

function isMissingColumnError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42703') return true;
  const msg = String(e.message || '');
  return msg.includes('column') && msg.includes('does not exist');
}

async function getDepartmentSchemaFlags(
  pool: NonNullable<ReturnType<typeof getPgPool>>
): Promise<DepartmentSchemaFlags> {
  try {
    const res = await pool.query(
      `SELECT column_name
         FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'departments'
          AND column_name = ANY($1::text[])`,
      [['code', 'parent_id', 'is_active']]
    );
    const cols = new Set(res.rows.map((r: { column_name: string }) => String(r.column_name)));
    return {
      hasCode: cols.has('code'),
      hasParentId: cols.has('parent_id'),
      hasIsActive: cols.has('is_active'),
    };
  } catch {
    return { hasCode: false, hasParentId: false, hasIsActive: false };
  }
}

function extractJoinObject(val: unknown): Record<string, unknown> | null {
  const item = Array.isArray(val) ? val[0] : val;
  return item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
}

function normalizeDepartmentRow(d: Record<string, unknown>): DepartmentRecord {
  const teacherJoin = extractJoinObject(d.teachers);
  const parentJoin = extractJoinObject(d.departments);

  const headName =
    (typeof d.head_teacher_name === 'string' ? d.head_teacher_name : null) ??
    (teacherJoin
      ? `${String(teacherJoin.first_name ?? '')} ${String(teacherJoin.last_name ?? '')}`.trim() || null
      : null);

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

function revalidateDepartmentPaths(tenantSlug: string): void {
  revalidatePath(`/${tenantSlug}/admin/academics/departments`);
  revalidatePath(`/${tenantSlug}/admin/academics`);
  revalidatePath(`/${tenantSlug}/admin/staff/departments`);
  revalidatePath(`/${tenantSlug}/admin/staff`);
  revalidatePath(`/${tenantSlug}/admin/subjects`);
  revalidatePath(`/${tenantSlug}/admin/teachers`);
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

      const countRes = await pool.query(
        `SELECT COUNT(*) FROM departments d WHERE ${where}`,
        params
      );
      const total = parseInt(countRes.rows[0].count, 10) || 0;

      const parentSelect = schema.hasParentId
        ? 'p.name AS parent_name,'
        : 'NULL::text AS parent_name,';
      const childCountSelect = schema.hasParentId
        ? '(SELECT COUNT(*) FROM departments c WHERE c.parent_id = d.id AND c.tenant_id = d.tenant_id) AS child_count,'
        : '0 AS child_count,';
      const parentJoin = schema.hasParentId
        ? 'LEFT JOIN departments p ON p.id = d.parent_id AND p.tenant_id = d.tenant_id'
        : '';

      const dataRes = await pool.query(
        `SELECT
            d.*,
            TRIM(COALESCE(ht.first_name, '') || ' ' || COALESCE(ht.last_name, '')) AS head_teacher_name,
            ${parentSelect}
            ${childCountSelect}
            (SELECT COUNT(*) FROM teachers t WHERE t.department_id = d.id AND t.tenant_id = d.tenant_id AND t.is_active = true) AS teacher_count,
            (SELECT COUNT(*) FROM subjects s WHERE s.department_id = d.id AND s.tenant_id = d.tenant_id AND s.is_active = true) AS subject_count,
            ARRAY(SELECT s.name FROM subjects s WHERE s.department_id = d.id AND s.tenant_id = d.tenant_id AND s.is_active = true ORDER BY s.name LIMIT 6) AS subject_names
          FROM departments d
          LEFT JOIN teachers ht ON ht.id = d.head_teacher_id AND ht.tenant_id = d.tenant_id
          ${parentJoin}
          WHERE ${where}
          ORDER BY d.name ASC
          LIMIT $${pIdx} OFFSET $${pIdx + 1}`,
        [...params, limit, offset]
      );

      return { success: true, data: dataRes.rows.map(normalizeDepartmentRow), total };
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

    // Enrich with active teacher and subject counts
    const [teacherRows, subjectRows] = await Promise.all([
      admin
        .from('teachers')
        .select('department_id')
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .not('department_id', 'is', null),
      admin
        .from('subjects')
        .select('department_id, name')
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .not('department_id', 'is', null),
    ]);

    const teacherCountMap = new Map<string, number>();
    for (const t of (teacherRows.data || []) as Array<{ department_id: string | null }>) {
      if (t.department_id) {
        teacherCountMap.set(t.department_id, (teacherCountMap.get(t.department_id) ?? 0) + 1);
      }
    }

    const subjectCountMap = new Map<string, number>();
    const subjectNamesMap = new Map<string, string[]>();
    for (const s of (subjectRows.data || []) as Array<{ department_id: string | null; name: string }>) {
      if (s.department_id) {
        subjectCountMap.set(s.department_id, (subjectCountMap.get(s.department_id) ?? 0) + 1);
        const existing = subjectNamesMap.get(s.department_id) ?? [];
        if (existing.length < 6) existing.push(s.name);
        subjectNamesMap.set(s.department_id, existing);
      }
    }

    const childCountMap = new Map<string, number>();
    for (const d of normalized) {
      if (d.parent_id) {
        childCountMap.set(d.parent_id, (childCountMap.get(d.parent_id) ?? 0) + 1);
      }
    }

    const enriched = normalized.map((d) => ({
      ...d,
      teacher_count: teacherCountMap.get(d.id) ?? 0,
      subject_count: subjectCountMap.get(d.id) ?? 0,
      child_count: childCountMap.get(d.id) ?? 0,
      subject_names: subjectNamesMap.get(d.id) ?? [],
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
// ACTION: getDepartmentDetail (members, subjects, sub-departments)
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
      const [teachersRes, subjectsRes, childrenRes] = await Promise.all([
        pool.query(
          `SELECT id, first_name, last_name, email, employee_id, specialization, department_id
             FROM teachers
            WHERE tenant_id = $1 AND is_active = true
            ORDER BY first_name ASC, last_name ASC`,
          [tenantId]
        ),
        pool.query(
          `SELECT id, name, code, category, is_active, department_id
             FROM subjects
            WHERE tenant_id = $1 AND is_active = true
            ORDER BY name ASC`,
          [tenantId]
        ),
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
        name: `${String(t.first_name ?? '')} ${String(t.last_name ?? '')}`.trim(),
        email: typeof t.email === 'string' ? t.email : null,
        employee_id: typeof t.employee_id === 'string' ? t.employee_id : null,
        specialization: typeof t.specialization === 'string' ? t.specialization : null,
        department_id: typeof t.department_id === 'string' ? t.department_id : null,
      }));

      const allSubjects: DepartmentSubjectItem[] = subjectsRes.rows.map((s: Record<string, unknown>) => ({
        id: String(s.id),
        name: String(s.name),
        code: typeof s.code === 'string' ? s.code : null,
        category: typeof s.category === 'string' ? s.category : null,
        is_active: Boolean(s.is_active ?? true),
        department_id: typeof s.department_id === 'string' ? s.department_id : null,
      }));

      return {
        success: true,
        data: {
          department: deptRes.data,
          teachers: allTeachers.filter((t) => t.department_id === departmentId),
          availableTeachers: allTeachers.filter((t) => t.department_id !== departmentId),
          subjects: allSubjects.filter((s) => s.department_id === departmentId),
          availableSubjects: allSubjects.filter((s) => s.department_id !== departmentId),
          children: childrenRes.rows.map(normalizeDepartmentRow),
        },
      };
    }

    const admin = createAdminClient();
    const [teachersRes, subjectsRes, childrenRes] = await Promise.all([
      admin
        .from('teachers')
        .select('id, first_name, last_name, email, employee_id, specialization, department_id')
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .order('first_name'),
      admin
        .from('subjects')
        .select('id, name, code, category, is_active, department_id')
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .order('name'),
      admin
        .from('departments')
        .select('*, teachers!head_teacher_id(first_name, last_name)')
        .eq('tenant_id', tenantId)
        .eq('parent_id', departmentId)
        .order('name'),
    ]);

    const allTeachers: DepartmentMemberTeacher[] = ((teachersRes.data || []) as Record<string, unknown>[]).map((t) => ({
      id: String(t.id),
      name: `${String(t.first_name ?? '')} ${String(t.last_name ?? '')}`.trim(),
      email: typeof t.email === 'string' ? t.email : null,
      employee_id: typeof t.employee_id === 'string' ? t.employee_id : null,
      specialization: typeof t.specialization === 'string' ? t.specialization : null,
      department_id: typeof t.department_id === 'string' ? t.department_id : null,
    }));

    const allSubjects: DepartmentSubjectItem[] = ((subjectsRes.data || []) as Record<string, unknown>[]).map((s) => ({
      id: String(s.id),
      name: String(s.name),
      code: typeof s.code === 'string' ? s.code : null,
      category: typeof s.category === 'string' ? s.category : null,
      is_active: Boolean(s.is_active ?? true),
      department_id: typeof s.department_id === 'string' ? s.department_id : null,
    }));

    const children =
      childrenRes.error && isMissingColumnError(childrenRes.error)
        ? []
        : ((childrenRes.data || []) as Record<string, unknown>[]).map(normalizeDepartmentRow);

    return {
      success: true,
      data: {
        department: deptRes.data,
        teachers: allTeachers.filter((t) => t.department_id === departmentId),
        availableTeachers: allTeachers.filter((t) => t.department_id !== departmentId),
        subjects: allSubjects.filter((s) => s.department_id === departmentId),
        availableSubjects: allSubjects.filter((s) => s.department_id !== departmentId),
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

    // Supabase admin fallback (authorized above)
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
          return { success: false, error: 'Cannot set parent: this would create a circular faculty hierarchy.' };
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
        return { success: false, error: 'Cannot set parent: this would create a circular faculty hierarchy.' };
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
      .from('subjects')
      .update({ department_id: departmentId, updated_at: new Date().toISOString() })
      .eq('id', subjectId)
      .eq('tenant_id', tenantId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!updated) return { success: false, error: 'Subject not found in this school.' };

    revalidateDepartmentPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err, 'Failed to update subject department link.') };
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
        if (activeTeachers > 0) reasons.push(`${activeTeachers} active teacher(s)`);
        if (subDepartments > 0) reasons.push(`${subDepartments} sub-department(s)`);
        if (subjects > 0) reasons.push(`${subjects} subject(s)`);
        return {
          success: false,
          blocked: true,
          reason: `Cannot delete department: it has ${reasons.join(', ')}. Reassign or remove them first.`,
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
    const subDepartments = subDeptRes.error && isMissingColumnError(subDeptRes.error) ? 0 : (subDeptRes.count || 0);
    const subjects = subjectRes.count || 0;

    if (activeTeachers > 0 || subDepartments > 0 || subjects > 0) {
      const reasons = [];
      if (activeTeachers > 0) reasons.push(`${activeTeachers} active teacher(s)`);
      if (subDepartments > 0) reasons.push(`${subDepartments} sub-department(s)`);
      if (subjects > 0) reasons.push(`${subjects} subject(s)`);
      return {
        success: false,
        blocked: true,
        reason: `Cannot delete department: it has ${reasons.join(', ')}. Reassign or remove them first.`,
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
// ACTION: getDepartmentTeachers (for head teacher selection)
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
        name: `${String(t.first_name ?? '')} ${String(t.last_name ?? '')}`.trim(),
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
        name: `${String(t.first_name ?? '')} ${String(t.last_name ?? '')}`.trim(),
        email: typeof t.email === 'string' ? t.email : '',
      })),
    };
  } catch (err: unknown) {
    return { success: false, data: [], error: getErrorMessage(err, 'Failed to load teachers.') };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getParentDepartments (for parent department selection)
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