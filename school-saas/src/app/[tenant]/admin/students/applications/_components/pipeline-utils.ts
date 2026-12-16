import {
  FileText,
  ClipboardCheck,
  MessageSquare,
  BarChart3,
  CheckCircle,
  Clock,
  Layers,
  type LucideIcon,
} from 'lucide-react';
import type {
  Applicant,
  ApplicantHistoryItem,
  ApplicantStage,
  ClassArmOption,
} from '../../admissions/types';

export interface StageMeta {
  name: ApplicantStage;
  stepNumber: number;
  label: string;
  desc: string;
  stepTitle: string;
  stepSubtitle: string;
  nextStage: ApplicantStage | null;
  approveLabel: string;
  icon: LucideIcon;
  color: string;
  bg: string;
}

export const PIPELINE_STAGES: StageMeta[] = [
  {
    name: 'Application',
    stepNumber: 1,
    label: '1. Application',
    desc: 'Online submission',
    stepTitle: 'Initial screening',
    stepSubtitle: 'Review submitted details and check for missing requirements before audit.',
    nextStage: 'Verification',
    approveLabel: 'Move to Verification',
    icon: FileText,
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
  },
  {
    name: 'Verification',
    stepNumber: 2,
    label: '2. Verification',
    desc: 'Document audit',
    stepTitle: 'Document audit',
    stepSubtitle: 'Inspect uploaded certificates and confirm document verification.',
    nextStage: 'Interview',
    approveLabel: 'Approve for Interview',
    icon: ClipboardCheck,
    color: 'text-amber-400',
    bg: 'bg-amber-500/10',
  },
  {
    name: 'Interview',
    stepNumber: 3,
    label: '3. Interview',
    desc: 'Schedule & score',
    stepTitle: 'Interview review',
    stepSubtitle: 'Set or reschedule the interview session and record the evaluation score.',
    nextStage: 'Assessment',
    approveLabel: 'Approve to Assessment',
    icon: MessageSquare,
    color: 'text-purple-400',
    bg: 'bg-purple-500/10',
  },
  {
    name: 'Assessment',
    stepNumber: 4,
    label: '4. Assessment',
    desc: 'Entrance exam',
    stepTitle: 'Exam review',
    stepSubtitle: 'Schedule the entrance exam and record subject scores before issuing an offer.',
    nextStage: 'Acceptance',
    approveLabel: 'Approve & Issue Offer',
    icon: BarChart3,
    color: 'text-pink-400',
    bg: 'bg-pink-500/10',
  },
  {
    name: 'Acceptance',
    stepNumber: 5,
    label: '5. Acceptance',
    desc: 'Offer issued',
    stepTitle: 'Offer & acceptance',
    stepSubtitle: 'Confirm the provisional offer and check parent digital acceptance.',
    nextStage: 'Enrollment',
    approveLabel: 'Advance to Enrollment',
    icon: CheckCircle,
    color: 'text-teal-400',
    bg: 'bg-teal-500/10',
  },
  {
    name: 'Enrollment',
    stepNumber: 6,
    label: '6. Enrollment',
    desc: 'Fee clearance',
    stepTitle: 'Fee clearance',
    stepSubtitle: 'Review uploaded payment proof and confirm bursary clearance.',
    nextStage: 'Allocation',
    approveLabel: 'Approve for Allocation',
    icon: Clock,
    color: 'text-indigo-400',
    bg: 'bg-indigo-500/10',
  },
  {
    name: 'Allocation',
    stepNumber: 7,
    label: '7. Allocation',
    desc: 'Class placement',
    stepTitle: 'Class placement',
    stepSubtitle: 'Verify enrollment readiness, assign an optional class arm, and matriculate.',
    nextStage: null,
    approveLabel: 'Complete Allocation & Enroll',
    icon: Layers,
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
  },
];

