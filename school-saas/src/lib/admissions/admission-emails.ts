'use server';

import { EmailNotificationChannel } from '@/lib/communication/channels';
import { renderTemplate } from '@/lib/communication/template-engine';

export interface EmailContext {
  applicantName: string;
  applicantRef: string;
  parentName: string;
  parentEmail: string;
  schoolName: string;
  schoolSlug: string;
  statusUrl: string;
  [key: string]: string;
}

const emailChannel = new EmailNotificationChannel();

/**
 * Generate the application status page URL
 */
function getStatusUrl(schoolSlug: string, applicantRef: string): string {
  return `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/${schoolSlug}/apply/status?ref=${applicantRef}`;
}

/**
 * Send application submitted confirmation email
 */
export async function sendApplicationSubmittedEmail(context: EmailContext): Promise<void> {
  const subject = `Application Received - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #1e40af 0%, #3b82f6 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Application Received</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          Thank you for submitting an admission application for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>) to <strong>${context.schoolName}</strong>.
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #3b82f6;">
          <h3 style="margin: 0 0 10px; color: #1e40af;">Application Details</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>School:</strong> ${context.schoolName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Status:</strong> <span style="color: #3b82f6; font-weight: 600;">Under Review</span></p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          Your application has been received and is now in the <strong>Document Verification</strong> stage.
          Our admissions team will review the submitted documents and contact you if any additional information is required.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #1e40af; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Check Application Status
          </a>
        </div>

        <p style="font-size: 14px; color: #64748b; margin-top: 30px;">
          You will receive email updates at each stage of the admission process.
          You can also check the status anytime using the link above.
        </p>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email. For inquiries, contact the school directly.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send document verification started email
 */
export async function sendDocumentVerificationEmail(context: EmailContext): Promise<void> {
  const subject = `Document Verification Started - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Document Verification Started</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          The admission application for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>) has moved to the
          <strong>Document Verification</strong> stage.
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #10b981;">
          <h3 style="margin: 0 0 10px; color: #059669;">Current Status</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Stage:</strong> Document Verification</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Status:</strong> <span style="color: #10b981; font-weight: 600;">In Progress</span></p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          Our admissions team is currently reviewing the submitted documents including:
        </p>
        <ul style="color: #475569; line-height: 1.8;">
          <li>Birth certificate / Age declaration</li>
          <li>Previous school records / Transcripts</li>
          <li>Examination results (NPSE, BECE, WASSCE as applicable)</li>
          <li>Medical fitness certificate</li>
          <li>Parent/guardian identification</li>
        </ul>

        <p style="font-size: 16px; color: #334155;">
          If any documents are missing or require clarification, we will contact you directly.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #059669; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Check Application Status
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send interview scheduled email
 */
export async function sendInterviewScheduledEmail(context: EmailContext & {
  interviewDate: string;
  interviewTime: string;
  interviewLocation: string;
  interviewType: 'virtual' | 'physical';
}): Promise<void> {
  const subject = `Interview Scheduled - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #7c3aed 0%, #a855f7 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Interview Scheduled</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          The admission application for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>) has progressed to the
          <strong>Interview Review</strong> stage. An interview has been scheduled.
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #a855f7;">
          <h3 style="margin: 0 0 10px; color: #7c3aed;">Interview Details</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Date:</strong> ${context.interviewDate}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Time:</strong> ${context.interviewTime}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Type:</strong> ${context.interviewType === 'virtual' ? 'Virtual (Video Call)' : 'Physical (On Campus)'}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Location:</strong> ${context.interviewLocation}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          Please ensure ${context.applicantName} is prepared for the interview.
          For virtual interviews, a meeting link will be sent separately.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #7c3aed; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Check Application Status
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send interview completed email
 */
export async function sendInterviewCompletedEmail(context: EmailContext): Promise<void> {
  const subject = `Interview Completed - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Interview Completed</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          The interview for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>) has been completed.
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #10b981;">
          <h3 style="margin: 0 0 10px; color: #059669;">Status Update</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Stage:</strong> Interview Review</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Status:</strong> <span style="color: #10b981; font-weight: 600;">Completed</span></p>
          <p style="margin: 5px 0; color: #475569;"><strong>Next Stage:</strong> Principal Approval</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          The interview assessment has been recorded and the application is now moving to
          the <strong>Principal Approval</strong> stage for final review and decision.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #059669; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Check Application Status
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send offer generated email
 */
