import { createHash } from 'node:crypto';

import { alertRuleFor, normalizeText } from './normalize.js';

/** One date of an event. `label` names a date that's special ("Preview Party", "Opens"). */
export type Session = { starts_at: string; ends_at: string | null; all_day: boolean; status: 'scheduled' | 'cancelled'; label?: string };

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
 * Words a calendar adds to one date of an event ("Festival of Trees Opens", "… Preview Party", "… Final Day").
 * Only folded in when the feed also lists the event under its plain title, so "Spring Gala" stays as it is.
 */
const MARKER =
  /\s*[-–—:|]?\s*\b(grand opening|opening (?:day|night)|opens|begins|starts|kick-?off|preview (?:party|gala|night)|preview|final (?:day|weekend)|last day|closing (?:day|night)|closes|ends|day \d+)\s*$/i;

function splitMarker(title: string): { core: string; label: string } | null {
  const m = title.match(MARKER);
  if (!m || m.index === undefined || m.index < 3) return null;
  const label = m[1].replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return { core: title.slice(0, m.index).trim(), label };
}

type Member<T> = { e: T; label?: string };
type Group<T> = { uid: string; title: string; location: string | null; members: Member<T>[] };

/**
 * One listing per event: dates a feed lists separately (a show on Saturday and Sunday, a weekly class, a festival
 * whose calendar has "Opens", "Preview Party" and plain dates) become one event whose sessions hold every date.
 * The row carries its next session, so the feed files it under its next date, and keeps a stable uid (series:…)
 * so likes, saves and portal edits stay with it as dates pass.
 * `members` maps each per-date uid folded into a series to the series uid, so their old rows can be replaced.
 */
export function mergeSeries<T extends Dated>(events: T[], knownSeries: Set<string>, now: Date) {
  const merged: (T & { sessions: Session[] | null })[] = [];
  const members = new Map<string, string>();
  const groups = new Map<string, Group<T>>();
  for (const e of events) {
    // Closures and other alerts stay one per date: each gets its own alert.
    if (alertRuleFor(e.title)) {
      merged.push({ ...e, sessions: null });
      continue;
    }
    const uid = seriesUid(e);
    const g = groups.get(uid) ?? { uid, title: e.title, location: e.location_text, members: [] };
    g.members.push({ e });
    groups.set(uid, g);
  }

  // Groups by plain title, for folding in the dates listed with a marker or without a place.
  const byTitle = new Map<string, Group<T>[]>();
  for (const g of groups.values()) {
    const key = normalizeText(g.title);
    byTitle.set(key, [...(byTitle.get(key) ?? []), g]);
  }
  /** The one group with this title (at this place, when there is one); none when it's ambiguous. */
  const target = (title: string, location: string | null): Group<T> | null => {
    const same = (byTitle.get(normalizeText(title)) ?? []).filter((g) => g.location);
    const here = location ? same.filter((g) => normalizeText(g.location!) === normalizeText(location)) : same;
    return here.length === 1 ? here[0] : null;
  };
  for (const g of [...groups.values()]) {
    const marked = splitMarker(g.title);
    const into = marked ? target(marked.core, g.location) : !g.location ? target(g.title, null) : null;
    if (!into || into === g) continue;
    into.members.push(...g.members.map((m) => ({ e: m.e, label: marked?.label })));
    groups.delete(g.uid);
  }

  for (const g of groups.values()) {
    const list = g.members;
    // A series down to its last date keeps its series row.
    if (list.length === 1 && !knownSeries.has(g.uid)) {
      merged.push({ ...list[0].e, sessions: null });
      continue;
    }
    list.sort((a, b) => a.e.starts_at.getTime() - b.e.starts_at.getTime());
    const live = list.filter((m) => m.e.status === 'scheduled');
    const pool = live.length ? live : list;
    const next = (pool.find((m) => (m.e.ends_at ?? m.e.starts_at).getTime() > now.getTime()) ?? pool[pool.length - 1]).e;
    // The plain title and the group's place, whichever date is next.
    const plain = list.find((m) => !m.label && m.e.location_text)?.e ?? next;
    merged.push({
      ...next,
      title: plain.title,
      location_text: next.location_text ?? g.location,
      external_uid: g.uid,
      status: live.length ? 'scheduled' : 'cancelled',
      sessions: list.map(({ e, label }) => ({
        starts_at: e.starts_at.toISOString(),
        ends_at: e.ends_at?.toISOString() ?? null,
        all_day: e.all_day,
        status: e.status,
        ...(label ? { label } : {}),
      })),
    });
    for (const { e } of list) if (e.external_uid !== g.uid) members.set(e.external_uid, g.uid);
  }
  return { merged, members };
}
