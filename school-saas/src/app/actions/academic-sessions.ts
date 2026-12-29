'use server';

import { revalidatePath } from 'next/cache';
import { authorizeServerAction } from '@/lib/auth/server-action-guard';
import { getPgPool } from '@/lib/db/pg-fallback';

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export type TermStatus = 'upcoming' | 'active' | 'closed' | 'locked';

export interface TermPayload {
  id?: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent?: boolean;
  status?: TermStatus;
  sortOrder?: number;
  midtermBreakStart?: string | null;
  midtermBreakEnd?: string | null;
  examWindowStart?: string | null;
  examWindowEnd?: string | null;
  markEntryOpenDate?: string | null;
  markEntryDeadline?: string | null;
  notes?: string | null;
}

export interface AcademicSessionPayload {
  id?: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent?: boolean;
  terms: TermPayload[];
}

export interface AcademicSessionRecord {
  id: string;
  tenant_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  enrollment_count?: number;
  terms: Array<{
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    is_current: boolean;
    status?: TermStatus;
    is_locked?: boolean;
    sort_order?: number;
  }>;
}

export interface TermLinkedRecords {
  grades: number;
  fee_invoices: number;
  term_offerings: number;
  exam_sessions: number;
  calendar_events: number;
  timetables: number;
}

export interface DetailedTermRecord {
  id: string;
  tenant_id: string;
  academic_year_id: string;
  academic_year_name: string;
  academic_year_start_date: string;
  academic_year_end_date: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  sort_order: number;
  status: TermStatus;
  midterm_break_start: string | null;
  midterm_break_end: string | null;
  exam_window_start: string | null;
  exam_window_end: string | null;
  mark_entry_open_date: string | null;
  mark_entry_deadline: string | null;
  is_locked: boolean;
  locked_at: string | null;
  notes: string | null;
  linked_records: TermLinkedRecords;
}

export interface SingleTermInput {
  academicYearId: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent?: boolean;
  sortOrder?: number;
  status?: TermStatus;
  midtermBreakStart?: string | null;
  midtermBreakEnd?: string | null;
  examWindowStart?: string | null;
  examWindowEnd?: string | null;
  markEntryOpenDate?: string | null;
  markEntryDeadline?: string | null;
  notes?: string | null;
}

export interface UpdateTermInput {
  name: string;
  startDate: string;
  endDate: string;
  isCurrent?: boolean;
  sortOrder?: number;
  status?: TermStatus;
  midtermBreakStart?: string | null;
  midtermBreakEnd?: string | null;
  examWindowStart?: string | null;
  examWindowEnd?: string | null;
  markEntryOpenDate?: string | null;
  markEntryDeadline?: string | null;
  notes?: string | null;
}

// ─────────────────────────────────────────────────────────────
// Shared Helpers
// ─────────────────────────────────────────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MIGRATION_HINT =
  'Run migration 064_terms_lifecycle_and_deadlines.sql in Supabase to enable midterm breaks, exam windows, mark-entry deadlines, and term locking.';

const EMPTY_LINKED_RECORDS: TermLinkedRecords = {
  grades: 0,
  fee_invoices: 0,
  term_offerings: 0,
  exam_sessions: 0,
  calendar_events: 0,
  timetables: 0,
};

function isMissingSchemaError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42703' || e.code === '42P01') return true;
  const msg = String(e.message || '');
  return msg.includes('does not exist') && (msg.includes('column') || msg.includes('relation'));
}

function formatDt(d: unknown): string {
  if (!d) return '';
  if (typeof d === 'string') return d.split('T')[0];
  if (d instanceof Date) return d.toISOString().split('T')[0];
  return String(d);
}

function formatNullableDt(d: unknown): string | null {
  if (!d) return null;
  const s = formatDt(d);
  return s || null;
}

function formatNullableIso(d: unknown): string | null {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString();
  return String(d);
}

function isValidUuid(v?: string | null): v is string {
  return !!v && UUID_RE.test(v.trim());
}

function normalizeOptionalDate(v?: string | null): string | null {
  if (!v) return null;
  const trimmed = v.trim();
  return trimmed ? trimmed : null;
}

function isValidDateStr(v?: string | null): v is string {
  if (!v || !DATE_RE.test(v)) return false;
  const dt = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return false;
  return dt.toISOString().slice(0, 10) === v;
}

function normalizeTermStatus(raw: unknown, isCurrent: boolean, isLocked: boolean): TermStatus {
  if (isLocked) return 'locked';
  if (raw === 'upcoming' || raw === 'active' || raw === 'closed' || raw === 'locked') {
    return raw;
  }
  return isCurrent ? 'active' : 'upcoming';
}

function validateTermWindows(input: {
  name: string;
  startDate: string;
  endDate: string;
  yearStart?: string;
  yearEnd?: string;
  midtermBreakStart?: string | null;
  midtermBreakEnd?: string | null;
  examWindowStart?: string | null;
  examWindowEnd?: string | null;
  markEntryOpenDate?: string | null;
  markEntryDeadline?: string | null;
}): string | null {
  const name = input.name.trim();
  if (!name) return 'Term name is required.';
  if (name.length > 80) return 'Term name must be 80 characters or fewer.';

  if (!isValidDateStr(input.startDate) || !isValidDateStr(input.endDate)) {
    return 'Please provide valid start and end dates.';
  }
  if (input.endDate < input.startDate) {
    return 'Term end date cannot be earlier than its start date.';
  }

  if (input.yearStart && isValidDateStr(input.yearStart) && input.startDate < input.yearStart) {
    return `Term start date (${input.startDate}) cannot be earlier than the academic session start (${input.yearStart}).`;
  }
  if (input.yearEnd && isValidDateStr(input.yearEnd) && input.endDate > input.yearEnd) {
    return `Term end date (${input.endDate}) cannot be later than the academic session end (${input.yearEnd}).`;
  }

  const midStart = normalizeOptionalDate(input.midtermBreakStart);
  const midEnd = normalizeOptionalDate(input.midtermBreakEnd);
  if ((midStart && !midEnd) || (!midStart && midEnd)) {
    return 'Please provide both start and end dates for the midterm break (or leave both blank).';
  }
  if (midStart && midEnd) {
    if (!isValidDateStr(midStart) || !isValidDateStr(midEnd)) {
      return 'Midterm break dates are invalid.';
    }
    if (midEnd < midStart) {
      return 'Midterm break end date cannot be earlier than its start date.';
    }
    if (midStart < input.startDate || midEnd > input.endDate) {
      return 'Midterm break must fall within the term start and end dates.';
    }
  }

  const examStart = normalizeOptionalDate(input.examWindowStart);
  const examEnd = normalizeOptionalDate(input.examWindowEnd);
  if ((examStart && !examEnd) || (!examStart && examEnd)) {
    return 'Please provide both start and end dates for the exam window (or leave both blank).';
  }
  if (examStart && examEnd) {
    if (!isValidDateStr(examStart) || !isValidDateStr(examEnd)) {
      return 'Exam window dates are invalid.';
    }
    if (examEnd < examStart) {
      return 'Exam window end date cannot be earlier than its start date.';
    }
    if (examStart < input.startDate || examEnd > input.endDate) {
      return 'Exam window must fall within the term start and end dates.';
    }
  }

  const markOpen = normalizeOptionalDate(input.markEntryOpenDate);
  const markClose = normalizeOptionalDate(input.markEntryDeadline);
  if (markOpen && !isValidDateStr(markOpen)) return 'Mark entry open date is invalid.';
  if (markClose && !isValidDateStr(markClose)) return 'Mark entry deadline is invalid.';
  if (markOpen && markClose && markClose < markOpen) {
    return 'Mark entry deadline cannot be earlier than the mark entry open date.';
  }

  return null;
}

