'use server';

import { createClient } from '@/lib/supabase/server';
import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { executeAuthorizedServerAction } from '@/lib/auth/server-action-authorization-core';
import { getPgPool } from '@/lib/db/pg-fallback';
import { assertCalendarEventReferences, type CalendarEventReferenceLookup } from '@/lib/actions/calendar-event-references';
import { revalidatePath } from 'next/cache';

export interface AcademicCalendarEvent {
  id: string;
  tenant_id: string;
  academic_year_id?: string | null;
  academic_year_name?: string;
  term_id?: string | null;
  term_name?: string;
  title: string;
  description?: string;
  category: 'Academic' | 'Holiday' | 'Examinations' | 'Meeting' | 'Sports' | 'Administrative';
  start_date: string;
  end_date: string;
  start_time?: string;
  end_time?: string;
  is_all_day: boolean;
  location?: string;
  audience: 'all' | 'students' | 'teachers' | 'parents' | 'staff';
  is_published: boolean;
  color?: string;
  created_at?: string;
}

export interface CalendarEventPayload {
  id?: string;
  academicYearId?: string;
  termId?: string;
  title: string;
  description?: string;
  category: 'Academic' | 'Holiday' | 'Holidays' | 'Examinations' | 'Meeting' | 'Sports' | 'Co-Curricular' | 'Administrative';
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  isAllDay?: boolean;
  location?: string;
  audience?: 'all' | 'students' | 'teachers' | 'parents' | 'staff';
  isPublished?: boolean;
  color?: string;
}

function formatDateStr(d: any): string {
  if (!d) return '';
  if (typeof d === 'string') return d.split('T')[0];
  if (d instanceof Date) return d.toISOString().split('T')[0];
  return String(d);
}

function formatIsoStr(d: any): string {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString();
  return String(d);
}

async function resolveTenantId(slugOrId?: string | null): Promise<string | null> {
  if (!slugOrId || slugOrId === 'undefined' || slugOrId === 'null') return null;

  const supabase = await createClient();
  const normalized = slugOrId.toLowerCase().trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(normalized);

  const query = supabase
    .from('tenants')
    .select('id')
    .eq(isUuid ? 'id' : 'slug', normalized)
    .maybeSingle();

  const { data } = await query;
  return data?.id || null;
}

async function validateCalendarEventReferences(tenantId: string, academicYearId: string | null, termId: string | null, pool: NonNullable<ReturnType<typeof getPgPool>> | null, supabase: Awaited<ReturnType<typeof createClient>>): Promise<void> {
  const lookup: CalendarEventReferenceLookup = pool ? {
    findAcademicYear: async (id, authorizedTenantId) => {
      const result = await pool.query('SELECT id FROM public.academic_years WHERE id = $1 AND tenant_id = $2 LIMIT 1', [id, authorizedTenantId]);
      return (result.rows[0] as { id: string } | undefined) ?? null;
    },
    findTerm: async (id, authorizedTenantId) => {
      const result = await pool.query('SELECT id, academic_year_id FROM public.terms WHERE id = $1 AND tenant_id = $2 LIMIT 1', [id, authorizedTenantId]);
      return (result.rows[0] as { id: string; academic_year_id: string | null } | undefined) ?? null;
    },
  } : {
    findAcademicYear: async (id, authorizedTenantId) => {
      const { data, error } = await supabase.from('academic_years').select('id').eq('id', id).eq('tenant_id', authorizedTenantId).maybeSingle();
      if (error) throw error;
      return data ? { id: data.id } : null;
    },
    findTerm: async (id, authorizedTenantId) => {
      const { data, error } = await supabase.from('terms').select('id, academic_year_id').eq('id', id).eq('tenant_id', authorizedTenantId).maybeSingle();
      if (error) throw error;
      return data;
    },
  };
  await assertCalendarEventReferences(lookup, tenantId, academicYearId, termId);
}

function cleanUuid(id?: string | null): string | null {
  if (!id || typeof id !== 'string') return null;
  const trimmed = id.trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
  return isUuid ? trimmed : null;
}

/**
 * Fetch calendar events with optional filtering.
 */
