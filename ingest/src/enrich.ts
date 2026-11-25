/**
 * Makes upcoming events richer, using catalog.ts:
 *   0. Re-applies reviewed corrections (city-pages.ts proposes them, review-updates.ts approves them).
 *   1. Syncs organizers (name, website, Instagram) into the database.
 *   2. Hides city-calendar copies of events a venue lists itself (same day, same place, same start time,
 *      or the same title), so the venue's version with its real title, image and tickets wins.
 *   3. Links events to their organizer, adds the "why go" line and fun fact.
 *   4. Copies images from the organizer's own website into our storage (feed images first,
 *      then the catalog's image for the organizer, series or place).
 *
 * Runs at the end of `npm run ingest`; `npm run enrich` runs it alone.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { highlights } from './lib/highlights.js';
import { parseOnSale } from './lib/on-sale.js';
import { tagline } from './lib/tagline.js';
import { DEARBORN_FACTS, EVENT_OVERRIDES, VENUE_ADDRESSES, FACILITY_HOURS, HOLIDAY_IMAGES, kindOf, TBA_IMAGES, ORGANIZERS, PLACES, SERIES, STOCK_IMAGES, TEXT_FIXES, type Story } from './catalog.js';
import { plainOf, suspiciousWords, rejoinWrappedLines, tidyText, tidyTitle } from './lib/clean-text.js';
import { applyCorrections, propose, type Proposal } from './lib/corrections.js';
import { titleAgreement } from './lib/match.js';
import { localDate } from './lib/normalize.js';

const UA = 'ExploreDearborn/0.1 (+https://exploredearborn.com; hello@exploredearborn.com)';
const BUCKET = 'event-images';
const CITY = 'dearborn-city-calendar';
const SAME_TIME_MS = 20 * 60_000;

type Row = {
  id: string;
  source_id: number;
  external_uid: string;
  url: string | null;
  description: string | null;
  text_flags: string[] | null;
  title: string;
  starts_at: string;
  all_day: boolean;
  location_text: string | null;
  image_url: string | null;
  image_source: string | null;
  image_origin_url: string | null;
  organizer_id: number | null;
  duplicate_of: string | null;
  important: boolean;
  ticket_url: string | null;
  kind: string;
  category: { slug: string } | null;
  source: { slug: string; name: string };
  venue: { name: string; address: string | null } | null;
};

/** A Google plus code inside an address ("H9MC+C7, "). */
const PLUS_CODE = /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b,?\s*/;
/** Coordinates of a US street address (free US Census geocoder, no key), or null if it can't place it. */
async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  // Just the street address: from its house number, without a room or the venue's name in front.
  const street = address.match(/\d[^,]*(?:,[^,]*)*?,?\s*(?:MI|Michigan)?\s*\d{5}\b|\d[^,]*,[^,]*,\s*MI\b/i)?.[0];
  if (!street) return null;
  try {
    const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(street)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: { addressMatches?: { coordinates: { x: number; y: number } }[] } };
    const c = json.result?.addressMatches?.[0]?.coordinates;
    return c ? { lat: c.y, lng: c.x } : null;
  } catch {
    return null;
  }
}

/** Pages whose preview image is the site's logo or a login wall, never the event (the city calendar, Facebook, Instagram). */
const NO_PAGE_IMAGE = /(^|\.)(dearborn\.gov|cityofdearborn\.org|facebook\.com|fb\.me|instagram\.com)$/i;
const STOCK_URLS = new Set(Object.values(STOCK_IMAGES).flat().map((s) => s.image));

