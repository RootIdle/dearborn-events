import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/lib/auth';
import { showFailure } from '@/lib/failure';
import { supabase } from '@/lib/supabase';

export type RsvpStatus = 'interested' | 'going';

const PRIVATE_KEY = 'rsvp.private-default';

/** Settings: new RSVPs start private (friends never see them). Teens start private either way. */
export async function getRsvpPrivateDefault(): Promise<boolean> {
  return (await AsyncStorage.getItem(PRIVATE_KEY).catch(() => null)) === '1';
}
export function setRsvpPrivateDefault(on: boolean) {
  AsyncStorage.setItem(PRIVATE_KEY, on ? '1' : '0').catch(() => {});
}

function isTeen(birthYear: number | null | undefined): boolean {
  return !!birthYear && new Date().getFullYear() - birthYear < 18;
}

type SavedContextValue = {
  /** eventId → the signed-in user's RSVP. */
  statuses: Map<string, RsvpStatus>;
  /** Bumps whenever an RSVP changes, so screens can refetch counts and lists. */
  version: number;
  /** Set or clear (null) an RSVP. Sends signed-out users to sign in. Resolves false if it didn't stick. */
  setStatus: (eventId: string, status: RsvpStatus | null) => Promise<boolean>;
  /** Heart button: Interested on, or clear whatever is set. */
  toggle: (eventId: string) => void;
};

const SavedContext = createContext<SavedContextValue>({
  statuses: new Map(),
  version: 0,
  setStatus: async () => false,
  toggle: () => {},
});

export function SavedProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const userId = user?.id ?? null;
  const [statuses, setStatuses] = useState<Map<string, RsvpStatus>>(new Map());
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      Promise.resolve().then(() => !cancelled && setStatuses(new Map()));
      return;
    }
    supabase
      .from('saved_events')
      .select('event_id, status')
      .then(({ data }) => !cancelled && setStatuses(new Map((data ?? []).map((r) => [r.event_id, r.status as RsvpStatus]))));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setStatus = useCallback(
    async (eventId: string, status: RsvpStatus | null) => {
      if (!userId) {
        router.push('/sign-in');
        return false;
      }
      const previous = statuses.get(eventId) ?? null;
      if (previous === status) return true;
      Haptics.impactAsync(status ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});

      // Optimistic update; roll back if the write fails.
      const apply = (s: RsvpStatus | null) =>
        setStatuses((prev) => {
          const next = new Map(prev);
          if (s) next.set(eventId, s);
          else next.delete(eventId);
          return next;
        });
      apply(status);

      // A new RSVP takes the privacy default; changing Interested to Going keeps whatever was chosen.
      const visibility = previous ? undefined : (await getRsvpPrivateDefault()) || isTeen(profile?.birth_year) ? 'private' : 'friends';
      const { error } = status
        ? await supabase
            .from('saved_events')
            .upsert({ user_id: userId, event_id: eventId, status, updated_at: new Date().toISOString(), ...(visibility ? { visibility } : {}) })
        : await supabase.from('saved_events').delete().eq('user_id', userId).eq('event_id', eventId);
      if (error) {
        apply(previous);
        showFailure(error);
        return false;
      }
      setVersion((v) => v + 1);
      return true;
    },
    [userId, statuses, profile?.birth_year],
  );

  const toggle = useCallback(
    (eventId: string) => void setStatus(eventId, statuses.has(eventId) ? null : 'interested'),
    [setStatus, statuses],
  );

  const value = useMemo(() => ({ statuses, version, setStatus, toggle }), [statuses, version, setStatus, toggle]);
  return <SavedContext value={value}>{children}</SavedContext>;
}

export function useSaved() {
  return use(SavedContext);
}
