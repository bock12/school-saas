import { requireSchoolAdmin } from '@/lib/auth/guards';
import { createClient } from '@/lib/supabase/server';
import {
  listApplicantHistoryBatch,
  listClassesWithSections,
  listOnlineApplicants,
  serializeDateOnly,
  serializeIso,
  toNumberOrNull,
} from '@/lib/db/admissions-db';
import { ApplicationsClient } from './_components/applications-client';
import type { Applicant, ApplicantHistoryItem, ClassArmOption } from '../admissions/types';

export const dynamic = 'force-dynamic';

export default async function ApplicationsPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const { school } = await requireSchoolAdmin(tenant);
  const supabase = await createClient();

  const [applicantsRes, classesRes] = await Promise.all([
    listOnlineApplicants(school.id, supabase),
    listClassesWithSections(school.id, supabase),
  ]);

  if (applicantsRes.error) {
    console.error('[ApplicationsPage] Failed to load applicants:', applicantsRes.error);
  }

  const dbApplicants = applicantsRes.data || [];
  const applicantIds = dbApplicants.map((a) => String(a.id));

  const historyByApplicant = new Map<string, ApplicantHistoryItem[]>();
  if (applicantIds.length > 0) {
    const historyRes = await listApplicantHistoryBatch(school.id, applicantIds, 'desc', supabase);
    for (const row of historyRes.data || []) {
      const appId = String(row.applicant_id);
      const list = historyByApplicant.get(appId) || [];
      list.push({
        id: String(row.id),
        fromStage: row.from_stage ? String(row.from_stage) : null,
        toStage: String(row.to_stage),
        comment: row.comment ? String(row.comment) : '',
        createdAt: serializeIso(row.created_at) || new Date().toISOString(),
      });
      historyByApplicant.set(appId, list);
    }
  }

  const mappedApplicants: Applicant[] = dbApplicants.map((a) => {
    const id = String(a.id);
    const history = historyByApplicant.get(id) || [];
    const latestComment = history.find((h) => h.comment)?.comment || 'Online application submitted';
    const createdIso = serializeIso(a.created_at) || new Date().toISOString();

    return {
      id,
      name: `${String(a.first_name || '')} ${String(a.last_name || '')}`.trim(),
      grade: String(a.target_grade || ''),
      parentName: String(a.parent_name || ''),
      parentEmail: a.parent_email ? String(a.parent_email) : undefined,
      parentPhone: a.parent_phone ? String(a.parent_phone) : undefined,
      parentRelation: a.parent_relation ? String(a.parent_relation) : undefined,
      appliedDate: createdIso.split('T')[0],
      dob: serializeDateOnly(a.dob),
      stage: String(a.stage || 'Application') as Applicant['stage'],
      docsVerified: Boolean(a.docs_verified),
      interviewScore: toNumberOrNull(a.interview_score),
      assessmentScore: toNumberOrNull(a.assessment_score),
      comment: latestComment,
      photoUrl: a.avatar_url ? String(a.avatar_url) : undefined,
      gender: a.gender ? String(a.gender) : undefined,
      email: a.email ? String(a.email) : undefined,
      phone: a.phone ? String(a.phone) : undefined,
      address: a.address ? String(a.address) : undefined,
      city: a.city ? String(a.city) : undefined,
      prevSchool: a.previous_school ? String(a.previous_school) : undefined,
      documents: Array.isArray(a.documents) ? (a.documents as Applicant['documents']) : [],
      status: String(a.status || 'active') as Applicant['status'],
      rejectionReason: a.rejection_reason ? String(a.rejection_reason) : undefined,
      interviewDate: serializeIso(a.interview_date) || undefined,
      interviewLocation: a.interview_location ? String(a.interview_location) : undefined,
      assessmentDate: serializeIso(a.assessment_date) || undefined,
      assessmentLocation: a.assessment_location ? String(a.assessment_location) : undefined,
      assessmentDetails: (a.assessment_details as Applicant['assessmentDetails']) || undefined,
      offerAccepted: Boolean(a.offer_accepted),
      acceptedAt: serializeIso(a.accepted_at) || undefined,
      parentSignature: a.parent_signature ? String(a.parent_signature) : undefined,
      offerExpirationDate: serializeIso(a.offer_expiration_date) || undefined,
      admissionLetterSent: Boolean(a.admission_letter_sent),
      admissionLetterSentAt: serializeIso(a.admission_letter_sent_at) || undefined,
      paymentCleared: Boolean(a.payment_cleared),
      receiptNumber: a.receipt_number ? String(a.receipt_number) : undefined,
      paymentMethod: a.payment_method ? String(a.payment_method) : undefined,
      paymentReceiptUrl: a.payment_receipt_url ? String(a.payment_receipt_url) : undefined,
      paymentPhone: a.payment_phone ? String(a.payment_phone) : undefined,
      transactionId: a.transaction_id ? String(a.transaction_id) : undefined,
      classArm: a.class_arm ? String(a.class_arm) : undefined,
      studentIdNumber: a.student_id_number ? String(a.student_id_number) : undefined,
      accountProvisioned: Boolean(a.account_provisioned),
      schoolLevel: a.school_level ? String(a.school_level) : undefined,
      targetStream: a.target_stream ? String(a.target_stream) : undefined,
      streamAutoPlaced: Boolean(a.stream_auto_placed),
      beceAggregate: toNumberOrNull(a.bece_aggregate) ?? undefined,
      history,
    };
  });

  const classOptions: ClassArmOption[] = classesRes.data || [];

  return (
    <ApplicationsClient
      serverApplicants={mappedApplicants}
      tenantSlug={tenant}
      classOptions={classOptions}
    />
  );
}
