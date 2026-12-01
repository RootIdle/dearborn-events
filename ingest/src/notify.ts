/**
 * Push notifications, sent through the Expo Push API after each import.
 *   - updates:   time, place or cancellation changes to an upcoming event, sent to people who liked it,
 *                saved it or are going (and turned on "Updates")
 *   - reminders: the day before an event, to people going or interested (and turned on "Reminders")
 *   - new events: one daily roundup of events added since the last one (for "New events")
 *   - on sale:   for people with an account (and "Tickets on sale" on): a heads-up the day before a member
 *                presale or a public on-sale, and a nudge as tickets go on sale, when the source says when
 *   - hearts:    someone hearted you on an event you're going to; never says who (batched with these runs)
 *   - announcements: written in the admin portal
 *   - city alerts: urgent, unplanned ones (snow emergency, boil water) as soon as they show, for "City alerts".
 *                Planned ones (siren tests, Election Day, closures) are scheduled on each phone for the exact
 *                moment instead (app/src/lib/city-alerts.ts), since these runs are hours apart.
 *
 * Wording: short, warm and fun for every age (lib/voice.ts).
 *
 * Changes are found by comparing each event with the last state people were told about (events.notify_snapshot),
 * after the import has settled, so the importer's own rewrites never look like changes. A first sight of an
 * event records a snapshot without notifying. notification_log makes every send happen at most once.
 *
 *   npm run notify            # send
 *   npm run notify -- --dry   # print what would be sent
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { clip, emojiFor } from './lib/voice.js';

const EXPO_PUSH = 'https://exp.host/--/api/v2/push/send';
const TZ = 'America/Detroit';
const REMINDER_FROM_H = 6; // remind events starting 6 to 30 hours out (runs are ~12 hours apart)
const REMINDER_TO_H = 30;
const DIGEST_EVERY_H = 20;
/** Routine pushes only go out between these hours, Dearborn time. */
const QUIET_UNTIL_H = 9;
const QUIET_FROM_H = 21;

type Token = { token: string; user_id: string | null; device_id: string | null; prefs: { hearts?: boolean; new_events?: boolean; updates?: boolean; reminders?: boolean; on_sale?: boolean; city_alerts?: boolean; lang?: 'en' | 'ar' } };
type Ev = {
  id: string;
  title: string;
  title_ar: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  status: string;
  location_text: string | null;
  notify_snapshot: Snapshot | null;
  /** Every date of an event listed more than once (ingest/src/lib/series.ts); starts_at is the next one. */
  sessions: { starts_at: string }[] | null;
  venue: { name: string } | null;
  description: string | null;
  sold_out: boolean;
  presale_at: string | null;
  on_sale_at: string | null;
  sale_queue_at: string | null;
  sale_time_known: boolean;
};
type Snapshot = { starts_at: string; ends_at: string | null; all_day: boolean; place: string | null; status: string; sessions?: string[] };
type Message = { token: string; kind: 'new_events' | 'update' | 'reminder' | 'announcement' | 'on_sale' | 'city_alert' | 'heart'; dedupe_key: string; event_id: string | null; title: string; body: string };

const placeOf = (e: Ev) => e.venue?.name ?? e.location_text?.split(',')[0] ?? null;
const snapshotOf = (e: Ev): Snapshot => ({
  starts_at: e.starts_at, ends_at: e.ends_at, all_day: e.all_day, place: placeOf(e), status: e.status,
  ...(e.sessions?.length ? { sessions: e.sessions.map((s) => s.starts_at) } : {}),
});
/** A series moving on to its next listed date is not a new time. */
const sameDateListed = (old: Snapshot, snap: Snapshot) => !!old.sessions?.some((s) => Date.parse(s) === Date.parse(snap.starts_at));
const hash = (s: Snapshot) => createHash('md5').update(JSON.stringify(s)).digest('hex').slice(0, 12);

