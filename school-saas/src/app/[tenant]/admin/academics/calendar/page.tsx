'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import {
  CalendarCheck,
  Plus,
  Calendar,
  Clock,
  MapPin,
  Users,
  Pencil,
  Trash2,
  Eye,
  AlertCircle,
  ArrowLeft,
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Globe,
  EyeOff,
  Landmark,
  CheckCircle2,
  MapPinOff,
} from 'lucide-react';
import Link from 'next/link';
import {
  getAcademicCalendarEvents,
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
  importNationalHolidays,
  getTenantCalendarRegion,
  AcademicCalendarEvent,
  CalendarEventPayload,
} from '@/app/actions/academic-calendar';
import { getAcademicSessions, AcademicSessionRecord } from '@/app/actions/academic-sessions';
import {
  CALENDAR_EVENT_PRESETS,
  buildCalendarCsv,
  buildCalendarIcs,
  buildHolidayDuplicateKey,
  doesEventNotNeedLocation,
  formatAudienceLabel,
  formatEventTimeRange,
  getLocalDateIso,
  parseCalendarLocalDate,
  triggerTextDownload,
  validateAndNormalizeCalendarEventInput,
  type CalendarEventPreset,
  type CalendarEventPresetId,
} from '@/lib/academics/calendar-utils';
import {
  SUPPORTED_HOLIDAY_COUNTRIES,
  getHolidayCountryInfo,
  getNationalHolidaysForYear,
  resolveHolidayCountryCode,
  type HolidayCountryCode,
} from '@/lib/academics/national-holidays';

const CATEGORY_COLORS: Record<
  string,
  { bg: string; text: string; border: string; dot: string }
> = {
  Academic: {
    bg: 'bg-blue-500/10',
    text: 'text-blue-400',
    border: 'border-blue-500/20',
    dot: 'bg-blue-500',
  },
  Holiday: {
    bg: 'bg-rose-500/10',
    text: 'text-rose-400',
    border: 'border-rose-500/20',
    dot: 'bg-rose-500',
  },
  Examinations: {
    bg: 'bg-amber-500/10',
    text: 'text-amber-400',
    border: 'border-amber-500/20',
    dot: 'bg-amber-500',
  },
  Meeting: {
    bg: 'bg-purple-500/10',
    text: 'text-purple-400',
    border: 'border-purple-500/20',
    dot: 'bg-purple-500',
  },
  Sports: {
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-400',
    border: 'border-emerald-500/20',
    dot: 'bg-emerald-500',
  },
  Administrative: {
    bg: 'bg-slate-500/10',
    text: 'text-slate-400',
    border: 'border-slate-500/20',
    dot: 'bg-slate-500',
  },
};

const WEEKDAYS = [
  { short: 'S', label: 'Sun' },
  { short: 'M', label: 'Mon' },
  { short: 'T', label: 'Tue' },
  { short: 'W', label: 'Wed' },
  { short: 'T', label: 'Thu' },
  { short: 'F', label: 'Fri' },
  { short: 'S', label: 'Sat' },
];

const CATEGORIES = [
  'all',
  'Academic',
  'Holiday',
  'Examinations',
  'Meeting',
  'Sports',
  'Administrative',
] as const;

function formatDateDisplay(d: unknown): string {
  if (!d) return '';
  if (typeof d === 'string') return d.split('T')[0];
  if (d instanceof Date) return d.toISOString().split('T')[0];
  return String(d);
}

/** Parse YYYY-MM-DD as a local calendar date to avoid UTC off-by-one shifts. */
const parseLocalDate = parseCalendarLocalDate;

