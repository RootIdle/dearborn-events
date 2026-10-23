import { categorize, dedupeHash, detroitWallTimeToUtc } from '../lib/normalize.js';
import { decodeEntities } from './tribe.js';
import type { HenryFordEvent } from './thf.js';

/**
 * Dearborn's community bands, from their own schedule pages: the band's schedule is the official word on
 * a concert's name, date and time, so the city calendar's copies of these concerts give way to it (see
 * enrich.ts). Both pages are hand-written HTML, so anything that doesn't parse cleanly is skipped, never guessed.
 */
export type BandEvent = HenryFordEvent;

const UA = 'ExploreDearborn/0.1 (+https://exploredearborn.com; hello@exploredearborn.com)';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const FORD_CENTER = 'Ford Community & Performing Arts Center, 15801 Michigan Ave, Dearborn, MI 48126';

// Places the bands name, as full addresses. Anything else in a place line is a subtitle, not a venue.
const PLACES: [RegExp, string][] = [
  [/guido theat/i, `Michael A. Guido Theater, ${FORD_CENTER}`],
  [/ford community|15801 michigan/i, FORD_CENTER],
  [/centennial library/i, 'Henry Ford Centennial Library, 16301 Michigan Ave, Dearborn, MI 48126'],
];
const placeFor = (text: string) => PLACES.find(([re]) => re.test(text))?.[1] ?? null;

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

const text = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const monthOf = (name: string) => MONTHS.findIndex((m) => name.toLowerCase().startsWith(m)) + 1;

/** "7:00 PM" / "3:00 pm" → [19, 0]; null for "Time TBD". */
export function clock(s: string): [number, number] | null {
  const m = s.match(/(\d{1,2}):(\d{2})\s*([ap])\.?m/i);
  if (!m) return null;
  return [(Number(m[1]) % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0), Number(m[2])];
}

function event(o: {
  uid: string; title: string; description: string | null; y: number; m: number; d: number; time: [number, number];
  location: string | null; url: string; organizer: string; free: boolean; ticket_url: string | null;
}): BandEvent {
  const start = detroitWallTimeToUtc(o.y, o.m, o.d, o.time[0], o.time[1]);
  return {
    external_uid: o.uid,
    title: o.title,
    description: o.description,
    starts_at: start,
    ends_at: null,
    all_day: false,
    location_text: o.location,
    category_slug: categorize('concert', null),
    url: o.url,
    status: 'scheduled',
    // Prefixed so the venue's own copy of the same concert isn't skipped as already listed: enrich.ts merges them.
    dedupe_hash: dedupeHash(`band ${o.title} ${start.toISOString().slice(11, 16)}`, start, o.location),
    image_url: null,
    price_text: o.free ? 'Free' : null,
    is_free: o.free ? true : null,
    organizer_name: o.organizer,
    ticket_url: o.ticket_url,
  };
}

/**
 * Dearborn Community Concert Band: every concert is free. The page has a "Next up" spotlight and a list of
 * the rest; a date without a year ("May 31") belongs to the season, so it is the first such date after the
 * concert before it.
 */
