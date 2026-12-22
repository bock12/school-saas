import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildCalendarCsv,
  buildCalendarIcs,
  escapeIcsText,
  formatAudienceLabel,
  formatEventTimeRange,
  normalizeCalendarCategory,
  validateAndNormalizeCalendarEventInput,
} from '@/lib/academics/calendar-utils';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('validateAndNormalizeCalendarEventInput enforces valid dates, times, categories, and all-day normalization', () => {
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
        location: 'Campus Wide',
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

test('getAcademicCalendarEvents keeps reads on session client (no privileged bypass)', () => {
  const actionsSource = readRepoFile('src/app/actions/academic-calendar.ts');
  const readStart = actionsSource.indexOf('export async function getAcademicCalendarEvents(');
  const createStart = actionsSource.indexOf('export async function createCalendarEvent(');
  assert.ok(readStart >= 0 && createStart > readStart);

  const readBody = actionsSource.slice(readStart, createStart);
  assert.doesNotMatch(readBody, /getPgPool\(/);
  assert.doesNotMatch(readBody, /createAdminClient\(/);
});
