// Fill an event from a link (admin portal, Events → Add or Edit → "Fill from a link"). Only signed-in admins (is_admin()).
// Reads the page, has Claude pull out what it states about the event, and returns form values for the admin to check
// and save. Nothing is saved here except the photo, copied into our storage so the app never hot-links it.
// Links and photos must appear on the page itself; anything the page doesn't state comes back empty.
import Anthropic from 'npm:@anthropic-ai/sdk@0.135.0';
import { betaZodOutputFormat } from 'npm:@anthropic-ai/sdk@0.135.0/helpers/beta/zod';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { z } from 'npm:zod@4.6.7';

import { cors, json, serviceClient } from '../_shared/common.ts';

const UA = 'Mozilla/5.0 (compatible; ExploreDearborn/1.0; +https://exploredearborn.com)';
const MAX_BYTES = 3_000_000;
const MAX_TEXT = 40_000;
const MAX_LINKS = 200;
const MAX_IMAGES = 30;
const CATEGORY_SLUGS = [
  'entertainment', 'festivals', 'arts-culture', 'family', 'sports-rec', 'library',
  'seniors', 'community', 'food-help', 'elections', 'city-services', 'government',
] as const;

const isoLocal = 'ISO 8601 with the America/Detroit UTC offset, e.g. 2026-11-12T18:00:00-05:00. Midnight local time when all day.';
const Extracted = z.object({
  is_event: z.boolean().describe('True only if the page is about one specific event (or one event held on several dates).'),
  reason: z.string().describe('One short sentence: what the page is, or why it is not an event page.'),
  title: z.string().nullable().describe('The event name in Title Case, as the organizer calls it. No emojis.'),
  description: z
    .string()
    .nullable()
    .describe(
      'For an events app, from the page only. A short opening paragraph, then the useful facts as "- " bullets with **bold** lead-ins ' +
        '(e.g. "- **Packet pickup:** Nov 10, 4–6 PM at Running Lab"), then anything else worth knowing. Blank lines between paragraphs. ' +
        'No headings, no hype the page does not support, no registration instructions beyond a sentence.',
    ),
  why: z.string().nullable().describe('One short, playful line on why to go, true to the page. Under 90 characters.'),
  dates: z
    .array(
      z.object({
        starts_at: z.string().describe(isoLocal),
        ends_at: z.string().nullable().describe('Same format; null if the page gives no end time.'),
        all_day: z.boolean(),
        label: z.string().nullable().describe('Only for a special date among several, e.g. "Preview Gala", "Opening day". Else null.'),
      }),
    )
    .describe('Every date the event happens on, in order. One entry for a one-day event. Empty if the page gives no date.'),
  venue_name: z.string().nullable().describe('Where it happens, e.g. "Camp Dearborn".'),
  address: z.string().nullable().describe('Street, city, state, ZIP, e.g. "1700 General Motors Rd, Milford, MI 48380".'),
  price_text: z.string().nullable().describe('Price as the page states it, short, e.g. "$45 · kids $25", "Free". Null if not stated.'),
  is_free: z.boolean().nullable(),
  ticket_url: z.string().nullable().describe('Where to buy tickets or register, copied exactly from the links list. Null if none.'),
  url: z.string().nullable().describe("The event's own page. Usually the page itself; copied exactly from the links list or the page URL."),
  image_url: z.string().nullable().describe('The best photo or flyer of this event, copied exactly from the images list. No logos, icons or sponsor badges. Null if none fits.'),
  category: z.enum(CATEGORY_SLUGS),
  hours_text: z.string().nullable().describe('Only for a long run listed as all day (an exhibit, a light show): daily hours, e.g. "6–10 PM". Else null.'),
  presale_at: z.string().nullable().describe(`When a member presale opens, ${isoLocal} Null if not stated or already past.`),
  on_sale_at: z.string().nullable().describe(`When public tickets go on sale, if that is still ahead. ${isoLocal} Null otherwise.`),
  sale_queue_at: z.string().nullable().describe(`When an online waiting line opens before the sale. ${isoLocal} Null otherwise.`),
  sale_time_known: z.boolean().describe('False when the page gives a sale date without a time.'),
  title_ar: z.string().nullable().describe('The title in natural Modern Standard Arabic (keep venue and brand names as written).'),
  description_ar: z.string().nullable().describe('The description in natural Modern Standard Arabic, same facts and layout, Western digits.'),
  why_ar: z.string().nullable(),
  check: z.array(z.string()).describe('Short notes for the admin about anything unclear or worth double-checking (e.g. "Year not stated; assumed 2026"). Empty if none.'),
});
type Extracted = z.infer<typeof Extracted>;

