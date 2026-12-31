'use server';

import {
  authorizeServerAction,
  requireServerActionAuthorization,
} from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import { checkDuplicateContact } from '@/lib/validation/uniqueness';
import {
  provisionPortalAccountWithPassword,
  type ProvisionedCredentialResult,
} from '@/app/[tenant]/login/provision-auth';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StudentRecord {
  id: string;
  tenant_id: string;
  profile_id: string | null;
  admission_number: string | null;
  first_name: string;
  last_name: string;
  date_of_birth: string | null;
  gender: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  guardian_relationship: string | null;
  blood_group: string | null;
  medical_notes: string | null;
  avatar_url: string | null;
  is_active: boolean;
  admitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentPayload {
  first_name: string;
  last_name: string;
  email?: string | null;
  phone?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  address?: string | null;
  guardian_name?: string | null;
  guardian_phone?: string | null;
  guardian_email?: string | null;
  guardian_relationship?: string | null;
  blood_group?: string | null;
  medical_notes?: string | null;
  avatar_url?: string | null;
  admission_number?: string | null;
  generate_credentials?: boolean;
}

export interface StudentFilters {
  search?: string;
  is_active?: boolean;
  limit?: number;
  offset?: number;
}

function generateAdmissionNumber(): string {
  return `ADM-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
}

function normalizeGender(gender: string | null | undefined): 'male' | 'female' | 'other' | null {
  const normalized = typeof gender === 'string' ? gender.trim().toLowerCase() : '';
  if (normalized === 'male' || normalized === 'm') return 'male';
  if (normalized === 'female' || normalized === 'f') return 'female';
  if (normalized === 'other') return 'other';
  return null;
}

type RawStudentRow = Omit<StudentRecord, 'created_at' | 'updated_at' | 'date_of_birth' | 'admitted_at'> & {
  created_at: Date | string | null;
  updated_at: Date | string | null;
  date_of_birth: Date | string | null;
  admitted_at: Date | string | null;
};

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'An unexpected error occurred.';
}

function sanitizePostgrestSearch(raw: string): string {
  return raw.replace(/[,()%*\\]/g, ' ').trim().slice(0, 100);
}

function normalizeStudentRecord(row: RawStudentRow): StudentRecord {
  return {
    ...row,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : (row.created_at ? String(row.created_at) : ''),
    updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : (row.updated_at ? String(row.updated_at) : ''),
    date_of_birth: row.date_of_birth instanceof Date ? row.date_of_birth.toISOString().split('T')[0] : (row.date_of_birth ? String(row.date_of_birth) : null),
    admitted_at: row.admitted_at instanceof Date ? row.admitted_at.toISOString() : (row.admitted_at ? String(row.admitted_at) : null),
  };
}

export async function getStudents(
  tenantSlug: string,
  filters: StudentFilters = {}
): Promise<{ success: boolean; data: StudentRecord[]; total: number; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, data: [], total: 0, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, data: [], total: 0, error: 'Tenant not found.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const conditions: string[] = ['s.tenant_id = $1'];
      const params: unknown[] = [tenantId];
      let pIdx = 2;

      if (filters.search) {
        conditions.push(`(s.first_name ILIKE $${pIdx} OR s.last_name ILIKE $${pIdx} OR s.admission_number ILIKE $${pIdx} OR s.email ILIKE $${pIdx})`);
        params.push(`%${filters.search}%`);
        pIdx++;
      }
      if (filters.is_active !== undefined) {
        conditions.push(`s.is_active = $${pIdx}`);
        params.push(filters.is_active);
        pIdx++;
      }

      const where = conditions.join(' AND ');
      const limit = Math.min(Math.max(1, Math.floor(filters.limit ?? 50)), 500);
      const offset = Math.max(0, Math.floor(filters.offset ?? 0));

      const countRes = await pool.query(
        `SELECT COUNT(*) FROM students s WHERE ${where}`,
        params
      );
      const total = parseInt(String(countRes.rows[0].count), 10);

      const dataRes = await pool.query(
        `SELECT * FROM students s
          WHERE ${where}
          ORDER BY s.last_name ASC, s.first_name ASC
          LIMIT $${pIdx} OFFSET $${pIdx + 1}`,
        [...params, limit, offset]
      );
      const formatted = dataRes.rows.map((s: RawStudentRow) => normalizeStudentRecord(s));

      return { success: true, data: formatted, total };
    }

    let query = createAdminClient()
      .from('students')
      .select('*', { count: 'exact' })
      .eq('tenant_id', tenantId)
      .order('last_name');

    if (filters.search) {
      const safeSearch = sanitizePostgrestSearch(filters.search);
      if (safeSearch) {
        query = query.or(`first_name.ilike.%${safeSearch}%,last_name.ilike.%${safeSearch}%,admission_number.ilike.%${safeSearch}%`);
      }
    }
    if (filters.is_active !== undefined) query = query.eq('is_active', filters.is_active);
    query = query.limit(Math.min(Math.max(1, Math.floor(filters.limit ?? 50)), 500));

    const { data, count, error } = await query;
    if (error) throw error;
    return { success: true, data: ((data || []) as RawStudentRow[]).map(normalizeStudentRecord), total: count || 0 };
  } catch (err: unknown) {
    console.error('getStudents error:', err);
    return { success: false, data: [], total: 0, error: getErrorMessage(err) };
  }
}

export async function getStudentById(
  tenantSlug: string,
  studentId: string
): Promise<{ success: boolean; data?: StudentRecord; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  const tenantId = authorization.target.tenantId;
  if (!tenantId) {
    return { success: false, error: 'Tenant not found.' };
  }

  if (!studentId || !UUID_REGEX.test(studentId)) {
    return { success: false, error: 'Invalid student identifier.' };
  }

  try {
    const pool = getPgPool();
    if (pool) {
      const res = await pool.query(
        `SELECT * FROM students WHERE id = $1 AND tenant_id = $2`,
        [studentId, tenantId]
      );
      if (res.rows.length === 0) return { success: false, error: 'Student not found.' };
      const row = res.rows[0];
      return {
        success: true,
        data: normalizeStudentRecord(row),
      };
    }

    const { data, error } = await createAdminClient()
      .from('students')
      .select('*')
      .eq('id', studentId)
      .eq('tenant_id', tenantId)
      .single();
    if (error) throw error;
    return { success: true, data: normalizeStudentRecord(data as RawStudentRow) };
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function addStudent(
  tenantSlug: string,
  payload: StudentPayload,
  sectionId?: string | null
): Promise<{
  success: boolean;
  student?: StudentRecord;
  credentials?: ProvisionedCredentialResult[];
  credentialWarning?: string;
  error?: string;
}> {
  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  // Check for duplicate email or phone
  if (payload.email || payload.phone) {
    const duplicateCheck = await checkDuplicateContact(tenantId, {
      email: payload.email,
      phone: payload.phone,
    });

    if (duplicateCheck.isDuplicate) {
      return {
        success: false,
        error: `Email or phone already exists for ${duplicateCheck.conflictWith} "${duplicateCheck.conflictId?.substring(0, 8)}..."`
      };
    }
  }

  if (sectionId && !UUID_REGEX.test(sectionId)) {
    return { success: false, error: 'Invalid section identifier.' };
  }

  try {
    const pool = getPgPool();
    const admissionNumber = payload.admission_number ?? generateAdmissionNumber();
    const gender = normalizeGender(payload.gender);

    if (pool) {
      if (sectionId) {
        const preCheck = await pool.query(
          `SELECT id FROM sections WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [sectionId, tenantId]
        );
        if (preCheck.rows.length === 0) {
          return { success: false, error: 'Section not found for this school.' };
        }
      }
      const res = await pool.query(
        `INSERT INTO students (
            tenant_id, first_name, last_name, email, phone, gender, date_of_birth,
            address, guardian_name, guardian_phone, guardian_email, guardian_relationship,
            blood_group, medical_notes, avatar_url, admission_number, is_active, admitted_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
          RETURNING *`,
        [
          tenantId,
          payload.first_name,
          payload.last_name,
          payload.email ?? null,
          payload.phone ?? null,
          gender,
          payload.date_of_birth ?? null,
          payload.address ?? null,
          payload.guardian_name ?? null,
          payload.guardian_phone ?? null,
          payload.guardian_email ?? null,
          payload.guardian_relationship ?? null,
          payload.blood_group ?? null,
          payload.medical_notes ?? null,
          payload.avatar_url ?? null,
          admissionNumber,
          true,
          new Date().toISOString(),
        ]
      );

      const student = res.rows[0];

      if (sectionId) {
        const yearRes = await pool.query(
          `SELECT id FROM academic_years WHERE tenant_id = $1 AND is_current = true LIMIT 1`,
          [tenantId]
        );
        if (yearRes.rows.length > 0) {
          await pool.query(
            `INSERT INTO class_enrollments (tenant_id, student_id, section_id, academic_year_id)
             VALUES ($1, $2, $3, $4)`,
            [tenantId, student.id, sectionId, yearRes.rows[0].id]
          );
        }
      }

      let credentials: ProvisionedCredentialResult[] | undefined;
      let credentialWarning: string | undefined;
      if (payload.generate_credentials) {
        try {
          const cred = await provisionPortalAccountWithPassword({
            adminSupabase: createAdminClient(),
            tenantId,
            role: 'student',
            fullName: `${payload.first_name} ${payload.last_name}`.trim(),
            email: payload.email ?? null,
            phone: payload.phone ?? null,
            identifier: admissionNumber,
            recordTable: 'students',
            recordId: String(student.id),
          });
          student.profile_id = cred.userId;
          credentials = [cred];
        } catch (credErr) {
          credentialWarning =
            credErr instanceof Error ? credErr.message : 'Student admitted, but portal login creation failed.';
        }
      }

      revalidatePath(`/${tenantSlug}/admin/students`);
      revalidatePath(`/${tenantSlug}/admin/students/admissions`);
      revalidatePath(`/${tenantSlug}/admin/users-roles`);

      return {
        success: true,
        student: normalizeStudentRecord(student),
        credentials,
        credentialWarning,
      };
    }

    const admin = createAdminClient();
    if (sectionId) {
      const { data: sectionData } = await admin
        .from('sections')
        .select('id')
        .eq('id', sectionId)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (!sectionData) {
        return { success: false, error: 'Section not found for this school.' };
      }
    }

    const { data: student, error } = await admin
      .from('students')
      .insert({
        tenant_id: tenantId,
        first_name: payload.first_name,
        last_name: payload.last_name,
        email: payload.email ?? null,
        phone: payload.phone ?? null,
        gender,
        date_of_birth: payload.date_of_birth ?? null,
        address: payload.address ?? null,
        guardian_name: payload.guardian_name ?? null,
        guardian_phone: payload.guardian_phone ?? null,
        guardian_email: payload.guardian_email ?? null,
        guardian_relationship: payload.guardian_relationship ?? null,
        blood_group: payload.blood_group ?? null,
        medical_notes: payload.medical_notes ?? null,
        avatar_url: payload.avatar_url ?? null,
        admission_number: admissionNumber,
        is_active: true,
        admitted_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error) throw error;

    if (sectionId) {

      const { data: yearData } = await admin
        .from('academic_years')
        .select('id')
        .eq('tenant_id', tenantId)
        .eq('is_current', true)
        .single();

      if (yearData) {
        await admin
          .from('class_enrollments')
          .insert({
            tenant_id: tenantId,
            student_id: student.id,
            section_id: sectionId,
            academic_year_id: yearData.id,
          });
      }
    }

    let credentials: ProvisionedCredentialResult[] | undefined;
    let credentialWarning: string | undefined;
    if (payload.generate_credentials) {
      try {
        const cred = await provisionPortalAccountWithPassword({
          adminSupabase: admin,
          tenantId,
          role: 'student',
          fullName: `${payload.first_name} ${payload.last_name}`.trim(),
          email: payload.email ?? null,
          phone: payload.phone ?? null,
          identifier: admissionNumber,
          recordTable: 'students',
          recordId: String(student.id),
        });
        student.profile_id = cred.userId;
        credentials = [cred];
      } catch (credErr) {
        credentialWarning =
          credErr instanceof Error ? credErr.message : 'Student admitted, but portal login creation failed.';
      }
    }

    revalidatePath(`/${tenantSlug}/admin/students`);
    revalidatePath(`/${tenantSlug}/admin/students/admissions`);
    revalidatePath(`/${tenantSlug}/admin/users-roles`);

    return {
      success: true,
      student: normalizeStudentRecord(student),
      credentials,
      credentialWarning,
    };
  } catch (err: unknown) {
    console.error('addStudent error:', err);
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function updateStudent(
  tenantSlug: string,
  studentId: string,
  payload: Partial<StudentPayload>,
  sectionId?: string | null
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  if (!studentId || !UUID_REGEX.test(studentId)) {
    return { success: false, error: 'Invalid student identifier.' };
  }

  // Check for duplicate email or phone (excluding current student)
  if (payload.email !== undefined || payload.phone !== undefined) {
    const duplicateCheck = await checkDuplicateContact(tenantId, {
      email: payload.email ?? undefined,
      phone: payload.phone ?? undefined,
      excludeId: studentId,
      excludeType: 'student',
    });

    if (duplicateCheck.isDuplicate) {
      return {
        success: false,
        error: `Email or phone already exists for ${duplicateCheck.conflictWith} "${duplicateCheck.conflictId?.substring(0, 8)}..."`
      };
    }
  }

  try {
    const pool = getPgPool();
    const gender = normalizeGender(payload.gender);
    if (pool) {
      const sets: string[] = ['updated_at = NOW()'];
      const params: unknown[] = [];
      let pIdx = 1;

      if (payload.first_name !== undefined)        { sets.push(`first_name = $${pIdx++}`);            params.push(payload.first_name); }
      if (payload.last_name !== undefined)         { sets.push(`last_name = $${pIdx++}`);             params.push(payload.last_name); }
      if (payload.email !== undefined)             { sets.push(`email = $${pIdx++}`);                 params.push(payload.email ?? null); }
      if (payload.phone !== undefined)             { sets.push(`phone = $${pIdx++}`);                 params.push(payload.phone ?? null); }
      if (payload.gender !== undefined)            { sets.push(`gender = $${pIdx++}`);                params.push(gender); }
      if (payload.date_of_birth !== undefined)     { sets.push(`date_of_birth = $${pIdx++}`);         params.push(payload.date_of_birth ?? null); }
      if (payload.address !== undefined)           { sets.push(`address = $${pIdx++}`);               params.push(payload.address ?? null); }
      if (payload.guardian_name !== undefined)     { sets.push(`guardian_name = $${pIdx++}`);         params.push(payload.guardian_name ?? null); }
      if (payload.guardian_phone !== undefined)    { sets.push(`guardian_phone = $${pIdx++}`);        params.push(payload.guardian_phone ?? null); }
      if (payload.guardian_email !== undefined)    { sets.push(`guardian_email = $${pIdx++}`);        params.push(payload.guardian_email ?? null); }
      if (payload.guardian_relationship !== undefined) { sets.push(`guardian_relationship = $${pIdx++}`); params.push(payload.guardian_relationship ?? null); }
      if (payload.blood_group !== undefined)       { sets.push(`blood_group = $${pIdx++}`);            params.push(payload.blood_group ?? null); }
      if (payload.medical_notes !== undefined)     { sets.push(`medical_notes = $${pIdx++}`);           params.push(payload.medical_notes ?? null); }
      if (payload.avatar_url !== undefined)      { sets.push(`avatar_url = $${pIdx++}`);              params.push(payload.avatar_url ?? null); }

      params.push(studentId, tenantId);
      await pool.query(
        `UPDATE students SET ${sets.join(', ')} WHERE id = $${pIdx} AND tenant_id = $${pIdx + 1}`,
        params
      );
    } else {
      const updates: Record<string, unknown> = {};
      if (payload.first_name !== undefined) updates.first_name = payload.first_name;
      if (payload.last_name !== undefined) updates.last_name = payload.last_name;
      if (payload.email !== undefined) updates.email = payload.email ?? null;
      if (payload.phone !== undefined) updates.phone = payload.phone ?? null;
      if (payload.gender !== undefined) updates.gender = gender;
      if (payload.date_of_birth !== undefined) updates.date_of_birth = payload.date_of_birth ?? null;
      if (payload.address !== undefined) updates.address = payload.address ?? null;
      if (payload.guardian_name !== undefined) updates.guardian_name = payload.guardian_name ?? null;
      if (payload.guardian_phone !== undefined) updates.guardian_phone = payload.guardian_phone ?? null;
      if (payload.guardian_email !== undefined) updates.guardian_email = payload.guardian_email ?? null;
      if (payload.guardian_relationship !== undefined) updates.guardian_relationship = payload.guardian_relationship ?? null;
      if (payload.blood_group !== undefined) updates.blood_group = payload.blood_group ?? null;
      if (payload.medical_notes !== undefined) updates.medical_notes = payload.medical_notes ?? null;
      if (payload.avatar_url !== undefined) updates.avatar_url = payload.avatar_url ?? null;

      const { error } = await createAdminClient()
        .from('students')
        .update(updates)
        .eq('id', studentId)
        .eq('tenant_id', tenantId);

      if (error) throw error;
    }

    if (sectionId) {
      if (!UUID_REGEX.test(sectionId)) {
        return { success: false, error: 'Invalid section identifier.' };
      }
      const admin = createAdminClient();
      const { data: sectionData } = await admin
        .from('sections')
        .select('id')
        .eq('id', sectionId)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (!sectionData) {
        return { success: false, error: 'Section not found for this school.' };
      }

      const { data: yearData } = await admin
        .from('academic_years')
        .select('id')
        .eq('tenant_id', tenantId)
        .eq('is_current', true)
        .maybeSingle();

      if (yearData) {
        // class_enrollments unique constraint is (student_id, section_id, academic_year_id).
        // Update the existing enrollment for the current year if present; otherwise insert.
        const { data: existingEnrollment } = await admin
          .from('class_enrollments')
          .select('id, section_id')
          .eq('tenant_id', tenantId)
          .eq('student_id', studentId)
          .eq('academic_year_id', yearData.id)
          .maybeSingle();

        if (existingEnrollment) {
          if (existingEnrollment.section_id !== sectionId) {
            const { error: enrollUpdateError } = await admin
              .from('class_enrollments')
              .update({ section_id: sectionId })
              .eq('id', existingEnrollment.id)
              .eq('tenant_id', tenantId);
            if (enrollUpdateError) throw enrollUpdateError;
          }
        } else {
          const { error: enrollInsertError } = await admin
            .from('class_enrollments')
            .insert({
              tenant_id: tenantId,
              student_id: studentId,
              section_id: sectionId,
              academic_year_id: yearData.id,
            });
          if (enrollInsertError) throw enrollInsertError;
        }
      }
    }

    revalidatePath(`/${tenantSlug}/admin/students`);
    revalidatePath(`/${tenantSlug}/admin/students/${studentId}`);
    return { success: true };
  } catch (err: unknown) {
    console.error('updateStudent error:', err);
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function deleteStudent(
  tenantSlug: string,
  studentId: string
): Promise<{ success: boolean; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  const tenantId = authorization.target.tenantId;

  if (!studentId || !UUID_REGEX.test(studentId)) {
    return { success: false, error: 'Invalid student identifier.' };
  }

  try {
    const admin = createAdminClient();

    await admin
      .from('class_enrollments')
      .delete()
      .eq('student_id', studentId)
      .eq('tenant_id', tenantId);

    const { error } = await admin
      .from('students')
      .delete()
      .eq('id', studentId)
      .eq('tenant_id', tenantId);

    if (error) throw error;

    revalidatePath(`/${tenantSlug}/admin/students`);
    return { success: true };
  } catch (err: unknown) {
    console.error('deleteStudent error:', err);
    return { success: false, error: getErrorMessage(err) };
  }
}

interface AuthorizedStudentLookupRow {
  id: string;
  tenant_id: string;
  profile_id: string | null;
  admission_number: string | null;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
}

type AuthorizedStudentsActionContext = Extract<
  Awaited<ReturnType<typeof authorizeServerAction>>,
  { ok: true }
>;

function getAuthorizedStudentTenantIds(authorization: AuthorizedStudentsActionContext): string[] {
  const tenantId = authorization.target.tenantId;
  if (
    authorization.authContext.baseRole === 'org_admin' &&
    tenantId === authorization.authContext.tenantId &&
    authorization.authContext.organizationSubtenantIds.length > 0
  ) {
    return Array.from(new Set([tenantId, ...authorization.authContext.organizationSubtenantIds]));
  }
  return [tenantId];
}

async function resolveAuthorizedStudentRecord(
  authorization: AuthorizedStudentsActionContext,
  studentIdentifier: string
): Promise<{
  student: AuthorizedStudentLookupRow | null;
  allowedTenantIds: string[];
  lookupError?: string;
}> {
  const allowedTenantIds = getAuthorizedStudentTenantIds(authorization);
  let hadSuccessfulLookup = false;
  let lastLookupError: string | undefined;

  const pool = getPgPool();
  if (pool) {
    try {
      const byIdRes = await pool.query<AuthorizedStudentLookupRow>(
        `SELECT id, tenant_id, profile_id, admission_number, first_name, last_name, email, phone
           FROM public.students
          WHERE id = $1
            AND tenant_id = ANY($2::uuid[])
          LIMIT 1`,
        [studentIdentifier, allowedTenantIds]
      );
      hadSuccessfulLookup = true;
      if (byIdRes.rows[0]) {
        return { student: byIdRes.rows[0], allowedTenantIds };
      }

      const byLinkedIdRes = await pool.query<AuthorizedStudentLookupRow>(
        `SELECT id, tenant_id, profile_id, admission_number, first_name, last_name, email, phone
           FROM public.students
          WHERE (profile_id = $1 OR applicant_id = $1)
            AND tenant_id = ANY($2::uuid[])
          LIMIT 1`,
        [studentIdentifier, allowedTenantIds]
      );
      if (byLinkedIdRes.rows[0]) {
        return { student: byLinkedIdRes.rows[0], allowedTenantIds };
      }
    } catch (pgErr) {
      lastLookupError = getErrorMessage(pgErr);
      console.warn('resolveAuthorizedStudentRecord pg lookup failed:', lastLookupError);
    }
  }

  const trySupabaseClientLookup = async (
    client: ReturnType<typeof createAdminClient> | AuthorizedStudentsActionContext['supabase'],
    label: string
  ): Promise<AuthorizedStudentLookupRow | null> => {
    const columns = 'id, tenant_id, profile_id, admission_number, first_name, last_name, email, phone';
    const { data: byId, error: byIdErr } = await client
      .from('students')
      .select(columns)
      .eq('id', studentIdentifier)
      .in('tenant_id', allowedTenantIds)
      .maybeSingle();

    if (byIdErr) {
      lastLookupError = byIdErr.message;
      console.warn(`resolveAuthorizedStudentRecord ${label} id lookup failed:`, byIdErr.message);
      return null;
    }

    hadSuccessfulLookup = true;
    if (byId) {
      return byId as AuthorizedStudentLookupRow;
    }

    for (const column of ['profile_id', 'applicant_id'] as const) {
      const { data: byLinked, error: byLinkedErr } = await client
        .from('students')
        .select(columns)
        .eq(column, studentIdentifier)
        .in('tenant_id', allowedTenantIds)
        .maybeSingle();

      if (!byLinkedErr && byLinked) {
        return byLinked as AuthorizedStudentLookupRow;
      }
    }

    return null;
  };

  try {
    const admin = createAdminClient();
    const adminMatch = await trySupabaseClientLookup(admin, 'admin');
    if (adminMatch) {
      return { student: adminMatch, allowedTenantIds };
    }
  } catch (adminErr) {
    lastLookupError = getErrorMessage(adminErr);
    console.warn('resolveAuthorizedStudentRecord admin client unavailable:', lastLookupError);
  }

  if (!hadSuccessfulLookup) {
    const sessionMatch = await trySupabaseClientLookup(authorization.supabase, 'session');
    if (sessionMatch) {
      return { student: sessionMatch, allowedTenantIds };
    }
  }

  if (!hadSuccessfulLookup) {
    return {
      student: null,
      allowedTenantIds,
      lookupError: lastLookupError || 'Unable to verify student record.',
    };
  }

  return { student: null, allowedTenantIds };
}

export async function toggleStudentActive(
  tenantSlug: string,
  studentId: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  if (!studentId || !UUID_REGEX.test(studentId)) {
    return { success: false, error: 'Invalid student identifier.' };
  }

  try {
    const { student: existingStudent, lookupError } = await resolveAuthorizedStudentRecord(
      authorization,
      studentId
    );

    if (lookupError) {
      return { success: false, error: lookupError };
    }
    if (!existingStudent) {
      return { success: false, error: 'Student not found.' };
    }

    const pool = getPgPool();
    if (pool) {
      const updRes = await pool.query(
        `UPDATE public.students
            SET is_active = $1,
                updated_at = NOW()
          WHERE id = $2
            AND tenant_id = $3
          RETURNING id`,
        [isActive, existingStudent.id, existingStudent.tenant_id]
      );
      if (updRes.rows.length === 0) {
        return { success: false, error: 'Student not found.' };
      }
    } else {
      const admin = createAdminClient();
      const { error } = await admin
        .from('students')
        .update({ is_active: isActive })
        .eq('id', existingStudent.id)
        .eq('tenant_id', existingStudent.tenant_id);

      if (error) throw error;
    }

    revalidatePath(`/${tenantSlug}/admin/students`);
    revalidatePath(`/${tenantSlug}/admin/students/${existingStudent.id}`);
    return { success: true };
  } catch (err: unknown) {
    console.error('toggleStudentActive error:', err);
    return { success: false, error: getErrorMessage(err) };
  }
}

export async function generateStudentPortalCredentials(
  tenantSlug: string,
  studentId: string,
  options?: { email?: string | null; customPassword?: string | null }
): Promise<{ success: boolean; credential?: ProvisionedCredentialResult; error?: string }> {
  const authorization = await authorizeServerAction({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });

  if (!authorization.ok) {
    return { success: false, error: authorization.error };
  }

  if (!studentId || !UUID_REGEX.test(studentId)) {
    return { success: false, error: 'Invalid student identifier.' };
  }

  try {
    const { student, lookupError } = await resolveAuthorizedStudentRecord(authorization, studentId);

    if (lookupError) {
      return { success: false, error: lookupError };
    }
    if (!student) {
      return { success: false, error: 'Student not found.' };
    }

    const studentTenantId = student.tenant_id;
    const requestedEmail = options?.email?.trim().toLowerCase() || '';
    const effectiveEmail = requestedEmail || student.email || null;

    const pool = getPgPool();
    if (requestedEmail && !student.email && pool) {
      await pool.query(
        `UPDATE public.students
            SET email = $1,
                updated_at = NOW()
          WHERE id = $2
            AND tenant_id = $3`,
        [requestedEmail, student.id, studentTenantId]
      );
    }

    const admin = createAdminClient();
    if (requestedEmail && !student.email && !pool) {
      await admin
        .from('students')
        .update({ email: requestedEmail })
        .eq('id', student.id)
        .eq('tenant_id', studentTenantId);
    }

    const credential = await provisionPortalAccountWithPassword({
      adminSupabase: admin,
      tenantId: studentTenantId,
      role: 'student',
      fullName: `${student.first_name || ''} ${student.last_name || ''}`.trim() || 'Student',
      email: effectiveEmail,
      phone: student.phone,
      identifier: student.admission_number,
      recordTable: 'students',
      recordId: student.id,
      existingProfileId: student.profile_id,
      customPassword: options?.customPassword ?? null,
      resetExistingPassword: true,
    });

    revalidatePath(`/${tenantSlug}/admin/students`);
    revalidatePath(`/${tenantSlug}/admin/students/${student.id}`);
    revalidatePath(`/${tenantSlug}/admin/users-roles`);

    return { success: true, credential };
  } catch (err: unknown) {
    console.error('generateStudentPortalCredentials error:', err);
    return { success: false, error: getErrorMessage(err) };
  }
}
