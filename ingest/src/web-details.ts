/**
 * Reads each upcoming event's own website (the event's page, else its organizer's site) and adds what the
 * listing is missing: the website, ticket link and price when our columns are empty, plus opening hours, a
 * companion app (e.g. MI Bright Lights' Tune2 app that plays the show's music) and a few good-to-know lines.
 *
 * Only what the page states about this event is kept. Links must appear on the page itself (https only; app
 * links only from the App Store or Google Play), so nothing is made up. Feed data is never overwritten.
 * A page is read at most once a day and only sent to Claude when it (or the event) changed.
 *
 *   npm run details
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

import { applyCorrections } from './lib/corrections.js';
import { localDate } from './lib/normalize.js';

const UA = 'ExploreDearborn/0.1 (+https://exploredearborn.com; hello@exploredearborn.com)';
/** Claude reads at most this many pages a run (the rest wait for the next run). */
const MAX_PER_RUN = 60;
const RECHECK_MS = 20 * 3_600_000;
const MAX_TEXT = 20_000;
const MAX_LINKS = 150;
const APP_HOSTS = { ios: 'apps.apple.com', android: 'play.google.com' } as const;

const Details = z.object({
  relevant: z.boolean().describe('True only if the page is about this event (or the venue/series it belongs to) and adds facts that apply to it.'),
  website_url: z.string().nullable().describe("The page's link for this specific event, else the organizer's home page. Copied exactly from the links list."),
  ticket_url: z.string().nullable().describe('Where to buy tickets or register for this event, copied exactly from the links list. Null if none.'),
  price_text: z.string().nullable().describe('Price as the page states it, short, e.g. "$25 per vehicle", "Free", "$10–15". Null if not stated.'),
  hours: z.string().nullable().describe('Opening hours or show times as stated, short, e.g. "Open 6–10 PM daily, Nov 13 – Dec 30". Null if not stated.'),
  hours_ar: z.string().nullable(),
  app: z
    .object({
      name: z.string().describe('The app name as the page gives it.'),
      note: z.string().describe('One short line on what the app is for here, with any code the page gives, e.g. "Plays the show\'s music on your phone. Code: MIBL".'),
      note_ar: z.string(),
      ios_url: z.string().nullable().describe('App Store link copied exactly from the links list.'),
      android_url: z.string().nullable().describe('Google Play link copied exactly from the links list.'),
    })
    .nullable()
    .describe('Only if the page tells visitors to download an app for this event.'),
  tips: z
    .array(z.object({ text: z.string(), text_ar: z.string() }))
    .describe('Up to 4 useful facts a visitor should know that our listing lacks (special nights, what is included, pets, parking, what to bring). Each under 90 characters.'),
});
type Details = z.infer<typeof Details>;

const SYSTEM = `You read an event's official website for a local events app in Dearborn, Michigan, and pull out what a visitor would want that the app's listing doesn't already say.

Rules:
- Only state what the page says. Never guess, round, or add anything. Use null or leave lists empty when the page doesn't say.
- Only include facts that apply to THIS event. Organizer sites often cover several events; ignore the others.
- Links must be copied exactly from the provided links list. Never build or edit a URL.
- Keep everything short and plain, the way a friend would say it. Times like "6–10 PM".
- Give each English line in natural Modern Standard Arabic too: keep names of venues, businesses and apps as written, Western digits, URLs and codes unchanged.
- Skip what the listing already says (title, date, place, the description's content).`;

type Row = {
  id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  location_text: string | null;
  url: string | null;
  ticket_url: string | null;
  price_text: string | null;
  details_checked_at: string | null;
  details_page_hash: string | null;
  organizer: { name: string; website: string | null } | null;
};

type Page = { url: string; text: string; links: { href: string; text: string }[] };

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));

