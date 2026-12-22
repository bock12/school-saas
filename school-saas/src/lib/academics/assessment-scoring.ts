export type AssessmentComponentCategory =
  | 'ca'
  | 'assignment'
  | 'project'
  | 'test'
  | 'practical'
  | 'exam';

export interface AssessmentComponentInput {
  id?: string;
  code: string;
  label: string;
  category: AssessmentComponentCategory;
  max_score: number;
  weight: number;
  is_exam?: boolean;
  is_required?: boolean;
  sort_order?: number;
}

export interface AssessmentComponentRecord extends AssessmentComponentInput {
  id: string;
  rule_id: string;
  is_exam: boolean;
  is_required: boolean;
  sort_order: number;
}

export interface ExamMarkComponentInput {
  component_id?: string | null;
  component_code: string;
  component_label: string;
  category: AssessmentComponentCategory;
  is_exam: boolean;
  raw_score: number | null;
  max_score: number;
  weight: number;
  sort_order?: number;
}

export interface ExamMarkComponentRecord extends ExamMarkComponentInput {
  id: string;
  exam_mark_id: string;
  weighted_score: number | null;
  sort_order: number;
}

export interface AssessmentPreset {
  id: string;
  label: string;
  ruleName: string;
  description: string;
  passMark: number;
  components: AssessmentComponentInput[];
}

export const ASSESSMENT_COMPONENT_CATEGORIES: {
  value: AssessmentComponentCategory;
  label: string;
  isExamDefault: boolean;
}[] = [
  { value: 'ca', label: 'CA / Continuous Assessment', isExamDefault: false },
  { value: 'test', label: 'Test / Quiz', isExamDefault: false },
  { value: 'assignment', label: 'Assignment / Homework', isExamDefault: false },
  { value: 'project', label: 'Project', isExamDefault: false },
  { value: 'practical', label: 'Practical / Lab', isExamDefault: false },
  { value: 'exam', label: 'Final Examination', isExamDefault: true },
];

export const ASSESSMENT_PRESETS: AssessmentPreset[] = [
  {
    id: 'mbsse_cass_30_70',
    label: 'MBSSE CASS (3×10 / 70)',
    ruleName: 'MBSSE CASS (3×10 CA + 70 Exam)',
    description: 'Standard three continuous assessments out of 10 each plus final examination out of 70.',
    passMark: 40,
    components: [
      { code: 'CA1', label: 'CA 1', category: 'ca', max_score: 10, weight: 10, is_exam: false, is_required: true, sort_order: 1 },
      { code: 'CA2', label: 'CA 2', category: 'ca', max_score: 10, weight: 10, is_exam: false, is_required: true, sort_order: 2 },
      { code: 'CA3', label: 'CA 3', category: 'ca', max_score: 10, weight: 10, is_exam: false, is_required: true, sort_order: 3 },
      { code: 'EXAM', label: 'Final Examination', category: 'exam', max_score: 70, weight: 70, is_exam: true, is_required: true, sort_order: 4 },
    ],
  },
  {
    id: 'tests_and_exam_40_60',
    label: 'Tests & Exam (20+20 / 60)',
    ruleName: 'Tests & Final Exam (40/60)',
    description: 'Two term tests totaling 40% plus final examination weighted at 60%.',
    passMark: 50,
    components: [
      { code: 'TEST1', label: 'Test 1', category: 'test', max_score: 20, weight: 20, is_exam: false, is_required: true, sort_order: 1 },
      { code: 'TEST2', label: 'Test 2', category: 'test', max_score: 20, weight: 20, is_exam: false, is_required: true, sort_order: 2 },
      { code: 'EXAM', label: 'Final Examination', category: 'exam', max_score: 60, weight: 60, is_exam: true, is_required: true, sort_order: 3 },
    ],
  },
  {
    id: 'assignments_tests_exam',
    label: 'Assignments + Tests + Exam',
    ruleName: 'Assignments, Tests & Exam (10/10/20/60)',
    description: 'Assignments (10%), Project (10%), CA Tests (20%), and Final Examination (60%).',
    passMark: 50,
    components: [
      { code: 'ASSIGNMENTS', label: 'Assignments', category: 'assignment', max_score: 10, weight: 10, is_exam: false, is_required: true, sort_order: 1 },
      { code: 'PROJECT', label: 'Project', category: 'project', max_score: 10, weight: 10, is_exam: false, is_required: true, sort_order: 2 },
      { code: 'TEST1', label: 'Term Test', category: 'test', max_score: 20, weight: 20, is_exam: false, is_required: true, sort_order: 3 },
      { code: 'EXAM', label: 'Final Examination', category: 'exam', max_score: 60, weight: 60, is_exam: true, is_required: true, sort_order: 4 },
    ],
  },
  {
    id: 'exam_only_100',
    label: 'Exam Only (100%)',
    ruleName: 'Final Examination Only (100%)',
    description: 'Single terminal examination contributing 100% of the final mark.',
    passMark: 50,
    components: [
      { code: 'EXAM', label: 'Final Examination', category: 'exam', max_score: 100, weight: 100, is_exam: true, is_required: true, sort_order: 1 },
    ],
  },
];

