/**
 * The Circle (Desktop\Explore Dearborn\Social Circle Changes\circle\HANDOFF.md): Dearborn Pulse tips, the Circle
 * tab in one call, invite links, plan replies and reports. Every rule (expiry, "New tip" under 3 confirmations,
 * hiding at 3 "Not anymore" votes or 3 reports, one vote each, no voting on your own tip, rate limits, blocked
 * words, the 25-person circle, bans) is enforced by supabase/migrations/20261115000000_circle_pulse.sql.
 * Tips never carry anyone's location: they attach to an event.
 */
import type { SFSymbol } from 'expo-symbols';

import { App } from '@/constants/app';
import { intlLocale, t } from '@/i18n';
import { supabase } from '@/lib/supabase';
import type { Person, PlanOption } from '@/lib/social';

function fail(error: { message: string; hint?: string | null } | null) {
  if (error) throw Object.assign(new Error(error.message), { hint: error.hint ?? null });
}

// ---------------------------------------------------------------------------
// Tips
// ---------------------------------------------------------------------------

export const TIP_CATEGORIES = ['parking', 'wait', 'crowd', 'road', 'weather', 'sold_out'] as const;
export type TipCategory = (typeof TIP_CATEGORIES)[number];
export type CrowdLevel = 'quiet' | 'busy' | 'packed';

export const TIP_ICON: Record<TipCategory, SFSymbol> = {
  parking: 'parkingsign.circle.fill',
  wait: 'hourglass',
  crowd: 'person.3.fill',
  road: 'car.fill',
  weather: 'cloud.sun.fill',
  sold_out: 'tag.slash.fill',
};

export type Tip = {
  id: string;
  category: TipCategory;
  crowd_level: CrowdLevel | null;
  body: string;
  created_at: string;
  expires_at: string;
  /** 3 or more people said "Still true". */
  confirmed: boolean;
  /** The count, only once confirmed (under 3 shows "New tip"). */
  yes: number | null;
  mine: boolean;
  my_vote: 'yes' | 'no' | null;
  event_id: string | null;
  place: string | null;
  venue: string | null;
};

/** Live tips: one event's, or all of Dearborn. Confirmed first, then newest. */
export async function getPulse(eventId?: string | null, limit = 20): Promise<Tip[]> {
  const { data, error } = await supabase.rpc('pulse', { p_event: eventId ?? null, p_limit: limit });
  fail(error);
  return (data ?? []) as Tip[];
}

export async function getPulseCount(eventId: string): Promise<number> {
  const { data, error } = await supabase.rpc('pulse_count', { p_event: eventId });
  if (error) return 0;
  return (data as number) ?? 0;
}

/** Events a tip can go on right now (on now or starting within 6 hours). */
export async function getTipEventIds(): Promise<string[]> {
  const { data, error } = await supabase.rpc('tip_events', { p_limit: 40 });
  fail(error);
  return (data ?? []) as string[];
}

export async function postTip(eventId: string, category: TipCategory, body: string, crowd?: CrowdLevel | null): Promise<Tip> {
  const { data, error } = await supabase.rpc('post_tip', { p_event: eventId, p_category: category, p_body: body, p_crowd: crowd ?? null });
  fail(error);
  return data as Tip;
}

/** "Still true" or "Not anymore"; the same answer again takes the vote back. */
export async function voteTip(tip: Tip, value: 'yes' | 'no'): Promise<Tip> {
  const { data, error } = await supabase.rpc('vote_tip', { p_tip: tip.id, p_value: tip.my_vote === value ? null : value });
  fail(error);
  return data as Tip;
}

export async function deleteTip(id: string) {
  fail((await supabase.rpc('delete_tip', { p_tip: id })).error);
}

export async function blockTipAuthor(id: string) {
  fail((await supabase.rpc('block_tip_author', { p_tip: id })).error);
}

/** "Just now", "12 min ago", "2 hr ago". */
export function timeAgo(iso: string, now = Date.now()): string {
  const mins = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return t('cir.justNow');
  if (mins < 60) return t('cir.minAgo', { count: mins });
  return t('cir.hrAgo', { count: Math.floor(mins / 60) });
}

