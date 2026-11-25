import { Platform } from 'react-native';

import { getLang, t } from '@/i18n';
import { compactWhen, startOfDay } from '@/lib/dates';
import { getDeviceId } from '@/lib/device-id';
import { supabase } from '@/lib/supabase';

export type Category = { id: number; slug: string; name: string; icon: string | null };

export type EventItem = {
  id: string;
  title: string;
  description: string | null;
  title_ar: string | null;
  description_ar: string | null;
  /** The line under the event on Discover, word for word from its description (or none). */
  tagline: string | null;
  tagline_ar: string | null;
  /** "What to expect" codes the import found in the description (see lib/expect.ts). */
  highlights: string[];
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  /** Every date of an event listed more than once, soonest first (starts_at is the next one). Null for one date. */
  sessions: EventSession[] | null;
  location_text: string | null;
  url: string | null;
  image_url: string | null;
  status: 'scheduled' | 'cancelled';
  organizer_name: string | null;
  organizer_id: number | null;
  price_text: string | null;
  is_free: boolean | null;
  /** Where tickets or registration are sold (the venue's own event page). */
  ticket_url: string | null;
  /** Kept current from the venue's ticketing (ingest/src/tickets.ts). */
  sold_out: boolean;
  /** Home screen placement set in the portal: 'top' leads the feed (and stands in for the Pick of the day), 'low' stays off it. */
  home_tier: 'top' | 'low' | null;
  /** The season list it belongs to, set in the portal (null: from its name; 'none': never). */
  season: string | null;
  /** When tickets go on sale, when the source says (member presale, public on-sale, online queue). */
  presale_at: string | null;
  on_sale_at: string | null;
  sale_queue_at: string | null;
  sale_time_known: boolean;
  important: boolean;
  why: string | null;
  why_ar: string | null;
  fun_fact: string | null;
  fun_fact_ar: string | null;
  interested: number;
  going: number;
  /** Hearts (likes). */
  likes: number;
  created_at: string;
  /** event = something to go to (Discover); notice / observance = city business and holidays (City tab). */
  kind: 'event' | 'notice' | 'observance';
  /** Possible typos found by the import's text check; the description stays hidden until reviewed. */
  text_flags: string[] | null;
  /** What the event's own website adds (ingest/src/web-details.ts). */
  details: EventDetails | null;
  /** Daily hours of a long run listed as one all-day event ("9:30 AM – 5 PM"), from the venue. */
  hours_text: string | null;
  /** v2: 'tba' = a yearly event whose next dates aren't set yet (starts_at is null). */
  date_status: 'confirmed' | 'tba';
  /** What the source didn't say ("ticket price", "start time"): shown as Details coming soon. */
  needs: string[];
  collections: string[];
  key: string | null;
  price_text_ar: string | null;
  registration_text: string | null;
  registration_text_ar: string | null;
  poster_color: string | null;
  phone: string | null;
  typical_season: 'spring' | 'summer' | 'fall' | 'winter' | null;
  last_known: string | null;
  category: Category | null;
  venue: Venue | null;
  source: { slug: string; name: string } | null;
  organizer: Organizer | null;
};

export type Organizer = { name: string; name_ar: string | null; website: string | null; instagram: string | null; events_url: string | null; verified: boolean; phone: string | null; logo_url: string | null };

export type Venue = {
  name: string;
  name_ar: string | null;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  off_map: boolean;
  parking_text: string | null;
  parking_text_ar: string | null;
  accessibility: string[];
  hours?: FacilityHours | null;
};

/** Read from the event's website: hours, a companion app and good-to-know lines, in English and Arabic. */
/** One date of an event; label names a special one ("Preview Gala"), location one held elsewhere. */
export type EventSession = { starts_at: string; ends_at: string | null; all_day: boolean; status: 'scheduled' | 'cancelled'; label?: string; location?: string };

