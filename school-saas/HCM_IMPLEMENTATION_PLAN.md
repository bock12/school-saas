# HCM Backend Integration & Job Vacancy System - Implementation Plan

## Executive Summary

This plan covers:
1. **Database Schema Audit** - Complete (documented below)
2. **Job Vacancy Advertising System** - New feature for public job postings
3. **Staff Dashboard Server Component Conversion** - Replace mock data with real Supabase queries
4. **Full HCM Backend Integration** - All 7 staff module pages

---

## 1. Database Schema Audit - Staff-Related Tables

### Existing Tables (Verified)

| Table | Migration | Purpose | Key Columns |
|-------|-----------|---------|-------------|
| `profiles` | 001, 010 | User profiles with staff fields | `id`, `tenant_id`, `role`, `staff_id`, `employee_number`, `department_id`, `position`, `employment_type`, `hire_date`, `salary_grade`, `bank_details`, `emergency_contact`, `metadata` |
| `teachers` | 002 | Teacher-specific data | `id`, `tenant_id`, `profile_id`, `employee_id`, `qualification`, `specialization`, `years_experience`, `teacher_status`, `subject_ids` |
| `departments` | 002 | School departments | `id`, `tenant_id`, `name`, `code`, `description`, `head_id`, `is_active` |
| `staff_attendance` | 039 | Staff attendance records | `id`, `tenant_id`, `staff_id`, `date`, `status`, `check_in`, `check_out`, `notes`, `recorded_by` |
| `school_staff_assignments` | 047 | RBAC staff-role assignments | `id`, `tenant_id`, `staff_id`, `role_id`, `assigned_by`, `assigned_at`, `expires_at` |
| `permissions_catalog` | 047 | Permission definitions | `id`, `code`, `name`, `description`, `category`, `is_system` |
| `subject_offerings` | 041 | Teacher-subject-section assignments | `id`, `tenant_id`, `academic_year_id`, `subject_id`, `section_id`, `teacher_id`, `assistant_teacher_id`, `periods_per_week`, `status` |

### Missing Tables (Need Creation)

| Table | Purpose | Priority |
|-------|---------|----------|
| `job_vacancies` | Public job postings for teachers/staff | **HIGH** - New feature |
| `job_applications` | Candidate applications to vacancies | **HIGH** - New feature |
| `leave_requests` | Staff leave management | MEDIUM |
| `payroll_records` | Payroll processing | MEDIUM |
| `staff_contracts` | Employment contracts | LOW |
| `staff_documents` | Document management | LOW |
| `performance_reviews` | Performance management | LOW |
| `staff_training` | Training & development | LOW |

---

## 2. Job Vacancy Advertising System - Implementation

### 2.1 Database Migration (New File: `050_job_vacancy_system.sql`)

