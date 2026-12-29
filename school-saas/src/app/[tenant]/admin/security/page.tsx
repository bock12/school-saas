import { createClient } from '@/lib/supabase/server';
import { getCardSecurityWorkspaceAction } from '@/lib/actions/student-id-card';
import { getStaffCardSecurityWorkspaceAction } from '@/lib/actions/staff-id-card';
import { getStaffAttendanceWorkspace, getStaffDirectoryWorkspace } from '@/lib/actions/staff-hcm';
import {
  SecurityDashboardClient,
  type SecurityScope,
  type SecurityTab,
} from './_components/security-dashboard-client';

const VALID_TABS = new Set<SecurityTab>(['overview', 'scanner', 'incidents', 'logs']);
const VALID_SCOPES = new Set<SecurityScope>(['all', 'student', 'staff']);

export default async function SecurityDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ tab?: string; scope?: string }>;
}) {
  const { tenant } = await params;
  const query = await searchParams;

  const initialTab: SecurityTab =
    query.tab && VALID_TABS.has(query.tab as SecurityTab)
      ? (query.tab as SecurityTab)
      : 'overview';
  const initialScope: SecurityScope =
    query.scope && VALID_SCOPES.has(query.scope as SecurityScope)
      ? (query.scope as SecurityScope)
      : 'all';

  const supabase = await createClient();
  const { data: tenantData } = await supabase
    .from('tenants')
    .select('id, name, slug')
    .eq('slug', tenant)
    .single();

  if (!tenantData?.id) {
    return (
      <div className="p-8 text-sm text-[hsl(var(--text-tertiary))]">
        School workspace not found.
      </div>
    );
  }

  const [studentWs, staffWs, staffDirRes, staffAttendanceRes, studentsRes] = await Promise.all([
    getCardSecurityWorkspaceAction(tenant),
    getStaffCardSecurityWorkspaceAction(tenant),
    getStaffDirectoryWorkspace(tenant),
    getStaffAttendanceWorkspace(tenant),
    supabase
      .from('students')
      .select('id, first_name, last_name, admission_number, is_active')
      .eq('tenant_id', tenantData.id)
      .eq('is_active', true)
      .order('first_name', { ascending: true })
      .limit(500),
  ]);

  const studentChoices = (studentsRes.data || []).map((s) => ({
    id: String(s.id),
    fullName: `${String(s.first_name || '').trim()} ${String(s.last_name || '').trim()}`.trim(),
    admissionNumber: String(s.admission_number || '—'),
  }));

  const staffChoices = staffDirRes.success
    ? staffDirRes.data.staff.map((emp) => ({
        id: emp.id,
        source: emp.source,
        fullName: emp.name,
        employeeId: emp.employeeId,
        department: emp.department,
        position: emp.position,
      }))
    : [];

  const attendanceRecords = staffAttendanceRes.success ? staffAttendanceRes.records : [];
  const staffAttendanceSummary = {
    presentOnCampus: attendanceRecords.filter((r) => r.status === 'Present' && !r.checkOut).length,
    checkedInToday: attendanceRecords.filter((r) => Boolean(r.checkIn)).length,
    checkedOutToday: attendanceRecords.filter((r) => Boolean(r.checkOut)).length,
    lateArrivals: attendanceRecords.filter((r) => r.punctuality === 'Late').length,
    totalRoster: attendanceRecords.length,
  };

  return (
    <SecurityDashboardClient
      tenant={tenant}
      schoolName={String(tenantData.name || tenant)}
      initialTab={initialTab}
      initialScope={initialScope}
      initialStudentIncidents={studentWs.incidents}
      initialStudentAccessLogs={studentWs.accessLogs}
      initialStudentStats={studentWs.stats}
      initialStaffIncidents={staffWs.incidents}
      initialStaffAccessLogs={staffWs.accessLogs}
      initialStaffStats={staffWs.stats}
      staffAttendanceSummary={staffAttendanceSummary}
      studentChoices={studentChoices}
      staffChoices={staffChoices}
    />
  );
}
