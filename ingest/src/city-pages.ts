/**
 * The page-check bot for city-calendar events. The calendar feed is thin (often no location), so for each
 * upcoming event this finds the event's own page on dearborn.gov and compares the two:
 *   - location: the page's place code ("The Center", "HFCL") mapped to the full venue and address
 *   - time: the page's date line against the feed's start and end
 *   - link: the page itself as the event's "More info" link
 *   - image: the page banner, when it's a real one (not the default city seal)
 * Every difference becomes a proposal in event_corrections. Nothing reaches the app until it's approved
 * with `npm run review:updates`.
 *
 *   npm run check:city              # events not checked in the last 7 days
 *   npm run check:city -- --all     # re-check everything
 *
 * Polite by design: one request per second, only pages listed in the city's public sitemap,
 * and robots.txt allows /events/.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { CITY_PLACE_CODES, PLACES } from './catalog.js';
import { parseCityPage } from './lib/city-page.js';
import { propose, type Proposal } from './lib/corrections.js';
import { titleSimilarity } from './lib/match.js';
import { localDate, normalizeText } from './lib/normalize.js';

const SITE = 'https://dearborn.gov';
const UA = 'ExploreDearborn/0.1 (+https://exploredearborn.com; hello@exploredearborn.com)';
const RECHECK_DAYS = 7;
const HORIZON_DAYS = 120;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  await sleep(1000);
  return res;
}

/** Every /events/YYYY/MM/DD/slug page in the city's sitemap, grouped by date. */
async function loadSitemap(): Promise<Map<string, string[]>> {
  const byDate = new Map<string, string[]>();
  const index = await (await get(`${SITE}/sitemap.xml`)).text();
  const pages = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/^http:/, 'https:'));
  for (const page of pages) {
    const xml = await (await get(page)).text();
    for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const m = loc.match(/\/events\/(\d{4})\/(\d{2})\/(\d{2})\/([a-z0-9-]+)/);
      if (!m) continue;
      const date = `${m[1]}-${m[2]}-${m[3]}`;
      byDate.set(date, [...(byDate.get(date) ?? []), loc.replace(/^http:/, 'https:')]);
    }
  }
  return byDate;
}

const slugTitle = (url: string) => url.split('/').pop()!.replace(/-/g, ' ');

const fmt = (iso: string | Date, allDay: boolean) =>
  new Date(iso).toLocaleString('en-US', { timeZone: 'America/Detroit', dateStyle: 'medium', ...(allDay ? {} : { timeStyle: 'short' }) }) +
  (allDay ? ' (all day)' : '');

/** Does the event's current location already point at this place? */
function samePlace(current: string, target: { name: string; address: string }): boolean {
  const known = PLACES.find((p) => p.match.test(`${target.name} ${target.address}`));
  if (known?.match.test(current)) return true;
  const street = target.address.match(/^\d+\s+\S+/)?.[0];
  return !!street && normalizeText(current).includes(normalizeText(street));
}

/** Copies a real banner into our storage once, so an approved image doesn't depend on the city's site. */
async function storeBanner(db: SupabaseClient, file: string): Promise<{ url: string; origin: string } | null> {
  let res = await get(`${SITE}/sites/default/files/${encodeURI(file)}`);
  if (!res.ok) res = await get(`${SITE}/sites/default/files/styles/event_576x360/public/${encodeURI(file)}`);
  if (!res.ok) return null;
  const type = res.headers.get('content-type') ?? 'image/jpeg';
  const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
  const path = `city/${createHash('md5').update(file).digest('hex')}.${ext}`;
  const { error } = await db.storage.from('event-images').upload(path, Buffer.from(await res.arrayBuffer()), { contentType: type, upsert: true });
  if (error) return null;
  return { url: db.storage.from('event-images').getPublicUrl(path).data.publicUrl, origin: res.url };
}

type Row = {
  id: string;
  source_id: number;
  external_uid: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location_text: string | null;
  url: string | null;
  image_url: string | null;
  image_source: string | null;
  image_checked_at: string | null;
};

