/**
 * Reads recent posts from watched Instagram business/creator accounts (Meta Business Discovery API),
 * has Claude decide which ones announce events, and queues those as drafts for review.
 *
 *   npm run ingest:instagram                           # all active accounts
 *   npm run ingest:instagram -- --test "caption text"  # try extraction on a caption, no Instagram needed
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { applyCorrections } from './lib/corrections.js';
import { extractEvent } from './lib/extract-event.js';
import { findCalendarMatches } from './lib/match.js';
import { dedupeHash } from './lib/normalize.js';

const GRAPH = `https://graph.facebook.com/${process.env.IG_GRAPH_VERSION ?? 'v25.0'}`;
const POSTS_PER_ACCOUNT = 12;
const MAX_POST_AGE_DAYS = 45;

type IgMedia = {
  id: string;
  caption?: string;
  media_type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
  children?: { data: { media_type: string; media_url?: string }[] };
};

async function fetchRecentMedia(username: string): Promise<IgMedia[]> {
  const igUserId = process.env.IG_USER_ID;
  const token = process.env.IG_ACCESS_TOKEN;
  if (!igUserId || !token) throw new Error('Set IG_USER_ID and IG_ACCESS_TOKEN (see README → Instagram setup)');

  const fields =
    `business_discovery.username(${username}){username,name,` +
    `media.limit(${POSTS_PER_ACCOUNT}){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url}}}`;
  const url = `${GRAPH}/${igUserId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url);
  const body = (await res.json()) as { business_discovery?: { media?: { data: IgMedia[] } }; error?: { message: string } };
  if (!res.ok || body.error) throw new Error(body.error?.message ?? `Graph API ${res.status}`);
  return body.business_discovery?.media?.data ?? [];
}

/** Best still image for a post: the photo, the first photo of a carousel, or a video's cover. */
function imageUrlFor(m: IgMedia): string | null {
  if (m.media_type === 'IMAGE') return m.media_url ?? null;
  if (m.media_type === 'CAROUSEL_ALBUM') {
    return m.children?.data.find((c) => c.media_type === 'IMAGE')?.media_url ?? m.media_url ?? null;
  }
  return m.thumbnail_url ?? null;
}

async function download(url: string): Promise<{ bytes: Buffer; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? 'image/jpeg';
    const mediaType = type.includes('png') ? 'image/png' : type.includes('webp') ? 'image/webp' : 'image/jpeg';
    return { bytes: Buffer.from(await res.arrayBuffer()), mediaType };
  } catch {
    return null;
  }
}

/** Instagram CDN links expire, so keep our own copy of event flyers. */
async function storeImage(db: SupabaseClient, mediaId: string, img: { bytes: Buffer; mediaType: string }): Promise<string | null> {
  const ext = img.mediaType.split('/')[1].replace('jpeg', 'jpg');
  const path = `instagram/${mediaId}.${ext}`;
  const { error } = await db.storage.from('event-images').upload(path, img.bytes, { contentType: img.mediaType, upsert: true });
  if (error) {
    console.warn(`    image upload failed: ${error.message}`);
    return null;
  }
  return db.storage.from('event-images').getPublicUrl(path).data.publicUrl;
}

async function runTest(caption: string) {
  const result = await extractEvent({ account: 'test_account', defaultVenue: null, caption, postedAt: new Date().toISOString() });
  console.log(JSON.stringify(result, null, 2));
}

