import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  MBSSE_SSSC_STREAMS,
  MBSSE_OPTIONAL_LATER_SUBJECTS,
  MBSSE_TIMETABLE_BASELINE,
  validateMbsseChoiceTemplate,
  evaluateSchoolStreamReadiness,
  evaluateTimetableMbsseBaseline,
  inferSubjectTier,
  subjectTierToRuleType,
  type MbsseChoiceSelectionInput,
} from '../../src/lib/academics/sl-sssc-framework';

function buildSelections(
  ownCore: number,
  ownApplied: number,
  otherApplied: number,
  otherEveryday: number,
  extras: MbsseChoiceSelectionInput[] = []
): MbsseChoiceSelectionInput[] {
  const out: MbsseChoiceSelectionInput[] = [];
  for (let i = 0; i < ownCore; i++) out.push({ streamId: 'stream-sci', tier: 'core', subjectId: `oc-${i}` });
  for (let i = 0; i < ownApplied; i++) out.push({ streamId: 'stream-sci', tier: 'applied', subjectId: `oa-${i}` });
  for (let i = 0; i < otherApplied; i++) out.push({ streamId: 'stream-econ', tier: 'applied', subjectId: `xa-${i}` });
  for (let i = 0; i < otherEveryday; i++) out.push({ streamId: 'stream-lang', tier: 'everyday', subjectId: `xe-${i}` });
  return [...out, ...extras];
}

test('MBSSE catalog contains 5 national streams and 76 official subjects (31 Core / 27 Applied / 18 Everyday)', () => {
  assert.equal(MBSSE_SSSC_STREAMS.length, 5);
  assert.deepEqual(
    MBSSE_SSSC_STREAMS.map(s => s.code),
    ['SCI_TECH', 'MAT_NUM', 'ECON_BUS', 'LANG_LIT', 'SOC_CULT']
  );

  const allSubjects = MBSSE_SSSC_STREAMS.flatMap(s => s.subjects);
  assert.equal(allSubjects.length, 76);
  assert.equal(allSubjects.filter(s => s.tier === 'core').length, 31);
  assert.equal(allSubjects.filter(s => s.tier === 'applied').length, 27);
  assert.equal(allSubjects.filter(s => s.tier === 'everyday').length, 18);

  const uniqueCodes = new Set(allSubjects.map(s => s.code));
  assert.equal(uniqueCodes.size, 76, 'Every MBSSE subject must have a unique code');

  assert.equal(MBSSE_OPTIONAL_LATER_SUBJECTS.length, 2);
  const laterNames = MBSSE_OPTIONAL_LATER_SUBJECTS.map(s => s.name).sort();
  assert.deepEqual(laterNames, ['Language for Special Needs Education', 'Physics']);
});

test('validateMbsseChoiceTemplate accepts all 16 valid permutations (totals 6 through 10)', () => {
  const byTotal = new Map<number, number>();
  let validCount = 0;

  for (const ownCore of [3, 4]) {
    for (const ownApplied of [1, 2]) {
      for (const otherApplied of [1, 2]) {
        for (const otherEveryday of [1, 2]) {
          const total = ownCore + ownApplied + otherApplied + otherEveryday;
          const res = validateMbsseChoiceTemplate({
            specialistStreamId: 'stream-sci',
            selections: buildSelections(ownCore, ownApplied, otherApplied, otherEveryday),
          });
          assert.equal(
            res.valid,
            true,
            `Expected valid for (${ownCore}, ${ownApplied}, ${otherApplied}, ${otherEveryday}) got: ${res.errors.join('; ')}`
          );
          assert.equal(res.counts.total, total);
          validCount += 1;
          byTotal.set(total, (byTotal.get(total) || 0) + 1);
        }
      }
    }
  }

  assert.equal(validCount, 16);
  assert.equal(byTotal.get(6), 1);
  assert.equal(byTotal.get(7), 4);
  assert.equal(byTotal.get(8), 6);
  assert.equal(byTotal.get(9), 4);
  assert.equal(byTotal.get(10), 1);
});

test('validateMbsseChoiceTemplate rejects forbidden cross-stream Core, own-stream Everyday, and out-of-range totals', () => {
  const ownEveryday = validateMbsseChoiceTemplate({
    specialistStreamId: 'stream-sci',
    selections: buildSelections(3, 1, 1, 1, [{ streamId: 'stream-sci', tier: 'everyday' }]),
  });
  assert.equal(ownEveryday.valid, false);
  assert.match(ownEveryday.errors.join(' '), /Everyday subjects from your own specialist stream/i);

  const otherCore = validateMbsseChoiceTemplate({
    specialistStreamId: 'stream-sci',
    selections: buildSelections(3, 1, 1, 1, [{ streamId: 'stream-econ', tier: 'core' }]),
  });
  assert.equal(otherCore.valid, false);
  assert.match(otherCore.errors.join(' '), /Core subjects from outside your specialist stream/i);

  const tooFew = validateMbsseChoiceTemplate({
    specialistStreamId: 'stream-sci',
    selections: buildSelections(2, 1, 1, 1),
  });
  assert.equal(tooFew.valid, false);
  assert.equal(tooFew.counts.total, 5);

  const tooMany = validateMbsseChoiceTemplate({
    specialistStreamId: 'stream-sci',
    selections: buildSelections(5, 2, 2, 2),
  });
  assert.equal(tooMany.valid, false);
  assert.equal(tooMany.counts.total, 11);
});