function revalidateAcademicPaths(tenantSlug: string): void {
  revalidatePath(`/${tenantSlug}/admin/academics/terms`);
  revalidatePath(`/${tenantSlug}/admin/academics/years`);
  revalidatePath(`/${tenantSlug}/admin/academics/calendar`);
  revalidatePath(`/${tenantSlug}/admin/academics/offerings`);
  revalidatePath(`/${tenantSlug}/admin/academics`);
  revalidatePath(`/${tenantSlug}/admin/settings`);
}

async function requireRead(tenantSlug: string) {
  return authorizeServerAction({
    permission: 'students.records.view',
    requestedTenantSlug: tenantSlug,
  });
}

async function requireManage(tenantSlug: string) {
  return authorizeServerAction({
    permission: 'calendar.events.manage',
    requestedTenantSlug: tenantSlug,
  });
}

async function logAcademicAudit(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  actorId: string,
  action: string,
  entity: string,
  entityId: string | null,
  newValues: Record<string, unknown>
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO public.academic_audit_logs (tenant_id, actor_id, action, entity, entity_id, new_values)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [tenantId, actorId, action, entity, entityId, JSON.stringify(newValues)]
    );
  } catch {
    // Do not block primary workflow if audit table is unavailable
  }
}

async function fetchLinkedCountsMap(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  termIds: string[]
): Promise<Record<string, TermLinkedRecords>> {
  const map: Record<string, TermLinkedRecords> = {};
  for (const id of termIds) {
    map[id] = { ...EMPTY_LINKED_RECORDS };
  }
  if (termIds.length === 0) return map;

  const queries: Array<{ key: keyof TermLinkedRecords; sql: string }> = [
    { key: 'grades', sql: `SELECT term_id, COUNT(*)::int AS cnt FROM public.grades WHERE tenant_id = $1 AND term_id = ANY($2::uuid[]) GROUP BY term_id` },
    { key: 'fee_invoices', sql: `SELECT term_id, COUNT(*)::int AS cnt FROM public.fee_invoices WHERE tenant_id = $1 AND term_id = ANY($2::uuid[]) GROUP BY term_id` },
    { key: 'term_offerings', sql: `SELECT term_id, COUNT(*)::int AS cnt FROM public.term_offerings WHERE tenant_id = $1 AND term_id = ANY($2::uuid[]) GROUP BY term_id` },
    { key: 'exam_sessions', sql: `SELECT term_id, COUNT(*)::int AS cnt FROM public.exam_sessions WHERE tenant_id = $1 AND term_id = ANY($2::uuid[]) GROUP BY term_id` },
    { key: 'calendar_events', sql: `SELECT term_id, COUNT(*)::int AS cnt FROM public.academic_calendar_events WHERE tenant_id = $1 AND term_id = ANY($2::uuid[]) GROUP BY term_id` },
    { key: 'timetables', sql: `SELECT term_id, COUNT(*)::int AS cnt FROM public.timetables WHERE tenant_id = $1 AND term_id = ANY($2::uuid[]) GROUP BY term_id` },
  ];

  await Promise.all(
    queries.map(async ({ key, sql }) => {
      try {
        const res = await pool.query(sql, [tenantId, termIds]);
        for (const row of res.rows) {
          if (row.term_id && map[row.term_id]) {
            map[row.term_id][key] = Number(row.cnt) || 0;
          }
        }
      } catch {
        // Optional table or column may not exist in older schemas
      }
    })
  );

  return map;
}

async function getSingleTermLinkedCounts(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  termId: string
): Promise<TermLinkedRecords> {
  const map = await fetchLinkedCountsMap(pool, tenantId, [termId]);
  return map[termId] || { ...EMPTY_LINKED_RECORDS };
}

async function checkTermOverlap(
  pool: NonNullable<ReturnType<typeof getPgPool>>,
  tenantId: string,
  academicYearId: string,
  startDate: string,
  endDate: string,
  excludeTermId?: string
): Promise<string | null> {
  const params: unknown[] = [tenantId, academicYearId, startDate, endDate];
  let sql = `
    SELECT name, start_date, end_date
      FROM public.terms
     WHERE tenant_id = $1
       AND academic_year_id = $2
       AND start_date <= $4::date
       AND end_date >= $3::date
  `;
  if (excludeTermId) {
    params.push(excludeTermId);
    sql += ` AND id <> $5`;
  }
  sql += ` LIMIT 1`;

  const res = await pool.query(sql, params);
  if (res.rows[0]) {
    const r = res.rows[0];
    return `Dates overlap with "${r.name}" (${formatDt(r.start_date)} to ${formatDt(r.end_date)}).`;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────
// Academic Sessions (Years)
// ─────────────────────────────────────────────────────────────

export async function getAcademicSessions(tenantSlug: string): Promise<{
  success: boolean;
  data: AcademicSessionRecord[];
  error?: string;
}> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) {
    return { success: false, data: [], error: auth.error };
  }
  const tenantId = auth.target.tenantId;

  try {
    const pool = getPgPool();
    if (pool) {
      const [yrRes, termsRes, enrollRes] = await Promise.all([
        pool.query(
          `SELECT id, tenant_id, name, start_date, end_date, is_current
             FROM public.academic_years
            WHERE tenant_id = $1
            ORDER BY start_date DESC`,
          [tenantId]
        ),
        pool
          .query(
            `SELECT id, academic_year_id, name, start_date, end_date, is_current, sort_order, status, is_locked
               FROM public.terms
              WHERE tenant_id = $1
              ORDER BY sort_order ASC, start_date ASC`,
            [tenantId]
          )
          .catch(() =>
            pool.query(
              `SELECT id, academic_year_id, name, start_date, end_date, is_current, sort_order
                 FROM public.terms
                WHERE tenant_id = $1
                ORDER BY sort_order ASC, start_date ASC`,
              [tenantId]
            )
          ),
        pool
          .query(
            `SELECT academic_year_id, COUNT(*)::int AS cnt
               FROM public.class_enrollments
              WHERE tenant_id = $1
              GROUP BY academic_year_id`,
            [tenantId]
          )
          .catch(() => ({ rows: [] as Array<{ academic_year_id: string; cnt: number }> })),
      ]);

      const enrollMap = new Map<string, number>();
      for (const r of enrollRes.rows) {
        enrollMap.set(r.academic_year_id, Number(r.cnt) || 0);
      }

      const formatted: AcademicSessionRecord[] = yrRes.rows.map((y) => ({
        id: y.id,
        tenant_id: y.tenant_id,
        name: y.name,
        start_date: formatDt(y.start_date),
        end_date: formatDt(y.end_date),
        is_current: !!y.is_current,
        enrollment_count: enrollMap.get(y.id) ?? 0,
        terms: termsRes.rows
          .filter((t) => t.academic_year_id === y.id)
          .map((t) => {
            const isLocked = Boolean(t.is_locked);
            const isCurrent = Boolean(t.is_current);
            return {
              id: t.id,
              name: t.name,
              start_date: formatDt(t.start_date),
              end_date: formatDt(t.end_date),
              is_current: isCurrent,
              status: normalizeTermStatus(t.status, isCurrent, isLocked),
              is_locked: isLocked,
              sort_order: Number(t.sort_order) || 1,
            };
          }),
      }));

      return { success: true, data: formatted };
    }

    // Authenticated Supabase RLS fallback
    const { data: years, error: yearsErr } = await auth.supabase
      .from('academic_years')
      .select('id, tenant_id, name, start_date, end_date, is_current')
      .eq('tenant_id', tenantId)
      .order('start_date', { ascending: false });

    if (yearsErr) {
      return { success: false, data: [], error: yearsErr.message };
    }

    const yearRows = (years || []) as Array<Record<string, unknown>>;
    const yearIds = yearRows.map((y) => String(y.id));
    let termRows: Array<Record<string, unknown>> = [];

    if (yearIds.length > 0) {
      const { data: tData } = await auth.supabase
        .from('terms')
        .select('id, academic_year_id, name, start_date, end_date, is_current, sort_order')
        .eq('tenant_id', tenantId)
        .in('academic_year_id', yearIds)
        .order('sort_order', { ascending: true });
      termRows = (tData || []) as Array<Record<string, unknown>>;
    }

    const formatted: AcademicSessionRecord[] = yearRows.map((y) => ({
      id: String(y.id),
      tenant_id: String(y.tenant_id),
      name: String(y.name),
      start_date: formatDt(y.start_date),
      end_date: formatDt(y.end_date),
      is_current: Boolean(y.is_current),
      enrollment_count: 0,
      terms: termRows
        .filter((t) => t.academic_year_id === y.id)
        .map((t) => {
          const isCurrent = Boolean(t.is_current);
          return {
            id: String(t.id),
            name: String(t.name),
            start_date: formatDt(t.start_date),
            end_date: formatDt(t.end_date),
            is_current: isCurrent,
            status: normalizeTermStatus(undefined, isCurrent, false),
            is_locked: false,
            sort_order: Number(t.sort_order) || 1,
          };
        }),
    }));

    return { success: true, data: formatted };
  } catch (err: unknown) {
    console.error('getAcademicSessions error:', err);
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Failed to load academic sessions.',
    };
  }
}

