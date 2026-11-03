/**
 * Keeps sold-out status current for events that sell tickets, straight from the venues' own ticketing:
 *   Ford Community & Performing Arts Center  its Glitnir box office lists every show with a "Buy Tickets"
 *                                            button; also gives each show's own ticket page
 *   The Henry Ford                           its event search marks sold-out events in the pricing
 * Two requests in all, so it can run every couple of hours (npm run check:tickets), and it runs after each import.
 *
 * Only what the ticketing says counts: a show is marked sold out when its box office says so, and back on
 * sale when tickets reappear. A show the box office doesn't list at all is left as it was, never guessed.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { pathToFileURL } from 'node:url';

import { applyCorrections } from './lib/corrections.js';

import { decodeEntities } from './sources/tribe.js';
import { henryFordId, henryFordListing } from './sources/thf.js';
import { detroitWallTimeToUtc } from './lib/normalize.js';

const UA = 'ExploreDearborn/0.1 (+https://exploredearborn.com; hello@exploredearborn.com)';
const BOX_OFFICE = 'https://fp1.glitnirticketing.com/fpticket/web/ev_list.php';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SAME_TIME_MS = 20 * 60_000;

type Show = { starts_at: Date; soldOut: boolean; ticketUrl: string | null };
type Row = { id: string; title: string; starts_at: string; sold_out: boolean; ticket_url: string | null; external_uid: string };

const text = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Every show on the theater's box office page: date, time, and whether it can still be bought. */
export function parseBoxOffice(html: string, now = new Date()): Show[] {
  const shows: Show[] = [];
  const blocks = html.split('class="datebox"').slice(1);
  for (const b of blocks) {
    const month = MONTHS.indexOf(text(b.match(/class="month">([\s\S]*?)<\/div>/)?.[1] ?? '').slice(0, 3).toLowerCase()) + 1;
    const day = Number(text(b.match(/class="day">([\s\S]*?)<\/div>/)?.[1] ?? ''));
    const year = Number(b.match(/(\d{4}) Shows/)?.[1]);
    // The show time follows "2026 Shows"; a description can mention other times ("doors at 6:30").
    const time = text(b.slice(b.search(/\d{4} Shows/))).match(/(\d{1,2}):(\d{2})\s*([AP])M/i);
    if (!month || !day || !year || !time) continue;
    const hour = (Number(time[1]) % 12) + (time[3].toUpperCase() === 'P' ? 12 : 0);
    const buy = b.match(/<a href="([^"]*stadiumg\.php[^"]*)"[^>]*>\s*<div class="tickets">\s*Buy Tickets/i);
    const soldOut = !buy && /sold\s*out/i.test(text(b));
    // Neither a Buy button nor "sold out" (e.g. sales not open yet): no verdict for this show.
    if (!buy && !soldOut) continue;
    shows.push({
      starts_at: detroitWallTimeToUtc(year, month, day, hour, Number(time[2])),
      soldOut,
      ticketUrl: buy ? decodeEntities(buy[1]) : null,
    });
  }
  return shows.filter((s) => s.starts_at.getTime() > now.getTime() - 86_400_000);
}

async function rowsOf(db: SupabaseClient, source: string): Promise<Row[]> {
  const { data, error } = await db
    .from('events')
    .select('id, title, starts_at, sold_out, ticket_url, external_uid, source:sources!inner(slug)')
    .eq('source.slug', source)
    .gte('starts_at', new Date(Date.now() - 86_400_000).toISOString())
    .returns<Row[]>();
  if (error) throw error;
  return data;
}

export async function checkTickets(db: SupabaseClient) {
  console.log('[tickets]');
  const checkedAt = new Date().toISOString();
  const changes: string[] = [];
  const update = async (r: Row, patch: Partial<Row>) => {
    if (patch.sold_out !== undefined && patch.sold_out !== r.sold_out) changes.push(`${patch.sold_out ? 'SOLD OUT' : 'back on sale'}: ${r.title} ${r.starts_at}`);
    const { error } = await db.from('events').update({ ...patch, sold_out_checked_at: checkedAt }).eq('id', r.id);
    if (error) throw error;
  };

  // Theater: match each show by its start time.
  try {
    const res = await fetch(BOX_OFFICE, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`box office ${res.status}`);
    const shows = parseBoxOffice(await res.text());
    const rows = await rowsOf(db, 'ford-center-theater');
    let matched = 0;
    for (const r of rows) {
      const show = shows.find((s) => Math.abs(s.starts_at.getTime() - new Date(r.starts_at).getTime()) <= SAME_TIME_MS);
      if (!show) continue;
      matched++;
      await update(r, { sold_out: show.soldOut, ...(show.ticketUrl ? { ticket_url: show.ticketUrl } : {}) });
    }
    console.log(`  theater: ${shows.length} shows on the box office, ${matched} of ${rows.length} listings checked`);
  } catch (err) {
    console.error('  theater check FAILED:', err);
    process.exitCode = 1;
  }

  // The Henry Ford: sold out is per event (every date of it).
  try {
    const items = await henryFordListing();
    const rows = await rowsOf(db, 'the-henry-ford');
    let matched = 0;
    for (const r of rows) {
      const item = items.find((i) => r.external_uid.startsWith(`thf:${henryFordId(i)}:`));
      if (!item) continue;
      matched++;
      await update(r, { sold_out: item.soldOut });
    }
    console.log(`  The Henry Ford: ${matched} of ${rows.length} listings checked`);
  } catch (err) {
    console.error('  The Henry Ford check FAILED:', err);
    process.exitCode = 1;
  }

  for (const c of changes) console.log(`  ${c}`);
  console.log(`  ${changes.length} changes`);
  // Portal edits always win (a ticket link set by hand stays).
  await applyCorrections(db);
}

// `npm run check:tickets`
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  checkTickets(db).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
