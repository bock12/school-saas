'use server';

// Type exports are erased at runtime and must not be exposed as server actions.
export type {
  DepartmentRecord,
  DepartmentPayload,
  DepartmentSubjectCreatePayload,
  DepartmentFilters,
  DepartmentMemberTeacher,
  DepartmentSubjectTeacher,
  DepartmentSubjectItem,
  SubjectClassAssignment,
  DepartmentDetailData,
} from '@/lib/actions/departments';

import {
  getDepartments as getDepartmentsAction,
  getDepartmentById as getDepartmentByIdAction,
  getDepartmentDetail as getDepartmentDetailAction,
  createDepartment as createDepartmentAction,
  updateDepartment as updateDepartmentAction,
  toggleDepartmentStatus as toggleDepartmentStatusAction,
  promoteLegacySubdepartment as promoteLegacySubdepartmentAction,
  assignTeacherToDepartment as assignTeacherToDepartmentAction,
  assignSubjectToDepartment as assignSubjectToDepartmentAction,
  createDepartmentSubject as createDepartmentSubjectAction,
  setSubjectHead as setSubjectHeadAction,
  assignTeacherToSubject as assignTeacherToSubjectAction,
  removeTeacherFromSubject as removeTeacherFromSubjectAction,
  deleteDepartment as deleteDepartmentAction,
  getDepartmentTeachers as getDepartmentTeachersAction,
  getParentDepartments as getParentDepartmentsAction,
} from '@/lib/actions/departments';

// Next.js requires server-action exports to be locally declared async functions.
export async function getDepartments(...args: Parameters<typeof getDepartmentsAction>) {
  return getDepartmentsAction(...args);
}

export async function getDepartmentById(...args: Parameters<typeof getDepartmentByIdAction>) {
  return getDepartmentByIdAction(...args);
}

export async function getDepartmentDetail(...args: Parameters<typeof getDepartmentDetailAction>) {
  return getDepartmentDetailAction(...args);
}

export async function createDepartment(...args: Parameters<typeof createDepartmentAction>) {
  return createDepartmentAction(...args);
}

export async function updateDepartment(...args: Parameters<typeof updateDepartmentAction>) {
  return updateDepartmentAction(...args);
}

export async function toggleDepartmentStatus(...args: Parameters<typeof toggleDepartmentStatusAction>) {
  return toggleDepartmentStatusAction(...args);
}

export async function promoteLegacySubdepartment(...args: Parameters<typeof promoteLegacySubdepartmentAction>) {
  return promoteLegacySubdepartmentAction(...args);
}

export async function assignTeacherToDepartment(...args: Parameters<typeof assignTeacherToDepartmentAction>) {
  return assignTeacherToDepartmentAction(...args);
}

export async function assignSubjectToDepartment(...args: Parameters<typeof assignSubjectToDepartmentAction>) {
  return assignSubjectToDepartmentAction(...args);
}

export async function createDepartmentSubject(...args: Parameters<typeof createDepartmentSubjectAction>) {
  return createDepartmentSubjectAction(...args);
}

export async function setSubjectHead(...args: Parameters<typeof setSubjectHeadAction>) {
  return setSubjectHeadAction(...args);
}

export async function assignTeacherToSubject(...args: Parameters<typeof assignTeacherToSubjectAction>) {
  return assignTeacherToSubjectAction(...args);
}

export async function removeTeacherFromSubject(...args: Parameters<typeof removeTeacherFromSubjectAction>) {
  return removeTeacherFromSubjectAction(...args);
}

export async function deleteDepartment(...args: Parameters<typeof deleteDepartmentAction>) {
  return deleteDepartmentAction(...args);
}

export async function getDepartmentTeachers(...args: Parameters<typeof getDepartmentTeachersAction>) {
  return getDepartmentTeachersAction(...args);
}

export async function getParentDepartments(...args: Parameters<typeof getParentDepartmentsAction>) {
  return getParentDepartmentsAction(...args);
}