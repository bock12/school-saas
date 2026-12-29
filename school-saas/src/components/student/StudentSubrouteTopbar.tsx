'use client';

import { usePathname } from 'next/navigation';
import { TenantTopbar } from '@/components/tenant/topbar';

interface StudentSubrouteFrameProps {
  tenantSlug: string;
  tenantName: string;
  userName: string;
  userRole: string;
  tenantType?: 'school' | 'organization';
  children: React.ReactNode;
}

export function StudentSubrouteFrame({
  tenantSlug,
  tenantName,
  userName,
  userRole,
  tenantType,
  children,
}: StudentSubrouteFrameProps) {
  const pathname = usePathname();
  const isRootStudentRoute =
    pathname === `/${tenantSlug}/student` ||
    pathname === `/${tenantSlug}/student/` ||
    pathname === '/student';

  if (isRootStudentRoute) {
    return <>{children}</>;
  }

  return (
    <>
      <TenantTopbar
        tenantSlug={tenantSlug}
        tenantName={tenantName}
        userName={userName}
        userRole={userRole}
        tenantType={tenantType}
      />
      <main className="p-4 sm:p-6 min-h-[calc(100vh-4rem)]">{children}</main>
    </>
  );
}
