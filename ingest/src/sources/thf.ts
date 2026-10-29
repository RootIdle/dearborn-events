import { htmlToRichText, plainOf, tidyText } from '../lib/clean-text.js';
import { categorize, dedupeHash, detroitWallTimeToUtc } from '../lib/normalize.js';
import type { NormalizedEvent } from './ical.js';
import { decodeEntities, plainText, type TribeEvent } from './tribe.js';
import { parseOnSale, type OnSale } from '../lib/on-sale.js';

/**
 * The Henry Ford (Henry Ford Museum, Greenfield Village, Ford Rouge Factory Tour), from the event search
 * behind thehenryford.org/visit/things-to-do/calendar. One request lists everything with its dates, times,
 * pricing, card image and page; tickets are sold on each event's page.
 *
 * Only Events and Exhibits come in: daily activities, films and tours are attractions, not events.
 * Members-only events and permanent exhibits ("Now Open") are left out.
 */
/** hours_text: daily opening hours of a long run (an exhibit open 9:30 AM – 5 PM every day). */
export type HenryFordEvent = TribeEvent & { ticket_url: string | null; sold_out?: boolean; hours_text?: string | null } & Partial<OnSale>;

/** The answer to the page's "What time will tickets go on sale?", read with the description's queue time. */
async function onSaleFromPage(page: string, content: string, firstShowing: Date): Promise<OnSale | null> {
  // A page that doesn't load (or loads cut short) gets one more try; dates already saved are kept either way.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(page, { headers: { 'User-Agent': UA } });
      await new Promise((r) => setTimeout(r, attempt ? 3000 : 1000));
      if (!res.ok) continue;
      const html = await res.text();
      const text = decodeEntities(html.replace(/\\u003c/g, '<').replace(/<[^>]+>/g, ' ').replace(/\\n/g, ' ')).replace(/\s+/g, ' ');
      const at = text.search(/what time will tickets go on sale\?/i);
      if (at < 0) {
        if (html.length < 100_000) continue; // an error or partial page, not a page without the FAQ
        return null;
      }
      return parseOnSale(`${text.slice(at, at + 500)} ${plainText(content) ?? ''}`, firstShowing);
    } catch {
      // try again, then leave the dates unknown, never guessed
    }
  }
  return null;
}

const SITE = 'https://www.thehenryford.org';
const UA = 'ExploreDearborn/0.1 (+https://exploredearborn.com; hello@exploredearborn.com)';
const ADDRESS = '20900 Oakwood Blvd, Dearborn, MI 48124';
const FESTIVE = /hallowe.?en|holiday|santa|feast|supper|dinner|market|mummers/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

type Item = {
  Id: string;
  DisplayTitle: string;
  CombinedDate: string;
  EventType?: { Title?: string };
  AllowDetailPage?: boolean;
  DetailUrl?: string;
  CardSummary?: string;
  OverviewText?: string;
  Content?: string;
  CardImage?: { Url?: string };
  Venues?: { Title?: string }[];
  LocationInVenue?: string;
  DateCopy?: string;
  TimeCopy?: string;
  PricingCopy?: string;
};

type Ymd = { y: number; m: number; d: number };

/**
 * The listing's date line as date ranges: "Oct 2-4, 9-11, 2026" → [Oct 2–4] [Oct 9–11];
 * "Oct 9-Nov 30, 2026" and "October 18, 2026-January 3, 2027" → one range each. A missing year is the
 * year of the next showing.
 */
export function parseDateCopy(copy: string, fallbackYear: number): [Ymd, Ymd][] {
  const tokens = copy.toLowerCase().replace(/[–—]/g, '-').replace(/-\s*while supplies last.*$/, '').match(/[a-z]+|\d+|-/g) ?? [];
  const points: (Partial<Ymd> & { d: number; rangeEnd: boolean })[] = [];
  let month: number | null = null;
  let range = false;
  for (const t of tokens) {
    if (t === '-') range = points.length > 0;
    else if (/^\d+$/.test(t)) {
      const n = Number(t);
      if (n >= 1000) for (const p of points) p.y ??= n;
      else if (month) {
        points.push({ m: month, d: n, rangeEnd: range });
        range = false;
      }
    } else {
      const i = MONTHS.findIndex((p) => t.startsWith(p));
      if (i >= 0) month = i + 1;
    }
  }
  const segments: [Ymd, Ymd][] = [];
  for (const p of points) {
    const ymd = { y: p.y ?? fallbackYear, m: p.m!, d: p.d };
    if (p.rangeEnd && segments.length) segments[segments.length - 1][1] = ymd;
    else segments.push([ymd, ymd]);
  }
  return segments;
}

