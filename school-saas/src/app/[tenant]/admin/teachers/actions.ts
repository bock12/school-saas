'use server';

import { revalidatePath } from 'next/cache';
import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { checkDuplicateContact, DuplicateCheckResult } from '@/lib/validation/uniqueness';

export async function addTeacher(formData: FormData) {
  const tenant = formData.get('tenant') as string;

  const authorization = await requireServerActionAuthorization({
    permission: 'staff.accounts.manage',
    requestedTenantSlug: tenant,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  const email = formData.get('email') as string | null;
  const phone = formData.get('phone') as string | null;

  // Check for duplicate email or phone
  if (email || phone) {
    const duplicateCheck = await checkDuplicateContact(tenantId, {
      email: email || undefined,
      phone: phone || undefined,
    });

    if (duplicateCheck.isDuplicate) {
      return {
        success: false,
        error: `Email or phone already exists for ${duplicateCheck.conflictWith} "${duplicateCheck.conflictId?.substring(0, 8)}..."`
      };
    }
  }

  // 2. Resolve department_id if provided
  const departmentId = formData.get('department_id') as string || null;

  // 3. Insert the teacher
  const { error: teacherError } = await supabase.from('teachers').insert({
    tenant_id: tenantId,
    first_name: formData.get('first_name') as string,
    last_name: formData.get('last_name') as string,
    email: email ?? null,
    phone: phone ?? null,
    department_id: departmentId,
    qualification: formData.get('qualification') as string || null,
    is_active: true,
    date_of_joining: new Date().toISOString().split('T')[0],
  });

  if (teacherError) {
    console.error('Error adding teacher:', teacherError);
    return { success: false, error: teacherError.message };
  }

  revalidatePath(`/admin/teachers`);
  return { success: true };
}