/** The photo an event's own web page shares for link previews (og:image / twitter:image), or null. */
async function pageImage(url: string, cache: Map<string, string | null>): Promise<string | null> {
  if (cache.has(url)) return cache.get(url)!;
  let found: string | null = null;
  try {
    if (!NO_PAGE_IMAGE.test(new URL(url).hostname)) {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15_000) });
      const html = res.ok ? (await res.text()).slice(0, 300_000) : '';
      const meta = (name: string) =>
        html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)`, 'i'))?.[1] ??
        html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, 'i'))?.[1];
      const raw = meta('og:image') ?? meta('og:image:url') ?? meta('twitter:image');
      // A logo, icon or placeholder says nothing about the event.
      if (raw && !/logo|favicon|icon|placeholder|default|blank|spacer/i.test(raw)) found = new URL(raw.replace(/&amp;/g, '&'), res.url || url).href;
    }
  } catch {
    found = null;
  }
  cache.set(url, found);
  return found;
}

/** A stock photo for the event's category; a series (same title) always gets the same one. */
function stockImage(e: Pick<Row, 'title' | 'category'>): string {
  const list = STOCK_IMAGES[e.category?.slug ?? ''] ?? STOCK_IMAGES.default;
  const key = e.title.toLowerCase().replace(/[^a-z]+/g, '');
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length].image;
}

const where = (e: Row) => [e.venue?.name, e.venue?.address, e.location_text].filter(Boolean).join(' ');
const placeOf = (e: Row) => PLACES.findIndex((p) => p.match.test(where(e)));

/** Copies a remote image into our bucket once (path derives from its URL) and returns the public URL. */
async function storeImage(db: SupabaseClient, url: string, cache: Map<string, string | null>): Promise<string | null> {
  if (cache.has(url)) return cache.get(url)!;
  let stored: string | null = null;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    const type = res.headers.get('content-type') ?? '';
    if (res.ok && type.startsWith('image/')) {
      const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
      const path = `organizer/${createHash('md5').update(url).digest('hex')}.${ext}`;
      const { error } = await db.storage.from(BUCKET).upload(path, Buffer.from(await res.arrayBuffer()), { contentType: type, upsert: true });
      if (!error) stored = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      else console.warn(`  image upload failed (${url}): ${error.message}`);
    } else {
      console.warn(`  image fetch failed (${url}): ${res.status} ${type}`);
    }
  } catch (err) {
    console.warn(`  image fetch failed (${url}): ${String(err)}`);
  }
  cache.set(url, stored);
  return stored;
}

/**
 * Text longer than the app has room for: card titles get 3 lines (about 90 characters) and place names 2
 * (about 48). Long pricing is fine; the app keeps it off cards and shows it in full on the event page.
 */
function tooLong(events: Row[]): string[] {
  const place = (e: Row) => e.venue?.name ?? e.location_text?.split(',')[0] ?? '';
  return [
    ...new Set([
      ...events.filter((e) => e.title.length > 90).map((e) => `title (${e.title.length}) ${e.title}`),
      ...events.filter((e) => place(e).length > 48).map((e) => `place (${place(e).length}) ${place(e)}`),
    ]),
  ];
}

const SEASON_BEGINS =/^(spring|summer|fall|autumn|winter) begins$/i;

/**
 * Reminders worth pinning at the front of Happening soon: the seasons, clock changes, election day, the
 * first day of early voting, and days the public schools are closed.
 */
function importantIds(events: Row[], dupOf: Map<string, string>): Set<string> {
  const live = events.filter((e) => !dupOf.has(e.id));
  const days = (re: RegExp) => new Set(live.filter((e) => re.test(e.title)).map((e) => localDate(new Date(e.starts_at))));
  const electionDays = days(/election day/i);
  const earlyVoting = days(/^early voting$/i);
  const dayBefore = (d: string) => localDate(new Date(new Date(`${d}T12:00:00Z`).getTime() - 86_400_000));
  const out = new Set<string>();
  for (const e of live) {
    const day = localDate(new Date(e.starts_at));
    if (
      (e.source.slug === 'us-holidays' && /^first day of/i.test(e.title)) ||
      /daylight saving time/i.test(e.title) ||
      /election day/i.test(e.title) ||
      (/^(general|primary|special|presidential primary) election$/i.test(e.title) && !electionDays.has(day)) ||
      (/^early voting$/i.test(e.title) && !earlyVoting.has(dayBefore(day))) ||
      /\bschools? (are )?closed\b|\bno school\b/i.test(e.title)
    )
      out.add(e.id);
  }
  return out;
}

/** Bands whose own schedule is imported: the official word on their concerts' names, dates and times. */
const BAND_SOURCES = new Set(['dearborn-community-concert-band', 'motor-city-brass-band']);

/** Which copy stays when sources overlap: a venue's feed, then a band's schedule, then the city calendar. */
const rank = (e: Row) => (e.source.slug === CITY ? 0 : BAND_SOURCES.has(e.source.slug) ? 1 : 2);

/** The performer or host, as enrich assigns it: a title match (a series) first, then the source. */
const orgOf = (e: Row) => (ORGANIZERS.find((o) => o.match?.test(e.title)) ?? ORGANIZERS.find((o) => o.sources?.includes(e.source.slug)))?.slug ?? null;

const startMs = (e: Row) => new Date(e.starts_at).getTime();
const sameTime = (a: Row, b: Row) => !a.all_day && !b.all_day && Math.abs(startMs(a) - startMs(b)) <= SAME_TIME_MS;

type Duplicates = { dupOf: Map<string, string>; notes: string[] };

/**
 * Which listing to keep when two sources list the same event. A band's own schedule settles its concerts:
 * if a venue's feed has a band concert at a different time, the band's time wins, and a city listing of the
 * band's concert that the band's schedule doesn't have is taken down (pointed at the band's nearest
 * listing). `notes` says what happened, for the import log.
 */
function findDuplicates(events: Row[]): Duplicates {
  const dupOf = new Map<string, string>();
  const notes: string[] = [];
  const byDay = new Map<string, Row[]>();
  for (const e of events) byDay.set(localDate(new Date(e.starts_at)), [...(byDay.get(localDate(new Date(e.starts_at))) ?? []), e]);

  for (const day of byDay.values()) {
    // Holidays never absorb city listings: "Christmas Day (DISC Closed)" is a notice, not a copy of Christmas Day.
    const listed = day.filter((e) => e.source.slug !== 'us-holidays');
    for (const e of listed.filter((x) => rank(x) < 2)) {
      const matches = listed.filter((v) => {
        if (rank(v) <= rank(e)) return false;
        const samePlace = placeOf(v) >= 0 && placeOf(v) === placeOf(e);
        const sameOrg = !!orgOf(v) && orgOf(v) === orgOf(e);
        // A venue's listing that names the band in its program ("…performances by the Dearborn Community Concert Band").
        const band = BAND_SOURCES.has(e.source.slug) ? ORGANIZERS.find((o) => o.sources?.includes(e.source.slug))?.name : undefined;
        const namesBand = !!band && !!v.description?.toLowerCase().includes(band.toLowerCase());
        // Two-way title agreement, so a short title can't swallow a longer, different one.
        return ((samePlace || sameOrg || namesBand) && sameTime(v, e)) || titleAgreement(v.title, e.title) >= 0.75;
      });
      const match = matches.sort((a, b) => rank(b) - rank(a))[0];
      if (!match) continue;
      if (BAND_SOURCES.has(e.source.slug) && !sameTime(match, e)) {
        // Same concert, different time: the band's schedule wins.
        dupOf.set(match.id, e.id);
        notes.push(`time: “${match.title}” is ${match.starts_at} on ${match.source.slug}, the band says ${e.starts_at}; showing the band's`);
      } else dupOf.set(e.id, match.id);
    }
    // The city's "Winter Begins" is the same day as our computed "First Day of Winter".
    // The city's "Winter Begins" is the same day as our computed "First Day of Winter".
    for (const city of day.filter((e) => e.source.slug === CITY && SEASON_BEGINS.test(e.title))) {
      const season = city.title.toLowerCase().replace('autumn', 'fall').split(' ')[0];
      const ours = day.find((e) => e.source.slug === 'us-holidays' && e.title.toLowerCase() === `first day of ${season}`);
      if (ours) dupOf.set(city.id, ours.id);
    }
  }

  // City listings of a band's concert that the band's schedule doesn't have (an old or wrong date).
  for (const band of BAND_SOURCES) {
    const official = events.filter((e) => e.source.slug === band);
    if (!official.length) continue; // schedule not imported this run: nothing to check against
    const org = orgOf(official[0]);
    const lastDate = Math.max(...official.map(startMs));
    const confirmed = events.filter((e) => e.source.slug !== CITY && orgOf(e) === org);
    for (const city of events.filter((e) => e.source.slug === CITY && orgOf(e) === org && !dupOf.has(e.id) && startMs(e) <= lastDate)) {
      // Merged copies count too: the chain step below lands on the listing that's shown.
      const nearest = [...confirmed].sort((a, b) => Math.abs(startMs(a) - startMs(city)) - Math.abs(startMs(b) - startMs(city)))[0];
      if (!nearest) continue;
      dupOf.set(city.id, nearest.id);
      notes.push(`not on ${band}'s schedule: city's “${city.title}” ${city.starts_at}; hidden (nearest official: “${nearest.title}” ${nearest.starts_at})`);
    }
  }

  // City → band → venue: point every copy at the listing that is actually shown.
  for (const [id, target] of dupOf) {
    let end = target;
    for (let hops = 0; dupOf.has(end) && hops < 5; hops++) end = dupOf.get(end)!;
    if (end !== id) dupOf.set(id, end);
    else dupOf.delete(id);
  }
  return { dupOf, notes };
}

