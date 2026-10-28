import { decodeEntities, htmlToRichText } from '../lib/clean-text.js';
import { dedupeHash, detroitWallTimeToUtc } from '../lib/normalize.js';
import type { TribeEvent } from './tribe.js';

/**
 * Mayor Hammoud's neighborhood walks, from the city's page (dearborn.gov/explore/events/mayors-neighborhood-walks).
 * The city posts them month by month, one card each: a title ("Hemlock Park Area Neighborhood Walk (North)"),
 * then the date, the time and where to meet. Each walk becomes its own listing with only its own place and time.
 *
 * Cards the city marks "CANCELED" are kept as cancelled when they still carry a date; "RESCHEDULED" cards
 * count only with a full new date, time and meeting spot (the new date is usually listed as its own card).
 * Read on every import, so a new month shows up as soon as it's posted.
 */
const UA = 'ExploreDearborn/0.1 (+https://exploredearborn.com; hello@exploredearborn.com)';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const lines = (html: string) =>
  html
    .split(/<\/p>|<br\s*\/?>/i)
    .map((p) => decodeEntities(p.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())
    .filter(Boolean);

/** "Thursday, Sept. 3, 2026", "New Date: Tuesday, Aug. 18" → y/m/d (no year: the next such date). */
function parseDate(line: string, now: Date): { y: number; m: number; d: number } | null {
  const m = line.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?/i);
  if (!m) return null;
  const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
  const day = Number(m[2]);
  let year = m[3] ? Number(m[3]) : now.getFullYear();
  // No year given and the date is well behind us: it's next year's.
  if (!m[3] && new Date(year, month - 1, day).getTime() < now.getTime() - 60 * 86_400_000) year++;
  return { y: year, m: month, d: day };
}

/** "10 a.m. - 12 p.m.", "1 p.m. to 2:30 p.m.", "11:30 a.m. - 1:30 p.m." → start and end as [hour, minute]. */
function parseTimes(line: string): { start: [number, number]; end: [number, number] | null } | null {
  const t = String.raw`(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s?m\.?`;
  const m = line.match(new RegExp(`${t}(?:\\s*(?:-|–|—|to)\\s*${t})?`, 'i'));
  if (!m) return null;
  const hour = (h: string, ap: string) => (Number(h) % 12) + (ap.toLowerCase() === 'p' ? 12 : 0);
  const start: [number, number] = [hour(m[1], m[3]), Number(m[2] ?? 0)];
  let end: [number, number] | null = m[4] ? [hour(m[4], m[6]), Number(m[5] ?? 0)] : null;
  // A typo like "11:30 a.m. - 12:30 a.m." (an end before the start): it's 12:30 p.m.
  if (end && end[0] * 60 + end[1] <= start[0] * 60 + start[1]) end = end[0] + 12 < 24 ? [end[0] + 12, end[1]] : null;
  return { start, end };
}

/** "RESCHEDULED: Salina School Area Neighborhood Walk - Updated time as of 9/9" → the plain name and its notes. */
function parseTitle(raw: string) {
  const status = raw.match(/^\s*(cancel+ed|rescheduled)\s*[:\-–]\s*/i);
  let name = raw.slice(status?.[0].length ?? 0).trim();
  // "… - Updated time as of 9/9" or "… (Rescheduled from 8/10)": notes, not part of the name.
  const note = name.match(/\s+[-–]\s+((?:updated|rescheduled|new)\b.*)$/i) ?? name.match(/\s*\(((?:updated|rescheduled|new)\b[^)]*)\)/i);
  if (note) name = `${name.slice(0, note.index)} ${name.slice(note.index! + note[0].length)}`.replace(/\s{2,}/g, ' ').trim();
  // "Hemlock Park Area Neighborhood Walk (North)" → "Hemlock Park Area (North)"
  const area = name.replace(/\s*neighborhood walk\b/i, '').replace(/\s{2,}/g, ' ').trim();
  return { cancelled: /^cancel/i.test(status?.[1] ?? ''), rescheduled: /^resched/i.test(status?.[1] ?? ''), area, note: note?.[1] ?? null };
}

export async function fetchMayorWalks(url: string, window: { from: Date; to: Date }): Promise<TribeEvent[]> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Mayor's walks page: HTTP ${res.status}`);
  const html = (await res.text()).replace(/\s+/g, ' ');
  const now = new Date();

  // The page's own introduction ("Since 2024, Mayor Hammoud has joined neighbors…"), kept with each walk.
  const intro = html.match(/<h1[^>]*>[\s\S]*?<\/h1>\s*<p[^>]*>\s*(<p>[\s\S]*?<\/p>)/i)?.[1] ?? '';
  const about = htmlToRichText(intro.replace(/<strong>[\s\S]*?<\/strong>/gi, ''))?.split('\n\n')[0] ?? null;
  const photo = html.match(/<img[^>]+src="(https?:\/\/dearborn\.gov\/sites\/default\/files\/[^"]+)"[^>]*alt="[^"]*walk/i)?.[1]?.replace(/^http:/, 'https:') ?? null;

  const out: TribeEvent[] = [];
  for (const card of html.matchAll(/<div class="feature[^"]*">\s*<div class="title">([\s\S]*?)<\/div>\s*<div class="description">([\s\S]*?)<\/div>\s*<\/div>/gi)) {
    const title = parseTitle(decodeEntities(card[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
    if (!/walk/i.test(card[1])) continue;
    const details = lines(card[2]);
    const dateLine = details.find((l) => parseDate(l, now));
    const date = dateLine ? parseDate(dateLine, now) : null;
    const times = details.map(parseTimes).find(Boolean) ?? null;
    const meet = details.find((l) => /^meet\b/i.test(l))?.replace(/^meet\s+(at|by)\s+/i, '').replace(/\.$/, '') ?? null;
    // A walk needs its date, time and meeting spot. A bare "CANCELED" or "New Date" card without them is a
    // note about a walk that's listed again as its own card.
    if (!date || !times || !meet) continue;

    const starts = detroitWallTimeToUtc(date.y, date.m, date.d, times.start[0], times.start[1]);
    const ends = times.end ? detroitWallTimeToUtc(date.y, date.m, date.d, times.end[0], times.end[1]) : null;
    if (starts > window.to || (ends ?? starts) < window.from) continue;

    const name = `Mayor’s Walk: ${title.area}`;
    // The map gets the address; directions ("on the Polk St side") stay in the description.
    const address = meet.match(/address is (.+)$/i)?.[1] ?? meet;
    const location = `${address}, Dearborn, MI`;
    const description = [
      `**Meet ${/^meet\s+by\b/i.test(details.find((l) => /^meet\b/i.test(l)) ?? '') ? 'by' : 'at'}:** ${meet}`,
      title.note ? `**Note:** ${title.note.replace(/^./, (c) => c.toUpperCase())}.` : '',
      about ?? '',
      'All walks are subject to change; the city updates its page as plans change.',
    ].filter(Boolean).join('\n\n');

    out.push({
      external_uid: `walk:${title.area.toLowerCase().replace(/[^a-z0-9]+/g, '-')}:${date.y}-${date.m}-${date.d}`,
      title: name,
      description,
      starts_at: starts,
      ends_at: ends && ends > starts ? ends : null,
      all_day: false,
      location_text: location,
      category_slug: 'community',
      url,
      status: title.cancelled ? 'cancelled' : 'scheduled',
      dedupe_hash: dedupeHash(name, starts, location),
      image_url: photo,
      price_text: null,
      is_free: null,
      organizer_name: 'City of Dearborn',
    });
  }
  return out;
}
