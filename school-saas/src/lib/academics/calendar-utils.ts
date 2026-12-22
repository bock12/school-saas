import { csvCell } from '@/lib/academics/assessment-scoring';

export type CanonicalCalendarCategory =
  | 'Academic'
  | 'Holiday'
  | 'Examinations'
  | 'Meeting'
  | 'Sports'
  | 'Administrative';

export type CalendarAudience =
  | 'all'
  | 'students'
  | 'teachers'
  | 'parents'
  | 'staff';

export const CANONICAL_CALENDAR_CATEGORIES: readonly CanonicalCalendarCategory[] = [
  'Academic',
  'Holiday',
  'Examinations',
  'Meeting',
  'Sports',
  'Administrative',
] as const;

export const CALENDAR_AUDIENCES: readonly CalendarAudience[] = [
  'all',
  'students',
  'teachers',
  'parents',
  'staff',
] as const;

export interface RawCalendarEventInput {
  academicYearId?: string | null;
  termId?: string | null;
  title?: string | null;
  description?: string | null;
  category?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  isAllDay?: boolean;
  location?: string | null;
  noLocation?: boolean;
  audience?: string | null;
  isPublished?: boolean;
  color?: string | null;
}

export type CalendarEventPresetId =
  | 'general'
  | 'closure'
  | 'reopen'
  | 'holiday_break'
  | 'exam'
  | 'meeting';

export interface CalendarEventPreset {
  id: CalendarEventPresetId;
  label: string;
  category: CanonicalCalendarCategory;
  defaultTitle: string;
  defaultDescription: string;
  isAllDay: boolean;
  noLocation: boolean;
}

export const CALENDAR_EVENT_PRESETS: readonly CalendarEventPreset[] = [
  {
    id: 'general',
    label: 'General Event',
    category: 'Academic',
    defaultTitle: '',
    defaultDescription: '',
    isAllDay: true,
    noLocation: false,
  },
  {
    id: 'closure',
    label: 'School Closure',
    category: 'Holiday',
    defaultTitle: 'School Closure',
    defaultDescription: 'School closed — no classes in session.',
    isAllDay: true,
    noLocation: true,
  },
  {
    id: 'reopen',
    label: 'School Reopen',
    category: 'Academic',
    defaultTitle: 'School Reopening / Resumption',
    defaultDescription: 'School reopens and regular classes resume.',
    isAllDay: true,
    noLocation: true,
  },
  {
    id: 'holiday_break',
    label: 'Holiday Break',
    category: 'Holiday',
    defaultTitle: 'Holiday Break',
    defaultDescription: 'Scheduled school holiday recess.',
    isAllDay: true,
    noLocation: true,
  },
  {
    id: 'exam',
    label: 'Examinations',
    category: 'Examinations',
    defaultTitle: '',
    defaultDescription: '',
    isAllDay: true,
    noLocation: false,
  },
  {
    id: 'meeting',
    label: 'Meeting / PTA',
    category: 'Meeting',
    defaultTitle: '',
    defaultDescription: '',
    isAllDay: false,
    noLocation: false,
  },
] as const;

const LOCATION_OPTIONAL_TITLE_RE =
  /\b(clos(e|ed|ure|ing)|reopen(ing|s)?|resum(e|ption|ing)|break|holiday|recess|vacation|mid-?term|term ends)\b/i;

export function doesEventNotNeedLocation(
  category?: string | null,
  title?: string | null
): boolean {
  const normalizedCategory = normalizeCalendarCategory(category);
  if (normalizedCategory === 'Holiday') return true;
  if (typeof title === 'string' && LOCATION_OPTIONAL_TITLE_RE.test(title)) {
    return true;
  }
  return false;
}

export function buildHolidayDuplicateKey(startDate: string, title: string): string {
  const cleanDate = (startDate || '').split('T')[0].trim();
  const cleanTitle = (title || '').trim().replace(/\s+/g, ' ').toLowerCase();
  return `${cleanDate}::${cleanTitle}`;
}

export interface NormalizedCalendarEventInput {
  title: string;
  description: string | null;
  category: CanonicalCalendarCategory;
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  isAllDay: boolean;
  location: string | null;
  audience: CalendarAudience;
  isPublished: boolean;
  color: string;
}