```sql
-- Enums
CREATE TYPE vacancy_status AS ENUM ('draft', 'published', 'closed', 'filled', 'cancelled');
CREATE TYPE vacancy_type AS ENUM ('teaching', 'non_teaching', 'leadership', 'support');
CREATE TYPE application_status AS ENUM ('submitted', 'under_review', 'shortlisted', 'interviewed', 'offered', 'rejected', 'withdrawn');

-- job_vacancies table
CREATE TABLE public.job_vacancies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  type vacancy_type NOT NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  requirements TEXT,
  responsibilities TEXT,
  qualifications TEXT,
  experience_required TEXT,
  salary_range_min NUMERIC(12,2),
  salary_range_max NUMERIC(12,2),
  salary_period TEXT, -- 'monthly', 'annually', 'hourly'
  employment_type TEXT, -- 'full_time', 'part_time', 'contract', 'internship'
  location TEXT,
  is_remote BOOLEAN DEFAULT false,
  application_deadline DATE,
  max_applications INTEGER,
  status vacancy_status DEFAULT 'draft',
  featured BOOLEAN DEFAULT false, -- Show on landing page
  show_on_landing BOOLEAN DEFAULT true, -- Show on system landing page
  show_on_school_page BOOLEAN DEFAULT true, -- Show on school's public page
  meta_title TEXT,
  meta_description TEXT,
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, slug)
);

-- job_applications table
CREATE TABLE public.job_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  vacancy_id UUID NOT NULL REFERENCES public.job_vacancies(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  city TEXT,
  country TEXT DEFAULT 'Sierra Leone',
  cover_letter TEXT,
  resume_url TEXT,
  portfolio_url TEXT,
  linkedin_url TEXT,
  current_employer TEXT,
  current_position TEXT,
  notice_period TEXT,
  expected_salary NUMERIC(12,2),
  status application_status DEFAULT 'submitted',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  interview_date TIMESTAMPTZ,
  interview_location TEXT,
  interview_notes TEXT,
  offer_details JSONB,
  offer_sent_at TIMESTAMPTZ,
  offer_accepted_at TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (vacancy_id, email)
);

-- Indexes
CREATE INDEX idx_job_vacancies_tenant ON public.job_vacancies(tenant_id);
CREATE INDEX idx_job_vacancies_status ON public.job_vacancies(status);
CREATE INDEX idx_job_vacancies_featured ON public.job_vacancies(featured) WHERE featured = true;
CREATE INDEX idx_job_vacancies_deadline ON public.job_vacancies(application_deadline);
CREATE INDEX idx_job_vacancies_type ON public.job_vacancies(type);
CREATE INDEX idx_job_applications_tenant ON public.job_applications(tenant_id);
CREATE INDEX idx_job_applications_vacancy ON public.job_applications(vacancy_id);
CREATE INDEX idx_job_applications_status ON public.job_applications(status);
CREATE INDEX idx_job_applications_email ON public.job_applications(email);

-- RLS Policies
ALTER TABLE public.job_vacancies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_applications ENABLE ROW LEVEL SECURITY;

-- Public read access for published vacancies (landing page, school page)
CREATE POLICY "Public read published vacancies" ON public.job_vacancies
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND (show_on_landing = true OR show_on_school_page = true));

-- Tenant users can view their vacancies
CREATE POLICY "Tenant users view vacancies" ON public.job_vacancies
  FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id());

-- School admins manage vacancies
CREATE POLICY "School admins manage vacancies" ON public.job_vacancies
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND public.is_school_admin());

-- Public can apply (insert applications)
CREATE POLICY "Public submit applications" ON public.job_applications
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.job_vacancies v
      WHERE v.id = vacancy_id AND v.status = 'published'
    )
  );

-- Applicants can view their own applications
CREATE POLICY "Applicants view own applications" ON public.job_applications
  FOR SELECT TO anon, authenticated
  USING (email = auth.jwt()->>'email' OR auth.uid() = reviewed_by);

-- Tenant users view applications for their vacancies
CREATE POLICY "Tenant users view applications" ON public.job_applications
  FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id());

-- School admins manage applications
CREATE POLICY "School admins manage applications" ON public.job_applications
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id() AND public.is_school_admin());

-- Updated_at triggers
CREATE TRIGGER set_updated_at_job_vacancies
  BEFORE UPDATE ON public.job_vacancies
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER set_updated_at_job_applications
  BEFORE UPDATE ON public.job_applications
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
```

### 2.2 Frontend Components

| Component | Path | Type | Purpose |
|-----------|------|------|---------|
| `VacancyCard` | `src/components/vacancy/vacancy-card.tsx` | Client | Reusable vacancy display card |
| `VacancyCarousel` | `src/components/vacancy/vacancy-carousel.tsx` | Client | Auto-sliding carousel for landing page |
| `SchoolVacancyList` | `src/components/vacancy/school-vacancy-list.tsx` | Client | List view for school public page |
| `VacancyDetail` | `src/app/(platform)/jobs/[slug]/page.tsx` | Server | Public vacancy detail page |
| `ApplyForm` | `src/app/(platform)/jobs/[slug]/apply/page.tsx` | Client | Application form |
| `AdminVacancyList` | `src/app/[tenant]/admin/staff/recruitment/_components/vacancy-list.tsx` | Client | Admin management interface |
| `AdminVacancyForm` | `src/app/[tenant]/admin/staff/recruitment/_components/vacancy-form.tsx` | Client | Create/edit vacancy form |