export const STAGE_META_BY_NAME: Record<ApplicantStage, StageMeta> = PIPELINE_STAGES.reduce(
  (acc, stage) => {
    acc[stage.name] = stage;
    return acc;
  },
  {} as Record<ApplicantStage, StageMeta>
);

export const DEFAULT_INTERVIEW_LOCATION = 'Admissions Office, Main Campus';
export const DEFAULT_ASSESSMENT_LOCATION = 'Computer Lab 2, Main Science Building';

export const STAGE_REJECTION_PRESETS: Record<string, string[]> = {
  Application: [
    'Incomplete student or parent information submitted. Please update required fields.',
    'Student age does not meet entry criteria for target grade level.',
    'Duplicate application record detected for this academic year.',
  ],
  Verification: [
    'Uploaded Birth Certificate is unreadable or missing official seal. Please re-upload a clear copy.',
    'Academic Transcript / Report Card missing from previous school.',
    'Medical & Immunization records incomplete.',
  ],
  Interview: [
    'Applicant did not meet minimum interview performance requirements.',
    'Missed scheduled interview session without notice. Please contact school to reschedule.',
  ],
  Assessment: [
    'Entrance assessment evaluation score fell below passing threshold.',
    'Placement test incomplete or unsubmitted.',
  ],
  Acceptance: [
    'Offer letter acceptance deadline has lapsed.',
    'Class capacity reached for target grade level.',
  ],
  Enrollment: [
    'Admission / tuition fee payment deadline expired.',
    'Financial clearance documentation incomplete or receipt unreadable.',
  ],
  Allocation: [
    'Required pre-enrollment clearance item is missing. Please contact the admissions office.',
  ],
};

export interface RequiredDocSpec {
  key: string;
  label: string;
  description: string;
  match: (docType: string) => boolean;
}

export const REQUIRED_DOCUMENTS: RequiredDocSpec[] = [
  {
    key: 'birth',
    label: 'Birth Certificate',
    description: 'Official age verification certificate',
    match: (t) => t.toLowerCase().includes('birth'),
  },
  {
    key: 'transcript',
    label: 'Academic Transcript / Report Card',
    description: 'Latest report card from previous school',
    match: (t) => {
      const lower = t.toLowerCase();
      return lower.includes('transcript') || lower.includes('report');
    },
  },
  {
    key: 'medical',
    label: 'Medical & Immunization Records',
    description: 'Health and vaccination clearance record',
    match: (t) => {
      const lower = t.toLowerCase();
      return lower.includes('medical') || lower.includes('immun');
    },
  },
];

