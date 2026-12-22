import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ASSESSMENT_PRESETS,
  computeScoresFromComponents,
  computeScoresFromConfiguredComponents,
  csvCell,
  deriveSummaryWeights,
  mapComponentScoresToCass,
  synthesizeComponentsFromLegacyRule,
  validateAssessmentComponents,
  validateCassMapping,
} from '@/lib/academics/assessment-scoring';

test('all built-in assessment presets validate and sum to 100%', () => {
  for (const preset of ASSESSMENT_PRESETS) {
    const check = validateAssessmentComponents(preset.components);
    assert.equal(check.ok, true, `Preset ${preset.id} should be valid: ${check.error}`);
    const summary = deriveSummaryWeights(check.normalized);
    assert.equal(
      summary.assignments_weight +
        summary.project_weight +
        summary.ca_weight +
        summary.final_exam_weight,
      100,
      `Preset ${preset.id} summary weights must equal 100`
    );
  }
});

test('computes MBSSE CASS 3x10 + 70 scores accurately', () => {
  const res = computeScoresFromComponents([
    { component_code: 'CA1', component_label: 'CA 1', category: 'ca', is_exam: false, raw_score: 8, max_score: 10, weight: 10 },
    { component_code: 'CA2', component_label: 'CA 2', category: 'ca', is_exam: false, raw_score: 7, max_score: 10, weight: 10 },
    { component_code: 'CA3', component_label: 'CA 3', category: 'ca', is_exam: false, raw_score: 9, max_score: 10, weight: 10 },
    { component_code: 'EXAM', component_label: 'Final Exam', category: 'exam', is_exam: true, raw_score: 58, max_score: 70, weight: 70 },
  ]);

  assert.equal(res.ok, true);
  assert.equal(res.totals?.ca_score, 24);
  assert.equal(res.totals?.exam_score, 58);
  assert.equal(res.totals?.total_score, 82);
});

test('supports custom schools using tests + exam only (40/60) and scaled max scores', () => {
  const res = computeScoresFromComponents([
    { component_code: 'TEST1', component_label: 'Midterm Test', category: 'test', is_exam: false, raw_score: 40, max_score: 50, weight: 20 },
    { component_code: 'TEST2', component_label: 'Quiz Series', category: 'test', is_exam: false, raw_score: 15, max_score: 20, weight: 20 },
    { component_code: 'EXAM', component_label: 'Final Exam', category: 'exam', is_exam: true, raw_score: 75, max_score: 100, weight: 60 },
  ]);

  assert.equal(res.ok, true);
  // 40/50 * 20 = 16, 15/20 * 20 = 15 -> CA = 31
  assert.equal(res.totals?.ca_score, 31);
  // 75/100 * 60 = 45
  assert.equal(res.totals?.exam_score, 45);
  assert.equal(res.totals?.total_score, 76);
});

test('supports assignments + project + tests + exam with fractional weights summing to 100', () => {
  const check = validateAssessmentComponents([
    { code: 'HW', label: 'Assignments', category: 'assignment', max_score: 20, weight: 10.5 },
    { code: 'PROJ', label: 'Project', category: 'project', max_score: 20, weight: 9.5 },
    { code: 'T1', label: 'Test 1', category: 'test', max_score: 20, weight: 10 },
    { code: 'T2', label: 'Test 2', category: 'test', max_score: 20, weight: 10 },
    { code: 'EXAM', label: 'Final Exam', category: 'exam', max_score: 100, weight: 60 },
  ]);

  assert.equal(check.ok, true);
  const summary = deriveSummaryWeights(check.normalized);
  assert.equal(
    summary.assignments_weight +
      summary.project_weight +
      summary.ca_weight +
      summary.final_exam_weight,
    100
  );
});