async function main() {
  const testIdx = process.argv.indexOf('--test');
  if (testIdx !== -1) return runTest(process.argv[testIdx + 1] ?? '');

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { data: accounts, error } = await db.from('instagram_accounts').select('id, username, default_venue').eq('active', true);
  if (error) throw error;
  if (!accounts.length) {
    console.log('No Instagram accounts to watch yet. Add rows to the instagram_accounts table.');
    return;
  }

  const cutoff = Date.now() - MAX_POST_AGE_DAYS * 86_400_000;
  for (const acct of accounts) {
    console.log(`[@${acct.username}]`);
    try {
      const media = (await fetchRecentMedia(acct.username)).filter((m) => new Date(m.timestamp).getTime() >= cutoff);
      const { data: seen } = await db.from('event_candidates').select('media_id').in('media_id', media.map((m) => m.id));
      const seenIds = new Set((seen ?? []).map((s) => s.media_id));
      const fresh = media.filter((m) => !seenIds.has(m.id));
      let queued = 0;

      for (const m of fresh) {
        const imgUrl = imageUrlFor(m);
        const img = imgUrl ? await download(imgUrl) : null;
        const x = await extractEvent({
          account: acct.username,
          defaultVenue: acct.default_venue,
          caption: m.caption ?? null,
          postedAt: m.timestamp,
          image: img ? { data: img.bytes.toString('base64'), mediaType: img.mediaType } : null,
        });

        const base = { account_id: acct.id, media_id: m.id, permalink: m.permalink, caption: m.caption ?? null, posted_at: m.timestamp };
        const upcoming = x?.starts_at && new Date(x.ends_at ?? x.starts_at).getTime() > Date.now();

        if (!x || !x.is_event || !upcoming || !x.in_dearborn_area || !x.title) {
          const note = !x ? 'extraction failed' : !x.is_event ? x.reason : !upcoming ? 'date already passed' : !x.in_dearborn_area ? 'outside Dearborn area' : 'no title';
          await db.from('event_candidates').insert({ ...base, extracted: x, status: 'not_event', review_note: note });
          continue;
        }

        // The post announces something already on the city calendar: give those events its flyer.
        const matches = await findCalendarMatches(db, { title: x.title, starts_at: x.starts_at!, ends_at: x.ends_at });
        if (matches.length) {
          const needImage = matches.filter((e) => !e.image_url);
          const stored = img && needImage.length ? await storeImage(db, m.id, img) : null;
          if (stored) {
            await db
              .from('events')
              .update({ image_url: stored, image_source: 'instagram', image_post_url: m.permalink })
              .in('id', needImage.map((e) => e.id));
          }
          await db.from('event_candidates').insert({
            ...base,
            image_url: stored,
            extracted: x,
            status: 'not_event',
            review_note: stored ? `matched calendar event; image added to ${needImage.length}` : 'matched calendar event',
            event_id: matches[0].id,
          });
          if (stored) console.log(`    image → ${matches[0].title} (${needImage.length} dates)`);
          continue;
        }

        const location = x.location ?? acct.default_venue;
        const hash = dedupeHash(x.title, new Date(x.starts_at!), location);
        const { data: dupe } = await db.from('events').select('id').eq('dedupe_hash', hash).maybeSingle();
        if (dupe) {
          await db.from('event_candidates').insert({ ...base, extracted: x, status: 'not_event', review_note: 'already listed', event_id: dupe.id });
          continue;
        }

        const image_url = img ? await storeImage(db, m.id, img) : null;
        const { error: insErr } = await db.from('event_candidates').insert({
          ...base,
          image_url,
          extracted: { ...x, location, dedupe_hash: hash },
          status: 'pending',
        });
        if (insErr) throw insErr;
        queued++;
        console.log(`    queued: ${x.title} (${x.starts_at}, ${x.confidence} confidence)`);
      }

      console.log(`  ${media.length} recent posts, ${fresh.length} new, ${queued} queued for review`);
      await db.from('instagram_accounts').update({ last_checked_at: new Date().toISOString(), last_status: 'ok' }).eq('id', acct.id);
    } catch (err) {
      console.error('  FAILED:', err instanceof Error ? err.message : err);
      await db.from('instagram_accounts').update({ last_checked_at: new Date().toISOString(), last_status: `error: ${String(err).slice(0, 300)}` }).eq('id', acct.id);
      process.exitCode = 1;
    }
  }
  // Portal edits always win (a photo chosen by hand stays).
  await applyCorrections(db);
  console.log('\nReview drafts with: npm run review');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
