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
  ExamMarkRecord,
  ExamMarkPayload,
  AssessmentComponentRecord,
  ExamMarkComponentInput,
  ExamMarkComponentRecord,
  ScheduleAssessmentConfig,
  InvigilationRecord,
  ExamCategoryRecord,
  ExamCategoryPayload,
  ExaminationDashboardOverview,
  ExamGradebookRow,
  StudentMeritRankingRow,
  ExaminationAnalyticsData,
  ReportCardSubjectLine,
  CompiledStudentReportCard,
  ReportCardsWorkspaceData,
  TranscriptSubjectEntry,
  StudentTranscriptRecord,
  TranscriptsWorkspaceData,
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
  getInvigilationWorkspace as getInvigilationWorkspaceAction,
  assignInvigilator as assignInvigilatorAction,
  removeInvigilationAssignment as removeInvigilationAssignmentAction,
  getScheduleAssessmentConfig as getScheduleAssessmentConfigAction,
  getExamMarks as getExamMarksAction,
  updateExamMark as updateExamMarkAction,
  createExamMark as createExamMarkAction,
  getExamCategories as getExamCategoriesAction,
  createExamCategory as createExamCategoryAction,
  updateExamCategory as updateExamCategoryAction,
  deleteExamCategory as deleteExamCategoryAction,
  getExaminationDashboardOverview as getExaminationDashboardOverviewAction,
  getExamGradebooks as getExamGradebooksAction,
  getStudentMeritRankings as getStudentMeritRankingsAction,
  getExaminationAnalytics as getExaminationAnalyticsAction,
  getReportCardsWorkspace as getReportCardsWorkspaceAction,
  activateDefaultGradingScheme as activateDefaultGradingSchemeAction,
  getTranscriptsWorkspace as getTranscriptsWorkspaceAction,
  issueStudentTranscript as issueStudentTranscriptAction,
  resolveExamMalpractice as resolveExamMalpracticeAction,
  createExamPublication as createExamPublicationAction,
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

export async function getInvigilationWorkspace(...args: Parameters<typeof getInvigilationWorkspaceAction>) {
  return getInvigilationWorkspaceAction(...args);
}

export async function assignInvigilator(...args: Parameters<typeof assignInvigilatorAction>) {
  return assignInvigilatorAction(...args);
}

export async function removeInvigilationAssignment(
  ...args: Parameters<typeof removeInvigilationAssignmentAction>
) {
  return removeInvigilationAssignmentAction(...args);
}

export async function getScheduleAssessmentConfig(
  ...args: Parameters<typeof getScheduleAssessmentConfigAction>
) {
  return getScheduleAssessmentConfigAction(...args);
}

export async function getExamMarks(...args: Parameters<typeof getExamMarksAction>) {
  return getExamMarksAction(...args);
}

export async function updateExamMark(...args: Parameters<typeof updateExamMarkAction>) {
  return updateExamMarkAction(...args);
}

export async function createExamMark(...args: Parameters<typeof createExamMarkAction>) {
  return createExamMarkAction(...args);
}

export async function getExamCategories(...args: Parameters<typeof getExamCategoriesAction>) {
  return getExamCategoriesAction(...args);
}

export async function createExamCategory(...args: Parameters<typeof createExamCategoryAction>) {
  return createExamCategoryAction(...args);
}

export async function updateExamCategory(...args: Parameters<typeof updateExamCategoryAction>) {
  return updateExamCategoryAction(...args);
}

export async function deleteExamCategory(...args: Parameters<typeof deleteExamCategoryAction>) {
  return deleteExamCategoryAction(...args);
}

export async function getExaminationDashboardOverview(
  ...args: Parameters<typeof getExaminationDashboardOverviewAction>
) {
  return getExaminationDashboardOverviewAction(...args);
}

export async function getExamGradebooks(...args: Parameters<typeof getExamGradebooksAction>) {
  return getExamGradebooksAction(...args);
}

export async function getStudentMeritRankings(...args: Parameters<typeof getStudentMeritRankingsAction>) {
  return getStudentMeritRankingsAction(...args);
}

export async function getExaminationAnalytics(...args: Parameters<typeof getExaminationAnalyticsAction>) {
  return getExaminationAnalyticsAction(...args);
}

export async function getReportCardsWorkspace(...args: Parameters<typeof getReportCardsWorkspaceAction>) {
  return getReportCardsWorkspaceAction(...args);
}

export async function activateDefaultGradingScheme(
  ...args: Parameters<typeof activateDefaultGradingSchemeAction>
) {
  return activateDefaultGradingSchemeAction(...args);
}

export async function getTranscriptsWorkspace(...args: Parameters<typeof getTranscriptsWorkspaceAction>) {
  return getTranscriptsWorkspaceAction(...args);
}

export async function issueStudentTranscript(...args: Parameters<typeof issueStudentTranscriptAction>) {
  return issueStudentTranscriptAction(...args);
}

export async function resolveExamMalpractice(...args: Parameters<typeof resolveExamMalpracticeAction>) {
  return resolveExamMalpracticeAction(...args);
}

export async function createExamPublication(...args: Parameters<typeof createExamPublicationAction>) {
  return createExamPublicationAction(...args);
}