export function normalizeComponentCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isValidCategory(value: string): value is AssessmentComponentCategory {
  return ['ca', 'assignment', 'project', 'test', 'practical', 'exam'].includes(value);
}

/**
 * Derive components faithfully from the 4 legacy summary weight columns
 * without inventing arbitrary CA1/CA2/CA3 splits.
 */
export function synthesizeComponentsFromLegacyRule(rule: {
  id: string;
  assignments_weight: number;
  project_weight: number;
  ca_weight: number;
  final_exam_weight: number;
}): AssessmentComponentRecord[] {
  const out: AssessmentComponentRecord[] = [];
  let sort = 1;

  if (rule.assignments_weight > 0) {
    out.push({
      id: `legacy-${rule.id}-ASSIGNMENTS`,
      rule_id: rule.id,
      code: 'ASSIGNMENTS',
      label: 'Assignments',
      category: 'assignment',
      max_score: rule.assignments_weight,
      weight: rule.assignments_weight,
      is_exam: false,
      is_required: true,
      sort_order: sort++,
    });
  }
  if (rule.project_weight > 0) {
    out.push({
      id: `legacy-${rule.id}-PROJECT`,
      rule_id: rule.id,
      code: 'PROJECT',
      label: 'Project',
      category: 'project',
      max_score: rule.project_weight,
      weight: rule.project_weight,
      is_exam: false,
      is_required: true,
      sort_order: sort++,
    });
  }
  if (rule.ca_weight > 0) {
    out.push({
      id: `legacy-${rule.id}-CA`,
      rule_id: rule.id,
      code: 'CA',
      label: 'Continuous Assessment',
      category: 'ca',
      max_score: rule.ca_weight,
      weight: rule.ca_weight,
      is_exam: false,
      is_required: true,
      sort_order: sort++,
    });
  }
  if (rule.final_exam_weight > 0) {
    out.push({
      id: `legacy-${rule.id}-EXAM`,
      rule_id: rule.id,
      code: 'EXAM',
      label: 'Final Examination',
      category: 'exam',
      max_score: rule.final_exam_weight,
      weight: rule.final_exam_weight,
      is_exam: true,
      is_required: true,
      sort_order: sort++,
    });
  }

  return out;
}

