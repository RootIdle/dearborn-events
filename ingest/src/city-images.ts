/**
 * Finds each upcoming calendar event's page on dearborn.gov, links it as the event's "More info" page,
 * and copies its banner image (when it has a real one, not the default city seal) into our storage.
 *
 *   npm run images:city            # events not checked in the last 7 days
 *   npm run images:city -- --all        # re-check everything
 *   npm run images:city -- --unmatched  # retry events not yet linked to a city page
 *
 * Polite by design: one page request per second, only pages listed in the city's public sitemap,
 * and robots.txt allows /events/.
 */
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';

import { titleSimilarity } from './lib/match.js';
import { localDate } from './lib/normalize.js';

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
      const url = loc.replace(/^http:/, 'https:');
      byDate.set(date, [...(byDate.get(date) ?? []), url]);
    }
  }
  return byDate;
}

function slugTitle(url: string): string {
  return url.split('/').pop()!.replace(/-/g, ' ');
}

/** Banner path from an event page, or null when it's only the default seal. */
function bannerFrom(html: string): string | null {
  const m = html.match(/sites\/default\/files\/styles\/event_576x360\/public\/([^"'?\s]+)/);
  if (!m) return null;
  const file = decodeURIComponent(m[1]);
  if (/seal/i.test(file)) return null;
  return file;
}

async function main() {
  const all = process.argv.includes('--all');
  const unmatched = process.argv.includes('--unmatched');
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

  const now = Date.now();
  const { data: events, error } = await db
    .from('events')
    .select('id, title, starts_at, image_url, image_source, city_page_url, image_checked_at, url, source:sources!inner(slug)')
    .eq('source.slug', 'dearborn-city-calendar')
    .gte('starts_at', new Date(now - 86_400_000).toISOString())
    .lte('starts_at', new Date(now + HORIZON_DAYS * 86_400_000).toISOString())
    .order('starts_at');
  if (error) throw error;

  const due = events.filter(
    (e) =>
      e.image_source !== 'instagram' &&
      (all ||
        (unmatched && !e.city_page_url) ||
        !e.image_checked_at ||
        now - new Date(e.image_checked_at).getTime() > RECHECK_DAYS * 86_400_000),
  );
  console.log(`${due.length} of ${events.length} upcoming city events to check`);
  if (!due.length) return;

  console.log('Reading dearborn.gov sitemap…');
  const sitemap = await loadSitemap();

  // Same banner file is often reused across dates (e.g. a weekly series) — download each once.
  const stored = new Map<string, string | null>();
  let linked = 0;
  let withImage = 0;

  for (const e of due) {
    const candidates = sitemap.get(localDate(new Date(e.starts_at))) ?? [];
    const best = candidates
      .map((url) => ({ url, score: titleSimilarity(slugTitle(url), e.title) }))
      .sort((a, b) => b.score - a.score)[0];
    const pageUrl = best && best.score >= 0.75 ? best.url : null;

    let imageUrl: string | null = null;
    if (pageUrl) {
      linked++;
      const html = await (await get(pageUrl)).text();
      const file = bannerFrom(html);
      if (file) {
        if (!stored.has(file)) {
          // Prefer the original upload; fall back to the 576×360 derivative.
          let res = await get(`${SITE}/sites/default/files/${encodeURI(file)}`);
          if (!res.ok) res = await get(`${SITE}/sites/default/files/styles/event_576x360/public/${encodeURI(file)}`);
          if (res.ok) {
            const type = res.headers.get('content-type') ?? 'image/jpeg';
            const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
            const path = `city/${createHash('md5').update(file).digest('hex')}.${ext}`;
            const { error: upErr } = await db.storage
              .from('event-images')
              .upload(path, Buffer.from(await res.arrayBuffer()), { contentType: type, upsert: true });
            stored.set(file, upErr ? null : db.storage.from('event-images').getPublicUrl(path).data.publicUrl);
          } else {
            stored.set(file, null);
          }
        }
        imageUrl = stored.get(file) ?? null;
      }
    }

    const patch: Record<string, unknown> = { image_checked_at: new Date().toISOString(), city_page_url: pageUrl };
    if (pageUrl && !e.url) patch.url = pageUrl;
    if (imageUrl) {
      patch.image_url = imageUrl;
      patch.image_source = 'city';
      withImage++;
    }
    await db.from('events').update(patch).eq('id', e.id);
    if (imageUrl) console.log(`  ✓ ${localDate(new Date(e.starts_at))} ${e.title}`);
  }

  console.log(`Done: ${linked} matched to a city page, ${withImage} got a banner image.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
