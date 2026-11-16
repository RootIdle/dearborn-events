/**
 * The social layer (docs/v2-spec 02 §11): friends, friends going, follows, crew plans, posts, walls, check-ins,
 * vibe and the Passport. Every rule (friendship, blocks, privacy, teen limits, caps) is enforced by the database
 * functions in supabase/migrations/20261114030000_v2_social.sql; this file only calls them.
 */
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import type { FriendsGoing } from '@/components/event-card';
import { t } from '@/i18n';
import { bytes, fileId } from '@/lib/avatar';
import { supabase } from '@/lib/supabase';

export type Person = { id: string; name: string; username: string | null; avatar_url: string | null };

function fail(error: { message: string; hint?: string | null } | null) {
  if (error) throw Object.assign(new Error(error.message), { hint: error.hint ?? null });
}

async function signedIn(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return !!data.session;
}

// ---------------------------------------------------------------------------
// Friends going and the event page
// ---------------------------------------------------------------------------

export async function getFriendsGoing(eventIds: string[]): Promise<Map<string, FriendsGoing>> {
  if (!eventIds.length || !(await signedIn())) return new Map();
  const { data, error } = await supabase.rpc('friends_going', { p_event_ids: eventIds });
  if (error) return new Map();
  return new Map(((data ?? []) as { event_id: string; friend_count: number; people: Person[] }[]).map((r) => [r.event_id, { people: r.people ?? [], count: r.friend_count }]));
}

export type Vibe = { reports: number; ago: string; crowd: string; line: string; energy: string };
export type EventSocial = {
  friends: Person[];
  friendCount: number;
  vibe: Vibe | null;
  wallCount: number;
  checkedIn: boolean;
  live: boolean;
  following: boolean;
};

const level = (kind: 'crowd' | 'line' | 'energy', v: number) => t(`vibe.${kind}${Math.min(5, Math.max(1, Math.round(v)))}` as never);

export async function getEventSocial(eventId: string): Promise<EventSocial> {
  const { data, error } = await supabase.rpc('event_social', { p_event: eventId });
  const d = (error ? null : data) as {
    friends: Person[];
    friend_count: number;
    vibe: { reports: number; latest: string; crowd: number; line: number; energy: number } | null;
    wall_count: number;
    checked_in: boolean;
    live: boolean;
    following: boolean;
  } | null;
  if (!d) return { friends: [], friendCount: 0, vibe: null, wallCount: 0, checkedIn: false, live: false, following: false };
  const mins = d.vibe ? Math.max(1, Math.round((Date.now() - new Date(d.vibe.latest).getTime()) / 60_000)) : 0;
  return {
    friends: d.friends ?? [],
    friendCount: d.friend_count ?? 0,
    vibe: d.vibe
      ? { reports: d.vibe.reports, ago: t('vibe.minutesAgo', { count: mins }), crowd: level('crowd', d.vibe.crowd), line: level('line', d.vibe.line), energy: level('energy', d.vibe.energy) }
      : null,
    wallCount: d.wall_count ?? 0,
    checkedIn: d.checked_in,
    live: d.live,
    following: d.following,
  };
}

/** Follow an organizer (for "New from organizers you follow"). Signed-out people go to sign in. */
export function useFollow(organizerId: number | null) {
  const [following, setFollowing] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (organizerId == null) return;
    supabase
      .from('organizer_follows')
      .select('organizer_id')
      .eq('organizer_id', organizerId)
      .maybeSingle()
      .then(({ data }) => !cancelled && setFollowing(!!data));
    return () => {
      cancelled = true;
    };
  }, [organizerId]);
  const toggle = useCallback(async () => {
    if (organizerId == null) return;
    if (!(await signedIn())) {
      router.push('/sign-in');
      return;
    }
    setFollowing((f) => !f);
    const { data, error } = await supabase.rpc('toggle_follow', { p_organizer: organizerId });
    if (error) setFollowing((f) => !f);
    else setFollowing(!!data);
  }, [organizerId]);
  return { following, toggle, available: organizerId != null };
}