export function validateAssessmentComponents(components: AssessmentComponentInput[]): {
  ok: boolean;
  error?: string;
  normalized: Array<{
    id?: string;
    code: string;
    label: string;
    category: AssessmentComponentCategory;
    max_score: number;
    weight: number;
    is_exam: boolean;
    is_required: boolean;
    sort_order: number;
  }>;
} {
  if (!Array.isArray(components) || components.length === 0) {
    return { ok: false, error: 'Add at least one assessment component.', normalized: [] };
  }

  const seenCodes = new Set<string>();
  const normalized: Array<{
    id?: string;
    code: string;
    label: string;
    category: AssessmentComponentCategory;
    max_score: number;
    weight: number;
    is_exam: boolean;
    is_required: boolean;
    sort_order: number;
  }> = [];

  let totalWeight = 0;

  for (let i = 0; i < components.length; i++) {
    const raw = components[i];
    const label = String(raw.label ?? '').trim();
    if (!label) {
      return { ok: false, error: `Component #${i + 1} must have a name.`, normalized: [] };
    }

    const code = normalizeComponentCode(raw.code || label);
    if (!code) {
      return { ok: false, error: `Component "${label}" must have a valid code (letters/numbers).`, normalized: [] };
    }
    if (seenCodes.has(code)) {
      return { ok: false, error: `Duplicate component code "${code}". Each component must have a unique code.`, normalized: [] };
    }
    seenCodes.add(code);

    const category = isValidCategory(raw.category) ? raw.category : 'ca';
    const maxScore = Number(raw.max_score);
    if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1000) {
      return { ok: false, error: `"${label}" max score must be between 0.01 and 1000.`, normalized: [] };
    }

    const weight = Number(raw.weight);
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
      return { ok: false, error: `"${label}" weight must be between 0% and 100%.`, normalized: [] };
    }

    const isExam = raw.is_exam !== undefined ? Boolean(raw.is_exam) : category === 'exam';
    totalWeight += weight;

    normalized.push({
      id: raw.id,
      code,
      label,
      category,
      max_score: round2(maxScore),
      weight: round2(weight),
      is_exam: isExam,
      is_required: raw.is_required !== false,
      sort_order: Number.isFinite(Number(raw.sort_order)) ? Number(raw.sort_order) : i + 1,
    });
  }

  if (Math.abs(totalWeight - 100) > 0.01) {
    return {
      ok: false,
      error: `Component weights must total exactly 100% (currently ${round2(totalWeight)}%).`,
      normalized: [],
    };
  }

  return { ok: true, normalized };
}

/**
 * Roll arbitrary assessment components back into the 4 integer summary columns
 * stored on public.assessment_rules so chk_assessment_rule_total (= 100) always holds.
 */
export function deriveSummaryWeights(
  components: Array<{ category: AssessmentComponentCategory; is_exam: boolean; weight: number }>
): {
  assignments_weight: number;
  project_weight: number;
  ca_weight: number;
  final_exam_weight: number;
} {
  let assignments = 0;
  let project = 0;
  let ca = 0;
  let finalExam = 0;

  for (const c of components) {
    if (c.is_exam || c.category === 'exam') {
      finalExam += c.weight;
    } else if (c.category === 'assignment') {
      assignments += c.weight;
    } else if (c.category === 'project') {
      project += c.weight;
    } else {
      // 'ca', 'test', 'practical'
      ca += c.weight;
    }
  }

  const rawBuckets = [
    { key: 'assignments_weight' as const, val: assignments },
    { key: 'project_weight' as const, val: project },
    { key: 'ca_weight' as const, val: ca },
    { key: 'final_exam_weight' as const, val: finalExam },
  ];

  // Largest-remainder integer rounding to guarantee exact sum = 100
  const floored = rawBuckets.map((b) => ({
    key: b.key,
    intVal: Math.floor(b.val),
    rem: b.val - Math.floor(b.val),
  }));
  let remainder = 100 - floored.reduce((acc, b) => acc + b.intVal, 0);

  floored.sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < floored.length && remainder > 0; i++) {
    if (floored[i].rem > 0 || floored[i].intVal > 0 || i === 0) {
      floored[i].intVal += 1;
      remainder -= 1;
    }
  }

  const result = {
    assignments_weight: 0,
    project_weight: 0,
    ca_weight: 0,
    final_exam_weight: 0,
  };
  for (const b of floored) {
    result[b.key] = b.intVal;
  }
  return result;
}

export interface ComputedMarkTotals {
  ca_score: number;
  exam_score: number;
  total_score: number;
  ca_max_weight: number;
  exam_max_weight: number;
  components: Array<{
    component_id?: string | null;
    component_code: string;
    component_label: string;
    category: AssessmentComponentCategory;
    is_exam: boolean;
    raw_score: number | null;
    max_score: number;
    weight: number;
    weighted_score: number | null;
    sort_order: number;
  }>;
}

