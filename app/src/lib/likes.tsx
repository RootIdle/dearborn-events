import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/lib/auth';
import { getDeviceId } from '@/lib/device-id';
import { supabase } from '@/lib/supabase';

type LikesContextValue = {
  liked: Set<string>;
  /** Count shown for an event: its loaded count adjusted for likes toggled since it loaded. */
  countFor: (eventId: string, loadedCount: number) => number;
  toggleLike: (eventId: string) => void;
};

const LikesContext = createContext<LikesContextValue>({ liked: new Set(), countFor: (_, n) => n, toggleLike: () => {} });

/**
 * Hearts on events. Liking needs an account; guests are sent to sign in.
 */
export function LikesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [liked, setLiked] = useState<Set<string>>(new Set());
  // eventId → how this session's toggles changed the count (+1 / -1), so cards update instantly.
  const [delta, setDelta] = useState<Map<string, number>>(new Map());

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      Promise.resolve().then(() => !cancelled && setLiked(new Set()));
      return;
    }
    getDeviceId()
      .then((p_device_id) => supabase.rpc('my_likes', { p_device_id }))
      .then(({ data }) => {
        if (cancelled) return;
        setLiked(new Set((data ?? []) as string[]));
        setDelta(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const toggleLike = useCallback(
    (eventId: string) => {
      if (!userId) {
        router.push('/sign-in');
        return;
      }
      const wasLiked = liked.has(eventId);
      const apply = (on: boolean) => {
        setLiked((prev) => {
          const next = new Set(prev);
          if (on) next.add(eventId);
          else next.delete(eventId);
          return next;
        });
        setDelta((prev) => new Map(prev).set(eventId, (prev.get(eventId) ?? 0) + (on ? 1 : -1)));
      };
      apply(!wasLiked);
      if (!wasLiked) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      getDeviceId()
        .then((p_device_id) => supabase.rpc('toggle_like', { p_event_id: eventId, p_device_id }))
        .then(({ error }) => error && apply(wasLiked))
        .catch(() => apply(wasLiked));
    },
    [liked, userId],
  );

  const countFor = useCallback((eventId: string, loadedCount: number) => Math.max(0, loadedCount + (delta.get(eventId) ?? 0)), [delta]);

  const value = useMemo(() => ({ liked, countFor, toggleLike }), [liked, countFor, toggleLike]);
  return <LikesContext value={value}>{children}</LikesContext>;
}

export function useLikes() {
  return use(LikesContext);
}
