import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatSectionDisplayName,
  formatArmLabelWithStream,
  groupSectionsByStream,
  checkStreamSectionConsistency,
  partitionStreamsForClassTier,
} from '@/lib/academics/class-structure';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Class Structure (Level -> Stream -> Section) Utilities & Contracts', () => {
  test('formatSectionDisplayName avoids duplicating stream token for free-text arm labels', () => {
    assert.equal(formatSectionDisplayName('SS 1', '1', 'Science'), 'SS 1 Science 1');
    assert.equal(formatSectionDisplayName('SS 1', 'Science 1', 'Science'), 'SS 1 Science 1');
    assert.equal(formatSectionDisplayName('SS 2', 'Art 2', 'Art'), 'SS 2 Art 2');
    assert.equal(formatSectionDisplayName('SS 1', 'Arm A', 'Commercial'), 'SS 1 Commercial Arm A');
    assert.equal(formatSectionDisplayName('JSS 1', 'Gold', null), 'JSS 1 Gold');
    assert.equal(formatArmLabelWithStream('1', 'Science'), 'Science 1');
    assert.equal(formatArmLabelWithStream('Science 1', 'Science'), 'Science 1');
  });

  test('groupSectionsByStream groups sections by stream, sorts arms naturally, and places unstreamed last', () => {
    const groups = groupSectionsByStream([
      { id: '1', name: 'B', stream_id: null, stream_name: null, stream_code: null },
      { id: '2', name: 'Science 10', stream_id: 's-sci', stream_name: 'Science', stream_code: 'SCI' },
      { id: '3', name: 'Art 1', stream_id: 's-art', stream_name: 'Art', stream_code: 'ART' },
      { id: '4', name: 'Science 2', stream_id: 's-sci', stream_name: 'Science', stream_code: 'SCI' },
      { id: '5', name: 'A', stream_id: null, stream_name: null, stream_code: null },
    ]);

    assert.deepEqual(
      groups.map((g) => g.streamName),
      ['Art', 'Science', 'General / Unstreamed']
    );
    assert.deepEqual(
      groups[1].sections.map((s) => s.name),
      ['Science 2', 'Science 10']
    );
    assert.deepEqual(
      groups[2].sections.map((s) => s.name),
      ['A', 'B']
    );
  });

  test('checkStreamSectionConsistency allows matches/unlinked sections and blocks conflicts clearly', () => {
    assert.deepEqual(
      checkStreamSectionConsistency({
        sectionName: 'Science 1',
        sectionStreamId: 's-sci',
        sectionStreamName: 'Science',
        requestedStreamId: 's-sci',
        requestedStreamName: 'Science',
      }),
      { ok: true }
    );

    assert.deepEqual(
      checkStreamSectionConsistency({
        sectionName: 'Arm A',
        sectionStreamId: null,
        requestedStreamId: 's-art',
      }),
      { ok: true }
    );

    const conflict = checkStreamSectionConsistency({
      sectionName: 'Science 1',
      sectionStreamId: 's-sci',
      sectionStreamName: 'Science',
      requestedStreamId: 's-art',
      requestedStreamName: 'Art',
    });
    assert.equal(conflict.ok, false);
    if (!conflict.ok) {
      assert.match(conflict.message, /Science 1/);
      assert.match(conflict.message, /Science/);
      assert.match(conflict.message, /Art/);
    }
  });

  test('partitionStreamsForClassTier prioritizes streams matching class tier', () => {
    const streams = [
      { id: '1', name: 'Science', code: 'SCI', level: 'SSS' },
      { id: '2', name: 'General', code: 'GEN', level: 'ALL' },
      { id: '3', name: 'Pre-Voc', code: 'PVO', level: 'JSS' },
    ];
    const sss = partitionStreamsForClassTier(streams, 'Senior Secondary');
    assert.deepEqual(
      sss.recommended.map((s) => s.code),
      ['SCI', 'GEN']
    );
    assert.deepEqual(
      sss.other.map((s) => s.code),
      ['PVO']
    );
  });

  test('migration 075 defines nullable stream_id, stream-aware unique index, and cross-tenant integrity trigger', () => {
    const sql = read('supabase/migrations/075_section_streams.sql');
    assert.match(sql, /ADD COLUMN IF NOT EXISTS stream_id UUID REFERENCES public\.curriculum_streams\(id\)/);
    assert.match(sql, /uq_sections_class_stream_name/);
    assert.match(sql, /LOWER\(BTRIM\(name\)\)/);
    assert.match(sql, /validate_section_stream_tenant_integrity/);
    assert.match(sql, /NOTIFY pgrst, 'reload schema'/);
  });

  test('academics-hub, stream-assignments, offerings, and allocations enforce stream consistency and auth', () => {
    const hub = read('src/lib/actions/academics-hub.ts');
    assert.match(hub, /export async function syncSectionStreamOfferings/);
    assert.match(hub, /SECTION_STREAM_MIGRATION_HINT/);
    assert.match(hub, /sync_offerings/);

    const sa = read('src/app/actions/stream-assignments.ts');
    assert.match(sa, /checkStreamSectionConsistency/);
    assert.match(sa, /override_stream_mismatch/);

    const off = read('src/lib/actions/offerings.ts');
    assert.match(off, /checkStreamSectionConsistency/);
    assert.match(off, /effectiveStreamId/);

    const alloc = read('src/lib/actions/allocations.ts');
    assert.match(alloc, /checkStreamSectionConsistency/);
    assert.match(alloc, /effectiveStreamId/);
  });
});
