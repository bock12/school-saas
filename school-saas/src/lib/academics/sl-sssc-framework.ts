/**
 * Sierra Leone MBSSE National Curriculum Framework for Senior Secondary Education (SSSC)
 *
 * Pure catalog data, Choice Template validator, school stream readiness evaluator,
 * and timetable baseline helper aligned with the official 64-page MBSSE SSSC PDF
 * (pp. 9-12, 50-51, 55-58).
 *
 * Zero database or React dependencies so it can be shared across server actions,
 * client components, and unit tests.
 */

export type SssCurriculumMode = 'flexible' | 'sl_mbsse_sssc';
export type SubjectTier = 'core' | 'applied' | 'everyday';
export type MbsseStreamCode = 'SCI_TECH' | 'MAT_NUM' | 'ECON_BUS' | 'LANG_LIT' | 'SOC_CULT';

export type MbsseSubjectCategory =
  | 'science'
  | 'mathematics'
  | 'language'
  | 'social_science'
  | 'business'
  | 'technology';

export interface MbsseCatalogSubject {
  code: string;
  name: string;
  tier: SubjectTier;
  category: MbsseSubjectCategory;
  isOptionalLater?: boolean;
  notes?: string;
}

export interface MbsseCatalogStream {
  code: MbsseStreamCode;
  name: string;
  shortName: string;
  description: string;
  sortOrder: number;
  subjects: MbsseCatalogSubject[];
}

export interface MbsseChoiceTemplateBounds {
  ownCore: { min: number; max: number };
  ownApplied: { min: number; max: number };
  ownEveryday: { min: number; max: number };
  otherCore: { min: number; max: number };
  otherApplied: { min: number; max: number };
  otherEveryday: { min: number; max: number };
  total: { min: number; max: number };
}

export const MBSSE_CHOICE_BOUNDS: MbsseChoiceTemplateBounds = {
  ownCore: { min: 3, max: 4 },
  ownApplied: { min: 1, max: 2 },
  ownEveryday: { min: 0, max: 0 },
  otherCore: { min: 0, max: 0 },
  otherApplied: { min: 1, max: 2 },
  otherEveryday: { min: 1, max: 2 },
  total: { min: 6, max: 10 },
};

export const MBSSE_TIMETABLE_BASELINE = {
  periodMinutes: 40,
  periodsPerDay: 7,
  daysPerWeek: 5,
  periodsPerWeek: 35,
  reference: 'MBSSE SSSC Framework Section 12 (p. 55): 40 min × 7 periods/day × 5 days/week (35 periods/week).',
} as const;

export const MBSSE_MIN_STREAMS_PER_SCHOOL = 3;
export const MBSSE_MAX_STREAMS_PER_SCHOOL = 5;

export const MBSSE_TIER_META: Record<
  SubjectTier,
  {
    label: string;
    shortLabel: string;
    description: string;
    electiveGroupName: string;
    badgeClass: string;
  }
> = {
  core: {
    label: 'Core Subject',
    shortLabel: 'Core',
    description: 'Pure/theoretical knowledge defining specialist stream mastery',
    electiveGroupName: 'Core Subjects',
    badgeClass: 'bg-blue-500/10 text-blue-500 border border-blue-500/25',
  },
  applied: {
    label: 'Applied Subject',
    shortLabel: 'Applied',
    description: 'Instrumental use of discipline knowledge for practical problems',
    electiveGroupName: 'Applied Subjects',
    badgeClass: 'bg-violet-500/10 text-violet-500 border border-violet-500/25',
  },
  everyday: {
    label: 'Everyday Subject',
    shortLabel: 'Everyday',
    description: '21st-century civic and practical competencies (taken outside specialist stream)',
    electiveGroupName: 'Everyday Subjects',
    badgeClass: 'bg-amber-500/10 text-amber-500 border border-amber-500/25',
  },
};

export const MBSSE_CHOICE_BUCKET_LABELS = {
  ownCore: 'Own Core',
  ownApplied: 'Own Applied',
  otherApplied: 'Other Applied',
  otherEveryday: 'Other Everyday',
} as const;

