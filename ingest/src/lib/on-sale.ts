/**
 * When tickets go on sale, read from the organizer's own words: "Member presale begins on October 28.
 * Public tickets go on sale November 4." and "join an online queue at 8:30 a.m. ET for first access to
 * tickets starting at 9 a.m." Only what the text states; a date without a time stays without one.
 */
import { detroitWallTimeToUtc } from './normalize.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DATE = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})`;
const TIME = String.raw`(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s?m\.?`;

const PRESALE = new RegExp(String.raw`\bmember\s+pre-?sale\s+(?:begins|starts|opens)?\s*(?:on\s+)?${DATE}`, 'i');
const PUBLIC = new RegExp(String.raw`\b(?:public\s+)?tickets?\s+(?:will\s+)?(?:go|goes)?\s*on\s+sale\s+(?:on\s+)?${DATE}`, 'i');
const START_TIME = new RegExp(String.raw`\btickets?\s+(?:starting|start|begin(?:ning)?|available)\s+at\s+${TIME}|\bon\s+sale\s+[^.]{0,40}?\bat\s+${TIME}`, 'i');
const QUEUE = new RegExp(String.raw`\b(?:queue|waiting room|line)\s+at\s+${TIME}`, 'i');

export type OnSale = { presale_at: Date | null; on_sale_at: Date | null; sale_queue_at: Date | null; sale_time_known: boolean };

const hour = (h: string, ap: string) => (Number(h) % 12) + (ap.toLowerCase() === 'p' ? 12 : 0);

/**
 * `eventStart` decides the year ("November 4" for a December event is this November; for a January event,
 * the November before). Sales always open before the event.
 */
export function parseOnSale(text: string | null, eventStart: Date): OnSale | null {
  if (!text) return null;
  const flat = text.replace(/\s+/g, ' ');
  const pre = flat.match(PRESALE);
  const pub = flat.match(PUBLIC);
  if (!pre && !pub) return null;
  const t = flat.match(START_TIME);
  const at: [number, number] | null = t ? (t[1] ? [hour(t[1], t[3]), Number(t[2] ?? 0)] : [hour(t[4], t[6]), Number(t[5] ?? 0)]) : null;
  const q = flat.match(QUEUE);

  const dateOf = (m: RegExpMatchArray | null, time: [number, number] | null): Date | null => {
    if (!m) return null;
    const month = MONTHS.findIndex((x) => m[1].toLowerCase().startsWith(x)) + 1;
    const day = Number(m[2]);
    if (!month || !day) return null;
    for (const year of [eventStart.getUTCFullYear(), eventStart.getUTCFullYear() - 1]) {
      const d = detroitWallTimeToUtc(year, month, day, time?.[0] ?? 0, time?.[1] ?? 0);
      if (d <= eventStart) return d;
    }
    return null;
  };
  const on_sale_at = dateOf(pub, at);
  const presale_at = dateOf(pre, at);
  // The queue opens on the public on-sale day.
  const sale_queue_at = q && pub ? dateOf(pub, [hour(q[1], q[3]), Number(q[2] ?? 0)]) : null;
  if (!on_sale_at && !presale_at) return null;
  return { presale_at, on_sale_at, sale_queue_at, sale_time_known: !!at };
}