export async function fetchConcertBandEvents(window: { from: Date; to: Date }): Promise<BandEvent[]> {
  const URL = 'https://dearborncommunityconcertband.behappyaboutit.com/concerts.html';
  const html = await get(URL);
  const BAND = 'Dearborn Community Concert Band';
  const free = /every concert is free/i.test(text(html));
  const raw: { name: string; sub: string | null; place: string | null; desc: string | null; m: number; d: number; y: number | null; time: [number, number] | null }[] = [];

  const spot = html.match(/<div class="spotlight">([\s\S]*?)<\/section>/);
  if (spot) {
    const s = spot[1];
    const pick = (re: RegExp) => (s.match(re)?.[1] ? text(s.match(re)![1]) : '');
    const meta = [...(s.match(/<div class="spotlight-meta">([\s\S]*?)<\/div>/)?.[1] ?? '').matchAll(/<span>([\s\S]*?)<\/span>/g)].map((x) => text(x[1]));
    raw.push({
      name: pick(/class="spotlight-body">\s*<span class="eyebrow">([\s\S]*?)<\/span>/),
      sub: pick(/<h3>([\s\S]*?)<\/h3>/) || null,
      place: meta.find((x) => !clock(x)) ?? null,
      desc: pick(/<p>([\s\S]*?)<\/p>/) || null,
      m: monthOf(pick(/class="month">([\s\S]*?)</)),
      d: Number(pick(/class="day">([\s\S]*?)</)),
      y: Number(pick(/class="year">([\s\S]*?)</)) || null,
      time: meta.map(clock).find(Boolean) ?? null,
    });
  }
  for (const t of html.matchAll(/<div class="ticket-body">([\s\S]*?)<\/div>\s*<\/div>/g)) {
    const b = t[1];
    const when = text(b.match(/class="t-date">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const date = when.match(/^([A-Za-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?/);
    if (!date) continue;
    raw.push({
      name: text(b.match(/<h4>([\s\S]*?)<\/h4>/)?.[1] ?? ''),
      sub: text(b.match(/class="t-place">([\s\S]*?)<\/div>/)?.[1] ?? '') || null,
      place: null,
      desc: text(b.match(/class="t-desc">([\s\S]*?)<\/p>/)?.[1] ?? '') || null,
      m: monthOf(date[1]),
      d: Number(date[2]),
      y: date[3] ? Number(date[3]) : null,
      time: clock(when),
    });
  }

  const out: BandEvent[] = [];
  let prev = null as { y: number; m: number; d: number } | null;
  for (const r of raw) {
    if (!r.name || !r.m || !r.d || !r.time) {
      console.warn(`  skipped a concert that didn't parse cleanly: ${JSON.stringify(r)}`);
      continue;
    }
    let y: number | undefined = r.y ?? prev?.y;
    if (!y) continue;
    if (!r.y && prev && (r.m < prev.m || (r.m === prev.m && r.d < prev.d))) y++;
    prev = { y, m: r.m, d: r.d };
    // The place line is a venue only when it names one we know; otherwise it's the concert's subtitle.
    const location = placeFor(r.place ?? '') ?? placeFor(r.sub ?? '');
    const subtitle = r.sub && !placeFor(r.sub) ? r.sub : null;
    const e = event({
      uid: `dccb:${y}-${r.m}-${r.d}:${r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      // "Memorial Day" or "Themes" alone wouldn't say it's a concert; the band's name does.
      title: `${BAND}: ${r.name}`,
      description: [subtitle, r.desc, location ? null : 'Venue to be announced by the band.'].filter(Boolean).join('\n\n') || null,
      y, m: r.m, d: r.d, time: r.time, location, url: URL, organizer: BAND, free, ticket_url: null,
    });
    if (e.starts_at >= window.from && e.starts_at <= window.to) out.push(e);
  }
  return out;
}

/**
 * Motor City Brass Band: it plays across Michigan and beyond; only concerts in Dearborn come in. Tickets are
 * sold through the band's store, which its schedule links for each concert.
 */
export async function fetchBrassBandEvents(window: { from: Date; to: Date }): Promise<BandEvent[]> {
  const URL = 'https://www.mcbb.org/about/performances.html';
  const html = await get(URL);
  const BAND = 'Motor City Brass Band';
  const out: BandEvent[] = [];
  let year: number | null = null;

  for (const row of html.split(/<tr[\s>]/i)) {
    const y = row.match(/class="big">\s*(\d{4})\s*</);
    if (y) {
      year = Number(y[1]);
      continue;
    }
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    if (!year || cells.length < 4) continue;
    const when = text(cells[2]);
    const date = when.match(/^[A-Za-z]+,\s+([A-Za-z]+)\s+(\d{1,2})\b/);
    const time = clock(when);
    // "Friday-Saturday, April 9-10" or "Time TBD": no single start time to publish.
    if (!date || !time) continue;
    const info = cells[3];
    const name = text(info.match(/<strong>([\s\S]*?)<\/strong>/)?.[1] ?? '');
    const lines = info.replace(/<div class="notice">[\s\S]*$/, '').split(/<br\s*\/?>/i).map(text).filter(Boolean);
    const place = lines.slice(1).join(', ');
    if (!name || !/\bDearborn,?\s+MI\b/i.test(place)) continue;

    const ticket = info.match(/<a href="(https:\/\/[^"]+)"[^>]*>\s*<strong>\s*HERE/i)?.[1] ?? null;
    const free = /free concert/i.test(text(info));
    const e = event({
      uid: `mcbb:${year}-${monthOf(date[1])}-${date[2]}:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      title: name,
      // The schedule's only note is where to buy tickets, which the event page's Get tickets button covers.
      description: null,
      y: year, m: monthOf(date[1]), d: Number(date[2]), time,
      location: placeFor(place) ?? place, url: URL, organizer: BAND, free, ticket_url: ticket,
    });
    if (e.starts_at >= window.from && e.starts_at <= window.to) out.push(e);
  }
  return out;
}
