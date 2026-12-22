'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Calendar,
  Clock,
  MapPin,
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  AlertCircle,
  CalendarPlus,
  X,
  ExternalLink,
} from 'lucide-react';
import {
  getAcademicCalendarEvents,
  type AcademicCalendarEvent,
} from '@/app/actions/academic-calendar';
import {
  buildCalendarIcs,
  formatAudienceLabel,
  formatEventTimeRange,
  getLocalDateIso,
  parseCalendarLocalDate,
  triggerTextDownload,
} from '@/lib/academics/calendar-utils';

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

const CATEGORIES = [
  'all',
  'Academic',
  'Holiday',
  'Examinations',
  'Meeting',
  'Sports',
  'Administrative',
] as const;

const WEEKDAYS = [
  { short: 'S', label: 'Sun' },
  { short: 'M', label: 'Mon' },
  { short: 'T', label: 'Tue' },
  { short: 'W', label: 'Wed' },
  { short: 'T', label: 'Thu' },
  { short: 'F', label: 'Fri' },
  { short: 'S', label: 'Sat' },
];

export type PortalCalendarRole = 'student' | 'teacher' | 'parent' | 'exam_office';

interface PortalAcademicCalendarProps {
  tenantSlug?: string;
  portalType: PortalCalendarRole;
  title?: string;
  subtitle?: string;
  defaultCategory?: (typeof CATEGORIES)[number];
  showManageLink?: boolean;
}

