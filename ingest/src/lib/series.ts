import { createHash } from 'node:crypto';

import { alertRuleFor, normalizeText } from './normalize.js';

export type Session = { starts_at: string; ends_at: string | null; all_day: boolean; status: 'scheduled' | 'cancelled' };

type Dated = {
  external_uid: string;
  title: string;
  location_text: string | null;
  starts_at: Date;
  ends_at: Date | null;
  all_day: boolean;
  status: 'scheduled' | 'cancelled';
};

/** Same title at the same place, from the same feed: one event. */
export function seriesUid(e: Pick<Dated, 'title' | 'location_text'>): string {
  const key = `${normalizeText(e.title)}|${normalizeText(e.location_text ?? '')}`;
  return `series:${createHash('md5').update(key).digest('hex')}`;
}

/**
 * One listing per event: dates a feed lists separately (a show on Saturday and Sunday, a weekly class) become one
 * event whose sessions hold every date. The row carries its next session, so the feed files it under its next date,
 * and keeps a stable uid (series:…) so likes, saves and portal edits stay with it as dates pass.
 * `members` maps each per-date uid folded into a series to the series uid, so their old rows can be replaced.
 */
export function mergeSeries<T extends Dated>(events: T[], knownSeries: Set<string>, now: Date) {
  const merged: (T & { sessions: Session[] | null })[] = [];
  const members = new Map<string, string>();
  const groups = new Map<string, T[]>();
  for (const e of events) {
    // Closures and other alerts stay one per date: each gets its own alert.
    if (alertRuleFor(e.title)) {
      merged.push({ ...e, sessions: null });
      continue;
    }
    const uid = seriesUid(e);
    groups.set(uid, [...(groups.get(uid) ?? []), e]);
  }
  for (const [uid, list] of groups) {
    // A series down to its last date keeps its series row.
    if (list.length === 1 && !knownSeries.has(uid)) {
      merged.push({ ...list[0], sessions: null });
      continue;
    }
    list.sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime());
    const live = list.filter((e) => e.status === 'scheduled');
    const pool = live.length ? live : list;
    const next = pool.find((e) => (e.ends_at ?? e.starts_at).getTime() > now.getTime()) ?? pool[pool.length - 1];
    merged.push({
      ...next,
      external_uid: uid,
      status: live.length ? 'scheduled' : 'cancelled',
      sessions: list.map((e) => ({ starts_at: e.starts_at.toISOString(), ends_at: e.ends_at?.toISOString() ?? null, all_day: e.all_day, status: e.status })),
    });
    for (const e of list) if (e.external_uid !== uid) members.set(e.external_uid, uid);
  }
  return { merged, members };
}
