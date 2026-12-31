'use server';

import {
  getStudentAttendanceWorkspace as getStudentAttendanceWorkspaceImpl,
  saveSectionAttendance as saveSectionAttendanceImpl,
  type AttendanceAcademicYearOption,
  type AttendanceDailySummaryRow,
  type AttendanceSectionOption,
  type AttendanceStatus,
  type AttendanceStudentRow,
  type SaveSectionAttendanceInput,
  type StudentAttendanceWorkspaceData,
} from '@/lib/actions/attendance';

export type {
  AttendanceAcademicYearOption,
  AttendanceDailySummaryRow,
  AttendanceSectionOption,
  AttendanceStatus,
  AttendanceStudentRow,
  SaveSectionAttendanceInput,
  StudentAttendanceWorkspaceData,
};

export async function getStudentAttendanceWorkspace(
  tenantSlug: string,
  options?: {
    date?: string;
    sectionId?: string;
    academicYearId?: string;
  }
) {
  return getStudentAttendanceWorkspaceImpl(tenantSlug, options);
}

export async function saveSectionAttendance(
  tenantSlug: string,
  payload: SaveSectionAttendanceInput
) {
  return saveSectionAttendanceImpl(tenantSlug, payload);
}
