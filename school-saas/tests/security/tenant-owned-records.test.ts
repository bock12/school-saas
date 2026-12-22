import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertTenantOwnedRecords,
  type TenantOwnershipQueryClient,
} from '@/lib/actions/tenant-owned-records';

function fakePool(rowsFor: (table: string, id: unknown, tenantId: unknown) => unknown[] = () => [{ id: 'owned' }]) {
  const calls: Array<{ query: string; parameters: unknown[] }> = [];
  const pool: TenantOwnershipQueryClient = {
    query: async (query, parameters) => {
      calls.push({ query, parameters });
      const table = query.match(/FROM public\.([a-z_]+)/)?.[1] || '';
      return { rows: rowsFor(table, parameters[0], parameters[1]) };
    },
  };
  return { pool, calls };
}

test('tenant ownership validator accepts related IDs owned by the authorized tenant', async () => {
  const h = fakePool((_table, _id, tenantId) => tenantId === 'tenant-a' ? [{ id: 'owned' }] : []);
  await assertTenantOwnedRecords(h.pool, 'tenant-a', [
    { table: 'academic_years', id: 'year-a', label: 'Academic year' },
    { table: 'subjects', id: 'subject-a', label: 'Subject' },
    { table: 'teachers', id: 'teacher-a', label: 'Teacher' },
  ]);
  assert.equal(h.calls.length, 3);
  for (const call of h.calls) {
    assert.match(call.query, /WHERE id = \$1 AND tenant_id = \$2/);
    assert.deepEqual(call.parameters.slice(1), ['tenant-a']);
  }
});

test('foreign-tenant related IDs fail closed', async () => {
  const h = fakePool(() => []);
  await assert.rejects(
    assertTenantOwnedRecords(h.pool, 'tenant-a', [
      { table: 'teachers', id: 'teacher-from-tenant-b', label: 'Teacher' },
    ]),
    /Teacher does not belong to the authorized school/,
  );
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.calls[0].parameters, ['teacher-from-tenant-b', 'tenant-a']);
});

test('missing optional related IDs are skipped without issuing a query', async () => {
  const h = fakePool();
  await assertTenantOwnedRecords(h.pool, 'tenant-a', [
    { table: 'terms', id: null, label: 'Term' },
    { table: 'teachers', id: undefined, label: 'Teacher' },
  ]);
  assert.equal(h.calls.length, 0);
});

test('related IDs are SQL parameters and cannot alter the fixed table/query structure', async () => {
  const hostileId = "x' OR 1=1 --";
  const h = fakePool(() => []);
  await assert.rejects(
    assertTenantOwnedRecords(h.pool, 'tenant-a', [
      { table: 'subjects', id: hostileId, label: 'Subject' },
    ]),
    /Subject does not belong to the authorized school/,
  );
  assert.equal(h.calls[0].query.includes(hostileId), false);
  assert.deepEqual(h.calls[0].parameters, [hostileId, 'tenant-a']);
});