const toDate = (p: Ymd) => new Date(Date.UTC(p.y, p.m - 1, p.d));
const days = (a: Ymd, b: Ymd) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86_400_000) + 1;

function eachDay(a: Ymd, b: Ymd): Ymd[] {
  const out: Ymd[] = [];
  for (let t = toDate(a); t <= toDate(b); t = new Date(t.getTime() + 86_400_000)) out.push({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() });
  return out;
}

/** "9:30 a.m-5 p.m." → "9:30 AM – 5 PM", the way the app writes times. */
export function tidyHours(timeCopy: string): string {
  return timeCopy
    .replace(/\b([ap])\.?\s?m\.?(?=\s|$|[-–,&])/gi, (_, a: string) => ` ${a.toUpperCase()}M`)
    .replace(/\s*[-–—]\s*/g, ' – ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** End time of the first range in "5-7 p.m. & 7:30-9:30 p.m." or "9:30 a.m.-5 p.m.", as [hour, minute]. */
export function endTime(timeCopy: string): [number, number] | null {
  const m = timeCopy.match(/\d{1,2}(?::\d{2})?\s*(?:[ap]\.m\.)?\s*[-–]\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.m\./i);
  if (!m) return null;
  const h = Number(m[1]) % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0);
  return [h, Number(m[2] ?? 0)];
}

function priceOf(item: Item): { price_text: string | null; is_free: boolean | null } {
  const text = item.PricingCopy ? (plainText(item.PricingCopy) ?? '').replace(/\s+/g, ' ').trim() : '';
  // Only the pricing text: the listing's SoldOut flag is set on free month-long celebrations too.
  if (/^sold out/i.test(text)) return { price_text: 'Sold out', is_free: false };
  if (!text) return { price_text: null, is_free: null };
  // "Free admission for active-duty military" is free for some, not everyone.
  const free = /^(this event is )?free (to the public|museum admission)|^free admission(?! for)|is free to the public/i.test(text);
  // The venue's own words ("Free for members or with museum admission."), which say who gets in how.
  return { price_text: text.length > 90 ? `${text.slice(0, 87).replace(/\s+\S*$/, '')}…` : text, is_free: free ? true : /admission|\$\d/i.test(text) ? false : null };
}

/** The event's own id: the listing's Id is "<event>_<version>", and the version part changes. */
export const henryFordId = (item: { Id: string }) => item.Id.split('_')[0];

/** The site's own event search: everything on the calendar, with current pricing ("Sold Out" included). */
export async function henryFordListing(): Promise<(Item & { soldOut: boolean })[]> {
  const res = await fetch(`${SITE}/api/event-search`, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ PageSize: 200, Page: 1, DetailPageUrl: '/visit/things-to-do/calendar' }),
  });
  if (!res.ok) throw new Error(`event-search ${res.status}`);
  return ((await res.json()) as { data: Item[] }).data.map((item) => ({ ...item, soldOut: priceOf(item).price_text === 'Sold out' }));
}