export async function checkCityPages(db: SupabaseClient, opts: { all?: boolean } = {}) {
  const now = Date.now();
  const { data: events, error } = await db
    .from('events')
    .select('id, source_id, external_uid, title, starts_at, ends_at, all_day, location_text, url, image_url, image_source, image_checked_at, source:sources!inner(slug)')
    .eq('source.slug', 'dearborn-city-calendar')
    .is('duplicate_of', null)
    .gte('starts_at', new Date(now - 86_400_000).toISOString())
    .lte('starts_at', new Date(now + HORIZON_DAYS * 86_400_000).toISOString())
    .order('starts_at')
    .returns<Row[]>();
  if (error) throw error;

  const due = events.filter((e) => opts.all || !e.image_checked_at || now - new Date(e.image_checked_at).getTime() > RECHECK_DAYS * 86_400_000);
  console.log(`[city pages] ${due.length} of ${events.length} upcoming city events to check`);
  if (!due.length) return;

  const sitemap = await loadSitemap();
  const proposals: Proposal[] = [];
  const unknownCodes = new Map<string, string[]>();
  let matched = 0;

  for (const e of due) {
    const candidates = sitemap.get(localDate(new Date(e.starts_at))) ?? [];
    const best = candidates
      .map((url) => ({ url, score: titleSimilarity(slugTitle(url), e.title) }))
      .sort((a, b) => b.score - a.score)[0];
    const pageUrl = best && best.score >= 0.75 ? best.url : null;
    await db.from('events').update({ image_checked_at: new Date().toISOString(), city_page_url: pageUrl }).eq('id', e.id);
    if (!pageUrl) continue;
    matched++;

    const page = parseCityPage(await (await get(pageUrl)).text());
    const base = { source_id: e.source_id, external_uid: e.external_uid, event_id: e.id, evidence_url: pageUrl };

    if (!e.url) proposals.push({ ...base, field: 'url', current_value: null, proposed_value: { url: pageUrl }, note: 'Link to the event’s city page' });

    if (page.place) {
      const target = CITY_PLACE_CODES[page.place];
      if (target === undefined) unknownCodes.set(page.place, [...(unknownCodes.get(page.place) ?? []), e.title]);
      else if (target && (!e.location_text || !samePlace(e.location_text, target))) {
        proposals.push({
          ...base,
          field: 'location',
          current_value: e.location_text,
          proposed_value: target,
          note: e.location_text
            ? `Page says (${page.place}), calendar says “${e.location_text}”`
            : `Calendar has no location; page says (${page.place})`,
        });
      }
    }

    if (page.startsAt) {
      const startOff = Math.abs(page.startsAt.getTime() - new Date(e.starts_at).getTime()) > 60_000;
      const endOff = !page.allDay && !!page.endsAt && (!e.ends_at || Math.abs(page.endsAt.getTime() - new Date(e.ends_at).getTime()) > 60_000);
      if (page.allDay !== e.all_day || startOff || endOff) {
        proposals.push({
          ...base,
          field: 'time',
          current_value: fmt(e.starts_at, e.all_day),
          proposed_value: { starts_at: page.startsAt.toISOString(), ends_at: page.endsAt?.toISOString() ?? null, all_day: page.allDay },
          note: `Page says “${page.whenText}”`,
        });
      }
    }

    if (page.banner && e.image_source !== 'instagram' && e.image_source !== 'organizer') {
      const stored = await storeBanner(db, page.banner);
      if (stored && stored.url !== e.image_url) {
        proposals.push({ ...base, field: 'image', current_value: e.image_url, proposed_value: { image_url: stored.url, origin: stored.origin }, note: 'Banner from the city page' });
      }
    }
  }

  const queued = await propose(db, proposals);
  const byField = proposals.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.field]: (acc[p.field] ?? 0) + 1 }), {});
  console.log(`  matched ${matched} pages; ${queued} new proposals waiting for review (${Object.entries(byField).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'})`);
  for (const [code, titles] of unknownCodes) console.log(`  ! unknown place code (${code}) on: ${[...new Set(titles)].join('; ')}. Add it to CITY_PLACE_CODES in catalog.ts.`);
}

// `npm run check:city`
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  checkCityPages(db, { all: process.argv.includes('--all') }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
