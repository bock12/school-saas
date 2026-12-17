'use server';

// Type exports are erased at runtime and must not be exposed as server actions.
export type {
  DepartmentRecord,
  DepartmentPayload,
  DepartmentFilters,
} from '@/lib/actions/departments';

import {
  getDepartments as getDepartmentsAction,
  getDepartmentById as getDepartmentByIdAction,
  createDepartment as createDepartmentAction,
  updateDepartment as updateDepartmentAction,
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

export async function createDepartment(...args: Parameters<typeof createDepartmentAction>) {
  return createDepartmentAction(...args);
}

export async function updateDepartment(...args: Parameters<typeof updateDepartmentAction>) {
  return updateDepartmentAction(...args);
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