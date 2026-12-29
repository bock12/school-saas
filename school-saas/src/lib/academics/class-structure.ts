export interface SectionStreamRef {
  id: string;
  name: string;
  stream_id?: string | null;
  stream_name?: string | null;
  stream_code?: string | null;
}

export interface StreamOptionLike {
  id: string;
  name: string;
  code: string;
  level?: string | null;
  sort_order?: number | null;
}

export interface SectionStreamGroup<T extends SectionStreamRef = SectionStreamRef> {
  streamId: string | null;
  streamName: string;
  streamCode: string | null;
  sections: T[];
}

/**
 * Formats a full class + stream + section display label while avoiding duplicated
 * stream tokens when admins enter free-text arm names like "Science 1" under the
 * Science stream.
 */
export function formatSectionDisplayName(
  className: string,
  sectionName: string,
  streamName?: string | null
): string {
  const cls = className.trim();
  const sec = sectionName.trim();
  const str = (streamName || '').trim();

  if (!str) {
    return [cls, sec].filter(Boolean).join(' ');
  }

  const normalizedSec = sec.toLowerCase();
  const normalizedStr = str.toLowerCase();

  // Avoid "SS 1 Science Science 1" when the free-text label already names the stream
  const secWords = normalizedSec.split(/\s+/).filter(Boolean);
  const strWords = normalizedStr.split(/\s+/).filter(Boolean);
  const secAlreadyContainsStream =
    normalizedSec === normalizedStr ||
    normalizedSec.startsWith(`${normalizedStr} `) ||
    normalizedSec.includes(` ${normalizedStr} `) ||
    normalizedSec.endsWith(` ${normalizedStr}`) ||
    (strWords.length === 1 && secWords.includes(strWords[0]));

  if (secAlreadyContainsStream) {
    return [cls, sec].filter(Boolean).join(' ');
  }

  return [cls, str, sec].filter(Boolean).join(' ');
}

/**
 * Formats just the compact arm label shown inside a grouped stream bucket or chip.
 */
export function formatArmLabelWithStream(
  sectionName: string,
  streamName?: string | null
): string {
  const sec = sectionName.trim();
  const str = (streamName || '').trim();
  if (!str) return sec;
  const full = formatSectionDisplayName('', sec, str);
  return full || sec;
}

/**
 * Groups class sections by their linked stream, ordering named streams first
 * (alphabetically, falling back to stream code) and unstreamed/general arms last.
 */
export function groupSectionsByStream<T extends SectionStreamRef>(
  sections: T[]
): SectionStreamGroup<T>[] {
  const groups = new Map<string, SectionStreamGroup<T>>();

  for (const sec of sections) {
    const streamId = sec.stream_id || null;
    const key = streamId || '__general__';
    let group = groups.get(key);
    if (!group) {
      group = {
        streamId,
        streamName: streamId ? sec.stream_name || 'Unnamed Stream' : 'General / Unstreamed',
        streamCode: streamId ? sec.stream_code || null : null,
        sections: [],
      };
      groups.set(key, group);
    }
    group.sections.push(sec);
  }

  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      sections: [...group.sections].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      ),
    }))
    .sort((a, b) => {
      if (a.streamId === null && b.streamId !== null) return 1;
      if (a.streamId !== null && b.streamId === null) return -1;
      return a.streamName.localeCompare(b.streamName);
    });
}

/**
 * Validates that a requested stream does not contradict a section's linked stream.
 */
export function checkStreamSectionConsistency(params: {
  sectionName?: string | null;
  sectionStreamId?: string | null;
  sectionStreamName?: string | null;
  requestedStreamId?: string | null;
  requestedStreamName?: string | null;
}): { ok: true } | { ok: false; message: string } {
  const sectionStreamId = params.sectionStreamId || null;
  const requestedStreamId = params.requestedStreamId || null;

  if (!sectionStreamId || !requestedStreamId || sectionStreamId === requestedStreamId) {
    return { ok: true };
  }

  const secLabel = params.sectionName?.trim() || 'selected section';
  const secStream = params.sectionStreamName?.trim() || 'another stream';
  const reqStream = params.requestedStreamName?.trim() || 'the selected stream';

  return {
    ok: false,
    message: `Section "${secLabel}" is linked to the ${secStream} stream, which conflicts with ${reqStream}.`,
  };
}

/**
 * Maps a human-readable class tier (e.g. "Senior Secondary") to curriculum_streams.level
 * codes so the Add/Edit Section modal prioritizes the most relevant streams first.
 */
export function getPreferredStreamLevelsForClassTier(classLevel: string): string[] {
  const normalized = classLevel.trim().toLowerCase();
  if (normalized.includes('senior') || normalized.includes('sss') || normalized.includes('shs')) {
    return ['SSS', 'ALL'];
  }
  if (normalized.includes('junior') || normalized.includes('jss') || normalized.includes('jhs')) {
    return ['JSS', 'ALL'];
  }
  if (normalized.includes('primary')) {
    return ['PRIMARY', 'ALL'];
  }
  if (normalized.includes('tvet') || normalized.includes('technical') || normalized.includes('vocational')) {
    return ['TVET', 'SSS', 'ALL'];
  }
  return ['ALL'];
}

export function partitionStreamsForClassTier<T extends StreamOptionLike>(
  streams: T[],
  classLevel: string
): { recommended: T[]; other: T[] } {
  const preferred = new Set(getPreferredStreamLevelsForClassTier(classLevel));
  const recommended: T[] = [];
  const other: T[] = [];

  for (const s of streams) {
    const lvl = (s.level || '').trim().toUpperCase();
    if (!lvl || preferred.has(lvl)) {
      recommended.push(s);
    } else {
      other.push(s);
    }
  }

  return { recommended, other };
}