const SYSTEM = `You fill in an event listing for Explore Dearborn, an events app for Dearborn, Michigan, from the event's web page.
Use only what the page states. Never invent dates, times, prices, links or places; leave a field null when the page doesn't say.
Links and the photo must be copied exactly from the lists given; never build or guess a URL.
All times are America/Detroit. If a date has no year, choose the next occurrence on or after today and say so in "check".
Write in a warm, plain voice: short sentences, no exclamation marks in the description, no marketing filler.`;

/** No fetching our own network or anything that isn't a plain public web address. */
function publicUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || (u.port && u.port !== '80' && u.port !== '443')) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':') || /(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host)) return null;
  return u;
}

/** Follows up to 5 redirects, checking each hop. */
async function fetchPage(start: URL): Promise<{ url: URL; html: string; type: string }> {
  let url = start;
  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8' }, signal: AbortSignal.timeout(15_000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      const next = publicUrl(new URL(res.headers.get('location')!, url).toString());
      if (!next) throw new Error('The page redirects somewhere we can’t follow.');
      url = next;
      continue;
    }
    if (!res.ok) throw new Error(`The page answered ${res.status}. Check the link, or the site may be blocking automated visits.`);
    const type = res.headers.get('content-type') ?? '';
    if (!/html|text\/plain/.test(type)) throw new Error('That link isn’t a web page (it may be a PDF or an image).');
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) throw new Error('That page is too large to read.');
    return { url, html: new TextDecoder().decode(buf), type };
  }
  throw new Error('Too many redirects.');
}

const decode = (s: string) =>
  s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const attr = (tag: string, name: string) => decode(tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))?.slice(2).find((x) => x !== undefined) ?? '');

/** What Claude reads: the page's text, its structured data, and the links and images it really has. */
function digest(html: string, base: URL) {
  const abs = (href: string) => {
    try {
      const u = new URL(href, base);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
    } catch {
      return null;
    }
  };
  const ldjson = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1].trim()).join('\n').slice(0, 15_000);
  const meta = [...html.matchAll(/<meta\b[^>]*>/gi)]
    .map((m) => ({ k: attr(m[0], 'property') || attr(m[0], 'name'), v: attr(m[0], 'content') }))
    .filter((m) => /^(og:|twitter:|description$|event)/i.test(m.k) && m.v)
    .map((m) => `${m.k}: ${m.v}`)
    .join('\n');

  // Links and images from the page itself, not from inside its scripts.
  const body = html.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ');
  const images = new Set<string>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) if (/og:image|twitter:image/i.test(attr(m[0], 'property') || attr(m[0], 'name'))) {
    const u = abs(attr(m[0], 'content'));
    if (u) images.add(u);
  }
  const imageLines: string[] = [];
  for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
    const src = abs(attr(m[0], 'src') || attr(m[0], 'data-src'));
    if (!src || /\.svg(\?|$)|sprite|pixel|spacer|1x1/i.test(src)) continue;
    images.add(src);
    imageLines.push(`${src}${attr(m[0], 'alt') ? ` (alt: ${attr(m[0], 'alt')})` : ''}`);
  }
  const imageList = [...new Set([...[...images].filter((u) => !imageLines.some((l) => l.startsWith(u))), ...imageLines])].slice(0, MAX_IMAGES);

  const links = new Map<string, string>();
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const u = abs(attr(m[1], 'href'));
    const text = decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (u && !links.has(u)) links.set(u, text.slice(0, 80));
  }

  const text = decode(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/section)\b[^>]*>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
    .slice(0, MAX_TEXT);
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim();

  const imageUrls = new Set(imageList.map((l) => l.replace(/ \(alt: [\s\S]*\)$/, '')));
  return { title, meta, ldjson, text, images: imageList, imageUrls, links: [...links].slice(0, MAX_LINKS) };
}