export async function fetchHenryFordEvents(window: { from: Date; to: Date }): Promise<HenryFordEvent[]> {
  const items = await henryFordListing();

  const out: HenryFordEvent[] = [];
  for (const item of items) {
    const type = item.EventType?.Title ?? '';
    if (!['Event', 'Exhibit'].includes(type) || !item.AllowDetailPage || !item.DetailUrl) continue;
    const title = decodeEntities(item.DisplayTitle).trim();
    if (/^member\b/i.test(title)) continue;

    // The next showing carries the real start time ("2026-10-23T17:00:00-04:00" is 5 p.m. in Dearborn).
    const next = item.CombinedDate.match(/^(\d{4})-\d{2}-\d{2}T(\d{2}):(\d{2})/);
    if (!next) continue;
    const [startH, startM] = [Number(next[2]), Number(next[3])];
    const segments = parseDateCopy(decodeEntities(item.DateCopy ?? ''), Number(next[1]));
    if (!segments.length) continue;

    const page = `${SITE}${item.DetailUrl}`;
    const venue = item.Venues?.[0]?.Title?.trim();
    const spot = item.LocationInVenue?.trim();
    // The venue names the place on cards; the spot inside it ("Anderson Theater") opens the description.
    const location = `${venue || 'The Henry Ford'}, ${ADDRESS}`;
    const times = item.TimeCopy ? decodeEntities(item.TimeCopy).trim() : '';
    // Formatted like the page: paragraphs, the bulleted lists, bold names. The summary usually repeats the
    // content's opening, and tidyText drops it then.
    const description = tidyText(
      [
        spot ? `**Where:** ${spot}` : '',
        htmlToRichText(item.CardSummary || item.OverviewText || '') ?? '',
        /[&,]/.test(times) ? `**Times:** ${tidyHours(times)}` : '',
        item.Content ? htmlToRichText(item.Content) : '',
      ].filter(Boolean).join('\n\n'),
    );
    // Seasonal dinners and nights out read as "meal" to the keyword rules; they're festivities here.
    const category = type === 'Exhibit' ? 'arts-culture' : FESTIVE.test(title) ? 'festivals' : categorize(title, plainOf(description));
    const end = endTime(times);
    const base = {
      title,
      description,
      location_text: location,
      category_slug: category,
      url: page,
      status: 'scheduled' as const,
      image_url: item.CardImage?.Url ?? null,
      organizer_name: 'The Henry Ford',
      // A ticket link only when the listing mentions a price, tickets, registration or reservations: many museum
      // events say nothing, and "Get tickets" on those would be a guess. (Not the SoldOut flag: the listing sets
      // it on free month-long celebrations too.)
      ticket_url: /\$\d|ticket|regist|reserv/i.test(item.PricingCopy ?? '') ? page : null,
      sold_out: item.soldOut,
      ...priceOf(item),
    };

    // A single long stretch (a month-long celebration, an exhibit) is one listing; dated showings are one each.
    const run = segments.length === 1 && days(...segments[0]) > 3;
    const occurrences: { start: Date; end: Date | null; allDay: boolean; key: string }[] = run
      ? [{
          start: detroitWallTimeToUtc(segments[0][0].y, segments[0][0].m, segments[0][0].d),
          end: detroitWallTimeToUtc(segments[0][1].y, segments[0][1].m, segments[0][1].d + 1),
          allDay: true,
          key: 'run',
        }]
      : segments.flatMap(([a, b]) => eachDay(a, b)).map((p) => {
          const start = detroitWallTimeToUtc(p.y, p.m, p.d, startH, startM);
          const finish = end ? detroitWallTimeToUtc(p.y, p.m, p.d, end[0], end[1]) : null;
          return { start, end: finish && finish > start ? finish : null, allDay: false, key: `${p.y}-${p.m}-${p.d}` };
        });

    const inWindow = occurrences.filter((o) => o.start <= window.to && (o.end ?? o.start) >= window.from);
    // When tickets go on sale: the event page's FAQ ("What time will tickets go on sale?"), plus the queue
    // time in the description. Only Events have on-sale dates; one page read per event, a second apart.
    const sale = type === 'Event' && inWindow.length ? await onSaleFromPage(page, item.Content ?? '', inWindow[0].start) : null;

    for (const o of inWindow) {
      out.push({
        ...base,
        ...(sale ? { presale_at: sale.presale_at, on_sale_at: sale.on_sale_at, sale_queue_at: sale.sale_queue_at, sale_time_known: sale.sale_time_known } : {}),
        external_uid: `thf:${henryFordId(item)}:${o.key}`,
        starts_at: o.start,
        ends_at: o.end,
        all_day: o.allDay,
        // A long run (an exhibit) is one all-day listing; its daily hours say when to go.
        hours_text: o.allDay && times ? tidyHours(times) : null,
        dedupe_hash: dedupeHash(`${title} ${o.start.toISOString().slice(11, 16)}`, o.start, location),
      } satisfies NormalizedEvent & HenryFordEvent);
    }
  }
  return out.sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime());
}
