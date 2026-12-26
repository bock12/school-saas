import { createClient } from '@/lib/supabase/server';
import { getPgPool } from '@/lib/db/pg-fallback';

export type PublicTenant = {
  id: string;
  name: string;
  slug: string;
  type: string;
  logo_url: string | null;
  primary_color: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  school_type: string | null;
  parent_id: string | null;
};

export async function getPublicTenant(slug: string): Promise<PublicTenant | null> {
  const pool = getPgPool();
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT id, name, slug, type, logo_url, primary_color, contact_email, contact_phone,
                address, city, country, school_type, parent_id
         FROM tenants WHERE slug = $1 AND (status IS NULL OR status <> 'suspended') LIMIT 1`,
        [slug]
      );
      return result.rows[0] ?? null;
    } catch {
      // Fall through to Supabase REST client when direct PG pool is unavailable or saturated.
    }
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from('tenants')
    .select('id,name,slug,type,logo_url,primary_color,contact_email,contact_phone,address,city,country,school_type,parent_id')
    .eq('slug', slug)
    .neq('status', 'suspended')
    .maybeSingle();
  return (data as PublicTenant | null) ?? null;
}

export async function getPublicTenantChildren(parentId: string): Promise<PublicTenant[]> {
  const pool = getPgPool();
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT id, name, slug, type, logo_url, primary_color, contact_email, contact_phone,
                address, city, country, school_type, parent_id
         FROM tenants
         WHERE parent_id = $1 AND slug IS NOT NULL AND (status IS NULL OR status <> 'suspended')
         ORDER BY name ASC`,
        [parentId]
      );
      return result.rows as PublicTenant[];
    } catch {
      // Fall through to Supabase REST client when direct PG pool is unavailable or saturated.
    }
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from('tenants')
    .select('id,name,slug,type,logo_url,primary_color,contact_email,contact_phone,address,city,country,school_type,parent_id')
    .eq('parent_id', parentId)
    .not('slug', 'is', null)
    .neq('status', 'suspended')
    .order('name');
  return (data || []) as PublicTenant[];
}

export type PublicCalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  is_all_day: boolean;
  location: string | null;
};

export async function getPublicSchoolCalendarHighlights(
  tenantId: string,
  limit = 12
): Promise<PublicCalendarEvent[]> {
  const pool = getPgPool();
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT id, title, description, category,
                start_date::text AS start_date,
                end_date::text AS end_date,
                start_time::text AS start_time,
                end_time::text AS end_time,
                COALESCE(is_all_day, true) AS is_all_day,
                location
         FROM public.academic_calendar_events
         WHERE tenant_id = $1
           AND COALESCE(is_published, true) = true
           AND COALESCE(audience, 'all') = 'all'
         ORDER BY start_date DESC
         LIMIT $2`,
        [tenantId, limit]
      );
      return result.rows as PublicCalendarEvent[];
    } catch {
      // Fallback safely when table hasn't been initialized yet or pool is unavailable
    }
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('academic_calendar_events')
      .select('id,title,description,category,start_date,end_date,start_time,end_time,is_all_day,location')
      .eq('tenant_id', tenantId)
      .eq('is_published', true)
      .eq('audience', 'all')
      .order('start_date', { ascending: false })
      .limit(limit);
    if (error || !data) return [];
    return data as PublicCalendarEvent[];
  } catch {
    return [];
  }
}

export type PublicAcademicDepartment = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  subjects: Array<{
    id: string;
    name: string;
    code: string | null;
    is_elective: boolean;
  }>;
};

export async function getPublicAcademicOverview(
  tenantId: string
): Promise<PublicAcademicDepartment[]> {
  const pool = getPgPool();
  if (pool) {
    try {
      const deptResult = await pool.query(
        `SELECT id, name, code, description
         FROM public.departments
         WHERE tenant_id = $1
           AND COALESCE(is_active, true) = true
         ORDER BY name ASC
         LIMIT 24`,
        [tenantId]
      );
      if (deptResult.rows.length === 0) return [];

      const subjectResult = await pool.query(
        `SELECT id, department_id, name, code, COALESCE(is_elective, false) AS is_elective
         FROM public.subjects
         WHERE tenant_id = $1
           AND department_id IS NOT NULL
         ORDER BY name ASC
         LIMIT 200`,
        [tenantId]
      );

      const subjectsByDept = new Map<
        string,
        PublicAcademicDepartment['subjects']
      >();
      for (const row of subjectResult.rows) {
        const list = subjectsByDept.get(row.department_id) ?? [];
        list.push({
          id: row.id,
          name: row.name,
          code: row.code ?? null,
          is_elective: Boolean(row.is_elective),
        });
        subjectsByDept.set(row.department_id, list);
      }

      return deptResult.rows.map((dept) => ({
        id: dept.id,
        name: dept.name,
        code: dept.code ?? null,
        description: dept.description ?? null,
        subjects: subjectsByDept.get(dept.id) ?? [],
      }));
    } catch {
      // Fallback safely if optional academic columns or tables are not initialized yet
    }
  }

  try {
    const supabase = await createClient();
    const { data: depts, error: deptError } = await supabase
      .from('departments')
      .select('id,name,description')
      .eq('tenant_id', tenantId)
      .order('name', { ascending: true })
      .limit(24);
    if (deptError || !depts || depts.length === 0) return [];

    const { data: subjects } = await supabase
      .from('subjects')
      .select('id,department_id,name,code,is_elective')
      .eq('tenant_id', tenantId)
      .not('department_id', 'is', null)
      .order('name', { ascending: true })
      .limit(200);

    const subjectsByDept = new Map<
      string,
      PublicAcademicDepartment['subjects']
    >();
    for (const row of subjects || []) {
      const deptId = row.department_id as string;
      const list = subjectsByDept.get(deptId) ?? [];
      list.push({
        id: row.id as string,
        name: row.name as string,
        code: (row.code as string | null) ?? null,
        is_elective: Boolean(row.is_elective),
      });
      subjectsByDept.set(deptId, list);
    }

    return depts.map((dept) => ({
      id: dept.id as string,
      name: dept.name as string,
      code: null,
      description: (dept.description as string | null) ?? null,
      subjects: subjectsByDept.get(dept.id as string) ?? [],
    }));
  } catch {
    return [];
  }
}
export async function getPublicSchoolWebsiteConfig(
  tenantId: string
): Promise<import('@/lib/types/school-website-cms').SchoolWebsiteConfig | null> {
  const pool = getPgPool();
  if (pool) {
    try {
      const result = await pool.query(
        `SELECT config, is_published
         FROM public.school_website_configs
         WHERE tenant_id = $1 AND is_published = true
         LIMIT 1`,
        [tenantId]
      );
      if (result.rows.length > 0 && result.rows[0].config) {
        return {
          ...(result.rows[0].config as import('@/lib/types/school-website-cms').SchoolWebsiteConfig),
          isPublished: true,
        };
      }
      return null;
    } catch {
      // Table may not be initialized yet or pool unavailable
    }
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('school_website_configs')
      .select('config, is_published')
      .eq('tenant_id', tenantId)
      .eq('is_published', true)
      .maybeSingle();

    if (error || !data || !data.config) return null;
    return {
      ...(data.config as import('@/lib/types/school-website-cms').SchoolWebsiteConfig),
      isPublished: true,
    };
  } catch {
    return null;
  }
}