export async function createAcademicSession(
  tenantSlug: string,
  payload: AcademicSessionPayload
): Promise<{ success: boolean; session?: AcademicSessionRecord; error?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  const trimmedName = (payload.name || '').trim();
  if (!trimmedName) return { success: false, error: 'Academic session name is required.' };
  if (!isValidDateStr(payload.startDate) || !isValidDateStr(payload.endDate)) {
    return { success: false, error: 'Please provide valid session start and end dates.' };
  }
  if (payload.endDate < payload.startDate) {
    return { success: false, error: 'Session end date cannot be earlier than start date.' };
  }

  for (const t of payload.terms || []) {
    const errMsg = validateTermWindows({
      name: t.name,
      startDate: t.startDate,
      endDate: t.endDate,
      yearStart: payload.startDate,
      yearEnd: payload.endDate,
    });
    if (errMsg) return { success: false, error: errMsg };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (payload.isCurrent) {
      await client.query(`UPDATE public.academic_years SET is_current = false WHERE tenant_id = $1`, [tenantId]);
    }

    const yrRes = await client.query(
      `INSERT INTO public.academic_years (tenant_id, name, start_date, end_date, is_current)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, name) DO UPDATE SET
         start_date = EXCLUDED.start_date,
         end_date = EXCLUDED.end_date,
         is_current = EXCLUDED.is_current,
         updated_at = NOW()
       RETURNING id`,
      [tenantId, trimmedName, payload.startDate, payload.endDate, !!payload.isCurrent]
    );
    const targetId = yrRes.rows[0].id as string;

    if (payload.terms && payload.terms.length > 0) {
      const wantsCurrent = payload.terms.some((t, i) => Boolean(t.isCurrent) || (Boolean(payload.isCurrent) && i === 0));
      if (wantsCurrent) {
        await client.query(`UPDATE public.terms SET is_current = false WHERE tenant_id = $1`, [tenantId]);
      }

      for (let i = 0; i < payload.terms.length; i++) {
        const t = payload.terms[i];
        const isCurrent = Boolean(t.isCurrent) || (Boolean(payload.isCurrent) && i === 0 && !payload.terms.some(x => x.isCurrent));
        await client.query(
          `INSERT INTO public.terms (tenant_id, academic_year_id, name, start_date, end_date, is_current, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (academic_year_id, name) DO UPDATE SET
             start_date = EXCLUDED.start_date,
             end_date = EXCLUDED.end_date,
             is_current = EXCLUDED.is_current,
             sort_order = EXCLUDED.sort_order,
             updated_at = NOW()`,
          [tenantId, targetId, t.name.trim(), t.startDate, t.endDate, isCurrent, t.sortOrder || i + 1]
        );
      }
    }

    await client.query('COMMIT');
    await logAcademicAudit(pool, tenantId, auth.user.id, 'session.saved', 'academic_years', targetId, {
      name: trimmedName,
      start_date: payload.startDate,
      end_date: payload.endDate,
      is_current: Boolean(payload.isCurrent),
    });

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('createAcademicSession error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create academic session.',
    };
  } finally {
    client.release();
  }
}