function storyFor(e: Row, organizerSlug: string | null, usedFacts: Set<string>, kind: string): { story: Story; image: string | null } {
  const series = SERIES.find((s) => s.match.test(e.title));
  const org = ORGANIZERS.find((o) => o.slug === organizerSlug);
  const place = PLACES[placeOf(e)];
  // Most specific first. Each line travels with its translation, so take the pair from one layer.
  const layers = [series?.story, org?.story, place?.story];
  const why = layers.find((l) => l?.why);
  // Did you know is different on every listing: the first fact nobody else has, its own before general Dearborn ones.
  // City notices don't take one.
  const facts = kind === 'notice' ? [] : [...layers.flatMap((l) => (l?.fact ? [{ fact: l.fact, fact_ar: l.fact_ar }, ...(l.more ?? [])] : [])), ...DEARBORN_FACTS];
  const fact = facts.find((f) => !usedFacts.has(f.fact));
  if (fact) usedFacts.add(fact.fact);
  else if (kind !== 'notice') console.warn(`  out of Did You Know facts: ${e.title}`);
  return {
    story: { why: why?.why, why_ar: why?.why_ar, fact: fact?.fact, fact_ar: fact?.fact_ar },
    // Holiday days get their own photo; never an event that happens to share the name ("Veterans Day Ceremony").
    image: (e.kind === 'observance' ? HOLIDAY_IMAGES.find((h) => h.match.test(e.title))?.image : undefined) ?? series?.image ?? org?.image ?? place?.image ?? (e.category?.slug === 'entertainment' ? place?.stageImage : undefined) ?? null,
  };
}

