'use client';

import type { OfficerData } from '../ExamOfficeDashboardContent';
import { PortalAcademicCalendar } from '@/components/academics/PortalAcademicCalendar';

export function CalendarTab({ officer }: { officer: OfficerData }) {
  return (
    <PortalAcademicCalendar
      tenantSlug={officer.tenantSlug}
      portalType="exam_office"
      defaultCategory="Examinations"
      title="Examination Calendar"
      subtitle="Live examination windows, academic milestones, and institutional deadlines."
    />
  );
}