test('evaluateSchoolStreamReadiness enforces minimum 3 of 5 active national streams', () => {
  const below = evaluateSchoolStreamReadiness([
    { code: 'SCI_TECH', is_active: true },
    { code: 'ECON_BUS', is_active: true },
    { code: 'LANG_LIT', is_active: false },
    { code: 'CUSTOM_STREAM', is_active: true },
  ]);
  assert.equal(below.isCompliant, false);
  assert.equal(below.activeCount, 2);
  assert.equal(below.status, 'below_minimum');
  assert.deepEqual(below.missingNationalStreams, ['MAT_NUM', 'LANG_LIT', 'SOC_CULT']);

  const ready = evaluateSchoolStreamReadiness([
    { code: 'SCI_TECH', is_active: true },
    { code: 'MAT_NUM', is_active: true },
    { code: 'ECON_BUS', is_active: true },
  ]);
  assert.equal(ready.isCompliant, true);
  assert.equal(ready.activeCount, 3);
  assert.equal(ready.status, 'ready');
});

test('evaluateTimetableMbsseBaseline matches 40m x 7 periods x 5 days and flags diffs non-blockingly', () => {
  const baselineMatch = evaluateTimetableMbsseBaseline({
    name: 'MBSSE Standard',
    daysPerWeek: 5,
    slots: [
      ...Array.from({ length: 7 }, () => ({ duration: 40, isBreak: false })),
      { duration: 20, isBreak: true },
    ],
  });
  assert.equal(baselineMatch.matchesBaseline, true);
  assert.equal(baselineMatch.totalPeriodsPerWeek, MBSSE_TIMETABLE_BASELINE.periodsPerWeek);

  const mismatch = evaluateTimetableMbsseBaseline({
    name: 'Legacy 8x45',
    daysPerWeek: 5,
    slots: Array.from({ length: 8 }, () => ({ duration: 45, isBreak: false })),
  });
  assert.equal(mismatch.matchesBaseline, false);
  assert.equal(mismatch.teachingPeriodsPerDay, 8);
  assert.equal(mismatch.differences.length, 2);
});

test('tier mapping helpers stay backward compatible with legacy rule_type enum', () => {
  assert.equal(subjectTierToRuleType('core'), 'core');
  assert.equal(subjectTierToRuleType('applied'), 'elective');
  assert.equal(subjectTierToRuleType('everyday'), 'elective');

  assert.equal(inferSubjectTier({ subject_tier: 'everyday', rule_type: 'elective' }), 'everyday');
  assert.equal(inferSubjectTier({ subject_tier: null, rule_type: 'core' }), 'core');
  assert.equal(inferSubjectTier({ subject_tier: null, rule_type: 'elective', elective_group: 'Everyday Subjects' }), 'everyday');
  assert.equal(inferSubjectTier({ subject_tier: null, rule_type: 'elective', elective_group: 'Group A' }), 'applied');
});

test('migration 076 and server action exports preserve additive safety contracts', () => {
  const root = path.resolve(process.cwd());
  const mig076 = fs.readFileSync(
    path.join(root, 'supabase/migrations/076_sl_sssc_curriculum_tiers.sql'),
    'utf8'
  );
  assert.match(mig076, /sss_curriculum_mode\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'flexible'/i);
  assert.match(mig076, /ADD COLUMN IF NOT EXISTS subject_tier TEXT/i);
  assert.match(mig076, /'core',\s*'elective',\s*'optional',\s*'applied',\s*'everyday'/i);
  assert.match(mig076, /IF\s+v_mode\s*=\s*'sl_mbsse_sssc'\s+THEN/i);

  const actionsWrapper = fs.readFileSync(path.join(root, 'src/app/actions/subjects.ts'), 'utf8');
  assert.match(actionsWrapper, /export async function getTenantCurriculumMode/);
  assert.match(actionsWrapper, /export async function updateTenantCurriculumMode/);
  assert.match(actionsWrapper, /export async function seedMbsseCatalog/);

  const electivesActions = fs.readFileSync(path.join(root, 'src/app/actions/elective-selections.ts'), 'utf8');
  assert.match(electivesActions, /export async function getMbsseChoiceTemplateOptions/);
  assert.match(electivesActions, /export async function submitMbsseChoiceTemplate/);
  assert.match(electivesActions, /validateMbsseChoiceTemplate\(/);
});
