'use server';

export type {
  AcademicHubActivity,
  AcademicHubDepartmentProgress,
  AcademicHubStats,
  ClassSectionItem,
  ClassRecord,
  ClassTeacherOption,
  ClassStreamOption,
  AssessmentComponentInput,
  AssessmentComponentRecord,
  CassComponentMappingInput,
  CassComponentMappingRecord,
  AssessmentScopeOption,
  AssessmentRuleRecord,
  GradingBandInput,
  GradingBandRecord,
  GradingSchemeRecord,
  TimetableSlotDef,
  TimetableTemplateRecord,
  TimetableRuleRecord,
  TimetableEngineSettingsRecord,
  TimetableEntryRecord,
  TimetableRecord,
  TeacherAssignedClassRecord,
} from '@/lib/actions/academics-hub';

import {
  getAcademicHubStats as getAcademicHubStatsAction,
  getClassesRegistry as getClassesRegistryAction,
  saveClassLevel as saveClassLevelAction,
  deleteClassLevel as deleteClassLevelAction,
  addClassSection as addClassSectionAction,
  updateClassSection as updateClassSectionAction,
  deleteClassSection as deleteClassSectionAction,
  syncSectionStreamOfferings as syncSectionStreamOfferingsAction,
  getAssessmentRules as getAssessmentRulesAction,
  saveAssessmentRule as saveAssessmentRuleAction,
  deleteAssessmentRule as deleteAssessmentRuleAction,
  saveCassMappings as saveCassMappingsAction,
  getGradingSchemes as getGradingSchemesAction,
  saveGradingScheme as saveGradingSchemeAction,
  deleteGradingScheme as deleteGradingSchemeAction,
  getTimetableWorkspace as getTimetableWorkspaceAction,
  saveTimetableSettings as saveTimetableSettingsAction,
  saveTimetableTemplate as saveTimetableTemplateAction,
  deleteTimetableTemplate as deleteTimetableTemplateAction,
  saveTimetableRule as saveTimetableRuleAction,
  deleteTimetableRule as deleteTimetableRuleAction,
  saveTimetable as saveTimetableAction,
  deleteTimetable as deleteTimetableAction,
  getTimetableEntries as getTimetableEntriesAction,
  replaceTimetableEntries as replaceTimetableEntriesAction,
  getTeacherAssignedClasses as getTeacherAssignedClassesAction,
} from '@/lib/actions/academics-hub';

export async function getAcademicHubStats(...args: Parameters<typeof getAcademicHubStatsAction>) {
  return getAcademicHubStatsAction(...args);
}
export async function getClassesRegistry(...args: Parameters<typeof getClassesRegistryAction>) {
  return getClassesRegistryAction(...args);
}
export async function saveClassLevel(...args: Parameters<typeof saveClassLevelAction>) {
  return saveClassLevelAction(...args);
}
export async function deleteClassLevel(...args: Parameters<typeof deleteClassLevelAction>) {
  return deleteClassLevelAction(...args);
}
export async function addClassSection(...args: Parameters<typeof addClassSectionAction>) {
  return addClassSectionAction(...args);
}
export async function updateClassSection(...args: Parameters<typeof updateClassSectionAction>) {
  return updateClassSectionAction(...args);
}
export async function deleteClassSection(...args: Parameters<typeof deleteClassSectionAction>) {
  return deleteClassSectionAction(...args);
}
export async function syncSectionStreamOfferings(...args: Parameters<typeof syncSectionStreamOfferingsAction>) {
  return syncSectionStreamOfferingsAction(...args);
}
export async function getAssessmentRules(...args: Parameters<typeof getAssessmentRulesAction>) {
  return getAssessmentRulesAction(...args);
}
export async function saveAssessmentRule(...args: Parameters<typeof saveAssessmentRuleAction>) {
  return saveAssessmentRuleAction(...args);
}
export async function deleteAssessmentRule(...args: Parameters<typeof deleteAssessmentRuleAction>) {
  return deleteAssessmentRuleAction(...args);
}
export async function saveCassMappings(...args: Parameters<typeof saveCassMappingsAction>) {
  return saveCassMappingsAction(...args);
}
export async function getGradingSchemes(...args: Parameters<typeof getGradingSchemesAction>) {
  return getGradingSchemesAction(...args);
}
export async function saveGradingScheme(...args: Parameters<typeof saveGradingSchemeAction>) {
  return saveGradingSchemeAction(...args);
}
export async function deleteGradingScheme(...args: Parameters<typeof deleteGradingSchemeAction>) {
  return deleteGradingSchemeAction(...args);
}
export async function getTimetableWorkspace(...args: Parameters<typeof getTimetableWorkspaceAction>) {
  return getTimetableWorkspaceAction(...args);
}
export async function saveTimetableSettings(...args: Parameters<typeof saveTimetableSettingsAction>) {
  return saveTimetableSettingsAction(...args);
}
export async function saveTimetableTemplate(...args: Parameters<typeof saveTimetableTemplateAction>) {
  return saveTimetableTemplateAction(...args);
}
export async function deleteTimetableTemplate(...args: Parameters<typeof deleteTimetableTemplateAction>) {
  return deleteTimetableTemplateAction(...args);
}
export async function saveTimetableRule(...args: Parameters<typeof saveTimetableRuleAction>) {
  return saveTimetableRuleAction(...args);
}
export async function deleteTimetableRule(...args: Parameters<typeof deleteTimetableRuleAction>) {
  return deleteTimetableRuleAction(...args);
}
export async function saveTimetable(...args: Parameters<typeof saveTimetableAction>) {
  return saveTimetableAction(...args);
}
export async function deleteTimetable(...args: Parameters<typeof deleteTimetableAction>) {
  return deleteTimetableAction(...args);
}
export async function getTimetableEntries(...args: Parameters<typeof getTimetableEntriesAction>) {
  return getTimetableEntriesAction(...args);
}
export async function replaceTimetableEntries(...args: Parameters<typeof replaceTimetableEntriesAction>) {
  return replaceTimetableEntriesAction(...args);
}
export async function getTeacherAssignedClasses(...args: Parameters<typeof getTeacherAssignedClassesAction>) {
  return getTeacherAssignedClassesAction(...args);
}