/** The page's readable text and its links (absolute, https only). Null if it can't be read as HTML. */
export async function readPage(url: string): Promise<Page | null> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(15_000) });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('text/html')) return null;
    const html = (await res.text()).slice(0, 2_000_000);
    const base = res.url || url;

    const links = new Map<string, string>();
    for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      let href: URL;
      try {
        href = new URL(decode(m[1]), base);
      } catch {
        continue;
      }
      if (href.protocol !== 'https:') continue;
      href.hash = '';
      const text = decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!links.has(href.href) || (text && !links.get(href.href))) links.set(href.href, text);
    }

    const text = decode(
      html
        .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, ' '),
    )
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length > 1)
      .join('\n')
      .slice(0, MAX_TEXT);

    return { url: base, text, links: [...links].slice(0, MAX_LINKS).map(([href, t]) => ({ href, text: t })) };
  } catch {
    return null;
  }
}

/** A URL Claude returned, kept only if it's on the page (or is the page) and https; app links only from the stores. */
function linkFrom(page: Page, url: string | null | undefined, host?: string): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  u.hash = '';
  if (u.protocol !== 'https:') return null;
  if (host && u.hostname !== host) return null;
  return u.href === new URL(page.url).href || page.links.some((l) => l.href === u.href) ? u.href : null;
}

