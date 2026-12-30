import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDepartmentTree,
  departmentsToCsv,
  formatDepartmentStructureSummary,
  normalizeDepartmentCode,
  normalizeSubjectCode,
  wouldCreateDepartmentCycle,
  type DepartmentHierarchyItem,
} from '@/lib/academics/department-utils';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Department Module: Utilities, Hierarchy Safety & Security Contracts', () => {
  test('normalizeDepartmentCode sanitizes explicit codes and generates initials from names', () => {
    assert.equal(normalizeDepartmentCode(' sci-mat 01 ', 'Science'), 'SCI-MAT01');
    assert.equal(normalizeDepartmentCode('', 'Science and Mathematics'), 'SAM');
    assert.equal(normalizeDepartmentCode(null, 'Physics'), 'PHYS');
    assert.equal(normalizeDepartmentCode(undefined, '   '), 'DEPT');
  });

  test('normalizeSubjectCode and formatDepartmentStructureSummary format subject heads and teacher counts cleanly', () => {
    assert.equal(normalizeSubjectCode(' bio 101 ', 'Biology'), 'BIO101');
    assert.equal(normalizeSubjectCode('', 'Agricultural Science'), 'AS');
    assert.equal(normalizeSubjectCode(null, 'Chemistry'), 'CHEM');
    assert.equal(normalizeSubjectCode(undefined, '   '), 'SUB');

    assert.equal(formatDepartmentStructureSummary([]), 'No subjects');
    assert.equal(
      formatDepartmentStructureSummary([
        {
          id: 's1',
          name: 'Biology',
          code: 'BIO',
          category: 'core',
          is_active: true,
          department_id: 'd1',
          head_teacher_id: 't1',
          head_teacher_name: 'Dr. Conteh',
          class_count: 2,
          assigned_teachers: [
            {
              teacher_id: 't1',
              name: 'Dr. Conteh',
              email: null,
              is_subject_head: true,
              is_primary: true,
              class_assignments: [],
            },
          ],
        },
        {
          id: 's2',
          name: 'Chemistry',
          code: 'CHEM',
          category: 'core',
          is_active: true,
          department_id: 'd1',
          head_teacher_id: null,
          head_teacher_name: null,
          class_count: 0,
          assigned_teachers: [],
        },
      ]),
      'Biology (Head: Dr. Conteh, 1 teacher); Chemistry (No Subject Head, 0 teachers)'
    );
  });

  test('wouldCreateDepartmentCycle detects self-parenting and multi-hop loops while allowing valid parents', () => {
    const parentMap = new Map<string, string | null>([
      ['faculty-sci', null],
      ['dept-bio', 'faculty-sci'],
      ['dept-micro', 'dept-bio'],
      ['faculty-arts', null],
    ]);

    // Self-parenting
    assert.equal(wouldCreateDepartmentCycle('faculty-sci', 'faculty-sci', parentMap), true);
    // Direct 2-hop cycle (faculty-sci -> dept-bio -> faculty-sci)
    assert.equal(wouldCreateDepartmentCycle('faculty-sci', 'dept-bio', parentMap), true);
    // Multi-hop 3-node cycle (faculty-sci -> dept-micro -> dept-bio -> faculty-sci)
    assert.equal(wouldCreateDepartmentCycle('faculty-sci', 'dept-micro', parentMap), true);
    // Valid reparenting into separate branch or top-level
    assert.equal(wouldCreateDepartmentCycle('dept-micro', 'faculty-arts', parentMap), false);
    assert.equal(wouldCreateDepartmentCycle('dept-micro', null, parentMap), false);
  });

  test('buildDepartmentTree groups children beneath parents sorted alphabetically and rescues orphans', () => {
    const items: DepartmentHierarchyItem[] = [
      { id: 'c1', name: 'Chemistry', code: 'CHEM', parent_id: 'p1', is_active: true },
      { id: 'p2', name: 'Arts & Humanities', code: 'ARTS', parent_id: null, is_active: true },
      { id: 'p1', name: 'Sciences', code: 'SCI', parent_id: null, is_active: true },
      { id: 'c2', name: 'Biology', code: 'BIO', parent_id: 'p1', is_active: true },
      { id: 'orphan', name: 'Standalone Unit', code: 'UNIT', parent_id: 'missing-id', is_active: true },
    ];

    const tree = buildDepartmentTree(items);
    assert.equal(tree.length, 3);
    assert.deepEqual(
      tree.map((n) => n.department.name),
      ['Arts & Humanities', 'Sciences', 'Standalone Unit']
    );
    assert.deepEqual(
      tree[1].children.map((c) => c.department.name),
      ['Biology', 'Chemistry']
    );
  });

  test('departmentsToCsv escapes spreadsheet formulas and quotes embedded delimiters cleanly', () => {
    const csv = departmentsToCsv([
      {
        id: 'd1',
        name: '=HYPERLINK("http://evil.test")',
        code: 'SCI',
        parent_id: null,
        parent_name: null,
        head_teacher_name: '+Dr. Ada, Lovelace',
        teacher_count: 5,
        subject_count: 3,
        child_count: 1,
        is_active: true,
        description: 'Core "STEM" faculty',
      },
    ]);

    assert.match(csv, /"'=HYPERLINK\(""http:\/\/evil\.test""\)"/);
    assert.match(csv, /"'\+Dr\. Ada, Lovelace"/);
    assert.match(csv, /"Core ""STEM"" faculty"/);
  });

  test('all department server actions enforce canonical authorization before privileged DB access', () => {
    const libSrc = read('src/lib/actions/departments.ts');
    assert.doesNotMatch(
      libSrc,
      /async function resolveTenantId\(/,
      'unguarded resolveTenantId must not exist in departments.ts'
    );

    const fnMatches = [
      ...libSrc.matchAll(
        /export async function\s+([A-Za-z0-9_]+)[\s\S]*?(?=\nexport async function|$)/g
      ),
    ];
    assert.ok(fnMatches.length >= 10, 'expected all exported department actions to be checked');

    for (const match of fnMatches) {
      const fnName = match[1];
      const body = match[0];

      // toggleDepartmentStatus delegates directly to updateDepartment (which itself enforces authorization)
      if (fnName === 'toggleDepartmentStatus') {
        assert.match(body, /return updateDepartment\(/);
        continue;
      }

      const authMatch = /requireServerActionAuthorization\(/.exec(body);
      assert.ok(authMatch, `${fnName} must invoke requireServerActionAuthorization`);

      const privilegedIndices = [
        body.indexOf('getPgPool('),
        body.indexOf('createAdminClient('),
      ].filter((idx) => idx >= 0);

      for (const pIdx of privilegedIndices) {
        assert.ok(
          authMatch.index < pIdx,
          `${fnName} must authorize before invoking privileged database clients`
        );
      }
    }

    const shimSrc = read('src/app/actions/departments.ts');
    assert.ok(shimSrc.includes("from '@/lib/actions/departments'"));
    assert.doesNotMatch(shimSrc, /getPgPool\(|createAdminClient\(/);
  });

  test('department and subject UI routes reflect Department -> Subjects (Subject Head) -> Teachers hierarchy', () => {
    const staffDeptPage = read('src/app/[tenant]/admin/staff/departments/page.tsx');
    assert.doesNotMatch(staffDeptPage, /mockDepts/, 'Staff departments page must use live database data');
    assert.doesNotMatch(staffDeptPage, /Parent Faculty/, 'Staff departments modal must not ask for Parent Faculty');
    assert.match(staffDeptPage, /getDepartments\(/);

    const academicsDeptPage = read('src/app/[tenant]/admin/academics/departments/page.tsx');
    assert.doesNotMatch(academicsDeptPage, /Parent Faculty/, 'Academics departments modal must not ask for Parent Faculty');
    assert.match(academicsDeptPage, /head_teacher_id:\s*e\.target\.value\s*\|\|\s*null/);
    assert.match(academicsDeptPage, /setSubjectHead\(/);
    assert.match(academicsDeptPage, /assignTeacherToSubject\(/);
    assert.match(academicsDeptPage, /DepartmentDetailDrawer/);

    const subjectsPage = read('src/app/[tenant]/admin/academics/subjects/page.tsx');
    assert.match(subjectsPage, /head_teacher_id:\s*e\.target\.value\s*\|\|\s*null/);

    const subjectDetailPage = read('src/app/[tenant]/admin/academics/subjects/\[id\]/page.tsx'.replace('\\[', '[').replace('\\]', ']'));
    assert.match(subjectDetailPage, /Subject Head/);

    const migration077 = read('supabase/migrations/077_subject_heads_and_department_simplification.sql');
    assert.match(migration077, /ADD COLUMN IF NOT EXISTS head_teacher_id UUID REFERENCES public\.teachers\(id\)/);
    assert.match(migration077, /enforce_subject_tenant_integrity/);
  });
});