function when(e: Pick<Ev, 'starts_at' | 'all_day'>, lang: 'en' | 'ar') {
  const locale = lang === 'ar' ? 'ar-u-nu-latn' : 'en-US';
  const day = new Date(e.starts_at).toLocaleDateString(locale, { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
  if (e.all_day) return day;
  return `${day}, ${new Date(e.starts_at).toLocaleTimeString(locale, { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}`;
}
const titleIn = (e: Ev, lang: 'en' | 'ar') => (lang === 'ar' && e.title_ar) || e.title;

/** Who follows each event: people going/interested (by account) and people who liked it (by account or device). */
async function followers(db: SupabaseClient, ids: string[]) {
  const byEvent = new Map<string, { users: Set<string>; devices: Set<string>; going: Set<string> }>();
  const get = (id: string) => byEvent.get(id) ?? byEvent.set(id, { users: new Set(), devices: new Set(), going: new Set() }).get(id)!;
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const [saves, likes] = await Promise.all([
      db.from('saved_events').select('event_id, user_id, status').in('event_id', chunk),
      db.from('event_likes').select('event_id, liker').in('event_id', chunk),
    ]);
    if (saves.error) throw saves.error;
    if (likes.error) throw likes.error;
    for (const s of saves.data) {
      get(s.event_id).users.add(s.user_id);
      get(s.event_id).going.add(s.user_id); // going or interested: both get reminders
    }
    for (const l of likes.data) {
      if (l.liker.startsWith('u:')) get(l.event_id).users.add(l.liker.slice(2));
      else get(l.event_id).devices.add(l.liker.slice(2));
    }
  }
  return byEvent;
}

async function send(db: SupabaseClient, messages: Message[], dry: boolean): Promise<number> {
  if (!messages.length) return 0;
  // Skip anything already sent to that device.
  const fresh: Message[] = [];
  for (let i = 0; i < messages.length; i += 300) {
    const chunk = messages.slice(i, i + 300);
    const { data, error } = await db.from('notification_log').select('token, dedupe_key').in('dedupe_key', [...new Set(chunk.map((m) => m.dedupe_key))]);
    if (error) throw error;
    const seen = new Set(data.map((r) => `${r.token}|${r.dedupe_key}`));
    fresh.push(...chunk.filter((m) => !seen.has(`${m.token}|${m.dedupe_key}`)));
  }
  if (dry) {
    for (const m of fresh) console.log(`  would send [${m.kind}] to ${m.token.slice(0, 26)}…: ${m.title} / ${m.body}`);
    return fresh.length;
  }
  let sent = 0;
  for (let i = 0; i < fresh.length; i += 100) {
    const batch = fresh.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(batch.map((m) => ({ to: m.token, title: m.title, body: m.body, sound: 'default', data: m.event_id ? { eventId: m.event_id } : {} }))),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { status: string; message?: string; details?: { error?: string } }[] };
    const tickets = json.data ?? [];
    const rows = batch.map((m, j) => {
      const t = tickets[j];
      const ok = t?.status === 'ok';
      return { ...m, status: ok ? 'sent' : 'error', error: ok ? null : (t?.details?.error ?? t?.message ?? `HTTP ${res.status}`) };
    });
    await db.from('notification_log').upsert(rows, { onConflict: 'token,dedupe_key', ignoreDuplicates: true });
    // Uninstalled apps / revoked permission: stop sending to that device.
    const dead = rows.filter((r) => r.error === 'DeviceNotRegistered').map((r) => r.token);
    if (dead.length) await db.from('push_tokens').update({ enabled: false, updated_at: new Date().toISOString() }).in('token', dead);
    sent += rows.filter((r) => r.status === 'sent').length;
  }
  return sent;
}

