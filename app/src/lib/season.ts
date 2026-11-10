import type { EventItem } from '@/lib/api';

/**
 * What the time of year is about in Dearborn, so Happening soon leads with it: Halloween in October, the
 * holidays in November and December, and so on. Matched on the event's own title and opening line.
 * `ring` colors the story bubble.
 */
type Season = { re: RegExp; ring: [string, string] };

const HALLOWEEN: Season = { re: /\bhallowe.?en\b|\btrunk[- ]or[- ]treat\b|\bpumpkin|\bhaunted\b|\bspooky\b/i, ring: ['#FF7A1A', '#7B2CBF'] };
const AUTUMN: Season = { re: /\bthanksgiving\b|\bharvest\b|\bfall festival\b|\bhomecoming\b/i, ring: ['#E0712C', '#B5432A'] };
const HOLIDAYS: Season = { re: /\bchristmas\b|\bsanta\b|\bholiday\b|\byuletide\b|\bfestival of trees\b|\bnutcracker\b|\bhanukkah\b|\bkwanzaa\b|\bcarol|\btree lighting\b|\bhandel\b|\bwinter wonderland\b/i, ring: ['#C8102E', '#1B7A3E'] };
const NEW_YEAR: Season = { re: /\bnew year|\bwinter\b|\bskat(e|ing)\b|\bmartin luther king\b|\bmlk\b/i, ring: ['#7FC8F8', '#3A7BD5'] };
const LOVE: Season = { re: /\bvalentine|\bblack history\b/i, ring: ['#F4A6C1', '#E0245E'] };
const SPRING: Season = { re: /\bspring\b|\beaster\b|\begg hunt\b|\bearth day\b|\bst\.? patrick|\bwomen.?s history\b|\bmother.?s day\b|\bmemorial day\b/i, ring: ['#F4A6C1', '#7BC67E'] };
const SUMMER: Season = { re: /\bsummer\b|\bjuneteenth\b|\bfather.?s day\b|\bfourth of july\b|\b4th of july\b|\bindependence day\b|\bfireworks\b|\baviation\b/i, ring: ['#FFB627', '#FF7A3D'] };
const SCHOOL: Season = { re: /\bback to school\b|\blabor day\b|\bfall\b/i, ring: ['#E0712C', '#B5432A'] };
// Lunar months move every year, so these count in any month.
const RAMADAN: Season = { re: /\bramadan\b|\biftar\b|\beid\b/i, ring: ['#2BB3A3', '#1D4F8A'] };

const BY_MONTH: Record<number, Season[]> = {
  1: [NEW_YEAR], 2: [LOVE, NEW_YEAR], 3: [SPRING], 4: [SPRING], 5: [SPRING, SUMMER], 6: [SUMMER], 7: [SUMMER], 8: [SUMMER, SCHOOL],
  9: [SCHOOL, AUTUMN], 10: [HALLOWEEN, AUTUMN],
  // Holiday season starts with November, alongside Thanksgiving.
  11: [AUTUMN, HOLIDAYS], 12: [HOLIDAYS, NEW_YEAR],
};

const monthOf = (d: Date) => Number(d.toLocaleDateString('en-US', { timeZone: 'America/Detroit', month: 'numeric' }));

/** The season an event belongs to right now, or null. */
export function seasonOf(e: Pick<EventItem, 'title' | 'tagline'>, now = new Date()): Season | null {
  const text = `${e.title} ${e.tagline ?? ''}`;
  return [...(BY_MONTH[monthOf(now)] ?? []), RAMADAN].find((s) => s.re.test(text)) ?? null;
}

/**
 * This month's seasonal events first, biggest first: more showings this month, then more people interested,
 * then a photo. `seriesKey` groups the showings of one event. Everything else keeps its order.
 */
export function seasonFirst(events: EventItem[], seriesKey: (e: EventItem) => string, all: EventItem[] = events, now = new Date()): EventItem[] {
  // Showings are counted over every listing (`all`), even when only one bubble per event is shown.
  const showings = new Map<string, number>();
  for (const e of all) showings.set(seriesKey(e), (showings.get(seriesKey(e)) ?? 0) + 1);
  const size = (e: EventItem) => (showings.get(seriesKey(e)) ?? 1) * 3 + e.likes + e.going * 2 + e.interested + (e.image_url ? 4 : 0);
  const seasonal = events.filter((e) => seasonOf(e, now)).sort((a, b) => size(b) - size(a));
  const ids = new Set(seasonal.map((e) => e.id));
  return [...seasonal, ...events.filter((e) => !ids.has(e.id))];
}

/** The keys a season list can have; events.season holds one (or 'none'), set in the portal. */
export type SeasonKey = 'christmas' | 'thanksgiving' | 'halloween' | 'winter' | 'valentine' | 'spring' | 'summer' | 'fall' | 'ramadan';

/** The season lists on Discover, and the months each can show in. Matched on title and tagline unless the portal says otherwise. */
const SEASON_LISTS: { key: SeasonKey; months: number[]; re: RegExp }[] = [
  { key: 'christmas', months: [11, 12], re: /\bchristmas\b|\bsanta\b|\bnutcracker\b|\bfestival of trees\b|\btree lighting\b|\bholiday (nights?|lights|market|bazaar|concert|party|show)\b|\bjingle\b|\bsleigh\b|\bcarol|\bgingerbread\b|\bwinter wonderland\b|\bnoel\b|\bxmas\b|\bbright lights\b/i },
  { key: 'thanksgiving', months: [11], re: /\bthanksgiving\b|\bturkey trot\b|\bgobble\b|\bharvest\b|\bfriendsgiving\b/i },
  { key: 'halloween', months: [10], re: HALLOWEEN.re },
  { key: 'winter', months: [1, 2], re: /\bwinter\b|\bskat(e|ing)\b|\bsnow\b|\bnew year/i },
  { key: 'valentine', months: [2], re: /\bvalentine|\bgalentine/i },
  { key: 'spring', months: [3, 4, 5], re: SPRING.re },
  { key: 'summer', months: [6, 7, 8], re: SUMMER.re },
  { key: 'fall', months: [9, 10], re: /\bfall\b|\bautumn\b|\bharvest\b|\bcider\b|\bapple\b|\bpumpkin/i },
  { key: 'ramadan', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], re: RAMADAN.re },
];

/**
 * This time of year's list ("Christmas in Dearborn"): of the lists that can show this month, the one with the most
 * events, if it has at least `min`. Events with a photo first, then the biggest.
 */
export function seasonList(events: (EventItem & { season?: string | null })[], now = new Date(), min = 3): { key: SeasonKey; events: EventItem[] } | null {
  const month = monthOf(now);
  const lists = SEASON_LISTS.filter((l) => l.months.includes(month)).map((l) => ({
    key: l.key,
    events: events.filter((e) => (e.season ? e.season === l.key : l.re.test(`${e.title} ${e.tagline ?? ''}`))),
  }));
  const best = lists.sort((a, b) => b.events.length - a.events.length)[0];
  if (!best || best.events.length < min) return null;
  const size = (e: EventItem) => (e.image_url ? 100 : 0) + e.likes + e.going * 2 + e.interested;
  return { key: best.key, events: [...best.events].sort((a, b) => size(b) - size(a)) };
}
