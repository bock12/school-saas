'use server';

// Type exports are erased at runtime and must not be exposed as server actions.
export type {
  SubjectOfferingRecord,
  TermOfferingRecord,
  OfferingMutationResult,
  TeacherWorkloadRecord,
  AllocationMatrixRow,
} from '@/lib/actions/offerings';

import {
  getSubjectOfferings as getSubjectOfferingsAction,
  createSubjectOffering as createSubjectOfferingAction,
  updateSubjectOffering as updateSubjectOfferingAction,
  deleteSubjectOffering as deleteSubjectOfferingAction,
  getTeacherWorkload as getTeacherWorkloadAction,
  getAllocationMatrix as getAllocationMatrixAction,
  getTeacherQualifications as getTeacherQualificationsAction,
  upsertTeacherQualification as upsertTeacherQualificationAction,
  getUnassignedSubjects as getUnassignedSubjectsAction,
  generateTermOfferingsFromYear as generateTermOfferingsFromYearAction,
  getTermOfferings as getTermOfferingsAction,
  updateTermOffering as updateTermOfferingAction,
  getTeacherTermWorkloadDetailed as getTeacherTermWorkloadDetailedAction,
} from '@/lib/actions/offerings';

// Next.js requires server-action exports to be locally declared async functions.
export async function getSubjectOfferings(...args: Parameters<typeof getSubjectOfferingsAction>) {
  return getSubjectOfferingsAction(...args);
}

export async function createSubjectOffering(...args: Parameters<typeof createSubjectOfferingAction>) {
  return createSubjectOfferingAction(...args);
}

export async function updateSubjectOffering(...args: Parameters<typeof updateSubjectOfferingAction>) {
  return updateSubjectOfferingAction(...args);
}

export async function deleteSubjectOffering(...args: Parameters<typeof deleteSubjectOfferingAction>) {
  return deleteSubjectOfferingAction(...args);
}

export async function getTeacherWorkload(...args: Parameters<typeof getTeacherWorkloadAction>) {
  return getTeacherWorkloadAction(...args);
}

export async function getAllocationMatrix(...args: Parameters<typeof getAllocationMatrixAction>) {
  return getAllocationMatrixAction(...args);
}

export async function getTeacherQualifications(...args: Parameters<typeof getTeacherQualificationsAction>) {
  return getTeacherQualificationsAction(...args);
}

export async function upsertTeacherQualification(...args: Parameters<typeof upsertTeacherQualificationAction>) {
  return upsertTeacherQualificationAction(...args);
}

export async function getUnassignedSubjects(...args: Parameters<typeof getUnassignedSubjectsAction>) {
  return getUnassignedSubjectsAction(...args);
}

export async function generateTermOfferingsFromYear(...args: Parameters<typeof generateTermOfferingsFromYearAction>) {
  return generateTermOfferingsFromYearAction(...args);
}

export async function getTermOfferings(...args: Parameters<typeof getTermOfferingsAction>) {
  return getTermOfferingsAction(...args);
}

export async function updateTermOffering(...args: Parameters<typeof updateTermOfferingAction>) {
  return updateTermOfferingAction(...args);
}

export async function getTeacherTermWorkloadDetailed(...args: Parameters<typeof getTeacherTermWorkloadDetailedAction>) {
  return getTeacherTermWorkloadDetailedAction(...args);
}