export default function AcademicCalendarPage() {
  const params = useParams();
  const tenant = (params?.tenant as string) || 'demo';

  const todayStr = useMemo(() => getLocalDateIso(), []);

  const [events, setEvents] = useState<AcademicCalendarEvent[]>([]);
  const [sessions, setSessions] = useState<AcademicSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Filters & Views
  const [viewMode, setViewMode] = useState<'agenda' | 'month'>('agenda');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSessionFilter, setSelectedSessionFilter] = useState('all');
  const [selectedTermFilter, setSelectedTermFilter] = useState('all');
  const [selectedAudienceFilter, setSelectedAudienceFilter] = useState('all');
  const [selectedVisibilityFilter, setSelectedVisibilityFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');

  // Month navigation & selected day (for mobile/tablet day agenda drawer)
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDayStr, setSelectedDayStr] = useState<string>(() => getLocalDateIso());

  // Modals
  const [isAddingEvent, setIsAddingEvent] = useState(false);
  const [activePresetId, setActivePresetId] = useState<CalendarEventPresetId>('general');
  const [viewingEvent, setViewingEvent] = useState<AcademicCalendarEvent | null>(null);
  const [editingEvent, setEditingEvent] = useState<AcademicCalendarEvent | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<AcademicCalendarEvent | null>(null);

  // National Holidays Importer state
  const [isHolidayModalOpen, setIsHolidayModalOpen] = useState(false);
  const [holidayCountry, setHolidayCountry] = useState<HolidayCountryCode>('SL');
  const [holidayYear, setHolidayYear] = useState<number>(() => new Date().getFullYear());
  const [holidayAcademicYearId, setHolidayAcademicYearId] = useState('');
  const [holidayTermId, setHolidayTermId] = useState('');
  const [holidayIsPublished, setHolidayIsPublished] = useState(true);
  const [importingHolidays, setImportingHolidays] = useState(false);
  const [holidayModalError, setHolidayModalError] = useState<string | null>(null);
  const [holidayDrafts, setHolidayDrafts] = useState<
    Array<{
      key: string;
      title: string;
      date: string;
      description: string;
      isWeekend: boolean;
      weekdayLabel: string;
      selected: boolean;
      alreadyExists: boolean;
    }>
  >([]);

  const buildEmptyForm = useCallback(
    (overrideDate?: string, preset?: CalendarEventPreset): CalendarEventPayload => {
      const date = overrideDate || todayStr;
      const defaultSess = sessions.find((s) => s.is_current) || sessions[0];
      const defaultTerm = defaultSess?.terms?.find((t) => t.is_current) || defaultSess?.terms?.[0];
      return {
        academicYearId: defaultSess?.id || '',
        termId: defaultTerm?.id || '',
        title: preset?.defaultTitle || '',
        description: preset?.defaultDescription || '',
        category: preset?.category || 'Academic',
        startDate: date,
        endDate: date,
        startTime: '09:00',
        endTime: '15:00',
        isAllDay: preset ? preset.isAllDay : true,
        location: '',
        noLocation: preset ? preset.noLocation : false,
        audience: 'all',
        isPublished: true,
      };
    },
    [sessions, todayStr]
  );

  const [eventForm, setEventForm] = useState<CalendarEventPayload>({
    academicYearId: '',
    termId: '',
    title: '',
    description: '',
    category: 'Academic',
    startDate: todayStr,
    endDate: todayStr,
    startTime: '09:00',
    endTime: '15:00',
    isAllDay: true,
    location: '',
    noLocation: false,
    audience: 'all',
    isPublished: true,
  });

  // Terms available for the filter dropdown (scoped to selected session, or all terms when 'all')
  const filterTerms = useMemo(() => {
    if (selectedSessionFilter !== 'all') {
      const sess = sessions.find((s) => s.id === selectedSessionFilter);
      return (sess?.terms || []).map((t) => ({ ...t, sessionName: sess?.name || '' }));
    }
    return sessions.flatMap((s) =>
      (s.terms || []).map((t) => ({ ...t, sessionName: s.name }))
    );
  }, [sessions, selectedSessionFilter]);

  // Terms available inside the Create / Edit modal (scoped to eventForm.academicYearId)
  const formTerms = useMemo(() => {
    if (!eventForm.academicYearId) return [];
    const sess = sessions.find((s) => s.id === eventForm.academicYearId);
    return sess?.terms || [];
  }, [sessions, eventForm.academicYearId]);

  const holidayModalTerms = useMemo(() => {
    if (!holidayAcademicYearId) return [];
    const sess = sessions.find((s) => s.id === holidayAcademicYearId);
    return sess?.terms || [];
  }, [sessions, holidayAcademicYearId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [eventsRes, sessRes, regionRes] = await Promise.all([
      getAcademicCalendarEvents(tenant, {
        academicYearId: selectedSessionFilter,
        termId: selectedTermFilter,
        category: selectedCategoryFilter,
        audience: selectedAudienceFilter,
        visibility: selectedVisibilityFilter,
      }),
      getAcademicSessions(tenant),
      getTenantCalendarRegion(tenant),
    ]);

    if (eventsRes.success && eventsRes.data) {
      setEvents(eventsRes.data);
    } else if (!eventsRes.success) {
      setErrorMsg(eventsRes.error || 'Failed to load calendar events.');
    }

    if (regionRes.country) {
      setHolidayCountry(resolveHolidayCountryCode(regionRes.country));
    }

    if (sessRes.success && sessRes.data) {
      setSessions(sessRes.data);
      const activeSess = sessRes.data.find((s) => s.is_current) || sessRes.data[0];
      const activeTerm = activeSess?.terms?.find((t) => t.is_current) || activeSess?.terms?.[0];
      setEventForm((p) => {
        if (p.academicYearId || sessRes.data!.length === 0) return p;
        return {
          ...p,
          academicYearId: activeSess?.id || '',
          termId: p.termId || activeTerm?.id || '',
        };
      });
      setHolidayAcademicYearId((prev) => prev || activeSess?.id || '');
      setHolidayTermId((prev) => prev || activeTerm?.id || '');
    }
    setLoading(false);
  }, [
    tenant,
    selectedSessionFilter,
    selectedTermFilter,
    selectedCategoryFilter,
    selectedAudienceFilter,
    selectedVisibilityFilter,
  ]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const existingHolidayKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const ev of events) {
      keys.add(buildHolidayDuplicateKey(formatDateDisplay(ev.start_date), ev.title));
    }
    return keys;
  }, [events]);

  const buildHolidayDraftsList = useCallback(
    (countryCode: HolidayCountryCode, targetYear: number) => {
      const entries = getNationalHolidaysForYear(countryCode, targetYear);
      return entries.map((entry) => {
        const dupKey = buildHolidayDuplicateKey(entry.date, entry.title);
        const alreadyExists = existingHolidayKeys.has(dupKey);
        return {
          key: entry.key,
          title: entry.title,
          date: entry.date,
          description: entry.description,
          isWeekend: entry.isWeekend,
          weekdayLabel: entry.weekdayLabel,
          alreadyExists,
          selected: !alreadyExists,
        };
      });
    },
    [existingHolidayKeys]
  );

  const openHolidayModal = () => {
    const targetYear = currentDate.getFullYear();
    setHolidayModalError(null);
    setHolidayYear(targetYear);
    setHolidayDrafts(buildHolidayDraftsList(holidayCountry, targetYear));
    setIsHolidayModalOpen(true);
  };

  const handleImportHolidays = async () => {
    setHolidayModalError(null);
    const chosen = holidayDrafts.filter((d) => d.selected);
    if (chosen.length === 0) {
      setHolidayModalError('Select at least one holiday to add to your school calendar.');
      return;
    }

    const countryInfo = getHolidayCountryInfo(holidayCountry);
    setImportingHolidays(true);
    const res = await importNationalHolidays(tenant, {
      countryName: countryInfo.name,
      academicYearId: holidayAcademicYearId || undefined,
      termId: holidayTermId || undefined,
      isPublished: holidayIsPublished,
      holidays: chosen.map((d) => ({
        title: d.title,
        date: d.date,
        description: d.description,
      })),
    });
    setImportingHolidays(false);

    if (res.success) {
      const imported = res.importedCount ?? 0;
      const skipped = res.skippedCount ?? 0;
      setIsHolidayModalOpen(false);
      setSuccessMsg(
        imported > 0
          ? `Added ${imported} ${countryInfo.name} national holiday${imported === 1 ? '' : 's'} to the calendar${skipped > 0 ? ` (${skipped} already present)` : ''}.`
          : `All selected ${countryInfo.name} national holidays were already on the calendar.`
      );
      loadData();
    } else {
      setHolidayModalError(res.error || 'Failed to import national holidays.');
    }
  };

  const openCreateModal = (dateOverride?: string, presetId: CalendarEventPresetId = 'general') => {
    const preset = CALENDAR_EVENT_PRESETS.find((p) => p.id === presetId) || CALENDAR_EVENT_PRESETS[0];
    setFormError(null);
    setActivePresetId(preset.id);
    setEventForm(buildEmptyForm(dateOverride, preset));
    setIsAddingEvent(true);
  };

  const applyEventPreset = (preset: CalendarEventPreset) => {
    setActivePresetId(preset.id);
    setEventForm((prev) => {
      const presetTitles = new Set(CALENDAR_EVENT_PRESETS.map((p) => p.defaultTitle).filter(Boolean));
      const presetDescriptions = new Set(
        CALENDAR_EVENT_PRESETS.map((p) => p.defaultDescription).filter(Boolean)
      );
      const shouldReplaceTitle = !prev.title.trim() || presetTitles.has(prev.title.trim());
      const shouldReplaceDesc =
        !(prev.description || '').trim() || presetDescriptions.has((prev.description || '').trim());

      return {
        ...prev,
        category: preset.category,
        isAllDay: preset.isAllDay,
        noLocation: preset.noLocation,
        location: preset.noLocation ? '' : prev.location,
        title: shouldReplaceTitle ? preset.defaultTitle : prev.title,
        description: shouldReplaceDesc ? preset.defaultDescription : prev.description,
      };
    });
  };

  const openEditModal = (event: AcademicCalendarEvent) => {
    setFormError(null);
    setEditingEvent(event);
    const hasNoLocation =
      !event.location && doesEventNotNeedLocation(event.category, event.title);
    setActivePresetId(
      /closure/i.test(event.title)
        ? 'closure'
        : /reopen|resum/i.test(event.title)
        ? 'reopen'
        : event.category === 'Holiday'
        ? 'holiday_break'
        : event.category === 'Examinations'
        ? 'exam'
        : event.category === 'Meeting'
        ? 'meeting'
        : 'general'
    );
    setEventForm({
      academicYearId: event.academic_year_id || '',
      termId: event.term_id || '',
      title: event.title,
      description: event.description || '',
      category: event.category,
      startDate: formatDateDisplay(event.start_date),
      endDate: formatDateDisplay(event.end_date),
      startTime: event.start_time || '09:00',
      endTime: event.end_time || '15:00',
      isAllDay: event.is_all_day,
      location: event.location || '',
      noLocation: hasNoLocation,
      audience: event.audience || 'all',
      isPublished: event.is_published,
    });
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const payloadToSave: CalendarEventPayload = {
      ...eventForm,
      location: eventForm.noLocation ? '' : eventForm.location,
    };
    const validation = validateAndNormalizeCalendarEventInput(payloadToSave);
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setSaving(true);
    const res = await createCalendarEvent(tenant, payloadToSave);
    setSaving(false);

    if (res.success) {
      setIsAddingEvent(false);
      setActivePresetId('general');
      setEventForm(buildEmptyForm());
      loadData();
    } else {
      setFormError(res.error || 'Failed to create calendar event.');
    }
  };

  const handleUpdateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!editingEvent) return;
    const payloadToSave: CalendarEventPayload = {
      ...eventForm,
      location: eventForm.noLocation ? '' : eventForm.location,
    };
    const validation = validateAndNormalizeCalendarEventInput(payloadToSave);
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setSaving(true);
    const res = await updateCalendarEvent(tenant, editingEvent.id, payloadToSave);
    setSaving(false);

    if (res.success) {
      setEditingEvent(null);
      loadData();
    } else {
      setFormError(res.error || 'Failed to update calendar event.');
    }
  };

  const handleDeleteEvent = async () => {
    if (!deletingEvent) return;

    setSaving(true);
    setErrorMsg(null);
    const res = await deleteCalendarEvent(tenant, deletingEvent.id);
    setSaving(false);

    if (res.success) {
      setDeletingEvent(null);
      loadData();
    } else {
      setErrorMsg(res.error || 'Failed to delete calendar event.');
      setDeletingEvent(null);
    }
  };

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        (e.description && e.description.toLowerCase().includes(q)) ||
        (e.location && e.location.toLowerCase().includes(q))
    );
  }, [events, searchQuery]);

  // Calendar calculations
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const monthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));
  const todayMonth = () => {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDayStr(getLocalDateIso(now));
  };

  const selectedDayEvents = useMemo(
    () =>
      filteredEvents.filter(
        (e) =>
          formatDateDisplay(e.start_date) <= selectedDayStr &&
          formatDateDisplay(e.end_date) >= selectedDayStr
      ),
    [filteredEvents, selectedDayStr]
  );

  const selectedDayLabel = useMemo(
    () =>
      parseLocalDate(selectedDayStr).toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    [selectedDayStr]
  );

  // Metrics summary
  const holidayCount = events.filter((e) => e.category === 'Holiday').length;
  const examCount = events.filter((e) => e.category === 'Examinations').length;
  const meetingCount = events.filter((e) => e.category === 'Meeting').length;

  return (
    <div className="space-y-4 sm:space-y-6 lg:space-y-7 max-w-[1680px] mx-auto animate-fade-in w-full pb-12 px-0.5 sm:px-0">
      {/* ── 1. Top Header ── */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-[hsl(var(--border))]">
        <div className="space-y-1.5 min-w-0">
          <Link
            href={`/${tenant}/admin/academics`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Academic Hub
          </Link>
          <div className="flex items-center gap-2 pt-0.5">
            <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
              Institutional Event Roadmap
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-[hsl(var(--text-primary))] flex items-center gap-2.5 leading-tight">
            <CalendarCheck className="w-6 h-6 sm:w-7 sm:h-7 text-[hsl(var(--accent))] shrink-0" />
            <span>Academic Calendar Events</span>
          </h1>
          <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] max-w-2xl">
            Map term resumptions, national holidays, examination windows, PTA meetings, and sports championships.
          </p>
        </div>

        {/* Responsive Controls: stacked full-width on phone, inline on tablet/desktop */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto shrink-0">
          <div className="grid grid-cols-2 sm:flex items-center bg-[hsl(var(--bg-tertiary))] p-1 rounded-2xl border border-[hsl(var(--border))] w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setViewMode('agenda')}
              className={`px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                viewMode === 'agenda'
                  ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              Agenda List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                viewMode === 'month'
                  ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm'
                  : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
              }`}
            >
              Monthly Grid
            </button>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              disabled={filteredEvents.length === 0}
              onClick={() => {
                const ics = buildCalendarIcs(filteredEvents, {
                  calendarName: 'Academic Calendar',
                  tenantSlug: tenant,
                });
                triggerTextDownload(ics, `${tenant}-academic-calendar.ics`, 'text/calendar;charset=utf-8');
              }}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.7)] text-[hsl(var(--text-primary))] text-xs font-bold hover:border-[hsl(var(--accent)/0.6)] transition-colors disabled:opacity-40 whitespace-nowrap"
              title="Export filtered events as iCalendar (.ics)"
            >
              <Download className="w-3.5 h-3.5" /> .ICS
            </button>
            <button
              type="button"
              disabled={filteredEvents.length === 0}
              onClick={() => {
                const csv = buildCalendarCsv(filteredEvents);
                triggerTextDownload(csv, `${tenant}-academic-calendar.csv`, 'text/csv;charset=utf-8');
              }}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.7)] text-[hsl(var(--text-primary))] text-xs font-bold hover:border-[hsl(var(--accent)/0.6)] transition-colors disabled:opacity-40 whitespace-nowrap"
              title="Export filtered events as CSV"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
            </button>
          </div>

          <button
            type="button"
            onClick={openHolidayModal}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.75)] text-[hsl(var(--text-primary))] text-xs font-bold hover:border-[hsl(var(--accent)/0.6)] transition-colors w-full sm:w-auto whitespace-nowrap shrink-0"
          >
            <Landmark className="w-4 h-4 text-rose-400" /> National Holidays
          </button>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[hsl(var(--accent))] to-[hsl(var(--accent-hover))] text-white text-xs font-bold shadow-md hover:opacity-90 transition-opacity w-full sm:w-auto whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" /> Add Event
          </button>
        </div>
      </div>

      {/* Inline Success Banner */}
      {successMsg && (
        <div className="p-3.5 sm:p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 flex items-start sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2 text-xs sm:text-sm text-emerald-400 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="p-1 text-emerald-400 hover:text-emerald-300 shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inline Error Banner */}
      {errorMsg && (
        <div className="p-3.5 sm:p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 flex items-start sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2 text-xs sm:text-sm text-rose-400 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-1 text-rose-400 hover:text-rose-300 shrink-0"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── 2. Top Metric Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
        {[
          {
            label: 'Total Events',
            val: String(events.length),
            sub: 'This Academic Year',
            icon: Calendar,
            color: 'from-blue-500/15 to-blue-600/5 text-blue-400 border-blue-500/20',
          },
          {
            label: 'Holidays & Breaks',
            val: `${holidayCount}`,
            sub: 'Official Recesses',
            icon: Clock,
            color: 'from-rose-500/15 to-rose-600/5 text-rose-400 border-rose-500/20',
          },
          {
            label: 'Exam Windows',
            val: `${examCount}`,
            sub: 'Terminal & Mock',
            icon: CalendarCheck,
            color: 'from-amber-500/15 to-amber-600/5 text-amber-400 border-amber-500/20',
          },
          {
            label: 'PTA & Meetings',
            val: `${meetingCount}`,
            sub: 'Consultations',
            icon: Users,
            color: 'from-purple-500/15 to-purple-600/5 text-purple-400 border-purple-500/20',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border bg-gradient-to-br ${stat.color} flex flex-col justify-between gap-1.5 min-w-0`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[hsl(var(--text-tertiary))] leading-tight">
                {stat.label}
              </span>
              <stat.icon className="w-4 h-4 shrink-0 mt-0.5" />
            </div>
            <p className="text-xl sm:text-2xl lg:text-3xl font-black text-[hsl(var(--text-primary))] leading-none">
              {stat.val}
            </p>
            <p className="text-[10px] sm:text-[11px] text-[hsl(var(--text-tertiary))] font-medium">
              {stat.sub}
            </p>
          </div>
        ))}
      </div>

      {/* ── 3. Filters & Search Bar ── */}
      <div className="glass-card p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-2.5 sm:gap-3">
          <div className="relative sm:col-span-2 xl:col-span-4 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            <input
              type="text"
              placeholder="Search events by title, notes, or venue..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-11 pl-10 pr-4 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>

          <select
            value={selectedSessionFilter}
            onChange={(e) => {
              const nextSess = e.target.value;
              setSelectedSessionFilter(nextSess);
              if (nextSess !== 'all') {
                const sess = sessions.find((s) => s.id === nextSess);
                if (selectedTermFilter !== 'all' && !sess?.terms?.some((t) => t.id === selectedTermFilter)) {
                  setSelectedTermFilter('all');
                }
              }
            }}
            aria-label="Filter by academic session"
            className="xl:col-span-3 h-11 px-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] w-full"
          >
            <option value="all">All Academic Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} Session {s.is_current ? '(Active)' : ''}
              </option>
            ))}
          </select>

          <select
            value={selectedTermFilter}
            onChange={(e) => setSelectedTermFilter(e.target.value)}
            aria-label="Filter by term"
            className="xl:col-span-2 h-11 px-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] w-full"
          >
            <option value="all">All Terms</option>
            {filterTerms.map((t) => (
              <option key={t.id} value={t.id}>
                {selectedSessionFilter === 'all' && t.sessionName ? `${t.name} (${t.sessionName})` : t.name}
                {t.is_current ? ' • Active' : ''}
              </option>
            ))}
          </select>

          <select
            value={selectedAudienceFilter}
            onChange={(e) => setSelectedAudienceFilter(e.target.value)}
            aria-label="Filter by target audience"
            className="xl:col-span-2 h-11 px-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] w-full"
          >
            <option value="all">All Audiences</option>
            <option value="students">Students</option>
            <option value="teachers">Teachers</option>
            <option value="parents">Parents</option>
            <option value="staff">Staff</option>
          </select>

          <select
            value={selectedVisibilityFilter}
            onChange={(e) =>
              setSelectedVisibilityFilter(e.target.value as 'all' | 'published' | 'draft')
            }
            aria-label="Filter by publication status"
            className="xl:col-span-1 h-11 px-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] w-full"
          >
            <option value="all">All Status</option>
            <option value="published">Published</option>
            <option value="draft">Drafts</option>
          </select>
        </div>

        {/* Category Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 snap-x no-scrollbar text-xs">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategoryFilter(cat)}
              className={`snap-start min-h-[36px] px-3.5 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all border shrink-0 ${
                selectedCategoryFilter === cat
                  ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))] shadow-sm'
                  : 'bg-[hsl(var(--bg-tertiary)/0.5)] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:border-[hsl(var(--border)/0.8)]'
              }`}
            >
              {cat === 'all' ? 'All Categories' : cat}
            </button>
          ))}
        </div>
      </div>

      {/* ── 4. Main Views: Agenda List OR Monthly Grid ── */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-4 border-[hsl(var(--accent)/0.2)] border-t-[hsl(var(--accent))] rounded-full animate-spin" />
        </div>
      ) : viewMode === 'agenda' ? (
        /* Agenda View */
        <div className="space-y-3">
          {filteredEvents.length === 0 ? (
            <div className="glass-card p-8 sm:p-12 text-center rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-3">
              <Calendar className="w-10 h-10 text-[hsl(var(--text-tertiary))] mx-auto" />
              <h3 className="text-base font-bold text-[hsl(var(--text-primary))]">No Events Found</h3>
              <p className="text-xs text-[hsl(var(--text-tertiary))] max-w-sm mx-auto">
                No events match your current filter settings. Tap &ldquo;Add Event&rdquo; to create a new calendar entry.
              </p>
            </div>
          ) : (
            filteredEvents.map((evt) => {
              const catConfig = CATEGORY_COLORS[evt.category] || CATEGORY_COLORS.Academic;
              const startObj = parseLocalDate(evt.start_date);
              const startDisplay = formatDateDisplay(evt.start_date);
              const endDisplay = formatDateDisplay(evt.end_date);
              return (
                <div
                  key={evt.id}
                  className={`glass-card p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4 ${
                    evt.is_published
                      ? 'border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.4)]'
                      : 'border-amber-500/40 border-dashed bg-amber-500/[0.03]'
                  }`}
                >
                  <div className="flex items-start gap-3 sm:gap-4 min-w-0 flex-1">
                    {/* Date Block */}
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] font-black uppercase text-[hsl(var(--text-tertiary))] leading-tight">
                        {startObj.toLocaleString('default', { month: 'short' })}
                      </span>
                      <span className="text-lg sm:text-xl font-black text-[hsl(var(--text-primary))] leading-tight">
                        {startObj.getDate()}
                      </span>
                    </div>

                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                        <h4 className="text-sm sm:text-base font-black text-[hsl(var(--text-primary))] leading-snug break-words">
                          {evt.title}
                        </h4>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border shrink-0 ${catConfig.bg} ${catConfig.text} ${catConfig.border}`}
                        >
                          {evt.category}
                        </span>
                        {!evt.is_published && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
                            <EyeOff className="w-2.5 h-2.5" /> Draft
                          </span>
                        )}
                        {evt.audience && evt.audience !== 'all' && (
                          <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-tertiary))] border border-[hsl(var(--border))] shrink-0">
                            {formatAudienceLabel(evt.audience)}
                          </span>
                        )}
                        {evt.term_name && (
                          <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shrink-0">
                            {evt.term_name}
                          </span>
                        )}
                      </div>

                      {evt.description && (
                        <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2 max-w-2xl">
                          {evt.description}
                        </p>
                      )}

                      <div className="flex items-center gap-x-3.5 gap-y-1.5 text-[11px] text-[hsl(var(--text-tertiary))] pt-0.5 flex-wrap font-medium">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[hsl(var(--accent))] shrink-0" />
                          <span>
                            {startDisplay}
                            {startDisplay !== endDisplay ? ` → ${endDisplay}` : ''}
                          </span>
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {formatEventTimeRange(evt.is_all_day, evt.start_time, evt.end_time)}
                          </span>
                        </span>
                        {evt.location && (
                          <span className="flex items-center gap-1 min-w-0">
                            <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            <span className="truncate">{evt.location}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions: full-width hairline strip on phone, clean icon row on tablet/desktop */}
                  <div className="flex items-center justify-end gap-1.5 pt-2.5 md:pt-0 border-t md:border-t-0 border-[hsl(var(--border)/0.6)] shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewingEvent(evt)}
                      className="flex-1 md:flex-none flex items-center justify-center gap-1.5 px-3 py-2 md:p-2 rounded-xl text-xs font-bold md:font-normal text-[hsl(var(--text-secondary))] md:text-[hsl(var(--text-tertiary))] bg-[hsl(var(--bg-tertiary)/0.5)] md:bg-transparent hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                      title="View Details"
                    >
                      <Eye className="w-4 h-4" />
                      <span className="md:hidden">View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(evt)}
                      className="flex-1 md:flex-none flex items-center justify-center gap-1.5 px-3 py-2 md:p-2 rounded-xl text-xs font-bold md:font-normal text-[hsl(var(--text-secondary))] md:text-[hsl(var(--text-tertiary))] bg-[hsl(var(--bg-tertiary)/0.5)] md:bg-transparent hover:text-[hsl(var(--accent))] hover:bg-[hsl(var(--bg-tertiary))] transition-colors"
                      title="Edit Event"
                    >
                      <Pencil className="w-4 h-4" />
                      <span className="md:hidden">Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingEvent(evt)}
                      className="flex-1 md:flex-none flex items-center justify-center gap-1.5 px-3 py-2 md:p-2 rounded-xl text-xs font-bold md:font-normal text-rose-400 md:text-[hsl(var(--text-tertiary))] bg-rose-500/5 md:bg-transparent hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      title="Delete Event"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span className="md:hidden">Delete</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Monthly Grid View — adaptive compact dots + day drawer on mobile/tablet, rich cells on md+ */
        <div className="space-y-4">
          <div className="glass-card p-3 sm:p-5 lg:p-7 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-3 sm:space-y-4 shadow-lg">
            {/* Month Header Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[hsl(var(--border))]">
              <h3 className="text-base sm:text-lg lg:text-xl font-black text-[hsl(var(--text-primary))]">
                {monthName}
              </h3>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={todayMonth}
                  className="px-3 py-1.5 min-h-[36px] rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={prevMonth}
                  aria-label="Previous month"
                  className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl border border-[hsl(var(--border))] md:border-transparent hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={nextMonth}
                  aria-label="Next month"
                  className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl border border-[hsl(var(--border))] md:border-transparent hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Weekday Names */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[10px] sm:text-[11px] font-black uppercase text-[hsl(var(--text-tertiary))]">
              {WEEKDAYS.map((d) => (
                <div key={d.label} className="py-1">
                  <span className="sm:hidden">{d.short}</span>
                  <span className="hidden sm:inline">{d.label}</span>
                </div>
              ))}
            </div>

            {/* Month Cells Grid */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {Array.from({ length: firstDay }).map((_, i) => (
                <div
                  key={`empty-${i}`}
                  className="min-h-[52px] sm:min-h-[70px] md:min-h-[96px] lg:min-h-[110px] rounded-xl sm:rounded-2xl bg-[hsl(var(--bg-tertiary)/0.15)] opacity-30"
                />
              ))}

              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(
                  dayNum
                ).padStart(2, '0')}`;
                const dayEvents = filteredEvents.filter(
                  (e) =>
                    formatDateDisplay(e.start_date) <= dateStr &&
                    formatDateDisplay(e.end_date) >= dateStr
                );
                const isToday = dateStr === todayStr;
                const isSelected = dateStr === selectedDayStr;

                return (
                  <div
                    key={dayNum}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedDayStr(dateStr)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDayStr(dateStr);
                      }
                    }}
                    className={`min-h-[52px] sm:min-h-[70px] md:min-h-[96px] lg:min-h-[110px] p-1.5 sm:p-2 rounded-xl sm:rounded-2xl border transition-all text-left flex flex-col justify-between cursor-pointer group ${
                      isSelected
                        ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.12)] ring-1 ring-[hsl(var(--accent)/0.4)]'
                        : isToday
                        ? 'border-[hsl(var(--accent)/0.7)] bg-[hsl(var(--accent)/0.06)]'
                        : 'border-[hsl(var(--border)/0.6)] bg-[hsl(var(--bg-tertiary)/0.3)] hover:border-[hsl(var(--accent)/0.6)] hover:bg-[hsl(var(--accent)/0.04)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[11px] sm:text-xs font-black w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center ${
                          isToday
                            ? 'bg-[hsl(var(--accent))] text-white'
                            : isSelected
                            ? 'text-[hsl(var(--accent))]'
                            : 'text-[hsl(var(--text-primary))]'
                        }`}
                      >
                        {dayNum}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openCreateModal(dateStr);
                        }}
                        aria-label={`Add event on ${dateStr}`}
                        className="hidden md:flex items-center justify-center w-5 h-5 rounded-md text-[hsl(var(--text-tertiary))] opacity-0 group-hover:opacity-100 hover:bg-[hsl(var(--bg-tertiary))] hover:text-[hsl(var(--accent))] transition-all"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Phone / Compact Tablet: crisp colored event dots */}
                    <div className="flex md:hidden items-center justify-center gap-1 pt-1 flex-wrap">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const catCol = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.Academic;
                        return (
                          <span
                            key={ev.id}
                            className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${catCol.dot}`}
                          />
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <span className="text-[8px] font-black text-[hsl(var(--text-tertiary))] leading-none">
                          +{dayEvents.length - 3}
                        </span>
                      )}
                    </div>

                    {/* Desktop / Large Tablet: full event chips */}
                    <div className="hidden md:block space-y-1 overflow-hidden mt-1">
                      {dayEvents.slice(0, 2).map((ev) => {
                        const catCol = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.Academic;
                        return (
                          <div
                            key={ev.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewingEvent(ev);
                            }}
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md truncate border ${
                              ev.is_published ? '' : 'border-dashed opacity-75'
                            } ${catCol.bg} ${catCol.text} ${catCol.border}`}
                            title={ev.is_published ? ev.title : `[Draft] ${ev.title}`}
                          >
                            {!ev.is_published ? `Draft: ${ev.title}` : ev.title}
                          </div>
                        );
                      })}
                      {dayEvents.length > 2 && (
                        <span className="text-[9px] font-bold text-[hsl(var(--text-tertiary))] block px-1">
                          +{dayEvents.length - 2} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Day Panel — essential on mobile/tablet & convenient on desktop */}
          <div className="glass-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[hsl(var(--border)/0.7)]">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-[hsl(var(--text-tertiary))] block">
                  Selected Day
                </span>
                <h4 className="text-sm sm:text-base font-black text-[hsl(var(--text-primary))]">
                  {selectedDayLabel}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal(selectedDayStr)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[hsl(var(--accent)/0.12)] border border-[hsl(var(--accent)/0.25)] text-[hsl(var(--accent))] text-xs font-bold hover:bg-[hsl(var(--accent)/0.2)] transition-colors w-full sm:w-auto"
              >
                <Plus className="w-3.5 h-3.5" /> Add Event This Day
              </button>
            </div>

            {selectedDayEvents.length === 0 ? (
              <p className="text-xs text-[hsl(var(--text-tertiary))] py-3 text-center">
                No events scheduled for this date.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {selectedDayEvents.map((ev) => {
                  const catCol = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.Academic;
                  return (
                    <div
                      key={ev.id}
                      className={`p-3 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.5)] border flex items-center justify-between gap-3 ${
                        ev.is_published ? 'border-[hsl(var(--border))]' : 'border-amber-500/40 border-dashed'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setViewingEvent(ev)}
                        className="min-w-0 text-left flex-1"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${catCol.dot}`} />
                          <span className="text-xs sm:text-sm font-bold text-[hsl(var(--text-primary))] truncate">
                            {ev.title}
                          </span>
                          {!ev.is_published && (
                            <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400">
                              Draft
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5 truncate pl-4">
                          {ev.category} · {formatEventTimeRange(ev.is_all_day, ev.start_time, ev.end_time)}
                          {ev.location ? ` · ${ev.location}` : ''}
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(ev)}
                          className="p-2 rounded-xl text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--accent))] hover:bg-[hsl(var(--bg-tertiary))]"
                          aria-label="Edit event"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingEvent(ev)}
                          className="p-2 rounded-xl text-[hsl(var(--text-tertiary))] hover:text-rose-400 hover:bg-rose-500/10"
                          aria-label="Delete event"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 5. Create / Edit Event Modal (bottom-sheet on mobile, centered dialog on sm+) ── */}
      {(isAddingEvent || editingEvent) && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => {
            if (!saving) {
              setIsAddingEvent(false);
              setEditingEvent(null);
            }
          }}
        >
          <div
            className="relative w-full sm:max-w-lg glass-card shadow-2xl border border-[hsl(var(--border))] rounded-t-3xl sm:rounded-3xl max-h-[92dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Modal Header */}
            <div className="flex items-start justify-between gap-3 px-5 py-4 sm:px-7 sm:py-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.95)] shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))]">
                  {editingEvent ? 'Edit Calendar Event' : 'Schedule Academic Event'}
                </h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                  {editingEvent
                    ? 'Update event title, timing, or audience.'
                    : 'Add a new event, holiday, or examination milestone.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddingEvent(false);
                  setEditingEvent(null);
                }}
                className="p-2 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] rounded-xl hover:bg-[hsl(var(--bg-tertiary))] shrink-0"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={editingEvent ? handleUpdateEvent : handleCreateEvent}
              className="flex flex-col flex-1 overflow-hidden"
            >
              <div className="px-5 py-4 sm:px-7 sm:py-5 overflow-y-auto space-y-4 flex-1">
                {formError && (
                  <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-400 font-medium flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Quick Event Type Presets */}
                <div>
                  <span className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1.5">
                    Event Type Preset
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {CALENDAR_EVENT_PRESETS.map((preset) => {
                      const isActive = activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyEventPreset(preset)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))] shadow-sm'
                              : 'bg-[hsl(var(--bg-tertiary)/0.6)] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Event Title *
                  </label>
                  <input
                    required
                    type="text"
                    placeholder="e.g. School Closure, Term Reopening, Holiday Break, or PTA Meeting"
                    value={eventForm.title}
                    onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full h-11 px-4 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Academic Session
                    </label>
                    <select
                      value={eventForm.academicYearId}
                      onChange={(e) => {
                        const nextYearId = e.target.value;
                        const nextSess = sessions.find((s) => s.id === nextYearId);
                        const termStillValid = nextSess?.terms?.some((t) => t.id === eventForm.termId);
                        setEventForm((p) => ({
                          ...p,
                          academicYearId: nextYearId,
                          termId: termStillValid ? p.termId : '',
                        }));
                      }}
                      className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      <option value="">General / All Sessions</option>
                      {sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} Session {s.is_current ? '(Active)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Academic Term
                    </label>
                    <select
                      value={eventForm.termId || ''}
                      disabled={!eventForm.academicYearId || formTerms.length === 0}
                      onChange={(e) =>
                        setEventForm((p) => ({ ...p, termId: e.target.value }))
                      }
                      className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] disabled:opacity-50"
                    >
                      <option value="">
                        {!eventForm.academicYearId
                          ? 'Select a session first'
                          : formTerms.length === 0
                          ? 'No terms in session'
                          : 'Whole Session (All Terms)'}
                      </option>
                      {formTerms.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} {t.is_current ? '(Active)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Category *
                    </label>
                    <select
                      value={eventForm.category}
                      onChange={(e) => {
                        const nextCategory = e.target.value as CalendarEventPayload['category'];
                        setEventForm((p) => {
                          const autoNoLocation =
                            nextCategory === 'Holiday' && !(p.location || '').trim();
                          return {
                            ...p,
                            category: nextCategory,
                            noLocation: autoNoLocation ? true : p.noLocation,
                          };
                        });
                      }}
                      className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      <option value="Academic">Academic / Reopening</option>
                      <option value="Holiday">Holiday / Break / Closure</option>
                      <option value="Examinations">Examinations Period</option>
                      <option value="Meeting">Meeting / PTA</option>
                      <option value="Sports">Sports &amp; Championship</option>
                      <option value="Administrative">Administrative / Deadline</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Target Audience
                    </label>
                    <select
                      value={eventForm.audience}
                      onChange={(e) =>
                        setEventForm((p) => ({ ...p, audience: e.target.value as CalendarEventPayload['audience'] }))
                      }
                      className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    >
                      <option value="all">Entire School (All)</option>
                      <option value="students">Students Only</option>
                      <option value="teachers">Teachers &amp; Faculty</option>
                      <option value="parents">Parents &amp; Guardians</option>
                      <option value="staff">Administrative Staff</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      Start Date *
                    </label>
                    <input
                      required
                      type="date"
                      value={eventForm.startDate}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        setEventForm((p) => ({
                          ...p,
                          startDate: nextStart,
                          endDate: !p.endDate || p.endDate < nextStart ? nextStart : p.endDate,
                        }));
                      }}
                      className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                      End Date *
                    </label>
                    <input
                      required
                      type="date"
                      min={eventForm.startDate}
                      value={eventForm.endDate}
                      onChange={(e) => setEventForm((p) => ({ ...p, endDate: e.target.value }))}
                      className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                </div>

                {/* All-Day & Specific Time Controls */}
                <div className="p-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[hsl(var(--text-primary))]">All-Day Event</p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        Disable to specify exact start and end times.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={eventForm.isAllDay !== false}
                      onClick={() =>
                        setEventForm((p) => ({
                          ...p,
                          isAllDay: p.isAllDay === false,
                          startTime: p.startTime || '09:00',
                          endTime: p.endTime || '15:00',
                        }))
                      }
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center shrink-0 ${
                        eventForm.isAllDay !== false
                          ? 'bg-[hsl(var(--accent))] justify-end'
                          : 'bg-[hsl(var(--border))] justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  {eventForm.isAllDay === false && (
                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[hsl(var(--border)/0.6)]">
                      <div>
                        <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                          Start Time *
                        </label>
                        <input
                          required
                          type="time"
                          value={eventForm.startTime || '09:00'}
                          onChange={(e) => setEventForm((p) => ({ ...p, startTime: e.target.value }))}
                          className="w-full h-10 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                          End Time *
                        </label>
                        <input
                          required
                          type="time"
                          value={eventForm.endTime || '15:00'}
                          onChange={(e) => setEventForm((p) => ({ ...p, endTime: e.target.value }))}
                          className="w-full h-10 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Location / Venue (Optional — disabled automatically for closures, reopenings & holiday breaks) */}
                <div className="p-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                        <MapPinOff className="w-3.5 h-3.5 text-[hsl(var(--text-tertiary))]" />
                        No Location Needed
                      </p>
                      <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                        For school closures, reopenings, holiday breaks, and public holidays.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(eventForm.noLocation)}
                      onClick={() =>
                        setEventForm((p) => {
                          const nextNoLoc = !p.noLocation;
                          return {
                            ...p,
                            noLocation: nextNoLoc,
                            location: nextNoLoc ? '' : p.location,
                          };
                        })
                      }
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center shrink-0 ${
                        eventForm.noLocation
                          ? 'bg-[hsl(var(--accent))] justify-end'
                          : 'bg-[hsl(var(--border))] justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                    </button>
                  </div>

                  {!eventForm.noLocation && (
                    <div className="pt-2 border-t border-[hsl(var(--border)/0.6)]">
                      <label className="block text-[10px] font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                        Location / Venue (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Main Auditorium / Examination Hall A"
                        value={eventForm.location}
                        onChange={(e) => setEventForm((p) => ({ ...p, location: e.target.value }))}
                        className="w-full h-10 px-3.5 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-semibold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Description / Event Notes
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Additional details regarding timetables, dress codes, or required materials..."
                    value={eventForm.description}
                    onChange={(e) => setEventForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full p-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  />
                </div>

                {/* Publish vs Draft Toggle */}
                <div className="p-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                      {eventForm.isPublished !== false ? (
                        <Globe className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      {eventForm.isPublished !== false ? 'Published to Portals' : 'Save as Draft'}
                    </p>
                    <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                      {eventForm.isPublished !== false
                        ? 'Visible immediately to the selected target audience.'
                        : 'Only calendar administrators can view draft events.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={eventForm.isPublished !== false}
                    onClick={() =>
                      setEventForm((p) => ({
                        ...p,
                        isPublished: p.isPublished === false,
                      }))
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center shrink-0 ${
                      eventForm.isPublished !== false
                        ? 'bg-emerald-500 justify-end'
                        : 'bg-amber-500/60 justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                  </button>
                </div>
              </div>

              {/* Sticky Modal Footer */}
              <div className="flex gap-3 px-5 py-4 sm:px-7 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.95)] shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingEvent(false);
                    setEditingEvent(null);
                  }}
                  className="flex-1 py-2.5 min-h-[42px] rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 min-h-[42px] rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 transition-all shadow-sm disabled:opacity-50"
                >
                  {saving
                    ? 'Saving…'
                    : editingEvent
                    ? eventForm.isPublished === false
                      ? 'Save Draft Changes'
                      : 'Save & Publish'
                    : eventForm.isPublished === false
                    ? 'Save as Draft'
                    : 'Publish Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 6. View Details Modal ── */}
      {viewingEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setViewingEvent(null)}
        >
          <div
            className="relative w-full sm:max-w-lg glass-card p-5 sm:p-7 shadow-2xl border border-[hsl(var(--border))] rounded-t-3xl sm:rounded-3xl space-y-4 sm:space-y-5 max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-block text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                      CATEGORY_COLORS[viewingEvent.category]?.bg || 'bg-blue-500/10'
                    } ${CATEGORY_COLORS[viewingEvent.category]?.text || 'text-blue-400'} ${
                      CATEGORY_COLORS[viewingEvent.category]?.border || 'border-blue-500/20'
                    }`}
                  >
                    {viewingEvent.category}
                  </span>
                  <span
                    className={`inline-block text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                      viewingEvent.is_published
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    {viewingEvent.is_published ? 'Published' : 'Draft'}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))] break-words">
                  {viewingEvent.title}
                </h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  Session: {viewingEvent.academic_year_name || 'All Sessions'}
                  {viewingEvent.term_name ? ` • ${viewingEvent.term_name}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEvent(null)}
                className="p-2 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] rounded-xl hover:bg-[hsl(var(--bg-tertiary))] shrink-0"
                aria-label="Close details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                <span className="text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold block">
                  Start Date
                </span>
                <span className="font-bold text-[hsl(var(--text-primary))]">
                  {formatDateDisplay(viewingEvent.start_date)}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                <span className="text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold block">
                  End Date
                </span>
                <span className="font-bold text-[hsl(var(--text-primary))]">
                  {formatDateDisplay(viewingEvent.end_date)}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                <span className="text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold block">
                  Time Window
                </span>
                <span className="font-bold text-[hsl(var(--text-primary))]">
                  {formatEventTimeRange(viewingEvent.is_all_day, viewingEvent.start_time, viewingEvent.end_time)}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                <span className="text-[10px] text-[hsl(var(--text-tertiary))] uppercase font-bold block">
                  Audience
                </span>
                <span className="font-bold text-[hsl(var(--text-primary))]">
                  {formatAudienceLabel(viewingEvent.audience)}
                </span>
              </div>
            </div>

            {viewingEvent.location && (
              <div className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] text-xs flex items-center gap-2">
                <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="font-semibold text-[hsl(var(--text-primary))] break-words">
                  Location: {viewingEvent.location}
                </span>
              </div>
            )}

            {viewingEvent.description && (
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-[hsl(var(--text-tertiary))]">
                  Event Notes &amp; Details
                </label>
                <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] leading-relaxed p-3 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] break-words">
                  {viewingEvent.description}
                </p>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-between gap-2.5 pt-3 border-t border-[hsl(var(--border))]">
              <button
                type="button"
                onClick={() => {
                  const ics = buildCalendarIcs([viewingEvent], {
                    calendarName: viewingEvent.title,
                    tenantSlug: tenant,
                  });
                  triggerTextDownload(
                    ics,
                    `${viewingEvent.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'event'}.ics`,
                    'text/calendar;charset=utf-8'
                  );
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))]"
              >
                <Download className="w-3.5 h-3.5" /> Add to Calendar (.ics)
              </button>
              <div className="flex flex-col-reverse sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const evt = viewingEvent;
                    setViewingEvent(null);
                    openEditModal(evt);
                  }}
                  className="px-5 py-2.5 min-h-[42px] rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                >
                  Edit Event
                </button>
                <button
                  type="button"
                  onClick={() => setViewingEvent(null)}
                  className="px-6 py-2.5 min-h-[42px] rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 7. Delete Modal ── */}
      {deletingEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => !saving && setDeletingEvent(null)}
        >
          <div
            className="relative w-full sm:max-w-md glass-card p-5 sm:p-7 shadow-2xl border border-[hsl(var(--border))] rounded-t-3xl sm:rounded-3xl space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 bg-red-500/10 text-red-400 rounded-2xl flex items-center justify-center mx-auto border border-red-500/20">
              <AlertCircle className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))]">
                Delete Calendar Event?
              </h3>
              <p className="text-xs text-[hsl(var(--text-tertiary))] leading-relaxed">
                Are you sure you want to delete{' '}
                <strong className="text-[hsl(var(--text-primary))]">
                  &ldquo;{deletingEvent.title}&rdquo;
                </strong>
                ? This will remove the event from student, teacher, and parent calendars.
              </p>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingEvent(null)}
                className="flex-1 py-2.5 min-h-[42px] rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteEvent}
                disabled={saving}
                className="flex-1 py-2.5 min-h-[42px] rounded-xl bg-red-500 text-white text-xs font-bold hover:bg-red-600 transition-all shadow-sm disabled:opacity-50"
              >
                {saving ? 'Deleting…' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── 8. Import National Holidays Modal ── */}
      {isHolidayModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => !importingHolidays && setIsHolidayModalOpen(false)}
        >
          <div
            className="relative w-full sm:max-w-2xl glass-card shadow-2xl border border-[hsl(var(--border))] rounded-t-3xl sm:rounded-3xl max-h-[92dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-5 py-4 sm:px-7 sm:py-5 border-b border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.95)] shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))] flex items-center gap-2">
                  <Landmark className="w-5 h-5 text-rose-400 shrink-0" />
                  <span>Add Known National Holidays</span>
                </h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))] mt-0.5">
                  Import public holidays for your country. All holidays are added as all-day events without a location.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !importingHolidays && setIsHolidayModalOpen(false)}
                className="p-2 text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))] rounded-xl hover:bg-[hsl(var(--bg-tertiary))] shrink-0"
                aria-label="Close national holidays modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-4 sm:px-7 sm:py-5 overflow-y-auto space-y-4 flex-1">
              {holidayModalError && (
                <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-400 font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{holidayModalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Country / Region
                  </label>
                  <select
                    value={holidayCountry}
                    onChange={(e) => {
                      const nextCountry = e.target.value as HolidayCountryCode;
                      setHolidayCountry(nextCountry);
                      setHolidayDrafts(buildHolidayDraftsList(nextCountry, holidayYear));
                    }}
                    className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  >
                    {SUPPORTED_HOLIDAY_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Calendar Year
                  </label>
                  <select
                    value={holidayYear}
                    onChange={(e) => {
                      const nextYear = Number(e.target.value);
                      setHolidayYear(nextYear);
                      setHolidayDrafts(buildHolidayDraftsList(holidayCountry, nextYear));
                    }}
                    className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] tabular-nums"
                  >
                    {[new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1, new Date().getFullYear() + 2].map(
                      (yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Assign to Session (Optional)
                  </label>
                  <select
                    value={holidayAcademicYearId}
                    onChange={(e) => {
                      const nextYearId = e.target.value;
                      const nextSess = sessions.find((s) => s.id === nextYearId);
                      const termValid = nextSess?.terms?.some((t) => t.id === holidayTermId);
                      setHolidayAcademicYearId(nextYearId);
                      if (!termValid) setHolidayTermId('');
                    }}
                    className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
                  >
                    <option value="">General / All Sessions</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} Session {s.is_current ? '(Active)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[hsl(var(--text-tertiary))] uppercase tracking-wider mb-1">
                    Assign to Term (Optional)
                  </label>
                  <select
                    value={holidayTermId}
                    disabled={!holidayAcademicYearId || holidayModalTerms.length === 0}
                    onChange={(e) => setHolidayTermId(e.target.value)}
                    className="w-full h-11 px-3 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl font-bold text-xs sm:text-sm text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))] disabled:opacity-50"
                  >
                    <option value="">
                      {!holidayAcademicYearId ? 'Select session first' : 'Whole Session (All Terms)'}
                    </option>
                    {holidayModalTerms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} {t.is_current ? '(Active)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {getHolidayCountryInfo(holidayCountry).hasVariableLunarHolidays && (
                <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/10 text-xs text-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>{getHolidayCountryInfo(holidayCountry).lunarNote}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsHolidayModalOpen(false);
                      openCreateModal(`${holidayYear}-01-01`, 'holiday_break');
                    }}
                    className="text-xs font-bold text-amber-200 underline underline-offset-2 whitespace-nowrap shrink-0 text-left"
                  >
                    Add Custom Holiday
                  </button>
                </div>
              )}

              {/* Selection Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs font-bold text-[hsl(var(--text-secondary))] tabular-nums">
                  {holidayDrafts.filter((d) => d.selected).length} of {holidayDrafts.length} holidays selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setHolidayDrafts((prev) =>
                        prev.map((d) => ({ ...d, selected: !d.alreadyExists }))
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] whitespace-nowrap"
                  >
                    Select Missing Only
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHolidayDrafts((prev) => prev.map((d) => ({ ...d, selected: false })))
                    }
                    className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] whitespace-nowrap"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Holiday Rows */}
              <div className="divide-y divide-[hsl(var(--border)/0.7)] border border-[hsl(var(--border))] rounded-2xl overflow-hidden bg-[hsl(var(--bg-tertiary)/0.25)]">
                {holidayDrafts.map((item, idx) => (
                  <div
                    key={item.key}
                    className={`p-3 flex flex-col sm:flex-row sm:items-center gap-2.5 ${
                      item.alreadyExists ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setHolidayDrafts((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, selected: checked } : row))
                          );
                        }}
                        aria-label={`Select ${item.title}`}
                        className="w-4 h-4 rounded accent-[hsl(var(--accent))] shrink-0 cursor-pointer"
                      />
                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setHolidayDrafts((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, title: val } : row))
                            );
                          }}
                          aria-label={`Holiday title for ${item.key}`}
                          className="w-full bg-transparent text-xs sm:text-sm font-bold text-[hsl(var(--text-primary))] focus:outline-none focus:underline"
                        />
                        <div className="flex items-center gap-2 text-[11px] text-[hsl(var(--text-tertiary))] tabular-nums">
                          <span>{item.weekdayLabel}</span>
                          {item.isWeekend && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-400">Weekend (adjust date if observed)</span>
                            </>
                          )}
                          {item.alreadyExists && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-400 font-semibold">Already on calendar</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <input
                      type="date"
                      value={item.date}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        const dt = parseLocalDate(nextDate);
                        const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                        const dow = Number.isNaN(dt.getTime()) ? 1 : dt.getDay();
                        setHolidayDrafts((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  date: nextDate,
                                  weekdayLabel: dayNames[dow],
                                  isWeekend: dow === 0 || dow === 6,
                                }
                              : row
                          )
                        );
                      }}
                      aria-label={`Date for ${item.title}`}
                      className="h-9 px-2.5 bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] rounded-xl text-xs font-bold text-[hsl(var(--text-primary))] tabular-nums shrink-0 focus:outline-none focus:border-[hsl(var(--accent))]"
                    />
                  </div>
                ))}
              </div>

              <div className="p-3.5 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[hsl(var(--text-primary))] flex items-center gap-1.5">
                    {holidayIsPublished ? (
                      <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    {holidayIsPublished ? 'Publish Immediately' : 'Import as Drafts'}
                  </p>
                  <p className="text-[11px] text-[hsl(var(--text-tertiary))]">
                    {holidayIsPublished
                      ? 'Visible across student, parent, teacher, and exam calendars.'
                      : 'Hidden from portals until reviewed and published.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={holidayIsPublished}
                  onClick={() => setHolidayIsPublished((p) => !p)}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center shrink-0 ${
                    holidayIsPublished
                      ? 'bg-emerald-500 justify-end'
                      : 'bg-amber-500/60 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
                </button>
              </div>
            </div>

            <div className="flex gap-3 px-5 py-4 sm:px-7 border-t border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.95)] shrink-0">
              <button
                type="button"
                disabled={importingHolidays}
                onClick={() => setIsHolidayModalOpen(false)}
                className="flex-1 py-2.5 min-h-[42px] rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importingHolidays || holidayDrafts.every((d) => !d.selected)}
                onClick={handleImportHolidays}
                className="flex-1 py-2.5 min-h-[42px] rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold hover:opacity-90 transition-all shadow-sm disabled:opacity-50"
              >
                {importingHolidays
                  ? 'Importing…'
                  : `Import ${holidayDrafts.filter((d) => d.selected).length} Holiday${
                      holidayDrafts.filter((d) => d.selected).length === 1 ? '' : 's'
                    }`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
