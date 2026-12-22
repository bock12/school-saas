import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  canTransitionDisciplineStatus,
  computeConductStanding,
  csvEscapeCell,
  DEFAULT_DISCIPLINE_CATEGORIES,
  requiresFormalSanctionManage,
  resolveStudentLifecycleForSanction,
  validateIncidentPayload,
} from '@/lib/discipline/engine';

const ROOT = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('DISCIPLINE-01: Pure conduct engine validates incidents, suspensions, and points bounds', () => {
  const validIncident = validateIncidentPayload({
    recordType: 'misconduct',
    severity: 'medium',
    title: 'Disruptive conduct in Science Lab',
    description: 'Interrupted safety briefing repeatedly despite two verbal prompts.',
    incidentDate: '2026-09-14',
    meritPoints: -5,
    demeritPoints: 15,
    sanctionType: 'written_warning',
  });

  assert.equal(validIncident.valid, true);
  assert.equal(validIncident.normalized.meritPoints, 0);
  assert.equal(validIncident.normalized.demeritPoints, 15);
  assert.equal(validIncident.normalized.defaultStatus, 'action_taken');

  const invalidSuspensionDates = validateIncidentPayload({
    recordType: 'misconduct',
    severity: 'critical',
    title: 'Physical altercation',
    description: 'Student involved in physical altercation outside auditorium.',
    incidentDate: '2026-09-14',
    sanctionType: 'suspension',
    suspensionStart: '2026-09-20',
    suspensionEnd: '2026-09-15',
  });

  assert.equal(invalidSuspensionDates.valid, false);
  assert.match(invalidSuspensionDates.error || '', /end date must be on or after/i);

  const positiveWithExpulsion = validateIncidentPayload({
    recordType: 'commendation',
    severity: 'positive',
    title: 'Peer tutoring distinction',
    description: 'Led weekly study clinic for junior forms.',
    incidentDate: '2026-09-14',
    meritPoints: 25,
    sanctionType: 'expulsion',
  });

  assert.equal(positiveWithExpulsion.valid, false);
});

test('DISCIPLINE-02: Status state machine, sanction RBAC flag, and lifecycle sync behave correctly', () => {
  assert.equal(canTransitionDisciplineStatus('open', 'under_review'), true);
  assert.equal(canTransitionDisciplineStatus('action_taken', 'appealed'), true);
  assert.equal(canTransitionDisciplineStatus('resolved', 'appealed'), true);
  assert.equal(canTransitionDisciplineStatus('dismissed', 'action_taken'), false);

  assert.equal(requiresFormalSanctionManage('suspension'), true);
  assert.equal(requiresFormalSanctionManage('expulsion'), true);
  assert.equal(requiresFormalSanctionManage('detention'), false);
  assert.equal(requiresFormalSanctionManage('commendation'), false);

  assert.equal(resolveStudentLifecycleForSanction('suspension', 'active', 'impose'), 'suspended');
  assert.equal(resolveStudentLifecycleForSanction('expulsion', 'active', 'impose'), 'expelled');
  assert.equal(resolveStudentLifecycleForSanction('suspension', 'suspended', 'lift'), 'active');
  assert.equal(resolveStudentLifecycleForSanction('detention', 'active', 'impose'), null);
});

test('DISCIPLINE-03: Conduct standing aggregator and CSV formula sanitizer enforce accuracy and safety', () => {
  const standing = computeConductStanding([
    { recordType: 'commendation', meritPoints: 25, demeritPoints: 0, sanctionType: 'commendation', status: 'resolved' },
    { recordType: 'warning', meritPoints: 0, demeritPoints: 5, sanctionType: 'verbal_warning', status: 'resolved' },
    { recordType: 'misconduct', meritPoints: 0, demeritPoints: 10, sanctionType: 'detention', status: 'open' },
    { recordType: 'incident', meritPoints: 0, demeritPoints: 15, sanctionType: 'written_warning', status: 'under_review' },
    { recordType: 'misconduct', meritPoints: 0, demeritPoints: 50, sanctionType: 'suspension', status: 'dismissed' },
  ]);

  assert.equal(standing.meritPoints, 25);
  assert.equal(standing.demeritPoints, 30);
  assert.equal(standing.netScore, -5);
  assert.equal(standing.openCases, 2);
  assert.equal(standing.repeatWarning, true);
  assert.equal(standing.activeSuspension, false);
  assert.equal(standing.tier, 'Watchlist');

  assert.equal(csvEscapeCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  assert.equal(csvEscapeCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
  assert.equal(csvEscapeCell('Hello, "World"'), '"Hello, ""World"""');
  assert.ok(DEFAULT_DISCIPLINE_CATEGORIES.length >= 6);
});

test('DISCIPLINE-04: Migration 061 enforces tenant isolation, student RESTRICT, RLS, and zero new permissions', () => {
  const sql = read('supabase/migrations/061_discipline_module.sql');

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.discipline_categories/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.discipline_incidents/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.discipline_case_notes/);
  assert.match(sql, /student_id UUID NOT NULL REFERENCES public\.students\(id\) ON DELETE RESTRICT/);
  assert.match(sql, /validate_discipline_tenant_integrity\(\)/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /public\.get_user_tenant_id\(\)/);
  assert.doesNotMatch(sql, /can_access_tenant/, 'Migration 061 must not reference non-existent can_access_tenant');
  assert.doesNotMatch(sql, /INSERT INTO public\.permissions/i, 'Migration 061 must not seed new permission keys');
});

test('DISCIPLINE-05: Server actions enforce canonical RBAC and UI components avoid mocks and unsafe DOM calls', () => {
  const actionsSrc = read('src/lib/actions/discipline.ts');
  assert.match(actionsSrc, /authorizeServerAction|requireServerActionAuthorization/);
  assert.match(actionsSrc, /students\.welfare\.manage/);
  assert.match(actionsSrc, /students\.records\.manage/);
  assert.match(actionsSrc, /supabase\.auth\.getUser\(\)/);
  assert.match(actionsSrc, /BEGIN[\s\S]*COMMIT/);
  assert.match(actionsSrc, /ROLLBACK/);

  const adminPageSrc = read('src/app/[tenant]/admin/students/discipline/page.tsx');
  assert.doesNotMatch(adminPageSrc, /mockIncidents/);
  assert.match(adminPageSrc, /getDisciplineWorkspace/);
  assert.match(adminPageSrc, /printable-certificate/);

  const teacherTabSrc = read('src/components/teacher/tabs/BehaviourTab.tsx');
  assert.doesNotMatch(teacherTabSrc, /Chukwuemeka Nwosu|Damilola Adeyemi/);
  assert.match(teacherTabSrc, /getTeacherBehaviourWorkspace/);
  assert.match(teacherTabSrc, /createDisciplineRecord/);

  const studentDetailPageSrc = read('src/app/[tenant]/admin/students/[id]/page.tsx');
  assert.match(studentDetailPageSrc, /getStudentDisciplineSummary/);

  for (const rel of [
    'src/app/[tenant]/admin/students/discipline/page.tsx',
    'src/components/teacher/tabs/BehaviourTab.tsx',
    'src/app/[tenant]/admin/students/[id]/_components/student-detail-client.tsx',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /dangerouslySetInnerHTML/);
    assert.doesNotMatch(src, /window\.alert\(|window\.confirm\(|window\.open\(/);
    assert.doesNotMatch(src, /Math\.random\(/);
  }
});