test('rejects invalid weights, duplicate codes, negative scores, and scores above max_score', () => {
  assert.equal(
    validateAssessmentComponents([
      { code: 'CA1', label: 'CA 1', category: 'ca', max_score: 10, weight: 20 },
      { code: 'EXAM', label: 'Exam', category: 'exam', max_score: 70, weight: 70 },
    ]).ok,
    false
  );

  assert.equal(
    validateAssessmentComponents([
      { code: 'CA1', label: 'CA 1', category: 'ca', max_score: 10, weight: 50 },
      { code: 'ca1', label: 'Duplicate', category: 'exam', max_score: 50, weight: 50 },
    ]).ok,
    false
  );

  assert.equal(
    computeScoresFromComponents([
      { component_code: 'CA1', component_label: 'CA 1', category: 'ca', is_exam: false, raw_score: -1, max_score: 10, weight: 10 },
    ]).ok,
    false
  );

  assert.equal(
    computeScoresFromComponents([
      { component_code: 'CA1', component_label: 'CA 1', category: 'ca', is_exam: false, raw_score: 11, max_score: 10, weight: 10 },
    ]).ok,
    false
  );
});

test('legacy rule synthesis never invents CA1/CA2/CA3 breakdown', () => {
  const comps = synthesizeComponentsFromLegacyRule({
    id: 'rule-1',
    assignments_weight: 0,
    project_weight: 0,
    ca_weight: 30,
    final_exam_weight: 70,
  });

  assert.deepEqual(
    comps.map((c) => c.code),
    ['CA', 'EXAM']
  );
});

