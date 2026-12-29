'use server';

import { createClient } from '@/lib/supabase/server';
import { requireServerActionAuthorization } from '@/lib/auth/server-action-guard';
import { executeAuthorizedServerAction } from '@/lib/auth/server-action-authorization-core';
import { getPgPool } from '@/lib/db/pg-fallback';
import { assertCalendarEventReferences, type CalendarEventReferenceLookup } from '@/lib/actions/calendar-event-references';
import { ensureAcademicCalendarSchema } from '@/lib/actions/calendar-schema-bootstrap';
import {
  buildHolidayDuplicateKey,
  validateAndNormalizeCalendarEventInput,
  type CalendarAudience,
  type CanonicalCalendarCategory,
} from '@/lib/academics/calendar-utils';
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
  category: CanonicalCalendarCategory;
  start_date: string;
  end_date: string;
  start_time?: string | null;
  end_time?: string | null;
  is_all_day: boolean;
  location?: string | null;
  audience: CalendarAudience;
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
  category: CanonicalCalendarCategory | 'Holidays' | 'Co-Curricular';
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  isAllDay?: boolean;
  location?: string;
  noLocation?: boolean;
  audience?: CalendarAudience;
  isPublished?: boolean;
  color?: string;
}

export interface NationalHolidayImportItem {
  title: string;
  date: string;
  description?: string;
}

export interface ImportNationalHolidaysPayload {
  countryName?: string;
  academicYearId?: string;
  termId?: string;
  isPublished?: boolean;
  holidays: NationalHolidayImportItem[];
}

function formatDateStr(d: unknown): string {
  if (!d) return '';
  if (typeof d === 'string') return d.split('T')[0];
  if (d instanceof Date) return d.toISOString().split('T')[0];
  return String(d);
}

function formatTimeStr(t: unknown): string | null {
  if (!t) return null;
  const s = String(t).trim();
  if (!s) return null;
  // PostgreSQL TIME returns HH:MM:SS -> trim to HH:MM for form inputs
  return s.length >= 5 ? s.slice(0, 5) : s;
}

function formatIsoStr(d: unknown): string {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString();
  return String(d);
}

