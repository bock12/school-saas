'use server';

import { revalidatePath } from 'next/cache';
import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import {
  findApplicantById,
  findTenantById,
} from '@/lib/db/admissions-db';
import {
  buildEmailContext,
  sendPaymentClearedEmail,
} from '@/lib/admissions/admission-emails';

export async function bursaryVerifyAndClearPayment(
  tenantSlug: string,
  applicantId: string,
  receiptNumber: string,
  paymentMethod?: string,
  notes?: string
) {
  const authorization = await requireServerActionAuthorization({
    permission: 'finance.invoices.manage',
    requestedTenantSlug: tenantSlug,
    resolveResource: { type: 'applicant', id: applicantId },
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  const { data: { user } } = await supabase.auth.getUser();

  const generatedRef = receiptNumber || `REC-2026-${Math.floor(1000 + Math.random() * 9000)}`;

  // 1. Update applicant: set payment_cleared = true, set receipt_number
  const { error: updateError } = await supabase
    .from('applicants')
    .update({
      payment_cleared: true,
      receipt_number: generatedRef,
      payment_method: paymentMethod || 'Bank Transfer',
    })
    .eq('id', applicantId)
    .eq('tenant_id', tenantId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  // 2. Log in admission_history
  await supabase.from('admission_history').insert({
    tenant_id: tenantId,
    applicant_id: applicantId,
    from_stage: 'Enrollment',
    to_stage: 'Enrollment',
    comment: `Official Bursary Financial Clearance Approved. Receipt Ref: ${generatedRef} (${paymentMethod || 'Bank Transfer'}). ${notes ? `Note: ${notes}` : ''}`,
    created_by: user?.id || null,
  });

  // 3. Send payment cleared email to parent
  try {
    const { data: tenantData } = await findTenantById(tenantId);
    const { data: applicant } = await findApplicantById(tenantId, applicantId);

    if (tenantData && applicant) {
      const firstName = typeof applicant.first_name === 'string' ? applicant.first_name : '';
      const lastName = typeof applicant.last_name === 'string' ? applicant.last_name : '';
      const refId = typeof applicant.reference_code === 'string' ? applicant.reference_code : (typeof applicant.id === 'string' ? applicant.id.substring(0, 8) : '');
      const parentName = typeof applicant.parent_name === 'string' ? applicant.parent_name : 'Parent/Guardian';
      const parentEmail = typeof applicant.parent_email === 'string' ? applicant.parent_email : '';
      const schoolName = typeof tenantData.name === 'string' ? tenantData.name : 'School';
      const schoolSlug = typeof tenantData.slug === 'string' ? tenantData.slug : tenantId.substring(0, 8);

      const emailContext = await buildEmailContext({
        first_name: firstName,
        last_name: lastName,
        reference_code: refId,
        parent_name: parentName,
        parent_email: parentEmail,
      }, {
        name: schoolName,
        slug: schoolSlug,
      });

      const classArm = typeof applicant.class_arm === 'string' ? applicant.class_arm : 'Admission Class TBD';
      const studentId = typeof applicant.student_id_number === 'string' ? applicant.student_id_number : refId;

      await sendPaymentClearedEmail({
        ...emailContext,
        studentId,
        classArm,
        enrollmentDate: new Date().toLocaleDateString('en-GB'),
      });
    }
  } catch (emailError) {
    console.error('Failed to send payment cleared email:', emailError);
  }

  revalidatePath(`/${tenantSlug}/admin/bursary`);
  revalidatePath(`/${tenantSlug}/admin/students/admissions`);
  revalidatePath(`/${tenantSlug}/apply/status`);
  return { success: true, receiptNumber: generatedRef };
}

export async function bursaryRejectPaymentReceipt(
  tenantSlug: string,
  applicantId: string,
  reason: string
) {
  const authorization = await requireServerActionAuthorization({
    permission: 'finance.invoices.manage',
    requestedTenantSlug: tenantSlug,
    resolveResource: { type: 'applicant', id: applicantId },
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  const { data: { user } } = await supabase.auth.getUser();

  // Clear uploaded receipt details so parent can re-upload valid proof
  const { error: updateError } = await supabase
    .from('applicants')
    .update({
      payment_receipt_url: null,
      transaction_id: null,
      payment_cleared: false,
    })
    .eq('id', applicantId)
    .eq('tenant_id', tenantId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  // Log in admission_history
  await supabase.from('admission_history').insert({
    tenant_id: tenantId,
    applicant_id: applicantId,
    from_stage: 'Enrollment',
    to_stage: 'Enrollment',
    comment: `Proof of payment receipt rejected by Bursary. Reason: ${reason}. Parent requested to re-submit valid receipt.`,
    created_by: user?.id || null,
  });

  revalidatePath(`/${tenantSlug}/admin/bursary`);
  revalidatePath(`/${tenantSlug}/admin/students/admissions`);
  revalidatePath(`/${tenantSlug}/apply/status`);
  return { success: true };
}

export async function updateBursarySettingsAction(
  tenantSlug: string,
  settings: Record<string, unknown>
) {
  const authorization = await requireServerActionAuthorization({
    permission: 'finance.invoices.manage',
    requestedTenantSlug: tenantSlug,
  });
  const supabase = authorization.supabase;
  const tenantId = authorization.target.tenantId;

  const { error } = await supabase
    .from('tenants')
    .update({ bursary_settings: settings })
    .eq('id', tenantId);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath(`/${tenantSlug}/admin/bursary`);
  revalidatePath(`/${tenantSlug}/admin/students/admissions`);
  revalidatePath(`/${tenantSlug}/apply/status`);
  return { success: true };
}
