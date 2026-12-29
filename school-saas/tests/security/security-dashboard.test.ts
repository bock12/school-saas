import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Security Dashboard route unifies student + staff gate checks, check-in status, missing IDs, and access logs', () => {
  const pageSrc = readRepoFile('src/app/[tenant]/admin/security/page.tsx');
  assert.ok(pageSrc.includes('getCardSecurityWorkspaceAction'));
  assert.ok(pageSrc.includes('getStaffCardSecurityWorkspaceAction'));
  assert.ok(pageSrc.includes('getStaffAttendanceWorkspace'));
  assert.ok(pageSrc.includes('SecurityDashboardClient'));

  const clientSrc = readRepoFile('src/app/[tenant]/admin/security/_components/security-dashboard-client.tsx');
  for (const symbol of [
    'scanStudentIdForFacilityAccessAction',
    'scanStaffIdForFacilityAccessAction',
    'reportMissingStudentIdCardAction',
    'reportMissingStaffIdCardAction',
    'resolveIdCardIncidentAction',
    'resolveStaffIdCardIncidentAction',
    'issueStudentIdCardAction',
    'issueStaffIdCardAction',
    'FACILITY_CHECKPOINT_NAMES',
    'Launch Check-In Kiosk',
  ]) {
    assert.ok(clientSrc.includes(symbol), `SecurityDashboardClient must wire ${symbol}`);
  }
});

test('Security Check-In Kiosk hosts staff clock-in/out, 4-digit PIN, and gate ID verification', () => {
  const kioskSrc = readRepoFile('src/app/[tenant]/admin/security/checkin/page.tsx');
  assert.ok(kioskSrc.includes('getStaffAttendanceWorkspace'));
  assert.ok(kioskSrc.includes('recordStaffAttendanceEvent'));
  assert.ok(kioskSrc.includes('scanStudentIdForFacilityAccessAction'));
  assert.ok(kioskSrc.includes('scanStaffIdForFacilityAccessAction'));
  assert.ok(kioskSrc.includes('/admin/security'));
});

test('Tenant sidebar exposes Campus Security section and removes card-security from Students', () => {
  const sidebarSrc = readRepoFile('src/components/tenant/sidebar.tsx');
  assert.ok(sidebarSrc.includes("label: 'Campus Security'"));
  assert.ok(sidebarSrc.includes('${basePath}/security'));
  assert.ok(sidebarSrc.includes('${basePath}/security/checkin'));
  assert.ok(sidebarSrc.includes('${basePath}/security?tab=scanner'));
  assert.ok(sidebarSrc.includes('${basePath}/security?tab=incidents'));
  assert.ok(sidebarSrc.includes('${basePath}/security?tab=logs'));
  assert.ok(!sidebarSrc.includes('${basePath}/students/card-security'), 'Legacy student card-security link should be removed from Students submenu');
});

test('Legacy check-in and card-security entry points redirect or delegate to Security Dashboard', () => {
  const legacyCardSecurity = readRepoFile('src/app/[tenant]/admin/students/card-security/page.tsx');
  assert.match(legacyCardSecurity, /redirect\(`\/\$\{tenant\}\/admin\/security\?scope=student&tab=incidents`\)/);

  const legacyKiosk = readRepoFile('src/app/[tenant]/admin/staff/attendance/kiosk/page.tsx');
  assert.match(legacyKiosk, /redirect\(`\/\$\{tenant\}\/admin\/security\/checkin`\)/);

  const staffAttendancePage = readRepoFile('src/app/[tenant]/admin/staff/attendance/page.tsx');
  assert.ok(staffAttendancePage.includes('/admin/security/checkin'));
  assert.ok(!staffAttendancePage.includes('/admin/staff/attendance/kiosk'));

  const staffIdCardsClient = readRepoFile('src/app/[tenant]/admin/staff/id-cards/_components/staff-id-cards-client.tsx');
  assert.ok(staffIdCardsClient.includes('/admin/security?scope=staff&tab=scanner'));
  assert.ok(!staffIdCardsClient.includes('scanStaffIdForFacilityAccessAction'), 'Gate scanning must live in Security Dashboard, not Staff ID Cards');
  assert.ok(!staffIdCardsClient.includes('reportMissingStaffIdCardAction'), 'Missing ID reporting must live in Security Dashboard, not Staff ID Cards');
});
