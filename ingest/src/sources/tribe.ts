import { categorize, dedupeHash, detroitWallTimeToUtc, isCancelledTitle, stripStatusPrefix } from '../lib/normalize.js';
import { stripPageFurniture } from '../lib/clean-text.js';
import type { NormalizedEvent } from './ical.js';

/** A feed event plus the extras The Events Calendar sends (image, price, organizer). */
export type TribeEvent = NormalizedEvent & {
  image_url: string | null;
  price_text: string | null;
  is_free: boolean | null;
  organizer_name: string | null;
};

type ApiEvent = {
  id: number;
  url: string;
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  all_day: boolean;
  status?: string;
  cost?: string;
  image?: { url: string } | false;
  venue?: { venue?: string; address?: string; city?: string; state?: string; zip?: string } | unknown[];
  organizer?: { organizer?: string }[];
  categories?: { name: string }[];
};

/**
 * "2026-12-05 14:00:00" as Dearborn wall time. The site-local dates are used on purpose: some venue sites
 * are set to UTC in WordPress, which makes their "utc_" dates the local time mislabeled.
 */
function wallTime(s: string): Date {
  const [y, mo, d, h, mi] = s.split(/[- :]/).map(Number);
  return detroitWallTimeToUtc(y, mo, d, h, mi);
}

const UA = 'ExploreDearborn/0.1 (+https://exploredearborn.com; hello@exploredearborn.com)';

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…',
  eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä',
  reg: '®', trade: '™', copy: '©', bull: '•', middot: '·', deg: '°' };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

export function plainText(html: string): string | null {
  const text = decodeEntities(
    stripPageFurniture(html)
      .replace(/<br\s*\/?>|<\/p>|<\/h\d>|<\/li>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
  return text || null;
}

/** "FORCES OF NATURE" → "Forces of Nature"; mixed-case titles are left alone. */
export function tameCaps(title: string): string {
  if (title !== title.toUpperCase() || !/[A-Z]{3}/.test(title)) return title;
  const small = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
  return title
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

function venueText(v: ApiEvent['venue']): string | null {
  if (!v || Array.isArray(v) || typeof v !== 'object') return null;
  const x = v as { venue?: string; address?: string; city?: string; state?: string; zip?: string };
  const parts = [x.venue, x.address, x.city, [x.state, x.zip].filter(Boolean).join(' ')].map((p) => p && decodeEntities(p).trim()).filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

function price(cost: string | undefined): { price_text: string | null; is_free: boolean | null } {
  const text = cost ? decodeEntities(cost).trim() : '';
  if (!text) return { price_text: null, is_free: null };
  if (/^free$/i.test(text)) return { price_text: 'Free', is_free: true };
  return { price_text: text.replace(/\$\s+/g, '$'), is_free: false };
}

/** Every upcoming event from a WordPress site's /wp-json/tribe/events/v1/events endpoint. */
export async function fetchTribeEvents(
  baseUrl: string,
  window: { from: Date; to: Date },
  defaultLocation: string | null,
): Promise<TribeEvent[]> {
  const out: TribeEvent[] = [];
  const day = (d: Date) => d.toISOString().slice(0, 10);
  let next: string | null = `${baseUrl}?per_page=50&start_date=${day(window.from)}&end_date=${day(window.to)}`;

  while (next) {
    const res = await fetch(next, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Feed fetch failed: ${res.status} ${res.statusText}`);
    const page = (await res.json()) as { events: ApiEvent[]; next_rest_url?: string };

    for (const e of page.events) {
      const rawTitle = decodeEntities(e.title).trim();
      const title = tameCaps(stripStatusPrefix(rawTitle));
      const startsAt = wallTime(e.start_date);
      const endsAt = e.end_date ? wallTime(e.end_date) : null;
      const description = plainText(e.description ?? '');
      const location = venueText(e.venue) ?? defaultLocation;
      out.push({
        external_uid: String(e.id),
        title,
        description,
        starts_at: startsAt,
        ends_at: endsAt && endsAt > startsAt ? endsAt : null,
        all_day: e.all_day,
        location_text: location,
        // A theater's "Performances" are entertainment even when the title alone says nothing ("Forces of Nature").
        category_slug: e.categories?.some((c) => /performance|concert|show/i.test(c.name)) ? 'entertainment' : categorize(title, description),
        url: e.url,
        status: isCancelledTitle(rawTitle) || e.status === 'canceled' ? 'cancelled' : 'scheduled',
        // Venues run the same show twice a day (matinee + evening), so the time is part of its identity.
        dedupe_hash: dedupeHash(`${title} ${e.start_date.slice(11, 16)}`, startsAt, location),
        image_url: e.image ? e.image.url : null,
        organizer_name: e.organizer?.[0]?.organizer ? decodeEntities(e.organizer[0].organizer) : null,
        ...price(e.cost),
      });
    }
    next = page.next_rest_url ?? null;
  }
  return out.sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime());
}
