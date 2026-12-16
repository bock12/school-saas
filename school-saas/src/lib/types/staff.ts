/**
 * Staff/HCM System Types
 * Based on school_modules.sql and staff_attendance.sql migrations
 */

export type StaffStatus = 'active' | 'inactive' | 'on_leave' | 'terminated';
export type StaffType = 'teacher' | 'support' | 'admin' | 'leadership';
export type AttendanceStatus = 'present' | 'absent' | 'on_leave' | 'late' | 'excused';
export type LeaveType = 'annual' | 'sick' | 'maternity' | 'paternity' | 'bereavement' | 'unpaid' | 'other';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type ContractStatus = 'active' | 'expired' | 'pending_renewal' | 'terminated';

export interface Teacher {
  id: string;
  tenant_id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  position_id: string | null;
  department_id: string | null;
  employment_type: 'full_time' | 'part_time' | 'contract' | 'temp';
  hire_date: string | null;
  termination_date: string | null;
  salary_amount: number | null;
  salary_grade: string | null;
  is_active: boolean;
  status: StaffStatus;
  created_at: string;
  updated_at: string;
}

export interface TeacherWithDepartment extends Teacher {
  department?: Department | null;
  position?: Position | null;
}

export interface Department {
  id: string;
  tenant_id: string;
  name: string;
  code: string;
  head_teacher_id: string | null;
  parent_id: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Position {
  id: string;
  tenant_id: string;
  title: string;
  department_id: string | null;
  grade_level: string | null;
  responsibilities: string | null;
  min_salary: number | null;
  max_salary: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffAttendance {
  id: string;
  tenant_id: string;
  staff_id: string;
  date: string; // ISO date string
  check_in_time: string | null;
  check_out_time: string | null;
  status: AttendanceStatus;
  shift_start: string | null;
  shift_end: string | null;
  recorded_by: string | null;
  created_at: string;
}

export interface EmploymentContract {
  id: string;
  tenant_id: string;
  staff_id: string;
  contract_type: ContractStatus;
  start_date: string;
  end_date: string;
  salary_amount: number;
  notice_period_days: number;
  renewal_reminder_days: number;
  terms: string | null;
  signed_by_staff: boolean | null;
  signed_by_admin: boolean | null;
  signed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveRequest {
  id: string;
  tenant_id: string;
  staff_id: string;
  leave_type: LeaveType;
  status: LeaveStatus;
  start_date: string;
  end_date: string;
  days_requested: number;
  days_used: number;
  reason: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface StaffDashboardStats {
  totalTeachers: number;
  activeTeachers: number;
  departmentBreakdown: Array<{
    name: string;
    count: number;
    pct: string;
    chair: string | null;
    color: string;
  }>;
  vacancyCount: number;
  pendingApplications: number;
}

export interface PendingLeaveRequest {
  id: string;
  name: string;
  role: string;
  dept: string;
  type: string;
  dates: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface ExpiringContract {
  id: string;
  name: string;
  role: string;
  dept: string;
  expiry: string;
  daysLeft: number;
}

export interface DailyAttendanceStats {
  totalStaff: number;
  present: number;
  absent: number;
  onLeave: number;
  late: number;
  overallRate: number;
}

export interface HCMSchoolModule {
  title: string;
  count: string;
  desc: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  badge: string;
  badgeColor: string;
}

// HCM Header Props
export interface HCMHeaderProps {
  title?: string;
  subtitle?: string;
  badge?: string;
  actionButton?: React.ReactNode;
}
