'use server';

import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { revalidatePath } from 'next/cache';
import { checkDuplicateContact } from '@/lib/validation/uniqueness';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createParent(tenantSlug: string, formData: FormData) {
  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  const firstName = String(formData.get('firstName') || '').trim();
  const lastName = String(formData.get('lastName') || '').trim();
  const email = String(formData.get('email') || '').trim() || null;
  const phone = String(formData.get('phone') || '').trim() || null;
  const occupation = String(formData.get('occupation') || '').trim() || null;
  const address = String(formData.get('address') || '').trim() || null;
  const grantPortalAccess = formData.get('grantPortalAccess') !== 'false' && formData.get('grantPortalAccess') !== null
    ? formData.get('grantPortalAccess') === 'true' || formData.get('grantPortalAccess') === 'on'
    : true;

  if (!firstName || !lastName || !phone) {
    return {
      success: false,
      error: 'First name, last name, and phone number are required.',
    };
  }

  // Check for duplicate email or phone
  if (email || phone) {
    const duplicateCheck = await checkDuplicateContact(tenantId, {
      email: email || undefined,
      phone: phone || undefined,
    });

    if (duplicateCheck.isDuplicate) {
      return {
        success: false,
        error: `Email or phone already exists for ${duplicateCheck.conflictWith} "${duplicateCheck.conflictId?.substring(0, 8)}..."`,
      };
    }
  }

  let matchedProfileId: string | null = null;
  if (grantPortalAccess && email) {
    const { data: matchedProfile } = await supabase
      .from('profiles')
      .select('id')
      .eq('tenant_id', tenantId)
      .ilike('email', email)
      .maybeSingle();
    if (matchedProfile?.id) {
      matchedProfileId = String(matchedProfile.id);
    }
  }

  const parentData = {
    tenant_id: tenantId,
    first_name: firstName,
    last_name: lastName,
    email,
    phone,
    occupation,
    address,
    is_active: grantPortalAccess,
    profile_id: matchedProfileId,
  };

  // 1. Insert Parent
  const { data: parent, error: parentError } = await supabase
    .from('parents')
    .insert([parentData])
    .select('id')
    .single();

  if (parentError || !parent) {
    return {
      success: false,
      error: parentError?.message || 'Failed to create parent contact.',
    };
  }

  // 2. Link Students
  const studentIdsStr = formData.get('studentIds') as string | null;
  const relationshipsStr = formData.get('relationships') as string | null;

  if (studentIdsStr) {
    let studentIds: string[] = [];
    try {
      const parsed = JSON.parse(studentIdsStr);
      studentIds = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      studentIds = studentIdsStr
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
    }

    const validIds = [...new Set(studentIds.filter((id) => UUID_RE.test(id)))];

    let relationships: Record<string, string> = {};
    if (relationshipsStr) {
      try {
        relationships = JSON.parse(relationshipsStr);
      } catch {
        relationships = {};
      }
    }

    if (validIds.length > 0) {
      const { data: ownedStudents, error: ownErr } = await supabase
        .from('students')
        .select('id')
        .eq('tenant_id', tenantId)
        .in('id', validIds);

      if (ownErr) {
        return {
          success: false,
          error: `Contact created, but failed to verify linked students: ${ownErr.message}`,
        };
      }

      const allowedIds: string[] = (ownedStudents || []).map((s: { id: string | number }) => String(s.id));
      if (allowedIds.length > 0) {
        const isPrimaryFlag = formData.get('isFinancial') !== 'false';
        const isEmergencyFlag = formData.get('isEmergency') === 'true';
        const studentParentsData = allowedIds.map((studentId: string) => ({
          tenant_id: tenantId,
          student_id: studentId,
          parent_id: parent.id,
          relationship: String(relationships[studentId] || 'Guardian').trim() || 'Guardian',
          is_primary: isPrimaryFlag,
          is_emergency_contact: isEmergencyFlag,
        }));

        const { error: spError } = await supabase
          .from('student_parents')
          .insert(studentParentsData);

        if (spError) {
          return {
            success: false,
            error: `Contact created, but linking students failed: ${spError.message}`,
          };
        }
      }
    }
  }

  revalidatePath(`/${tenantSlug}/admin/parents`);
  revalidatePath(`/${tenantSlug}/admin/parents/contacts`);
  revalidatePath(`/${tenantSlug}/admin/parents/portal-approvals`);
  return { success: true, parent };
}

export async function linkStudentToParent(
  tenantSlug: string,
  parentId: string,
  studentId: string,
  relationship: string,
) {
  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  if (!UUID_RE.test(parentId) || !UUID_RE.test(studentId)) {
    return { success: false, error: 'Valid parent and student IDs are required.' };
  }

  const [{ data: ownedParent }, { data: ownedStudent }] = await Promise.all([
    supabase.from('parents').select('id').eq('id', parentId).eq('tenant_id', tenantId).maybeSingle(),
    supabase.from('students').select('id').eq('id', studentId).eq('tenant_id', tenantId).maybeSingle(),
  ]);

  if (!ownedParent || !ownedStudent) {
    return { success: false, error: 'Parent or student record not found for this school.' };
  }

  const { data, error } = await supabase
    .from('student_parents')
    .upsert(
      [
        {
          tenant_id: tenantId,
          parent_id: parentId,
          student_id: studentId,
          relationship: relationship.trim() || 'Guardian',
        },
      ],
      { onConflict: 'student_id,parent_id' },
    );

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath(`/${tenantSlug}/admin/parents`);
  revalidatePath(`/${tenantSlug}/admin/parents/${parentId}`);
  return { success: true, data };
}

export async function deleteParent(tenantSlug: string, parentId: string) {
  const authorization = await requireServerActionAuthorization({
    permission: 'students.records.manage',
    requestedTenantSlug: tenantSlug,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  if (!UUID_RE.test(parentId)) {
    return { success: false, error: 'Invalid parent identifier.' };
  }

  const { error } = await supabase
    .from('parents')
    .delete()
    .eq('id', parentId)
    .eq('tenant_id', tenantId);

  if (error) {
    const code = (error as { code?: string }).code;
    if (code === '23503' || /foreign key|restrict/i.test(error.message)) {
      return {
        success: false,
        error:
          'This parent record cannot be deleted because official school documents are linked to it. Suspend portal access instead to preserve compliance records.',
      };
    }
    return { success: false, error: error.message };
  }

  revalidatePath(`/${tenantSlug}/admin/parents`);
  revalidatePath(`/${tenantSlug}/admin/parents/contacts`);
  revalidatePath(`/${tenantSlug}/admin/parents/portal-approvals`);
  return { success: true };
}
