import ical, { type VEvent } from 'node-ical';

import {
  categorize, dedupeHash, detroitWallTimeToUtc, isCancelledTitle, stripStatusPrefix,
} from '../lib/normalize.js';

export type NormalizedEvent = {
  external_uid: string;
  title: string;
  description: string | null;
  starts_at: Date;
  ends_at: Date | null;
  all_day: boolean;
  location_text: string | null;
  category_slug: string;
  url: string | null;
  status: 'scheduled' | 'cancelled';
  dedupe_hash: string;
};

/** node-ical returns either a plain string or { val, params } for text properties. */
function text(v: unknown): string | null {
  if (v == null) return null;
  const s = typeof v === 'string' ? v : typeof v === 'object' && 'val' in v ? String((v as { val: unknown }).val) : String(v);
  const cleaned = s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
  return cleaned || null;
}

/** Date-only values come back as local-midnight Dates; re-anchor them to midnight in Detroit. */
function allDayToUtc(d: Date): Date {
  return detroitWallTimeToUtc(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export async function fetchIcalEvents(url: string, window: { from: Date; to: Date }): Promise<NormalizedEvent[]> {
  const res = await fetch(url, { headers: { 'User-Agent': 'dearborn-events-ingest/0.1' } });
  if (!res.ok) throw new Error(`Feed fetch failed: ${res.status} ${res.statusText}`);
  const parsed = ical.sync.parseICS(await res.text());

  const out: NormalizedEvent[] = [];
  for (const item of Object.values(parsed)) {
    if (!item || item.type !== 'VEVENT') continue;
    const base = item as VEvent;
    // Overrides are folded into their base event's expansion.
    if (base.recurrenceid) continue;

    const instances = ical.expandRecurringEvent(base, { ...window, expandOngoing: true });
    for (const inst of instances) {
      const ev = inst.event;
      const rawTitle = text(inst.summary) ?? text(ev.summary);
      if (!rawTitle) continue;

      const startsAt = inst.isFullDay ? allDayToUtc(inst.start) : new Date(inst.start);
      const endsAt = inst.end ? (inst.isFullDay ? allDayToUtc(inst.end) : new Date(inst.end)) : null;
      const title = stripStatusPrefix(rawTitle);
      const description = text(ev.description);
      const location = text(ev.location);
      const cancelled = isCancelledTitle(rawTitle) || ev.status === 'CANCELLED';

      out.push({
        external_uid: inst.isRecurring ? `${base.uid}#${startsAt.toISOString()}` : base.uid,
        title,
        description,
        starts_at: startsAt,
        ends_at: endsAt,
        all_day: inst.isFullDay,
        location_text: location,
        category_slug: categorize(title, description),
        url: typeof ev.url === 'string' ? ev.url : null,
        status: cancelled ? 'cancelled' : 'scheduled',
        dedupe_hash: dedupeHash(title, startsAt, location),
      });
    }
  }
  return out.sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime());
}
