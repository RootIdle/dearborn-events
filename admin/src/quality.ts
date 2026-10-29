/**
 * What a listing needs to look like every other one in the app: a photo of its own, a real description in the
 * app's formatting (paragraphs, "- " bullets, **bold**), price, link, place, sensible times and Arabic.
 * Each check names the problem the way the editor fixes it.
 */
export type IssueId =
  | 'no_image' | 'shared_image' | 'no_description' | 'short_description' | 'wall_of_text' | 'markup'
  | 'caps_title' | 'messy_title' | 'no_price' | 'no_link' | 'no_location' | 'no_end' | 'odd_times'
  | 'no_category' | 'no_arabic' | 'held';

export type Issue = { id: IssueId; label: string; level: 'missing' | 'check' };

export const ISSUES: Record<IssueId, Omit<Issue, 'id'>> = {
  no_image: { label: 'No photo', level: 'missing' },
  shared_image: { label: 'Same photo as other events', level: 'check' },
  no_description: { label: 'No description', level: 'missing' },
  short_description: { label: 'Description too short', level: 'check' },
  wall_of_text: { label: 'Wall of text (no paragraphs)', level: 'check' },
  markup: { label: 'Code or symbols in the text', level: 'check' },
  caps_title: { label: 'Title in ALL CAPS', level: 'check' },
  messy_title: { label: 'Title looks off', level: 'check' },
  no_price: { label: 'No price / free info', level: 'missing' },
  no_link: { label: 'No link', level: 'missing' },
  no_location: { label: 'No location', level: 'missing' },
  no_end: { label: 'No end time', level: 'check' },
  odd_times: { label: 'Check the times', level: 'check' },
  no_category: { label: 'No category', level: 'missing' },
  no_arabic: { label: 'Not translated to Arabic', level: 'missing' },
  held: { label: 'Held for typos', level: 'missing' },
};

export type Checkable = {
  title: string;
  title_ar: string | null;
  description: string | null;
  description_ar: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  location_text: string | null;
  category_id: number | null;
  price_text: string | null;
  is_free: boolean | null;
  url: string | null;
  ticket_url: string | null;
  image_url: string | null;
  text_flags: string[] | null;
  kind?: string | null;
  sessions?: unknown[] | null;
};

const plain = (s: string) => s.replace(/\*\*/g, '').replace(/^[-•]\s+/gm, '').trim();
const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', hour: 'numeric', hourCycle: 'h23' });
const hour = (iso: string) => Number(hourFmt.format(new Date(iso)));

/** Every problem with a listing. `sharedImages` holds photos used by events with different titles. */
export function issuesOf(e: Checkable, sharedImages?: Set<string>): Issue[] {
  const out: IssueId[] = [];
  const isEvent = (e.kind ?? 'event') === 'event';
  const desc = e.description?.trim() ?? '';
  const title = e.title.trim();

  if (e.text_flags?.length) out.push('held');
  if (isEvent && !e.image_url) out.push('no_image');
  else if (e.image_url && sharedImages?.has(e.image_url)) out.push('shared_image');

  // City notices and holidays are a line or two in the City tab: only events need the full listing.
  if (isEvent && (!desc || plain(desc).length < 15)) out.push('no_description');
  else if (isEvent && plain(desc).length < 80) out.push('short_description');
  if (desc.length > 450 && !/\n\s*\n/.test(desc) && !/^[-•]\s/m.test(desc)) out.push('wall_of_text');
  if (/<\/?[a-z][^>]*>|&[a-z]+;|&#\d+;|\\n|\[\/?[a-z]+\]/i.test(`${title}\n${desc}`)) out.push('markup');

  if (/[A-Z]{3}/.test(title) && title === title.toUpperCase()) out.push('caps_title');
  if (/\(copy\)|\s{2,}|^[^A-Za-z0-9]|[-:,|]\s*$/i.test(title)) out.push('messy_title');

  if (isEvent && !e.price_text?.trim() && e.is_free == null) out.push('no_price');
  if (isEvent && !e.url && !e.ticket_url) out.push('no_link');
  if (isEvent && !e.location_text?.trim()) out.push('no_location');
  if (!e.category_id) out.push('no_category');

  if (isEvent && !e.all_day) {
    if (!e.ends_at) out.push('no_end');
    else {
      const hrs = (Date.parse(e.ends_at) - Date.parse(e.starts_at)) / 3_600_000;
      // Over 14 hours, ending before it starts, or starting in the middle of the night (often an all-day event).
      if (hrs <= 0 || hrs > 14 || hour(e.starts_at) < 6) out.push('odd_times');
    }
  }

  if (!e.title_ar?.trim() || (desc && !e.description_ar?.trim())) out.push('no_arabic');
  return out.map((id) => ({ id, ...ISSUES[id] }));
}

/** Photos used by more than one differently named event: usually a venue's stock photo. */
export function sharedImagesOf(rows: { title: string; image_url: string | null }[]): Set<string> {
  const titles = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.image_url) continue;
    const set = titles.get(r.image_url) ?? new Set<string>();
    set.add(r.title.trim().toLowerCase());
    titles.set(r.image_url, set);
  }
  return new Set([...titles].filter(([, t]) => t.size > 1).map(([url]) => url));
}

/** A short fingerprint of what the app shows, so a reviewed event comes back when its source changes it. */
export function fingerprint(e: Checkable & { status?: string; hours_text?: string | null }): string {
  const s = JSON.stringify([
    e.title, e.title_ar, e.description, e.description_ar, e.starts_at && Date.parse(e.starts_at), e.ends_at && Date.parse(e.ends_at),
    e.all_day, e.location_text, e.category_id, e.price_text, e.is_free, e.url, e.ticket_url, e.image_url, e.status, e.hours_text,
    e.sessions ?? null,
  ]);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/**
 * Tidies pasted or imported text into the app's formatting: no HTML, straight bullets ("- "), single spaces,
 * one blank line between paragraphs.
 */
export function tidyDescription(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h\d)>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/?(strong|b)>/gi, '**')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&rsquo;|&lsquo;/g, '’')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim().replace(/^([•●▪◦*]|–|—)\s*/, '- '))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\*\*\s*\*\*/g, '')
    .trim();
}

/** "SUMMER MOVIE NIGHT" → "Summer Movie Night" (small words stay lowercase). */
export function titleCase(s: string): string {
  const small = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
  return s
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => (i > 0 && small.has(w) ? w : w.replace(/^(\p{L})/u, (c) => c.toUpperCase())))
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/\s*\(copy\)\s*/i, ' ')
    .trim();
}

export type Block = { kind: 'para'; text: string } | { kind: 'list'; items: string[] };

/** The app's reading of a description (app/src/components/rich-text.tsx), for the live preview. */
export function parseRichText(text: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of text.split(/\n{2,}/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (/^[-•]\s/.test(lines[0])) {
      const items: string[] = [];
      for (const l of lines) {
        if (/^[-•]\s/.test(l)) items.push(l.replace(/^[-•]\s+/, ''));
        else items[items.length - 1] += `\n${l}`;
      }
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'list') last.items.push(...items);
      else blocks.push({ kind: 'list', items });
    } else {
      blocks.push({ kind: 'para', text: lines.join('\n') });
    }
  }
  return blocks;
}
