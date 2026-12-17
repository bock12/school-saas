'use server';

import { addStudent as addStudentAction, updateStudent as updateStudentAction, deleteStudent as deleteStudentAction, toggleStudentActive as toggleStudentActiveAction } from '@/app/actions/students';

export async function addStudent(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const payload = {
    first_name: formData.get('first_name') as string,
    last_name: formData.get('last_name') as string,
    email: formData.get('email') as string ? String(formData.get('email')) : null,
    phone: formData.get('phone') as string ? String(formData.get('phone')) : null,
    gender: formData.get('gender') as string ? String(formData.get('gender')) : null,
    date_of_birth: formData.get('date_of_birth') as string ? String(formData.get('date_of_birth')) : null,
    guardian_name: formData.get('guardian_name') as string ? String(formData.get('guardian_name')) : null,
    guardian_phone: formData.get('guardian_phone') as string ? String(formData.get('guardian_phone')) : null,
    avatar_url: formData.get('avatar_url') as string ? String(formData.get('avatar_url')) : null,
    admission_number: formData.get('admission_number') as string ? String(formData.get('admission_number')) : null,
    address: formData.get('address') as string ? String(formData.get('address')) : null,
    guardian_email: formData.get('guardian_email') as string ? String(formData.get('guardian_email')) : null,
    guardian_relationship: formData.get('guardian_relationship') as string ? String(formData.get('guardian_relationship')) : null,
    blood_group: formData.get('blood_group') as string ? String(formData.get('blood_group')) : null,
    medical_notes: formData.get('medical_notes') as string ? String(formData.get('medical_notes')) : null,
  };
  const sectionId = formData.get('section_id') as string | null;

  return addStudentAction(tenant, payload, sectionId);
}

export async function updateStudent(formData: FormData) {
  const tenant = formData.get('tenant') as string;
  const studentId = formData.get('student_id') as string;
  const payload = {
    first_name: formData.get('first_name') as string,
    last_name: formData.get('last_name') as string,
    email: formData.get('email') as string ? String(formData.get('email')) : null,
    phone: formData.get('phone') as string ? String(formData.get('phone')) : null,
    gender: formData.get('gender') as string ? String(formData.get('gender')) : null,
    date_of_birth: formData.get('date_of_birth') as string ? String(formData.get('date_of_birth')) : null,
    guardian_name: formData.get('guardian_name') as string ? String(formData.get('guardian_name')) : null,
    guardian_phone: formData.get('guardian_phone') as string ? String(formData.get('guardian_phone')) : null,
    avatar_url: formData.get('avatar_url') as string ? String(formData.get('avatar_url')) : null,
    address: formData.get('address') as string ? String(formData.get('address')) : null,
    guardian_email: formData.get('guardian_email') as string ? String(formData.get('guardian_email')) : null,
    guardian_relationship: formData.get('guardian_relationship') as string ? String(formData.get('guardian_relationship')) : null,
    blood_group: formData.get('blood_group') as string ? String(formData.get('blood_group')) : null,
    medical_notes: formData.get('medical_notes') as string ? String(formData.get('medical_notes')) : null,
  };
  const sectionId = formData.get('section_id') as string | null;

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
