import { detroitWallTimeToUtc } from './normalize.js';

/** What a dearborn.gov event page says about an event. */
export type CityPage = {
  title: string | null;
  /** The place as the page writes it, without parentheses: "The Center", "HFCL", "DISC". */
  place: string | null;
  /** The page's date line, verbatim: "Friday, Oct 23, 2026 06:00pm - 08:00pm". */
  whenText: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  allDay: boolean;
  /** The date line contradicts itself (ends before it starts): don't trust its times. */
  inconsistent: boolean;
  /** The page is titled "Canceled …" / "Postponed …". */
  cancelled: boolean;
  /** Banner path under sites/default/files, or null when it's the default city seal. */
  banner: string | null;
};

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&rsquo;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The text span that follows an icon block in the page header (map pin = place, calendar = date). */
function spansAfterIcons(html: string): string[] {
  return [...html.matchAll(/icon-container[\s\S]*?<\/svg>\s*<\/div>\s*<\/div>\s*<span[^>]*>([\s\S]*?)<\/span\s*>/g)].map((m) => text(m[1]));
}

function to24(h: number, m: number, ap: string) {
  const pm = ap.toLowerCase() === 'pm';
  return { h: (h % 12) + (pm ? 12 : 0), m };
}

/** "Friday, Oct 23, 2026 06:00pm - 08:00pm" → Detroit instants. 12:00am - 11:59pm means all day. */
/**
 * "Friday, Oct 23, 2026 06:00pm - 08:00pm" → Detroit instants. 12:00am - 11:59pm means all day.
 * A second date ("… 10:15am - Wednesday, Oct 21, 2026 11:15am") is the end date; when it falls before
 * the start, the page contradicts itself and `inconsistent` is set (the bot then trusts nothing from it).
 */
export function parseWhen(s: string): { startsAt: Date; endsAt: Date | null; allDay: boolean; inconsistent: boolean } | null {
  const dates = [...s.matchAll(/([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})/g)]
    .map((d) => ({ month: MONTHS[d[1].toLowerCase()], day: Number(d[2]), year: Number(d[3]) }))
    .filter((d) => d.month);
  if (!dates.length) return null;
  const [first, second] = [dates[0], dates[1] ?? dates[0]];
  const times = [...s.matchAll(/(\d{1,2}):(\d{2})\s*(am|pm)/gi)].map((t) => to24(Number(t[1]), Number(t[2]), t[3]));
  const backwards = Date.UTC(second.year, second.month - 1, second.day) < Date.UTC(first.year, first.month - 1, first.day);

  // Midnight to 11:59pm (or midnight to midnight, or no time at all) is how the city writes "all day".
  const midnightStart = times[0]?.h === 0 && times[0]?.m === 0;
  const endOfDay = !times[1] || (times[1].h === 23 && times[1].m === 59) || (times[1].h === 0 && times[1].m === 0);
  if (!times.length || (midnightStart && endOfDay)) {
    return { startsAt: detroitWallTimeToUtc(first.year, first.month, first.day), endsAt: null, allDay: true, inconsistent: backwards };
  }
  const start = detroitWallTimeToUtc(first.year, first.month, first.day, times[0].h, times[0].m);
  const end = times[1] ? detroitWallTimeToUtc(second.year, second.month, second.day, times[1].h, times[1].m) : null;
  return { startsAt: start, endsAt: end && end > start ? end : null, allDay: false, inconsistent: backwards || (!!end && end <= start) };
}

export function parseCityPage(html: string): CityPage {
  const header = html.match(/<div class="heading-paragraph">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/)?.[1] ?? html;
  const title = header.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1];
  const spans = spansAfterIcons(html);
  // The place line is wrapped in parentheses: "(The Center)". The date line has a year in it.
  const placeLine = spans.find((s) => /^\(.*\)$/.test(s)) ?? spans.find((s) => !/\d{4}/.test(s)) ?? null;
  const whenText = spans.find((s) => /\d{4}/.test(s)) ?? null;
  const when = whenText ? parseWhen(whenText) : null;

  const bannerFile = html.match(/sites\/default\/files\/styles\/event_576x360\/public\/([^"'?\s]+)/)?.[1];
  const banner = bannerFile && !/seal/i.test(decodeURIComponent(bannerFile)) ? decodeURIComponent(bannerFile) : null;

  return {
    title: title ? text(title) : null,
    place: placeLine ? placeLine.replace(/^\((.*)\)$/, '$1').trim() || null : null,
    whenText,
    startsAt: when?.startsAt ?? null,
    endsAt: when?.endsAt ?? null,
    allDay: when?.allDay ?? false,
    inconsistent: when?.inconsistent ?? false,
    cancelled: !!title && /^\s*(canceled|cancelled|postponed)\b/i.test(text(title)),
    banner,
  };
}