export type EventDetails = {
  source_url: string;
  hours: string | null;
  hours_ar: string | null;
  app: { name: string; note: string; note_ar: string; ios_url: string | null; android_url: string | null } | null;
  tips: string[];
  tips_ar: string[];
};

export type Alert = {
  id: string;
  title: string;
  body: string | null;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  starts_at: string;
  expires_at: string;
  url: string | null;
  event_id: string | null;
  /** The day it's about (an alert itself starts showing a day or more ahead). */
  event: { title_ar: string | null; starts_at: string; all_day: boolean } | null;
};

const EVENT_SELECT =
  'id, title, description, title_ar, description_ar, tagline, tagline_ar, highlights, starts_at, ends_at, all_day, location_text, url, image_url, status, ' +
  'organizer_name, organizer_id, price_text, is_free, ticket_url, sold_out, home_tier, season, presale_at, on_sale_at, sale_queue_at, sale_time_known, important, why, why_ar, fun_fact, fun_fact_ar, interested, going, likes, created_at, text_flags, kind, details, hours_text, sessions, ' +
  'date_status, needs, collections, key, price_text_ar, registration_text, registration_text_ar, poster_color, phone, typical_season, last_known, ' +
  'category:categories(id, slug, name, icon), venue:venues(name, name_ar, address, city, lat, lng, off_map, parking_text, parking_text_ar, accessibility, hours), source:sources(slug, name), ' +
  'organizer:organizers(name, name_ar, website, instagram, events_url, verified, phone, logo_url)';

/** Event text in the current language, falling back to English until a translation exists. */
export function eventText(e: Pick<EventItem, 'title' | 'description' | 'title_ar' | 'description_ar'> & Partial<Pick<EventItem, 'tagline' | 'tagline_ar'>>) {
  const ar = getLang() === 'ar';
  return {
    title: noMarkup((ar && e.title_ar) || e.title),
    description: noMarkup((ar && e.title_ar && e.description_ar) || e.description),
    tagline: noMarkup((ar && e.tagline_ar) || e.tagline || null),
  };
}

/**
 * Last line of defense: the import already removes HTML from feeds (ingest/src/lib/clean-text.ts stripMarkup),
 * but a stray "<p>" or "<em>" should never reach the screen. Line-breaking tags become new lines.
 */
function noMarkup<T extends string | null>(s: T): T {
  if (!s || !/<\/?[a-z][^>]*>/i.test(s)) return s;
  return s
    .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li)>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim() as T;
}

/** "Why go" and the fun fact, in the current language (English until translated). */
export function eventStory(e: Pick<EventItem, 'why' | 'why_ar' | 'fun_fact' | 'fun_fact_ar'>) {
  const ar = getLang() === 'ar';
  return { why: (ar && e.why_ar) || e.why, funFact: (ar && e.fun_fact_ar) || e.fun_fact };
}

/** Hours, good-to-know lines and the companion app from the event's website, in the current language. */
export function eventDetails(e: Pick<EventItem, 'details'>) {
  const d = e.details;
  if (!d) return { hours: null, tips: [] as string[], app: null };
  const ar = getLang() === 'ar';
  const tips = ar && d.tips_ar?.length === d.tips?.length ? d.tips_ar : (d.tips ?? []);
  const store = Platform.OS === 'android' ? d.app?.android_url : d.app?.ios_url;
  return {
    hours: (ar && d.hours_ar) || d.hours,
    tips,
    // Only an app this phone can install, and only from its own store.
    app: d.app && store?.startsWith('https://') ? { name: d.app.name, note: (ar && d.app.note_ar) || d.app.note, url: store } : null,
  };
}

export function alertTitle(a: Alert): string {
  return (getLang() === 'ar' && a.event?.title_ar) || a.title;
}

/** Siren tests go off at 1 PM; the city sometimes lists them as all-day. */
const SIREN_TEST = /siren test/i;