export const MBSSE_SSSC_STREAMS: MbsseCatalogStream[] = [
  {
    code: 'SCI_TECH',
    name: 'Sciences & Technologies',
    shortName: 'Sciences & Tech',
    description: 'Physical, life, agricultural, computing, engineering, and health sciences and technologies.',
    sortOrder: 1,
    subjects: [
      // Core (8)
      { code: 'ST-C01', name: 'Integrated Science', tier: 'core', category: 'science' },
      { code: 'ST-C02', name: 'Biology', tier: 'core', category: 'science' },
      { code: 'ST-C03', name: 'Chemistry', tier: 'core', category: 'science' },
      { code: 'ST-C04', name: 'Computer Science', tier: 'core', category: 'technology' },
      { code: 'ST-C05', name: 'Agricultural Science', tier: 'core', category: 'science' },
      { code: 'ST-C06', name: 'ICT', tier: 'core', category: 'technology' },
      { code: 'ST-C07', name: 'Robotics', tier: 'core', category: 'technology' },
      { code: 'ST-C08', name: 'Physics', tier: 'core', category: 'science', isOptionalLater: true, notes: 'Marked "(Later)" in the MBSSE SSSC menu' },
      // Applied (6)
      { code: 'ST-A01', name: 'Environmental Science', tier: 'applied', category: 'science' },
      { code: 'ST-A02', name: 'Health Science', tier: 'applied', category: 'science' },
      { code: 'ST-A03', name: 'Food Security', tier: 'applied', category: 'science' },
      { code: 'ST-A04', name: 'Engineering Science', tier: 'applied', category: 'technology' },
      { code: 'ST-A05', name: 'Physical Health Education', tier: 'applied', category: 'science' },
      { code: 'ST-A06', name: 'Genetics & Bio-Engineering', tier: 'applied', category: 'science' },
      // Everyday (3)
      { code: 'ST-E01', name: 'Adolescent Health & Life Skills', tier: 'everyday', category: 'science' },
      { code: 'ST-E02', name: 'Computer Literacy', tier: 'everyday', category: 'technology' },
      { code: 'ST-E03', name: 'Popular Science', tier: 'everyday', category: 'science' },
    ],
  },
  {
    code: 'MAT_NUM',
    name: 'Mathematics & Numeracy',
    shortName: 'Maths & Numeracy',
    description: 'Pure mathematics, statistics, calculus, and applied quantitative reasoning across disciplines.',
    sortOrder: 2,
    subjects: [
      // Core (4)
      { code: 'MN-C01', name: 'Fundamentals of Mathematics', tier: 'core', category: 'mathematics' },
      { code: 'MN-C02', name: 'Further Mathematics', tier: 'core', category: 'mathematics' },
      { code: 'MN-C03', name: 'Statistics & Probability', tier: 'core', category: 'mathematics' },
      { code: 'MN-C04', name: 'Calculus', tier: 'core', category: 'mathematics' },
      // Applied (5)
      { code: 'MN-A01', name: 'Mathematics for Business and Enterprise', tier: 'applied', category: 'mathematics' },
      { code: 'MN-A02', name: 'Mathematics Applications for Coding', tier: 'applied', category: 'mathematics' },
      { code: 'MN-A03', name: 'Mathematics for STEAMM', tier: 'applied', category: 'mathematics' },
      { code: 'MN-A04', name: 'Computer Mathematics', tier: 'applied', category: 'mathematics' },
      { code: 'MN-A05', name: 'Maths for other Disciplines', tier: 'applied', category: 'mathematics' },
      // Everyday (2)
      { code: 'MN-E01', name: 'Introductory Statistics & Probability', tier: 'everyday', category: 'mathematics' },
      { code: 'MN-E02', name: 'Functional Mathematics', tier: 'everyday', category: 'mathematics' },
    ],
  },
  {
    code: 'ECON_BUS',
    name: 'Economics, Business & Entrepreneurial Studies',
    shortName: 'Economics & Business',
    description: 'Economics, accounting, commerce, entrepreneurship, marketing, and MSME management.',
    sortOrder: 3,
    subjects: [
      // Core (5)
      { code: 'EB-C01', name: 'Principles of Economics', tier: 'core', category: 'business' },
      { code: 'EB-C02', name: 'Entrepreneurship', tier: 'core', category: 'business' },
      { code: 'EB-C03', name: 'Principles of Accounting', tier: 'core', category: 'business' },
      { code: 'EB-C04', name: 'Business Management Studies', tier: 'core', category: 'business' },
      { code: 'EB-C05', name: 'Principles of Commerce', tier: 'core', category: 'business' },
      // Applied (5)
      { code: 'EB-A01', name: 'Principles of Marketing', tier: 'applied', category: 'business' },
      { code: 'EB-A02', name: 'Business Accounting', tier: 'applied', category: 'business' },
      { code: 'EB-A03', name: 'Clerical Office Duties', tier: 'applied', category: 'business' },
      { code: 'EB-A04', name: 'Insurance Management', tier: 'applied', category: 'business' },
      { code: 'EB-A05', name: 'Business Economics', tier: 'applied', category: 'business' },
      // Everyday (4)
      { code: 'EB-E01', name: 'Business & Society', tier: 'everyday', category: 'business' },
      { code: 'EB-E02', name: 'Customer Relations Management', tier: 'everyday', category: 'business' },
      { code: 'EB-E03', name: 'Micro/Small/Medium Enterprise Mgmt.', tier: 'everyday', category: 'business' },
      { code: 'EB-E04', name: 'Business Ethics', tier: 'everyday', category: 'business' },
    ],
  },
  {
    code: 'LANG_LIT',
    name: 'Languages & Literatures',
    shortName: 'Languages & Lit',
    description: 'English, Sierra Leonean and international languages, literature, and applied communication.',
    sortOrder: 4,
    subjects: [
      // Core (6)
      { code: 'LL-C01', name: 'English Language', tier: 'core', category: 'language' },
      { code: 'LL-C02', name: 'African Literature', tier: 'core', category: 'language' },
      { code: 'LL-C03', name: 'English Literature', tier: 'core', category: 'language' },
      { code: 'LL-C04', name: 'French as a Foreign Language', tier: 'core', category: 'language' },
      { code: 'LL-C05', name: 'Sierra Leone Literature', tier: 'core', category: 'language' },
      { code: 'LL-C06', name: 'Sierra Leone Languages (Mende, Kathemne, Hulimba, Krio)', tier: 'core', category: 'language' },
      // Applied (7)
      { code: 'LL-A01', name: 'Creative Writing', tier: 'applied', category: 'language' },
      { code: 'LL-A02', name: 'Business English', tier: 'applied', category: 'language' },
      { code: 'LL-A03', name: 'French for Tourism', tier: 'applied', category: 'language' },
      { code: 'LL-A04', name: 'Technical Writing', tier: 'applied', category: 'language' },
      { code: 'LL-A05', name: 'English for STEAMM', tier: 'applied', category: 'language' },
      { code: 'LL-A06', name: 'French for Business and Marketing', tier: 'applied', category: 'language' },
      {
        code: 'LL-A07',
        name: 'Language for Special Needs Education',
        tier: 'applied',
        category: 'language',
        isOptionalLater: true,
        notes: 'Marked "(Later)" in the MBSSE SSSC menu',
      },
      // Everyday (4)
      { code: 'LL-E01', name: 'Everyday Basic French', tier: 'everyday', category: 'language' },
      { code: 'LL-E02', name: 'Popular Literature Appreciation', tier: 'everyday', category: 'language' },
      { code: 'LL-E03', name: 'Arabic Language', tier: 'everyday', category: 'language' },
      { code: 'LL-E04', name: 'Fula', tier: 'everyday', category: 'language' },
    ],
  },
  {
    code: 'SOC_CULT',
    name: 'Social & Cultural Studies',
    shortName: 'Social & Cultural',
    description: 'History, geography, civics, performing arts, religious & moral education, and national industries.',
    sortOrder: 5,
    subjects: [
      // Core (8)
      { code: 'SC-C01', name: 'History of Sierra Leone', tier: 'core', category: 'social_science' },
      { code: 'SC-C02', name: 'African History', tier: 'core', category: 'social_science' },
      { code: 'SC-C03', name: 'Geography', tier: 'core', category: 'social_science' },
      { code: 'SC-C04', name: 'Music', tier: 'core', category: 'social_science' },
      { code: 'SC-C05', name: 'Dance + Drama Studies', tier: 'core', category: 'social_science' },
      { code: 'SC-C06', name: 'Politics & Governance', tier: 'core', category: 'social_science' },
      { code: 'SC-C07', name: 'Social Studies & Civics', tier: 'core', category: 'social_science' },
      { code: 'SC-C08', name: 'Religious & Moral Education (RME)', tier: 'core', category: 'social_science' },
      // Applied (4)
      { code: 'SC-A01', name: 'Geography & Environment', tier: 'applied', category: 'social_science' },
      { code: 'SC-A02', name: 'Music as Applied Subject', tier: 'applied', category: 'social_science' },
      { code: 'SC-A03', name: 'Entertainment Industry', tier: 'applied', category: 'social_science' },
      { code: 'SC-A04', name: 'Derivatives of Religious & Moral Education', tier: 'applied', category: 'social_science' },
      // Everyday (5)
      { code: 'SC-E01', name: 'Dance Performance and Appreciation', tier: 'everyday', category: 'social_science' },
      { code: 'SC-E02', name: 'Mining Industry & The Environment', tier: 'everyday', category: 'social_science' },
      { code: 'SC-E03', name: 'Fishing Industry & The Environment', tier: 'everyday', category: 'social_science' },
      { code: 'SC-E04', name: 'Tourism & Conservation', tier: 'everyday', category: 'social_science' },
      { code: 'SC-E05', name: 'Living with Religious & Moral Education', tier: 'everyday', category: 'social_science' },
    ],
  },
];

