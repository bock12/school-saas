import 'server-only';

export interface CalendarEventReferenceLookup {
  findAcademicYear(id: string, tenantId: string): Promise<{ id: string } | null>;
  findTerm(id: string, tenantId: string): Promise<{ id: string; academic_year_id: string | null } | null>;
}

/** Validates optional calendar foreign keys against the authorized tenant and their relationship. */
export async function assertCalendarEventReferences(lookup: CalendarEventReferenceLookup, tenantId: string, academicYearId: string | null, termId: string | null): Promise<void> {
  if (academicYearId) {
    const year = await lookup.findAcademicYear(academicYearId, tenantId);
    if (!year) throw new Error('Academic year does not belong to the authorized school.');
  }
  if (termId) {
    const term = await lookup.findTerm(termId, tenantId);
    if (!term) throw new Error('Term does not belong to the authorized school.');
    if (academicYearId && term.academic_year_id !== academicYearId) throw new Error('Selected term does not belong to the selected academic year.');
  }
}