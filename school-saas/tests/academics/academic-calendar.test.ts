import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CALENDAR_EVENT_PRESETS,
  buildCalendarCsv,
  buildCalendarIcs,
  buildHolidayDuplicateKey,
  doesEventNotNeedLocation,
  escapeIcsText,
  formatAudienceLabel,
  formatEventTimeRange,
  normalizeCalendarCategory,
  validateAndNormalizeCalendarEventInput,
} from '@/lib/academics/calendar-utils';
import {
  computeEasterSundayUtc,
  getNationalHolidaysForYear,
  resolveHolidayCountryCode,
} from '@/lib/academics/national-holidays';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('validateAndNormalizeCalendarEventInput enforces valid dates, times, categories, all-day and noLocation normalization', () => {
  const missingTitle = validateAndNormalizeCalendarEventInput({
    title: '   ',
    category: 'Academic',
    startDate: '2026-09-10',
    endDate: '2026-09-10',
    isAllDay: true,
  });
  assert.equal(missingTitle.ok, false);

  const reversedDates = validateAndNormalizeCalendarEventInput({
    title: 'Midterm Exams',
    category: 'Examinations',
    startDate: '2026-09-20',
    endDate: '2026-09-15',
    isAllDay: true,
  });
  assert.equal(reversedDates.ok, false);
  assert.match(reversedDates.error, /End date/i);

  const timedMissingTimes = validateAndNormalizeCalendarEventInput({
    title: 'Staff Briefing',
    category: 'Meeting',
    startDate: '2026-09-20',
    endDate: '2026-09-20',
    isAllDay: false,
    startTime: '',
    endTime: '11:00',
  });
  assert.equal(timedMissingTimes.ok, false);

  const timedReversedOnSameDay = validateAndNormalizeCalendarEventInput({
    title: 'Staff Briefing',
    category: 'Meeting',
    startDate: '2026-09-20',
    endDate: '2026-09-20',
    isAllDay: false,
    startTime: '14:00',
    endTime: '10:00',
  });
  assert.equal(timedReversedOnSameDay.ok, false);
  assert.match(timedReversedOnSameDay.error, /End time/i);

  const validAllDay = validateAndNormalizeCalendarEventInput({
    title: '  Founders Day  ',
    category: 'Holidays',
    startDate: '2026-10-01',
    endDate: '2026-10-01',
    startTime: '09:00',
    endTime: '15:00',
    isAllDay: true,
    audience: 'parents',
    isPublished: false,
  });
  assert.equal(validAllDay.ok, true);
  if (validAllDay.ok) {
    assert.equal(validAllDay.data.title, 'Founders Day');
    assert.equal(validAllDay.data.category, 'Holiday');
    assert.equal(validAllDay.data.startTime, null);
    assert.equal(validAllDay.data.endTime, null);
    assert.equal(validAllDay.data.audience, 'parents');
    assert.equal(validAllDay.data.isPublished, false);
  }

  const locationlessClosure = validateAndNormalizeCalendarEventInput({
    title: 'School Closure',
    category: 'Holiday',
    startDate: '2026-12-18',
    endDate: '2027-01-04',
    isAllDay: true,
    noLocation: true,
    location: 'Main Hall',
  });
  assert.equal(locationlessClosure.ok, true);
  if (locationlessClosure.ok) {
    assert.equal(locationlessClosure.data.location, null);
  }

  const validTimed = validateAndNormalizeCalendarEventInput({
    title: 'PTA Consultation',
    category: 'Meeting',
    startDate: '2026-10-05',
    endDate: '2026-10-05',
    startTime: '09:30:00',
    endTime: '11:15',
    isAllDay: false,
  });
  assert.equal(validTimed.ok, true);
  if (validTimed.ok) {
    assert.equal(validTimed.data.startTime, '09:30');
    assert.equal(validTimed.data.endTime, '11:15');
    assert.equal(validTimed.data.isAllDay, false);
  }

  assert.equal(normalizeCalendarCategory('Co-Curricular'), 'Sports');
  assert.equal(formatEventTimeRange(true), 'All Day');
  assert.equal(formatEventTimeRange(false, '09:30', '14:05'), '9:30 AM – 2:05 PM');
  assert.equal(formatAudienceLabel('parents'), 'Parents & Guardians');
  assert.equal(doesEventNotNeedLocation('Academic', 'School Reopening / Resumption'), true);
  assert.equal(doesEventNotNeedLocation('Administrative', 'School Closure Notice'), true);
  assert.equal(doesEventNotNeedLocation('Holiday', 'Christmas Break'), true);
  assert.equal(doesEventNotNeedLocation('Meeting', 'PTA General Meeting'), false);

  const closurePreset = CALENDAR_EVENT_PRESETS.find((p) => p.id === 'closure');
  const reopenPreset = CALENDAR_EVENT_PRESETS.find((p) => p.id === 'reopen');
  const breakPreset = CALENDAR_EVENT_PRESETS.find((p) => p.id === 'holiday_break');
  assert.equal(closurePreset?.noLocation, true);
  assert.equal(reopenPreset?.noLocation, true);
  assert.equal(breakPreset?.noLocation, true);
});

