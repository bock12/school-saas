'use server';

import {
  addStudent as addStudentAction,
  updateStudent as updateStudentAction,
  deleteStudent as deleteStudentAction,
  toggleStudentActive as toggleStudentActiveAction,
  getStudents as getStudentsAction,
  getStudentById as getStudentByIdAction,
  generateStudentPortalCredentials as generateStudentPortalCredentialsAction,
} from '@/lib/actions/students';

export type { StudentRecord, StudentPayload, StudentFilters } from '@/lib/actions/students';

export async function addStudent(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const payload = {
    first_name: formData.get('first_name') as string,
    last_name: formData.get('last_name') as string,
    email: formData.get('email') as string || null,
    phone: formData.get('phone') as string || null,
    gender: formData.get('gender') as string || null,
    date_of_birth: formData.get('date_of_birth') as string || null,
    guardian_name: formData.get('guardian_name') as string || null,
    guardian_phone: formData.get('guardian_phone') as string || null,
    guardian_email: formData.get('guardian_email') as string || null,
    guardian_relationship: formData.get('guardian_relationship') as string || null,
    avatar_url: formData.get('avatar_url') as string || null,
    admission_number: formData.get('admission_number') as string || null,
    address: formData.get('address') as string || null,
    blood_group: formData.get('blood_group') as string || null,
    medical_notes: formData.get('medical_notes') as string || null,
    generate_credentials:
      formData.get('generate_credentials') === 'true' ||
      formData.get('generate_credentials') === 'on',
  };
  const sectionId = (formData.get('section_id') as string) || null;

  return addStudentAction(tenant, payload, sectionId);
}

export async function updateStudent(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const studentId = formData.get('student_id') as string;
  const payload = {
    first_name: formData.get('first_name') as string,
    last_name: formData.get('last_name') as string,
    email: formData.get('email') as string || null,
    phone: formData.get('phone') as string || null,
    gender: formData.get('gender') as string || null,
    date_of_birth: formData.get('date_of_birth') as string || null,
    guardian_name: formData.get('guardian_name') as string || null,
    guardian_phone: formData.get('guardian_phone') as string || null,
    avatar_url: formData.get('avatar_url') as string || null,
    address: formData.get('address') as string || null,
    guardian_email: formData.get('guardian_email') as string || null,
    guardian_relationship: formData.get('guardian_relationship') as string || null,
    blood_group: formData.get('blood_group') as string || null,
    medical_notes: formData.get('medical_notes') as string || null,
  };
  const sectionId = (formData.get('section_id') as string) || null;

  return updateStudentAction(tenant, studentId, payload, sectionId);
}

export async function deleteStudent(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const studentId = formData.get('student_id') as string;

  return deleteStudentAction(tenant, studentId);
}

export async function toggleStudentActive(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const studentId = formData.get('student_id') as string;
  const isActive = formData.get('is_active') === 'true';

  return toggleStudentActiveAction(tenant, studentId, isActive);
}

export async function getStudents(...args: Parameters<typeof getStudentsAction>) {
  return getStudentsAction(...args);
}

export async function getStudentById(...args: Parameters<typeof getStudentByIdAction>) {
  return getStudentByIdAction(...args);
}

export async function generateStudentPortalCredentials(
  ...args: Parameters<typeof generateStudentPortalCredentialsAction>
) {
  return generateStudentPortalCredentialsAction(...args);
}
