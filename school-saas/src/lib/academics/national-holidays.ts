export type HolidayCountryCode =
  | 'SL'
  | 'NG'
  | 'GH'
  | 'LR'
  | 'GM'
  | 'KE'
  | 'ZA'
  | 'GB'
  | 'US'
  | 'CA';

export interface HolidayCountryInfo {
  code: HolidayCountryCode;
  name: string;
  aliases: string[];
  hasVariableLunarHolidays?: boolean;
  lunarNote?: string;
}

export interface NationalHolidayEntry {
  key: string;
  title: string;
  date: string; // YYYY-MM-DD
  countryCode: HolidayCountryCode;
  countryName: string;
  description: string;
  isWeekend: boolean;
  weekdayLabel: string;
}

export const SUPPORTED_HOLIDAY_COUNTRIES: readonly HolidayCountryInfo[] = [
  {
    code: 'SL',
    name: 'Sierra Leone',
    aliases: ['sierra leone', 'sl', 'sle'],
    hasVariableLunarHolidays: true,
    lunarNote:
      'Islamic public holidays (Eid al-Fitr, Eid al-Adha, Mawlid al-Nabi) follow lunar sightings and can be added manually once officially announced.',
  },
  {
    code: 'NG',
    name: 'Nigeria',
    aliases: ['nigeria', 'ng', 'nga'],
    hasVariableLunarHolidays: true,
    lunarNote:
      'Islamic holidays (Eid al-Fitr, Eid al-Kabir, Eid al-Maulud) follow lunar sightings and can be added once declared.',
  },
  {
    code: 'GH',
    name: 'Ghana',
    aliases: ['ghana', 'gh', 'gha'],
    hasVariableLunarHolidays: true,
    lunarNote:
      'Islamic holidays (Eid al-Fitr, Eid al-Adha) follow lunar sightings and can be added once announced.',
  },
  {
    code: 'LR',
    name: 'Liberia',
    aliases: ['liberia', 'lr', 'lbr'],
  },
  {
    code: 'GM',
    name: 'The Gambia',
    aliases: ['gambia', 'the gambia', 'gm', 'gmb'],
    hasVariableLunarHolidays: true,
    lunarNote:
      'Islamic holidays (Koriteh, Tobaski, Ashura, Mawlid) follow lunar sightings and can be added once announced.',
  },
  {
    code: 'KE',
    name: 'Kenya',
    aliases: ['kenya', 'ke', 'ken'],
    hasVariableLunarHolidays: true,
    lunarNote:
      'Islamic holidays (Eid al-Fitr, Eid al-Adha) follow lunar sightings and can be added once gazetted.',
  },
  {
    code: 'ZA',
    name: 'South Africa',
    aliases: ['south africa', 'za', 'zaf'],
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    aliases: ['united kingdom', 'uk', 'great britain', 'britain', 'england', 'gb', 'gbr'],
  },
  {
    code: 'US',
    name: 'United States',
    aliases: ['united states', 'united states of america', 'usa', 'us', 'u.s.', 'america'],
  },
  {
    code: 'CA',
    name: 'Canada',
    aliases: ['canada', 'ca', 'can'],
  },
] as const;

export function resolveHolidayCountryCode(country?: string | null): HolidayCountryCode {
  if (!country || typeof country !== 'string') return 'SL';
  const normalized = country.trim().toLowerCase();
  if (!normalized) return 'SL';

  for (const item of SUPPORTED_HOLIDAY_COUNTRIES) {
    if (
      item.code.toLowerCase() === normalized ||
      item.name.toLowerCase() === normalized ||
      item.aliases.includes(normalized)
    ) {
      return item.code;
    }
  }
  return 'SL';
}