export async function getAcademicCalendarEvents(
  tenantSlug: string,
  filters?: {
    academicYearId?: string;
    category?: string;
    month?: number;
    year?: number;
  }
): Promise<{ success: boolean; data: AcademicCalendarEvent[]; error?: string }> {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return { success: false, data: [], error: 'Authentication required.' };
    }

    const tenantId = await resolveTenantId(tenantSlug);
    if (!tenantId) {
      return { success: false, data: [], error: 'Tenant not found.' };
    }

    // Keep tenant-user reads on the session client so PostgreSQL RLS remains in force.
    // A read action must never fall back to privileged PostgreSQL or seed records.
    let query = supabase
      .from('academic_calendar_events')
      .select('*, academic_years(name), terms(name)')
      .eq('tenant_id', tenantId);

    const cleanedYearId = cleanUuid(filters?.academicYearId);
    if (cleanedYearId) query = query.eq('academic_year_id', cleanedYearId);
    if (filters?.category && filters.category !== 'all') query = query.eq('category', filters.category);
    if (filters?.year && filters?.month) {
      const monthStart = `${filters.year}-${String(filters.month).padStart(2, '0')}-01`;
      const monthEnd = new Date(filters.year, filters.month, 0).toISOString().slice(0, 10);
      query = query.lte('start_date', monthEnd).gte('end_date', monthStart);
    }

    const { data: events, error } = await query.order('start_date', { ascending: true });
    if (error) return { success: false, data: [], error: error.message };

    const formatted: AcademicCalendarEvent[] = (events || []).map((event: any) => ({
      id: event.id,
      tenant_id: event.tenant_id,
      academic_year_id: event.academic_year_id,
      academic_year_name: event.academic_years?.name || 'All Sessions',
      term_id: event.term_id,
      term_name: event.terms?.name,
      title: event.title,
      description: event.description,
      category: event.category,
      start_date: formatDateStr(event.start_date),
      end_date: formatDateStr(event.end_date),
      start_time: event.start_time,
      end_time: event.end_time,
      is_all_day: !!event.is_all_day,
      location: event.location,
      audience: event.audience,
      is_published: !!event.is_published,
      color: event.color,
      created_at: formatIsoStr(event.created_at),
    }));

    return { success: true, data: formatted };
  } catch (err: any) {
    console.error('getAcademicCalendarEvents error:', err);
    return { success: false, data: [], error: err.message };
  }
}

/**
 * Create a new calendar event with PG fallback.
 */
export async function createCalendarEvent(
  tenantSlug: string,
  payload: CalendarEventPayload
): Promise<{ success: boolean; event?: AcademicCalendarEvent; error?: string }> {
  return executeAuthorizedServerAction(
    {
      permission: 'calendar.events.manage',
      requestedTenantSlug: tenantSlug,
    },
    requireServerActionAuthorization,
    async (authorization) => {
      const authorizedSupabase = authorization.supabase;
      const authorizedTenantId = authorization.target.tenantId;

      try {
        const pool = getPgPool();
        await validateCalendarEventReferences(authorizedTenantId, cleanUuid(payload.academicYearId), cleanUuid(payload.termId), pool, authorizedSupabase);
        if (pool) {
          const res = await pool.query(
            `INSERT INTO academic_calendar_events 
             (tenant_id, academic_year_id, term_id, title, description, category, start_date, end_date, start_time, end_time, is_all_day, location, audience, is_published, color)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
             RETURNING *`,
            [
              authorizedTenantId,
              cleanUuid(payload.academicYearId),
              cleanUuid(payload.termId),
              payload.title.trim(),
              payload.description || null,
              payload.category,
              payload.startDate,
              payload.endDate || payload.startDate,
              payload.startTime || null,
              payload.endTime || null,
              payload.isAllDay !== false,
              payload.location || null,
              payload.audience || 'all',
              payload.isPublished !== false,
              payload.color || 'blue',
            ]
          );
    
          revalidatePath(`/${tenantSlug}/admin/academics/calendar`);
          revalidatePath(`/${tenantSlug}/admin/academics`);
    
          return { success: true, event: res.rows[0] };
        }
    
        const { data: created, error } = await authorizedSupabase
          .from('academic_calendar_events')
          .insert({
            tenant_id: authorizedTenantId,
            academic_year_id: cleanUuid(payload.academicYearId),
            term_id: cleanUuid(payload.termId),
            title: payload.title.trim(),
            description: payload.description,
            category: payload.category,
            start_date: payload.startDate,
            end_date: payload.endDate || payload.startDate,
            start_time: payload.startTime || null,
            end_time: payload.endTime || null,
            is_all_day: payload.isAllDay !== false,
            location: payload.location,
            audience: payload.audience || 'all',
            is_published: payload.isPublished !== false,
            color: payload.color || 'blue',
          })
          .select('*')
          .single();
    
        if (error) {
          return { success: false, error: error.message };
        }
    
        revalidatePath(`/${tenantSlug}/admin/academics/calendar`);
        revalidatePath(`/${tenantSlug}/admin/academics`);
    
        return { success: true, event: created };
      } catch (err: any) {
        console.error('createCalendarEvent error:', err);
        return { success: false, error: err.message };
      }
      },
  );
}

