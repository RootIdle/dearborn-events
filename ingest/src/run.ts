/**
 * Pulls every active source (iCal feeds and venue websites' event calendars) into Supabase,
 * then runs enrich.ts (organizers, images, stories, duplicate merging).
 *
 *   npm run ingest            # write to the database in .env
 *   npm run ingest -- --dry   # parse and print a summary only
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { plainOf, stripMarkup } from './lib/clean-text.js';
import { alertRuleFor, normalizeText } from './lib/normalize.js';
import { mergeSeries } from './lib/series.js';
import { enrich } from './enrich.js';
import { checkTickets } from './tickets.js';
import { fetchIcalEvents, type NormalizedEvent } from './sources/ical.js';
import type { OnSale } from './lib/on-sale.js';
import { magazineEvents } from './sources/magazine.js';
import { holidayEvents } from './sources/holidays.js';
import { fetchHenryFordEvents, type HenryFordEvent } from './sources/thf.js';
import { fetchBrassBandEvents, fetchConcertBandEvents } from './sources/bands.js';
import { fetchMayorWalks } from './sources/city-walks.js';
import { fetchTribeEvents, type TribeEvent } from './sources/tribe.js';

type Source = { id: number; slug: string; kind: string; url: string; default_location: string | null };

const DRY = process.argv.includes('--dry');
const DAY = 86_400_000;
const LOOKBACK_DAYS = 1;
// Venues and bands publish whole seasons; 300 days reaches the end of the spring season.
const HORIZON_DAYS = 300;
const DEFAULT_SOURCES: Source[] = [
  { id: 0, slug: 'dearborn-city-calendar', kind: 'ical', default_location: null,
    url: 'https://calendar.google.com/calendar/ical/websitecalendar%40dearborn.gov/public/basic.ics' },
  { id: 0, slug: 'ford-center-theater', kind: 'tribe', url: 'https://www.dearborntheater.com/wp-json/tribe/events/v1/events',
    default_location: 'Ford Community & Performing Arts Center, 15801 Michigan Ave, Dearborn, MI 48126' },
  { id: 0, slug: 'us-holidays', kind: 'holidays', url: '', default_location: null },
  { id: 0, slug: 'the-henry-ford', kind: 'thf', url: 'https://www.thehenryford.org/visit/things-to-do/calendar', default_location: null },
  { id: 0, slug: 'dearborn-community-concert-band', kind: 'band', url: 'https://dearborncommunityconcertband.behappyaboutit.com/concerts.html', default_location: null },
  { id: 0, slug: 'motor-city-brass-band', kind: 'band', url: 'https://www.mcbb.org/about/performances.html', default_location: null },
  { id: 0, slug: 'mayors-neighborhood-walks', kind: 'walks', url: 'https://dearborn.gov/explore/events/mayors-neighborhood-walks', default_location: null },
  { id: 0, slug: 'dearborn-magazine', kind: 'list', url: 'https://dearborn.gov', default_location: null },
  { id: 0, slug: 'dearborn-chamber', kind: 'tribe', url: 'https://www.dearbornareachamber.org/wp-json/tribe/events/v1/events', default_location: null },
];

/** Every source's events, with any HTML a feed left in titles and descriptions removed before anything is saved. */
async function fetchSource(src: Source, window: { from: Date; to: Date }): Promise<(NormalizedEvent | TribeEvent | HenryFordEvent)[]> {
  const events = await fetchRaw(src, window);
  return events.map((e) => ({ ...e, title: stripMarkup(e.title), description: stripMarkup(e.description) }));
}

