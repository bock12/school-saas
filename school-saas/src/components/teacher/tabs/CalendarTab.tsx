'use client';

import type { TeacherData } from '../TeacherDashboardContent';
import { PortalAcademicCalendar } from '@/components/academics/PortalAcademicCalendar';

export function CalendarTab({ teacher }: { teacher: TeacherData }) {
  return (
    <PortalAcademicCalendar
      tenantSlug={teacher.tenantSlug}
      portalType="teacher"
      title="Academic Calendar"
      subtitle="Live school-wide and faculty events including examination windows, staff meetings, holidays, and academic milestones."
    />
  );
}
