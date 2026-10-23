import { dedupeHash, detroitWallTimeToUtc } from '../lib/normalize.js';
import type { NormalizedEvent } from './ical.js';

/**
 * Major U.S. holidays with computed dates: the 11 federal holidays (5 U.S.C. 6103) plus widely observed
 * days. The city calendar lists only the closures around them, so these give Discover the holidays themselves.
 * Lunar holidays (Eid, Lunar New Year, etc.) move every year and aren't computed here.
 */
type Rule = { title: string; date: (year: number) => [number, number] };

/** The nth weekday of a month (weekday 0 = Sunday); n = -1 means the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): [number, number] {
  if (n > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    return [month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7];
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
  return [month, lastDay - ((last - weekday + 7) % 7)];
}

const RULES: Rule[] = [
  { title: 'New Year’s Day', date: () => [1, 1] },
  { title: 'Martin Luther King Jr. Day', date: (y) => nthWeekday(y, 1, 1, 3) },
  { title: 'Valentine’s Day', date: () => [2, 14] },
  { title: 'Presidents’ Day', date: (y) => nthWeekday(y, 2, 1, 3) },
  { title: 'Mother’s Day', date: (y) => nthWeekday(y, 5, 0, 2) },
  { title: 'Memorial Day', date: (y) => nthWeekday(y, 5, 1, -1) },
  { title: 'Father’s Day', date: (y) => nthWeekday(y, 6, 0, 3) },
  { title: 'Juneteenth', date: () => [6, 19] },
  { title: 'Independence Day', date: () => [7, 4] },
  { title: 'Labor Day', date: (y) => nthWeekday(y, 9, 1, 1) },
  { title: 'Indigenous Peoples’ Day / Columbus Day', date: (y) => nthWeekday(y, 10, 1, 2) },
  { title: 'Halloween', date: () => [10, 31] },
  { title: 'Veterans Day', date: () => [11, 11] },
  { title: 'Thanksgiving', date: (y) => nthWeekday(y, 11, 4, 4) },
  { title: 'Christmas Eve', date: () => [12, 24] },
  { title: 'Christmas Day', date: () => [12, 25] },
  { title: 'New Year’s Eve', date: () => [12, 31] },
];

export function holidayEvents(window: { from: Date; to: Date }): NormalizedEvent[] {
  const out: NormalizedEvent[] = [];
  for (let year = window.from.getUTCFullYear(); year <= window.to.getUTCFullYear(); year++) {
    for (const r of RULES) {
      const [m, d] = r.date(year);
      const startsAt = detroitWallTimeToUtc(year, m, d);
      const endsAt = detroitWallTimeToUtc(year, m, d + 1);
      if (endsAt <= window.from || startsAt >= window.to) continue;
      out.push({
        external_uid: `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}-${r.title}`,
        title: r.title,
        description: null,
        starts_at: startsAt,
        ends_at: endsAt,
        all_day: true,
        location_text: null,
        category_slug: 'community',
        url: null,
        status: 'scheduled',
        dedupe_hash: dedupeHash(`holiday ${r.title}`, startsAt, null),
      });
    }
  }
  return out.sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime());
}
