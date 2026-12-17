/**
 * Job Application Types
 * Generated from migration 050_job_vacancy_system.sql
 */

export type ApplicationStatus =
  | 'submitted'
  | 'under_review'
  | 'shortlisted'
  | 'interviewed'
  | 'offered'
  | 'rejected'
  | 'withdrawn';

export interface JobApplication {
  id: string;
  tenant_id: string;
  vacancy_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string;
  cover_letter: string | null;
  resume_url: string | null;
  portfolio_url: string | null;
  linkedin_url: string | null;
  current_employer: string | null;
  current_position: string | null;
  notice_period: string | null;
  expected_salary: number | null;
  status: ApplicationStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  interview_date: string | null;
  interview_location: string | null;
  interview_notes: string | null;
  offer_details: Record<string, unknown> | null;
  offer_sent_at: string | null;
  offer_accepted_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;

  // Joined relations (optional)
  vacancy?: {
    id: string;
    title: string;
    slug: string;
    type: string;
    tenant_id: string;
    department_id?: string | null;
    location?: string | null;
  } | null;
  reviewer?: {
    id: string;
    full_name?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    email: string | null;
  } | null;
}

export interface JobApplicationListParams {
  tenant_id?: string;
  vacancy_id?: string;
  status?: ApplicationStatus;
  email?: string;
  search?: string;
  limit?: number;
  offset?: number;
  order_by?: 'created_at' | 'status' | 'first_name' | 'last_name';
  order_direction?: 'asc' | 'desc';
}

export interface CreateApplicationInput {
  vacancy_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  cover_letter?: string;
  resume_url?: string;
  portfolio_url?: string;
  linkedin_url?: string;
  current_employer?: string;
  current_position?: string;
  notice_period?: string;
  expected_salary?: number;
  metadata?: Record<string, unknown>;
}

export interface UpdateApplicationInput {
  status?: ApplicationStatus;
  reviewed_by?: string;
  reviewed_at?: string;
  review_notes?: string;
  interview_date?: string | null;
  interview_location?: string | null;
  interview_notes?: string | null;
  offer_details?: Record<string, unknown> | null;
  offer_sent_at?: string | null;
  offer_accepted_at?: string | null;
  metadata?: Record<string, unknown>;
}

export interface ApplicationWithRelations extends JobApplication {
  vacancy: {
    id: string;
    title: string;
    slug: string;
    type: string;
    tenant_id: string;
    department_id: string | null;
  } | null;
  reviewer: {
    id: string;
    full_name?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    email: string | null;
  } | null;
}