export async function sendOfferGeneratedEmail(context: EmailContext & {
  offerType: 'admission' | 'conditional';
  offerDetails?: string;
  expiryDate?: string;
}): Promise<void> {
  const subject = `Admission Offer - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #1e40af 0%, #3b82f6 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Admission Offer Generated</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          We are pleased to inform you that an <strong>${context.offerType === 'conditional' ? 'Conditional ' : ''}Admission Offer</strong>
          has been generated for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>).
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #3b82f6;">
          <h3 style="margin: 0 0 10px; color: #1e40af;">Offer Details</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Offer Type:</strong> ${context.offerType === 'conditional' ? 'Conditional Admission' : 'Full Admission'}</p>
          ${context.offerDetails ? `<p style="margin: 5px 0; color: #475569;"><strong>Details:</strong> ${context.offerDetails}</p>` : ''}
          ${context.expiryDate ? `<p style="margin: 5px 0; color: #475569;"><strong>Offer Expires:</strong> ${context.expiryDate}</p>` : ''}
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          Please log in to the admission portal to review and accept this offer.
          ${context.expiryDate ? `This offer is valid until <strong>${context.expiryDate}</strong>.` : ''}
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #1e40af; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Review & Accept Offer
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send offer accepted email
 */
export async function sendOfferAcceptedEmail(context: EmailContext & {
  nextSteps: string;
}): Promise<void> {
  const subject = `Offer Accepted - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Admission Offer Accepted</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          Thank you for accepting the admission offer for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>).
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #10b981;">
          <h3 style="margin: 0 0 10px; color: #059669;">Confirmation</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Status:</strong> <span style="color: #10b981; font-weight: 600;">Offer Accepted</span></p>
          <p style="margin: 5px 0; color: #475569;"><strong>Next Stage:</strong> Payment Review</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          ${context.nextSteps}
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #059669; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Check Application Status
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send payment received email
 */
export async function sendPaymentReceivedEmail(context: EmailContext & {
  amount: string;
  paymentReference: string;
  paymentDate: string;
}): Promise<void> {
  const subject = `Payment Received - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #7c3aed 0%, #a855f7 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Payment Received</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          We have received your payment for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>).
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #a855f7;">
          <h3 style="margin: 0 0 10px; color: #7c3aed;">Payment Details</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Amount:</strong> ${context.amount}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Payment Reference:</strong> ${context.paymentReference}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Date:</strong> ${context.paymentDate}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Application Ref:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          Your payment is now under review. Once verified, the enrollment process will be completed.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #7c3aed; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Check Application Status
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send payment cleared/enrolled email
 */
export async function sendPaymentClearedEmail(context: EmailContext & {
  studentId: string;
  classArm: string;
  enrollmentDate: string;
}): Promise<void> {
  const subject = `Enrollment Confirmed - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Enrollment Confirmed</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          Congratulations! The enrollment for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>) has been completed.
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #10b981;">
          <h3 style="margin: 0 0 10px; color: #059669;">Enrollment Details</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Student ID:</strong> ${context.studentId}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Class/Arm:</strong> ${context.classArm}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Enrollment Date:</strong> ${context.enrollmentDate}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Application Ref:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          ${context.applicantName} is now officially enrolled at <strong>${context.schoolName}</strong>.
          Welcome to our school community!
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #059669; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            View Enrollment Details
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send application rejected email
 */
