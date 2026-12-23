export function getSchoolShortName(name: string): string {
  const cleaned = name
    .replace(
      /\b(High School|Secondary School|International School|Academy|College|School)\b/gi,
      ''
    )
    .trim();
  if (cleaned.length >= 3) return cleaned;
  return name.split(' ')[0] || name;
}

export function formatReadableDate(dateStr: string): string {
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatEventTime(
  startTime: string | null,
  endTime: string | null,
  isAllDay: boolean
): string {
  if (isAllDay || !startTime) return 'All Day';
  const start = startTime.slice(0, 5);
  const end = endTime ? endTime.slice(0, 5) : '';
  return end ? `${start} – ${end}` : start;
}