function formatCalendarDbError(err: unknown, fallback: string): string {
  const msg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : typeof err === 'string'
      ? err
      : '';
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  if (
    code === 'PGRST205' ||
    code === '42P01' ||
    /academic_calendar_events/i.test(msg) && /schema cache|does not exist|not found/i.test(msg)
  ) {
    return 'Academic Calendar table is not initialized in the database yet. Please run migration 068_academic_calendar_visibility_and_constraints.sql in Supabase SQL Editor and refresh.';
  }
  return msg || fallback;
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

async function validateCalendarEventReferences(
  tenantId: string,
  academicYearId: string | null,
  termId: string | null,
  pool: NonNullable<ReturnType<typeof getPgPool>> | null,
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<void> {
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

const ADMIN_ROLE_SET = new Set(['school_admin', 'org_admin', 'super_admin']);

function mapRoleToAllowedAudiences(roles: string[]): Set<CalendarAudience> | null {
  if (roles.some((r) => ADMIN_ROLE_SET.has(r))) {
    return null; // null = unrestricted (admin sees all audiences & drafts)
  }

  const allowed = new Set<CalendarAudience>(['all']);
  for (const role of roles) {
    if (role === 'student') allowed.add('students');
    if (role === 'parent' || role === 'guardian') allowed.add('parents');
    if (role === 'teacher' || role === 'faculty' || role === 'hod' || role === 'academic_director') {
      allowed.add('teachers');
      allowed.add('staff');
    }
    if (['staff', 'bursar', 'accountant', 'registrar', 'exam_officer', 'librarian', 'counselor', 'nurse'].includes(role)) {
      allowed.add('staff');
    }
  }
  return allowed;
}

function revalidateCalendarRoutes(tenantSlug: string): void {
  revalidatePath(`/${tenantSlug}/admin/academics/calendar`);
  revalidatePath(`/${tenantSlug}/admin/academics`);
  revalidatePath(`/${tenantSlug}/teacher`);
  revalidatePath(`/${tenantSlug}/student`);
  revalidatePath(`/${tenantSlug}/parent`);
}

/**
 * Fetch calendar events with optional filtering.
 * Keeps all reads on the authenticated session client so PostgreSQL RLS remains authoritative.
 */
export async function getAcademicCalendarEvents(
  tenantSlug: string,
  filters?: {
    academicYearId?: string;
    termId?: string;
    category?: string;
    audience?: string;
    visibility?: 'all' | 'published' | 'draft';
    publishedOnly?: boolean;
    portalAudience?: 'students' | 'teachers' | 'parents' | 'staff';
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

    // Read the signed-in user's roles via session client for defense-in-depth filtering
    const [profileRes, userRolesRes] = await Promise.all([
      supabase.from('profiles').select('role, tenant_id').eq('id', user.id).maybeSingle(),
      supabase.from('user_roles').select('roles(name)').eq('user_id', user.id).eq('tenant_id', tenantId),
    ]);

    const discoveredRoles: string[] = [];
    if (profileRes.data?.role) discoveredRoles.push(String(profileRes.data.role).toLowerCase());
    for (const row of (userRolesRes.data || []) as Array<{ roles?: { name?: string } | Array<{ name?: string }> | null }>) {
      if (Array.isArray(row.roles)) {
        for (const r of row.roles) {
          if (r?.name) discoveredRoles.push(r.name.toLowerCase());
        }
      } else if (row.roles?.name) {
        discoveredRoles.push(row.roles.name.toLowerCase());
      }
    }

    const allowedAudiences = discoveredRoles.length > 0 ? mapRoleToAllowedAudiences(discoveredRoles) : new Set<CalendarAudience>(['all']);
    const isCalendarAdmin = allowedAudiences === null;

    // Keep tenant-user reads on the session client so PostgreSQL RLS remains in force.
    // Avoid PostgREST embedded joins here because tenant-safe composite FKs create multiple
    // relationships between academic_calendar_events and academic_years/terms.
    let query = supabase
      .from('academic_calendar_events')
      .select('*')
      .eq('tenant_id', tenantId);

    const cleanedYearId = cleanUuid(filters?.academicYearId);
    if (cleanedYearId) query = query.eq('academic_year_id', cleanedYearId);

    const cleanedTermId = cleanUuid(filters?.termId);
    if (cleanedTermId) query = query.eq('term_id', cleanedTermId);

    if (filters?.category && filters.category !== 'all') {
      query = query.eq('category', filters.category);
    }

    if (filters?.audience && filters.audience !== 'all') {
      query = query.eq('audience', filters.audience);
    }

    if (filters?.publishedOnly || !isCalendarAdmin || filters?.visibility === 'published') {
      query = query.eq('is_published', true);
    } else if (filters?.visibility === 'draft') {
      query = query.eq('is_published', false);
    }

    if (filters?.year && filters?.month) {
      const monthStart = `${filters.year}-${String(filters.month).padStart(2, '0')}-01`;
      const monthEnd = new Date(filters.year, filters.month, 0).toISOString().slice(0, 10);
      query = query.lte('start_date', monthEnd).gte('end_date', monthStart);
    }

    const { data: events, error } = await query.order('start_date', { ascending: true });
    if (error) return { success: false, data: [], error: formatCalendarDbError(error, 'Failed to load calendar events.') };

    const eventRows = (events || []) as Array<Record<string, unknown>>;
    const yearIds = Array.from(
      new Set(
        eventRows
          .map((row) => (typeof row.academic_year_id === 'string' ? row.academic_year_id : ''))
          .filter(Boolean)
      )
    );
    const termIds = Array.from(
      new Set(
        eventRows
          .map((row) => (typeof row.term_id === 'string' ? row.term_id : ''))
          .filter(Boolean)
      )
    );

    const [yearsRes, termsRes] = await Promise.all([
      yearIds.length > 0
        ? supabase.from('academic_years').select('id, name').eq('tenant_id', tenantId).in('id', yearIds)
        : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
      termIds.length > 0
        ? supabase.from('terms').select('id, name').eq('tenant_id', tenantId).in('id', termIds)
        : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
    ]);

    const yearNameById = new Map<string, string>();
    for (const y of yearsRes.data || []) {
      yearNameById.set(String(y.id), String(y.name));
    }
    const termNameById = new Map<string, string>();
    for (const t of termsRes.data || []) {
      termNameById.set(String(t.id), String(t.name));
    }

    let formatted: AcademicCalendarEvent[] = eventRows.map((event) => {
      const yearId = (event.academic_year_id as string | null) ?? null;
      const termId = (event.term_id as string | null) ?? null;
      const rawCat = String(event.category || 'Academic');
      const normalizedCat = (
        rawCat === 'Holidays' ? 'Holiday' : rawCat === 'Co-Curricular' ? 'Sports' : rawCat
      ) as CanonicalCalendarCategory;

      return {
        id: String(event.id),
        tenant_id: String(event.tenant_id),
        academic_year_id: yearId,
        academic_year_name: (yearId && yearNameById.get(yearId)) || 'All Sessions',
        term_id: termId,
        term_name: termId ? termNameById.get(termId) : undefined,
        title: String(event.title || ''),
        description: (event.description as string | null) || undefined,
        category: normalizedCat,
        start_date: formatDateStr(event.start_date),
        end_date: formatDateStr(event.end_date),
        start_time: formatTimeStr(event.start_time),
        end_time: formatTimeStr(event.end_time),
        is_all_day: event.is_all_day !== false,
        location: (event.location as string | null) || undefined,
        audience: ((event.audience as string) || 'all') as CalendarAudience,
        is_published: event.is_published !== false,
        color: (event.color as string) || undefined,
        created_at: formatIsoStr(event.created_at),
      };
    });

    // Apply audience scoping for non-admins or explicit portal views (e.g., admin previewing student/parent/teacher portal)
    if (filters?.portalAudience) {
      const portalSet = new Set<CalendarAudience>(['all', filters.portalAudience]);
      if (filters.portalAudience === 'teachers') portalSet.add('staff');
      formatted = formatted.filter((ev) => ev.is_published && portalSet.has(ev.audience));
    } else if (allowedAudiences !== null) {
      formatted = formatted.filter((ev) => ev.is_published && allowedAudiences.has(ev.audience));
    }

    return { success: true, data: formatted };
  } catch (err: unknown) {
    console.error('getAcademicCalendarEvents error:', err);
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Failed to load calendar events.',
    };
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
        const validation = validateAndNormalizeCalendarEventInput(payload);
        if (!validation.ok) {
          return { success: false, error: validation.error };
        }
        const normalized = validation.data;
        const yearId = cleanUuid(payload.academicYearId);
        const termId = cleanUuid(payload.termId);

        const pool = getPgPool();
        await validateCalendarEventReferences(authorizedTenantId, yearId, termId, pool, authorizedSupabase);

        if (pool) {
          await ensureAcademicCalendarSchema(pool);
          const res = await pool.query(
            `INSERT INTO public.academic_calendar_events 
             (tenant_id, academic_year_id, term_id, title, description, category, start_date, end_date, start_time, end_time, is_all_day, location, audience, is_published, color)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
             RETURNING *`,
            [
              authorizedTenantId,
              yearId,
              termId,
              normalized.title,
              normalized.description,
              normalized.category,
              normalized.startDate,
              normalized.endDate,
              normalized.startTime,
              normalized.endTime,
              normalized.isAllDay,
              normalized.location,
              normalized.audience,
              normalized.isPublished,
              normalized.color,
            ]
          );

          revalidateCalendarRoutes(tenantSlug);
          return { success: true, event: res.rows[0] };
        }

        const { data: created, error } = await authorizedSupabase
          .from('academic_calendar_events')
          .insert({
            tenant_id: authorizedTenantId,
            academic_year_id: yearId,
            term_id: termId,
            title: normalized.title,
            description: normalized.description,
            category: normalized.category,
            start_date: normalized.startDate,
            end_date: normalized.endDate,
            start_time: normalized.startTime,
            end_time: normalized.endTime,
            is_all_day: normalized.isAllDay,
            location: normalized.location,
            audience: normalized.audience,
            is_published: normalized.isPublished,
            color: normalized.color,
          })
          .select('*')
          .single();

        if (error) {
          return { success: false, error: formatCalendarDbError(error, 'Failed to create calendar event.') };
        }

        revalidateCalendarRoutes(tenantSlug);
        return { success: true, event: created };
      } catch (err: unknown) {
        console.error('createCalendarEvent error:', err);
        return {
          success: false,
          error: formatCalendarDbError(err, 'Failed to create calendar event.'),
        };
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
        const cleanedEventId = cleanUuid(eventId);
        if (!cleanedEventId) {
          return { success: false, error: 'Invalid calendar event identifier.' };
        }

        const validation = validateAndNormalizeCalendarEventInput(payload);
        if (!validation.ok) {
          return { success: false, error: validation.error };
        }
        const normalized = validation.data;
        const yearId = cleanUuid(payload.academicYearId);
        const termId = cleanUuid(payload.termId);

        const pool = getPgPool();
        await validateCalendarEventReferences(authorizedTenantId, yearId, termId, pool, authorizedSupabase);

        if (pool) {
          await ensureAcademicCalendarSchema(pool);
          await pool.query(
            `UPDATE public.academic_calendar_events
             SET academic_year_id = $1, term_id = $2, title = $3, description = $4, category = $5,
                 start_date = $6, end_date = $7, start_time = $8, end_time = $9, is_all_day = $10,
                 location = $11, audience = $12, is_published = $13, color = $14, updated_at = NOW()
             WHERE id = $15 AND tenant_id = $16`,
            [
              yearId,
              termId,
              normalized.title,
              normalized.description,
              normalized.category,
              normalized.startDate,
              normalized.endDate,
              normalized.startTime,
              normalized.endTime,
              normalized.isAllDay,
              normalized.location,
              normalized.audience,
              normalized.isPublished,
              normalized.color,
              cleanedEventId,
              authorizedTenantId,
            ]
          );

          revalidateCalendarRoutes(tenantSlug);
          return { success: true };
        }

        const { error } = await authorizedSupabase
          .from('academic_calendar_events')
          .update({
            academic_year_id: yearId,
            term_id: termId,
            title: normalized.title,
            description: normalized.description,
            category: normalized.category,
            start_date: normalized.startDate,
            end_date: normalized.endDate,
            start_time: normalized.startTime,
            end_time: normalized.endTime,
            is_all_day: normalized.isAllDay,
            location: normalized.location,
            audience: normalized.audience,
            is_published: normalized.isPublished,
            color: normalized.color,
            updated_at: new Date().toISOString(),
          })
          .eq('id', cleanedEventId)
          .eq('tenant_id', authorizedTenantId);

        if (error) {
          return { success: false, error: formatCalendarDbError(error, 'Failed to update calendar event.') };
        }

        revalidateCalendarRoutes(tenantSlug);
        return { success: true };
      } catch (err: unknown) {
        console.error('updateCalendarEvent error:', err);
        return {
          success: false,
          error: formatCalendarDbError(err, 'Failed to update calendar event.'),
        };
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
        const cleanedEventId = cleanUuid(eventId);
        if (!cleanedEventId) {
          return { success: false, error: 'Invalid calendar event identifier.' };
        }

        const pool = getPgPool();
        if (pool) {
          await ensureAcademicCalendarSchema(pool);
          await pool.query('DELETE FROM public.academic_calendar_events WHERE id = $1 AND tenant_id = $2', [
            cleanedEventId,
            authorizedTenantId,
          ]);
          revalidateCalendarRoutes(tenantSlug);
          return { success: true };
        }

        const { error } = await authorizedSupabase
          .from('academic_calendar_events')
          .delete()
          .eq('id', cleanedEventId)
          .eq('tenant_id', authorizedTenantId);

        if (error) {
          return { success: false, error: formatCalendarDbError(error, 'Failed to delete calendar event.') };
        }

        revalidateCalendarRoutes(tenantSlug);
        return { success: true };
      } catch (err: unknown) {
        console.error('deleteCalendarEvent error:', err);
        return {
          success: false,
          error: formatCalendarDbError(err, 'Failed to delete calendar event.'),
        };
      }
    },
  );
}

