import { priceOf } from '@/components/event-card';
import { t, type TKey } from '@/i18n';
import type { EventItem } from '@/lib/api';

/**
 * "What to expect": short facts from the event's own listing. The length comes from its start and end time,
 * the price from its pricing, and the rest from codes the import found in its description
 * (ingest/src/lib/highlights.ts). Nothing here is made up or generic.
 */
export function expectations(e: EventItem, opts: { withPrice?: boolean } = {}): string[] {
  const out: string[] = [];
  if (opts.withPrice) {
    const price = priceOf(e);
    if (price) out.push(price);
  }
  const length = durationOf(e);
  if (length) out.push(length);
  for (const code of e.highlights ?? []) {
    const label = labelOf(code);
    if (label) out.push(label);
  }
  return out;
}

/** "2 hrs", "90 min", "1.5 hrs": only for events with a real end time on the same day. */
function durationOf(e: EventItem): string | null {
  if (e.all_day || !e.ends_at) return null;
  const minutes = Math.round((Date.parse(e.ends_at) - Date.parse(e.starts_at)) / 60_000);
  if (minutes < 15 || minutes > 12 * 60) return null;
  if (minutes < 90 && minutes % 60) return t('expect.minutes', { count: minutes });
  const hours = Math.round((minutes / 60) * 2) / 2;
  return t('expect.hours', { count: hours });
}

function labelOf(code: string): string | null {
  const [key, value] = code.split(':');
  if (key === 'ages') {
    const [min, max] = value.split('-');
    return t('expect.ages', { min, max });
  }
  if (key === 'meal') return t(`expect.meal.${value}` as TKey);
  if (key === 'parking') return t('expect.parking', { price: `$${value}` });
  const label = t(`expect.${key}` as TKey);
  // An unknown code (newer import than this app version) shows nothing rather than a raw key.
  return label.startsWith('expect.') ? null : label;
}

/** The facts as one line for a card: as many as fit in about `max` characters, whole items only. */
export function expectLine(items: string[], max = 42): string | null {
  let line = '';
  for (const item of items) {
    const next = line ? `${line} · ${item}` : item;
    if (next.length > max) break;
    line = next;
  }
  return line || null;
}
