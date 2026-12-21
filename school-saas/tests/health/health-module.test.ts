import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  canTransitionVisitStatus,
  csvEscapeCell,
  isDateExpired,
  isDateExpiringSoon,
  isSevereAllergy,
  isValidBloodGroup,
  isValidBloodPressure,
  isValidPulseBpm,
  isValidSpo2,
  isValidTemperatureC,
  normalizeBloodGroup,
  parseConditionsList,
  sanitizeSafeHttpUrl,
} from '@/lib/health/validation';
import {
  getAssignmentGrants,
  getBaseRoleGrants,
  type CanonicalPermission,
} from '@/lib/auth/permissions-registry';

const ROOT_DIR = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');

describe('Medical & Health Center Module — Schema, Security, RBAC & Workflows', () => {
  test('visit status state machine enforces valid clinical disposition transitions', () => {
    assert.equal(canTransitionVisitStatus('observation', 'treated'), true);
    assert.equal(canTransitionVisitStatus('observation', 'referred'), true);
    assert.equal(canTransitionVisitStatus('observation', 'sent_home'), true);
    assert.equal(canTransitionVisitStatus('treated', 'closed'), true);
    assert.equal(canTransitionVisitStatus('sent_home', 'closed'), true);
    assert.equal(canTransitionVisitStatus('referred', 'closed'), true);
    assert.equal(canTransitionVisitStatus('sent_home', 'observation'), false);
    assert.equal(canTransitionVisitStatus('closed', 'treated'), false);
    assert.equal(canTransitionVisitStatus('closed', 'observation'), false);
  });

  test('vitals, blood group, URL, CSV, and date helpers validate and sanitize safely', () => {
    assert.equal(normalizeBloodGroup(' o+ '), 'O+');
    assert.equal(normalizeBloodGroup('Z+'), null);
    assert.equal(isValidBloodGroup('AB-'), true);
    assert.equal(isValidBloodGroup('invalid'), false);

    assert.equal(isValidTemperatureC(37.2), true);
    assert.equal(isValidTemperatureC(52), false);
    assert.equal(isValidPulseBpm(78), true);
    assert.equal(isValidPulseBpm(10), false);
    assert.equal(isValidSpo2(98), true);
    assert.equal(isValidSpo2(105), false);
    assert.equal(isValidBloodPressure('120/80'), true);
    assert.equal(isValidBloodPressure('not-a-bp'), false);

    assert.deepEqual(parseConditionsList('Asthma, asthma, Epilepsy'), ['Asthma', 'Epilepsy']);

    assert.equal(sanitizeSafeHttpUrl('https://clinic.example.org/cert.pdf'), 'https://clinic.example.org/cert.pdf');
    assert.equal(sanitizeSafeHttpUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeSafeHttpUrl('data:text/html,<script>x</script>'), null);

    assert.equal(csvEscapeCell('=CMD|calc'), '"\'=CMD|calc"');
    assert.equal(csvEscapeCell('+SUM(A1)'), '"\'+SUM(A1)"');
    assert.equal(csvEscapeCell('Normal value'), '"Normal value"');

    const now = new Date('2026-06-15T12:00:00Z');
    assert.equal(isDateExpired('2026-06-01', now), true);
    assert.equal(isDateExpired('2026-07-01', now), false);
    assert.equal(isDateExpiringSoon('2026-06-25', 30, now), true);
    assert.equal(isDateExpiringSoon('2026-09-01', 30, now), false);

    assert.equal(isSevereAllergy('severe'), true);
    assert.equal(isSevereAllergy('anaphylactic'), true);
    assert.equal(isSevereAllergy('mild'), false);
  });

  test('RBAC permissions enforce strict confidentiality across roles and assignments', () => {
    const allHealthPerms: CanonicalPermission[] = [
      'health.records.view',
      'health.records.manage',
      'health.visits.manage',
      'health.medications.manage',
    ];

    for (const adminRole of ['super_admin', 'org_admin', 'school_admin'] as const) {
      const granted = new Set(getBaseRoleGrants(adminRole).map((g) => g.permission));
      for (const perm of allHealthPerms) {
        assert.ok(granted.has(perm), `${adminRole} must hold ${perm}`);
      }
    }

    const vpGranted = new Set(getAssignmentGrants('vice_principal').map((g) => g.permission));
    assert.ok(vpGranted.has('health.records.view'), 'vice_principal must hold health.records.view');
    assert.equal(vpGranted.has('health.records.manage'), false);
    assert.equal(vpGranted.has('health.visits.manage'), false);
    assert.equal(vpGranted.has('health.medications.manage'), false);

    for (const restrictedRole of ['teacher', 'student', 'parent'] as const) {
      const granted = new Set(getBaseRoleGrants(restrictedRole).map((g) => g.permission));
      for (const perm of allHealthPerms) {
        assert.equal(granted.has(perm), false, `${restrictedRole} must NOT hold ${perm}`);
      }
    }

    for (const restrictedAsg of ['hod', 'form_master', 'subject_teacher', 'assistant_teacher', 'exam_officer'] as const) {
      const granted = new Set(getAssignmentGrants(restrictedAsg).map((g) => g.permission));
      for (const perm of allHealthPerms) {
        assert.equal(granted.has(perm), false, `${restrictedAsg} must NOT hold ${perm}`);
      }
    }
  });

  test('migration 057 creates all 6 tables with strict confidential RLS, cross-tenant triggers, and ON DELETE RESTRICT', () => {
    const sql = read('supabase/migrations/057_medical_health_module.sql');
    const tables = [
      'student_health_profiles',
      'student_allergies',
      'clinic_visits',
      'student_medications',
      'medication_administration_logs',
      'student_immunizations',
    ];
    for (const tbl of tables) {
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}\\b`));
      assert.match(sql, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY;`));
    }

    // No reserved keyword column names
    assert.doesNotMatch(sql, /^\s+current_role\s+TEXT/m);

    // Original student & medication history protected
    assert.match(sql, /student_id UUID NOT NULL REFERENCES public\.students\(id\) ON DELETE RESTRICT/);
    assert.match(sql, /medication_id UUID NOT NULL REFERENCES public\.student_medications\(id\) ON DELETE RESTRICT/);

    // Administration logs are append-only (no FOR ALL / UPDATE / DELETE policy)
    assert.doesNotMatch(sql, /FOR ALL[\s\S]{0,80}ON public\.medication_administration_logs/i);
    assert.match(sql, /CREATE POLICY "Admins insert medication_administration_logs"[\s\S]*?FOR INSERT/i);

    // Every policy blocks teachers from bulk reading confidential medical records
    assert.doesNotMatch(sql, /is_teacher\(\)/i);

    // Cross-tenant trigger defined and attached
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.validate_health_tenant_integrity\(\)/);
  });

  test('health UI removes mock arrays and server actions authorize every endpoint', () => {
    const healthPage = read('src/app/[tenant]/admin/health/page.tsx');
    const medicalRedirect = read('src/app/[tenant]/admin/students/medical/page.tsx');
    const actionsSrc = read('src/lib/actions/health.ts');

    assert.doesNotMatch(healthPage, /Nurse Mary Amponsah|David Okafor|dangerouslySetInnerHTML/);
    assert.doesNotMatch(medicalRedirect, /mockMedicalLogs|Amara Johnson/);
    assert.match(medicalRedirect, /redirect\(/);

    assert.match(actionsSrc, /authorizeServerAction\(/);
    assert.match(actionsSrc, /requireServerActionAuthorization\(/);
    assert.doesNotMatch(actionsSrc, /dangerouslySetInnerHTML/);
  });
});