/** When the thing an alert is about happens: "Today · 1 PM", "Sat · All day". Null without a linked event. */
export function alertWhen(a: Alert): string | null {
  if (!a.event) return null;
  if (a.event.all_day && SIREN_TEST.test(a.title)) {
    return `${compactWhen(a.event.starts_at, true).day} · ${t('alerts.sirenTime')}`;
  }
  const w = compactWhen(a.event.starts_at, a.event.all_day);
  return `${w.day} · ${w.time}`;
}

export async function getCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('id, slug, name, icon').order('sort_order');
  if (error) throw error;
  return data;
}

export type EventQuery = {
  from: Date;
  to: Date;
  categoryIds?: number[];
  excludeCategoryIds?: number[];
  sourceSlug?: string;
  /** Only these sources (the City tab: the City's calendar, walks and yearly events). */
  sources?: string[];
  kinds?: EventItem['kind'][];
  /** Only reminders worth pinning (seasons, election day, school closures). */
  important?: boolean;
  search?: string;
  orderBy?: 'soonest' | 'popular';
  limit?: number;
};

export async function getEvents(opts: EventQuery): Promise<EventItem[]> {
  // Include events that started earlier but are still running (all-day / multi-hour).
  const select = opts.sourceSlug || opts.sources?.length ? EVENT_SELECT.replace('source:sources(', 'source:sources!inner(') : EVENT_SELECT;
  let q = supabase
    .from('events')
    .select(select)
    .lt('starts_at', opts.to.toISOString())
    .or(`starts_at.gte.${opts.from.toISOString()},ends_at.gt.${opts.from.toISOString()}`)
    // Cancelled events stay, marked “Cancelled by the organizer”. Events a source stopped listing wait for an admin.
    .in('status', ['scheduled', 'cancelled'])
    .is('removed_at', null)
    // Hidden copies of an event a venue lists itself (see ingest/src/enrich.ts), and events hidden in the admin portal.
    .is('duplicate_of', null)
    .eq('hidden', false);
  if (opts.categoryIds?.length) q = q.in('category_id', opts.categoryIds);
  if (opts.excludeCategoryIds?.length) q = q.not('category_id', 'in', `(${opts.excludeCategoryIds.join(',')})`);
  if (opts.sourceSlug) q = q.eq('source.slug', opts.sourceSlug);
  if (opts.sources?.length) q = q.in('source.slug', opts.sources);
  if (opts.kinds?.length) q = q.in('kind', opts.kinds);
  if (opts.important) q = q.eq('important', true);
  if (opts.search?.trim()) {
    const term = opts.search.trim().replace(/[%_,()]/g, ' ');
    q = q.or(`title.ilike.%${term}%,title_ar.ilike.%${term}%,location_text.ilike.%${term}%,organizer_name.ilike.%${term}%`);
  }
  if (opts.orderBy === 'popular') q = q.order('popularity', { ascending: false });
  q = q.order('starts_at').limit(Math.min(opts.limit ?? 300, 1000));

  const { data, error } = await q.returns<EventItem[]>();
  if (error) throw error;
  return data;
}

/** "You might also like": popular upcoming events of the same kind, topped up with what's trending. One listing per event. */
export async function getRelated(event: EventItem, limit = 6): Promise<EventItem[]> {
  const from = new Date();
  const to = new Date(from.getTime() + 120 * 86_400_000);
  const [same, trending] = await Promise.all([
    event.category ? getEvents({ from, to, kinds: ['event'], categoryIds: [event.category.id], orderBy: 'popular', limit: 20 }) : Promise.resolve([]),
    getTrending({ from, to }, 12),
  ]);
  const seen = new Set([event.id]);
  const titles = new Set([event.title]);
  return [...same, ...trending]
    .filter((e) => {
      if (seen.has(e.id) || titles.has(e.title) || e.status === 'cancelled') return false;
      seen.add(e.id);
      titles.add(e.title);
      return true;
    })
    .slice(0, limit);
}

