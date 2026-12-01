/**
 * The in-app Activity list (docs/v2-spec 03): every push also lands here, plus the ones held back by caps or
 * quiet hours. Rows are written by the database (friend requests, plan invites, friends going, stamps) and by
 * ingest/src/notify.ts (reminders, changes, weekly picks). Text is built here in the reader's language.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getLang, t } from '@/i18n';
import { supabase } from '@/lib/supabase';

export type ActivityRow = {
  id: string;
  type: string;
  cap_group: 'social' | 'utility' | 'promo' | 'exempt';
  payload: {
    person?: { name: string; avatar_url: string | null };
    count?: number;
    reply?: string;
    event?: { id: string; title: string; title_ar?: string | null };
    plan?: { id: string; title: string };
    stamp?: { name: string; name_ar: string };
    title?: string;
    body?: string;
    title_ar?: string;
    body_ar?: string;
  };
  link: string;
  pushed: boolean;
  read_at: string | null;
  created_at: string;
};

export async function getActivity(): Promise<ActivityRow[]> {
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return [];
  const { data, error } = await supabase.rpc('my_activity', { p_limit: 80 });
  if (error) throw new Error(error.message);
  return (data ?? []) as ActivityRow[];
}

export async function markAllRead() {
  await supabase.rpc('mark_activity_read', { p_ids: null });
}

/** The headline and line for a row, in the current language. */
export function activityText(a: ActivityRow): { title: string; body: string } {
  const ar = getLang() === 'ar';
  const p = a.payload;
  const who = p.person?.name ?? '';
  const ev = (ar && p.event?.title_ar) || p.event?.title || '';
  switch (a.type) {
    case 'friend_request':
      return { title: t('act.friendRequest', { name: who }), body: t('act.friendRequestSub') };
    case 'friend_accepted':
      return { title: t('act.friendAccepted', { name: who }), body: '' };
    case 'friends_going':
      return { title: p.count ? t('push.friendsGoingTitle', { name: who, count: p.count }) : t('act.friendGoing', { name: who }), body: ev };
    case 'plan_invite':
      return { title: t('push.planInvite', { name: who }), body: p.plan?.title ?? '' };
    case 'plan_joined':
      return { title: t(p.reply === 'late' ? 'act.planJoinedLate' : 'act.planJoined', { name: who }), body: p.plan?.title ?? '' };
    case 'plan_locked':
      return { title: t('plan.locked'), body: p.plan?.title ?? '' };
    case 'vote_closing':
      return { title: t('push.voteClosing'), body: p.plan?.title ?? '' };
    case 'stamp_earned':
      return { title: t('act.stamp'), body: (ar && p.stamp?.name_ar) || p.stamp?.name || '' };
    case 'reminder':
      return { title: t('push.reminderTitle', { event: ev }), body: '' };
    case 'event_changed':
      return { title: t('push.changedTitle', { event: ev }), body: t('ev.changedBanner') };
    case 'event_cancelled':
      return { title: t('push.cancelledTitle', { event: ev }), body: '' };
    default:
      return { title: (ar && p.title_ar) || p.title || '', body: (ar && p.body_ar) || p.body || ev };
  }
}

/** Unread count, refreshed whenever the screen showing it comes into focus. */
export function useUnreadActivity(): number {
  const [n, setN] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getActivity()
        .then((rows) => !cancelled && setN(rows.filter((r) => !r.read_at).length))
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, []),
  );
  return n;
}