export function getHolidayCountryInfo(code: HolidayCountryCode): HolidayCountryInfo {
  return (
    SUPPORTED_HOLIDAY_COUNTRIES.find((c) => c.code === code) || SUPPORTED_HOLIDAY_COUNTRIES[0]
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatUtcIso(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

/** Anonymous Gregorian Easter Sunday algorithm (valid for 1583-4099). */
export function computeEasterSundayUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

/** Nth weekday of month (1-indexed month, weekday 0=Sun..6=Sat, n>=1). */
function nthWeekdayOfMonthUtc(year: number, month: number, weekday: number, n: number): Date {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const diff = (weekday - first.getUTCDay() + 7) % 7;
  const day = 1 + diff + (n - 1) * 7;
  return new Date(Date.UTC(year, month - 1, day));
}

/** Last weekday of month (1-indexed month, weekday 0=Sun..6=Sat). */
function lastWeekdayOfMonthUtc(year: number, month: number, weekday: number): Date {
  const last = new Date(Date.UTC(year, month, 0));
  const diff = (last.getUTCDay() - weekday + 7) % 7;
  return new Date(Date.UTC(year, month - 1, last.getUTCDate() - diff));
}

/** Monday strictly before May 25 (Canada Victoria Day). */
function mondayBeforeMay25Utc(year: number): Date {
  const may24 = new Date(Date.UTC(year, 4, 24));
  const diff = (may24.getUTCDay() - 1 + 7) % 7;
  return new Date(Date.UTC(year, 4, 24 - diff));
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

interface RawHolidaySpec {
  key: string;
  title: string;
  date: Date;
  note?: string;
}

export function getNationalHolidaysForYear(
  countryCode: HolidayCountryCode,
  year: number
): NationalHolidayEntry[] {
  const safeYear = Math.min(2100, Math.max(2000, Math.trunc(year)));
  const info = getHolidayCountryInfo(countryCode);
  const easter = computeEasterSundayUtc(safeYear);
  const goodFriday = addUtcDays(easter, -2);
  const easterMonday = addUtcDays(easter, 1);

  const specs: RawHolidaySpec[] = [];
  const fixed = (month: number, day: number) => new Date(Date.UTC(safeYear, month - 1, day));

  switch (countryCode) {
    case 'SL':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'armed-forces', title: 'Armed Forces Day', date: fixed(2, 18) },
        { key: 'womens-day', title: "International Women's Day", date: fixed(3, 8) },
        { key: 'good-friday', title: 'Good Friday', date: goodFriday },
        { key: 'easter-monday', title: 'Easter Monday', date: easterMonday },
        { key: 'independence', title: 'Independence Day', date: fixed(4, 27) },
        { key: 'workers-day', title: "International Workers' Day", date: fixed(5, 1) },
        { key: 'africa-day', title: 'Africa Day', date: fixed(5, 25) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) },
        { key: 'boxing', title: 'Boxing Day', date: fixed(12, 26) }
      );
      break;

    case 'NG':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'good-friday', title: 'Good Friday', date: goodFriday },
        { key: 'easter-monday', title: 'Easter Monday', date: easterMonday },
        { key: 'workers-day', title: "Workers' Day", date: fixed(5, 1) },
        { key: 'childrens-day', title: "Children's Day", date: fixed(5, 27), note: 'School & youth public holiday.' },
        { key: 'democracy-day', title: 'Democracy Day', date: fixed(6, 12) },
        { key: 'independence', title: 'Independence Day', date: fixed(10, 1) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) },
        { key: 'boxing', title: 'Boxing Day', date: fixed(12, 26) }
      );
      break;

    case 'GH':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'constitution', title: 'Constitution Day', date: fixed(1, 7) },
        { key: 'independence', title: 'Independence Day', date: fixed(3, 6) },
        { key: 'good-friday', title: 'Good Friday', date: goodFriday },
        { key: 'easter-monday', title: 'Easter Monday', date: easterMonday },
        { key: 'may-day', title: "May Day (Workers' Day)", date: fixed(5, 1) },
        { key: 'au-day', title: 'Africa Union Day', date: fixed(5, 25) },
        { key: 'republic', title: 'Republic Day', date: fixed(7, 1) },
        { key: 'founders', title: "Founders' Day", date: fixed(8, 4) },
        { key: 'nkrumah', title: 'Kwame Nkrumah Memorial Day', date: fixed(9, 21) },
        { key: 'farmers', title: "Farmers' Day", date: nthWeekdayOfMonthUtc(safeYear, 12, 5, 1) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) },
        { key: 'boxing', title: 'Boxing Day', date: fixed(12, 26) }
      );
      break;

    case 'LR':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'armed-forces', title: 'Armed Forces Day', date: fixed(2, 11) },
        { key: 'decoration', title: 'Decoration Day', date: nthWeekdayOfMonthUtc(safeYear, 3, 3, 2) },
        { key: 'jj-roberts', title: "J.J. Roberts' Birthday", date: fixed(3, 15) },
        { key: 'fast-prayer', title: 'Fast and Prayer Day', date: nthWeekdayOfMonthUtc(safeYear, 4, 5, 2) },
        { key: 'unification', title: 'National Unification Day', date: fixed(5, 14) },
        { key: 'independence', title: 'Independence Day', date: fixed(7, 26) },
        { key: 'flag-day', title: 'National Flag Day', date: fixed(8, 24) },
        { key: 'thanksgiving', title: 'National Thanksgiving Day', date: nthWeekdayOfMonthUtc(safeYear, 11, 4, 1) },
        { key: 'tubman', title: "William V.S. Tubman's Birthday", date: fixed(11, 29) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) }
      );
      break;

    case 'GM':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'independence', title: 'Independence Day', date: fixed(2, 18) },
        { key: 'good-friday', title: 'Good Friday', date: goodFriday },
        { key: 'easter-monday', title: 'Easter Monday', date: easterMonday },
        { key: 'labour', title: 'Labour Day', date: fixed(5, 1) },
        { key: 'africa-liberation', title: 'Africa Liberation Day', date: fixed(5, 25) },
        { key: 'assumption', title: 'Assumption Day', date: fixed(8, 15) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) }
      );
      break;

    case 'KE':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'good-friday', title: 'Good Friday', date: goodFriday },
        { key: 'easter-monday', title: 'Easter Monday', date: easterMonday },
        { key: 'labour', title: 'Labour Day', date: fixed(5, 1) },
        { key: 'madaraka', title: 'Madaraka Day', date: fixed(6, 1) },
        { key: 'utamaduni', title: 'Utamaduni Day', date: fixed(10, 10) },
        { key: 'mashujaa', title: 'Mashujaa Day', date: fixed(10, 20) },
        { key: 'jamhuri', title: 'Jamhuri Day', date: fixed(12, 12) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) },
        { key: 'boxing', title: 'Boxing Day', date: fixed(12, 26) }
      );
      break;

    case 'ZA':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'human-rights', title: 'Human Rights Day', date: fixed(3, 21) },
        { key: 'good-friday', title: 'Good Friday', date: goodFriday },
        { key: 'family-day', title: 'Family Day', date: easterMonday },
        { key: 'freedom-day', title: 'Freedom Day', date: fixed(4, 27) },
        { key: 'workers-day', title: "Workers' Day", date: fixed(5, 1) },
        { key: 'youth-day', title: 'Youth Day', date: fixed(6, 16) },
        { key: 'womens-day', title: "National Women's Day", date: fixed(8, 9) },
        { key: 'heritage-day', title: 'Heritage Day', date: fixed(9, 24) },
        { key: 'reconciliation', title: 'Day of Reconciliation', date: fixed(12, 16) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) },
        { key: 'goodwill', title: 'Day of Goodwill', date: fixed(12, 26) }
      );
      break;

    case 'GB':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'good-friday', title: 'Good Friday', date: goodFriday },
        { key: 'easter-monday', title: 'Easter Monday', date: easterMonday },
        { key: 'early-may', title: 'Early May Bank Holiday', date: nthWeekdayOfMonthUtc(safeYear, 5, 1, 1) },
        { key: 'spring-bank', title: 'Spring Bank Holiday', date: lastWeekdayOfMonthUtc(safeYear, 5, 1) },
        { key: 'summer-bank', title: 'Summer Bank Holiday', date: lastWeekdayOfMonthUtc(safeYear, 8, 1) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) },
        { key: 'boxing', title: 'Boxing Day', date: fixed(12, 26) }
      );
      break;

    case 'US':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'mlk', title: 'Martin Luther King Jr. Day', date: nthWeekdayOfMonthUtc(safeYear, 1, 1, 3) },
        { key: 'presidents', title: "Presidents' Day", date: nthWeekdayOfMonthUtc(safeYear, 2, 1, 3) },
        { key: 'memorial', title: 'Memorial Day', date: lastWeekdayOfMonthUtc(safeYear, 5, 1) },
        { key: 'juneteenth', title: 'Juneteenth National Independence Day', date: fixed(6, 19) },
        { key: 'independence', title: 'Independence Day', date: fixed(7, 4) },
        { key: 'labor', title: 'Labor Day', date: nthWeekdayOfMonthUtc(safeYear, 9, 1, 1) },
        { key: 'indigenous', title: "Indigenous Peoples' / Columbus Day", date: nthWeekdayOfMonthUtc(safeYear, 10, 1, 2) },
        { key: 'veterans', title: 'Veterans Day', date: fixed(11, 11) },
        { key: 'thanksgiving', title: 'Thanksgiving Day', date: nthWeekdayOfMonthUtc(safeYear, 11, 4, 4) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) }
      );
      break;

    case 'CA':
      specs.push(
        { key: 'new-year', title: "New Year's Day", date: fixed(1, 1) },
        { key: 'good-friday', title: 'Good Friday', date: goodFriday },
        { key: 'victoria', title: 'Victoria Day', date: mondayBeforeMay25Utc(safeYear) },
        { key: 'canada-day', title: 'Canada Day', date: fixed(7, 1) },
        { key: 'labour', title: 'Labour Day', date: nthWeekdayOfMonthUtc(safeYear, 9, 1, 1) },
        { key: 'truth-recon', title: 'National Day for Truth and Reconciliation', date: fixed(9, 30) },
        { key: 'thanksgiving', title: 'Thanksgiving Day', date: nthWeekdayOfMonthUtc(safeYear, 10, 1, 2) },
        { key: 'remembrance', title: 'Remembrance Day', date: fixed(11, 11) },
        { key: 'christmas', title: 'Christmas Day', date: fixed(12, 25) },
        { key: 'boxing', title: 'Boxing Day', date: fixed(12, 26) }
      );
      break;
  }

  return specs
    .map((spec) => {
      const dow = spec.date.getUTCDay();
      const isWeekend = dow === 0 || dow === 6;
      const iso = formatUtcIso(spec.date);
      return {
        key: `${countryCode}-${safeYear}-${spec.key}`,
        title: spec.title,
        date: iso,
        countryCode,
        countryName: info.name,
        description: spec.note
          ? `${spec.note} Official national public holiday (${info.name}).`
          : `Official national public holiday (${info.name}).`,
        isWeekend,
        weekdayLabel: WEEKDAY_NAMES[dow],
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