### 2.3 API Routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/public/vacancies` | GET | List published vacancies (landing page) |
| `/api/public/vacancies/[slug]` | GET | Single vacancy detail |
| `/api/public/vacancies/[slug]/apply` | POST | Submit application |
| `/api/admin/vacancies` | GET/POST | Admin CRUD for vacancies |
| `/api/admin/vacancies/[id]` | GET/PUT/DELETE | Single vacancy admin |
| `/api/admin/vacancies/[id]/applications` | GET | List applications for vacancy |
| `/api/admin/applications/[id]` | PUT | Update application status |

### 2.4 Landing Page Integration

Modify `src/app/(platform)/page.tsx`:
- Add "Featured Vacancies" section after school carousel
- Fetch from `/api/public/vacancies?featured=true&limit=6`
- Display in auto-sliding carousel (reuse SchoolCard pattern)

### 2.5 School Public Page Integration

Create `/src/app/[tenant]/jobs/page.tsx`:
- Server component fetching vacancies for tenant
- Filter: `status = 'published' AND show_on_school_page = true`
- Display in grid/list with "Apply" buttons

---

## 3. Staff Dashboard Server Component Conversion

### 3.1 Current State (ALL MOCK DATA)

| Page | Mock Data | Needs Conversion |
|------|-----------|------------------|
| `staff/page.tsx` | 84 staff, 6 depts, 8 KPIs, 8 module cards, dept breakdown | **YES** - Main dashboard |
| `staff/employees/page.tsx` | 7 employees in `mockStaffDirectory` | **YES** |
| `staff/recruitment/page.tsx` | 4 vacancies in `mockVacancies` | **YES** - Will use real `job_vacancies` table |
| `staff/attendance/page.tsx` | `initialAttendanceData` array | **YES** |
| `staff/leave/page.tsx` | 3 leave requests in `mockLeaves` | **YES** |
| `staff/payroll/page.tsx` | 4 profiles in `mockPayrollLedger` | **YES** |
| `staff/departments/page.tsx` | 4 depts in `mockDepts` | **YES** |

### 3.2 Conversion Pattern (Following Applicant Detail)

Each page.tsx becomes a Server Component:

```typescript
// Pattern from src/app/[tenant]/admin/applicants/[id]/page.tsx
import { createClient } from '@/lib/supabase/server';
import { StaffDashboardClient } from './_components/staff-dashboard-client';
import { notFound } from 'next/navigation';

export default async function StaffDashboardPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const supabase = await createClient();

  // Resolve tenant
  const { data: tenantData } = await supabase
    .from('tenants')
    .select('id')
    .eq('slug', tenant)
    .single();

  const tenantId = tenantData?.id;
  if (!tenantId) notFound();

  // Fetch all dashboard data in parallel
  const [
    { data: staffCount },
    { data: departments },
    { data: leaveRequests },
    { data: attendanceToday },
    { data: payrollSummary },
    { data: vacantPositions },
    { data: recentHires },
    { data: upcomingBirthdays },
  ] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).in('role', ['teacher', 'staff', 'admin']),
    supabase.from('departments').select('id, name, code, head_id, is_active').eq('tenant_id', tenantId).eq('is_active', true),
    supabase.from('leave_requests').select('id, staff_id, leave_type, status, start_date, end_date').eq('tenant_id', tenantId).eq('status', 'pending').order('created_at', { ascending: true }).limit(10),
    supabase.from('staff_attendance').select('id, staff_id, status').eq('tenant_id', tenantId).eq('date', new Date().toISOString().split('T')[0]),
    supabase.from('payroll_records').select('id, staff_id, gross_pay, net_pay, status').eq('tenant_id', tenantId).eq('period', getCurrentPayrollPeriod()).limit(5),
    supabase.from('job_vacancies').select('id, title, department_id, status').eq('tenant_id', tenantId).eq('status', 'published'),
    supabase.from('profiles').select('id, first_name, last_name, hire_date, avatar_url').eq('tenant_id', tenantId).in('role', ['teacher', 'staff']).order('hire_date', { ascending: false }).limit(5),
    supabase.from('profiles').select('id, first_name, last_name, dob, avatar_url').eq('tenant_id', tenantId).in('role', ['teacher', 'staff']),
  ]);

  // Compute KPIs
  const kpis = computeKPIs(staffCount, departments, leaveRequests, attendanceToday, payrollSummary, vacantPositions);

  // Format for client
  const dashboardData = {
    tenantId,
    kpis,
    departments: departments || [],
    leaveRequests: leaveRequests || [],
    attendanceToday: attendanceToday || [],
    payrollSummary: payrollSummary || [],
    vacantPositions: vacantPositions || [],
    recentHires: recentHires || [],
    upcomingBirthdays: computeUpcomingBirthdays(upcomingBirthdays || []),
  };

  return <StaffDashboardClient dashboard={dashboardData} tenant={tenant} />;
}
```

