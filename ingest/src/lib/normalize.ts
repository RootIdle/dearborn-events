import { createHash } from 'node:crypto';

export const TZ = 'America/Detroit';

/** Lowercase, strip punctuation/accents and filler words so near-identical titles compare equal. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** YYYY-MM-DD of an instant in Detroit time. */
export function localDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Convert a wall-clock date/time in Detroit to a UTC instant. */
export function detroitWallTimeToUtc(y: number, m: number, d: number, hh = 0, mm = 0): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(guess);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asLocal = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(guess.getTime() - (asLocal - guess.getTime()));
}

export function dedupeHash(title: string, startsAt: Date, location: string | null): string {
  const key = [normalizeText(stripStatusPrefix(title)), localDate(startsAt), normalizeText(location ?? '')].join('|');
  return createHash('sha256').update(key).digest('hex').slice(0, 32);
}

const CANCEL_RE = /^\s*(canceled|cancelled|postponed)\s*[-–:]\s*/i;

export function isCancelledTitle(title: string): boolean {
  return CANCEL_RE.test(title);
}

export function stripStatusPrefix(title: string): string {
  return title.replace(CANCEL_RE, '').trim();
}

/** Ordered keyword rules; first match wins. Slugs must exist in the categories table. */
const CATEGORY_RULES: [RegExp, string][] = [
  [/\b(early voting|election|ballot|absentee|voter)\b/i, 'elections'],
  [/\b(food (distribution|pantry)|surplus food|nutrition distributed|gleaners|meal)\b/i, 'food-help'],
  [/\b(closed|closes|closure|siren|yard open|trash|recycl\w*|leaf|brush|snow|water main|hydrant|maintenance week)\b/i, 'city-services'],
  [/\b(council|commission|committee|board|authority|hearing|briefing|zoning|waiver|federation of neighborhood|dda)\b/i, 'government'],
  [/\b(concert|music|movie|film|comedy|theat(er|re)|show|performance|dance|dj|jazz)\b/i, 'entertainment'],
  [/\b(festival|fest|market|parade|fireworks|homecoming|festival of trees|holiday|halloween|haunted|trunk or treat)\b/i, 'festivals'],
  [/\b(museum|histor\w*|art|craft|lecture|exhibit|gallery)\b/i, 'arts-culture'],
  [/\b(library|book|storytime|story time|fold)\b/i, 'library'],
  [/\b(senior|older adult)\b/i, 'seniors'],
  [/\b(kids?|children|family|teen|youth|camp)\b/i, 'family'],
  [/\b(swim|tournament|league|sport|fitness|yoga|golf|tennis|skate|run|walk|5k|pickleball|recreation)\b/i, 'sports-rec'],
];

export function categorize(title: string, description: string | null): string {
  const text = `${title} ${description ?? ''}`;
  for (const [re, slug] of CATEGORY_RULES) if (re.test(title)) return slug;
  for (const [re, slug] of CATEGORY_RULES) if (re.test(text)) return slug;
  return 'community';
}

export type AlertRule = { priority: 'low' | 'normal' | 'high'; leadDays: number };

/** Calendar entries that should also surface as alerts (closures, siren tests, voting). */
export function alertRuleFor(title: string): AlertRule | null {
  if (/\bsiren test\b/i.test(title)) return { priority: 'low', leadDays: 1 };
  if (/\b(closed|closure|closing)\b/i.test(title)) return { priority: 'normal', leadDays: 3 };
  if (/\b(election day)\b/i.test(title)) return { priority: 'normal', leadDays: 2 };
  if (/\b(snow emergency|boil water|water main)\b/i.test(title)) return { priority: 'high', leadDays: 1 };
  return null;
}