function fetchRaw(src: Source, window: { from: Date; to: Date }): Promise<(NormalizedEvent | TribeEvent | HenryFordEvent)[]> {
  if (src.kind === 'holidays') return Promise.resolve(holidayEvents(window));
  if (src.kind === 'list') return Promise.resolve(magazineEvents(window));
  if (src.kind === 'thf') return fetchHenryFordEvents(window);
  if (src.kind === 'walks') return fetchMayorWalks(src.url, window);
  if (src.slug === 'dearborn-community-concert-band') return fetchConcertBandEvents(window);
  if (src.slug === 'motor-city-brass-band') return fetchBrassBandEvents(window);
  return src.kind === 'tribe' ? fetchTribeEvents(src.url, window, src.default_location) : fetchIcalEvents(src.url, window);
}

const isTribe = (e: NormalizedEvent | TribeEvent): e is TribeEvent => 'organizer_name' in e;
const hasSale = (e: object): e is OnSale => 'on_sale_at' in e && (e as OnSale).on_sale_at !== undefined;

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Same event listed twice in one feed: keep one, preferring the non-cancelled copy. */
function dedupeWithinFeed(events: NormalizedEvent[]): NormalizedEvent[] {
  const byHash = new Map<string, NormalizedEvent>();
  for (const e of events) {
    const prev = byHash.get(e.dedupe_hash);
    if (!prev || (prev.status === 'cancelled' && e.status === 'scheduled')) byHash.set(e.dedupe_hash, e);
  }
  return [...byHash.values()];
}

function summarize(events: NormalizedEvent[]) {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.category_slug, (counts.get(e.category_slug) ?? 0) + 1);
  console.log(`  ${events.length} events in window`);
  for (const [k, v] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`    ${k.padEnd(14)} ${v}`);
  console.log(`  cancelled: ${events.filter((e) => e.status === 'cancelled').length}, alerts: ${events.filter((e) => alertRuleFor(e.title)).length}`);
}

/**
 * Decided fixes for dates now folded into a series move to the series (place, link, image, OK'd words), so they
 * aren't asked again. Time and status fixes were for one date and are dropped, as are pending ones
 * (the next page check proposes them for the series).
 */
async function carryCorrections(db: SupabaseClient, sourceId: number, uids: string[], seriesOf: Map<string, string>) {
  const { data, error } = await db.from('event_corrections').select('id, external_uid, field, status').eq('source_id', sourceId).in('external_uid', uids);
  if (error) throw error;
  for (const c of data) {
    const keep = c.status !== 'pending' && ['location', 'url', 'image', 'text'].includes(c.field);
    const { error: moveErr } = keep
      ? await db.from('event_corrections').update({ external_uid: seriesOf.get(c.external_uid), event_id: null }).eq('id', c.id)
      : { error: null };
    // Not kept, or the series already has the same fix (one per value): remove it.
    if (!keep || moveErr?.code === '23505') {
      const { error: delErr } = await db.from('event_corrections').delete().eq('id', c.id);
      if (delErr) throw delErr;
    } else if (moveErr) throw moveErr;
  }
}

