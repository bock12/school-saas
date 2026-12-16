/**
 * Shared Applicant type used across the admissions pipeline.
 * Imported by:
 *  - applications/_components/pipeline-client.tsx
 *  - applications/_components/applicant-inspect-modal.tsx
 *  - applications/_components/applications-client.tsx
 *  - applications/page.tsx
 */
export type ApplicantStage =
  | 'Application'
  | 'Verification'
  | 'Interview'
  | 'Assessment'
  | 'Acceptance'
  | 'Enrollment'
  | 'Allocation';

export interface ApplicantHistoryItem {
  id: string;
  fromStage: string | null;
  toStage: string;
  comment: string;
  createdAt: string;
}

export interface ClassArmOption {
  id: string;
  name: string;
  sections: Array<{ id: string; name: string }>;
}

export interface Applicant {
  id: string;
  name: string;
  grade: string;
  parentName: string;
  parentEmail?: string;
  parentPhone?: string;
  parentRelation?: string;
  appliedDate: string;
  dob: string;
  stage: ApplicantStage;
  docsVerified: boolean;
  interviewScore: number | null;
  assessmentScore: number | null;
  comment: string;
  photoUrl?: string;
  gender?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  prevSchool?: string;
  documents?: Array<{ type: string; name: string; url: string }>;
  status?: 'active' | 'rejected' | 'enrolled';
  rejectionReason?: string;
  interviewDate?: string;
  interviewLocation?: string;
  assessmentDate?: string;
  assessmentLocation?: string;
  assessmentDetails?: {
    mathScore?: number;
    englishScore?: number;
    scienceScore?: number;
    overallScore?: number;
  };
  offerAccepted?: boolean;
  acceptedAt?: string;
  parentSignature?: string;
  offerExpirationDate?: string;
  admissionLetterSent?: boolean;
  admissionLetterSentAt?: string;
  paymentCleared?: boolean;
  receiptNumber?: string;
  paymentMethod?: string;
  paymentReceiptUrl?: string;
  paymentPhone?: string;
  transactionId?: string;
  classArm?: string;
  studentIdNumber?: string;
  accountProvisioned?: boolean;
  schoolLevel?: string;
  targetStream?: string;
  streamAutoPlaced?: boolean;
  beceAggregate?: number;
  history?: ApplicantHistoryItem[];
}
