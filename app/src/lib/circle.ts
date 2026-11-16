/**
 * The Circle: your people (up to 25, mutual: a request or an invite link, then accept), plans you vote on
 * together, and reports. Every rule (the 25 cap, bans, blocks, reports hiding at 3) is enforced by the database
 * (supabase/migrations/20261115000000_circle_pulse.sql).
 */
import { Alert, Share } from 'react-native';

import { App } from '@/constants/app';
import { intlLocale, t } from '@/i18n';
import { supabase } from '@/lib/supabase';
import type { Person, PlanOption } from '@/lib/social';

function fail(error: { message: string; hint?: string | null } | null) {
  if (error) throw Object.assign(new Error(error.message), { hint: error.hint ?? null });
}

export const CIRCLE_MAX = 25;

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export type ContentReason = 'spam' | 'harassment' | 'inappropriate' | 'false' | 'other';

export async function reportContent(type: 'plan' | 'user', id: string, reason: ContentReason) {
  fail((await supabase.rpc('report_content', { p_type: type, p_id: id, p_reason: reason })).error);
}

/** Pick a reason, then report. */
export function askReason(onPick: (r: ContentReason) => void) {
  const reasons: ContentReason[] = ['spam', 'harassment', 'inappropriate', 'false', 'other'];
  Alert.alert(t('cir.reasonTitle'), undefined, [
    ...reasons.map((r) => ({ text: t(`cir.reasons.${r === 'other' ? 'else' : r}` as never), onPress: () => onPick(r) })),
    { text: t('common.cancel'), style: 'cancel' as const },
  ]);
}

// ---------------------------------------------------------------------------
// The Circle tab
// ---------------------------------------------------------------------------

export type PlanReply = 'in' | 'late' | 'out';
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
export type CircleHome = {
  size: number;
  members: Person[];
  incoming: Person[];
  plans: CirclePlan[];
};

export async function getCircleHome(): Promise<CircleHome | null> {
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return null;
  const { data, error } = await supabase.rpc('circle_home');
  fail(error);
  return data as CircleHome;
}

/** "Fri 6 PM": when a plan's voting closes. */
export function closesLabel(iso: string): string {
  return new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Detroit' }).format(new Date(iso)).replace(':00', '');
}

// ---------------------------------------------------------------------------
// Invite links: exploredearborn.com/i/<code>, good for 7 days
// ---------------------------------------------------------------------------

export async function inviteLink(): Promise<string> {
  const { data, error } = await supabase.rpc('circle_invite_code');
  fail(error);
  return `https://${App.appDomain}/i/${data as string}`;
}

/** Share my invite link through the share sheet (Messages, WhatsApp...). */
export async function shareInvite(): Promise<void> {
  const url = await inviteLink();
  await Share.share({ message: t('cir.inviteShare', { url }) });
}

export type InviteInfo = { person: Person; valid: boolean; is_me: boolean; friends: boolean };
export async function getInvite(code: string): Promise<InviteInfo | null> {
  if (!/^[A-Za-z0-9]{8}$/.test(code ?? '')) return null;
  const { data, error } = await supabase.rpc('circle_invite_info', { p_code: code });
  fail(error);
  return (data as InviteInfo | null) ?? null;
}

export async function acceptInvite(code: string): Promise<Person> {
  const { data, error } = await supabase.rpc('accept_circle_invite', { p_code: code });
  fail(error);
  return data as Person;
}

// ---------------------------------------------------------------------------
// Plans: quick replies, rename, add an event
// ---------------------------------------------------------------------------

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
// The event page: is it already in one of my open plans, and which plans could take it
// ---------------------------------------------------------------------------

export type EventCircle = { open_plans: { id: string; title: string }[]; in_plan: boolean };

export async function getEventCircle(eventId: string): Promise<EventCircle | null> {
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return null;
  const { data, error } = await supabase.rpc('event_circle', { p_event: eventId });
  if (error) return null;
  return data as EventCircle;
}