export async function updateAcademicSession(
  tenantSlug: string,
  sessionId: string,
  payload: AcademicSessionPayload
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(sessionId)) return { success: false, error: 'Invalid academic session ID.' };

  const trimmedName = (payload.name || '').trim();
  if (!trimmedName) return { success: false, error: 'Academic session name is required.' };
  if (!isValidDateStr(payload.startDate) || !isValidDateStr(payload.endDate)) {
    return { success: false, error: 'Please provide valid session start and end dates.' };
  }
  if (payload.endDate < payload.startDate) {
    return { success: false, error: 'Session end date cannot be earlier than start date.' };
  }

  for (const t of payload.terms || []) {
    const errMsg = validateTermWindows({
      name: t.name,
      startDate: t.startDate,
      endDate: t.endDate,
      yearStart: payload.startDate,
      yearEnd: payload.endDate,
    });
    if (errMsg) return { success: false, error: errMsg };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const ownRes = await client.query(
      `SELECT id, is_current FROM public.academic_years WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [sessionId, tenantId]
    );
    if (ownRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Academic session not found.' };
    }

    const nextIsCurrent = payload.isCurrent !== undefined ? Boolean(payload.isCurrent) : Boolean(ownRes.rows[0].is_current);

    if (nextIsCurrent && !ownRes.rows[0].is_current) {
      await client.query(`UPDATE public.academic_years SET is_current = false WHERE tenant_id = $1`, [tenantId]);
    }

    await client.query(
      `UPDATE public.academic_years
          SET name = $1, start_date = $2, end_date = $3, is_current = $4, updated_at = NOW()
        WHERE id = $5 AND tenant_id = $6`,
      [trimmedName, payload.startDate, payload.endDate, nextIsCurrent, sessionId, tenantId]
    );

    if (payload.terms && payload.terms.length > 0) {
      // Reject duplicate term names inside the payload
      const seenNames = new Set<string>();
      for (const t of payload.terms) {
        const key = t.name.trim().toLowerCase();
        if (seenNames.has(key)) {
          await client.query('ROLLBACK');
          return { success: false, error: `Duplicate term name "${t.name.trim()}" in the same session.` };
        }
        seenNames.add(key);
      }

      const explicitlySettingCurrent = payload.terms.some(t => t.isCurrent === true);
      if (explicitlySettingCurrent) {
        await client.query(`UPDATE public.terms SET is_current = false WHERE tenant_id = $1`, [tenantId]);
      }

      for (let i = 0; i < payload.terms.length; i++) {
        const t = payload.terms[i];
        const termName = t.name.trim();
        const sortOrder = t.sortOrder || i + 1;

        if (t.id && isValidUuid(t.id)) {
          const existingTerm = await client.query(
            `SELECT id, is_current FROM public.terms WHERE id = $1 AND tenant_id = $2 AND academic_year_id = $3 LIMIT 1`,
            [t.id, tenantId, sessionId]
          );
          if (existingTerm.rows.length > 0) {
            const termCurrent =
              t.isCurrent !== undefined ? Boolean(t.isCurrent) : Boolean(existingTerm.rows[0].is_current);
            await client.query(
              `UPDATE public.terms
                  SET name = $1, start_date = $2, end_date = $3, is_current = $4, sort_order = $5, updated_at = NOW()
                WHERE id = $6 AND tenant_id = $7 AND academic_year_id = $8`,
              [termName, t.startDate, t.endDate, termCurrent, sortOrder, t.id, tenantId, sessionId]
            );
            continue;
          }
        }

        await client.query(
          `INSERT INTO public.terms (tenant_id, academic_year_id, name, start_date, end_date, is_current, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (academic_year_id, name) DO UPDATE SET
             start_date = EXCLUDED.start_date,
             end_date = EXCLUDED.end_date,
             is_current = EXCLUDED.is_current,
             sort_order = EXCLUDED.sort_order,
             updated_at = NOW()`,
          [tenantId, sessionId, termName, t.startDate, t.endDate, Boolean(t.isCurrent), sortOrder]
        );
      }
    }

    await client.query('COMMIT');
    await logAcademicAudit(pool, tenantId, auth.user.id, 'session.updated', 'academic_years', sessionId, {
      name: trimmedName,
      start_date: payload.startDate,
      end_date: payload.endDate,
      is_current: nextIsCurrent,
    });

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('updateAcademicSession error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update academic session.',
    };
  } finally {
    client.release();
  }
}

export async function deleteAcademicSession(
  tenantSlug: string,
  sessionId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(sessionId)) return { success: false, error: 'Invalid academic session ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    const termsRes = await pool.query(
      `SELECT id FROM public.terms WHERE tenant_id = $1 AND academic_year_id = $2`,
      [tenantId, sessionId]
    );
    const termIds = termsRes.rows.map(r => String(r.id));
    if (termIds.length > 0) {
      const countsMap = await fetchLinkedCountsMap(pool, tenantId, termIds);
      const totals = Object.values(countsMap).reduce(
        (acc, c) => ({
          grades: acc.grades + c.grades,
          fee_invoices: acc.fee_invoices + c.fee_invoices,
          term_offerings: acc.term_offerings + c.term_offerings,
          exam_sessions: acc.exam_sessions + c.exam_sessions,
        }),
        { grades: 0, fee_invoices: 0, term_offerings: 0, exam_sessions: 0 }
      );
      if (totals.grades + totals.fee_invoices + totals.term_offerings + totals.exam_sessions > 0) {
        return {
          success: false,
          error:
            'Cannot delete this session because its terms have linked grades, fee invoices, offerings, or exam sessions.',
        };
      }
    }

    const del = await pool.query(
      `DELETE FROM public.academic_years WHERE id = $1 AND tenant_id = $2 RETURNING name`,
      [sessionId, tenantId]
    );
    if (del.rows.length === 0) {
      return { success: false, error: 'Academic session not found.' };
    }

    await logAcademicAudit(pool, tenantId, auth.user.id, 'session.deleted', 'academic_years', sessionId, {
      name: del.rows[0].name,
    });

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    console.error('deleteAcademicSession error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete academic session.',
    };
  }
}

export async function setActiveAcademicSession(
  tenantSlug: string,
  sessionId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(sessionId)) return { success: false, error: 'Invalid academic session ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ownRes = await client.query(
      `SELECT name FROM public.academic_years WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [sessionId, tenantId]
    );
    if (ownRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Academic session not found.' };
    }

    await client.query(`UPDATE public.academic_years SET is_current = false WHERE tenant_id = $1`, [tenantId]);
    await client.query(`UPDATE public.academic_years SET is_current = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`, [
      sessionId,
      tenantId,
    ]);
    await client.query('COMMIT');

    await logAcademicAudit(pool, tenantId, auth.user.id, 'session.activated', 'academic_years', sessionId, {
      name: ownRes.rows[0].name,
    });

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('setActiveAcademicSession error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to activate academic session.',
    };
  } finally {
    client.release();
  }
}

// ─────────────────────────────────────────────────────────────
// Terms Management
// ─────────────────────────────────────────────────────────────

