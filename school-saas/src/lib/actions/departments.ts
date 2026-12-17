'use server';

import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';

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

// ─────────────────────────────────────────────────────────────
// Helper: resolve tenant UUID from slug or UUID
// ─────────────────────────────────────────────────────────────

async function resolveTenantId(slugOrId: string): Promise<string | null> {
  if (!slugOrId || slugOrId === 'undefined' || slugOrId === 'null') {
    return null;
  }

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slugOrId);
  if (isUuid) return slugOrId;

  const pool = getPgPool();
  if (pool) {
    const res = await pool.query(
      'SELECT id FROM tenants WHERE slug = $1 LIMIT 1',
      [slugOrId.toLowerCase().trim()]
    );
    if (res.rows.length > 0) return res.rows[0].id;
  }

  const admin = createAdminClient();
  const { data } = await admin
    .from('tenants')
    .select('id')
    .eq('slug', slugOrId.toLowerCase().trim())
    .maybeSingle();
  return data?.id || null;
}

// ─────────────────────────────────────────────────────────────
// Helper: generate department code from name
// ─────────────────────────────────────────────────────────────

function generateCode(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) {
    return words[0].slice(0, 3).toUpperCase();
  }
  return words
    .slice(0, 3)
    .map(w => w[0])
    .join('')
    .toUpperCase();
}