/** The photo, copied into event-images (the app never loads other sites' images). */
async function copyImage(src: string): Promise<string | null> {
  const u = publicUrl(src);
  if (!u) return null;
  const res = await fetch(u, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const type = res?.headers.get('content-type') ?? '';
  if (!res?.ok || !/^image\/(jpeg|png|webp|gif)/.test(type)) return null;
  const body = new Uint8Array(await res.arrayBuffer());
  if (body.byteLength > 10_000_000 || body.byteLength < 5_000) return null;
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', body))).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  const path = `link/${hash}.${type.split('/')[1].replace('jpeg', 'jpg')}`;
  const db = serviceClient();
  const { error } = await db.storage.from('event-images').upload(path, body, { contentType: type, upsert: true });
  if (error) return null;
  return db.storage.from('event-images').getPublicUrl(path).data.publicUrl;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: admin } = await asCaller.rpc('is_admin');
  if (admin !== true) return json(req, { error: 'Not allowed' }, 403);
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json(req, { error: 'Reading links isn’t set up yet: the ANTHROPIC_API_KEY secret is missing.' }, 503);

  const { url: raw } = (await req.json().catch(() => ({}))) as { url?: string };
  const start = publicUrl(raw ?? '');
  if (!start) return json(req, { error: 'Paste a full web address, starting with https://' }, 400);

  let page;
  try {
    page = await fetchPage(start);
  } catch (e) {
    return json(req, { error: e instanceof Error ? e.message : 'Couldn’t open that page.' }, 502);
  }
  const d = digest(page.html, page.url);
  if (d.text.length < 80 && !d.ldjson) return json(req, { error: 'That page has almost no text we can read. It may load its content with JavaScript; try the organizer’s or ticket site’s page instead.' }, 422);

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long' }).format(new Date());
  const prompt = [
    `Today: ${today} (America/Detroit)`,
    `Page URL: ${page.url}`,
    `Page title: ${d.title}`,
    d.meta ? `Meta tags:\n${d.meta}` : null,
    d.ldjson ? `Structured data (JSON-LD):\n${d.ldjson}` : null,
    `Links on the page (URL — link text):\n${d.links.map(([u, t]) => `${u} — ${t}`).join('\n') || '(none)'}`,
    `Images on the page (URL, then its alt text; copy only the URL):\n${d.images.join('\n') || '(none)'}`,
    `Page text:\n${d.text}`,
  ].filter(Boolean).join('\n\n');

  let out: Extracted | null;
  try {
    const client = new Anthropic();
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(Extracted) },
      system: SYSTEM,
      messages: [{ role: 'user', content: prompt }],
    });
    if (response.stop_reason === 'refusal') return json(req, { error: 'Claude declined to read that page.' }, 422);
    out = response.parsed_output ?? null;
  } catch (e) {
    if (e instanceof Anthropic.APIError && (e.status === 400 || e.status === 402) && /credit|billing/i.test(e.message)) {
      return json(req, { error: 'The Anthropic account is out of credits, so links can’t be read right now.' }, 503);
    }
    if (e instanceof Anthropic.RateLimitError) return json(req, { error: 'Too many requests right now. Try again in a minute.' }, 429);
    return json(req, { error: `Couldn’t read the page: ${e instanceof Error ? e.message : 'unknown error'}` }, 502);
  }
  if (!out) return json(req, { error: 'Couldn’t make sense of that page.' }, 422);
  if (!out.is_event) return json(req, { error: `That doesn’t look like an event page: ${out.reason}` }, 422);

  // Only links and photos the page really has.
  const pageLinks = new Set([page.url.toString(), start.toString(), ...d.links.map(([u]) => u)]);
  const known = (u: string | null) => (u && pageLinks.has(u) && publicUrl(u) ? u : null);
  const image = out.image_url && d.imageUrls.has(out.image_url) ? await copyImage(out.image_url) : null;

  const db = serviceClient();
  const { data: cat } = await db.from('categories').select('id').eq('slug', out.category).maybeSingle();
  const valid = (s: string | null) => (s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null);
  const dates = out.dates
    .map((x) => ({ starts_at: valid(x.starts_at), ends_at: valid(x.ends_at), all_day: x.all_day, label: x.label }))
    .filter((x): x is { starts_at: string; ends_at: string | null; all_day: boolean; label: string | null } => !!x.starts_at)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  return json(req, {
    ok: true,
    source_url: page.url.toString(),
    check: [...out.check, ...(out.image_url && !image ? ['The page’s photo couldn’t be copied; add one under Photo.'] : [])],
    fields: {
      title: out.title,
      description: out.description,
      why: out.why,
      dates,
      venue_name: out.venue_name,
      address: out.address,
      price_text: out.price_text,
      is_free: out.is_free,
      ticket_url: known(out.ticket_url),
      url: known(out.url) ?? page.url.toString(),
      image_url: image,
      category_id: cat?.id ?? null,
      hours_text: out.hours_text,
      presale_at: valid(out.presale_at),
      on_sale_at: valid(out.on_sale_at),
      sale_queue_at: valid(out.sale_queue_at),
      sale_time_known: out.sale_time_known,
      title_ar: out.title_ar,
      description_ar: out.description_ar,
      why_ar: out.why_ar,
    },
  });
});
