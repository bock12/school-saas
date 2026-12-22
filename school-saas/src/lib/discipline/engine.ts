export type DisciplineRecordType =
  | 'misconduct'
  | 'warning'
  | 'incident'
  | 'commendation'
  | 'achievement'
  | 'counselling';

export type DisciplineSeverity =
  | 'low'
  | 'medium'
  | 'high'
  | 'critical'
  | 'positive';

export type DisciplineSanctionType =
  | 'none'
  | 'verbal_warning'
  | 'written_warning'
  | 'detention'
  | 'parent_conference'
  | 'counseling'
  | 'suspension'
  | 'expulsion'
  | 'commendation';

export type DisciplineStatus =
  | 'open'
  | 'under_review'
  | 'action_taken'
  | 'resolved'
  | 'appealed'
  | 'dismissed';

export type DisciplineNoteType =
  | 'comment'
  | 'status_change'
  | 'parent_contact'
  | 'counseling'
  | 'appeal'
  | 'sanction_lifted';

export const DISCIPLINE_RECORD_TYPES: readonly DisciplineRecordType[] = [
  'misconduct',
  'warning',
  'incident',
  'commendation',
  'achievement',
  'counselling',
] as const;

export const DISCIPLINE_SEVERITIES: readonly DisciplineSeverity[] = [
  'low',
  'medium',
  'high',
  'critical',
  'positive',
] as const;

export const DISCIPLINE_SANCTIONS: readonly DisciplineSanctionType[] = [
  'none',
  'verbal_warning',
  'written_warning',
  'detention',
  'parent_conference',
  'counseling',
  'suspension',
  'expulsion',
  'commendation',
] as const;

export const DISCIPLINE_STATUSES: readonly DisciplineStatus[] = [
  'open',
  'under_review',
  'action_taken',
  'resolved',
  'appealed',
  'dismissed',
] as const;

export const DISCIPLINE_NOTE_TYPES: readonly DisciplineNoteType[] = [
  'comment',
  'status_change',
  'parent_contact',
  'counseling',
  'appeal',
  'sanction_lifted',
] as const;

export const POSITIVE_RECORD_TYPES = new Set<DisciplineRecordType>([
  'commendation',
  'achievement',
]);

export const SANCTIONS_REQUIRING_RECORD_MANAGE = new Set<DisciplineSanctionType>([
  'suspension',
  'expulsion',
]);

export interface DefaultRubricCategory {
  name: string;
  record_type: DisciplineRecordType;
  default_severity: DisciplineSeverity;
  default_points: number;
  requires_parent_notice: boolean;
}

export const DEFAULT_DISCIPLINE_CATEGORIES: readonly DefaultRubricCategory[] = [
  {
    name: 'Academic Excellence & Honor Roll',
    record_type: 'achievement',
    default_severity: 'positive',
    default_points: 15,
    requires_parent_notice: true,
  },
  {
    name: 'Peer Leadership & Community Service',
    record_type: 'commendation',
    default_severity: 'positive',
    default_points: 10,
    requires_parent_notice: true,
  },
  {
    name: 'Punctuality & Assembly Lateness',
    record_type: 'warning',
    default_severity: 'low',
    default_points: -5,
    requires_parent_notice: false,
  },
  {
    name: 'Classroom Disruption / Uniform Non-Compliance',
    record_type: 'misconduct',
    default_severity: 'medium',
    default_points: -10,
    requires_parent_notice: true,
  },
  {
    name: 'Safety / Laboratory Rule Breach',
    record_type: 'incident',
    default_severity: 'high',
    default_points: -20,
    requires_parent_notice: true,
  },
  {
    name: 'Bullying, Fighting or Severe Misconduct',
    record_type: 'misconduct',
    default_severity: 'critical',
    default_points: -40,
    requires_parent_notice: true,
  },
  {
    name: 'Guidance & Welfare Counselling Check-In',
    record_type: 'counselling',
    default_severity: 'low',
    default_points: 0,
    requires_parent_notice: false,
  },
] as const;

const ALLOWED_STATUS_TRANSITIONS: Record<DisciplineStatus, ReadonlySet<DisciplineStatus>> = {
  open: new Set(['open', 'under_review', 'action_taken', 'resolved', 'dismissed']),
  under_review: new Set(['under_review', 'action_taken', 'resolved', 'appealed', 'dismissed']),
  action_taken: new Set(['action_taken', 'under_review', 'resolved', 'appealed']),
  appealed: new Set(['appealed', 'under_review', 'action_taken', 'resolved', 'dismissed']),
  resolved: new Set(['resolved', 'appealed', 'under_review']),
  dismissed: new Set(['dismissed', 'under_review']),
};