/** The "You're going!" email. The server sends it once per person per event. */
export function sendGoingEmail(eventId: string) {
  supabase.functions.invoke('going-email', { body: { event_id: eventId, lang: getLang() } }).catch(() => {});
}

/** Pick of the day: the one event an admin picked in the portal, while it (or a date of it) is still ahead. */
export async function getPick(): Promise<EventItem | null> {
  const { data, error } = await supabase
    .from('events')
    .select(EVENT_SELECT)
    .not('picked_at', 'is', null)
    .eq('hidden', false)
    .is('duplicate_of', null)
    .limit(1)
    .maybeSingle<EventItem>();
  if (error) throw error;
  if (!data) return null;
  const ends = [data.ends_at ?? data.starts_at, ...(data.sessions ?? []).map((s) => s.ends_at ?? s.starts_at)];
  return ends.some((d) => new Date(d).getTime() > Date.now()) ? data : null;
}

/**
 * What Dearborn is saving, nudged toward nights out (see trending_events in SQL). 'feed' (the home feed) puts
 * Top picks first and leaves out events kept off the home feed; 'chart' (What's hot) ranks everything by saves.
 */
export async function getTrending(range: { from: Date; to: Date }, limit = 10, mode: 'feed' | 'chart' = 'feed'): Promise<EventItem[]> {
  const { data, error } = await supabase
    .rpc('trending_events', { p_from: range.from.toISOString(), p_to: range.to.toISOString(), p_limit: limit, p_mode: mode })
    .select(EVENT_SELECT)
    .returns<EventItem[]>();
  if (error) throw error;
  return data;
}

/**
 * Upcoming events picked for this person from what they heart, save and go to (and what people with the same
 * taste like): see events_for_you in the database. Guests get picks from the hearts on their device.
 * Empty until there's something to learn from.
 */
export async function getForYou(range: { from: Date; to: Date }, limit = 10): Promise<EventItem[]> {
  const { data, error } = await supabase
    .rpc('events_for_you', { p_from: range.from.toISOString(), p_to: range.to.toISOString(), p_limit: limit, p_device_id: await getDeviceId() })
    .select(EVENT_SELECT)
    .returns<EventItem[]>();
  if (error) throw error;
  return data;
}

export async function getEvent(id: string): Promise<EventItem | null> {
  const { data, error } = await supabase.from('events').select(EVENT_SELECT).eq('id', id).maybeSingle<EventItem>();
  if (error) throw error;
  return data;
}