export function computeScoresFromComponents(
  inputs: ExamMarkComponentInput[]
): { ok: boolean; error?: string; totals?: ComputedMarkTotals } {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return { ok: false, error: 'At least one assessment component score is required.' };
  }

  let caScore = 0;
  let examScore = 0;
  let caMaxWeight = 0;
  let examMaxWeight = 0;
  const seen = new Set<string>();
  const computed: ComputedMarkTotals['components'] = [];

  for (let i = 0; i < inputs.length; i++) {
    const c = inputs[i];
    const code = normalizeComponentCode(c.component_code || c.component_label);
    if (!code) {
      return { ok: false, error: `Invalid component code at item #${i + 1}.` };
    }
    if (seen.has(code)) {
      return { ok: false, error: `Duplicate component score for "${code}".` };
    }
    seen.add(code);

    const maxScore = Number(c.max_score);
    const weight = Number(c.weight);
    if (!Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1000) {
      return { ok: false, error: `Invalid max score for "${c.component_label}".` };
    }
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
      return { ok: false, error: `Invalid weight for "${c.component_label}".` };
    }

    let rawScore: number | null = null;
    let weightedScore: number | null = null;

    if (c.raw_score !== null && c.raw_score !== undefined && String(c.raw_score) !== '') {
      const parsed = Number(c.raw_score);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return { ok: false, error: `Score for "${c.component_label}" cannot be negative.` };
      }
      if (parsed > maxScore) {
        return { ok: false, error: `Score for "${c.component_label}" (${parsed}) cannot exceed ${maxScore}.` };
      }
      rawScore = round2(parsed);
      weightedScore = round2((rawScore / maxScore) * weight);
    }

    const isExam = Boolean(c.is_exam) || c.category === 'exam';
    if (isExam) {
      examMaxWeight += weight;
      if (weightedScore !== null) examScore += weightedScore;
    } else {
      caMaxWeight += weight;
      if (weightedScore !== null) caScore += weightedScore;
    }

    computed.push({
      component_id: c.component_id ?? null,
      component_code: code,
      component_label: String(c.component_label || code).trim(),
      category: isValidCategory(c.category) ? c.category : isExam ? 'exam' : 'ca',
      is_exam: isExam,
      raw_score: rawScore,
      max_score: round2(maxScore),
      weight: round2(weight),
      weighted_score: weightedScore,
      sort_order: Number.isFinite(Number(c.sort_order)) ? Number(c.sort_order) : i + 1,
    });
  }

  const roundedCa = round2(caScore);
  const roundedExam = round2(examScore);

  return {
    ok: true,
    totals: {
      ca_score: roundedCa,
      exam_score: roundedExam,
      total_score: round2(roundedCa + roundedExam),
      ca_max_weight: round2(caMaxWeight),
      exam_max_weight: round2(examMaxWeight),
      components: computed,
    },
  };
}

/**
 * Recompute marks using the persisted assessment scheme as the authority.
 * Client-submitted metadata is never trusted for weighting or score limits.
 */