export async function notify(db: SupabaseClient, opts: { dry?: boolean } = {}) {
  console.log(`[notify]${opts.dry ? ' (dry run)' : ''}`);
  const now = Date.now();
  const { data: tokens, error: tErr } = await db.from('push_tokens').select('token, user_id, device_id, prefs').eq('enabled', true).returns<Token[]>();
  if (tErr) throw tErr;

  const { data: events, error: eErr } = await db
    .from('events')
    .select('id, title, title_ar, starts_at, ends_at, all_day, status, location_text, notify_snapshot, sessions, description, sold_out, presale_at, on_sale_at, sale_queue_at, sale_time_known, venue:venues(name)')
    .gte('starts_at', new Date(now).toISOString())
    .is('duplicate_of', null)
    .eq('hidden', false)
    .returns<Ev[]>();
  if (eErr) throw eErr;

  const fol = await followers(db, events.map((e) => e.id));
  const tokensFor = (eventId: string, pref: 'updates' | 'reminders', goingOnly: boolean) => {
    const f = fol.get(eventId);
    if (!f) return [];
    return tokens.filter((t) => t.prefs[pref] !== false && ((t.user_id && (goingOnly ? f.going : f.users).has(t.user_id)) || (!goingOnly && t.device_id && f.devices.has(t.device_id))));
  };
  const messages: Message[] = [];

  // 1. Updates (and first-time snapshots).
  let firstSnapshots = 0;
  // Quiet hours: nothing routine wakes anyone up. Sections 1–4 wait for the next run (their state only moves
  // when they run, so nothing is lost); urgent city alerts and announcements below still go out.
  const hour = Number(new Date(now).toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }));
  const quiet = hour < QUIET_UNTIL_H || hour >= QUIET_FROM_H;
  if (quiet) console.log(`  quiet hours in Dearborn (${hour}:00): holding updates, reminders, roundups and on-sale alerts`);
  if (!quiet) {
    for (const e of events) {
      const snap = snapshotOf(e);
      const old = e.notify_snapshot;
      if (!old) {
        firstSnapshots++;
        if (!opts.dry) await db.from('events').update({ notify_snapshot: snap }).eq('id', e.id);
        continue;
      }
      if (hash(old) === hash(snap)) continue;
      for (const t of tokensFor(e.id, 'updates', false)) {
        const lang = t.prefs.lang === 'ar' ? 'ar' : 'en';
        const parts: string[] = [];
        if (snap.status === 'cancelled' && old.status !== 'cancelled') parts.push(lang === 'ar' ? 'أُلغيت هذه الفعالية.' : 'This event is cancelled.');
        else {
          if ((snap.starts_at !== old.starts_at && !sameDateListed(old, snap)) || snap.all_day !== old.all_day) parts.push(lang === 'ar' ? `الموعد الجديد: ${when(e, lang)}.` : `New time: ${when(e, lang)}.`);
          if (snap.place !== old.place && snap.place) parts.push(lang === 'ar' ? `المكان الجديد: ${snap.place}.` : `New place: ${snap.place}.`);
        }
        if (!parts.length) continue; // e.g. only the end time moved: not worth a buzz
        messages.push({ token: t.token, kind: 'update', event_id: e.id, dedupe_key: `update:${e.id}:${hash(snap)}`, title: clip(`${lang === 'ar' ? 'تنبيه' : 'Heads up'}: ${titleIn(e, lang)}`, 60), body: parts.join(' ') });
      }
      if (!opts.dry) await db.from('events').update({ notify_snapshot: snap }).eq('id', e.id);
    }

    // 2. Reminders, the day before.
    for (const e of events) {
      const startsIn = (Date.parse(e.starts_at) - now) / 3_600_000;
      if (e.status === 'cancelled' || startsIn < REMINDER_FROM_H || startsIn > REMINDER_TO_H) continue;
      for (const t of tokensFor(e.id, 'reminders', true)) {
        const lang = t.prefs.lang === 'ar' ? 'ar' : 'en';
        const place = placeOf(e);
        messages.push({
          // A series reminds before each of its dates.
          token: t.token, kind: 'reminder', event_id: e.id, dedupe_key: e.sessions?.length ? `reminder:${e.id}:${e.starts_at}` : `reminder:${e.id}`,
          title: clip(`${emojiFor(e.title, e.description)} ${lang === 'ar' ? 'غدًا' : 'Tomorrow'}: ${titleIn(e, lang)}`, 60),
          body: `${[when(e, lang), place].filter(Boolean).join(' · ')}. ${lang === 'ar' ? 'نراك هناك!' : 'See you there!'}`,
        });
      }
    }

    // 3. New events roundup, at most once a day.
    const { data: state } = await db.from('notify_state').select('value').eq('key', 'new_events').maybeSingle();
    const last = state?.value?.at ? Date.parse(state.value.at as string) : null;
    if (last === null) {
      if (!opts.dry) await db.from('notify_state').upsert({ key: 'new_events', value: { at: new Date(now).toISOString() } });
      console.log('  new events: first run, starting the clock (nothing sent)');
    } else if (now - last >= DIGEST_EVERY_H * 3_600_000) {
      const { data: added, error } = await db
        .from('events')
        .select('id, title, title_ar, starts_at, likes')
        .eq('kind', 'event')
        .eq('hidden', false)
        .is('duplicate_of', null)
        // Nothing to buy: sold-out events aren't news.
        .eq('sold_out', false)
        .gt('created_at', new Date(last).toISOString())
        .gte('starts_at', new Date(now).toISOString())
        .order('starts_at')
        .limit(50);
      if (error) throw error;
      // One title per show (a run of three Nutcrackers is one "Nutcracker").
      const titles = [...new Map(added.map((a) => [a.title.toLowerCase(), a])).values()];
      if (titles.length) {
        const day = new Date(now).toLocaleDateString('en-CA', { timeZone: TZ });
        for (const t of tokens.filter((x) => x.prefs.new_events !== false)) {
          const lang = t.prefs.lang === 'ar' ? 'ar' : 'en';
          const names = titles.slice(0, 2).map((a) => (lang === 'ar' && a.title_ar) || a.title);
          const more = titles.length - names.length;
          const body =
            lang === 'ar'
              ? `${names.join(' و')}${more > 0 ? ` و${more} غيرها` : ''} أُضيفت للتو. ألقِ نظرة!`
              : `${names.join(names.length === 2 && !more ? ' and ' : ', ')}${more > 0 ? ` and ${more} more` : ''} just landed. Take a look!`;
          messages.push({ token: t.token, kind: 'new_events', event_id: titles.length === 1 ? titles[0].id : null, dedupe_key: `new_events:${day}`, title: lang === 'ar' ? '✨ جديد في ديربورن' : '✨ Fresh in Dearborn', body: clip(body, 180) });
        }
      }
      if (!opts.dry) await db.from('notify_state').upsert({ key: 'new_events', value: { at: new Date(now).toISOString() } });
      console.log(`  new events since last roundup: ${titles.length}`);
    }

    // 4. Tickets going on sale, for account holders who left "Tickets on sale" on. Events that share an on-sale
    // moment (Holiday Nights and its dinners) are one alert, led by the event with the most showings.
    const buyers = tokens.filter((t) => t.user_id && t.prefs.on_sale !== false);
    const groups = new Map<string, { stage: 'presale' | 'public' | 'now'; at: number; events: Ev[] }>();
    for (const e of events) {
      if (e.status === 'cancelled' || e.sold_out) continue;
      const stages: ['presale' | 'public' | 'now', string | null][] = [['presale', e.presale_at], ['public', e.on_sale_at], ['now', e.on_sale_at]];
      for (const [stage, iso] of stages) {
        if (!iso) continue;
        const hoursUntil = (Date.parse(iso) - now) / 3_600_000;
        // The day before (14 to 30 hours out), or as sales open (15 minutes before to 3 hours after).
        const due = stage === 'now' ? hoursUntil <= 0.25 && hoursUntil >= -3 : hoursUntil >= 14 && hoursUntil <= 30;
        if (!due) continue;
        const key = `${stage}:${iso}`;
        const g = groups.get(key) ?? { stage, at: Date.parse(iso), events: [] };
        g.events.push(e);
        groups.set(key, g);
      }
    }
    for (const [key, g] of groups) {
      const counts = new Map<string, { e: Ev; n: number }>();
      for (const e of g.events) counts.set(e.title, { e: counts.get(e.title)?.e ?? e, n: (counts.get(e.title)?.n ?? 0) + 1 });
      // The main event leads: the one the others mention ("…includes general admission to Holiday Nights in
      // Greenfield Village"), then the one with the most showings.
      const mentions = (title: string) => g.events.filter((x) => x.title !== title && (x.description ?? '').includes(title)).length;
      const ranked = [...counts.values()].sort((a, b) => mentions(b.e.title) - mentions(a.e.title) || b.n - a.n);
      const lead = ranked[0].e;
      const others = ranked.length - 1;
      for (const t of buyers) {
        const lang = t.prefs.lang === 'ar' ? 'ar' : 'en';
        const locale = lang === 'ar' ? 'ar-u-nu-latn' : 'en-US';
        const clock = (iso: number | string) => new Date(iso).toLocaleTimeString(locale, { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
        const name = titleIn(lead, lang);
        const emoji = emojiFor(lead.title, lead.description);
        const at = lead.sale_time_known ? clock(g.at) : null;
        const queue = lead.sale_queue_at && g.stage === 'public' ? clock(lead.sale_queue_at) : null;
        const plus = others > 0 ? (lang === 'ar' ? ` و${others} غيرها` : ` and ${others} more`) : '';
        let title: string;
        let body: string;
        if (lang === 'ar') {
          if (g.stage === 'presale') {
            title = `${emoji} للأعضاء: استعدّوا!`;
            body = `البيع المسبق للأعضاء لتذاكر ${name}${plus} يبدأ غدًا${at ? ` الساعة ${at}` : ''}. التذاكر العامة تأتي بعده.`;
          } else if (g.stage === 'public') {
            title = `${emoji} تنبيه التذاكر!`;
            body = `تذاكر ${name}${plus} تُطرح غدًا${at ? ` الساعة ${at}` : ''}.${queue ? ` يفتح الطابور الإلكتروني ${queue}.` : ''} تنفد بسرعة!`;
          } else {
            title = `${emoji} التذاكر متاحة الآن!`;
            body = `تذاكر ${name}${plus} متاحة الآن. احجز قبل أن تنفد!`;
          }
        } else if (g.stage === 'presale') {
          title = `${emoji} Members, get ready!`;
          body = `Member presale for ${name}${plus} starts tomorrow${at ? ` at ${at}` : ''}. Not a member? Public tickets come next.`;
        } else if (g.stage === 'public') {
          title = `${emoji} Ticket alert!`;
          body = `${name}${plus} tickets go on sale tomorrow${at ? ` at ${at}` : ''}.${queue ? ` The online line opens at ${queue}.` : ''} They go fast!`;
        } else {
          title = `${emoji} They're on sale!`;
          body = `${name}${plus} tickets are on sale now. Grab yours before they're gone!`;
        }
        const dedupe = `on_sale:${key}:${createHash('md5').update(lead.title).digest('hex').slice(0, 8)}`;
        messages.push({ token: t.token, kind: 'on_sale', event_id: lead.id, dedupe_key: dedupe, title: clip(title, 60), body: clip(body, 180) });
      }
    }

  }

  // Hearts: "someone" only. New hearts in the last day, grouped per person per event.
  if (!quiet) {
    const { data: hearts, error: hErr } = await db
      .from('attendee_hearts')
      .select('event_id, to_user, created_at')
      .gte('created_at', new Date(now - 86_400_000).toISOString())
      .returns<{ event_id: string; to_user: string; created_at: string }[]>();
    if (hErr) throw hErr;
    const byPerson = new Map<string, { event_id: string; to_user: string; n: number; latest: string }>();
    for (const h of hearts) {
      const key = `${h.event_id}:${h.to_user}`;
      const g = byPerson.get(key) ?? { event_id: h.event_id, to_user: h.to_user, n: 0, latest: h.created_at };
      g.n++;
      if (h.created_at > g.latest) g.latest = h.created_at;
      byPerson.set(key, g);
    }
    for (const g of byPerson.values()) {
      const e = events.find((x) => x.id === g.event_id);
      if (!e) continue;
      for (const t of tokens.filter((x) => x.user_id === g.to_user && x.prefs.hearts !== false)) {
        const lang = t.prefs.lang === 'ar' ? 'ar' : 'en';
        const title = lang === 'ar' ? (g.n > 1 ? `💛 وصلتك قلوب جديدة (${g.n})` : '💛 أرسل إليك أحدهم قلبًا') : g.n > 1 ? `💛 ${g.n} people sent you hearts` : '💛 Someone sent you a heart';
        messages.push({ token: t.token, kind: 'heart', event_id: e.id, dedupe_key: `heart:${e.id}:${g.to_user}:${g.latest}`, title: clip(title, 60), body: clip(titleIn(e, lang), 180) });
      }
    }
  }

  // 5. Urgent city alerts, once each, while they're showing (and reviewed in the portal).
  const { data: urgent } = await db.from('alerts').select('id, title, body, event_id').in('priority', ['high', 'urgent']).not('reviewed_at', 'is', null)
    .lte('starts_at', new Date().toISOString()).gte('expires_at', new Date().toISOString());
  for (const a of urgent ?? []) {
    for (const t of tokens.filter((x) => x.prefs.city_alerts !== false)) {
      const lang = t.prefs.lang === 'ar' ? 'ar' : 'en';
      messages.push({ token: t.token, kind: 'city_alert', event_id: a.event_id, dedupe_key: `city_alert:${a.id}`, title: lang === 'ar' ? '⚠️ تنبيه من المدينة' : '⚠️ City alert', body: clip(a.title, 180) });
    }
  }

  // 6. Announcements from the admin portal.
  const { data: queued } = await db.from('push_announcements').select('*').eq('status', 'queued');
  for (const a of queued ?? []) {
    const audience = tokens.filter((t) => a.audience === 'all' || t.prefs.new_events !== false);
    const own = audience.map((t) => ({ token: t.token, kind: 'announcement' as const, event_id: a.event_id, dedupe_key: `announcement:${a.id}`, title: a.title, body: a.body }));
    if (opts.dry) {
      messages.push(...own);
      continue;
    }
    await db.from('push_announcements').update({ status: 'sending' }).eq('id', a.id);
    const n = await send(db, own, false);
    await db.from('push_announcements').update({ status: 'sent', sent_count: n, sent_at: new Date().toISOString() }).eq('id', a.id);
  }

  const sent = await send(db, messages, !!opts.dry);
  // Backstop for social pushes (friend requests, plan invites ...): the database pings activity-push as they
  // happen; this picks up any ping that failed and the ones held for quiet hours.
  if (!opts.dry) {
    await fetch(`${process.env.SUPABASE_URL}/functions/v1/activity-push`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then((r) => r.json())
      .then((r) => console.log(`  social pushes: ${JSON.stringify(r)}`))
      .catch((err) => console.warn(`  social pushes: ${String(err)}`));
  }
  const kinds = messages.reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.kind]: (acc[m.kind] ?? 0) + 1 }), {});
  console.log(`  ${tokens.length} opted-in devices; ${firstSnapshots} events seen for the first time; ${opts.dry ? 'would send' : 'sent'} ${sent} (${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'})`);
}

// `npm run notify`
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  notify(db, { dry: process.argv.includes('--dry') }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