export async function getAllTerms(
  tenantSlug: string,
  academicYearId?: string
): Promise<{
  success: boolean;
  data: DetailedTermRecord[];
  migrationNotice?: string;
  error?: string;
}> {
  const auth = await requireRead(tenantSlug);
  if (!auth.ok) {
    return { success: false, data: [], error: auth.error };
  }
  const tenantId = auth.target.tenantId;
  const filterYearId = academicYearId && isValidUuid(academicYearId) ? academicYearId.trim() : null;

  try {
    const pool = getPgPool();
    if (pool) {
      let hasExtendedCols = true;
      let rows: Array<Record<string, unknown>> = [];

      const params: unknown[] = [tenantId];
      const yearClause = filterYearId ? ` AND t.academic_year_id = $2` : '';
      if (filterYearId) params.push(filterYearId);

      try {
        const res = await pool.query(
          `SELECT t.id, t.tenant_id, t.academic_year_id, t.name, t.start_date, t.end_date,
                  t.is_current, t.sort_order, t.status,
                  t.midterm_break_start, t.midterm_break_end,
                  t.exam_window_start, t.exam_window_end,
                  t.mark_entry_open_date, t.mark_entry_deadline,
                  t.is_locked, t.locked_at, t.notes,
                  ay.name AS academic_year_name,
                  ay.start_date AS academic_year_start_date,
                  ay.end_date AS academic_year_end_date
             FROM public.terms t
             LEFT JOIN public.academic_years ay ON t.academic_year_id = ay.id AND ay.tenant_id = t.tenant_id
            WHERE t.tenant_id = $1${yearClause}
            ORDER BY ay.start_date DESC NULLS LAST, t.sort_order ASC, t.start_date ASC`,
          params
        );
        rows = res.rows;
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        hasExtendedCols = false;
        const res = await pool.query(
          `SELECT t.id, t.tenant_id, t.academic_year_id, t.name, t.start_date, t.end_date,
                  t.is_current, t.sort_order,
                  ay.name AS academic_year_name,
                  ay.start_date AS academic_year_start_date,
                  ay.end_date AS academic_year_end_date
             FROM public.terms t
             LEFT JOIN public.academic_years ay ON t.academic_year_id = ay.id AND ay.tenant_id = t.tenant_id
            WHERE t.tenant_id = $1${yearClause}
            ORDER BY ay.start_date DESC NULLS LAST, t.sort_order ASC, t.start_date ASC`,
          params
        );
        rows = res.rows;
      }

      const termIds = rows.map((r) => String(r.id));
      const linkedMap = await fetchLinkedCountsMap(pool, tenantId, termIds);

      const formatted: DetailedTermRecord[] = rows.map((t) => {
        const isCurrent = Boolean(t.is_current);
        const isLocked = Boolean(t.is_locked);
        const id = String(t.id);
        return {
          id,
          tenant_id: String(t.tenant_id),
          academic_year_id: String(t.academic_year_id),
          academic_year_name: String(t.academic_year_name || 'Unknown Session'),
          academic_year_start_date: formatDt(t.academic_year_start_date),
          academic_year_end_date: formatDt(t.academic_year_end_date),
          name: String(t.name),
          start_date: formatDt(t.start_date),
          end_date: formatDt(t.end_date),
          is_current: isCurrent,
          sort_order: Number(t.sort_order) || 1,
          status: normalizeTermStatus(t.status, isCurrent, isLocked),
          midterm_break_start: formatNullableDt(t.midterm_break_start),
          midterm_break_end: formatNullableDt(t.midterm_break_end),
          exam_window_start: formatNullableDt(t.exam_window_start),
          exam_window_end: formatNullableDt(t.exam_window_end),
          mark_entry_open_date: formatNullableDt(t.mark_entry_open_date),
          mark_entry_deadline: formatNullableDt(t.mark_entry_deadline),
          is_locked: isLocked,
          locked_at: formatNullableIso(t.locked_at),
          notes: t.notes ? String(t.notes) : null,
          linked_records: linkedMap[id] || { ...EMPTY_LINKED_RECORDS },
        };
      });

      return {
        success: true,
        data: formatted,
        migrationNotice: hasExtendedCols ? undefined : MIGRATION_HINT,
      };
    }

    // Authenticated Supabase RLS fallback (avoid embedded academic_years join due to composite tenant FKs)
    let query = auth.supabase
      .from('terms')
      .select('id, tenant_id, academic_year_id, name, start_date, end_date, is_current, sort_order')
      .eq('tenant_id', tenantId);

    if (filterYearId) {
      query = query.eq('academic_year_id', filterYearId);
    }

    const { data: terms, error } = await query.order('start_date', { ascending: false });
    if (error) {
      return { success: false, data: [], error: error.message };
    }

    const termRows = (terms || []) as Array<Record<string, unknown>>;
    const yearIds = Array.from(
      new Set(
        termRows
          .map((t) => (typeof t.academic_year_id === 'string' ? t.academic_year_id : ''))
          .filter(Boolean)
      )
    );
    const yearMap = new Map<string, { name?: string; start_date?: string; end_date?: string }>();
    if (yearIds.length > 0) {
      const { data: yearRows } = await auth.supabase
        .from('academic_years')
        .select('id, name, start_date, end_date')
        .eq('tenant_id', tenantId)
        .in('id', yearIds);
      for (const y of yearRows || []) {
        yearMap.set(String(y.id), y);
      }
    }

    const formatted: DetailedTermRecord[] = termRows.map((t) => {
      const yearId = String(t.academic_year_id || '');
      const yr = yearMap.get(yearId) || null;
      const isCurrent = Boolean(t.is_current);
      return {
        id: String(t.id),
        tenant_id: String(t.tenant_id),
        academic_year_id: yearId,
        academic_year_name: yr?.name || 'Unknown Session',
        academic_year_start_date: formatDt(yr?.start_date),
        academic_year_end_date: formatDt(yr?.end_date),
        name: String(t.name),
        start_date: formatDt(t.start_date),
        end_date: formatDt(t.end_date),
        is_current: isCurrent,
        sort_order: Number(t.sort_order) || 1,
        status: normalizeTermStatus(undefined, isCurrent, false),
        midterm_break_start: null,
        midterm_break_end: null,
        exam_window_start: null,
        exam_window_end: null,
        mark_entry_open_date: null,
        mark_entry_deadline: null,
        is_locked: false,
        locked_at: null,
        notes: null,
        linked_records: { ...EMPTY_LINKED_RECORDS },
      };
    });

    return { success: true, data: formatted };
  } catch (err: unknown) {
    console.error('getAllTerms error:', err);
    return {
      success: false,
      data: [],
      error: err instanceof Error ? err.message : 'Failed to load academic terms.',
    };
  }
}