/**
 * Update an existing calendar event with PG fallback.
 */
export async function updateCalendarEvent(
  tenantSlug: string,
  eventId: string,
  payload: CalendarEventPayload
): Promise<{ success: boolean; error?: string }> {
  return executeAuthorizedServerAction(
    {
      permission: 'calendar.events.manage',
      requestedTenantSlug: tenantSlug,
    },
    requireServerActionAuthorization,
    async (authorization) => {
      const authorizedSupabase = authorization.supabase;
      const authorizedTenantId = authorization.target.tenantId;

      try {
        const pool = getPgPool();
        await validateCalendarEventReferences(authorizedTenantId, cleanUuid(payload.academicYearId), cleanUuid(payload.termId), pool, authorizedSupabase);
        if (pool) {
          await pool.query(
            `UPDATE academic_calendar_events
             SET academic_year_id = $1, term_id = $2, title = $3, description = $4, category = $5,
                 start_date = $6, end_date = $7, start_time = $8, end_time = $9, is_all_day = $10,
                 location = $11, audience = $12, is_published = $13, color = $14, updated_at = NOW()
             WHERE id = $15 AND tenant_id = $16`,
            [
              cleanUuid(payload.academicYearId),
              cleanUuid(payload.termId),
              payload.title.trim(),
              payload.description || null,
              payload.category,
              payload.startDate,
              payload.endDate || payload.startDate,
              payload.startTime || null,
              payload.endTime || null,
              payload.isAllDay !== false,
              payload.location || null,
              payload.audience || 'all',
              payload.isPublished !== false,
              payload.color || 'blue',
              eventId,
              authorizedTenantId,
            ]
          );
    
          revalidatePath(`/${tenantSlug}/admin/academics/calendar`);
          revalidatePath(`/${tenantSlug}/admin/academics`);
    
          return { success: true };
        }
    
        const { error } = await authorizedSupabase
          .from('academic_calendar_events')
          .update({
            academic_year_id: cleanUuid(payload.academicYearId),
            term_id: cleanUuid(payload.termId),
            title: payload.title.trim(),
            description: payload.description,
            category: payload.category,
            start_date: payload.startDate,
            end_date: payload.endDate || payload.startDate,
            start_time: payload.startTime || null,
            end_time: payload.endTime || null,
            is_all_day: payload.isAllDay !== false,
            location: payload.location,
            audience: payload.audience || 'all',
            is_published: payload.isPublished !== false,
            color: payload.color || 'blue',
            updated_at: new Date().toISOString(),
          })
          .eq('id', eventId)
          .eq('tenant_id', authorizedTenantId);
    
        if (error) {
          return { success: false, error: error.message };
        }
    
        revalidatePath(`/${tenantSlug}/admin/academics/calendar`);
        revalidatePath(`/${tenantSlug}/admin/academics`);
    
        return { success: true };
      } catch (err: any) {
        console.error('updateCalendarEvent error:', err);
        return { success: false, error: err.message };
      }
      },
  );
}

/**
 * Delete a calendar event.
 */
export async function deleteCalendarEvent(
  tenantSlug: string,
  eventId: string
): Promise<{ success: boolean; error?: string }> {
  return executeAuthorizedServerAction(
    {
      permission: 'calendar.events.manage',
      requestedTenantSlug: tenantSlug,
    },
    requireServerActionAuthorization,
    async (authorization) => {
      const authorizedSupabase = authorization.supabase;
      const authorizedTenantId = authorization.target.tenantId;

      try {
        const pool = getPgPool();
        if (pool) {
          await pool.query('DELETE FROM academic_calendar_events WHERE id = $1 AND tenant_id = $2', [eventId, authorizedTenantId]);
          revalidatePath(`/${tenantSlug}/admin/academics/calendar`);
          revalidatePath(`/${tenantSlug}/admin/academics`);
          return { success: true };
        }
    
        const { error } = await authorizedSupabase
          .from('academic_calendar_events')
          .delete()
          .eq('id', eventId)
          .eq('tenant_id', authorizedTenantId);
    
        if (error) {
          return { success: false, error: error.message };
        }
    
        revalidatePath(`/${tenantSlug}/admin/academics/calendar`);
        revalidatePath(`/${tenantSlug}/admin/academics`);
    
        return { success: true };
      } catch (err: any) {
        console.error('deleteCalendarEvent error:', err);
        return { success: false, error: err.message };
      }
      },
  );
}
