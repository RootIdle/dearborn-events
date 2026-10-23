import type { SupabaseClient } from '@supabase/supabase-js';

import { normalizeText } from './normalize.js';

const STOP = new Set(['dearborn', 'city', 'of', 'and', 'event', 'events', 'annual', 'the', 'at', 'in', 'for', 'a', 'an', 'to', 'up', 'on', 'meeting', 'meets', 'begins', 'session', 'am', 'pm', 'canceled', 'cancelled', 'postponed']);

const MONTHS = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*$/;

/** Content words only: no stopwords, numbers or month names; light plural stemming ("weekends" → "weekend"). */
function tokens(title: string): Set<string> {
  return new Set(
    normalizeText(title)
      .split(' ')
      .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+(st|nd|rd|th)?$/.test(w) && !MONTHS.test(w))
      .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)),
  );
}

/**
 * Two-way agreement, 0–1: the lower of "share of A's words in B" and "share of B's words in A".
 * Stricter than titleSimilarity, so a generic page ("Christmas Eve") doesn't match a specific notice
 * ("Christmas Eve (DISC Closed)"): 1.0 one way, 0.5 the other.
 */
export function titleAgreement(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  const share = (x: Set<string>, y: Set<string>) => [...x].filter((w) => y.has(w)).length / x.size;
  return Math.min(share(ta, tb), share(tb, ta));
}

/**
 * How well two event titles agree, 0–1: share of the shorter title's words found in the longer one.
 * "Haunted Trail" vs "Haunted Trail at Camp Dearborn 2026" → 1.0; "City Council" vs "Library Commission" → 0.
 */
export function titleSimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  const [small, big] = ta.size <= tb.size ? [ta, tb] : [tb, ta];
  let hit = 0;
  for (const w of small) if (big.has(w)) hit++;
  return hit / small.size;
}

/** Calendar events (any non-Instagram source) on the post's dates whose titles match it. */
export async function findCalendarMatches(
  db: SupabaseClient,
  post: { title: string; starts_at: string; ends_at: string | null },
): Promise<{ id: string; title: string; image_url: string | null }[]> {
  const day = 86_400_000;
  const from = new Date(new Date(post.starts_at).getTime() - day).toISOString();
  const to = new Date(new Date(post.ends_at ?? post.starts_at).getTime() + day).toISOString();
  const { data, error } = await db
    .from('events')
    .select('id, title, image_url, source:sources!inner(slug)')
    .gte('starts_at', from)
    .lte('starts_at', to)
    .neq('source.slug', 'instagram');
  if (error) throw error;
  return (data ?? []).filter((e) => titleSimilarity(e.title, post.title) >= 0.75);
}