export function startPlan(eventId: string) {
  router.push({ pathname: '/plans/new', params: { event: eventId } });
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export type Relation = 'friend' | 'requested' | 'incoming' | 'none';

export async function searchPeople(q: string): Promise<(Person & { relation: Relation })[]> {
  if (q.trim().replace(/^@/, '').length < 2) return [];
  const { data, error } = await supabase.rpc('search_people', { p_q: q, p_limit: 20 });
  fail(error);
  return ((data ?? []) as { id: string; username: string; avatar_url: string | null; relation: Relation }[]).map((r) => ({
    id: r.id,
    username: r.username,
    name: `@${r.username}`,
    avatar_url: r.avatar_url,
    relation: r.relation,
  }));
}

export type MyPeople = { friends: Person[]; incoming: Person[]; outgoing: Person[]; blocked: Person[] };

export async function getMyPeople(): Promise<MyPeople> {
  if (!(await signedIn())) return { friends: [], incoming: [], outgoing: [], blocked: [] };
  const { data, error } = await supabase.rpc('my_people');
  fail(error);
  return data as MyPeople;
}

export async function sendFriendRequest(userId: string): Promise<'friend' | 'requested'> {
  const { data, error } = await supabase.rpc('send_friend_request', { p_user: userId });
  fail(error);
  return data as 'friend' | 'requested';
}
export async function respondFriendRequest(userId: string, accept: boolean) {
  fail((await supabase.rpc('respond_friend_request', { p_user: userId, p_accept: accept })).error);
}
export async function removeFriend(userId: string) {
  fail((await supabase.rpc('remove_friend', { p_user: userId })).error);
}
export async function blockUser(userId: string) {
  fail((await supabase.rpc('block_user', { p_user: userId })).error);
}
export async function unblockUser(userId: string) {
  fail((await supabase.rpc('unblock_user', { p_user: userId })).error);
}
export async function setMute(userId: string, on: boolean) {
  fail((await supabase.rpc('set_mute', { p_user: userId, p_on: on })).error);
}

// ---------------------------------------------------------------------------
// Crew plans
// ---------------------------------------------------------------------------

export type PlanOption = { id: string; event_id: string; starts_at: string | null; votes: number; mine: boolean };
export type Ride = { id: string; driver: Person; seats: number; note: string | null; riders: Person[]; mine: boolean; taken: boolean };
export type Plan = {
  id: string;
  title: string;
  closes_at: string;
  locked_option_id: string | null;
  locked_at: string | null;
  meetup_text: string | null;
  owner: Person;
  is_owner: boolean;
  teen: boolean;
  options: PlanOption[];
  members: (Person & { joined: boolean; reply?: 'in' | 'late' | 'out' | null; status?: RollStatus | null; status_at?: string | null; me?: boolean })[];
  rides: Ride[];
};
export type PlanSummary = {
  id: string;
  title: string;
  closes_at: string;
  locked: boolean;
  owner: Person;
  joined: boolean;
  event_ids: string[];
  winner_event_id: string | null;
  members: number;
};

export async function createPlan(title: string, closesAt: Date, options: { event_id: string; starts_at?: string | null }[], invite: string[]): Promise<string> {
  const { data, error } = await supabase.rpc('create_plan', { p_title: title, p_closes_at: closesAt.toISOString(), p_options: options, p_invite: invite });
  fail(error);
  return data as string;
}
export async function getPlan(id: string): Promise<Plan | null> {
  const { data, error } = await supabase.rpc('plan_detail', { p_plan: id });
  fail(error);
  return (data as Plan) ?? null;
}
export async function getMyPlans(): Promise<PlanSummary[]> {
  if (!(await signedIn())) return [];
  const { data, error } = await supabase.rpc('my_plans');
  fail(error);
  return (data ?? []) as PlanSummary[];
}
export async function votePlan(planId: string, optionId: string) {
  fail((await supabase.rpc('vote_plan', { p_plan: planId, p_option: optionId })).error);
}
export async function lockPlan(planId: string, optionId?: string) {
  fail((await supabase.rpc('lock_plan', { p_plan: planId, p_option: optionId ?? null })).error);
}
export async function joinPlan(planId: string, join: boolean) {
  fail((await supabase.rpc('join_plan', { p_plan: planId, p_join: join })).error);
}
export async function setMeetup(planId: string, text: string) {
  fail((await supabase.rpc('set_meetup', { p_plan: planId, p_text: text })).error);
}
export async function offerRide(planId: string, seats: number, note?: string) {
  fail((await supabase.rpc('offer_ride', { p_plan: planId, p_seats: seats, p_note: note ?? null })).error);
}
export type RollStatus = 'ready' | 'on_way' | 'here' | 'late';
/** Roll call: where I'm at for this plan. Resolves true when everyone is here (the crew stamp was awarded). */
export async function setPlanStatus(planId: string, status: RollStatus): Promise<boolean> {
  const { data, error } = await supabase.rpc('set_plan_status', { p_plan: planId, p_status: status });
  fail(error);
  return !!data;
}
export async function claimSeat(rideId: string, take: boolean) {
  fail((await supabase.rpc('claim_seat', { p_ride: rideId, p_take: take })).error);
}
export async function inviteToPlan(planId: string, users: string[]) {
  fail((await supabase.rpc('invite_to_plan', { p_plan: planId, p_users: users })).error);
}

// ---------------------------------------------------------------------------
// Posts, Moments, walls, Circle
// ---------------------------------------------------------------------------

export type Post = {
  id: string;
  scope: 'circle' | 'event_wall' | 'moment';
  author: Person;
  is_mine: boolean;
  body: string | null;
  media_path: string | null;
  pinned: boolean;
  event_id: string | null;
  created_at: string;
  expires_at: string | null;
  like_count?: number;
  liked?: boolean;
};

export function momentUrl(path: string): string {
  return supabase.storage.from('moments').getPublicUrl(path).data.publicUrl;
}

/** Uploads a photo (base64 JPEG) for a Moment; returns its storage path. */
export async function uploadMoment(base64: string): Promise<string> {
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) throw new Error(t('ev.signInFriends'));
  const path = `${s.session.user.id}/${fileId()}.jpg`;
  const { error } = await supabase.storage.from('moments').upload(path, bytes(base64), { contentType: 'image/jpeg' });
  fail(error);
  return path;
}