export interface CalendarExportEventLike {
  id: string;
  title: string;
  description?: string | null;
  category: string;
  start_date: string;
  end_date: string;
  start_time?: string | null;
  end_time?: string | null;
  is_all_day: boolean;
  location?: string | null;
  audience?: string | null;
  is_published?: boolean;
  academic_year_name?: string | null;
  term_name?: string | null;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export function isValidIsoDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function normalizeTimeString(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = TIME_RE.exec(trimmed);
  if (!match) return null;
  return `${match[1]}:${match[2]}`;
}

export function normalizeCalendarCategory(category?: string | null): CanonicalCalendarCategory | null {
  if (!category || typeof category !== 'string') return null;
  const trimmed = category.trim();
  if (trimmed === 'Holidays') return 'Holiday';
  if (trimmed === 'Co-Curricular') return 'Sports';
  if ((CANONICAL_CALENDAR_CATEGORIES as readonly string[]).includes(trimmed)) {
    return trimmed as CanonicalCalendarCategory;
  }
  return null;
}

export function normalizeCalendarAudience(audience?: string | null): CalendarAudience | null {
  if (!audience || typeof audience !== 'string' || !audience.trim()) return 'all';
  const trimmed = audience.trim().toLowerCase();
  if ((CALENDAR_AUDIENCES as readonly string[]).includes(trimmed)) {
    return trimmed as CalendarAudience;
  }
  return null;
}

export function validateAndNormalizeCalendarEventInput(
  payload: RawCalendarEventInput
): { ok: true; data: NormalizedCalendarEventInput } | { ok: false; error: string } {
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  if (!title) {
    return { ok: false, error: 'Event title is required.' };
  }
  if (title.length > 200) {
    return { ok: false, error: 'Event title must be 200 characters or fewer.' };
  }

  const category = normalizeCalendarCategory(payload.category || 'Academic');
  if (!category) {
    return { ok: false, error: 'Invalid calendar event category.' };
  }

  const audience = normalizeCalendarAudience(payload.audience || 'all');
  if (!audience) {
    return { ok: false, error: 'Invalid calendar event audience.' };
  }

  const startDate = typeof payload.startDate === 'string' ? payload.startDate.trim().split('T')[0] : '';
  if (!isValidIsoDate(startDate)) {
    return { ok: false, error: 'Please provide a valid start date (YYYY-MM-DD).' };
  }

  const rawEnd = typeof payload.endDate === 'string' && payload.endDate.trim()
    ? payload.endDate.trim().split('T')[0]
    : startDate;
  if (!isValidIsoDate(rawEnd)) {
    return { ok: false, error: 'Please provide a valid end date (YYYY-MM-DD).' };
  }

  if (rawEnd < startDate) {
    return { ok: false, error: 'End date cannot be earlier than the start date.' };
  }

  const isAllDay = payload.isAllDay !== false;
  let startTime: string | null = null;
  let endTime: string | null = null;

  if (!isAllDay) {
    startTime = normalizeTimeString(payload.startTime);
    endTime = normalizeTimeString(payload.endTime);

    if (!startTime || !endTime) {
      return { ok: false, error: 'Start time and end time (HH:MM) are required when All-Day is disabled.' };
    }
    if (startDate === rawEnd && endTime <= startTime) {
      return { ok: false, error: 'End time must be later than start time for single-day events.' };
    }
  }

  const description =
    typeof payload.description === 'string' && payload.description.trim()
      ? payload.description.trim()
      : null;
  const location =
    payload.noLocation === true
      ? null
      : typeof payload.location === 'string' && payload.location.trim()
      ? payload.location.trim()
      : null;
  const color =
    typeof payload.color === 'string' && payload.color.trim()
      ? payload.color.trim().slice(0, 32)
      : 'blue';

  return {
    ok: true,
    data: {
      title,
      description,
      category,
      startDate,
      endDate: rawEnd,
      startTime,
      endTime,
      isAllDay,
      location,
      audience,
      isPublished: payload.isPublished !== false,
      color,
    },
  };
}

/** Format HH:MM or HH:MM:SS cleanly as 09:00 AM / 02:30 PM. */
export function formatEventTime(timeStr?: string | null): string {
  const normalized = normalizeTimeString(timeStr);
  if (!normalized) return '';
  const [hh, mm] = normalized.split(':').map(Number);
  const period = hh >= 12 ? 'PM' : 'AM';
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${hour12}:${String(mm).padStart(2, '0')} ${period}`;
}

export function formatEventTimeRange(
  isAllDay: boolean,
  startTime?: string | null,
  endTime?: string | null
): string {
  if (isAllDay) return 'All Day';
  const start = formatEventTime(startTime);
  const end = formatEventTime(endTime);
  if (start && end) return `${start} – ${end}`;
  if (start) return start;
  return 'Scheduled';
}

export function formatAudienceLabel(audience?: string | null): string {
  switch ((audience || 'all').toLowerCase()) {
    case 'students':
      return 'Students';
    case 'teachers':
      return 'Teachers & Faculty';
    case 'parents':
      return 'Parents & Guardians';
    case 'staff':
      return 'Staff';
    default:
      return 'Entire School';
  }
}

/** Parse YYYY-MM-DD safely as a local calendar Date. */
export function parseCalendarLocalDate(dateStr: string): Date {
  const clean = (dateStr || '').split('T')[0];
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return new Date(clean);
}

export function getLocalDateIso(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function addDaysIso(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  const ny = next.getUTCFullYear();
  const nm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(next.getUTCDate()).padStart(2, '0');
  return `${ny}${nm}${nd}`;
}

function toIcsDateCompact(dateStr: string): string {
  return dateStr.split('T')[0].replace(/-/g, '');
}

function toIcsTimeCompact(timeStr: string): string {
  const normalized = normalizeTimeString(timeStr) || '09:00';
  return `${normalized.replace(':', '')}00`;
}

/** Escape special characters per RFC 5545 TEXT encoding. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatUtcTimestamp(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

/** Generate RFC 5545 compliant iCalendar (.ics) content for one or more events. */
export function buildCalendarIcs(
  events: CalendarExportEventLike[],
  options?: { calendarName?: string; tenantSlug?: string; now?: Date }
): string {
  const calName = options?.calendarName || 'Academic Calendar';
  const tenantSlug = (options?.tenantSlug || 'school').replace(/[^a-zA-Z0-9._-]/g, '-');
  const dtstamp = formatUtcTimestamp(options?.now);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SchoolSaaS//Academic Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
  ];

  for (const evt of events) {
    const startIso = (evt.start_date || '').split('T')[0];
    const endIso = (evt.end_date || startIso).split('T')[0];
    if (!isValidIsoDate(startIso) || !isValidIsoDate(endIso)) continue;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${evt.id}@${tenantSlug}.schoolsaas`);
    lines.push(`DTSTAMP:${dtstamp}`);