test('national holiday registry calculates exact Easter, fixed, and floating holidays by country', () => {
  assert.equal(computeEasterSundayUtc(2025).toISOString().slice(0, 10), '2025-04-20');
  assert.equal(computeEasterSundayUtc(2026).toISOString().slice(0, 10), '2026-04-05');
  assert.equal(computeEasterSundayUtc(2027).toISOString().slice(0, 10), '2027-03-28');

  assert.equal(resolveHolidayCountryCode('Sierra Leone'), 'SL');
  assert.equal(resolveHolidayCountryCode('uk'), 'GB');
  assert.equal(resolveHolidayCountryCode('USA'), 'US');
  assert.equal(resolveHolidayCountryCode(null), 'SL');

  const sl2026 = getNationalHolidaysForYear('SL', 2026);
  assert.ok(sl2026.some((h) => h.title === 'Independence Day' && h.date === '2026-04-27'));
  assert.ok(sl2026.some((h) => h.title === 'Good Friday' && h.date === '2026-04-03'));
  assert.ok(sl2026.some((h) => h.title === 'Easter Monday' && h.date === '2026-04-06'));
  assert.ok(sl2026.some((h) => h.title === 'Armed Forces Day' && h.date === '2026-02-18'));

  const us2026 = getNationalHolidaysForYear('US', 2026);
  assert.ok(us2026.some((h) => h.title === 'Memorial Day' && h.date === '2026-05-25'));
  assert.ok(us2026.some((h) => h.title === 'Labor Day' && h.date === '2026-09-07'));
  assert.ok(us2026.some((h) => h.title === 'Thanksgiving Day' && h.date === '2026-11-26'));

  assert.equal(
    buildHolidayDuplicateKey('2026-04-27', '  Independence   Day '),
    '2026-04-27::independence day'
  );
});

test('buildCalendarIcs emits valid RFC 5545 output with exclusive all-day DTEND and escaped text', () => {
  const escaped = escapeIcsText('Line 1; with, comma\nLine 2 \\ slash');
  assert.equal(escaped, 'Line 1\\; with\\, comma\\nLine 2 \\\\ slash');

  const ics = buildCalendarIcs(
    [
      {
        id: 'evt-1',
        title: 'Independence Break, 2026',
        description: 'School closed;\nResume Monday',
        category: 'Holiday',
        start_date: '2026-10-01',
        end_date: '2026-10-02',
        is_all_day: true,
        location: null,
        is_published: true,
      },
      {
        id: 'evt-2',
        title: 'PTA General Meeting',
        category: 'Meeting',
        start_date: '2026-10-10',
        end_date: '2026-10-10',
        start_time: '09:30',
        end_time: '11:00',
        is_all_day: false,
        is_published: false,
      },
    ],
    {
      calendarName: 'Demo School Calendar',
      tenantSlug: 'demo',
      now: new Date('2026-09-01T12:00:00Z'),
    }
  );

  assert.match(ics, /BEGIN:VCALENDAR\r\nVERSION:2\.0/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261001\r\nDTEND;VALUE=DATE:20261003/);
  assert.match(ics, /SUMMARY:Independence Break\\, 2026/);
  assert.match(ics, /DESCRIPTION:School closed\\;\\nResume Monday/);
  assert.doesNotMatch(ics, /LOCATION:/);
  assert.match(ics, /STATUS:CONFIRMED/);
  assert.match(ics, /DTSTART:20261010T093000\r\nDTEND:20261010T110000/);
  assert.match(ics, /STATUS:TENTATIVE/);
});