export function computeScoresFromConfiguredComponents(
  configured: AssessmentComponentRecord[],
  submitted: ExamMarkComponentInput[],
): { ok: boolean; error?: string; totals?: ComputedMarkTotals } {
  if (!Array.isArray(configured) || configured.length === 0) {
    return { ok: false, error: 'The selected assessment scheme has no configured components.' };
  }
  if (!Array.isArray(submitted) || submitted.length !== configured.length) {
    return { ok: false, error: 'Submitted marks must include every configured assessment component exactly once.' };
  }

  const configCheck = validateAssessmentComponents(configured.map((component) => ({
    id: component.id,
    code: component.code,
    label: component.label,
    category: component.category,
    max_score: component.max_score,
    weight: component.weight,
    is_exam: component.is_exam,
    is_required: component.is_required,
    sort_order: component.sort_order,
  })));
  if (!configCheck.ok) {
    return { ok: false, error: configCheck.error || 'The saved assessment scheme is invalid.' };
  }

  const submittedByCode = new Map<string, ExamMarkComponentInput>();
  for (const item of submitted) {
    const code = normalizeComponentCode(item.component_code);
    if (!code || submittedByCode.has(code)) {
      return { ok: false, error: 'Submitted component codes are invalid or duplicated.' };
    }
    submittedByCode.set(code, item);
  }

  const canonicalInputs: ExamMarkComponentInput[] = [];
  for (const component of configured) {
    const code = normalizeComponentCode(component.code);
    const item = submittedByCode.get(code);
    if (!item) {
      return { ok: false, error: `Missing submitted mark for configured component "${component.label}".` };
    }

    if (
      component.is_required &&
      (item.raw_score === null || item.raw_score === undefined || String(item.raw_score).trim() === '')
    ) {
      return { ok: false, error: `A score is required for "${component.label}".` };
    }

    const isLegacySyntheticId = component.id.startsWith('legacy-');
    if (!isLegacySyntheticId && item.component_id !== component.id) {
      return { ok: false, error: `Assessment component "${component.label}" does not match the selected scheme.` };
    }
    if (item.component_id && item.component_id !== component.id) {
      return { ok: false, error: `Assessment component "${component.label}" does not match the selected scheme.` };
    }

    canonicalInputs.push({
      component_id: isLegacySyntheticId ? null : component.id,
      component_code: component.code,
      component_label: component.label,
      category: component.category,
      is_exam: component.is_exam,
      raw_score: item.raw_score,
      max_score: component.max_score,
      weight: component.weight,
      sort_order: component.sort_order,
    });
  }

  return computeScoresFromComponents(canonicalInputs);
}

/**
 * Neutralize spreadsheet formula injection when exporting CSV cells.
 */
export function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

// ─────────────────────────────────────────────────────────────
// Explicit CASS Export Format Mapping (decoupled from internal scheme)
// ─────────────────────────────────────────────────────────────

export type CassTargetSlot = 'CA1' | 'CA2' | 'CA3' | 'EXAM';

export interface CassSlotDefinition {
  slot: CassTargetSlot;
  label: string;
  targetMaxScore: number;
  isExam: boolean;
}

export const OFFICIAL_CASS_SLOTS: CassSlotDefinition[] = [
  { slot: 'CA1', label: 'CA 1 (10)', targetMaxScore: 10, isExam: false },
  { slot: 'CA2', label: 'CA 2 (10)', targetMaxScore: 10, isExam: false },
  { slot: 'CA3', label: 'CA 3 (10)', targetMaxScore: 10, isExam: false },
  { slot: 'EXAM', label: 'Final Exam (70)', targetMaxScore: 70, isExam: true },
];

export interface CassComponentMappingInput {
  target_slot: CassTargetSlot;
  source_component_codes: string[];
  target_max_score?: number;
}

export interface CassComponentMappingRecord {
  id?: string;
  rule_id?: string;
  target_slot: CassTargetSlot;
  source_component_codes: string[];
  target_max_score: number;
}

export interface CassMappingValidationResult {
  valid: boolean;
  status: 'mapped' | 'unmapped' | 'invalid';
  errors: string[];
}

/**
 * Validate that a school's internal assessment components map cleanly and
 * unambiguously onto the official CASS export slots (CA1/10, CA2/10, CA3/10, EXAM/70).
 * Fails closed rather than guessing or inventing missing marks.
 */