    const startTimeNorm = normalizeTimeString(evt.start_time);
    if (!evt.is_all_day && startTimeNorm) {
      const endTimeNorm = normalizeTimeString(evt.end_time) || startTimeNorm;
      lines.push(`DTSTART:${toIcsDateCompact(startIso)}T${toIcsTimeCompact(startTimeNorm)}`);
      lines.push(`DTEND:${toIcsDateCompact(endIso)}T${toIcsTimeCompact(endTimeNorm)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${toIcsDateCompact(startIso)}`);
      // RFC 5545 DTEND for all-day VALUE=DATE is exclusive
      lines.push(`DTEND;VALUE=DATE:${addDaysIso(endIso, 1)}`);
    }

    lines.push(`SUMMARY:${escapeIcsText(evt.title)}`);
    if (evt.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(evt.description)}`);
    }
    if (evt.location) {
      lines.push(`LOCATION:${escapeIcsText(evt.location)}`);
    }
    lines.push(`CATEGORIES:${escapeIcsText(evt.category)}`);
    lines.push(`STATUS:${evt.is_published === false ? 'TENTATIVE' : 'CONFIRMED'}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/** Generate formula-injection-safe CSV string for calendar events. */
export function buildCalendarCsv(events: CalendarExportEventLike[]): string {
  const headers = [
    'Title',
    'Category',
    'Start Date',
    'End Date',
    'All Day',
    'Start Time',
    'End Time',
    'Location',
    'Audience',
    'Status',
    'Session',
    'Term',
    'Description',
  ];

  const rows = events.map((evt) =>
    [
      csvCell(evt.title),
      csvCell(evt.category),
      csvCell(evt.start_date),
      csvCell(evt.end_date),
      csvCell(evt.is_all_day ? 'Yes' : 'No'),
      csvCell(evt.is_all_day ? '' : normalizeTimeString(evt.start_time) || ''),
      csvCell(evt.is_all_day ? '' : normalizeTimeString(evt.end_time) || ''),
      csvCell(evt.location || ''),
      csvCell(formatAudienceLabel(evt.audience)),
      csvCell(evt.is_published === false ? 'Draft' : 'Published'),
      csvCell(evt.academic_year_name || 'All Sessions'),
      csvCell(evt.term_name || ''),
      csvCell(evt.description || ''),
    ].join(',')
  );

  return [headers.map((h) => csvCell(h)).join(','), ...rows].join('\r\n');
}

export function triggerTextDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