export function PortalAcademicCalendar({
  tenantSlug,
  portalType,
  title,
  subtitle,
  defaultCategory = 'all',
  showManageLink = false,
}: PortalAcademicCalendarProps) {
  const params = useParams();
  const tenant = tenantSlug || (params?.tenant as string) || 'demo';

  const todayStr = useMemo(() => getLocalDateIso(), []);
  const [events, setEvents] = useState<AcademicCalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'agenda' | 'month'>('agenda');
  const [selectedCategory, setSelectedCategory] = useState<string>(defaultCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDayStr, setSelectedDayStr] = useState<string>(() => getLocalDateIso());
  const [viewingEvent, setViewingEvent] = useState<AcademicCalendarEvent | null>(null);

  const portalAudience = useMemo(() => {
    switch (portalType) {
      case 'student':
        return 'students' as const;
      case 'parent':
        return 'parents' as const;
      case 'teacher':
      case 'exam_office':
        return 'teachers' as const;
    }
  }, [portalType]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getAcademicCalendarEvents(tenant, {
        publishedOnly: true,
        portalAudience,
        category: selectedCategory,
      });
      if (res.success) {
        setEvents(res.data || []);
      } else {
        setEvents([]);
        setErrorMsg(res.error || 'Unable to load school calendar events.');
      }
    } catch (err) {
      setEvents([]);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load school calendar events.');
    } finally {
      setLoading(false);
    }
  }, [tenant, portalAudience, selectedCategory]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        (ev.description && ev.description.toLowerCase().includes(q)) ||
        (ev.location && ev.location.toLowerCase().includes(q))
    );
  }, [events, searchQuery]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const monthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const selectedDayEvents = useMemo(
    () =>
      filteredEvents.filter(
        (ev) => ev.start_date <= selectedDayStr && ev.end_date >= selectedDayStr
      ),
    [filteredEvents, selectedDayStr]
  );

  const selectedDayLabel = useMemo(
    () =>
      parseCalendarLocalDate(selectedDayStr).toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    [selectedDayStr]
  );

  const heading =
    title ||
    (portalType === 'exam_office'
      ? 'Examination & Academic Calendar'
      : 'Official School Calendar');
  const description =
    subtitle ||
    (portalType === 'parent'
      ? 'Published term dates, PTA meetings, holidays, examination periods, and school events.'
      : portalType === 'teacher'
      ? 'Live institutional calendar including academic milestones, exam windows, staff meetings, and breaks.'
      : portalType === 'exam_office'
      ? 'Live examination windows, academic milestones, and institutional deadlines.'
      : 'Track term resumptions, holidays, examinations, PTA meetings, and school events.');

  const downloadSingleEvent = (ev: AcademicCalendarEvent) => {
    const ics = buildCalendarIcs([ev], {
      calendarName: ev.title,
      tenantSlug: tenant,
    });
    const safeSlug = ev.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'event';
    triggerTextDownload(ics, `${safeSlug}.ics`, 'text/calendar;charset=utf-8');
  };

  const downloadAllFiltered = () => {
    const ics = buildCalendarIcs(filteredEvents, {
      calendarName: heading,
      tenantSlug: tenant,
    });
    triggerTextDownload(ics, `${tenant}-${portalType}-calendar.ics`, 'text/calendar;charset=utf-8');
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header Banner */}
      <div className="glass-card p-5 sm:p-6 border border-[hsl(var(--border))] rounded-2xl sm:rounded-3xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-400 text-[10px] font-black tracking-wider uppercase border border-blue-500/25">
              Live Institutional Calendar
            </span>
            <h2 className="text-lg sm:text-2xl font-black text-[hsl(var(--text-primary))]">
              {heading}
            </h2>
            <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] max-w-2xl">
              {description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="grid grid-cols-2 sm:flex items-center bg-[hsl(var(--bg-tertiary))] p-1 rounded-2xl border border-[hsl(var(--border))] w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setViewMode('agenda')}
                className={`px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition-all ${
                  viewMode === 'agenda'
                    ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm'
                    : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
                }`}
              >
                Agenda View
              </button>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition-all ${
                  viewMode === 'month'
                    ? 'bg-[hsl(var(--bg-primary))] text-[hsl(var(--text-primary))] shadow-sm'
                    : 'text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]'
                }`}
              >
                Monthly Grid
              </button>
            </div>

            <button
              type="button"
              disabled={filteredEvents.length === 0}
              onClick={downloadAllFiltered}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--bg-tertiary)/0.7)] text-xs font-bold text-[hsl(var(--text-primary))] hover:border-[hsl(var(--accent)/0.6)] transition-colors disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" /> Export .ICS
            </button>

            {showManageLink && (
              <Link
                href={`/${tenant}/admin/academics/calendar`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-[hsl(var(--accent)/0.12)] border border-[hsl(var(--accent)/0.3)] text-[hsl(var(--accent))] text-xs font-bold hover:bg-[hsl(var(--accent)/0.2)] transition-colors"
              >
                Manage Events <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>

        {/* Search + Category Pills */}
        <div className="space-y-3 pt-2 border-t border-[hsl(var(--border)/0.6)]">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--text-tertiary))]" />
            <input
              type="text"
              placeholder="Search events by title, notes, or venue..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-xs sm:text-sm font-semibold text-[hsl(var(--text-primary))] focus:outline-none focus:border-[hsl(var(--accent))]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 snap-x no-scrollbar text-xs">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`snap-start min-h-[34px] px-3.5 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all border shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-[hsl(var(--accent))] text-white border-[hsl(var(--accent))] shadow-sm'
                    : 'bg-[hsl(var(--bg-tertiary)/0.5)] border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))]'
                }`}
              >
                {cat === 'all' ? 'All Events' : cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-400 font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-7 h-7 border-4 border-[hsl(var(--accent)/0.2)] border-t-[hsl(var(--accent))] rounded-full animate-spin" />
        </div>
      ) : viewMode === 'agenda' ? (
        <div className="space-y-3">
          {filteredEvents.length === 0 ? (
            <div className="glass-card p-8 sm:p-10 text-center rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-2">
              <Calendar className="w-9 h-9 text-[hsl(var(--text-tertiary))] mx-auto" />
              <h3 className="text-sm sm:text-base font-bold text-[hsl(var(--text-primary))]">
                No Published Calendar Events Found
              </h3>
              <p className="text-xs text-[hsl(var(--text-tertiary))] max-w-md mx-auto">
                No upcoming or matching school events are currently published for your view.
              </p>
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const catConfig = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.Academic;
              const startObj = parseCalendarLocalDate(ev.start_date);
              return (
                <div
                  key={ev.id}
                  className="glass-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] hover:border-[hsl(var(--accent)/0.4)] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div className="w-14 h-14 rounded-2xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] font-black uppercase text-[hsl(var(--text-tertiary))] leading-tight">
                        {startObj.toLocaleString('default', { month: 'short' })}
                      </span>
                      <span className="text-lg font-black text-[hsl(var(--text-primary))] leading-tight">
                        {startObj.getDate()}
                      </span>
                    </div>

                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setViewingEvent(ev)}
                          className="text-sm sm:text-base font-black text-[hsl(var(--text-primary))] hover:text-[hsl(var(--accent))] transition-colors text-left break-words"
                        >
                          {ev.title}
                        </button>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border shrink-0 ${catConfig.bg} ${catConfig.text} ${catConfig.border}`}
                        >
                          {ev.category}
                        </span>
                        {ev.term_name && (
                          <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 shrink-0">
                            {ev.term_name}
                          </span>
                        )}
                      </div>

                      {ev.description && (
                        <p className="text-xs text-[hsl(var(--text-secondary))] line-clamp-2">
                          {ev.description}
                        </p>
                      )}

                      <div className="flex items-center gap-x-3.5 gap-y-1 text-[11px] text-[hsl(var(--text-tertiary))] flex-wrap font-medium">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[hsl(var(--accent))]" />
                          {ev.start_date}
                          {ev.end_date !== ev.start_date ? ` → ${ev.end_date}` : ''}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {formatEventTimeRange(ev.is_all_day, ev.start_time, ev.end_time)}
                        </span>
                        {ev.location && (
                          <span className="flex items-center gap-1 min-w-0">
                            <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            <span className="truncate">{ev.location}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => downloadSingleEvent(ev)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))] text-[hsl(var(--text-primary))] text-xs font-bold hover:border-[hsl(var(--accent))] transition-colors shrink-0"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" /> Add to Calendar
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="glass-card p-3 sm:p-5 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[hsl(var(--border))]">
              <h3 className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))]">
                {monthName}
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCurrentDate(now);
                    setSelectedDayStr(getLocalDateIso(now));
                  }}
                  className="px-3 py-1.5 rounded-xl border border-[hsl(var(--border))] text-xs font-bold text-[hsl(var(--text-secondary))] hover:bg-[hsl(var(--bg-tertiary))]"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentDate(new Date(year, month - 1, 1))}
                  aria-label="Previous month"
                  className="p-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentDate(new Date(year, month + 1, 1))}
                  aria-label="Next month"
                  className="p-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--bg-tertiary))] text-[hsl(var(--text-secondary))]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[10px] sm:text-[11px] font-black uppercase text-[hsl(var(--text-tertiary))]">
              {WEEKDAYS.map((d) => (
                <div key={d.label} className="py-1">
                  <span className="sm:hidden">{d.short}</span>
                  <span className="hidden sm:inline">{d.label}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {Array.from({ length: firstDay }).map((_, i) => (
                <div
                  key={`empty-${i}`}
                  className="min-h-[50px] sm:min-h-[68px] md:min-h-[90px] rounded-xl bg-[hsl(var(--bg-tertiary)/0.15)] opacity-30"
                />
              ))}

              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(
                  dayNum
                ).padStart(2, '0')}`;
                const dayEvents = filteredEvents.filter(
                  (ev) => ev.start_date <= dateStr && ev.end_date >= dateStr
                );
                const isToday = dateStr === todayStr;
                const isSelected = dateStr === selectedDayStr;

                return (
                  <button
                    key={dayNum}
                    type="button"
                    onClick={() => setSelectedDayStr(dateStr)}
                    className={`min-h-[50px] sm:min-h-[68px] md:min-h-[90px] p-1.5 rounded-xl border transition-all text-left flex flex-col justify-between ${
                      isSelected
                        ? 'border-[hsl(var(--accent))] bg-[hsl(var(--accent)/0.12)]'
                        : isToday
                        ? 'border-[hsl(var(--accent)/0.6)] bg-[hsl(var(--accent)/0.05)]'
                        : 'border-[hsl(var(--border)/0.6)] bg-[hsl(var(--bg-tertiary)/0.25)] hover:border-[hsl(var(--accent)/0.5)]'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-black w-5 h-5 rounded-full flex items-center justify-center ${
                        isToday
                          ? 'bg-[hsl(var(--accent))] text-white'
                          : isSelected
                          ? 'text-[hsl(var(--accent))]'
                          : 'text-[hsl(var(--text-primary))]'
                      }`}
                    >
                      {dayNum}
                    </span>

                    {/* Compact dots on phone/tablet */}
                    <div className="flex md:hidden items-center justify-center gap-1 flex-wrap pt-1">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const catCol = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.Academic;
                        return <span key={ev.id} className={`w-1.5 h-1.5 rounded-full ${catCol.dot}`} />;
                      })}
                      {dayEvents.length > 3 && (
                        <span className="text-[8px] font-black text-[hsl(var(--text-tertiary))]">
                          +{dayEvents.length - 3}
                        </span>
                      )}
                    </div>

                    {/* Rich labels on desktop */}
                    <div className="hidden md:block space-y-1 w-full overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => {
                        const catCol = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.Academic;
                        return (
                          <div
                            key={ev.id}
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded truncate border ${catCol.bg} ${catCol.text} ${catCol.border}`}
                          >
                            {ev.title}
                          </div>
                        );
                      })}
                      {dayEvents.length > 2 && (
                        <span className="text-[9px] font-bold text-[hsl(var(--text-tertiary))] block px-1">
                          +{dayEvents.length - 2} more
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Drawer */}
          <div className="glass-card p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-[hsl(var(--border))] space-y-3">
            <div className="pb-2 border-b border-[hsl(var(--border)/0.7)]">
              <span className="text-[10px] font-black uppercase tracking-wider text-[hsl(var(--text-tertiary))] block">
                Selected Day Schedule
              </span>
              <h4 className="text-sm sm:text-base font-black text-[hsl(var(--text-primary))]">
                {selectedDayLabel}
              </h4>
            </div>

            {selectedDayEvents.length === 0 ? (
              <p className="text-xs text-[hsl(var(--text-tertiary))] py-2 text-center">
                No school events scheduled on this date.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {selectedDayEvents.map((ev) => {
                  const catCol = CATEGORY_COLORS[ev.category] || CATEGORY_COLORS.Academic;
                  return (
                    <div
                      key={ev.id}
                      className="p-3 rounded-2xl bg-[hsl(var(--bg-tertiary)/0.45)] border border-[hsl(var(--border))] flex items-center justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => setViewingEvent(ev)}
                        className="min-w-0 text-left flex-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${catCol.dot}`} />
                          <span className="text-xs sm:text-sm font-bold text-[hsl(var(--text-primary))] truncate">
                            {ev.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-[hsl(var(--text-tertiary))] mt-0.5 truncate pl-4">
                          {ev.category} · {formatEventTimeRange(ev.is_all_day, ev.start_time, ev.end_time)}
                          {ev.location ? ` · ${ev.location}` : ''}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadSingleEvent(ev)}
                        className="p-2 rounded-xl border border-[hsl(var(--border))] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--accent))]"
                        title="Download .ics"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Event Details Modal */}
      {viewingEvent && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => setViewingEvent(null)}
        >
          <div
            className="w-full sm:max-w-md glass-card p-5 sm:p-6 border border-[hsl(var(--border))] rounded-t-3xl sm:rounded-3xl space-y-4 max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[hsl(var(--border))]">
              <div className="space-y-1 min-w-0">
                <span
                  className={`inline-block text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                    CATEGORY_COLORS[viewingEvent.category]?.bg || 'bg-blue-500/10'
                  } ${CATEGORY_COLORS[viewingEvent.category]?.text || 'text-blue-400'} ${
                    CATEGORY_COLORS[viewingEvent.category]?.border || 'border-blue-500/20'
                  }`}
                >
                  {viewingEvent.category}
                </span>
                <h3 className="text-base sm:text-lg font-black text-[hsl(var(--text-primary))] break-words">
                  {viewingEvent.title}
                </h3>
                <p className="text-xs text-[hsl(var(--text-tertiary))]">
                  {viewingEvent.academic_year_name || 'All Sessions'}
                  {viewingEvent.term_name ? ` • ${viewingEvent.term_name}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEvent(null)}
                className="p-2 rounded-xl text-[hsl(var(--text-tertiary))] hover:text-[hsl(var(--text-primary))]"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                <span className="text-[10px] uppercase font-bold text-[hsl(var(--text-tertiary))] block">
                  Dates
                </span>
                <span className="font-bold text-[hsl(var(--text-primary))]">
                  {viewingEvent.start_date}
                  {viewingEvent.end_date !== viewingEvent.start_date ? ` → ${viewingEvent.end_date}` : ''}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary))] border border-[hsl(var(--border))]">
                <span className="text-[10px] uppercase font-bold text-[hsl(var(--text-tertiary))] block">
                  Time
                </span>
                <span className="font-bold text-[hsl(var(--text-primary))]">
                  {formatEventTimeRange(viewingEvent.is_all_day, viewingEvent.start_time, viewingEvent.end_time)}
                </span>
              </div>
            </div>

            {viewingEvent.location && (
              <div className="p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))] text-xs flex items-center gap-2">
                <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="font-semibold text-[hsl(var(--text-primary))]">
                  {viewingEvent.location}
                </span>
              </div>
            )}

            {viewingEvent.description && (
              <p className="text-xs sm:text-sm text-[hsl(var(--text-secondary))] leading-relaxed p-3 rounded-xl bg-[hsl(var(--bg-tertiary)/0.4)] border border-[hsl(var(--border))]">
                {viewingEvent.description}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[hsl(var(--border))]">
              <span className="text-[11px] text-[hsl(var(--text-tertiary))]">
                Audience: {formatAudienceLabel(viewingEvent.audience)}
              </span>
              <button
                type="button"
                onClick={() => downloadSingleEvent(viewingEvent)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[hsl(var(--accent))] text-white text-xs font-bold"
              >
                <CalendarPlus className="w-3.5 h-3.5" /> Add to Calendar (.ics)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
