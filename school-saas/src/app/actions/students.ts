'use server';

import {
  getStudents as getStudentsAction,
  getStudentById as getStudentByIdAction,
  addStudent as addStudentAction,
  updateStudent as updateStudentAction,
  deleteStudent as deleteStudentAction,
  toggleStudentActive as toggleStudentActiveAction,
  generateStudentPortalCredentials as generateStudentPortalCredentialsAction,
} from '@/lib/actions/students';

export type {
  StudentRecord,
  StudentPayload,
  StudentFilters,
} from '@/lib/actions/students';

export async function getStudents(...args: Parameters<typeof getStudentsAction>) {
  return getStudentsAction(...args);
}

export async function getStudentById(...args: Parameters<typeof getStudentByIdAction>) {
  return getStudentByIdAction(...args);
}

export async function addStudent(...args: Parameters<typeof addStudentAction>) {
  return addStudentAction(...args);
}

export async function updateStudent(...args: Parameters<typeof updateStudentAction>) {
  return updateStudentAction(...args);
}

export async function deleteStudent(...args: Parameters<typeof deleteStudentAction>) {
  return deleteStudentAction(...args);
}

export async function toggleStudentActive(...args: Parameters<typeof toggleStudentActiveAction>) {
  return toggleStudentActiveAction(...args);
}

export async function generateStudentPortalCredentials(
  ...args: Parameters<typeof generateStudentPortalCredentialsAction>
) {
  return generateStudentPortalCredentialsAction(...args);
}