/**
 * Bulk-import selected national holidays into the tenant's calendar without location and with duplicate protection.
 */
export async function importNationalHolidays(
  tenantSlug: string,
  payload: ImportNationalHolidaysPayload
): Promise<{
  success: boolean;
  importedCount?: number;
  skippedCount?: number;
  error?: string;
}> {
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
        if (!Array.isArray(payload.holidays) || payload.holidays.length === 0) {
          return { success: false, error: 'Select at least one national holiday to import.' };
        }
        if (payload.holidays.length > 60) {
          return { success: false, error: 'Cannot import more than 60 holidays in a single batch.' };
        }

        const yearId = cleanUuid(payload.academicYearId);
        const termId = cleanUuid(payload.termId);
        const isPublished = payload.isPublished !== false;

        const normalizedItems: Array<{
          key: string;
          title: string;
          description: string | null;
          startDate: string;
          endDate: string;
        }> = [];
        const batchKeys = new Set<string>();

        for (const item of payload.holidays) {
          const validation = validateAndNormalizeCalendarEventInput({
            title: item.title,
            description:
              item.description ||
              (payload.countryName
                ? `Official national public holiday (${payload.countryName}).`
                : 'Official national public holiday.'),
            category: 'Holiday',
            startDate: item.date,
            endDate: item.date,
            isAllDay: true,
            noLocation: true,
            location: null,
            audience: 'all',
            isPublished,
          });
          if (!validation.ok) {
            return { success: false, error: validation.error };
          }
          const dupKey = buildHolidayDuplicateKey(validation.data.startDate, validation.data.title);
          if (batchKeys.has(dupKey)) continue;
          batchKeys.add(dupKey);
          normalizedItems.push({
            key: dupKey,
            title: validation.data.title,
            description: validation.data.description,
            startDate: validation.data.startDate,
            endDate: validation.data.endDate,
          });
        }

        const pool = getPgPool();
        await validateCalendarEventReferences(authorizedTenantId, yearId, termId, pool, authorizedSupabase);

        const dates = normalizedItems.map((i) => i.startDate).sort();
        const minDate = dates[0];
        const maxDate = dates[dates.length - 1];
        const existingKeys = new Set<string>();

        if (pool) {
          await ensureAcademicCalendarSchema(pool);
          const existingRes = await pool.query(
            `SELECT title, start_date
             FROM public.academic_calendar_events
             WHERE tenant_id = $1 AND start_date >= $2 AND start_date <= $3`,
            [authorizedTenantId, minDate, maxDate]
          );
          for (const row of existingRes.rows as Array<{ title: string; start_date: unknown }>) {
            existingKeys.add(buildHolidayDuplicateKey(formatDateStr(row.start_date), row.title));
          }

          const toInsert = normalizedItems.filter((item) => !existingKeys.has(item.key));
          const skippedCount = normalizedItems.length - toInsert.length;

          if (toInsert.length > 0) {
            const insertParams: unknown[] = [];
            const placeholders: string[] = [];
            toInsert.forEach((item, idx) => {
              const base = idx * 9;
              placeholders.push(
                `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, 'Holiday', $${base + 6}, $${base + 7}, true, NULL, 'all', $${base + 8}, $${base + 9})`
              );
              insertParams.push(
                authorizedTenantId,
                yearId,
                termId,
                item.title,
                item.description,
                item.startDate,
                item.endDate,
                isPublished,
                'rose'
              );
            });

            await pool.query(
              `INSERT INTO public.academic_calendar_events
               (tenant_id, academic_year_id, term_id, title, description, category, start_date, end_date, is_all_day, location, audience, is_published, color)
               VALUES ${placeholders.join(', ')}`,
              insertParams
            );
          }

          revalidateCalendarRoutes(tenantSlug);
          return {
            success: true,
            importedCount: toInsert.length,
            skippedCount,
          };
        }

        const { data: existingRows, error: existingErr } = await authorizedSupabase
          .from('academic_calendar_events')
          .select('title, start_date')
          .eq('tenant_id', authorizedTenantId)
          .gte('start_date', minDate)
          .lte('start_date', maxDate);

        if (existingErr) {
          return { success: false, error: formatCalendarDbError(existingErr, 'Failed to check existing holidays.') };
        }

        for (const row of existingRows || []) {
          existingKeys.add(buildHolidayDuplicateKey(formatDateStr(row.start_date), String(row.title || '')));
        }

        const toInsert = normalizedItems.filter((item) => !existingKeys.has(item.key));
        const skippedCount = normalizedItems.length - toInsert.length;

        if (toInsert.length > 0) {
          const { error: insertErr } = await authorizedSupabase
            .from('academic_calendar_events')
            .insert(
              toInsert.map((item) => ({
                tenant_id: authorizedTenantId,
                academic_year_id: yearId,
                term_id: termId,
                title: item.title,
                description: item.description,
                category: 'Holiday',
                start_date: item.startDate,
                end_date: item.endDate,
                start_time: null,
                end_time: null,
                is_all_day: true,
                location: null,
                audience: 'all',
                is_published: isPublished,
                color: 'rose',
              }))
            );

          if (insertErr) {
            return { success: false, error: formatCalendarDbError(insertErr, 'Failed to import national holidays.') };
          }
        }

        revalidateCalendarRoutes(tenantSlug);
        return {
          success: true,
          importedCount: toInsert.length,
          skippedCount,
        };
      } catch (err: unknown) {
        console.error('importNationalHolidays error:', err);
        return {
          success: false,
          error: formatCalendarDbError(err, 'Failed to import national holidays.'),
        };
      }
    }
  );
}

/**
 * Read the tenant's configured country/timezone via session client to pre-select national holiday presets.
 */
export async function getTenantCalendarRegion(
  tenantSlug: string
): Promise<{ country: string | null; timezone: string | null }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return { country: null, timezone: null };
    }

    const tenantId = await resolveTenantId(tenantSlug);
    if (!tenantId) {
      return { country: null, timezone: null };
    }

    const { data } = await supabase
      .from('tenants')
      .select('country, timezone')
      .eq('id', tenantId)
      .maybeSingle();

    return {
      country: (data?.country as string | null) || null,
      timezone: (data?.timezone as string | null) || null,
    };
  } catch {
    return { country: null, timezone: null };
  }
}