### 3.3 Client Components (`_components/*-client.tsx`)

Each receives typed props, uses native UI patterns:
- `glass-card` divs for containers
- Colored badge spans for status (emerald/rose/amber/indigo/slate)
- Manual tab state with `useState`
- `animate-fade-in` for entries
- CSS variables: `--text-primary`, `--text-secondary`, `--bg-secondary`, `--border`, `--accent`

---

## 4. Full HCM Backend Integration - Phase Breakdown

### Phase 1: Foundation (Week 1)
- [ ] Create `050_job_vacancy_system.sql` migration
- [ ] Run migration: `npm run migrate`
- [ ] Create TypeScript types for new tables
- [ ] Add server actions for vacancy CRUD

### Phase 2: Public Vacancy System (Week 1-2)
- [ ] Build `/api/public/vacancies` route
- [ ] Build `/api/public/vacancies/[slug]` route
- [ ] Build `/api/public/vacancies/[slug]/apply` route
- [ ] Create `VacancyCard`, `VacancyCarousel` components
- [ ] Integrate into landing page (`(platform)/page.tsx`)
- [ ] Create school public jobs page (`[tenant]/jobs/page.tsx`)
- [ ] Create application form page (`(platform)/jobs/[slug]/apply/page.tsx`)

### Phase 3: Admin Vacancy Management (Week 2)
- [ ] Convert `staff/recruitment/page.tsx` to server component
- [ ] Create admin vacancy list component
- [ ] Create admin vacancy form (create/edit)
- [ ] Build application review interface
- [ ] Add status transition actions

### Phase 4: Staff Dashboard Conversion (Week 2-3)
- [ ] Convert `staff/page.tsx` → server component + client
- [ ] Convert `staff/employees/page.tsx` → server component + client
- [ ] Convert `staff/attendance/page.tsx` → server component + client
- [ ] Convert `staff/leave/page.tsx` → server component + client
- [ ] Convert `staff/payroll/page.tsx` → server component + client
- [ ] Convert `staff/departments/page.tsx` → server component + client

### Phase 5: Missing Table Creation (Week 3-4)
- [ ] Create `leave_requests` table + migration
- [ ] Create `payroll_records` table + migration
- [ ] Create server actions for leave approval/rejection
- [ ] Create server actions for payroll processing

### Phase 6: Advanced Features (Week 4+)
- [ ] Staff contracts management
- [ ] Document management
- [ ] Performance reviews
- [ ] Training & development
- [ ] Reporting & analytics

---

## 5. Key Technical Decisions

### Server vs Client Components
- **Server Components**: All data fetching, tenant resolution, Supabase queries
- **Client Components**: Interactive UI (tabs, modals, forms, filters, sorting)
- **Pattern**: `page.tsx` (server) → `_components/*-client.tsx` (client)