export async function createSingleTerm(
  tenantSlug: string,
  payload: SingleTermInput
): Promise<{ success: boolean; error?: string; migrationNotice?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(payload.academicYearId)) {
    return { success: false, error: 'Please select a valid parent academic session.' };
  }

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    // 1. Verify parent academic year belongs to this tenant
    const yrRes = await client.query(
      `SELECT id, name, start_date, end_date
         FROM public.academic_years
        WHERE id = $1 AND tenant_id = $2
        LIMIT 1`,
      [payload.academicYearId, tenantId]
    );
    if (yrRes.rows.length === 0) {
      return { success: false, error: 'Selected academic session was not found for this school.' };
    }
    const yearRow = yrRes.rows[0];
    const yearStart = formatDt(yearRow.start_date);
    const yearEnd = formatDt(yearRow.end_date);

    // 2. Validate dates & schedule windows
    const validationErr = validateTermWindows({
      name: payload.name,
      startDate: payload.startDate,
      endDate: payload.endDate,
      yearStart,
      yearEnd,
      midtermBreakStart: payload.midtermBreakStart,
      midtermBreakEnd: payload.midtermBreakEnd,
      examWindowStart: payload.examWindowStart,
      examWindowEnd: payload.examWindowEnd,
      markEntryOpenDate: payload.markEntryOpenDate,
      markEntryDeadline: payload.markEntryDeadline,
    });
    if (validationErr) return { success: false, error: validationErr };

    const trimmedName = payload.name.trim();

    // 3. Reject duplicate term name in the same session (no silent overwrite)
    const dupRes = await client.query(
      `SELECT id FROM public.terms
        WHERE tenant_id = $1 AND academic_year_id = $2 AND LOWER(name) = LOWER($3)
        LIMIT 1`,
      [tenantId, payload.academicYearId, trimmedName]
    );
    if (dupRes.rows.length > 0) {
      return {
        success: false,
        error: `A term named "${trimmedName}" already exists in ${yearRow.name}. Edit the existing term instead.`,
      };
    }

    // 4. Reject overlapping term dates in the same session
    const overlapErr = await checkTermOverlap(pool, tenantId, payload.academicYearId, payload.startDate, payload.endDate);
    if (overlapErr) return { success: false, error: overlapErr };

    // 5. Compute default next sort_order if omitted
    let sortOrder = Number(payload.sortOrder);
    if (!Number.isInteger(sortOrder) || sortOrder < 1) {
      const ordRes = await client.query(
        `SELECT COALESCE(MAX(sort_order), 0)::int + 1 AS next_order
           FROM public.terms
          WHERE tenant_id = $1 AND academic_year_id = $2`,
        [tenantId, payload.academicYearId]
      );
      sortOrder = Number(ordRes.rows[0]?.next_order) || 1;
    }

    const isCurrent = Boolean(payload.isCurrent);
    const status: TermStatus = isCurrent
      ? 'active'
      : payload.status && payload.status !== 'locked'
        ? payload.status
        : 'upcoming';

    await client.query('BEGIN');

    if (isCurrent) {
      await client.query(`UPDATE public.terms SET is_current = false WHERE tenant_id = $1`, [tenantId]);
      await client.query(`UPDATE public.academic_years SET is_current = false WHERE tenant_id = $1`, [tenantId]);
      await client.query(`UPDATE public.academic_years SET is_current = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`, [
        payload.academicYearId,
        tenantId,
      ]);
    }

    let createdId: string | null = null;
    let migrationNotice: string | undefined;

    try {
      const ins = await client.query(
        `INSERT INTO public.terms (
           tenant_id, academic_year_id, name, start_date, end_date,
           is_current, sort_order, status,
           midterm_break_start, midterm_break_end,
           exam_window_start, exam_window_end,
           mark_entry_open_date, mark_entry_deadline,
           notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING id`,
        [
          tenantId,
          payload.academicYearId,
          trimmedName,
          payload.startDate,
          payload.endDate,
          isCurrent,
          sortOrder,
          status,
          normalizeOptionalDate(payload.midtermBreakStart),
          normalizeOptionalDate(payload.midtermBreakEnd),
          normalizeOptionalDate(payload.examWindowStart),
          normalizeOptionalDate(payload.examWindowEnd),
          normalizeOptionalDate(payload.markEntryOpenDate),
          normalizeOptionalDate(payload.markEntryDeadline),
          payload.notes?.trim() || null,
        ]
      );
      createdId = ins.rows[0]?.id ?? null;
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      migrationNotice = MIGRATION_HINT;
      const ins = await client.query(
        `INSERT INTO public.terms (tenant_id, academic_year_id, name, start_date, end_date, is_current, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING id`,
        [tenantId, payload.academicYearId, trimmedName, payload.startDate, payload.endDate, isCurrent, sortOrder]
      );
      createdId = ins.rows[0]?.id ?? null;
    }

    await client.query('COMMIT');

    await logAcademicAudit(pool, tenantId, auth.user.id, 'term.created', 'terms', createdId, {
      name: trimmedName,
      academic_year: yearRow.name,
      start_date: payload.startDate,
      end_date: payload.endDate,
      is_current: isCurrent,
      sort_order: sortOrder,
    });

    revalidateAcademicPaths(tenantSlug);
    return { success: true, migrationNotice };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('createSingleTerm error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to create term.',
    };
  } finally {
    client.release();
  }
}

export async function updateSingleTerm(
  tenantSlug: string,
  termId: string,
  payload: UpdateTermInput
): Promise<{ success: boolean; error?: string; migrationNotice?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(termId)) return { success: false, error: 'Invalid term ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    let existing: Record<string, unknown> | undefined;
    let hasExtendedCols = true;

    try {
      const res = await client.query(
        `SELECT t.id, t.academic_year_id, t.name, t.start_date, t.end_date,
                t.is_current, t.sort_order, t.status, t.is_locked,
                ay.start_date AS year_start, ay.end_date AS year_end
           FROM public.terms t
           JOIN public.academic_years ay ON ay.id = t.academic_year_id AND ay.tenant_id = t.tenant_id
          WHERE t.id = $1 AND t.tenant_id = $2
          LIMIT 1`,
        [termId, tenantId]
      );
      existing = res.rows[0];
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      hasExtendedCols = false;
      const res = await client.query(
        `SELECT t.id, t.academic_year_id, t.name, t.start_date, t.end_date,
                t.is_current, t.sort_order,
                ay.start_date AS year_start, ay.end_date AS year_end
           FROM public.terms t
           JOIN public.academic_years ay ON ay.id = t.academic_year_id AND ay.tenant_id = t.tenant_id
          WHERE t.id = $1 AND t.tenant_id = $2
          LIMIT 1`,
        [termId, tenantId]
      );
      existing = res.rows[0];
    }

    if (!existing) {
      return { success: false, error: 'Term not found.' };
    }

    if (Boolean(existing.is_locked)) {
      return {
        success: false,
        error: 'This term is locked for mark entry. Unlock it before editing its schedule.',
      };
    }

    const validationErr = validateTermWindows({
      name: payload.name,
      startDate: payload.startDate,
      endDate: payload.endDate,
      yearStart: formatDt(existing.year_start),
      yearEnd: formatDt(existing.year_end),
      midtermBreakStart: payload.midtermBreakStart,
      midtermBreakEnd: payload.midtermBreakEnd,
      examWindowStart: payload.examWindowStart,
      examWindowEnd: payload.examWindowEnd,
      markEntryOpenDate: payload.markEntryOpenDate,
      markEntryDeadline: payload.markEntryDeadline,
    });
    if (validationErr) return { success: false, error: validationErr };

    const trimmedName = payload.name.trim();
    const academicYearId = String(existing.academic_year_id);

    // Reject duplicate name within the same academic session
    const dupRes = await client.query(
      `SELECT id FROM public.terms
        WHERE tenant_id = $1 AND academic_year_id = $2 AND LOWER(name) = LOWER($3) AND id <> $4
        LIMIT 1`,
      [tenantId, academicYearId, trimmedName, termId]
    );
    if (dupRes.rows.length > 0) {
      return {
        success: false,
        error: `Another term named "${trimmedName}" already exists in this academic session.`,
      };
    }

    // Reject overlapping term dates within the same academic session
    const overlapErr = await checkTermOverlap(pool, tenantId, academicYearId, payload.startDate, payload.endDate, termId);
    if (overlapErr) return { success: false, error: overlapErr };

    // Preserve existing values when omitted
    const nextSortOrder =
      payload.sortOrder !== undefined && Number.isInteger(Number(payload.sortOrder)) && Number(payload.sortOrder) >= 1
        ? Number(payload.sortOrder)
        : Number(existing.sort_order) || 1;
    const nextIsCurrent = payload.isCurrent !== undefined ? Boolean(payload.isCurrent) : Boolean(existing.is_current);
    const nextStatus: TermStatus = nextIsCurrent
      ? 'active'
      : payload.status && payload.status !== 'locked'
        ? payload.status
        : normalizeTermStatus(existing.status, false, false);

    await client.query('BEGIN');

    if (nextIsCurrent && !existing.is_current) {
      await client.query(`UPDATE public.terms SET is_current = false WHERE tenant_id = $1`, [tenantId]);
      await client.query(`UPDATE public.academic_years SET is_current = false WHERE tenant_id = $1`, [tenantId]);
      await client.query(`UPDATE public.academic_years SET is_current = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`, [
        academicYearId,
        tenantId,
      ]);
    }

    let migrationNotice: string | undefined;
    if (hasExtendedCols) {
      await client.query(
        `UPDATE public.terms
            SET name = $1,
                start_date = $2,
                end_date = $3,
                is_current = $4,
                sort_order = $5,
                status = $6,
                midterm_break_start = $7,
                midterm_break_end = $8,
                exam_window_start = $9,
                exam_window_end = $10,
                mark_entry_open_date = $11,
                mark_entry_deadline = $12,
                notes = $13,
                updated_at = NOW()
          WHERE id = $14 AND tenant_id = $15`,
        [
          trimmedName,
          payload.startDate,
          payload.endDate,
          nextIsCurrent,
          nextSortOrder,
          nextStatus,
          normalizeOptionalDate(payload.midtermBreakStart),
          normalizeOptionalDate(payload.midtermBreakEnd),
          normalizeOptionalDate(payload.examWindowStart),
          normalizeOptionalDate(payload.examWindowEnd),
          normalizeOptionalDate(payload.markEntryOpenDate),
          normalizeOptionalDate(payload.markEntryDeadline),
          payload.notes?.trim() || null,
          termId,
          tenantId,
        ]
      );
    } else {
      migrationNotice = MIGRATION_HINT;
      await client.query(
        `UPDATE public.terms
            SET name = $1,
                start_date = $2,
                end_date = $3,
                is_current = $4,
                sort_order = $5,
                updated_at = NOW()
          WHERE id = $6 AND tenant_id = $7`,
        [trimmedName, payload.startDate, payload.endDate, nextIsCurrent, nextSortOrder, termId, tenantId]
      );
    }

    await client.query('COMMIT');

    await logAcademicAudit(pool, tenantId, auth.user.id, 'term.updated', 'terms', termId, {
      name: trimmedName,
      start_date: payload.startDate,
      end_date: payload.endDate,
      sort_order: nextSortOrder,
      is_current: nextIsCurrent,
      status: nextStatus,
    });

    revalidateAcademicPaths(tenantSlug);
    return { success: true, migrationNotice };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('updateSingleTerm error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update term.',
    };
  } finally {
    client.release();
  }
}

