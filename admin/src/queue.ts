import { supabase } from './supabase';

type Dated = { starts_at?: string | null; ends_at?: string | null; sessions?: { starts_at: string; ends_at: string | null }[] | null };

/** Over, with no date still to come: its own date and every one of its dates have ended. */
export function isPast(e: Dated | null | undefined, now = Date.now()): boolean {
  if (!e?.starts_at) return false;
  const ends = [e.ends_at ?? e.starts_at, ...(e.sessions ?? []).map((s) => s.ends_at ?? s.starts_at)];
  return ends.every((d) => d && Date.parse(d) < now);
}

/** Pending fixes and drafts for events still to come (past ones sit in the queue's Past events section). */
export async function countUpcomingQueue(): Promise<{ fixes: number; drafts: number }> {
  const [c, d] = await Promise.all([
    supabase.from('event_corrections').select('event:events(starts_at, ends_at, sessions)').eq('status', 'pending').returns<{ event: Dated | null }[]>(),
    supabase.from('event_candidates').select('extracted').eq('status', 'pending').returns<{ extracted: Dated | null }[]>(),
  ]);
  return {
    fixes: (c.data ?? []).filter((x) => !isPast(x.event)).length,
    drafts: (d.data ?? []).filter((x) => !isPast(x.extracted)).length,
  };
}