/** Puts the catalog's facility hours on matching venues (by name or address), and clears hours no longer listed. */
async function syncFacilityHours(db: SupabaseClient) {
  const { data: venues, error } = await db.from('venues').select('id, name, address, hours');
  if (error) throw error;
  let changed = 0;
  for (const v of venues ?? []) {
    const text = `${v.name ?? ''} ${v.address ?? ''}`;
    const hours = FACILITY_HOURS.find((f) => f.match.test(text))?.hours ?? null;
    if (JSON.stringify(hours) === JSON.stringify(v.hours ?? null)) continue;
    const { error: upErr } = await db.from('venues').update({ hours }).eq('id', v.id);
    if (upErr) throw upErr;
    changed++;
  }
  if (changed) console.log(`  facility hours updated on ${changed} venue(s)`);
}

export async function enrich(db: SupabaseClient) {
  console.log('[enrich]');

  // 0. Reviewed corrections from event pages (the feed just put its own values back).
  const corrected = await applyCorrections(db);

  // Opening hours for city facilities (catalog FACILITY_HOURS), on every venue that is one of them.
  await syncFacilityHours(db);

  // 1. Organizers
  const { data: orgRows, error: orgErr } = await db
    .from('organizers')
    .upsert(
      ORGANIZERS.map((o) => ({
        slug: o.slug, name: o.name, website: o.website ?? null, instagram: o.instagram ?? null,
        facebook: o.facebook ?? null, events_url: o.events_url ?? null, updated_at: new Date().toISOString(),
      })),
      { onConflict: 'slug' },
    )
    .select('id, slug');
  if (orgErr) throw orgErr;
  const orgId = new Map(orgRows.map((o) => [o.slug, o.id as number]));

  const { data, error } = await db
    .from('events')
    .select('id, source_id, external_uid, url, description, text_flags, title, kind, starts_at, all_day, location_text, image_url, image_source, image_origin_url, organizer_id, duplicate_of, important, ticket_url, source:sources!inner(slug, name), venue:venues(name, address), category:categories(slug)')
    .gte('starts_at', new Date(Date.now() - 86_400_000).toISOString())
    .order('starts_at')
    .returns<Row[]>();
  if (error) throw error;

  // City-calendar venues are often just a street address ("15801 Michigan Avenue"); name the ones we know.
  const { data: venues, error: venueErr } = await db.from('venues').select('id, name, address, lat');
  if (venueErr) throw venueErr;
  let addressesFixed = 0;
  let pinned = 0;
  for (const v of venues) {
    const place = PLACES.find((p) => p.match.test(`${v.name} ${v.address ?? ''}`));
    if (place && /^\d/.test(v.name) && v.name !== place.name) await db.from('venues').update({ name: place.name }).eq('id', v.id);
    // One checked address per place; anywhere else, at least no Google plus code or trailing ", USA".
    const known = VENUE_ADDRESSES.find((a) => a.match.test(`${v.name} ${v.address ?? ''}`));
    const room = v.address?.match(/\b(Conference Room \w+|Council Chambers)\b/i)?.[0];
    const address = known ? [known.address, room].filter(Boolean).join(', ') : v.address?.replace(PLUS_CODE, '').replace(/,\s*USA$/i, '').trim();
    // The name the step above just gave a street-only venue stays.
    const name = known?.name ?? (place && /^\d/.test(v.name) ? place.name : v.name);
    if ((address && address !== v.address) || name !== v.name) {
      await db.from('venues').update({ address: address ?? v.address, name }).eq('id', v.id);
      addressesFixed++;
    }
    // Pins for the event page's map. Kept once found, so each place is only looked up until it succeeds.
    if (v.lat == null && address) {
      const point = await geocode(address);
      if (point) {
        await db.from('venues').update(point).eq('id', v.id);
        pinned++;
      }
    }
  }
  if (pinned) console.log(`  map pins added to ${pinned} venue(s)`);
  if (addressesFixed) console.log(`  addresses cleaned on ${addressesFixed} venue(s)`);

  // 2. Duplicates (and moving anyone's saves over to the listing we keep)
  const { dupOf, notes: dupNotes } = findDuplicates(data);
  for (const n of dupNotes) console.log(`  ${n}`);
  // A band's ticket link goes to the listing that's shown (the venue's feed rarely has one).
  const byId = new Map(data.map((e) => [e.id, e]));
  for (const [id, target] of dupOf) {
    const from = byId.get(id)!;
    const to = byId.get(target)!;
    if (from.ticket_url && !to.ticket_url) {
      await db.from('events').update({ ticket_url: from.ticket_url }).eq('id', to.id);
      to.ticket_url = from.ticket_url;
    }
  }
  let hidden = 0;
  for (const e of data) {
    const target = dupOf.get(e.id) ?? null;
    if (target === e.duplicate_of) continue;
    await db.from('events').update({ duplicate_of: target }).eq('id', e.id);
    if (target) {
      hidden++;
      const { data: saves } = await db.from('saved_events').select('user_id, status').eq('event_id', e.id);
      if (saves?.length) {
        await db.from('saved_events').upsert(saves.map((s) => ({ ...s, event_id: target })), { onConflict: 'user_id,event_id', ignoreDuplicates: true });
        await db.from('saved_events').delete().eq('event_id', e.id);
      }
    }
  }

  // Words a reviewer OK'd per event (approved 'text' proposals).
  const { data: okd, error: okErr } = await db.from('event_corrections').select('source_id, external_uid, proposed_value').eq('field', 'text').eq('status', 'approved');
  if (okErr) throw okErr;
  const allowedFor = new Map<string, Set<string>>();
  for (const c of okd) {
    const key = `${c.source_id}|${c.external_uid}`;
    allowedFor.set(key, new Set([...(allowedFor.get(key) ?? []), ...((c.proposed_value as { words: string[] }).words ?? [])]));
  }
  const textProposals: Proposal[] = [];
  const important = importantIds(data, dupOf);

  // 3 + 4. Organizer, story, image
  const images = new Map<string, string | null>();
  const pages = new Map<string, string | null>();
  let withStory = 0;
  let withImage = 0;
  const usedFacts = new Set<string>();
  for (const e of data) {
    if (dupOf.has(e.id)) continue;
    // Where it shows: Discover (events) or only the City tab (notices, observances).
    const kind = kindOf(e.title, e.category?.slug ?? null, e.source.slug);
    if (e.source.slug === 'admin' || kind !== e.kind || important.has(e.id) !== e.important) await db.from('events').update({ kind, important: important.has(e.id) }).eq('id', e.id);
    // Added in the admin portal: written by hand, so no catalog story or text cleanup. Still never without a photo.
    if (e.source.slug === 'admin') {
      if (!e.image_url) {
        const origin = stockImage(e);
        const stored = await storeImage(db, origin, images);
        if (stored) await db.from('events').update({ image_url: stored, image_source: 'organizer', image_origin_url: origin }).eq('id', e.id);
      }
      continue;
    }
    // A series organizer (e.g. the Symphony) beats the venue whose feed listed it.
    const organizer =
      ORGANIZERS.find((o) => o.match?.test(e.title)) ??
      ORGANIZERS.find((o) => o.sources?.includes(e.source.slug)) ??
      ORGANIZERS.find((o) => e.category && o.categories?.includes(e.category.slug)) ??
      null;
    const { story, image } = storyFor(e, organizer?.slug ?? null, usedFacts, kind);

    const patch: Record<string, unknown> = {
      organizer_id: organizer ? orgId.get(organizer.slug) ?? null : null,
      why: story.why ?? null,
      why_ar: story.why_ar ?? null,
      fun_fact: story.fact ?? null,
      fun_fact_ar: story.fact_ar ?? null,
    };
    if (organizer) patch.organizer_name = organizer.name;

    // Titles: "(copy)", spacing, ALL CAPS, then verified fixes.
    let title = tidyTitle(e.title);
    for (const f of TEXT_FIXES) title = title.replace(f.match, f.replace);
    if (title !== e.title) patch.title = title;

    // Text: strip leftovers, apply verified fixes, and hold back anything with words that aren't words.
    // Sentences some sites break across lines ("…presented by" / "Howe-Peterson Funeral Home…") read as one again.
    let description = rejoinWrappedLines(tidyText(e.description, [e.venue?.name, organizer?.name, e.source.name]));
    for (const f of TEXT_FIXES) if (description) description = description.replace(f.match, f.replace);
    // The checks below read sentences, not formatting (bullets, bold).
    const plain = plainOf(description);
    const flags = suspiciousWords(plain, allowedFor.get(`${e.source_id}|${e.external_uid}`));
    if (description !== e.description) patch.description = description;
    // The line under the event on Discover: from its own description, or none (held descriptions give none).
    patch.tagline = flags.length ? null : tagline(plain, title, e.location_text);
    // "What to expect": facts the description states (registration, ages, dinner, live music…).
    patch.highlights = flags.length ? [] : highlights(plain);
    // "Tickets go on sale Nov 15 at 10 a.m." in a description (The Henry Ford's come from its pages instead).
    if (e.source.slug !== 'the-henry-ford') {
      const sale = parseOnSale(plain, new Date(e.starts_at));
      if (sale) Object.assign(patch, { presale_at: sale.presale_at?.toISOString() ?? null, on_sale_at: sale.on_sale_at?.toISOString() ?? null, sale_queue_at: sale.sale_queue_at?.toISOString() ?? null, sale_time_known: sale.sale_time_known });
    }
    patch.text_flags = flags.length ? flags : null;
    if (flags.length) {
      textProposals.push({
        source_id: e.source_id, external_uid: e.external_uid, event_id: e.id, field: 'text',
        current_value: description, proposed_value: { words: [...flags].sort() },
        evidence_url: e.url, note: `Possible typos: ${flags.join(', ')}. The description stays hidden until these are fixed (TEXT_FIXES in catalog.ts) or approved as correct.`,
      });
    }

    // City banners are already ours; otherwise use the feed's image, then the catalog's.
    // A holiday's photo comes from the catalog, so changing it there changes it here.
    // Still nothing: the photo the event's own page shares (its website or ticket page), then a stock photo.
    // A stock photo is only a stand-in, so a real one replaces it as soon as one turns up.
    const own = e.image_origin_url && !STOCK_URLS.has(e.image_origin_url) ? e.image_origin_url : null;
    let origin = e.image_source === 'city' ? null : ((kind === 'observance' && image) || (own ?? image));
    if (!origin && !(e.image_source === 'city' && e.image_url)) {
      for (const u of [e.ticket_url, e.url]) if (!origin && u) origin = await pageImage(u, pages);
      origin ??= stockImage(e);
    }
    if (origin && (e.image_source !== 'organizer' || !e.image_url || e.image_origin_url !== origin || !e.image_url.includes(BUCKET))) {
      const stored = await storeImage(db, origin, images);
      if (stored) Object.assign(patch, { image_url: stored, image_source: 'organizer', image_origin_url: origin });
    }
    if (patch.why || patch.fun_fact) withStory++;
    if (patch.image_url || (e.image_url && !dupOf.has(e.id))) withImage++;

    // Fuller details than the feed gives, checked against the event's own page.
    const override = EVENT_OVERRIDES.find((o) => o.source === e.source.slug && o.title.test(e.title));
    if (override) {
      Object.assign(patch, override.patch, { text_flags: null });
      for (const [k, v] of Object.entries(override.fill ?? {})) {
        const own = patch[k] ?? (e as Record<string, unknown>)[k];
        // A one-liner like "Ford Community & Performing Arts Center" or "Daily admission with various ticket fees" says nothing.
        if (!own || (typeof own === 'string' && own.length < 80)) patch[k] = v;
      }
    }

    const { error: upErr } = await db.from('events').update(patch).eq('id', e.id);
    if (upErr) throw upErr;
  }

  // Date TBA events have no start date, so the loop above never sees them: their photos come from TBA_IMAGES.
  const tbaPhotos = await tbaImages(db, images);

  const held = await propose(db, textProposals);
  // Portal edits and reviewed fixes win over anything above.
  await applyCorrections(db);
  console.log(`  ${corrected} reviewed corrections applied; ${textProposals.length} descriptions held for possible typos (${held} new for review)`);
  console.log(`  ${tbaPhotos} Date TBA photos updated`);
  console.log(`  ${data.length} upcoming, ${dupOf.size} merged into a venue's listing (${hidden} new), ${withStory} with a story, ${withImage} with an image`);
  for (const line of tooLong(data.filter((e) => !dupOf.has(e.id)))) console.warn(`  won't fit: ${line}`);
}

/** Gives each Date TBA event its TBA_IMAGES photo (copied into storage), unless it already has that one. */
async function tbaImages(db: SupabaseClient, cache: Map<string, string | null>): Promise<number> {
  const { data, error } = await db.from('events').select('id, key, image_url, image_origin_url').eq('date_status', 'tba').in('key', Object.keys(TBA_IMAGES));
  if (error) throw error;
  let n = 0;
  for (const e of data) {
    const origin = TBA_IMAGES[e.key as string].image;
    if (e.image_url?.includes(BUCKET) && e.image_origin_url === origin) continue;
    const stored = await storeImage(db, origin, cache);
    if (!stored) continue;
    const { error: upErr } = await db.from('events').update({ image_url: stored, image_source: 'organizer', image_origin_url: origin }).eq('id', e.id);
    if (upErr) throw upErr;
    n++;
  }
  return n;
}

// `npm run enrich`
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  enrich(db).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
