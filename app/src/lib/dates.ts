import { getLang, intlLocale, t } from '@/i18n';

export const TZ = 'America/Detroit';

const DAY = 86_400_000;

// Formatters are built per language on first use (constructing Intl objects is slow).
const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(name: string, opts: Intl.DateTimeFormatOptions, locale = intlLocale()) {
  const key = `${locale}:${name}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: TZ, ...opts });
    cache.set(key, f);
  }
  return f;
}

// Locale-independent helpers always use en-US so parsing stays predictable.
const keyFmt = () => fmt('key', { year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-US');
const hourFmt = () => fmt('hour', { hour: 'numeric', hourCycle: 'h23' }, 'en-US');

const timeFmt = () => fmt('time', { hour: 'numeric', minute: '2-digit' });
const weekdayFmt = () => fmt('weekday', { weekday: 'long' });
const longDateFmt = () => fmt('long', { weekday: 'long', month: 'long', day: 'numeric' });
const shortDateFmt = () => fmt('short', { weekday: 'short', month: 'short', day: 'numeric' });
const monthFmt = () => fmt('month', { month: 'short' });
const dayNumFmt = () => fmt('daynum', { day: 'numeric' });

/** Stable key for grouping by Detroit calendar day. */
export function dayKey(d: Date | string): string {
  return keyFmt().format(new Date(d));
}

/** Midnight (Detroit) at the start of the day containing `d`, shifted by `offsetDays`. */
export function startOfDay(d: Date = new Date(), offsetDays = 0): Date {
  const [m, day, y] = keyFmt().format(d).split('/').map(Number);
  // 05:00 UTC is 00:00 or 01:00 in Detroit depending on DST; subtract whatever hour it shows.
  const guess = Date.UTC(y, m - 1, day + offsetDays, 5);
  return new Date(guess - Number(hourFmt().format(new Date(guess))) * 3_600_000);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY);
}

export function formatTime(d: string | Date): string {
  return timeFmt().format(new Date(d));
}

export function formatDayHeading(d: string | Date): string {
  const key = dayKey(d);
  if (key === dayKey(new Date())) return t('dates.today');
  if (key === dayKey(addDays(new Date(), 1))) return t('dates.tomorrow');
  const diff = new Date(d).getTime() - Date.now();
  return diff > 0 && diff < 6 * DAY ? weekdayFmt().format(new Date(d)) : shortDateFmt().format(new Date(d));
}

export function formatLongDate(d: string | Date): string {
  return longDateFmt().format(new Date(d));
}

/** "Wed, Nov 4": always the date, never just the weekday. */
export function formatShortDate(d: string | Date): string {
  return shortDateFmt().format(new Date(d));
}

/** { month: 'OCT', day: '20' } for date badges. */
export function dateBadge(d: string | Date) {
  const month = monthFmt().format(new Date(d));
  return { month: getLang() === 'en' ? month.toUpperCase() : month, day: dayNumFmt().format(new Date(d)) };
}

type Session = { starts_at: string; ends_at: string | null; all_day: boolean; status: string; label?: string; location?: string };
type Whenable = { starts_at: string; ends_at: string | null; all_day: boolean; hours_text?: string | null; sessions?: Session[] | null };

const MAX_DATES = 6;

/** The dates still to come; once all have passed, only the last one. Past dates never show. */
function upcomingSessions(sessions: Session[]): Session[] {
  const left = sessions.filter((s) => new Date(s.ends_at ?? s.starts_at).getTime() > Date.now());
  return left.length ? left : sessions.slice(-1);
}

const isSeries = (e: Whenable): e is Whenable & { sessions: Session[] } => (e.sessions?.length ?? 0) > 1;

/** An event on several dates, as of its next date (the row can lag a few hours behind until the next import). */
export function asOfNextDate<T extends Whenable>(e: T): T {
  if (!isSeries(e)) return e;
  const next = upcomingSessions(e.sessions)[0];
  return { ...e, starts_at: next.starts_at, ends_at: next.ends_at, all_day: next.all_day };
}

/** Every date still to come of an event on several, soonest first; empty for a single date. */
export function upcomingDates(e: Whenable): Session[] {
  return isSeries(e) ? upcomingSessions(e.sessions) : [];
}

/** "January 2027" for grouping a long list of dates. */
export function formatMonth(d: string | Date): string {
  return fmt('monthYear', { month: 'long', year: 'numeric' }).format(new Date(d));
}

/** How many dates the When tile leaves out until it's opened. */
export function hiddenDateCount(e: Whenable): number {
  return isSeries(e) ? Math.max(0, upcomingSessions(e.sessions).length - MAX_DATES) : 0;
}

/** The When heading: the day, or the first and last day of an event on several dates. */
export function formatEventDates(e: Whenable): string {
  if (!isSeries(e)) return formatLongDate(e.starts_at);
  const list = upcomingSessions(e.sessions);
  const first = list[0].starts_at;
  const last = list[list.length - 1].starts_at;
  return dayKey(first) === dayKey(last) ? formatLongDate(first) : `${shortDateFmt().format(new Date(first))} – ${shortDateFmt().format(new Date(last))}`;
}

/** "Sat, Oct 31 · 10:00 AM – 5:00 PM · Preview Gala": one date of an event on several. */
export function formatSessionLine(s: Session): string {
  const time = s.all_day ? t('dates.allDay') : s.ends_at ? `${formatTime(s.starts_at)} – ${formatTime(s.ends_at)}` : formatTime(s.starts_at);
  // A special date's name ("Preview Gala") and a date somewhere else than the rest.
  const extra = [s.label, s.location?.split(',')[0], s.status === 'cancelled' ? t('event.cancelled') : null].filter(Boolean).join(' · ');
  return `${shortDateFmt().format(new Date(s.starts_at))} · ${time}${extra ? ` · ${extra}` : ''}`;
}

/** The dates of an event on several that can still be added to a calendar (not cancelled, not past). */
export function calendarDates<S extends Session>(e: { sessions?: S[] | null }): S[] {
  if ((e.sessions?.length ?? 0) < 2) return [];
  return e.sessions!.filter((s) => s.status !== 'cancelled' && new Date(s.ends_at ?? s.starts_at).getTime() > Date.now());
}

/** `all`: every date still to come, not just the first few. */
export function formatEventWhen(e: Whenable, all = false): string {
  // Several dates: each one on its own line.
  if (isSeries(e)) {
    const list = upcomingSessions(e.sessions);
    const lines = (all ? list : list.slice(0, MAX_DATES)).map(formatSessionLine);
    if (list.length > MAX_DATES) lines.push(all ? t('dates.fewerDates') : t('dates.moreDates', { count: list.length - MAX_DATES }));
    return lines.join('\n');
  }
  if (e.all_day) {
    const last = e.ends_at ? new Date(new Date(e.ends_at).getTime() - 1) : null;
    // A long run (an exhibit): its dates, then its daily hours when the venue gives them.
    const span = last && dayKey(last) !== dayKey(e.starts_at) ? `${shortDateFmt().format(new Date(e.starts_at))} – ${shortDateFmt().format(last)}` : null;
    if (e.hours_text) return span ? `${span}\n${t('dates.daily', { hours: e.hours_text })}` : e.hours_text;
    return span ?? t('dates.allDay');
  }
  return e.ends_at ? `${formatTime(e.starts_at)} – ${formatTime(e.ends_at)}` : formatTime(e.starts_at);
}

/** "Sat, Oct 20 · 8:00 PM" — the accent line on event cards. */
export function formatCardWhen(event: Whenable): string {
  const e = asOfNextDate(event);
  const running = isHappeningNow(e);
  const day = running ? t('dates.happeningNow') : formatDayHeading(e.starts_at);
  // An exhibit's daily hours say more than "All day".
  if (e.all_day) return e.hours_text ? `${day} · ${e.hours_text}` : running ? day : `${day} · ${t('dates.allDay')}`;
  if (running) return `${day} · ${t('dates.until', { time: e.ends_at ? formatTime(e.ends_at) : t('dates.late') })}`;
  return `${day} · ${formatTime(e.starts_at)}`;
}

export function isHappeningNow(e: { starts_at: string; ends_at: string | null }): boolean {
  const now = Date.now();
  return new Date(e.starts_at).getTime() <= now && (!e.ends_at || new Date(e.ends_at).getTime() > now);
}

export function greeting(now: Date = new Date()): string {
  const h = Number(hourFmt().format(now));
  return t(h < 12 ? 'dates.goodMorning' : h < 17 ? 'dates.goodAfternoon' : 'dates.goodEvening');
}

/** "This weekend" = upcoming Sat 00:00 through Mon 00:00 (or now through Monday if already the weekend). */
export function weekendRange(now: Date = new Date()): { from: Date; to: Date } {
  const weekday = fmt('wkshort', { weekday: 'short' }, 'en-US').format(now);
  const idx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday);
  const today = startOfDay(now);
  if (idx === 0) return { from: now, to: startOfDay(now, 1) };
  if (idx === 6) return { from: now, to: startOfDay(now, 2) };
  return { from: startOfDay(today, 6 - idx), to: startOfDay(today, 8 - idx) };
}

const shortWeekdayFmt = () => fmt('wkshort', { weekday: 'short' });
const monthDayFmt = () => fmt('monthday', { month: 'short', day: 'numeric' });

/**
 * Two short lines for small spaces (the Happening soon bubbles): the day ("Today", "Tomorrow", "Sat",
 * "Nov 18") and the time ("7 PM", "7:30 PM", "All day"). `time` is empty when there's nothing to add.
 */
export function compactWhen(d: string | Date, allDay = false): { day: string; time: string } {
  const key = dayKey(d);
  const diff = new Date(d).getTime() - Date.now();
  const day =
    key === dayKey(new Date())
      ? t('dates.today')
      : key === dayKey(addDays(new Date(), 1))
        ? t('dates.tomorrow')
        : diff > 0 && diff < 6 * DAY
          ? shortWeekdayFmt().format(new Date(d))
          : monthDayFmt().format(new Date(d));
  if (allDay) return { day, time: t('dates.allDay') };
  // "7 PM" on the hour, "7:30 PM" otherwise (Detroit minutes, any digits).
  const time = formatTime(d).replace(/[:٫](00|٠٠)(?=D|$)/, '');
  return { day, time };
}

// ---------------------------------------------------------------------------
// Version 2 date lines (docs/v2-spec 04: "Sat, Dec 12 · 5 to 8:30 PM"; Arabic month names, Western digits).
// ---------------------------------------------------------------------------

/** "6 to 10 PM", "11 AM to 2 PM", "5 to 8:30 PM": on-the-hour times drop ":00", a shared AM/PM shows once. */
export function timeRange(start: string | Date, end?: string | Date | null): string {
  const short = (d: string | Date) => formatTime(d).replace(/[:٫](00|٠٠)(?=\s|$)/, '');
  const a = short(start);
  if (!end) return a;
  const b = short(end);
  const suffix = (x: string) => x.match(/\s?([AP]M|[صم])$/i)?.[0] ?? '';
  const sa = suffix(a);
  return t('dates.range', { a: sa && sa === suffix(b) ? a.slice(0, -sa.length) : a, b });
}

/** "Sat, Dec 12": the day of a date, always with the date. */
export function dayLine(d: string | Date): string {
  return shortDateFmt().format(new Date(d));
}

/**
 * One listing that has already started (before today) and runs on to a later day: "Through Wed, Dec 30", so a
 * date that has passed never shows. Null otherwise.
 */
export function ongoingThrough(event: Whenable): string | null {
  const e = asOfNextDate(event);
  if (!e.starts_at || !e.ends_at) return null;
  const last = e.all_day ? new Date(new Date(e.ends_at).getTime() - 1) : new Date(e.ends_at);
  const startedBefore = new Date(e.starts_at).getTime() < startOfDay().getTime();
  if (!startedBefore || last.getTime() < Date.now()) return null;
  return dayKey(last) === dayKey(new Date()) ? t('dates.endsToday') : t('dates.through', { b: dayLine(last) });
}

/** The one-line "when" of an event's next date: "Sat, Dec 12 · 5 to 8:30 PM". Date TBA events say so. */
export function whenLine(event: Whenable & { date_status?: string }): string {
  if (event.date_status === 'tba' || !event.starts_at) return t('pills.dateTba');
  const e = asOfNextDate(event);
  // Started before today and still on: never the past start date.
  const through = ongoingThrough(e);
  if (through) return e.all_day ? (e.hours_text ? `${through} · ${e.hours_text}` : through) : `${through} · ${timeRange(e.starts_at, e.ends_at)}`;
  if (e.all_day) {
    const last = e.ends_at ? new Date(new Date(e.ends_at).getTime() - 1) : null;
    const span = last && dayKey(last) !== dayKey(e.starts_at) ? t('dates.range', { a: dayLine(e.starts_at), b: dayLine(last) }) : dayLine(e.starts_at);
    return e.hours_text ? `${span} · ${e.hours_text}` : span;
  }
  return `${dayLine(e.starts_at)} · ${timeRange(e.starts_at, e.ends_at)}`;
}

/** A nightly or repeating run as one line: "Nov 13 to Dec 30 · 6 to 10 PM nightly". Null for one date. */
export function runLine(e: Whenable): string | null {
  const list = upcomingDates(e);
  if (list.length < 2) return null;
  const first = list[0];
  const last = list[list.length - 1];
  const sameTimes = list.every((s) => formatTime(s.starts_at) === formatTime(first.starts_at) && !!s.ends_at === !!first.ends_at);
  const days = Math.round((new Date(last.starts_at).getTime() - new Date(first.starts_at).getTime()) / DAY) + 1;
  const nightly = days === list.length;
  const range = t('dates.range', { a: monthDayFmt().format(new Date(first.starts_at)), b: monthDayFmt().format(new Date(last.starts_at)) });
  if (!sameTimes || first.all_day) return range;
  return `${range} · ${timeRange(first.starts_at, first.ends_at)}${nightly ? ` · ${t('dates.nightly')}` : ''}`;
}

/** "Nov 20 to 27" / "Dec 30 to Jan 1" for two YYYY-MM-DD calendar dates (holiday windows). */
export function dayRange(startYmd: string, endYmd: string): string {
  // Noon UTC keeps the calendar date the same in Detroit.
  const a = new Date(`${startYmd}T17:00:00Z`);
  const b = new Date(`${endYmd}T17:00:00Z`);
  if (startYmd === endYmd) return monthDayFmt().format(a);
  const sameMonth = startYmd.slice(0, 7) === endYmd.slice(0, 7);
  return t('dates.range', { a: monthDayFmt().format(a), b: sameMonth ? dayNumFmt().format(b) : monthDayFmt().format(b) });
}
