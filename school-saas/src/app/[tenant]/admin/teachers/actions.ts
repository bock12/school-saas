'use server';

import { revalidatePath } from 'next/cache';
import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { checkDuplicateContact } from '@/lib/validation/uniqueness';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  isValidEmailFormat,
  provisionPortalAccountWithPassword,
  type ProvisionedCredentialResult,
} from '@/app/[tenant]/login/provision-auth';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function addTeacher(formData: FormData): Promise<{
  success: boolean;
  credentials?: ProvisionedCredentialResult[];
  credentialWarning?: string;
  error?: string;
}> {
  const tenant = String(formData.get('tenant') || '');

  const authorization = await requireServerActionAuthorization({
    permission: 'staff.accounts.manage',
    requestedTenantSlug: tenant,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  const firstName = String(formData.get('first_name') || '').trim();
  const lastName = String(formData.get('last_name') || '').trim();
  const email = (formData.get('email') as string | null)?.trim() || null;
  const phone = (formData.get('phone') as string | null)?.trim() || null;
  const generateCredentials =
    formData.get('generate_credentials') === 'true' ||
    formData.get('generate_credentials') === 'on';

  if (generateCredentials && !isValidEmailFormat(email)) {
    return {
      success: false,
      error: 'A valid email address is required to generate teacher login credentials.',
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

  const departmentId = (formData.get('department_id') as string) || null;

  const { data: teacher, error: teacherError } = await supabase
    .from('teachers')
    .insert({
      tenant_id: tenantId,
      first_name: firstName,
      last_name: lastName,
      email: email ?? null,
      phone: phone ?? null,
      department_id: departmentId,
      qualification: (formData.get('qualification') as string) || null,
      is_active: true,
      date_of_joining: new Date().toISOString().split('T')[0],
    })
    .select('id, employee_id, first_name, last_name, email, phone')
    .single();

  if (teacherError || !teacher) {
    console.error('Error adding teacher:', teacherError);
    return { success: false, error: teacherError?.message || 'Failed to add teacher.' };
  }

  let credentials: ProvisionedCredentialResult[] | undefined;
  let credentialWarning: string | undefined;

  if (generateCredentials && email) {
    try {
      const cred = await provisionPortalAccountWithPassword({
        adminSupabase: createAdminClient(),
        tenantId,
        role: 'teacher',
        fullName: `${teacher.first_name || ''} ${teacher.last_name || ''}`.trim() || 'Teacher',
        email,
        phone,
        identifier: teacher.employee_id,
        recordTable: 'teachers',
        recordId: teacher.id,
      });
      credentials = [cred];
    } catch (credErr) {
      credentialWarning =
        credErr instanceof Error ? credErr.message : 'Teacher saved, but portal login creation failed.';
    }
  }

  revalidatePath(`/${tenant}/admin/teachers`);
  revalidatePath(`/${tenant}/admin/users-roles`);
  return { success: true, credentials, credentialWarning };
}

export async function generateTeacherPortalCredentials(
  tenantSlug: string,
  teacherId: string,
  options?: { email?: string | null; customPassword?: string | null }
): Promise<{ success: boolean; credential?: ProvisionedCredentialResult; error?: string }> {
  const authorization = await requireServerActionAuthorization({
    permission: 'staff.accounts.manage',
    requestedTenantSlug: tenantSlug,
  });
  const tenantId = authorization.target.tenantId;

  if (!teacherId || !UUID_REGEX.test(teacherId)) {
    return { success: false, error: 'Invalid teacher identifier.' };
  }

  try {
    const admin = createAdminClient();
    const { data: teacher, error: fetchError } = await admin
      .from('teachers')
      .select('id, profile_id, employee_id, first_name, last_name, email, phone')
      .eq('id', teacherId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (fetchError || !teacher) {
      return { success: false, error: 'Teacher not found.' };
    }

    const effectiveEmail = options?.email?.trim() || teacher.email?.trim() || '';
    if (!isValidEmailFormat(effectiveEmail)) {
      return {
        success: false,
        error: 'This teacher needs a valid email address before portal login credentials can be generated.',
      };
    }

    if (options?.email?.trim() && !teacher.email) {
      await admin
        .from('teachers')
        .update({ email: effectiveEmail.toLowerCase() })
        .eq('id', teacherId)
        .eq('tenant_id', tenantId);
    }

    const credential = await provisionPortalAccountWithPassword({
      adminSupabase: admin,
      tenantId,
      role: 'teacher',
      fullName: `${teacher.first_name || ''} ${teacher.last_name || ''}`.trim() || 'Teacher',
      email: effectiveEmail,
      phone: teacher.phone,
      identifier: teacher.employee_id,
      recordTable: 'teachers',
      recordId: teacher.id,
      existingProfileId: teacher.profile_id,
      customPassword: options?.customPassword ?? null,
      resetExistingPassword: true,
    });

    revalidatePath(`/${tenantSlug}/admin/teachers`);
    revalidatePath(`/${tenantSlug}/admin/users-roles`);
    return { success: true, credential };
  } catch (err) {
    console.error('generateTeacherPortalCredentials error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to generate teacher credentials.',
    };
  }
}