export const MBSSE_NATIONAL_STREAM_CODES: MbsseStreamCode[] = MBSSE_SSSC_STREAMS.map(s => s.code);

export const MBSSE_OPTIONAL_LATER_SUBJECTS = MBSSE_SSSC_STREAMS.flatMap(stream =>
  stream.subjects
    .filter(subj => subj.isOptionalLater)
    .map(subj => ({ streamCode: stream.code, streamName: stream.name, ...subj }))
);

export interface MbsseChoiceSelectionInput {
  offeringId?: string;
  subjectId?: string;
  streamId: string;
  tier: SubjectTier;
}

export interface MbsseChoiceCounts {
  ownCore: number;
  ownApplied: number;
  ownEveryday: number;
  otherCore: number;
  otherApplied: number;
  otherEveryday: number;
  total: number;
}

export interface MbsseChoiceValidationResult {
  valid: boolean;
  counts: MbsseChoiceCounts;
  errors: string[];
}

/**
 * Validates a learner's selected subjects against the official MBSSE SSSC Choice Template
 * matrix (PDF pp. 11, 57-58):
 *   - Own specialist stream: 3–4 Core, 1–2 Applied, 0 Everyday
 *   - Other streams:         0 Core,   1–2 Applied, 1–2 Everyday
 *   - Total:                 6–10 subjects (16 valid combinations)
 */