export async function setTermLockStatus(
  tenantSlug: string,
  termId: string,
  locked: boolean
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(termId)) return { success: false, error: 'Invalid term ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    const existingRes = await pool.query(
      `SELECT id, name, is_current FROM public.terms WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [termId, tenantId]
    );
    if (existingRes.rows.length === 0) {
      return { success: false, error: 'Term not found.' };
    }
    const existing = existingRes.rows[0];
    const nextStatus: TermStatus = locked ? 'locked' : existing.is_current ? 'active' : 'closed';

    await pool.query(
      `UPDATE public.terms
          SET is_locked = $1,
              locked_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
              locked_by = CASE WHEN $1 THEN $2::uuid ELSE NULL END,
              status = $3,
              updated_at = NOW()
        WHERE id = $4 AND tenant_id = $5`,
      [locked, auth.user.id, nextStatus, termId, tenantId]
    );

    await logAcademicAudit(
      pool,
      tenantId,
      auth.user.id,
      locked ? 'term.locked' : 'term.unlocked',
      'terms',
      termId,
      { name: existing.name, status: nextStatus }
    );

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    if (isMissingSchemaError(err)) {
      return { success: false, error: MIGRATION_HINT };
    }
    console.error('setTermLockStatus error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update term lock status.',
    };
  }
}

export async function deleteSingleTerm(
  tenantSlug: string,
  termId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(termId)) return { success: false, error: 'Invalid term ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  try {
    let existing: { id: string; name: string; is_locked?: boolean } | undefined;
    try {
      const res = await pool.query(
        `SELECT id, name, is_locked FROM public.terms WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [termId, tenantId]
      );
      existing = res.rows[0];
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      const res = await pool.query(
        `SELECT id, name FROM public.terms WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [termId, tenantId]
      );
      existing = res.rows[0];
    }

    if (!existing) {
      return { success: false, error: 'Term not found.' };
    }
    if (existing.is_locked) {
      return { success: false, error: 'This term is locked. Unlock it before deleting.' };
    }

    const counts = await getSingleTermLinkedCounts(pool, tenantId, termId);
    const blockers: string[] = [];
    if (counts.grades > 0) blockers.push(`${counts.grades} grade record${counts.grades === 1 ? '' : 's'}`);
    if (counts.fee_invoices > 0) blockers.push(`${counts.fee_invoices} fee invoice${counts.fee_invoices === 1 ? '' : 's'}`);
    if (counts.term_offerings > 0) blockers.push(`${counts.term_offerings} term offering${counts.term_offerings === 1 ? '' : 's'}`);
    if (counts.exam_sessions > 0) blockers.push(`${counts.exam_sessions} exam session${counts.exam_sessions === 1 ? '' : 's'}`);

    if (blockers.length > 0) {
      return {
        success: false,
        error: `Cannot delete "${existing.name}" because it is linked to ${blockers.join(', ')}. Close or lock the term instead to protect historical records.`,
      };
    }

    await pool.query(`DELETE FROM public.terms WHERE id = $1 AND tenant_id = $2`, [termId, tenantId]);

    await logAcademicAudit(pool, tenantId, auth.user.id, 'term.deleted', 'terms', termId, {
      name: existing.name,
    });

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    console.error('deleteSingleTerm error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete term.',
    };
  }
}

export async function setActiveSingleTerm(
  tenantSlug: string,
  termId: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(termId)) return { success: false, error: 'Invalid term ID.' };

  const pool = getPgPool();
  if (!pool) return { success: false, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const targetRes = await client.query(
      `SELECT id, name, academic_year_id FROM public.terms WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [termId, tenantId]
    );
    if (targetRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { success: false, error: 'Term not found.' };
    }
    const target = targetRes.rows[0];

    await client.query(`UPDATE public.terms SET is_current = false WHERE tenant_id = $1`, [tenantId]);
    await client.query(`UPDATE public.academic_years SET is_current = false WHERE tenant_id = $1`, [tenantId]);
    await client.query(
      `UPDATE public.academic_years SET is_current = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
      [target.academic_year_id, tenantId]
    );

    try {
      await client.query(
        `UPDATE public.terms
            SET is_current = true,
                status = CASE WHEN is_locked THEN 'locked' ELSE 'active' END,
                updated_at = NOW()
          WHERE id = $1 AND tenant_id = $2`,
        [termId, tenantId]
      );
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      await client.query(
        `UPDATE public.terms SET is_current = true, updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
        [termId, tenantId]
      );
    }

    await client.query('COMMIT');

    await logAcademicAudit(pool, tenantId, auth.user.id, 'term.activated', 'terms', termId, {
      name: target.name,
    });

    revalidateAcademicPaths(tenantSlug);
    return { success: true };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('setActiveSingleTerm error:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to activate term.',
    };
  } finally {
    client.release();
  }
}

