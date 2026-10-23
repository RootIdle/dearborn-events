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

// Equinoxes and solstices (Meeus, Astronomical Algorithms, ch. 27; good to about a minute for 2000–3000).
const SEASON_TERMS = [
  [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445112.722],
  [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906],
  [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
  [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328],
  [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
  [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074],
];
const SEASON_MEAN = [
  [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
  [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.0003],
  [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
  [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032],
];
const SEASONS = ['First Day of Spring', 'First Day of Summer', 'First Day of Fall', 'First Day of Winter'];

/** The instant a season starts: 0 = March equinox, 1 = June solstice, 2 = September equinox, 3 = December solstice. */
export function seasonStart(year: number, season: number): Date {
  const y = (year - 2000) / 1000;
  const [a, b, c, d, e] = SEASON_MEAN[season];
  const jde0 = a + b * y + c * y ** 2 + d * y ** 3 + e * y ** 4;
  const t = (jde0 - 2451545) / 36525;
  const rad = Math.PI / 180;
  const w = (35999.373 * t - 2.47) * rad;
  const dl = 1 + 0.0334 * Math.cos(w) + 0.0007 * Math.cos(2 * w);
  const s = SEASON_TERMS.reduce((sum, [A, B, C]) => sum + A * Math.cos((B + C * t) * rad), 0);
  const jde = jde0 + (0.00001 * s) / dl;
  // Terrestrial Time runs about 69 seconds ahead of UTC.
  return new Date((jde - 2440587.5) * 86_400_000 - 69_000);
}

/** The Detroit calendar day an instant falls on. */
function detroitDay(d: Date): [number, number, number] {
  const [m, day, y] = d.toLocaleDateString('en-US', { timeZone: 'America/Detroit' }).split('/').map(Number);
  return [y, m, day];
}

export function holidayEvents(window: { from: Date; to: Date }): NormalizedEvent[] {
  const out: NormalizedEvent[] = [];
  for (let year = window.from.getUTCFullYear(); year <= window.to.getUTCFullYear(); year++) {
    const seasons: Rule[] = SEASONS.map((title, i) => ({ title, date: () => detroitDay(seasonStart(year, i)).slice(1) as [number, number] }));
    for (const r of [...RULES, ...seasons]) {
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
