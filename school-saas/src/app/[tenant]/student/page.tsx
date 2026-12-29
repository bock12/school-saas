import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { requireStudent } from '@/lib/auth/guards';
import { getStudentPortalBundle } from '@/lib/actions/student-portal';
import { StudentPortalShell } from '@/components/student/StudentPortalShell';

export default async function StudentDashboardPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  await requireStudent(tenant);
  const bundle = await getStudentPortalBundle(tenant);

  if (!bundle) {
    redirect(`/${tenant}/login`);
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950 flex items-center justify-center text-xs text-slate-500 font-medium">
          Loading Student Portal...
        </div>
      }
    >
      <StudentPortalShell bundle={bundle} />
    </Suspense>
  );
}