export function getReferenceCode(id: string): string {
  return `APP-${id.substring(0, 8).toUpperCase()}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AP';
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Converts an ISO timestamp or date string into the exact `YYYY-MM-DDTHH:mm`
 * format accepted by `<input type="datetime-local">` in the user's local timezone.
 */
export function toDateTimeLocalValue(iso?: string | null): string {
  if (!iso || typeof iso !== 'string') return '';
  const trimmed = iso.trim();
  if (!trimmed) return '';
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';

  const pad = (n: number) => String(n).padStart(2, '0');
  const year = parsed.getFullYear();
  const month = pad(parsed.getMonth() + 1);
  const day = pad(parsed.getDate());
  const hours = pad(parsed.getHours());
  const minutes = pad(parsed.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Converts a local `datetime-local` value into an unambiguous UTC ISO string.
 */
export function toIsoTimestamp(localValue: string): string | null {
  if (!localValue || !localValue.trim()) return null;
  const parsed = new Date(localValue.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function formatDisplayDateTime(iso?: string | null, fallback = 'Not scheduled'): string {
  if (!iso) return fallback;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatDisplayDate(value?: string | null, fallback = 'Not provided'): string {
  if (!value) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp|avif)(;[^,]*)?,/i;
const SAFE_DATA_PDF_RE = /^data:application\/pdf(;[^,]*)?,/i;

export function isSafeDocumentUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (SAFE_DATA_IMAGE_RE.test(trimmed) || SAFE_DATA_PDF_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isImageDocumentUrl(url?: string | null): url is string {
  if (!isSafeDocumentUrl(url)) return false;
  const trimmed = url.trim();
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return true;
  return /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i.test(trimmed);
}

export function isPdfDocumentUrl(url?: string | null): url is string {
  if (!isSafeDocumentUrl(url)) return false;
  const trimmed = url.trim();
  if (SAFE_DATA_PDF_RE.test(trimmed)) return true;
  return /\.pdf(\?.*)?$/i.test(trimmed);
}

export function getSmartDetectedMissingRequirements(app: Applicant): string[] {
  const detected: string[] = [];
  const docs = app.documents || [];
  const birthCert = docs.find((d) => d.type && REQUIRED_DOCUMENTS[0].match(d.type));
  const transcript = docs.find((d) => d.type && REQUIRED_DOCUMENTS[1].match(d.type));
  const medical = docs.find((d) => d.type && REQUIRED_DOCUMENTS[2].match(d.type));

  if (!birthCert || !birthCert.url || !birthCert.name) {
    detected.push('Missing required document: Official Birth Certificate.');
  }
  if (!transcript || !transcript.url || !transcript.name) {
    detected.push('Missing required document: Previous School Academic Transcript / Report Card.');
  }
  if (!medical || !medical.url || !medical.name) {
    detected.push('Missing required document: Medical & Immunization Records.');
  }
  if (!app.prevSchool) {
    detected.push('Missing information: Previous school attended is unrecorded.');
  }
  if (app.stage === 'Verification' && !app.docsVerified) {
    detected.push('Document verification audit has not been confirmed yet.');
  }
  if (app.stage === 'Interview' && !app.interviewDate) {
    detected.push('Interview date and time have not been scheduled yet.');
  }
  if (app.stage === 'Interview' && (app.interviewScore === null || app.interviewScore === undefined)) {
    detected.push('Interview score has not been recorded yet.');
  }
  if (app.stage === 'Assessment' && !app.assessmentDate) {
    detected.push('Entrance exam date and time have not been scheduled yet.');
  }
  if (app.stage === 'Assessment' && (app.assessmentScore === null || app.assessmentScore === undefined)) {
    detected.push('Entrance assessment score has not been recorded yet.');
  }
  if (app.stage === 'Acceptance' && !app.offerAccepted) {
    detected.push('Parent/guardian has not signed the provisional admission offer yet.');
  }
  if (app.stage === 'Enrollment' && !app.paymentCleared) {
    detected.push('Bursary fee clearance has not been confirmed yet.');
  }
  return detected;
}

export function flattenClassArmOptions(classOptions: ClassArmOption[] = []): string[] {
  const labels: string[] = [];
  for (const cls of classOptions) {
    if (cls.sections && cls.sections.length > 0) {
      for (const section of cls.sections) {
        labels.push(`${cls.name} — ${section.name}`);
      }
    } else {
      labels.push(cls.name);
    }
  }
  return labels;
}

export function extractLatestScheduleNote(
  history: ApplicantHistoryItem[] | undefined,
  kind: 'interview' | 'assessment'
): string | null {
  if (!history || history.length === 0) return null;
  const pattern = kind === 'interview' ? /interview (re)?scheduled/i : /(entrance exam|assessment) (re)?scheduled/i;
  const entry = history.find((item) => pattern.test(item.comment));
  if (!entry) return null;
  const noteIdx = entry.comment.indexOf('Note:');
  if (noteIdx === -1) return null;
  return entry.comment.slice(noteIdx + 5).trim() || null;
}

export function getStageMeta(stage: string): StageMeta {
  const normalized = typeof stage === 'string' ? stage.trim().toLowerCase() : '';
  return (
    PIPELINE_STAGES.find((s) => s.name.toLowerCase() === normalized) ||
    STAGE_META_BY_NAME[stage as ApplicantStage] ||
    PIPELINE_STAGES[0]
  );
}