export function validateCassMapping(
  components: Array<{ code: string; label: string; weight: number; is_exam: boolean; category?: string }>,
  mappings: CassComponentMappingInput[]
): CassMappingValidationResult {
  if (!Array.isArray(mappings) || mappings.length === 0) {
    return {
      valid: false,
      status: 'unmapped',
      errors: [
        'No explicit CASS export mapping configured for this assessment scheme.',
      ],
    };
  }

  const errors: string[] = [];
  const compByCode = new Map(
    components.map((c) => [normalizeComponentCode(c.code), c])
  );
  const usedSourceCodes = new Map<string, CassTargetSlot>();
  const mappingBySlot = new Map<CassTargetSlot, string[]>();

  for (const m of mappings) {
    const slotDef = OFFICIAL_CASS_SLOTS.find((s) => s.slot === m.target_slot);
    if (!slotDef) {
      errors.push(`Unknown CASS target slot "${String(m.target_slot)}".`);
      continue;
    }
    const cleanCodes = Array.from(
      new Set((m.source_component_codes || []).map(normalizeComponentCode).filter(Boolean))
    );
    mappingBySlot.set(m.target_slot, cleanCodes);

    if (cleanCodes.length === 0) {
      errors.push(`${slotDef.label} has no mapped source component.`);
      continue;
    }

    let slotWeightSum = 0;
    for (const code of cleanCodes) {
      const comp = compByCode.get(code);
      if (!comp) {
        errors.push(`${slotDef.label} references unknown component code "${code}".`);
        continue;
      }
      const prevSlot = usedSourceCodes.get(code);
      if (prevSlot && prevSlot !== m.target_slot) {
        errors.push(
          `Component "${comp.label}" (${code}) cannot be mapped to both ${prevSlot} and ${m.target_slot}.`
        );
      } else {
        usedSourceCodes.set(code, m.target_slot);
      }

      const compIsExam = Boolean(comp.is_exam) || comp.category === 'exam';
      if (slotDef.isExam && !compIsExam) {
        errors.push(`EXAM slot should only map to examination components, not "${comp.label}".`);
      }
      if (!slotDef.isExam && compIsExam) {
        errors.push(`${slotDef.slot} slot cannot map to examination component "${comp.label}".`);
      }

      slotWeightSum += Number(comp.weight) || 0;
    }

    if (Math.abs(slotWeightSum - slotDef.targetMaxScore) > 0.01) {
      errors.push(
        `${slotDef.slot} mapped weight is ${round2(slotWeightSum)}%, which does not match the official CASS requirement of ${slotDef.targetMaxScore}%.`
      );
    }
  }

  for (const slotDef of OFFICIAL_CASS_SLOTS) {
    if (!mappingBySlot.has(slotDef.slot)) {
      errors.push(`Missing mapping for required CASS slot ${slotDef.label}.`);
    }
  }

  return {
    valid: errors.length === 0,
    status: errors.length === 0 ? 'mapped' : 'invalid',
    errors,
  };
}

/**
 * Project a student's real recorded component scores onto official CASS slots
 * strictly using validated explicit mappings. Never fabricates missing scores.
 */
export function mapComponentScoresToCass(
  markComponents: Array<{
    component_code: string;
    raw_score: number | null;
    max_score: number;
    weight: number;
    weighted_score: number | null;
  }>,
  mappings: CassComponentMappingInput[]
): {
  ca1: number | null;
  ca2: number | null;
  ca3: number | null;
  exam: number | null;
  complete: boolean;
} {
  const byCode = new Map(
    markComponents.map((c) => [normalizeComponentCode(c.component_code), c])
  );

  const computeSlot = (slot: CassTargetSlot): number | null => {
    const def = mappings.find((m) => m.target_slot === slot);
    if (!def || def.source_component_codes.length === 0) return null;

    let sum = 0;
    for (const rawCode of def.source_component_codes) {
      const code = normalizeComponentCode(rawCode);
      const comp = byCode.get(code);
      if (!comp) return null;
      const weighted =
        comp.weighted_score !== null && comp.weighted_score !== undefined
          ? Number(comp.weighted_score)
          : comp.raw_score !== null && comp.raw_score !== undefined && comp.max_score > 0
            ? (Number(comp.raw_score) / Number(comp.max_score)) * Number(comp.weight)
            : null;
      if (weighted === null || !Number.isFinite(weighted)) return null;
      sum += weighted;
    }
    return round2(sum);
  };

  const ca1 = computeSlot('CA1');
  const ca2 = computeSlot('CA2');
  const ca3 = computeSlot('CA3');
  const exam = computeSlot('EXAM');

  return {
    ca1,
    ca2,
    ca3,
    exam,
    complete: ca1 !== null && ca2 !== null && ca3 !== null && exam !== null,
  };
}

