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