### Data Fetching Strategy
- Parallel `Promise.all` for independent queries
- `count: 'exact', head: true` for counts
- `.maybeSingle()` for optional relations
- `.limit()` for pagination
- Proper tenant filtering on ALL queries

### State Management
- Server: Data fetching, mutations via Server Actions
- Client: UI state (tabs, modals, form inputs, filters)
- No global state libraries needed

### Error Handling
- `notFound()` for missing tenant/records
- Graceful degradation with `|| []` fallbacks
- Loading states in client components
- Toast notifications for mutations

---

## 6. File Structure After Implementation

```
src/
├── app/
│   ├── (platform)/
│   │   ├── page.tsx                          # Landing page + featured vacancies
│   │   └── jobs/
│   │       ├── [slug]/
│   │       │   ├── page.tsx                  # Vacancy detail (server)
│   │       │   └── apply/
│   │       │       └── page.tsx              # Application form (client)
│   │       └── page.tsx                      # All vacancies directory
│   └── [tenant]/
│       ├── admin/
│       │   └── staff/
│       │       ├── page.tsx                  # Dashboard (server) ✓
│       │       ├── _components/
│       │       │   └── staff-dashboard-client.tsx
│       │       ├── employees/
│       │       │   ├── page.tsx              # Directory (server) ✓
│       │       │   └── _components/
│       │       │       └── employees-client.tsx
│       │       ├── recruitment/
│       │       │   ├── page.tsx              # Vacancies (server) ✓
│       │       │   └── _components/
│       │       │       ├── vacancy-list.tsx
│       │       │       └── vacancy-form.tsx
│       │       ├── attendance/
│       │       │   ├── page.tsx              # Attendance (server) ✓
│       │       │   └── _components/
│       │       │       └── attendance-client.tsx
│       │       ├── leave/
│       │       │   ├── page.tsx              # Leave (server) ✓
│       │       │   └── _components/
│       │       │       └── leave-client.tsx
│       │       ├── payroll/
│       │       │   ├── page.tsx              # Payroll (server) ✓
│       │       │   └── _components/
│       │       │       └── payroll-client.tsx
│       │       └── departments/
│       │           ├── page.tsx              # Departments (server) ✓
│       │           └── _components/
│       │               └── departments-client.tsx
│       └── jobs/
│           └── page.tsx                      # School public jobs page (server)
├── components/
│   └── vacancy/
│       ├── vacancy-card.tsx
│       ├── vacancy-carousel.tsx
│       └── school-vacancy-list.tsx
├── lib/
│   ├── actions/
│   │   ├── vacancies.ts                      # Server actions for vacancies
│   │   ├── applications.ts                   # Server actions for applications
│   │   ├── staff.ts                          # Server actions for staff CRUD
│   │   ├── leave.ts                          # Server actions for leave
│   │   └── payroll.ts                        # Server actions for payroll
│   └── types/
│       ├── vacancy.ts
│       ├── application.ts
│       └── staff.ts
└── supabase/
    └── migrations/
        └── 050_job_vacancy_system.sql        # NEW
```

---

## 7. Immediate Next Steps

1. **Create migration** `050_job_vacancy_system.sql` in `supabase/migrations/`
2. **Run migration** to create tables
3. **Create TypeScript types** in `src/lib/types/vacancy.ts` and `application.ts`
4. **Build public API routes** for vacancies
5. **Create vacancy components** (`VacancyCard`, `VacancyCarousel`)
6. **Integrate into landing page**
7. **Convert staff dashboard** (`staff/page.tsx`) to server component
8. **Repeat for remaining 6 staff pages**

---

## 8. Notes & Considerations

- **Multi-tenant**: All queries MUST filter by `tenant_id` resolved from slug
- **RLS**: Policies must allow public read for published vacancies, admin write for tenant
- **Performance**: Use indexes, limit queries, parallel fetching
- **Consistency**: Follow exact patterns from `applicants/[id]/page.tsx` and `approvals/page.tsx`
- **UI**: Use native patterns only - no shadcn/ui imports
- **TypeScript**: Strict mode, all props typed, no `any`