/** The category placeholder in the Share a tip sheet. */
export function tipPlaceholder(c: TipCategory): string {
  return t(`cir.ph.${c}` as never);
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export type ContentReason = 'spam' | 'harassment' | 'inappropriate' | 'false' | 'other';

export async function reportContent(type: 'tip' | 'plan' | 'user', id: string, reason: ContentReason) {
  fail((await supabase.rpc('report_content', { p_type: type, p_id: id, p_reason: reason })).error);
}

export async function reportTipAuthor(tipId: string, reason: ContentReason) {
  fail((await supabase.rpc('report_tip_author', { p_tip: tipId, p_reason: reason })).error);
}

// ---------------------------------------------------------------------------
// Guide level
// ---------------------------------------------------------------------------

export const GUIDE_LEVELS = [
  { key: 'newcomer', at: 0 },
  { key: 'guide', at: 5 },
  { key: 'insider', at: 10 },
  { key: 'legend', at: 25 },
] as const;
export type GuideKey = (typeof GUIDE_LEVELS)[number]['key'];
export type Guide = { this_month: number; best_month: number; tips_live: number };

export function guideLevel(confirmed: number) {
  const i = GUIDE_LEVELS.reduce((k, l, j) => (confirmed >= l.at ? j : k), 0);
  const next = GUIDE_LEVELS[i + 1] ?? null;
  return { level: GUIDE_LEVELS[i].key as GuideKey, next: next?.key ?? null, remaining: next ? next.at - confirmed : 0, progress: next ? (confirmed - GUIDE_LEVELS[i].at) / (next.at - GUIDE_LEVELS[i].at) : 1 };
}

// ---------------------------------------------------------------------------
// The Circle tab
// ---------------------------------------------------------------------------

export type CirclePlan = {
  id: string;
  title: string;
  closes_at: string;
  locked_option_id: string | null;
  owner: Person;
  is_owner: boolean;
  members: number;
  my_reply: PlanReply | null;
  options: PlanOption[];
};
export type CircleActivity = {
  kind: 'going' | 'saved' | 'plan' | 'tip_confirmed';
  person: Person;
  event_id: string | null;
  ref: string | null;
  at: string;
  title: string | null;
  yes: number | null;
};
export type CircleHome = {
  size: number;
  members: (Person & { weekend: boolean })[];
  going_out: number;
  incoming: Person[];
  plans: CirclePlan[];
  activity: CircleActivity[];
  guide: Guide;
};

export async function getCircleHome(): Promise<CircleHome | null> {
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return null;
  const { data, error } = await supabase.rpc('circle_home');
  fail(error);
  return data as CircleHome;
}

export const CIRCLE_MAX = 25;

// ---------------------------------------------------------------------------
// Invite links
// ---------------------------------------------------------------------------

export async function inviteLink(): Promise<string> {
  const { data, error } = await supabase.rpc('circle_invite_code');
  fail(error);
  return `https://${App.appDomain}/i/${data as string}`;
}

export type InviteInfo = { person: Person; valid: boolean; is_me: boolean; friends: boolean };
export async function getInvite(code: string): Promise<InviteInfo | null> {
  const { data, error } = await supabase.rpc('circle_invite_info', { p_code: code });
  fail(error);
  return (data as InviteInfo) ?? null;
}

export async function acceptInvite(code: string): Promise<Person> {
  const { data, error } = await supabase.rpc('accept_circle_invite', { p_code: code });
  fail(error);
  return data as Person;
}

// ---------------------------------------------------------------------------
// Plans: quick replies, rename, add an event
// ---------------------------------------------------------------------------

export type PlanReply = 'in' | 'late' | 'out';

export async function setPlanReply(planId: string, reply: PlanReply | null) {
  fail((await supabase.rpc('set_plan_reply', { p_plan: planId, p_reply: reply })).error);
}
export async function renamePlan(planId: string, title: string) {
  fail((await supabase.rpc('rename_plan', { p_plan: planId, p_title: title })).error);
}
export async function addPlanOption(planId: string, eventId: string) {
  fail((await supabase.rpc('add_plan_option', { p_plan: planId, p_event: eventId })).error);
}

// ---------------------------------------------------------------------------
// The event page
// ---------------------------------------------------------------------------

export type EventCircle = {
  count: number;
  people: Person[];
  context: 'going' | 'saved' | 'voting' | null;
  voting_closes: string | null;
  open_plans: { id: string; title: string }[];
  in_plan: boolean;
};

export async function getEventCircle(eventId: string): Promise<EventCircle | null> {
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return null;
  const { data, error } = await supabase.rpc('event_circle', { p_event: eventId });
  if (error) return null;
  return data as EventCircle;
}

/** Share my invite link through the share sheet (Messages, WhatsApp...). */
export async function shareInvite(): Promise<void> {
  const { Share } = await import('react-native');
  const url = await inviteLink();
  await Share.share({ message: t('cir.inviteShare', { url }), url });
}

/** "Fri 6 PM": when a plan's voting closes. */
export function closesLabel(iso: string): string {
  return new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Detroit' }).format(new Date(iso)).replace(':00', '');
}