export function canTransitionDisciplineStatus(
  fromStatus: DisciplineStatus,
  toStatus: DisciplineStatus,
): boolean {
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus];
  return allowed ? allowed.has(toStatus) : false;
}

export function requiresFormalSanctionManage(sanctionType: DisciplineSanctionType): boolean {
  return SANCTIONS_REQUIRING_RECORD_MANAGE.has(sanctionType);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDateString(value: string | null | undefined): boolean {
  if (!value || !ISO_DATE_RE.test(value.trim())) return false;
  const parsed = new Date(`${value.trim()}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value.trim();
}

export interface IncidentValidationInput {
  recordType: DisciplineRecordType;
  severity: DisciplineSeverity;
  title: string;
  description: string;
  incidentDate: string;
  meritPoints?: number;
  demeritPoints?: number;
  sanctionType: DisciplineSanctionType;
  suspensionStart?: string | null;
  suspensionEnd?: string | null;
}

export interface IncidentValidationResult {
  valid: boolean;
  error?: string;
  normalized: {
    meritPoints: number;
    demeritPoints: number;
    suspensionStart: string | null;
    suspensionEnd: string | null;
    defaultStatus: DisciplineStatus;
  };
}

export function validateIncidentPayload(input: IncidentValidationInput): IncidentValidationResult {
  const title = (input.title || '').trim();
  const description = (input.description || '').trim();

  if (title.length < 3 || title.length > 160) {
    return {
      valid: false,
      error: 'Incident title must be between 3 and 160 characters.',
      normalized: { meritPoints: 0, demeritPoints: 0, suspensionStart: null, suspensionEnd: null, defaultStatus: 'open' },
    };
  }

  if (description.length < 5 || description.length > 4000) {
    return {
      valid: false,
      error: 'Description must be between 5 and 4000 characters.',
      normalized: { meritPoints: 0, demeritPoints: 0, suspensionStart: null, suspensionEnd: null, defaultStatus: 'open' },
    };
  }

  if (!isIsoDateString(input.incidentDate)) {
    return {
      valid: false,
      error: 'Incident date must be a valid YYYY-MM-DD date.',
      normalized: { meritPoints: 0, demeritPoints: 0, suspensionStart: null, suspensionEnd: null, defaultStatus: 'open' },
    };
  }

  if (!DISCIPLINE_RECORD_TYPES.includes(input.recordType)) {
    return {
      valid: false,
      error: 'Unsupported discipline record type.',
      normalized: { meritPoints: 0, demeritPoints: 0, suspensionStart: null, suspensionEnd: null, defaultStatus: 'open' },
    };
  }

  if (!DISCIPLINE_SEVERITIES.includes(input.severity)) {
    return {
      valid: false,
      error: 'Unsupported severity level.',
      normalized: { meritPoints: 0, demeritPoints: 0, suspensionStart: null, suspensionEnd: null, defaultStatus: 'open' },
    };
  }

  if (!DISCIPLINE_SANCTIONS.includes(input.sanctionType)) {
    return {
      valid: false,
      error: 'Unsupported sanction type.',
      normalized: { meritPoints: 0, demeritPoints: 0, suspensionStart: null, suspensionEnd: null, defaultStatus: 'open' },
    };
  }

  if (POSITIVE_RECORD_TYPES.has(input.recordType) && requiresFormalSanctionManage(input.sanctionType)) {
    return {
      valid: false,
      error: 'Cannot apply suspension or expulsion to a positive commendation or achievement.',
      normalized: { meritPoints: 0, demeritPoints: 0, suspensionStart: null, suspensionEnd: null, defaultStatus: 'open' },
    };
  }

  const rawMerit = Number.isFinite(Number(input.meritPoints)) ? Math.round(Number(input.meritPoints)) : 0;
  const rawDemerit = Number.isFinite(Number(input.demeritPoints)) ? Math.round(Number(input.demeritPoints)) : 0;
  const meritPoints = Math.max(0, Math.min(500, rawMerit));
  const demeritPoints = Math.max(0, Math.min(500, rawDemerit));

  let suspensionStart: string | null = input.suspensionStart ? input.suspensionStart.trim() : null;
  let suspensionEnd: string | null = input.suspensionEnd ? input.suspensionEnd.trim() : null;

  if (input.sanctionType === 'suspension') {
    if (!isIsoDateString(suspensionStart) || !isIsoDateString(suspensionEnd)) {
      return {
        valid: false,
        error: 'Suspension requires valid start and end dates.',
        normalized: { meritPoints, demeritPoints, suspensionStart: null, suspensionEnd: null, defaultStatus: 'action_taken' },
      };
    }
    if ((suspensionEnd as string) < (suspensionStart as string)) {
      return {
        valid: false,
        error: 'Suspension end date must be on or after the start date.',
        normalized: { meritPoints, demeritPoints, suspensionStart: null, suspensionEnd: null, defaultStatus: 'action_taken' },
      };
    }
  } else {
    suspensionStart = null;
    suspensionEnd = null;
  }

  let defaultStatus: DisciplineStatus = 'open';
  if (POSITIVE_RECORD_TYPES.has(input.recordType)) {
    defaultStatus = 'resolved';
  } else if (input.sanctionType !== 'none') {
    defaultStatus = 'action_taken';
  }

  return {
    valid: true,
    normalized: {
      meritPoints,
      demeritPoints,
      suspensionStart,
      suspensionEnd,
      defaultStatus,
    },
  };
}

export function resolveStudentLifecycleForSanction(
  sanctionType: DisciplineSanctionType,
  currentLifecycleStatus: string | null | undefined,
  action: 'impose' | 'lift',
): 'suspended' | 'expelled' | 'active' | null {
  const current = (currentLifecycleStatus || 'active').toLowerCase();
  if (action === 'impose') {
    if (sanctionType === 'suspension') return 'suspended';
    if (sanctionType === 'expulsion') return 'expelled';
    return null;
  }

  if (action === 'lift') {
    if (sanctionType === 'suspension' && current === 'suspended') {
      return 'active';
    }
    return null;
  }

  return null;
}

export interface ConductRecordMetricInput {
  recordType: DisciplineRecordType;
  meritPoints: number;
  demeritPoints: number;
  sanctionType: DisciplineSanctionType;
  status: DisciplineStatus;
}

export interface StudentConductStanding {
  meritPoints: number;
  demeritPoints: number;
  netScore: number;
  commendationCount: number;
  warningCount: number;
  openCases: number;
  activeSuspension: boolean;
  activeExpulsion: boolean;
  repeatWarning: boolean;
  tier: 'Exemplary' | 'Good Standing' | 'Watchlist' | 'Sanctioned';
}

export function computeConductStanding(
  records: readonly ConductRecordMetricInput[],
): StudentConductStanding {
  let meritPoints = 0;
  let demeritPoints = 0;
  let commendationCount = 0;
  let warningCount = 0;
  let openCases = 0;
  let negativeActiveCount = 0;
  let activeSuspension = false;
  let activeExpulsion = false;

  for (const r of records) {
    if (r.status === 'dismissed') continue;

    meritPoints += Math.max(0, Number(r.meritPoints) || 0);
    demeritPoints += Math.max(0, Number(r.demeritPoints) || 0);

    if (r.recordType === 'commendation' || r.recordType === 'achievement') {
      commendationCount += 1;
    } else if (r.recordType === 'warning') {
      warningCount += 1;
      negativeActiveCount += 1;
    } else if (r.recordType === 'misconduct' || r.recordType === 'incident') {
      negativeActiveCount += 1;
    }

    if (r.status === 'open' || r.status === 'under_review' || r.status === 'appealed') {
      openCases += 1;
    }

    if (r.sanctionType === 'suspension' && r.status !== 'resolved') {
      activeSuspension = true;
    }
    if (r.sanctionType === 'expulsion' && r.status !== 'resolved') {
      activeExpulsion = true;
    }
  }

  const netScore = meritPoints - demeritPoints;
  const repeatWarning = negativeActiveCount >= 3;

  let tier: StudentConductStanding['tier'] = 'Good Standing';
  if (activeSuspension || activeExpulsion) {
    tier = 'Sanctioned';
  } else if (repeatWarning || netScore < 0) {
    tier = 'Watchlist';
  } else if (netScore >= 20 && openCases === 0) {
    tier = 'Exemplary';
  }

  return {
    meritPoints,
    demeritPoints,
    netScore,
    commendationCount,
    warningCount,
    openCases,
    activeSuspension,
    activeExpulsion,
    repeatWarning,
    tier,
  };
}

export function csvEscapeCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}
