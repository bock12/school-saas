import test from 'node:test';
import assert from 'node:assert/strict';
import { assertCalendarEventReferences, type CalendarEventReferenceLookup } from '@/lib/actions/calendar-event-references';

function createLookup(overrides: Partial<CalendarEventReferenceLookup> = {}) {
  const calls: string[] = [];
  const adapter: CalendarEventReferenceLookup = {
    findAcademicYear: async (id, tenantId) => { calls.push('year:' + id + ':' + tenantId); return { id }; },
    findTerm: async (id, tenantId) => { calls.push('term:' + id + ':' + tenantId); return { id, academic_year_id: 'year-a' }; },
    ...overrides,
  };
  return { adapter, calls };
}

test('calendar references accept same-tenant year and matching term', async () => {
  const h = createLookup(); await assertCalendarEventReferences(h.adapter, 'tenant-a', 'year-a', 'term-a');
  assert.deepEqual(h.calls, ['year:year-a:tenant-a', 'term:term-a:tenant-a']);
});

test('calendar references reject a foreign academic year', async () => {
  const h = createLookup({ findAcademicYear: async () => null });
  await assert.rejects(assertCalendarEventReferences(h.adapter, 'tenant-a', 'foreign-year', null), /Academic year does not belong to the authorized school/);
});

test('calendar references reject a foreign term', async () => {
  const h = createLookup({ findTerm: async () => null });
  await assert.rejects(assertCalendarEventReferences(h.adapter, 'tenant-a', null, 'foreign-term'), /Term does not belong to the authorized school/);
});

test('calendar references reject a term linked to another academic year', async () => {
  const h = createLookup({ findTerm: async (id) => ({ id, academic_year_id: 'year-b' }) });
  await assert.rejects(assertCalendarEventReferences(h.adapter, 'tenant-a', 'year-a', 'term-b'), /Selected term does not belong to the selected academic year/);
});

test('calendar references allow events without optional year or term', async () => {
  const h = createLookup(); await assertCalendarEventReferences(h.adapter, 'tenant-a', null, null);
  assert.deepEqual(h.calls, []);
});