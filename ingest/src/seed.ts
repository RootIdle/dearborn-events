/**
 * Loads the version 2 seed files (docs/v2-spec/data/seed) as an import job, the same way a console file import works:
 * organizations, venues, then events. Every event goes through the duplicate check (app/src/shared/dedupe.ts):
 * a match with an event another source already lists is skipped and recorded on the job; the rest are saved with
 * the seed's review status (the magazine waits for review; the City's yearly events are published as Date TBA).
 * Past dates are dropped and counted in the job summary. Safe to re-run: rows are matched by their key.
 *
 *   npm run seed            # write to the database in .env
 *   npm run seed -- --dry   # print what would happen
 */
import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { findDuplicate, findPossibleDuplicate, type Candidate } from '../../app/src/shared/dedupe.ts';
import { expandRecurrence, type Recurrence } from '../../app/src/shared/recurrence.ts';
import { kindOf } from './catalog.js';
import { detroitWallTimeToUtc, localDate, normalizeText } from './lib/normalize.js';

const DRY = process.argv.includes('--dry');
const SEED = new URL('../../docs/v2-spec/data/seed/', import.meta.url);
const read = <T>(f: string): T => JSON.parse(readFileSync(new URL(f, SEED), 'utf8'));

type L = { en: string; ar: string | null };
type SeedOrg = { key: string; name: L; phone: string | null; website: string | null; verified: boolean };
type SeedVenue = { key: string; parent?: string; name: L; address: string | null; city: string | null; off_map?: boolean; needs?: string[] };
type SeedOccurrence = { start_local: string; end_local: string | null; time_known: boolean };
type SeedEvent = {
  key: string;
  title: L;
  category: string;
  description?: L;
  venue_key: string | null;
  organization_key: string | null;
  price_text?: L;
  ticket_url?: string | null;
  phone?: string | null;
  registration_text?: L;
  collections: string[];
  date_status: 'confirmed' | 'tba';
  needs?: string[];
  status: 'pending_review' | 'published';
  recurrence?: Recurrence | null;
  occurrences: SeedOccurrence[];
  typical_season?: string;
  last_known?: string;
  notes?: string;
  source_url?: string;
};

/** The seed's categories, mapped onto the app's. */
const CATEGORY: Record<string, string> = {
  family: 'family',
  sports: 'sports-rec',
  arts: 'arts-culture',
  community: 'community',
  food: 'festivals',
  'faith-culture': 'faith-culture',
};

/** Listings saved by the old hand-typed magazine list under another name: kept (with their saves) and renamed. */
const LEGACY_TITLES: Record<string, string> = {
  'santa under stars at mi bright lights': 'santa-under-the-stars',
  'dearborn specials swim night': 'swim-nights-dearborn-specials',
  'dearborn specials gym night': 'gym-nights-dearborn-specials',
};

const SOURCES = [
  { file: 'events.magazine.json', slug: 'dearborn-magazine', name: 'Discover Dearborn (City of Dearborn magazine)', title: 'Discover Dearborn magazine, Fall 2026 to Winter 2027' },
  { file: 'events.city-recurring.json', slug: 'city-recurring', name: 'City of Dearborn yearly events (dates to be confirmed)', title: 'City of Dearborn yearly events' },
];

function toUtc(local: string): Date {
  const [d, t = '00:00'] = local.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = t.split(':').map(Number);
  return detroitWallTimeToUtc(y, m, day, hh, mm);
}

type Dated = { starts_at: string; ends_at: string | null; all_day: boolean; status: 'scheduled' };

/** Every date of a seed event (recurrence expanded), as stored in events.sessions. */
function datesOf(e: SeedEvent): Dated[] {
  const occ: SeedOccurrence[] = e.recurrence
    ? expandRecurrence(e.recurrence).map((o) => ({ ...o, time_known: true }))
    : e.occurrences;
  return occ.map((o) => {
    if (!o.time_known) {
      const day = toUtc(o.start_local.slice(0, 10));
      const next = new Date(day.getTime() + 36 * 3_600_000);
      return { starts_at: day.toISOString(), ends_at: toUtc(localDate(next)).toISOString(), all_day: true, status: 'scheduled' };
    }
    return { starts_at: toUtc(o.start_local).toISOString(), ends_at: o.end_local ? toUtc(o.end_local).toISOString() : null, all_day: false, status: 'scheduled' };
  });
}

const cleanAr = (en: string | null | undefined, ar: string | null | undefined) => (ar && ar !== en ? ar : null);

