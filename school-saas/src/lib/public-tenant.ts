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