test('buildCalendarCsv neutralizes formula injection prefixes', () => {
  const csv = buildCalendarCsv([
    {
      id: 'evt-csv-1',
      title: '=HYPERLINK("http://evil.example","Click")',
      category: 'Academic',
      start_date: '2026-09-14',
      end_date: '2026-09-14',
      is_all_day: true,
      location: '+Hall A',
      audience: 'students',
      is_published: true,
    },
  ]);

  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /"'\+Hall A"/);
});

test('academic calendar portals use live calendar data without hardcoded July/Aug 2026 mock schedules', () => {
  const studentPortal = readRepoFile('src/app/[tenant]/admin/students/portal/page.tsx');
  const teacherTab = readRepoFile('src/components/teacher/tabs/CalendarTab.tsx');
  const parentPortal = readRepoFile('src/app/[tenant]/admin/parents/portal/page.tsx');
  const teacherPortal = readRepoFile('src/app/[tenant]/admin/teachers/portal/page.tsx');
  const examCalendarTab = readRepoFile('src/components/exam-office/tabs/CalendarTab.tsx');

  for (const [label, src] of [
    ['student portal', studentPortal],
    ['teacher tab', teacherTab],
    ['parent portal', parentPortal],
    ['teacher portal', teacherPortal],
    ['exam office tab', examCalendarTab],
  ]) {
    assert.ok(src.includes('PortalAcademicCalendar'), `${label} must render PortalAcademicCalendar`);
  }

  assert.doesNotMatch(studentPortal, /July 2026 Academic Calendar/);
  assert.doesNotMatch(teacherTab, /Mid-Term Mathematics Exam — SS2A/);
  assert.doesNotMatch(examCalendarTab, /Aug 18, 2026/);
});

test('getAcademicCalendarEvents and getTenantCalendarRegion keep reads on session client; importNationalHolidays uses canonical auth', () => {
  const actionsSource = readRepoFile('src/app/actions/academic-calendar.ts');
  const readStart = actionsSource.indexOf('export async function getAcademicCalendarEvents(');
  const createStart = actionsSource.indexOf('export async function createCalendarEvent(');
  assert.ok(readStart >= 0 && createStart > readStart);

  const readBody = actionsSource.slice(readStart, createStart);
  assert.doesNotMatch(readBody, /getPgPool\(/);
  assert.doesNotMatch(readBody, /createAdminClient\(/);

  const regionStart = actionsSource.indexOf('export async function getTenantCalendarRegion(');
  assert.ok(regionStart >= 0);
  const regionBody = actionsSource.slice(regionStart);
  assert.doesNotMatch(regionBody, /getPgPool\(/);
  assert.doesNotMatch(regionBody, /createAdminClient\(/);

  const importStart = actionsSource.indexOf('export async function importNationalHolidays(');
  assert.ok(importStart >= 0 && regionStart > importStart);
  const importBody = actionsSource.slice(importStart, regionStart);
  assert.match(importBody, /executeAuthorizedServerAction\(/);
  assert.match(importBody, /permission:\s*'calendar\.events\.manage'/);
  assert.match(importBody, /validateCalendarEventReferences\(/);
});
