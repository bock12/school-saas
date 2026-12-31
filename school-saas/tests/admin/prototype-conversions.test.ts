import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

const GUARD_PATTERN = /(requireServerActionAuthorization|authorizeServerAction)\(/;

test('attendance, audit-logs, and admin-dashboard Server Actions invoke canonical authorization before privileged DB access', () => {
  const checkedActionFiles = [
    'src/lib/actions/attendance.ts',
    'src/lib/actions/audit-logs.ts',
    'src/lib/actions/admin-dashboard.ts',
  ];

  for (const relativePath of checkedActionFiles) {
    const source = read(relativePath);
    const fnMatches = [
      ...source.matchAll(
        /export async function\s+([A-Za-z0-9_]+)[\s\S]*?(?=\nexport async function|$)/g,
      ),
    ];

    assert.ok(fnMatches.length > 0, `${relativePath} must export at least one Server Action`);

    for (const match of fnMatches) {
      const fnName = match[1];
      const body = match[0];

      const authMatch = GUARD_PATTERN.exec(body);
      assert.ok(
        authMatch,
        `${relativePath}:${fnName} must invoke authorizeServerAction( or requireServerActionAuthorization(`,
      );

      const failClosedIdx = body.indexOf('if (!auth.ok');
      assert.ok(
        failClosedIdx > authMatch.index,
        `${relativePath}:${fnName} must fail closed on !auth.ok immediately after authorization`,
      );

      const privilegedIndexes = [
        body.indexOf('getPgPool('),
        body.indexOf('createAdminClient('),
      ].filter((idx) => idx >= 0);

      for (const idx of privilegedIndexes) {
        assert.ok(
          idx > failClosedIdx,
          `${relativePath}:${fnName} reaches privileged DB access before fail-closed authorization check`,
        );
      }
    }
  }
});

test('audit-logs and admin-dashboard Server Actions restrict access to admin roles before querying DB', () => {
  const auditSource = read('src/lib/actions/audit-logs.ts');

  assert.match(
    auditSource,
    /const\s+ADMIN_AUDIT_ROLES\s*=\s*new Set\(\[\s*'super_admin'\s*,\s*'org_admin'\s*,\s*'school_admin'\s*\]\)/,
    'audit-logs.ts must define ADMIN_AUDIT_ROLES covering super_admin, org_admin, and school_admin',
  );

  const auditRoleCheckIdx = auditSource.indexOf(
    'if (!ADMIN_AUDIT_ROLES.has(auth.authContext.baseRole))',
  );
  const auditPgPoolIdx = auditSource.indexOf('getPgPool(');

  assert.ok(auditRoleCheckIdx >= 0, 'getAuditLogsWorkspace must enforce ADMIN_AUDIT_ROLES');
  assert.ok(
    auditPgPoolIdx > auditRoleCheckIdx,
    'getAuditLogsWorkspace must enforce ADMIN_AUDIT_ROLES before calling getPgPool(',
  );

  const dashboardSource = read('src/lib/actions/admin-dashboard.ts');
  assert.match(
    dashboardSource,
    /const\s+ADMIN_DASHBOARD_ROLES\s*=\s*new Set\(\[\s*'super_admin'\s*,\s*'org_admin'\s*,\s*'school_admin'\s*\]\)/,
    'admin-dashboard.ts must define ADMIN_DASHBOARD_ROLES covering super_admin, org_admin, and school_admin',
  );

  const dashRoleCheckIdx = dashboardSource.indexOf(
    'if (!ADMIN_DASHBOARD_ROLES.has(auth.authContext.baseRole))',
  );
  const dashPgPoolIdx = dashboardSource.indexOf('getPgPool(');
  assert.ok(dashRoleCheckIdx >= 0, 'admin-dashboard.ts must enforce ADMIN_DASHBOARD_ROLES');
  assert.ok(
    dashPgPoolIdx > dashRoleCheckIdx,
    'admin-dashboard.ts must enforce ADMIN_DASHBOARD_ROLES before calling getPgPool(',
  );
});

test('attendance and audit-logs app/actions shims delegate cleanly with no direct DB access', () => {
  const shims = [
    { file: 'src/app/actions/attendance.ts', target: '@/lib/actions/attendance' },
    { file: 'src/app/actions/audit-logs.ts', target: '@/lib/actions/audit-logs' },
  ];

  for (const { file, target } of shims) {
    const source = read(file);
    assert.ok(source.includes(`from '${target}'`), `${file} must delegate to ${target}`);
    assert.doesNotMatch(
      source,
      /getPgPool\(|createAdminClient\(/,
      `${file} shim must not perform direct privileged DB calls`,
    );
  }
});

test('converted admin pages and dashboard components remove static prototype fixtures and wire live Server Actions', () => {
  const pages = [
    {
      file: 'src/app/[tenant]/admin/page.tsx',
      banned: ['demoKpis', 'Amara Johnson', 'David Okafor', 'Mr. James Mwangi', '${basePath}/fees', 'alert('],
      required: [
        'requireSchoolAdmin',
        'getSchoolAdminDashboardData',
        '${basePath}/bursary',
        '${basePath}/academics/calendar',
        '${basePath}/students/admissions',
      ],
    },
    {
      file: 'src/app/[tenant]/admin/_components/org-dashboard.tsx',
      banned: ['Greenwood Primary School', 'Riverside Academy', 'rounded-full', 'alert('],
      required: ['getOrgAdminDashboardData', '${basePath}/schools', '${basePath}/audit-logs'],
    },
    {
      file: 'src/app/[tenant]/admin/_components/dashboard-charts.tsx',
      banned: ['93% avg', '${basePath}/fees', 'rounded-full', '$${p.value'],
      required: ['${basePath}/bursary', '${basePath}/attendance'],
    },
    {
      file: 'src/app/[tenant]/admin/attendance/page.tsx',
      banned: ['demoStudents', 'alert('],
      required: ['getStudentAttendanceWorkspace', 'saveSectionAttendance'],
    },
    {
      file: 'src/app/[tenant]/admin/hr/page.tsx',
      banned: ['Mr. James Mwangi', 'Ms. Sarah Kamara', 'alert('],
      required: [
        'getHrLeaveRequests',
        'getStaffDashboardExtras',
        'getStaffAppraisalsWorkspace',
        'submitLeaveRequest',
        'createStaffAppraisal',
        'approveLeaveRequest',
        'rejectLeaveRequest',
      ],
    },
    {
      file: 'src/app/[tenant]/admin/welfare/page.tsx',
      banned: ['Kevin Asante', 'Grace Mensah', 'alert('],
      required: [
        'getDisciplineWorkspace',
        'createDisciplineRecord',
        'updateDisciplineCase',
        'addDisciplineFollowUpNote',
      ],
    },
    {
      file: 'src/app/[tenant]/admin/audit-logs/page.tsx',
      banned: ['EVT-9402', '42,940', 'Mrs. Patricia Osei', 'alert('],
      required: ['getAuditLogsWorkspace', 'csvEscapeCell'],
    },
    {
      file: 'src/components/tenant/sidebar.tsx',
      banned: ["badge: '5'", '💬'],
      required: ['pendingApprovalsCount', 'searchableRoutes', 'Filter navigation menus'],
    },
    {
      file: 'src/components/tenant/org-sidebar.tsx',
      banned: ["badge: '3'", '💬'],
      required: ['pendingApprovalsCount'],
    },
    {
      file: 'src/app/[tenant]/admin/communication/page.tsx',
      banned: ['rounded-full', 'animate-pulse'],
      required: ['CommunicationTrendChart', 'getCommunicationDashboardData'],
    },
    {
      file: 'src/app/[tenant]/admin/communication/layout.tsx',
      banned: [],
      required: ['CommunicationNav'],
    },
    {
      file: 'src/app/[tenant]/admin/communication/internal/page.tsx',
      banned: ['💬', 'animate-pulse'],
      required: ['100dvh', '/admin/communication'],
    },
  ];

  for (const spec of pages) {
    const source = read(spec.file);
    for (const marker of spec.banned) {
      assert.ok(
        !source.includes(marker),
        `${spec.file} still contains forbidden prototype marker: ${marker}`,
      );
    }
    for (const fn of spec.required) {
      assert.ok(
        source.includes(fn),
        `${spec.file} must wire live handler/action: ${fn}`,
      );
    }
  }
});