export function validateMbsseChoiceTemplate(params: {
  specialistStreamId: string;
  selections: MbsseChoiceSelectionInput[];
}): MbsseChoiceValidationResult {
  const counts: MbsseChoiceCounts = {
    ownCore: 0,
    ownApplied: 0,
    ownEveryday: 0,
    otherCore: 0,
    otherApplied: 0,
    otherEveryday: 0,
    total: 0,
  };
  const errors: string[] = [];

  for (const item of params.selections) {
    const isOwn = item.streamId === params.specialistStreamId;
    if (isOwn) {
      if (item.tier === 'core') counts.ownCore += 1;
      else if (item.tier === 'applied') counts.ownApplied += 1;
      else if (item.tier === 'everyday') counts.ownEveryday += 1;
    } else {
      if (item.tier === 'core') counts.otherCore += 1;
      else if (item.tier === 'applied') counts.otherApplied += 1;
      else if (item.tier === 'everyday') counts.otherEveryday += 1;
    }
  }

  counts.total = params.selections.length;

  if (counts.ownEveryday > 0) {
    errors.push(
      `Everyday subjects from your own specialist stream are not allowed (selected ${counts.ownEveryday}).`
    );
  }
  if (counts.otherCore > 0) {
    errors.push(
      `Core subjects from outside your specialist stream are not allowed (selected ${counts.otherCore}).`
    );
  }
  if (counts.ownCore < MBSSE_CHOICE_BOUNDS.ownCore.min || counts.ownCore > MBSSE_CHOICE_BOUNDS.ownCore.max) {
    errors.push(
      `Select ${MBSSE_CHOICE_BOUNDS.ownCore.min} to ${MBSSE_CHOICE_BOUNDS.ownCore.max} Core subjects from your specialist stream (currently ${counts.ownCore}).`
    );
  }
  if (counts.ownApplied < MBSSE_CHOICE_BOUNDS.ownApplied.min || counts.ownApplied > MBSSE_CHOICE_BOUNDS.ownApplied.max) {
    errors.push(
      `Select ${MBSSE_CHOICE_BOUNDS.ownApplied.min} to ${MBSSE_CHOICE_BOUNDS.ownApplied.max} Applied subjects from your specialist stream (currently ${counts.ownApplied}).`
    );
  }
  if (counts.otherApplied < MBSSE_CHOICE_BOUNDS.otherApplied.min || counts.otherApplied > MBSSE_CHOICE_BOUNDS.otherApplied.max) {
    errors.push(
      `Select ${MBSSE_CHOICE_BOUNDS.otherApplied.min} to ${MBSSE_CHOICE_BOUNDS.otherApplied.max} Applied subjects from other streams (currently ${counts.otherApplied}).`
    );
  }
  if (counts.otherEveryday < MBSSE_CHOICE_BOUNDS.otherEveryday.min || counts.otherEveryday > MBSSE_CHOICE_BOUNDS.otherEveryday.max) {
    errors.push(
      `Select ${MBSSE_CHOICE_BOUNDS.otherEveryday.min} to ${MBSSE_CHOICE_BOUNDS.otherEveryday.max} Everyday subjects from other streams (currently ${counts.otherEveryday}).`
    );
  }
  if (counts.total < MBSSE_CHOICE_BOUNDS.total.min || counts.total > MBSSE_CHOICE_BOUNDS.total.max) {
    errors.push(
      `Total subjects must be between ${MBSSE_CHOICE_BOUNDS.total.min} and ${MBSSE_CHOICE_BOUNDS.total.max} (currently ${counts.total}).`
    );
  }

  return {
    valid: errors.length === 0,
    counts,
    errors,
  };
}