export async function getSimpleAcademicYears(
  tenantSlug: string
): Promise<{ id: string; name: string; is_current: boolean }[]> {
  try {
    const res = await getAcademicSessions(tenantSlug);
    if (!res.success || !res.data) return [];
    return res.data.map((y) => ({ id: y.id, name: y.name, is_current: y.is_current }));
  } catch (err) {
    console.error('getSimpleAcademicYears error:', err);
    return [];
  }
}

// ─────────────────────────────────────────────────────────────
// Academic Structure Blueprint Generator
// ─────────────────────────────────────────────────────────────

export interface GradeStructureInput {
  level: string;
  streams: string[];
  sectionsPerStream: number;
}

export interface GenerateStructureResult {
  success: boolean;
  classesCreated: number;
  classesReused: number;
  sectionsCreated: number;
  sectionsReused: number;
  totalSections: number;
  error?: string;
}

function inferSchoolLevel(className: string): string {
  const upper = className.toUpperCase();
  if (upper.includes('JSS') || upper.includes('JUNIOR')) return 'Junior Secondary';
  if (upper.includes('SS') || upper.includes('SENIOR') || upper.includes('GRADE 10') || upper.includes('GRADE 11') || upper.includes('GRADE 12')) {
    return 'Senior Secondary';
  }
  if (upper.includes('NURSERY') || upper.includes('KG') || upper.includes('PRE')) return 'Pre-Primary';
  return 'Primary';
}

export async function generateAcademicStructure(
  tenantSlug: string,
  academicYearId: string,
  structures: GradeStructureInput[]
): Promise<GenerateStructureResult> {
  const empty: GenerateStructureResult = {
    success: false,
    classesCreated: 0,
    classesReused: 0,
    sectionsCreated: 0,
    sectionsReused: 0,
    totalSections: 0,
  };

  const auth = await requireManage(tenantSlug);
  if (!auth.ok) return { ...empty, error: auth.error };

  const tenantId = auth.target.tenantId;
  if (!isValidUuid(academicYearId)) {
    return { ...empty, error: 'Please select a valid academic session.' };
  }
  if (!Array.isArray(structures) || structures.length === 0) {
    return { ...empty, error: 'Add at least one grade level before generating.' };
  }

  for (const s of structures) {
    if (!s.level || !s.level.trim()) {
      return { ...empty, error: 'Every grade level must have a name.' };
    }
    if (!Array.isArray(s.streams) || s.streams.length === 0) {
      return { ...empty, error: `Select at least one stream for "${s.level.trim()}".` };
    }
    const count = Number(s.sectionsPerStream);
    if (!Number.isInteger(count) || count < 1 || count > 20) {
      return { ...empty, error: `Sections per stream for "${s.level.trim()}" must be between 1 and 20.` };
    }
  }

  const pool = getPgPool();
  if (!pool) return { ...empty, error: 'Database pool unavailable.' };

  const client = await pool.connect();
  try {
    const yrRes = await client.query(
      `SELECT id, name FROM public.academic_years WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [academicYearId, tenantId]
    );
    if (yrRes.rows.length === 0) {
      return { ...empty, error: 'Selected academic session was not found for this school.' };
    }

    await client.query('BEGIN');

    let hasLevelCol = true;
    try {
      await client.query(`SELECT level FROM public.classes WHERE tenant_id = $1 LIMIT 0`, [tenantId]);
    } catch {
      hasLevelCol = false;
    }

    let classesCreated = 0;
    let classesReused = 0;
    let sectionsCreated = 0;
    let sectionsReused = 0;

    for (let i = 0; i < structures.length; i++) {
      const item = structures[i];
      const className = item.level.trim();
      const shortName = className.replace(/\s+/g, '').slice(0, 10).toUpperCase();
      const schoolLevel = inferSchoolLevel(className);

      // Upsert or reuse class by (tenant_id, name)
      const existingCls = await client.query(
        `SELECT id FROM public.classes WHERE tenant_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1`,
        [tenantId, className]
      );

      let classId: string;
      if (existingCls.rows.length > 0) {
        classId = existingCls.rows[0].id as string;
        classesReused += 1;
      } else {
        const insCls = hasLevelCol
          ? await client.query(
              `INSERT INTO public.classes (tenant_id, name, short_name, level, sort_order, capacity)
               VALUES ($1, $2, $3, $4, $5, 40)
               RETURNING id`,
              [tenantId, className, shortName, schoolLevel, i + 1]
            )
          : await client.query(
              `INSERT INTO public.classes (tenant_id, name, short_name, sort_order, capacity)
               VALUES ($1, $2, $3, $4, 40)
               RETURNING id`,
              [tenantId, className, shortName, i + 1]
            );
        classId = insCls.rows[0].id as string;
        classesCreated += 1;
      }

      const uniqueStreams = Array.from(new Set(item.streams.map(st => st.trim()).filter(Boolean)));
      for (const stream of uniqueStreams) {
        for (let sIdx = 0; sIdx < item.sectionsPerStream; sIdx++) {
          const suffix = String.fromCharCode(65 + (sIdx % 26)) + (sIdx >= 26 ? String(Math.floor(sIdx / 26)) : '');
          const sectionName =
            item.sectionsPerStream === 1 && stream.toLowerCase() !== 'general'
              ? stream
              : stream.toLowerCase() === 'general'
                ? `Arm ${suffix}`
                : `${stream} ${suffix}`;

          const existingSec = await client.query(
            `SELECT id FROM public.sections WHERE tenant_id = $1 AND class_id = $2 AND LOWER(name) = LOWER($3) LIMIT 1`,
            [tenantId, classId, sectionName]
          );
          if (existingSec.rows.length > 0) {
            sectionsReused += 1;
          } else {
            await client.query(
              `INSERT INTO public.sections (tenant_id, class_id, name, capacity)
               VALUES ($1, $2, $3, 40)`,
              [tenantId, classId, sectionName]
            );
            sectionsCreated += 1;
          }
        }
      }
    }

    await client.query('COMMIT');

    await logAcademicAudit(pool, tenantId, auth.user.id, 'structure.generated', 'classes', null, {
      academic_year: yrRes.rows[0].name,
      classes_created: classesCreated,
      classes_reused: classesReused,
      sections_created: sectionsCreated,
      sections_reused: sectionsReused,
    });

    revalidateAcademicPaths(tenantSlug);
    revalidatePath(`/${tenantSlug}/admin/academics/classes`);
    revalidatePath(`/${tenantSlug}/admin/academics/streams`);

    return {
      success: true,
      classesCreated,
      classesReused,
      sectionsCreated,
      sectionsReused,
      totalSections: sectionsCreated + sectionsReused,
    };
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('generateAcademicStructure error:', err);
    return {
      ...empty,
      error: err instanceof Error ? err.message : 'Failed to generate academic structure.',
    };
  } finally {
    client.release();
  }
}
