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

/**
 * "2 hrs", "90 min", "1.5 hrs": how long a show, class or talk lasts. Only up to 4 hours: a longer span is a
 * place's opening hours (a market open 9:30 AM – 5 PM), which When already shows, not how long the event runs.
 */
function durationOf(e: EventItem): string | null {
  if (e.all_day || !e.ends_at) return null;
  const minutes = Math.round((Date.parse(e.ends_at) - Date.parse(e.starts_at)) / 60_000);
  if (minutes < 15 || minutes > 4 * 60) return null;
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

/**
 * The Tickets tile: whether it costs anything and whether a ticket or registration is needed, from the
 * listing's own pricing and description (never assumed). Null when the source says nothing about either.
 *   "Free" · "No ticket needed"        the source says it's free to the public, nothing about tickets
 *   "Free" · "Ticket required"         free, but a (free) ticket is needed
 *   "Free" · "Registration required"   free, register ahead
 *   "$25" · "Ticket required"          a price
 *   "With admission" · the venue's words ("Free for members or with museum admission.")
 */
export function ticketInfo(e: EventItem): { title: string; detail: string | null } | null {
  if (e.status === 'cancelled') return null;
  if (e.sold_out) return { title: t('event.soldOut'), detail: null };
  const price = e.price_text?.trim() ?? '';
  const codes = e.highlights ?? [];
  const ticket = codes.includes('free_ticket') || /\btickets? (are |is )?(required|needed)\b/i.test(price);
  const register = codes.includes('registration') || /\bregist(er|ration)\b/i.test(price);
  const reserve = codes.includes('reservations');
  const need = ticket ? t('tickets.ticketRequired') : register ? t('tickets.registrationRequired') : reserve ? t('tickets.reservationsRequired') : null;

  if (/admission/i.test(price) && !/^free (admission|to the public)\b/i.test(price) && !/\$\d/.test(price)) {
    return { title: t('tickets.withAdmission'), detail: price };
  }
  // Free for everyone, as the source says (not "Free for members" or "Free admission for veterans").
  const free = e.is_free === true || /^free\.?$/i.test(price);
  if (free) return { title: t('common.free'), detail: need ?? (/^free\.?$|^(this event is )?free (admission|to the public|and open to the public)\.?$/i.test(price) ? t('tickets.noTicket') : null) };
  if (/\$\d/.test(price)) return { title: price.length <= 28 ? price : t('tickets.paid'), detail: need ?? t('tickets.ticketRequired') };
  // What's needed, with the venue's own words on price ("Free to members.") when it gives some.
  if (need) return { title: need, detail: price || null };
  return null;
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
