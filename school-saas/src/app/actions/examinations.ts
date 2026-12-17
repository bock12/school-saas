'use server';

// Type exports are erased at runtime and must not be exposed as server actions.
export type {
  ExamSessionRecord,
  ExamScheduleRecord,
  ExamApprovalRecord,
  ExamMalpracticeRecord,
  ExamAppealRecord,
  ExamSessionPayload,
  ExamSchedulePayload,
  ExamPublishRecord,
  InvigilationRecord,
} from '@/lib/actions/examinations';

import {
  getExamSessions as getExamSessionsAction,
  createExamSession as createExamSessionAction,
  updateExamSession as updateExamSessionAction,
  deleteExamSession as deleteExamSessionAction,
  getExamSchedules as getExamSchedulesAction,
  createExamSchedule as createExamScheduleAction,
  updateExamSchedule as updateExamScheduleAction,
  deleteExamSchedule as deleteExamScheduleAction,
  getExamApprovals as getExamApprovalsAction,
  approveExamResult as approveExamResultAction,
  getExamMalpractices as getExamMalpracticesAction,
  getExamAppeals as getExamAppealsAction,
  getExamPublications as getExamPublicationsAction,
  toggleExamPublication as toggleExamPublicationAction,
  getInvigilationAssignments as getInvigilationAssignmentsAction,
  assignInvigilator as assignInvigilatorAction,
} from '@/lib/actions/examinations';

// Next.js requires server-action exports to be locally declared async functions.
export async function getExamSessions(...args: Parameters<typeof getExamSessionsAction>) {
  return getExamSessionsAction(...args);
}

export async function createExamSession(...args: Parameters<typeof createExamSessionAction>) {
  return createExamSessionAction(...args);
}

export async function updateExamSession(...args: Parameters<typeof updateExamSessionAction>) {
  return updateExamSessionAction(...args);
}

export async function deleteExamSession(...args: Parameters<typeof deleteExamSessionAction>) {
  return deleteExamSessionAction(...args);
}

export async function getExamSchedules(...args: Parameters<typeof getExamSchedulesAction>) {
  return getExamSchedulesAction(...args);
}

export async function createExamSchedule(...args: Parameters<typeof createExamScheduleAction>) {
  return createExamScheduleAction(...args);
}

export async function updateExamSchedule(...args: Parameters<typeof updateExamScheduleAction>) {
  return updateExamScheduleAction(...args);
}

export async function deleteExamSchedule(...args: Parameters<typeof deleteExamScheduleAction>) {
  return deleteExamScheduleAction(...args);
}

export async function getExamApprovals(...args: Parameters<typeof getExamApprovalsAction>) {
  return getExamApprovalsAction(...args);
}

export async function approveExamResult(...args: Parameters<typeof approveExamResultAction>) {
  return approveExamResultAction(...args);
}

export async function getExamMalpractices(...args: Parameters<typeof getExamMalpracticesAction>) {
  return getExamMalpracticesAction(...args);
}

export async function getExamAppeals(...args: Parameters<typeof getExamAppealsAction>) {
  return getExamAppealsAction(...args);
}

export async function getExamPublications(...args: Parameters<typeof getExamPublicationsAction>) {
  return getExamPublicationsAction(...args);
}

export async function toggleExamPublication(...args: Parameters<typeof toggleExamPublicationAction>) {
  return toggleExamPublicationAction(...args);
}

export async function getInvigilationAssignments(...args: Parameters<typeof getInvigilationAssignmentsAction>) {
  return getInvigilationAssignmentsAction(...args);
}

export async function assignInvigilator(...args: Parameters<typeof assignInvigilatorAction>) {
  return assignInvigilatorAction(...args);
}