export interface SchoolStreamReadinessResult {
  activeNationalStreams: MbsseStreamCode[];
  missingNationalStreams: MbsseStreamCode[];
  activeCount: number;
  minRequired: number;
  maxAllowed: number;
  isCompliant: boolean;
  status: 'ready' | 'below_minimum';
  message: string;
}

/**
 * Checks whether a school meets the MBSSE guideline of offering at least 3
 * (and up to 5) of the 5 national SSS specialist streams.
 */
export function evaluateSchoolStreamReadiness(
  streams: Array<{ code: string; is_active?: boolean; level?: string | null }>
): SchoolStreamReadinessResult {
  const nationalSet = new Set<string>(MBSSE_NATIONAL_STREAM_CODES);
  const found = new Set<MbsseStreamCode>();

  for (const s of streams) {
    if (s.is_active === false) continue;
    const code = String(s.code || '').toUpperCase().trim();
    if (nationalSet.has(code)) {
      found.add(code as MbsseStreamCode);
    }
  }

  const activeNationalStreams = MBSSE_NATIONAL_STREAM_CODES.filter(c => found.has(c));
  const missingNationalStreams = MBSSE_NATIONAL_STREAM_CODES.filter(c => !found.has(c));
  const activeCount = activeNationalStreams.length;
  const isCompliant = activeCount >= MBSSE_MIN_STREAMS_PER_SCHOOL;

  const message = isCompliant
    ? `${activeCount} of ${MBSSE_MAX_STREAMS_PER_SCHOOL} national MBSSE SSSC streams active (meets minimum of ${MBSSE_MIN_STREAMS_PER_SCHOOL}).`
    : `${activeCount} of ${MBSSE_MAX_STREAMS_PER_SCHOOL} national MBSSE SSSC streams active. MBSSE requires at least ${MBSSE_MIN_STREAMS_PER_SCHOOL} streams per SSS school.`;

  return {
    activeNationalStreams,
    missingNationalStreams,
    activeCount,
    minRequired: MBSSE_MIN_STREAMS_PER_SCHOOL,
    maxAllowed: MBSSE_MAX_STREAMS_PER_SCHOOL,
    isCompliant,
    status: isCompliant ? 'ready' : 'below_minimum',
    message,
  };
}