export async function createPost(scope: Post['scope'], body: string, eventId?: string | null, mediaPath?: string | null): Promise<string> {
  const { data, error } = await supabase.rpc('create_post', { p_scope: scope, p_body: body, p_event: eventId ?? null, p_media: mediaPath ?? null });
  fail(error);
  return data as string;
}
export async function togglePostLike(id: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('toggle_post_like', { p_post: id });
  fail(error);
  return !!data;
}
export async function deletePost(id: string) {
  fail((await supabase.rpc('delete_post', { p_post: id })).error);
}
export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other';
export async function reportPost(id: string, reason: ReportReason) {
  fail((await supabase.rpc('report_post', { p_post: id, p_reason: reason })).error);
}
export async function pinPost(id: string, on: boolean) {
  fail((await supabase.rpc('pin_post', { p_post: id, p_on: on })).error);
}
/** The wall, or null when it's locked (no RSVP). */
export async function getWall(eventId: string): Promise<Post[] | null> {
  const { data, error } = await supabase.rpc('event_wall', { p_event: eventId, p_limit: 60 });
  fail(error);
  return (data as Post[] | null) ?? null;
}

export type FeedItem = {
  kind: 'going' | 'checkin' | 'stamp' | 'plan' | 'post' | 'moment';
  person: Person;
  event_id: string | null;
  ref: string | null;
  at: string;
  extra: (Partial<Post> & { name?: string; name_ar?: string; code?: string; title?: string; locked?: boolean }) | null;
};

export async function getCircleFeed(): Promise<FeedItem[]> {
  if (!(await signedIn())) return [];
  const { data, error } = await supabase.rpc('circle_feed', { p_limit: 50 });
  fail(error);
  return (data ?? []) as FeedItem[];
}

// ---------------------------------------------------------------------------
// Check-ins, vibe, Passport
// ---------------------------------------------------------------------------

export type CheckInResult = 'ok' | 'already' | 'too_far' | 'not_live' | 'no_location' | 'denied';

/** Uses the phone's location once, only now (no background tracking). Friends see the event, never coordinates. */
export async function checkIn(eventId: string): Promise<CheckInResult> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') return 'denied';
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const { data, error } = await supabase.rpc('check_in', { p_event: eventId, p_lat: pos.coords.latitude, p_lng: pos.coords.longitude });
  fail(error);
  return data as CheckInResult;
}

export async function reportVibe(eventId: string, crowd: number, line: number, energy: number) {
  fail((await supabase.rpc('report_vibe', { p_event: eventId, p_crowd: crowd, p_line: line, p_energy: energy })).error);
}

export type Stamp = { code: string; name: string; name_ar: string; kind: 'neighborhood' | 'season' | 'holiday' | 'milestone' | 'place'; short: string; color: string; limited: boolean; earned_at: string | null; visits: number | null };
export type Passport = {
  events: number;
  /** Places visited at least once, of all places. */
  places: number;
  places_total: number;
  place_visits: number;
  streak_months: number;
  stamps: Stamp[];
  leaderboard: (Person & { pts: number; me: boolean; place?: number; friend?: boolean })[];
  my_place?: number | null;
  my_pts?: number;
  opted_out?: boolean;
};

export async function getPassport(): Promise<Passport | null> {
  if (!(await signedIn())) return null;
  const { data, error } = await supabase.rpc('my_passport');
  fail(error);
  return data as Passport;
}

/** Levels every 5 check-ins (events and places together). Names are the passport's ladder. */
export const LEVELS = ['newcomer', 'explorer', 'regular', 'insider', 'local', 'legend'] as const;
export function levelOf(events: number) {
  const i = Math.min(LEVELS.length - 1, Math.floor(events / 5));
  const next = i + 1 < LEVELS.length ? LEVELS[i + 1] : null;
  return { level: i + 1, key: LEVELS[i], next, toGo: next ? (i + 1) * 5 - events : 0, progress: next ? (events % 5) / 5 : 1 };
}