/** The signed-in user's saved events with their RSVP, soonest first. */
export async function getSavedEvents(): Promise<(EventItem & { rsvp: 'interested' | 'going' })[]> {
  const { data, error } = await supabase
    .from('saved_events')
    .select(`status, event:events(${EVENT_SELECT})`)
    .returns<{ status: 'interested' | 'going'; event: EventItem | null }[]>();
  if (error) throw error;
  return data
    .filter((r): r is { status: 'interested' | 'going'; event: EventItem } => !!r.event)
    .map((r) => ({ ...r.event, rsvp: r.status }))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

/** `person`: an id for this person on this event only (for hearts and reports); `hearts`: how many hearted them. */
export type Attendee = { name: string; avatar_url: string | null; is_me: boolean; person?: string; hearts?: number; hearted?: boolean };

/** People marked Going who chose to be visible ("Sarah K."). The total comes from `event.going`. */
export async function getAttendees(eventId: string, limit = 50): Promise<Attendee[]> {
  const { data, error } = await supabase.rpc('event_attendees', { p_event_id: eventId, p_limit: limit });
  if (error) throw error;
  return (data ?? []) as Attendee[];
}

/** Opening hours of a city facility (ingest/src/catalog.ts FACILITY_HOURS). Weekday keys: "0" = Sunday. */
export type FacilityHours = {
  days: Record<string, [string, string][]>;
  closed?: { days: number[]; from: string; to: string }[];
  closures?: string;
  note?: string;
  source: string;
};

/**
 * The city's closure notice for a facility on a Dearborn day ("Veterans Day (DAC, Court, Libraries) CLOSED"),
 * or null. `pattern` is the facility's own name pattern from its hours.
 */
export async function facilityClosure(day: Date, pattern: string): Promise<string | null> {
  const from = startOfDay(day);
  const { data, error } = await supabase
    .from('events')
    .select('title, title_ar')
    .eq('kind', 'notice')
    .ilike('title', '%clos%')
    .gte('starts_at', from.toISOString())
    .lt('starts_at', startOfDay(day, 1).toISOString())
    .limit(20);
  if (error) throw error;
  let re: RegExp;
  try {
    re = new RegExp(pattern, 'i');
  } catch {
    return null;
  }
  const hit = (data ?? []).find((e) => re.test(e.title));
  return hit ? (getLang() === 'ar' && hit.title_ar) || hit.title : null;
}

/** Hearts someone on an event's Going list, or takes the heart back. Returns whether it's on now. */
export async function toggleAttendeeHeart(eventId: string, person: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('toggle_attendee_heart', { p_event_id: eventId, p_person: person });
  if (error) throw error;
  return !!data;
}

export type ReportReason = 'photo' | 'name' | 'spam' | 'other';

/** Sends a report about someone on a Going list to the admin portal. */
export async function reportAttendee(eventId: string, person: string, reason: ReportReason) {
  const { error } = await supabase.rpc('report_attendee', { p_event_id: eventId, p_person: person, p_reason: reason });
  if (error) throw error;
}

/** Hides this person from you (and you from them) on every Going list. */
export async function blockAttendee(eventId: string, person: string) {
  const { error } = await supabase.rpc('block_attendee', { p_event_id: eventId, p_person: person });
  if (error) throw error;
}

const PRIORITY_RANK: Record<Alert['priority'], number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export async function getActiveAlerts(): Promise<Alert[]> {
  const { data, error } = await supabase
    .from('active_alerts')
    .select('id, title, body, priority, starts_at, expires_at, url, event_id, event:events(title_ar, starts_at, all_day)')
    .order('expires_at')
    .returns<Alert[]>();
  if (error) throw error;
  return data.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
}

/**
 * A paid promotion running today (organizers buy them at exploredearborn.com/promote). `position` is the Spotlight
 * card it bought (1 to 5); null for a Featured or Boost bought before Spotlight, which fills an open card.
 */
export type Promoted = { promotionId: string; event: EventItem; position: number | null };

/**
 * Today's Spotlight promotions (the swipeable cards above Trending), one per event, by position. Events only;
 * sold-out and past events are already left out.
 */
export async function getPromotions(): Promise<Promoted[]> {
  const { data: rows, error } = await supabase.rpc('live_promotions');
  if (error) throw error;
  const data = (rows ?? []) as { promotion_id: string; event_id: string; position?: number | null }[];
  if (!data.length) return [];
  const { data: events, error: evErr } = await supabase.from('events').select(EVENT_SELECT).in('id', [...new Set(data.map((p) => p.event_id))]).returns<EventItem[]>();
  if (evErr) throw evErr;
  const byId = new Map(events.map((e) => [e.id, e]));
  const seen = new Set<string>();
  return data.flatMap((p) => {
    const event = byId.get(p.event_id);
    if (!event || seen.has(event.id)) return [];
    seen.add(event.id);
    return [{ promotionId: p.promotion_id, event, position: p.position ?? null }];
  });
}

/**
 * The Spotlight carousel: each paid position in its place, older Featured/Boost promotions in the open ones, and
 * the rest filled with big upcoming events (`fill`, not paid, so not labeled Sponsored). Up to 5 cards.
 */
export function spotlightCards(promos: Promoted[], fill: EventItem[]): { event: EventItem; promotionId?: string }[] {
  const cards: ({ event: EventItem; promotionId?: string } | null)[] = [null, null, null, null, null];
  const used = new Set<string>();
  for (const p of promos) {
    if (p.position && p.position >= 1 && p.position <= 5 && !cards[p.position - 1]) {
      cards[p.position - 1] = { event: p.event, promotionId: p.promotionId };
      used.add(p.event.id);
    }
  }
  const rest = [
    ...promos.filter((p) => !used.has(p.event.id)).map((p) => ({ event: p.event, promotionId: p.promotionId as string | undefined })),
    ...fill.map((event) => ({ event, promotionId: undefined })),
  ];
  for (let i = 0; i < cards.length; i++) {
    if (cards[i]) continue;
    let next = rest.shift();
    while (next && used.has(next.event.id)) next = rest.shift();
    if (!next) break;
    cards[i] = next;
    used.add(next.event.id);
  }
  return cards.filter((c): c is { event: EventItem; promotionId?: string } => !!c);
}

/** The promotion running for one event today, if any (for the event page's taps and ticket taps). */
export async function promotionFor(eventId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('live_promotions');
  if (error) return null;
  return ((data ?? []) as { promotion_id: string; event_id: string }[]).find((p) => p.event_id === eventId)?.promotion_id ?? null;
}

export type PromotionEventKind = 'impression' | 'tap' | 'ticket';

/** Counts toward the organizer's report (one per person per day). Fire-and-forget: never breaks the UI. */
export function logPromotion(promotionId: string, kind: PromotionEventKind) {
  getDeviceId()
    .then((device_id) => supabase.rpc('log_promotion', { p_promotion: promotionId, p_kind: kind, p_device_id: device_id }))
    .then((res) => res.error && console.warn('promotion log failed', res.error.message))
    .catch(() => {});
}

// ---------------------------------------------------------------------------
// Version 2: Home, Trending, collections, Date TBA (docs/v2-spec/docs/03-screens.md)
// ---------------------------------------------------------------------------

/** Onboarding interests (i18n keys) and the event categories each one covers. */
export const INTERESTS = {
  family: ['family'],
  arts: ['arts-culture', 'library'],
  sports: ['sports-rec'],
  food: ['festivals'],
  community: ['community', 'seniors'],
  faithCulture: ['faith-culture', 'arts-culture'],
  nightlife: ['entertainment'],
  outdoors: ['sports-rec', 'festivals'],
} as const;
export type Interest = keyof typeof INTERESTS;

export const NEIGHBORHOODS = ['east-dearborn', 'west-dearborn', 'downtown', 'fairlane', 'southend', 'camp-dearborn'] as const;
export type Neighborhood = (typeof NEIGHBORHOODS)[number];

/** Every date of it has ended (Date TBA events never have). */
export function isPast(e: Pick<EventItem, 'date_status' | 'starts_at' | 'ends_at' | 'sessions'>): boolean {
  if (e.date_status === 'tba' || !e.starts_at) return false;
  const ends = [e.ends_at ?? e.starts_at, ...(e.sessions ?? []).map((s) => s.ends_at ?? s.starts_at)];
  return ends.every((d) => new Date(d).getTime() < Date.now());
}

/** Events by id, in the order given. Unpublished or missing ids drop out. */
export async function getEventsByIds(ids: string[]): Promise<EventItem[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('events').select(EVENT_SELECT).in('id', ids).returns<EventItem[]>();
  if (error) throw error;
  const byId = new Map(data.map((e) => [e.id, e]));
  return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
}

export type Ranked = { event: EventItem; rank: number; prevRank: number | null };

/** Trending for a range with each event's rank a day ago (null = new). */
export async function getTrendingRanked(range: { from: Date; to: Date }, limit = 20): Promise<Ranked[]> {
  const { data, error } = await supabase.rpc('trending_ranked', { p_from: range.from.toISOString(), p_to: range.to.toISOString(), p_limit: limit });
  if (error) throw error;
  const rows = (data ?? []) as { event_id: string; rank: number; prev_rank: number | null }[];
  const events = await getEventsByIds(rows.map((r) => r.event_id));
  const byId = new Map(events.map((e) => [e.id, e]));
  return rows.flatMap((r) => (byId.has(r.event_id) ? [{ event: byId.get(r.event_id)!, rank: r.rank, prevRank: r.prev_rank }] : []));
}

/**
 * Live right now: things to go to that are on now or start within the next 12 hours, on now first, then soonest.
 * Months-long runs (a museum exhibit listed as one all-day span) are left out; they aren't "live".
 */
export async function getLiveNow(limit = 10): Promise<EventItem[]> {
  const now = new Date();
  const t = now.getTime();
  const end = t + 12 * 3_600_000;
  const events = await getEvents({ from: now, to: new Date(end), kinds: ['event'], limit: 120 });
  const LONG = 2 * 86_400_000;
  type S = { starts_at: string; ends_at: string | null; status?: string };
  // On right now: started, not over, and a real time window (all-day listings and month-long runs aren't "live").
  const soon = (s: S & { all_day?: boolean }) => {
    const a = new Date(s.starts_at).getTime();
    const b = new Date(s.ends_at ?? s.starts_at).getTime();
    return s.status !== 'cancelled' && !s.all_day && !!s.ends_at && b - a < LONG && a <= t && b > t;
  };
  const next = (e: EventItem): S | undefined => (e.sessions?.length ? e.sessions.find((s) => soon({ ...s, all_day: s.all_day ?? e.all_day })) : soon(e) ? e : undefined);
  const live = events.flatMap((e) => {
    const s = e.status === 'cancelled' ? undefined : next(e);
    return s ? [{ ...e, starts_at: s.starts_at, ends_at: s.ends_at }] : [];
  });
  const onNow = (e: EventItem) => new Date(e.starts_at).getTime() <= t;
  const seen = new Set<string>();
  return live
    .sort((a, b) => Number(onNow(b)) - Number(onNow(a)) || a.starts_at.localeCompare(b.starts_at))
    .filter((e) => !seen.has(e.title) && seen.add(e.title))
    .slice(0, limit);
}

/** A season or holiday collection (Home banner, /collections/[key]): upcoming first, then Date TBA. */
export async function getCollection(key: string, limit = 60): Promise<EventItem[]> {
  const { data, error } = await supabase.rpc('collection_event_ids', { p_key: key, p_limit: limit });
  if (error) throw error;
  return onePerTitle(await getEventsByIds(((data ?? []) as { event_id: string }[]).map((r) => r.event_id)));
}

/** One listing per event: the first of each title (lists are already in the order they should show). */
export function onePerTitle<T extends { title: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((e) => {
    const k = e.title.trim().toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The City's yearly events with no dates yet, the season they usually come in first. */
export async function getDateTba(): Promise<EventItem[]> {
  const { data, error } = await supabase
    .from('events')
    .select(EVENT_SELECT)
    .eq('date_status', 'tba')
    .is('duplicate_of', null)
    .eq('hidden', false)
    .order('title')
    .returns<EventItem[]>();
  if (error) throw error;
  const today = startOfDay(new Date());
  const horizon = new Date(today);
  horizon.setMonth(horizon.getMonth() + TBA_MONTHS_AHEAD);
  return data
    .map((e) => ({ e, next: nextRun(e, today) }))
    .filter((x) => x.next && x.next.from <= horizon && x.next.to >= today)
    .sort((a, b) => a.next!.from.getTime() - b.next!.from.getTime())
    .map((x) => x.e);
}

/** "Coming back next year" only lists what's due back within this many months (no Haunted Trail in November). */
const TBA_MONTHS_AHEAD = 4;
const SEASON_MONTHS: Record<string, [number, number]> = { spring: [2, 4], summer: [5, 7], fall: [8, 10], winter: [11, 13] };

/**
 * When a Date TBA event should be back: last time's dates moved forward a year at a time until they haven't ended
 * yet (so a run that's on right now, like Wanderlights, counts), or else its usual season.
 */
function nextRun(e: EventItem, today: Date): { from: Date; to: Date } | null {
  const m = e.last_known?.match(/^(\d{4}-\d{2}-\d{2})(?:\/(\d{4}-\d{2}-\d{2}))?$/);
  if (m) {
    const from = new Date(`${m[1]}T00:00:00`);
    const to = new Date(`${m[2] ?? m[1]}T23:59:59`);
    while (to < today) {
      from.setFullYear(from.getFullYear() + 1);
      to.setFullYear(to.getFullYear() + 1);
    }
    return { from, to };
  }
  const months = SEASON_MONTHS[e.typical_season ?? ''];
  if (!months) return null;
  for (const y of [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]) {
    const from = new Date(y, months[0], 1);
    const to = new Date(y, months[1] + 1, 0, 23, 59, 59);
    if (to >= today) return { from, to };
  }
  return null;
}

/** Picks for you: what this person's activity suggests (events_for_you), topped up from their onboarding interests. */
export async function getPicks(interests: Interest[], limit = 10): Promise<EventItem[]> {
  const from = new Date();
  const to = new Date(from.getTime() + 30 * 86_400_000);
  const learned = await getForYou({ from, to }, limit).catch(() => [] as EventItem[]);
  if (learned.length >= limit || !interests.length) return learned;
  const slugs = [...new Set(interests.flatMap((i) => INTERESTS[i] ?? []))];
  const { data: cats } = await supabase.from('categories').select('id, slug').in('slug', slugs);
  const byInterest = await getEvents({ from, to, kinds: ['event'], categoryIds: (cats ?? []).map((c) => c.id), orderBy: 'popular', limit: 40 });
  const seen = new Set(learned.map((e) => e.id));
  const titles = new Set(learned.map((e) => e.title));
  return [...learned, ...byInterest.filter((e) => !seen.has(e.id) && !titles.has(e.title) && titles.add(e.title))].slice(0, limit);
}

/** "Camp Dearborn, H9MC+C7, 1700 General Motors Rd, Milford, MI 48380, USA" → the same without the plus-code and country. */
export function cleanAddress(a: string | null | undefined): string | null {
  if (!a) return null;
  return a
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x && !/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}$/i.test(x) && !/^(USA|United States)$/i.test(x))
    .join(', ');
}

/** The town in an address: the part before "MI 48xxx". */
export function townOf(a: string | null | undefined): string | null {
  const parts = cleanAddress(a)?.split(', ') ?? [];
  const i = parts.findIndex((x) => /^MI\b/.test(x));
  return i > 0 ? parts[i - 1] : null;
}

/** Venue and organizer names, price and registration lines in the current language (English until translated). */
export function eventFacts(e: EventItem) {
  const ar = getLang() === 'ar';
  return {
    venue: (ar && e.venue?.name_ar) || e.venue?.name || e.location_text?.split(',')[0] || null,
    city: e.venue?.city ?? townOf(e.venue?.address ?? e.location_text),
    address: cleanAddress(e.venue?.address ?? e.location_text),
    offMap: !!e.venue?.off_map,
    parking: (ar && e.venue?.parking_text_ar) || e.venue?.parking_text || null,
    organizer: (ar && e.organizer?.name_ar) || e.organizer?.name || e.organizer_name || null,
    price: e.is_free ? t('common.free') : (ar && e.price_text_ar) || e.price_text || null,
    registration: (ar && e.registration_text_ar) || e.registration_text || null,
    /** Arabic is showing the English text (no translation yet): screens add a small "EN" tag. */
    untranslated: ar && !e.description_ar && !!e.description,
  };
}