async function main() {
  const now = new Date();
  const window = { from: new Date(now.getTime() - LOOKBACK_DAYS * DAY), to: new Date(now.getTime() + HORIZON_DAYS * DAY) };

  if (DRY) {
    for (const src of DEFAULT_SOURCES) {
      console.log(`[${src.slug}]`);
      const events = dedupeWithinFeed(await fetchSource(src, window));
      summarize(events);
      for (const e of events.slice(0, 15)) {
        console.log(`    ${e.starts_at.toISOString()} ${e.all_day ? '(all day) ' : ''}[${e.category_slug}] ${e.status === 'cancelled' ? 'CANCELLED ' : ''}${e.title}`);
      }
    }
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example)');
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { data: categories, error: catErr } = await db.from('categories').select('id, slug');
  if (catErr) throw catErr;
  const categoryId = new Map(categories.map((c) => [c.slug, c.id]));

  const { data: sources, error: srcErr } = await db.from('sources')
    .select('id, slug, kind, url, default_location').eq('active', true).in('kind', ['ical', 'tribe', 'holidays', 'thf', 'band', 'walks', 'list']).returns<Source[]>();
  if (srcErr) throw srcErr;

  for (const src of sources) {
    console.log(`[${src.slug}]`);
    const runStartedAt = new Date().toISOString();
    try {
      const events = dedupeWithinFeed(await fetchSource(src, window));
      summarize(events);

      // Venues: one per distinct location string (geocoding comes later).
      const locations = [...new Set(events.map((e) => e.location_text).filter((l): l is string => !!l))];
      const venueId = new Map<string, number>();
      for (const batch of chunk(locations, 200)) {
        const { data, error } = await db.from('venues')
          .upsert(batch.map((l) => ({ name: l.split(',')[0].trim(), address: l, match_key: normalizeText(l) })), { onConflict: 'match_key' })
          .select('id, match_key');
        if (error) throw error;
        for (const v of data) venueId.set(v.match_key, v.id);
      }

      // Skip anything another source already published (cross-source dedupe).
      const { data: taken, error: takenErr } = await db.from('events').select('dedupe_hash')
        .neq('source_id', src.id).gte('starts_at', window.from.toISOString());
      if (takenErr) throw takenErr;
      const takenHashes = new Set(taken.map((t) => t.dedupe_hash));
      const fresh = events.filter((e) => !takenHashes.has(e.dedupe_hash));

      // One listing per event, with every date inside it (lib/series.ts).
      const { data: known, error: knownErr } = await db.from('events').select('external_uid').eq('source_id', src.id).like('external_uid', 'series:%');
      if (knownErr) throw knownErr;
      const { merged, members } = mergeSeries(fresh, new Set(known.map((k) => k.external_uid)), now);
      // The separate per-date rows those dates had before: the series row replaces them.
      for (const batch of chunk([...members.keys()], 200)) {
        await carryCorrections(db, src.id, batch, members);
        const { error } = await db.from('events').delete().eq('source_id', src.id).in('external_uid', batch);
        if (error) throw error;
      }

      const rows = merged.map((e) => ({
        source_id: src.id,
        external_uid: e.external_uid,
        title: e.title,
        description: e.description,
        starts_at: e.starts_at.toISOString(),
        ends_at: e.ends_at?.toISOString() ?? null,
        all_day: e.all_day,
        sessions: e.sessions,
        location_text: e.location_text,
        venue_id: e.location_text ? venueId.get(normalizeText(e.location_text)) ?? null : null,
        category_id: categoryId.get(e.category_slug) ?? categoryId.get('community'),
        url: e.url,
        status: e.status,
        dedupe_hash: e.dedupe_hash,
        seen_at: runStartedAt,
        updated_at: runStartedAt,
        // Listed again, so it's back.
        removed_at: null,
        // Feed images are copied into our storage by enrich.ts; only the origin is recorded here.
        ...(isTribe(e)
          ? { price_text: e.price_text, is_free: e.is_free, organizer_name: e.organizer_name, image_origin_url: e.image_url }
          : {}),
        ...('ticket_url' in e ? { ticket_url: e.ticket_url } : {}),
        ...('hours_text' in e ? { hours_text: e.hours_text ?? null } : {}),
        ...('sold_out' in e && e.sold_out !== undefined ? { sold_out: e.sold_out, sold_out_checked_at: runStartedAt } : {}),
        // When tickets go on sale, when the source says (The Henry Ford's event pages).
        ...(hasSale(e) ? { presale_at: e.presale_at?.toISOString() ?? null, on_sale_at: e.on_sale_at?.toISOString() ?? null, sale_queue_at: e.sale_queue_at?.toISOString() ?? null, sale_time_known: e.sale_time_known } : {}),
      }));

      // The feed re-issued an event under a new id: drop our stale copy so its dedupe hash is free again.
      // Looked up by hash, whatever its date (yesterday's copy of a show still holds the hash).
      const ours: { id: string; external_uid: string; dedupe_hash: string }[] = [];
      for (const batch of chunk(rows.map((r) => r.dedupe_hash), 200)) {
        const { data, error: oursErr } = await db.from('events').select('id, external_uid, dedupe_hash').eq('source_id', src.id).in('dedupe_hash', batch);
        if (oursErr) throw oursErr;
        ours.push(...data);
      }
      const uidByHash = new Map(rows.map((r) => [r.dedupe_hash, r.external_uid]));
      const stale = ours.filter((o) => uidByHash.has(o.dedupe_hash) && uidByHash.get(o.dedupe_hash) !== o.external_uid).map((o) => o.id);
      for (const batch of chunk(stale, 200)) {
        const { error } = await db.from('events').delete().in('id', batch);
        if (error) throw error;
      }

      // On-sale dates come from a page read that can fail: rows without fresh dates keep the ones already saved
      // (one batch with and without them would otherwise blank the missing ones).
      if (rows.some((r) => 'on_sale_at' in r)) {
        const { data: kept, error: keptErr } = await db.from('events').select('external_uid, presale_at, on_sale_at, sale_queue_at, sale_time_known').eq('source_id', src.id);
        if (keptErr) throw keptErr;
        const byUid = new Map(kept.map((k) => [k.external_uid, k]));
        for (const r of rows as Record<string, unknown>[]) {
          if ('on_sale_at' in r) continue;
          const k = byUid.get(r.external_uid as string);
          Object.assign(r, { presale_at: k?.presale_at ?? null, on_sale_at: k?.on_sale_at ?? null, sale_queue_at: k?.sale_queue_at ?? null, sale_time_known: k?.sale_time_known ?? false });
        }
      }

      const saved: { id: string; external_uid: string }[] = [];
      for (const batch of chunk(rows, 500)) {
        const { data, error } = await db.from('events').upsert(batch, { onConflict: 'source_id,external_uid' }).select('id, external_uid');
        if (error) throw error;
        saved.push(...data);
      }

      // Future events this source no longer lists were removed upstream, often because they were cancelled.
      // Keep them for an admin to check (Review queue) rather than deleting them; the app hides them meanwhile.
      const { count: pruned, error: pruneErr } = await db.from('events').update({ removed_at: runStartedAt }, { count: 'exact' })
        .eq('source_id', src.id).gte('starts_at', now.toISOString()).lt('seen_at', runStartedAt).is('removed_at', null);
      if (pruneErr) throw pruneErr;

      // Closures, siren tests, voting -> alerts shown ahead of the date.
      const idByUid = new Map(saved.map((s) => [s.external_uid, s.id]));
      const alerts = merged.flatMap((e) => {
        const rule = alertRuleFor(e.title);
        const eventId = idByUid.get(e.external_uid);
        if (!rule || !eventId || e.status === 'cancelled') return [];
        return [{
          event_id: eventId,
          source_id: src.id,
          title: e.title,
          // Alerts show plain text: no bullet or bold markers.
          body: [e.location_text, plainOf(e.description)].filter(Boolean).join('\n') || null,
          priority: rule.priority,
          starts_at: new Date(e.starts_at.getTime() - rule.leadDays * DAY).toISOString(),
          expires_at: (e.ends_at ?? new Date(e.starts_at.getTime() + DAY)).toISOString(),
        }];
      });
      for (const batch of chunk(alerts, 500)) {
        const { error } = await db.from('alerts').upsert(batch, { onConflict: 'event_id' });
        if (error) throw error;
      }

      console.log(`  saved ${saved.length} (${members.size} dates folded into series), skipped ${events.length - fresh.length} cross-source dupes, pruned ${pruned ?? 0}, alerts ${alerts.length}`);
      await db.from('sources').update({ last_run_at: runStartedAt, last_status: 'ok', last_count: saved.length }).eq('id', src.id);
    } catch (err) {
      console.error(`  FAILED:`, err);
      await db.from('sources').update({ last_run_at: runStartedAt, last_status: `error: ${String(err).slice(0, 500)}` }).eq('id', src.id);
      process.exitCode = 1;
    }
  }

  await enrich(db);
  await checkTickets(db);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