const CITY_EVENTS = 'https://dearborn.gov/explore/events';
// Words that don't tell one city event from another.
const FILLER = /\b(dearborn|city of|mayor'?s|the|annual|community|\d{4})\b/gi;
const words = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(FILLER, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * The city's signature event pages, read from its Events page each run so new ones are picked up: each with a
 * test for listings of that event ("Dearborn Wanderlights at PPW" → the Wanderlights page).
 */
export async function cityEventPages(): Promise<{ url: string; match: (title: string) => boolean }[]> {
  const page = await readPage(CITY_EVENTS);
  if (!page) return [];
  const seen = new Set<string>();
  return page.links
    .filter((l) => /^https:\/\/dearborn\.gov\/explore\/events\/[a-z0-9-]+\/?$/i.test(l.href) && l.text)
    .filter((l) => !seen.has(l.href.toLowerCase()) && seen.add(l.href.toLowerCase()))
    .map((l) => {
      const name = words(l.text.replace(/\blearn more\b/i, ''));
      return { url: l.href, match: (title: string) => name.length >= 4 && ` ${words(title)} `.includes(` ${name} `) };
    });
}

let client: Anthropic | null = null;

async function readDetails(e: Row, page: Page): Promise<Details | null> {
  client ??= new Anthropic();
  const listing = [
    `Title: ${e.title}`,
    `When: ${localDate(new Date(e.starts_at))}${e.ends_at ? ` to ${localDate(new Date(e.ends_at))}` : ''}`,
    e.location_text ? `Where: ${e.location_text}` : null,
    e.organizer ? `Organizer: ${e.organizer.name}` : null,
    e.price_text ? `Price: ${e.price_text}` : null,
    e.description ? `Description: ${e.description}` : null,
  ].filter(Boolean).join('\n');
  const links = page.links.map((l) => `${l.href}${l.text ? `  (${l.text})` : ''}`).join('\n');

  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 4096,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(Details) },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Our listing:\n${listing}\n\nThe page (${page.url}):\n${page.text}\n\nLinks on the page:\n${links || '(none)'}`,
      },
    ],
  });
  if (response.stop_reason === 'refusal') return null;
  return response.parsed_output ?? null;
}

export async function webDetails(db: SupabaseClient) {
  const { data, error } = await db
    .from('events')
    .select(
      'id, title, description, starts_at, ends_at, location_text, url, ticket_url, price_text, details_checked_at, details_page_hash, organizer:organizers(name, website)',
    )
    .or(`ends_at.gte.${new Date().toISOString()},starts_at.gte.${new Date(Date.now() - 86_400_000).toISOString()}`)
    .neq('status', 'cancelled')
    .eq('hidden', false)
    .is('duplicate_of', null)
    .order('starts_at')
    .limit(2000)
    .returns<Row[]>();
  if (error) throw error;

  // The city's signature events (Wanderlights, the Haunted Trail, the Memorial Day parade…) each have a page
  // under dearborn.gov/explore/events; its calendar listings of them don't link there, so match by name.
  const signature = await cityEventPages();
  const pageFor = (e: Row) => e.url ?? signature.find((s) => s.match(e.title))?.url ?? e.organizer?.website ?? null;

  const due = data.filter((e) => pageFor(e) && (!e.details_checked_at || Date.now() - Date.parse(e.details_checked_at) > RECHECK_MS));
  console.log(`[web details] ${due.length} of ${data.length} upcoming events due for a look at their website`);

  const pages = new Map<string, Page | null>();
  let asked = 0;
  let added = 0;
  for (const e of due) {
    const url = pageFor(e)!;
    if (!pages.has(url)) pages.set(url, await readPage(url));
    const page = pages.get(url)!;
    const now = new Date().toISOString();
    if (!page) {
      await db.from('events').update({ details_checked_at: now }).eq('id', e.id);
      continue;
    }

    // Unchanged page and listing: nothing new to learn.
    const hash = createHash('md5').update(`${e.title}|${e.description ?? ''}|${e.price_text ?? ''}|${page.text}`).digest('hex');
    if (hash === e.details_page_hash) {
      await db.from('events').update({ details_checked_at: now }).eq('id', e.id);
      continue;
    }
    if (asked >= MAX_PER_RUN) continue;
    asked++;

    let d: Details | null;
    try {
      d = await readDetails(e, page);
    } catch (err) {
      // No credit, bad key, rate limit: the rest would fail the same way.
      if (err instanceof Anthropic.APIError) throw err;
      console.warn(`  ${e.title}: unreadable reply (${(err as Error).message.slice(0, 80)})`);
      continue;
    }

    const patch: Record<string, unknown> = { details_checked_at: now, details_page_hash: hash, details: null };
    if (d?.relevant) {
      // App Store links often carry a country (/pk/app/…); without it each phone opens its own store.
      const ios = linkFrom(page, d.app?.ios_url, APP_HOSTS.ios)?.replace(/^(https:\/\/apps\.apple\.com)\/[a-z]{2}\//, '$1/') ?? null;
      const app = d.app ? { ...d.app, ios_url: ios, android_url: linkFrom(page, d.app.android_url, APP_HOSTS.android) } : null;
      const tips = d.tips.slice(0, 4).filter((x) => x.text.trim() && x.text.length <= 140);
      const details = {
        source_url: page.url,
        hours: d.hours,
        hours_ar: d.hours_ar,
        app: app && (app.ios_url || app.android_url) ? app : null,
        tips: tips.map((x) => x.text.trim()),
        tips_ar: tips.map((x) => x.text_ar.trim()),
      };
      if (details.hours || details.app || details.tips.length) patch.details = details;
      // Fill gaps only; what the feed gave us stays.
      const website = linkFrom(page, d.website_url);
      const tickets = linkFrom(page, d.ticket_url);
      if (!e.url && website) patch.url = website;
      if (!e.ticket_url && tickets) patch.ticket_url = tickets;
      if (!e.price_text && d.price_text) patch.price_text = d.price_text.slice(0, 80);
      if (patch.details || patch.url || patch.ticket_url || patch.price_text) {
        added++;
        console.log(`  ${e.title}: ${Object.keys(patch).filter((k) => !k.startsWith('details_') && patch[k]).join(', ')}`);
      }
    }
    const { error: upErr } = await db.from('events').update(patch).eq('id', e.id);
    if (upErr) throw upErr;
  }
  console.log(`  read ${pages.size} pages, asked Claude about ${asked} events, added details to ${added}`);
  // Portal edits always win: put back anything this run filled over them.
  await applyCorrections(db);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  webDetails(db).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