export interface TimetableTemplateLike {
  name?: string;
  daysPerWeek: number;
  slots: Array<{ duration: number; isBreak?: boolean }>;
}

export interface TimetableBaselineEvaluation {
  matchesBaseline: boolean;
  daysPerWeek: number;
  teachingPeriodsPerDay: number;
  totalPeriodsPerWeek: number;
  typicalPeriodMinutes: number | null;
  differences: string[];
  baselineSummary: string;
}

/**
 * Non-blocking comparison of a timetable template against the MBSSE SSSC
 * baseline (40 min × 7 teaching periods/day × 5 days/week = 35 periods/week).
 */
export function evaluateTimetableMbsseBaseline(
  template: TimetableTemplateLike
): TimetableBaselineEvaluation {
  const teachingSlots = (template.slots || []).filter(s => !s.isBreak);
  const teachingPeriodsPerDay = teachingSlots.length;
  const totalPeriodsPerWeek = teachingPeriodsPerDay * (template.daysPerWeek || 0);
  const typicalPeriodMinutes =
    teachingSlots.length > 0
      ? Math.round(
          teachingSlots.reduce((sum, s) => sum + (Number(s.duration) || 0), 0) / teachingSlots.length
        )
      : null;

  const differences: string[] = [];
  if (template.daysPerWeek !== MBSSE_TIMETABLE_BASELINE.daysPerWeek) {
    differences.push(`${template.daysPerWeek} days/wk (baseline: ${MBSSE_TIMETABLE_BASELINE.daysPerWeek})`);
  }
  if (teachingPeriodsPerDay !== MBSSE_TIMETABLE_BASELINE.periodsPerDay) {
    differences.push(`${teachingPeriodsPerDay} teaching periods/day (baseline: ${MBSSE_TIMETABLE_BASELINE.periodsPerDay})`);
  }
  if (typicalPeriodMinutes !== null && typicalPeriodMinutes !== MBSSE_TIMETABLE_BASELINE.periodMinutes) {
    differences.push(`~${typicalPeriodMinutes} min/period (baseline: ${MBSSE_TIMETABLE_BASELINE.periodMinutes} min)`);
  }

  return {
    matchesBaseline: differences.length === 0,
    daysPerWeek: template.daysPerWeek,
    teachingPeriodsPerDay,
    totalPeriodsPerWeek,
    typicalPeriodMinutes,
    differences,
    baselineSummary: `${MBSSE_TIMETABLE_BASELINE.periodMinutes} min × ${MBSSE_TIMETABLE_BASELINE.periodsPerDay} periods/day × ${MBSSE_TIMETABLE_BASELINE.daysPerWeek} days (${MBSSE_TIMETABLE_BASELINE.periodsPerWeek} periods/week)`,
  };
}

/** Maps a 3-tier MBSSE subject_tier to the legacy 2-value stream_rule_type enum. */
export function subjectTierToRuleType(tier: SubjectTier): 'core' | 'elective' {
  return tier === 'core' ? 'core' : 'elective';
}

/** Infers subject_tier safely when the DB column is null (pre-migration fallback). */
export function inferSubjectTier(params: {
  subject_tier?: string | null;
  rule_type?: string | null;
  elective_group?: string | null;
}): SubjectTier {
  const rawTier = String(params.subject_tier || '').toLowerCase().trim();
  if (rawTier === 'core' || rawTier === 'applied' || rawTier === 'everyday') {
    return rawTier;
  }
  if (String(params.rule_type || '').toLowerCase() === 'core') {
    return 'core';
  }
  const grp = String(params.elective_group || '').toLowerCase();
  if (grp.includes('everyday')) return 'everyday';
  return 'applied';
}
