import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDepartmentTree,
  departmentsToCsv,
  normalizeDepartmentCode,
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

  test('department UI routes eliminate mock data and properly clear optional relationships with null', () => {
    const staffDeptPage = read('src/app/[tenant]/admin/staff/departments/page.tsx');
    assert.doesNotMatch(staffDeptPage, /mockDepts/, 'Staff departments page must use live database data');
    assert.match(staffDeptPage, /getDepartments\(/);

    const academicsDeptPage = read('src/app/[tenant]/admin/academics/departments/page.tsx');
    assert.match(academicsDeptPage, /head_teacher_id:\s*e\.target\.value\s*\|\|\s*null/);
    assert.match(academicsDeptPage, /parent_id:\s*e\.target\.value\s*\|\|\s*null/);
    assert.match(academicsDeptPage, /DepartmentDetailDrawer/);
  });
});