async function upsertKeyed(db: SupabaseClient, table: 'organizers' | 'venues', keyCol: 'slug' | 'key', rows: Record<string, unknown>[]) {
  const ids = new Map<string, number>();
  for (const r of rows) {
    const key = r[keyCol] as string;
    const { data: found, error: findErr } = await db.from(table).select('id').eq(keyCol, key).maybeSingle();
    if (findErr) throw findErr;
    const { data, error } = found
      ? await db.from(table).update(r).eq('id', found.id).select('id').single()
      : await db.from(table).insert(r).select('id').single();
    if (error) throw new Error(`${table} ${key}: ${error.message}`);
    ids.set(key, data.id);
  }
  return ids;
}

async function main() {
  const orgs = read<SeedOrg[]>('organizations.json');
  const venues = read<SeedVenue[]>('venues.json');
  const now = new Date();

  if (DRY) {
    for (const s of SOURCES) {
      for (const e of read<SeedEvent[]>(s.file)) {
        const dates = datesOf(e).filter((d) => new Date(d.ends_at ?? d.starts_at) > now);
        console.log(`${s.slug.padEnd(18)} ${e.key.padEnd(40)} ${e.date_status} ${dates.length} dates ${e.status}`);
      }
    }
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(url, key, { auth: { persistSession: false } });

  const orgId = await upsertKeyed(db, 'organizers', 'slug', orgs.map((o) => ({
    slug: o.key, name: o.name.en, name_ar: cleanAr(o.name.en, o.name.ar), phone: o.phone, website: o.website,
    verified: o.verified, verified_at: o.verified ? now.toISOString() : null,
  })));
  // Parents first, so rooms can point at their building.
  const ordered = [...venues].sort((a, b) => Number(!!a.parent) - Number(!!b.parent));
  const venueId = new Map<string, number>();
  for (const v of ordered) {
    const address = v.address ?? null;
    const ids = await upsertKeyed(db, 'venues', 'key', [{
      key: v.key, name: v.name.en, name_ar: cleanAr(v.name.en, v.name.ar), address, city: v.city,
      off_map: v.off_map ?? false, needs: v.needs ?? [], parent_id: v.parent ? venueId.get(v.parent) ?? null : null,
      // The importer matches venues by address text; seed venues are found by key instead.
      match_key: `seed:${v.key}`,
    }]);
    venueId.set(v.key, ids.get(v.key)!);
  }
  const venueByKey = new Map(venues.map((v) => [v.key, v]));

  const { data: cats, error: catErr } = await db.from('categories').select('id, slug');
  if (catErr) throw catErr;
  const categoryId = new Map(cats.map((c) => [c.slug, c.id]));

  for (const s of SOURCES) {
    const { data: src, error: srcErr } = await db.from('sources')
      .upsert({ slug: s.slug, name: s.name, kind: 'manual', url: 'https://dearborn.gov', active: true }, { onConflict: 'slug' })
      .select('id').single();
    if (srcErr) throw srcErr;
    const events = read<SeedEvent[]>(s.file);

    // Rows this source saved before (by key, or by title for listings added before keys existed).
    const { data: own, error: ownErr } = await db.from('events').select('id, key, title, external_uid').eq('source_id', src.id);
    if (ownErr) throw ownErr;

    // Everything other sources list from today on, with each of its dates, for the duplicate check.
    const { data: others, error: othersErr } = await db.from('events')
      .select('id, title, starts_at, sessions, venue:venues(lat, lng)')
      .neq('source_id', src.id).is('duplicate_of', null).eq('review_status', 'published').gte('starts_at', localDate(now));
    if (othersErr) throw othersErr;
    const existing: (Candidate & { id: string })[] = others.flatMap((o) => {
      const starts = [o.starts_at, ...((o.sessions as { starts_at: string }[] | null) ?? []).map((x) => x.starts_at)];
      const venue = o.venue as unknown as { lat: number | null; lng: number | null } | null;
      return [...new Set(starts)].map((st) => ({ id: o.id, title: o.title, start_date: localDate(new Date(st)), lat: venue?.lat, lng: venue?.lng }));
    });

    // One job per seed file; re-running replaces its rows.
    const { data: prior } = await db.from('import_jobs').select('id').eq('title', s.title).eq('kind', 'seed');
    if (prior?.length) await db.from('import_jobs').delete().in('id', prior.map((p) => p.id));
    const { data: job, error: jobErr } = await db.from('import_jobs')
      .insert({ source_id: src.id, kind: 'seed', title: s.title, status: 'parsing' }).select('id').single();
    if (jobErr) throw jobErr;

    const summary = { rows: events.length, saved: 0, updated: 0, duplicates: 0, past: 0, past_dates: [] as string[] };
    let rowNo = 0;
    for (const e of events) {
      rowNo++;
      const all = datesOf(e);
      const upcoming = all.filter((d) => new Date(d.ends_at ?? d.starts_at) > now);
      const pastDates = all.filter((d) => !upcoming.includes(d)).map((d) => localDate(new Date(d.starts_at)));
      summary.past_dates.push(...pastDates.map((d) => `${e.key} ${d}`));
      const row = { job_id: job.id, row_no: rowNo, raw: e, needs: e.needs ?? [], confidence: 1 };

      if (e.date_status === 'confirmed' && upcoming.length === 0) {
        summary.past++;
        await db.from('import_rows').insert({ ...row, include: false, skip_reason: 'past' });
        continue;
      }

      const mine = own.find((o) => o.key === e.key || normalizeText(o.title) === normalizeText(e.title.en) || LEGACY_TITLES[normalizeText(o.title)] === e.key);
      const venue = e.venue_key ? venueByKey.get(e.venue_key) : null;
      if (!mine) {
        const dup = upcoming
          .map((d) => findDuplicate({ title: e.title.en, start_date: localDate(new Date(d.starts_at)) }, existing))
          .find(Boolean);
        if (dup) {
          summary.duplicates++;
          await db.from('import_rows').insert({ ...row, include: false, duplicate_of: dup.id, skip_reason: 'duplicate' });
          continue;
        }
      }

      // Close enough that a reviewer should compare them (flagged in the queue, not skipped).
      const maybe = upcoming
        .map((d) => findPossibleDuplicate({ title: e.title.en, start_date: localDate(new Date(d.starts_at)) }, existing))
        .find(Boolean);

      const category = categoryId.get(CATEGORY[e.category] ?? 'community') ?? categoryId.get('community');
      const categorySlug = cats.find((c) => c.id === category)?.slug ?? 'community';
      const first = upcoming[0];
      const content = {
        key: e.key,
        title: e.title.en,
        title_ar: cleanAr(e.title.en, e.title.ar),
        description: e.description?.en ?? null,
        description_ar: e.description?.ar ?? null,
        starts_at: first?.starts_at ?? null,
        ends_at: first?.ends_at ?? null,
        all_day: first?.all_day ?? true,
        sessions: upcoming.length > 1 ? upcoming : null,
        date_status: e.date_status,
        needs: e.needs ?? [],
        collections: e.collections ?? [],
        location_text: venue ? [venue.name.en, venue.address].filter(Boolean).join(', ') : null,
        venue_id: e.venue_key ? venueId.get(e.venue_key) ?? null : null,
        organizer_id: e.organization_key ? orgId.get(e.organization_key) ?? null : null,
        category_id: category,
        kind: kindOf(e.title.en, categorySlug, s.slug),
        price_text: e.price_text?.en ?? null,
        price_text_ar: e.price_text?.ar ?? null,
        ticket_url: e.ticket_url?.startsWith('https://') ? e.ticket_url : null,
        phone: e.phone ?? null,
        registration_text: e.registration_text?.en ?? null,
        registration_text_ar: e.registration_text?.ar ?? null,
        url: e.source_url ?? null,
        typical_season: e.typical_season ?? null,
        last_known: e.last_known ?? null,
        source_note: e.notes ?? null,
        status: 'scheduled',
        removed_at: null,
        seen_at: now.toISOString(),
        updated_at: now.toISOString(),
      };

      // An event saved before keeps its review decision; the seed only refreshes the details.
      const { data: saved, error } = mine
        ? await db.from('events').update({ ...content, external_uid: e.key, ...(maybe ? { possible_duplicate_of: maybe.id } : {}) }).eq('id', mine.id).select('id').single()
        : await db.from('events').insert({
            ...content, source_id: src.id, external_uid: e.key, dedupe_hash: `seed:${e.key}`, review_status: e.status,
            possible_duplicate_of: maybe?.id ?? null,
          }).select('id').single();
      if (error) throw new Error(`${e.key}: ${error.message}`);
      if (mine) summary.updated++;
      else summary.saved++;
      await db.from('import_rows').insert({ ...row, parsed: content, published_event_id: saved.id, duplicate_of: maybe?.id ?? null });
    }

    await db.from('import_jobs').update({ status: 'ready', summary }).eq('id', job.id);
    console.log(`[${s.slug}] ${JSON.stringify({ ...summary, past_dates: summary.past_dates.length })}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
