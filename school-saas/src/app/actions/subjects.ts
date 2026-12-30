'use server';

// Type exports are erased at runtime and must not be exposed as server actions.
export type {
  SubjectCategory,
  SubjectTypeVal,
  SelectionRuleType,
  SubjectRecord,
  SubjectPayload,
  CurriculumStreamRecord,
  SubjectFilters,
  SubjectGroupMember,
  SubjectGroupRecord,
  SaveSubjectGroupPayload,
  SubjectSelectionRuleRecord,
  SeedMbsseCatalogPayload,
  SeedMbsseCatalogResult,
} from '@/lib/actions/subjects';

import {
  getSubjects as getSubjectsAction,
  getSubjectById as getSubjectByIdAction,
  createSubject as createSubjectAction,
  updateSubject as updateSubjectAction,
  archiveSubject as archiveSubjectAction,
  restoreSubject as restoreSubjectAction,
  bulkCreateSubjects as bulkCreateSubjectsAction,
  getCurriculumStreams as getCurriculumStreamsAction,
  createCurriculumStream as createCurriculumStreamAction,
  updateCurriculumStream as updateCurriculumStreamAction,
  deleteCurriculumStream as deleteCurriculumStreamAction,
  getStreamSubjectRules as getStreamSubjectRulesAction,
  upsertStreamSubjectRule as upsertStreamSubjectRuleAction,
  deleteStreamSubjectRule as deleteStreamSubjectRuleAction,
  getSubjectGroups as getSubjectGroupsAction,
  saveSubjectGroup as saveSubjectGroupAction,
  deleteSubjectGroup as deleteSubjectGroupAction,
  getSubjectSelectionRules as getSubjectSelectionRulesAction,
  upsertSubjectSelectionRule as upsertSubjectSelectionRuleAction,
  deleteSubjectSelectionRule as deleteSubjectSelectionRuleAction,
  getDepartments as getDepartmentsAction,
  getTenantCurriculumMode as getTenantCurriculumModeAction,
  updateTenantCurriculumMode as updateTenantCurriculumModeAction,
  seedMbsseCatalog as seedMbsseCatalogAction,
} from '@/lib/actions/subjects';

// Next.js requires server-action exports to be locally declared async functions.
export async function getSubjects(...args: Parameters<typeof getSubjectsAction>) {
  return getSubjectsAction(...args);
}

export async function getSubjectById(...args: Parameters<typeof getSubjectByIdAction>) {
  return getSubjectByIdAction(...args);
}

export async function createSubject(...args: Parameters<typeof createSubjectAction>) {
  return createSubjectAction(...args);
}

export async function updateSubject(...args: Parameters<typeof updateSubjectAction>) {
  return updateSubjectAction(...args);
}

export async function archiveSubject(...args: Parameters<typeof archiveSubjectAction>) {
  return archiveSubjectAction(...args);
}

export async function restoreSubject(...args: Parameters<typeof restoreSubjectAction>) {
  return restoreSubjectAction(...args);
}

export async function bulkCreateSubjects(...args: Parameters<typeof bulkCreateSubjectsAction>) {
  return bulkCreateSubjectsAction(...args);
}

export async function getCurriculumStreams(...args: Parameters<typeof getCurriculumStreamsAction>) {
  return getCurriculumStreamsAction(...args);
}

export async function createCurriculumStream(...args: Parameters<typeof createCurriculumStreamAction>) {
  return createCurriculumStreamAction(...args);
}

export async function updateCurriculumStream(...args: Parameters<typeof updateCurriculumStreamAction>) {
  return updateCurriculumStreamAction(...args);
}

export async function deleteCurriculumStream(...args: Parameters<typeof deleteCurriculumStreamAction>) {
  return deleteCurriculumStreamAction(...args);
}

export async function getStreamSubjectRules(...args: Parameters<typeof getStreamSubjectRulesAction>) {
  return getStreamSubjectRulesAction(...args);
}

export async function upsertStreamSubjectRule(...args: Parameters<typeof upsertStreamSubjectRuleAction>) {
  return upsertStreamSubjectRuleAction(...args);
}

export async function deleteStreamSubjectRule(...args: Parameters<typeof deleteStreamSubjectRuleAction>) {
  return deleteStreamSubjectRuleAction(...args);
}

export async function getSubjectGroups(...args: Parameters<typeof getSubjectGroupsAction>) {
  return getSubjectGroupsAction(...args);
}

export async function saveSubjectGroup(...args: Parameters<typeof saveSubjectGroupAction>) {
  return saveSubjectGroupAction(...args);
}

export async function deleteSubjectGroup(...args: Parameters<typeof deleteSubjectGroupAction>) {
  return deleteSubjectGroupAction(...args);
}

export async function getSubjectSelectionRules(...args: Parameters<typeof getSubjectSelectionRulesAction>) {
  return getSubjectSelectionRulesAction(...args);
}

export async function upsertSubjectSelectionRule(...args: Parameters<typeof upsertSubjectSelectionRuleAction>) {
  return upsertSubjectSelectionRuleAction(...args);
}

export async function deleteSubjectSelectionRule(...args: Parameters<typeof deleteSubjectSelectionRuleAction>) {
  return deleteSubjectSelectionRuleAction(...args);
}

export async function getDepartments(...args: Parameters<typeof getDepartmentsAction>) {
  return getDepartmentsAction(...args);
}

export async function getTenantCurriculumMode(...args: Parameters<typeof getTenantCurriculumModeAction>) {
  return getTenantCurriculumModeAction(...args);
}

export async function updateTenantCurriculumMode(...args: Parameters<typeof updateTenantCurriculumModeAction>) {
  return updateTenantCurriculumModeAction(...args);
}

export async function seedMbsseCatalog(...args: Parameters<typeof seedMbsseCatalogAction>) {
  return seedMbsseCatalogAction(...args);
}