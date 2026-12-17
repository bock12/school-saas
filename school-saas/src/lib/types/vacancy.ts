/**
 * Job Vacancy System Types
 * Generated from migration 050_job_vacancy_system.sql
 */

export type VacancyStatus = 'draft' | 'published' | 'closed' | 'filled' | 'cancelled';
export type VacancyType = 'teaching' | 'non_teaching' | 'leadership' | 'support';
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'internship';
export type SalaryPeriod = 'monthly' | 'annually' | 'hourly';

export interface JobVacancy {
  id: string;
  tenant_id: string;
  title: string;
  slug: string;
  type: VacancyType;
  department_id: string | null;
  description: string;
  requirements: string | null;
  responsibilities: string | null;
  qualifications: string | null;
  experience_required: string | null;
  salary_range_min: number | null;
  salary_range_max: number | null;
  salary_period: SalaryPeriod | null;
  employment_type: EmploymentType | null;
  location: string | null;
  position: string | null;
  is_remote: boolean;
  application_deadline: string | null; // ISO date string
  max_applications: number | null;
  status: VacancyStatus;
  featured: boolean;
  show_on_landing: boolean;
  show_on_school_page: boolean;
  meta_title: string | null;
  meta_description: string | null;
  published_at: string | null;
  published_by: string | null;
  closed_at: string | null;
  closed_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;

  // Joined relations (optional)
  department?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  tenant?: {
    id: string;
    name: string;
    slug: string;
    logo_url: string | null;
  } | null;
  application_count?: number;
  _count?: {
    applications: number;
  };
}

export interface JobVacancyListParams {
  tenant_id?: string;
  status?: VacancyStatus;
  type?: VacancyType;
  featured?: boolean;
  show_on_landing?: boolean;
  show_on_school_page?: boolean;
  department_id?: string;
  search?: string;
  limit?: number;
  offset?: number;
  order_by?: 'published_at' | 'created_at' | 'application_deadline' | 'title';
  order_direction?: 'asc' | 'desc';
}

export interface CreateVacancyInput {
  title: string;
  type: VacancyType;
  department_id?: string;
  description: string;
  requirements?: string;
  responsibilities?: string;
  qualifications?: string;
  experience_required?: string;
  salary_range_min?: number;
  salary_range_max?: number;
  salary_period?: SalaryPeriod;
  employment_type?: EmploymentType;
  location?: string;
  is_remote?: boolean;
  application_deadline?: string; // ISO date string
  max_applications?: number;
  featured?: boolean;
  show_on_landing?: boolean;
  show_on_school_page?: boolean;
  meta_title?: string;
  meta_description?: string;
}

export interface UpdateVacancyInput extends Partial<CreateVacancyInput> {
  status?: VacancyStatus;
  published_at?: string | null;
  published_by?: string | null;
  closed_at?: string | null;
  closed_by?: string | null;
}

export interface VacancyWithRelations extends JobVacancy {
  department: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  tenant: {
    id: string;
    name: string;
    slug: string;
    logo_url: string | null;
  } | null;
  _count?: {
    applications: number;
  };
}