async function ensureUniqueCode(pool: ReturnType<typeof getPgPool>, tenantId: string, base: string): Promise<string> {
  if (!pool) return base;
  let candidate = base;
  let suffix = 1;
  while (true) {
    const res = await pool.query(
      'SELECT id FROM departments WHERE tenant_id = $1 AND code = $2 LIMIT 1',
      [tenantId, candidate]
    );
    if (res.rows.length === 0) return candidate;
    candidate = `${base}${String(suffix).padStart(3, '0')}`;
    suffix++;
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getDepartments
// ─────────────────────────────────────────────────────────────

export async function getDepartments(
  tenantSlug: string,
  filters: DepartmentFilters = {}
): Promise<{ success: boolean; data: DepartmentRecord[]; total: number; error?: string }> {
  try {
    const tenantId = await resolveTenantId(tenantSlug);
    if (!tenantId) return { success: false, data: [], total: 0, error: 'Tenant not found.' };

    const pool = getPgPool();
    if (pool) {
      const conditions: string[] = ['d.tenant_id = $1'];
      const params: unknown[] = [tenantId];
      let pIdx = 2;

      if (filters.search) {
        conditions.push(`(d.name ILIKE $${pIdx} OR d.code ILIKE $${pIdx} OR d.description ILIKE $${pIdx})`);
        params.push(`%${filters.search}%`);
        pIdx++;
      }
      if (filters.parent_id) {
        conditions.push(`d.parent_id = $${pIdx}`);
        params.push(filters.parent_id);
        pIdx++;
      }
      if (filters.is_active !== undefined) {
        conditions.push(`d.is_active = $${pIdx}`);
        params.push(filters.is_active);
        pIdx++;
      }

      const where = conditions.join(' AND ');
      const limit = filters.limit ?? 50;
      const offset = filters.offset ?? 0;

      const countRes = await pool.query(
        `SELECT COUNT(*) FROM departments d WHERE ${where}`,
        params
      );
      const total = parseInt(countRes.rows[0].count);

      const dataRes = await pool.query(
        `SELECT
            d.*,
            ht.first_name || ' ' || ht.last_name AS head_teacher_name,
            p.name AS parent_name,
            (SELECT COUNT(*) FROM teachers t WHERE t.department_id = d.id AND t.is_active = true) AS teacher_count
          FROM departments d
          LEFT JOIN teachers ht ON ht.id = d.head_teacher_id
          LEFT JOIN departments p ON p.id = d.parent_id
          WHERE ${where}
          ORDER BY d.name ASC
          LIMIT $${pIdx} OFFSET $${pIdx + 1}`,
        [...params, limit, offset]
      );
      const formatted = dataRes.rows.map((d: any) => ({
        ...d,
        created_at: d.created_at instanceof Date ? d.created_at.toISOString() : (d.created_at ? String(d.created_at) : undefined),
        updated_at: d.updated_at instanceof Date ? d.updated_at.toISOString() : (d.updated_at ? String(d.updated_at) : undefined),
      }));

      return { success: true, data: formatted, total };
    }

    // Supabase fallback
    let query = createAdminClient()
      .from('departments')
      .select(`*, teachers!head_teacher_id(first_name, last_name), departments!parent_id(name)`, { count: 'exact' })
      .eq('tenant_id', tenantId)
      .order('name');

    if (filters.search) query = query.or(`name.ilike.%${filters.search}%,code.ilike.%${filters.search}%`);
    if (filters.parent_id) query = query.eq('parent_id', filters.parent_id);
    if (filters.is_active !== undefined) query = query.eq('is_active', filters.is_active);
    if (filters.limit) query = query.limit(filters.limit);

    const { data, count, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as any, total: count || 0 };
  } catch (err: any) {
    console.error('getDepartments error:', err);
    return { success: false, data: [], total: 0, error: err.message };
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
    const tenantId = await resolveTenantId(tenantSlug);
    if (!tenantId) return { success: false, error: 'Tenant not found.' };

    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT d.*,
            ht.first_name || ' ' || ht.last_name AS head_teacher_name,
            p.name AS parent_name,
            (SELECT COUNT(*) FROM teachers t WHERE t.department_id = d.id AND t.is_active = true) AS teacher_count
          FROM departments d
          LEFT JOIN teachers ht ON ht.id = d.head_teacher_id
          LEFT JOIN departments p ON p.id = d.parent_id
          WHERE d.id = $1 AND d.tenant_id = $2`,
        [departmentId, tenantId]
      );
      if (res.rows.length === 0) return { success: false, error: 'Department not found.' };
      const row = res.rows[0];
      const formatted = {
        ...row,
        created_at: row.created_at instanceof Date ? row.created_at.toISOString() : (row.created_at ? String(row.created_at) : undefined),
        updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : (row.updated_at ? String(row.updated_at) : undefined),
      };
      return { success: true, data: formatted };
    }

    const { data, error } = await createAdminClient()
      .from('departments')
      .select('*, teachers!head_teacher_id(first_name, last_name), departments!parent_id(name)')
      .eq('id', departmentId)
      .eq('tenant_id', tenantId)
      .single();
    if (error) throw error;
    return { success: true, data: data as any };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: createDepartment
// ─────────────────────────────────────────────────────────────

export async function createDepartment(
  tenantSlug: string,
  payload: DepartmentPayload
): Promise<{ success: boolean; department?: DepartmentRecord; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'academics.department.create',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    // Generate code if not provided
    const baseCode = (payload.code?.trim().toUpperCase()) || generateCode(payload.name);
    const code = await ensureUniqueCode(pool, tenantId, baseCode);

    const res = await pool.query(
      `INSERT INTO departments (
          tenant_id, name, code, head_teacher_id, parent_id, description, is_active
        ) VALUES ($1,$2,$3,$4,$5,$6,$7)
        RETURNING *`,
      [
        tenantId,
        payload.name.trim(),
        code,
        payload.head_teacher_id || null,
        payload.parent_id || null,
        payload.description?.trim() || null,
        payload.is_active ?? true,
      ]
    );

    const department = res.rows[0];

    // Audit log
    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, action, entity, entity_id, new_values)
       VALUES ($1, 'department.created', 'department', $2, $3)`,
      [tenantId, department.id, JSON.stringify({ name: department.name, code: department.code })]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/departments`);
    revalidatePath(`/${tenantSlug}/admin/academics`);

    return { success: true, department };
  } catch (err: any) {
    console.error('createDepartment error:', err);
    if (err.code === '23505') {
      return { success: false, error: `A department with code "${payload.code || ''}" already exists in this school.` };
    }
    return { success: false, error: err.message };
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
  const authorization = await requireServerActionAuthorization({
    permission: 'academics.department.update',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let pIdx = 1;

    if (payload.name !== undefined)        { sets.push(`name = $${pIdx++}`);            params.push(payload.name.trim()); }
    if (payload.code !== undefined)        { sets.push(`code = $${pIdx++}`);            params.push(payload.code.trim().toUpperCase()); }
    if (payload.head_teacher_id !== undefined) { sets.push(`head_teacher_id = $${pIdx++}`); params.push(payload.head_teacher_id || null); }
    if (payload.parent_id !== undefined)   { sets.push(`parent_id = $${pIdx++}`);       params.push(payload.parent_id || null); }
    if (payload.description !== undefined) { sets.push(`description = $${pIdx++}`);     params.push(payload.description?.trim() || null); }
    if (payload.is_active !== undefined)   { sets.push(`is_active = $${pIdx++}`);       params.push(payload.is_active); }

    params.push(departmentId, tenantId);
    await pool.query(
      `UPDATE departments SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
      params
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, action, entity, entity_id, new_values)
       VALUES ($1, 'department.updated', 'department', $2, $3)`,
      [tenantId, departmentId, JSON.stringify(payload)]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/departments`);
    return { success: true };
  } catch (err: any) {
    if (err.code === '23505') return { success: false, error: 'A department with that code already exists.' };
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: deleteDepartment
// ─────────────────────────────────────────────────────────────

export async function deleteDepartment(
  tenantSlug: string,
  departmentId: string
): Promise<{ success: boolean; blocked?: boolean; reason?: string; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'academics.department.delete',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  try {
    const pool = getPgPool();
    if (!pool) return { success: false, error: 'Database connection unavailable.' };

    // Check for active teachers in this department
    const checkRes = await pool.query(
      `SELECT COUNT(*) FROM teachers WHERE department_id = $1 AND is_active = true`,
      [departmentId]
    );
    const activeTeachers = parseInt(checkRes.rows[0].count);

    // Check for sub-departments
    const subDeptRes = await pool.query(
      `SELECT COUNT(*) FROM departments WHERE parent_id = $1 AND is_active = true`,
      [departmentId]
    );
    const subDepartments = parseInt(subDeptRes.rows[0].count);

    // Check for subjects in this department
    const subjectRes = await pool.query(
      `SELECT COUNT(*) FROM subjects WHERE department_id = $1 AND is_active = true`,
      [departmentId]
    );
    const subjects = parseInt(subjectRes.rows[0].count);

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

    await pool.query(
      `DELETE FROM departments WHERE id = $1 AND tenant_id = $2`,
      [departmentId, tenantId]
    );

    await pool.query(
      `INSERT INTO academic_audit_logs (tenant_id, action, entity, entity_id)
       VALUES ($1, 'department.deleted', 'department', $2)`,
      [tenantId, departmentId]
    );

    revalidatePath(`/${tenantSlug}/admin/academics/departments`);
    revalidatePath(`/${tenantSlug}/admin/academics`);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// ACTION: getDepartmentTeachers (for head teacher selection)
// ─────────────────────────────────────────────────────────────

export async function getDepartmentTeachers(
  tenantSlug: string
): Promise<{ success: boolean; data: { id: string; name: string; email: string | null }[]; error?: string }> {
  try {
    const tenantId = await resolveTenantId(tenantSlug);
    if (!tenantId) return { success: false, data: [], error: 'Tenant not found.' };

    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT id, first_name, last_name, email
         FROM teachers
         WHERE tenant_id = $1 AND is_active = true
         ORDER BY first_name, last_name`,
        [tenantId]
      );
      const formatted = res.rows.map(t => ({
        id: t.id,
        name: `${t.first_name} ${t.last_name}`.trim(),
        email: t.email,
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
    return { success: true, data: ((data || []) as any).map((t: any) => ({
      id: t.id,
      name: `${t.first_name} ${t.last_name}`.trim(),
      email: t.email,
    })) };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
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
    const tenantId = await resolveTenantId(tenantSlug);
    if (!tenantId) return { success: false, data: [], error: 'Tenant not found.' };

    const pool = getPgPool();
    if (pool) {
      let query = 'SELECT id, name, code FROM departments WHERE tenant_id = $1 AND is_active = true';
      const params: unknown[] = [tenantId];
      if (excludeId) {
        query += ' AND id != $2';
        params.push(excludeId);
      }
      query += ' ORDER BY name';
      const res = await pool.query(query, params);
      return { success: true, data: res.rows };
    }

    let query = createAdminClient()
      .from('departments')
      .select('id, name, code')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name');
    if (excludeId) query = query.neq('id', excludeId);
    const { data, error } = await query;
    if (error) throw error;
    return { success: true, data: (data || []) as any };
  } catch (err: any) {
    return { success: false, data: [], error: err.message };
  }
}