test('csvCell neutralizes formula injection and escapes quotes', () => {
  assert.equal(csvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(csvCell('+cmd'), `"'+cmd"`);
  assert.equal(csvCell('Jane "J" Doe'), `"Jane ""J"" Doe"`);
});

test('cass-export route no longer fabricates mock CA1/CA2/CA3 scores from applicants', () => {
  const routePath = path.join(process.cwd(), 'src/app/api/cass-export/route.ts');
  const source = fs.readFileSync(routePath, 'utf8');
  assert.doesNotMatch(source, /const ca1 = 8\.5/, 'cass-export must not invent CA1 scores');
  assert.doesNotMatch(source, /const ca2 = 9\.0/, 'cass-export must not invent CA2 scores');
  assert.doesNotMatch(source, /const ca3 = 8\.8/, 'cass-export must not invent CA3 scores');
  assert.match(source, /exam_mark_components/, 'cass-export must read real exam_mark_components');
  assert.match(source, /legacy_aggregate/, 'cass-export must preserve legacy_aggregate provenance');
  assert.match(source, /cass_component_mappings/, 'cass-export must use explicit cass_component_mappings');
  assert.match(source, /validateCassMapping/, 'cass-export must validate CASS mappings before projecting slots');
});

test('validateCassMapping accepts exact MBSSE 3x10 + 70 mapping and custom groupings', () => {
  const mbsseComps = [
    { code: 'CA1', label: 'CA 1', weight: 10, is_exam: false, category: 'ca' },
    { code: 'CA2', label: 'CA 2', weight: 10, is_exam: false, category: 'ca' },
    { code: 'CA3', label: 'CA 3', weight: 10, is_exam: false, category: 'ca' },
    { code: 'EXAM', label: 'Final Exam', weight: 70, is_exam: true, category: 'exam' },
  ];
  const validMbsse = validateCassMapping(mbsseComps, [
    { target_slot: 'CA1', source_component_codes: ['CA1'] },
    { target_slot: 'CA2', source_component_codes: ['CA2'] },
    { target_slot: 'CA3', source_component_codes: ['CA3'] },
    { target_slot: 'EXAM', source_component_codes: ['EXAM'] },
  ]);
  assert.equal(validMbsse.valid, true);
  assert.equal(validMbsse.status, 'mapped');

  // Grouping two 5% quizzes into CA1 (10%)
  const groupedComps = [
    { code: 'Q1', label: 'Quiz 1', weight: 5, is_exam: false, category: 'test' },
    { code: 'Q2', label: 'Quiz 2', weight: 5, is_exam: false, category: 'test' },
    { code: 'HW', label: 'Assignments', weight: 10, is_exam: false, category: 'assignment' },
    { code: 'PROJ', label: 'Project', weight: 10, is_exam: false, category: 'project' },
    { code: 'EXAM', label: 'Final Exam', weight: 70, is_exam: true, category: 'exam' },
  ];
  const validGrouped = validateCassMapping(groupedComps, [
    { target_slot: 'CA1', source_component_codes: ['Q1', 'Q2'] },
    { target_slot: 'CA2', source_component_codes: ['HW'] },
    { target_slot: 'CA3', source_component_codes: ['PROJ'] },
    { target_slot: 'EXAM', source_component_codes: ['EXAM'] },
  ]);
  assert.equal(validGrouped.valid, true);
  assert.equal(validGrouped.status, 'mapped');
});

test('validateCassMapping fails closed for unmapped, mismatched weights, duplicates, exam/CA mix, and unknown codes', () => {
  const custom20_30_50 = [
    { code: 'ASGN', label: 'Assignments', weight: 20, is_exam: false, category: 'assignment' },
    { code: 'TEST', label: 'Tests', weight: 30, is_exam: false, category: 'test' },
    { code: 'EXAM', label: 'Final Exam', weight: 50, is_exam: true, category: 'exam' },
  ];

  // Unmapped
  const unmapped = validateCassMapping(custom20_30_50, []);
  assert.equal(unmapped.valid, false);
  assert.equal(unmapped.status, 'unmapped');

  // Weight mismatch (20/30/50 cannot map directly to 10/10/10/70)
  const mismatch = validateCassMapping(custom20_30_50, [
    { target_slot: 'CA1', source_component_codes: ['ASGN'] },
    { target_slot: 'CA2', source_component_codes: ['TEST'] },
    { target_slot: 'EXAM', source_component_codes: ['EXAM'] },
  ]);
  assert.equal(mismatch.valid, false);
  assert.equal(mismatch.status, 'invalid');
  assert.ok(mismatch.errors.some((e) => e.includes('Missing mapping for required CASS slot CA 3')));

  const comps = [
    { code: 'C1', label: 'Comp 1', weight: 10, is_exam: false, category: 'ca' },
    { code: 'C2', label: 'Comp 2', weight: 10, is_exam: false, category: 'ca' },
    { code: 'C3', label: 'Comp 3', weight: 10, is_exam: false, category: 'ca' },
    { code: 'EX', label: 'Final Exam', weight: 70, is_exam: true, category: 'exam' },
  ];

  // Double-mapped component
  const dup = validateCassMapping(comps, [
    { target_slot: 'CA1', source_component_codes: ['C1'] },
    { target_slot: 'CA2', source_component_codes: ['C1'] },
    { target_slot: 'CA3', source_component_codes: ['C3'] },
    { target_slot: 'EXAM', source_component_codes: ['EX'] },
  ]);
  assert.equal(dup.valid, false);
  assert.ok(dup.errors.some((e) => e.includes('both CA1 and CA2')));

  // Exam component in CA slot
  const examInCa = validateCassMapping(comps, [
    { target_slot: 'CA1', source_component_codes: ['EX'] },
    { target_slot: 'CA2', source_component_codes: ['C2'] },
    { target_slot: 'CA3', source_component_codes: ['C3'] },
    { target_slot: 'EXAM', source_component_codes: ['C1'] },
  ]);
  assert.equal(examInCa.valid, false);
  assert.ok(examInCa.errors.some((e) => e.includes('cannot map to examination component')));
  assert.ok(examInCa.errors.some((e) => e.includes('EXAM slot should only map to examination components')));

  // Unknown component code
  const unknown = validateCassMapping(comps, [
    { target_slot: 'CA1', source_component_codes: ['NOPE'] },
    { target_slot: 'CA2', source_component_codes: ['C2'] },
    { target_slot: 'CA3', source_component_codes: ['C3'] },
    { target_slot: 'EXAM', source_component_codes: ['EX'] },
  ]);
  assert.equal(unknown.valid, false);
  assert.ok(unknown.errors.some((e) => e.includes('unknown component code "NOPE"')));
});

test('mapComponentScoresToCass projects exact values and never fabricates missing scores', () => {
  const mappings = [
    { target_slot: 'CA1' as const, source_component_codes: ['Q1', 'Q2'] },
    { target_slot: 'CA2' as const, source_component_codes: ['HW'] },
    { target_slot: 'CA3' as const, source_component_codes: ['PROJ'] },
    { target_slot: 'EXAM' as const, source_component_codes: ['EXAM'] },
  ];

  const complete = mapComponentScoresToCass(
    [
      { component_code: 'Q1', raw_score: 8, max_score: 10, weight: 5, weighted_score: 4 },
      { component_code: 'Q2', raw_score: 9, max_score: 10, weight: 5, weighted_score: 4.5 },
      { component_code: 'HW', raw_score: 16, max_score: 20, weight: 10, weighted_score: 8 },
      { component_code: 'PROJ', raw_score: 18, max_score: 20, weight: 10, weighted_score: 9 },
      { component_code: 'EXAM', raw_score: 75, max_score: 100, weight: 70, weighted_score: 52.5 },
    ],
    mappings
  );

  assert.equal(complete.complete, true);
  assert.equal(complete.ca1, 8.5);
  assert.equal(complete.ca2, 8);
  assert.equal(complete.ca3, 9);
  assert.equal(complete.exam, 52.5);

  const incomplete = mapComponentScoresToCass(
    [
      { component_code: 'Q1', raw_score: 8, max_score: 10, weight: 5, weighted_score: 4 },
      // Q2 intentionally missing
      { component_code: 'HW', raw_score: 16, max_score: 20, weight: 10, weighted_score: 8 },
      { component_code: 'PROJ', raw_score: 18, max_score: 20, weight: 10, weighted_score: 9 },
      { component_code: 'EXAM', raw_score: 75, max_score: 100, weight: 70, weighted_score: 52.5 },
    ],
    mappings
  );

  assert.equal(incomplete.complete, false);
  assert.equal(incomplete.ca1, null);
  assert.equal(incomplete.ca2, 8);
  assert.equal(incomplete.ca3, 9);
  assert.equal(incomplete.exam, 52.5);
});


test('server-authoritative scoring ignores client-supplied labels, max scores, categories, and weights', () => {
  const configured = ASSESSMENT_PRESETS[1].components.map((component, index) => ({
    ...component,
    id: `component-${index + 1}`,
    rule_id: 'rule-1',
    is_exam: component.is_exam ?? component.category === 'exam',
    is_required: component.is_required !== false,
    sort_order: index + 1,
  }));
  const submitted = configured.map((component, index) => ({
    component_id: component.id,
    component_code: component.code,
    component_label: 'Forged label',
    category: 'exam' as const,
    is_exam: true,
    raw_score: [40, 15, 75][index],
    max_score: 1000,
    weight: 100,
    sort_order: 99,
  }));

  const result = computeScoresFromConfiguredComponents(configured, submitted);
  assert.equal(result.ok, true);
  assert.equal(result.totals?.ca_score, 31);
  assert.equal(result.totals?.exam_score, 45);
  assert.equal(result.totals?.total_score, 76);
  assert.deepEqual(
    result.totals?.components.map((component) => component.weight),
    [20, 20, 60],
  );
});

test('server-authoritative scoring rejects missing, duplicate, unknown, or mismatched component IDs', () => {
  const configured = ASSESSMENT_PRESETS[0].components.map((component, index) => ({
    ...component,
    id: `component-${index + 1}`,
    rule_id: 'rule-1',
    is_exam: component.is_exam ?? component.category === 'exam',
    is_required: component.is_required !== false,
    sort_order: index + 1,
  }));
  const valid = configured.map((component) => ({
    component_id: component.id,
    component_code: component.code,
    component_label: component.label,
    category: component.category,
    is_exam: component.is_exam,
    raw_score: 5,
    max_score: component.max_score,
    weight: component.weight,
  }));

  assert.equal(
    computeScoresFromConfiguredComponents(configured, valid.slice(0, -1)).ok,
    false,
  );
  assert.equal(
    computeScoresFromConfiguredComponents(configured, [
      ...valid.slice(0, -1),
      { ...valid[valid.length - 1], component_code: 'UNKNOWN' },
    ]).ok,
    false,
  );
  assert.equal(
    computeScoresFromConfiguredComponents(configured, [
      ...valid.slice(0, -1),
      { ...valid[valid.length - 1], component_id: 'another-component' },
    ]).ok,
    false,
  );
  assert.equal(
    computeScoresFromConfiguredComponents(configured, [
      ...valid.slice(0, -1),
      valid[0],
    ]).ok,
    false,
  );
});

test('server-authoritative scoring rejects a persisted scheme whose weights do not total 100%', () => {
  const configured = ASSESSMENT_PRESETS[0].components.map((component, index) => ({
    ...component,
    id: `component-${index + 1}`,
    rule_id: 'rule-1',
    is_exam: component.is_exam ?? component.category === 'exam',
    is_required: component.is_required !== false,
    sort_order: index + 1,
  }));
  configured[0].weight = 9;

  const submitted = configured.map((component) => ({
    component_id: component.id,
    component_code: component.code,
    component_label: component.label,
    category: component.category,
    is_exam: component.is_exam,
    raw_score: 5,
    max_score: component.max_score,
    weight: component.weight,
  }));

  assert.equal(computeScoresFromConfiguredComponents(configured, submitted).ok, false);
});


test('examination Server Actions resolve and validate component marks against the saved scheme', () => {
  const actionsPath = path.join(process.cwd(), 'src/lib/actions/examinations.ts');
  const source = fs.readFileSync(actionsPath, 'utf8');
  assert.match(source, /computeScoresFromConfiguredComponents\(configuredComponents, payload\.components\)/);
  assert.match(source, /assessment_rule_id/);
  assert.match(source, /Assign an assessment scheme to this exam session/);
  assert.doesNotMatch(source, /computeScoresFromComponents\(payload\.components\)/);
});


test('new assessment schemes start blank instead of assuming a fixed CA1-CA3 structure', () => {
  const pagePath = path.join(
    process.cwd(),
    'src/app/[tenant]/admin/academics/assessment-rules/page.tsx',
  );
  const source = fs.readFileSync(pagePath, 'utf8');
  const openCreateStart = source.indexOf('const openCreate = () => {');
  const openCreateEnd = source.indexOf('const openEdit =', openCreateStart);
  assert.ok(openCreateStart >= 0 && openCreateEnd > openCreateStart);
  const openCreateSource = source.slice(openCreateStart, openCreateEnd);
  assert.match(openCreateSource, /components: \[\]/);
  assert.doesNotMatch(openCreateSource, /ASSESSMENT_PRESETS\[0\]/);
  assert.match(source, /label: `Assessment \$\{nextNum\}`/);
  assert.match(source, /category: 'test'/);
});


test('server-authoritative scoring requires every configured mandatory component score', () => {
  const configured = ASSESSMENT_PRESETS[0].components.map((component, index) => ({
    ...component,
    id: `component-${index + 1}`,
    rule_id: 'rule-1',
    is_exam: component.is_exam ?? component.category === 'exam',
    is_required: true,
    sort_order: index + 1,
  }));
  const submitted = configured.map((component) => ({
    component_id: component.id,
    component_code: component.code,
    component_label: component.label,
    category: component.category,
    is_exam: component.is_exam,
    raw_score: 5 as number | null,
    max_score: component.max_score,
    weight: component.weight,
  }));
  submitted[1].raw_score = null;

  const result = computeScoresFromConfiguredComponents(configured, submitted);
  assert.equal(result.ok, false);
  assert.match(result.error || '', /score is required/i);
});


test('historical assessment schemes and saved CASS mappings cannot be destructively changed', () => {
  const actionsPath = path.join(process.cwd(), 'src/lib/actions/academics-hub.ts');
  const source = fs.readFileSync(actionsPath, 'utf8');
  assert.match(source, /is locked, has historical marks, or is assigned to exam sessions/);
  assert.match(source, /FROM public\\.exam_sessions\\s+WHERE tenant_id/);
  assert.match(source, /hasRecordedMarks && currentMappings\.length > 0/);
  assert.match(source, /Create a new assessment scheme revision to change its export mapping/);
});


test('schedule scheme resolution does not guess between multiple unscoped active schemes', () => {
  const actionsPath = path.join(process.cwd(), 'src/lib/actions/examinations.ts');
  const source = fs.readFileSync(actionsPath, 'utf8');
  assert.match(source, /r\.academic_year_id && r\.academic_year_id !== sessionAcademicYearId/);
  assert.match(source, /candidates\.length === 1 \? 10 : -1/);
});
