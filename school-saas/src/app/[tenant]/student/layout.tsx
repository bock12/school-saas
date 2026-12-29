import { Suspense } from 'react';
import { requireStudent } from '@/lib/auth/guards';
import { getStudentPortalBundle } from '@/lib/actions/student-portal';
import { StudentSidebar } from '@/components/tenant/student-sidebar';
import { SidebarProvider } from '@/components/tenant/sidebar-provider';
import { SidebarLayoutShell } from '@/components/tenant/sidebar-layout-shell';
import { StudentSubrouteFrame } from '@/components/student/StudentSubrouteTopbar';

export default async function StudentDashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const { user, profile, school } = await requireStudent(tenant);
  const bundle = await getStudentPortalBundle(tenant);

  const displayName =
    bundle?.student.fullName ||
    profile.full_name ||
    user.email?.split('@')[0] ||
    'Student';

  const tenantName =
    bundle?.school.name ||
    school.name ||
    tenant.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const unreadMessagesCount = bundle
    ? bundle.chatThreads.reduce((acc, t) => acc + t.unreadCount, 0)
    : 2;

  return (
    <SidebarProvider>
      <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950">
        <Suspense fallback={null}>
          <StudentSidebar
            tenantSlug={tenant}
            tenantName={tenantName}
            schoolLocation={bundle?.school.location || 'Campus Portal'}
            logoUrl={bundle?.school.logoUrl || school.logo_url}
            primaryColor={school.primary_color || '#0B2253'}
            houseName={bundle?.student.houseName || 'Kono House (Red)'}
            houseColor={bundle?.student.houseColor || 'red'}
            academicYear={bundle?.student.academicYear || '2026/2027'}
            coursesCount={bundle?.kpis.enrolledCourses || 6}
            pendingDueCount={bundle?.kpis.pendingAssignments || 3}
            unreadMessagesCount={unreadMessagesCount}
          />
        </Suspense>
        <SidebarLayoutShell>
          <StudentSubrouteFrame
            tenantSlug={tenant}
            tenantName={tenantName}
            userName={displayName}
            userRole={profile.role}
            tenantType={school.type}
          >
            {children}
          </StudentSubrouteFrame>
        </SidebarLayoutShell>
      </div>
    </SidebarProvider>
  );
}
