import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Student Dashboard & All 10 Student Portal Modules', () => {
  test('student route is wired directly to StudentPortalShell and requireStudent without admin redirect stub', () => {
    const page = read('src/app/[tenant]/student/page.tsx');
    assert.match(page, /requireStudent/);
    assert.match(page, /getStudentPortalBundle/);
    assert.match(page, /StudentPortalShell/);
    assert.doesNotMatch(page, /admin\/students\/portal/);

    const layout = read('src/app/[tenant]/student/layout.tsx');
    assert.match(layout, /StudentSidebar/);
    assert.match(layout, /StudentSubrouteFrame/);
    assert.match(layout, /getStudentPortalBundle/);
  });

  test('student-portal server actions enforce authenticated session context and parameterized queries', () => {
    const actions = read('src/lib/actions/student-portal.ts');
    assert.match(actions, /'use server'/);
    assert.match(actions, /resolveStudentSessionContext/);
    assert.match(actions, /supabase\.auth\.getUser/);
    assert.match(actions, /WHERE tenant_id = \$1 AND profile_id = \$2/);
    assert.doesNotMatch(actions, /createAdminClient|SUPABASE_SERVICE_ROLE_KEY/);
  });

  test('StudentSidebar renders Deep Royal Navy + Gold styling, all 10 modules, and preserved graduation route', () => {
    const sidebar = read('src/components/tenant/student-sidebar.tsx');
    assert.match(sidebar, /#0B2253/);
    assert.match(sidebar, /#F5B700/);
    assert.match(sidebar, /\/student\/graduation/);
    for (const tabId of [
      'dashboard',
      'courses',
      'timetable',
      'assignments',
      'grades',
      'attendance',
      'library',
      'fees',
      'messages',
      'profile',
    ]) {
      assert.match(sidebar, new RegExp(`id:\\s*'${tabId}'`));
    }
  });

  test('all 10 student tab modules exist cleanly and avoid unsafe browser calls', () => {
    const tabFiles = [
      'src/components/student/StudentPortalTopbar.tsx',
      'src/components/student/StudentPortalShell.tsx',
      'src/components/student/tabs/DashboardHomeTab.tsx',
      'src/components/student/tabs/CoursesTab.tsx',
      'src/components/student/tabs/TimetableTab.tsx',
      'src/components/student/tabs/AssignmentsExamsTab.tsx',
      'src/components/student/tabs/GradesReportCardsTab.tsx',
      'src/components/student/tabs/AttendanceTab.tsx',
      'src/components/student/tabs/LibraryTab.tsx',
      'src/components/student/tabs/FeesReceiptsTab.tsx',
      'src/components/student/tabs/MessagesAnnouncementsTab.tsx',
      'src/components/student/tabs/StudentProfileTab.tsx',
    ];

    for (const file of tabFiles) {
      const content = read(file);
      assert.doesNotMatch(content, /window\.alert|window\.open|dangerouslySetInnerHTML|Math\.random/);
      assert.doesNotMatch(content, /createAdminClient|SUPABASE_SERVICE_ROLE_KEY/);
    }
  });
});