export async function sendApplicationRejectedEmail(context: EmailContext & {
  rejectionReason: string;
}): Promise<void> {
  const subject = `Application Update - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #dc2626 0%, #ef4444 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Application Update</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          We regret to inform you that the admission application for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>) has not been successful at this time.
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #ef4444;">
          <h3 style="margin: 0 0 10px; color: #dc2626;">Application Status</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Status:</strong> <span style="color: #ef4444; font-weight: 600;">Not Successful</span></p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reason:</strong> ${context.rejectionReason}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          We understand this may be disappointing. If you would like to discuss this decision
          or explore other options, please contact the school's admissions office directly.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #dc2626; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            View Application Details
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send assessment scheduled email
 */
export async function sendAssessmentScheduledEmail(context: EmailContext & {
  assessmentDate: string;
  assessmentTime: string;
  assessmentLocation: string;
  assessmentType: 'entrance_exam' | 'placement';
}): Promise<void> {
  const subject = `Assessment Scheduled - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Assessment Scheduled</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          The admission application for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>) has progressed to the
          <strong>Assessment Review</strong> stage. An entrance assessment has been scheduled.
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #a78bfa;">
          <h3 style="margin: 0 0 10px; color: #8b5cf6;">Assessment Details</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Date:</strong> ${context.assessmentDate}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Time:</strong> ${context.assessmentTime}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Type:</strong> ${context.assessmentType === 'entrance_exam' ? 'Entrance Examination' : 'Placement Test'}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Location:</strong> ${context.assessmentLocation}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          Please ensure ${context.applicantName} brings required identification and any relevant
          documentation to the assessment. Calculators may be allowed for mathematics sections.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #8b5cf6; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Check Application Status
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Send resubmission received email
 */
export async function sendResubmissionReceivedEmail(context: EmailContext): Promise<void> {
  const subject = `Application Resubmitted - ${context.applicantRef} - ${context.schoolName}`;

  const html = renderTemplate(`
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #1e40af 0%, #3b82f6 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0;">
        <h1 style="margin: 0; font-size: 24px;">Application Resubmitted</h1>
        <p style="margin: 10px 0 0; opacity: 0.9;">${context.schoolName}</p>
      </div>

      <div style="background: #f8fafc; padding: 30px; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="font-size: 16px; color: #334155;">Dear ${context.parentName},</p>

        <p style="font-size: 16px; color: #334155;">
          We have received your resubmitted application for <strong>${context.applicantName}</strong>
          (Reference: <strong>${context.applicantRef}</strong>).
        </p>

        <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #3b82f6;">
          <h3 style="margin: 0 0 10px; color: #1e40af;">Status Update</h3>
          <p style="margin: 5px 0; color: #475569;"><strong>Status:</strong> <span style="color: #3b82f6; font-weight: 600;">Resubmitted - Under Review</span></p>
          <p style="margin: 5px 0; color: #475569;"><strong>Stage:</strong> Document Verification</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Applicant:</strong> ${context.applicantName}</p>
          <p style="margin: 5px 0; color: #475569;"><strong>Reference:</strong> ${context.applicantRef}</p>
        </div>

        <p style="font-size: 16px; color: #334155;">
          Your updated application and documents are now being reviewed by our admissions team.
          You will be notified of the outcome once the review is complete.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${context.statusUrl}"
             style="background: #1e40af; color: white; padding: 14px 28px; border-radius: 6px; text-decoration: none; font-weight: 600; display: inline-block;">
            Check Application Status
          </a>
        </div>

        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;">

        <p style="font-size: 12px; color: #94a3b8;">
          This is an automated message from ${context.schoolName}'s admission system.
          Please do not reply to this email.
        </p>
      </div>
    </div>
  `, context);

  await emailChannel.send({
    notificationId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipientId: context.parentEmail,
    userId: context.parentEmail,
    email: context.parentEmail,
    title: subject,
    body: html,
    priority: 'high',
  });
}

/**
 * Build base email context from applicant data
 */
export async function buildEmailContext(
  applicant: {
    first_name: string;
    last_name: string;
    reference_code: string;
    parent_name: string;
    parent_email: string;
    parent_phone?: string;
  },
  tenant: {
    name: string;
    slug: string;
  }
): Promise<EmailContext> {
  const applicantName = `${applicant.first_name} ${applicant.last_name}`;
  const statusUrl = getStatusUrl(tenant.slug, applicant.reference_code);

  return {
    applicantName,
    applicantRef: applicant.reference_code,
    parentName: applicant.parent_name,
    parentEmail: applicant.parent_email,
    schoolName: tenant.name,
    schoolSlug: tenant.slug,
    statusUrl,
  };
}