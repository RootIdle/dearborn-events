import * as Notifications from 'expo-notifications';

import { getLang, t, type TKey } from '@/i18n';
import { TZ } from '@/lib/dates';
import { supabase } from '@/lib/supabase';

/**
 * Planned city alerts as local notifications, scheduled on the phone for the exact moment, so they arrive
 * as it happens (a server push could be hours off):
 *   siren test    6 minutes before the city calendar's time (the sirens start a few minutes early), a heads-up
 *   Election Day  8 AM that day
 *   closures      7 AM that day, one notification for everything closed that day
 * Urgent, unplanned alerts (snow emergency, boil water) are pushed by the server instead (ingest/src/notify.ts).
 * Only alerts an admin has reviewed. Re-synced at launch and whenever the app comes back to the front.
 */
type Upcoming = { id: string; title: string; title_ar: string | null; priority: string; starts_at: string; all_day: boolean };

const PREFIX = 'city-alert:';
const SIREN = /\bsiren test\b/i;
const ELECTION = /\belection day\b/i;
const CLOSED = /\b(closed|closure|closing)\b/i;
/** A few ways to say it, so the monthly test doesn't read the same every time. */
const SIREN_LINES = 3;
/** How long before the listed siren time the heads-up arrives. */
const SIREN_LEAD_MS = 6 * 60_000;

/** Dearborn's wall-clock time on the event's date (handles daylight saving). */
function detroitAt(day: string, hour: number, minute = 0): Date {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const parts: Record<string, number> = {};
  new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(guess))
    .forEach((p) => (parts[p.type] = Number(p.value)));
  const shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  return new Date(guess - (shown - guess));
}
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });
const titleOf = (a: Upcoming) => (getLang() === 'ar' && a.title_ar ? a.title_ar : a.title);

type Planned = { id: string; at: Date; title: string; body: string };

function plan(alerts: Upcoming[], now: Date): Planned[] {
  const out: Planned[] = [];
  const closedByDay = new Map<string, Upcoming[]>();
  for (const a of alerts) {
    if (SIREN.test(a.title)) {
      // A heads-up just before: the city's sirens start a few minutes early (12:56 for a 1 PM test), so 6 minutes
      // ahead of the listed time, or of 1 PM if it's listed as all-day.
      const listed = a.all_day ? detroitAt(dayOf(a.starts_at), 13) : new Date(a.starts_at);
      const at = new Date(listed.getTime() - SIREN_LEAD_MS);
      const n = (at.getMonth() % SIREN_LINES) + 1;
      out.push({ id: `siren:${a.id}`, at, title: t(`cityAlerts.siren${n}Title` as TKey), body: t(`cityAlerts.siren${n}Body` as TKey) });
    } else if (ELECTION.test(a.title)) {
      out.push({ id: `election:${a.id}`, at: detroitAt(dayOf(a.starts_at), 8), title: t('cityAlerts.electionTitle'), body: t('cityAlerts.electionBody') });
    } else if (CLOSED.test(a.title)) {
      const day = dayOf(a.starts_at);
      closedByDay.set(day, [...(closedByDay.get(day) ?? []), a]);
    }
  }
  for (const [day, list] of closedByDay) {
    const body = [...new Set(list.map(titleOf))].join(' · ');
    out.push({ id: `closed:${day}`, at: detroitAt(day, 7), title: t('cityAlerts.closedTitle'), body: body.length > 178 ? `${body.slice(0, 177)}…` : body });
  }
  return out.filter((p) => p.at.getTime() > now.getTime() + 60_000);
}

/** Replace this app's scheduled city alerts with the current ones (or clear them when turned off). */
export async function syncCityAlerts(on: boolean): Promise<void> {
  const pending = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const ours = pending.filter((n) => n.identifier.startsWith(PREFIX));
  if (!on || !(await Notifications.getPermissionsAsync()).granted) {
    await Promise.all(ours.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
    return;
  }
  const { data, error } = await supabase.rpc('upcoming_city_alerts');
  // Offline or the call failed: keep what's already scheduled.
  if (error || !data) return;
  const planned = plan(data as Upcoming[], new Date());
  const keep = new Set(planned.map((p) => PREFIX + p.id));
  await Promise.all(ours.filter((n) => !keep.has(n.identifier)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})));
  for (const p of planned) {
    // Scheduling the same identifier again replaces it, so time or wording changes are picked up.
    await Notifications.scheduleNotificationAsync({
      identifier: PREFIX + p.id,
      content: { title: p.title, body: p.body, data: { url: '/alerts' }, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at },
    }).catch(() => {});
  }
}
