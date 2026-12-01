// Sends the push for each new `activity` row (friend requests and accepts, plan invites, someone saying they're in,
// plans locking, friends going, organizer updates). The database pings this function whenever an unsent row lands
// (ping_activity_push), and ingest/src/notify.ts pings it after each run as a backstop. Public and idempotent: it
// takes no input and only sends what's already queued, claiming each row once, so a stray call can't send anything
// twice.
//
// Rules: only to devices that turned notifications on and are signed in to that account; the person's own
// Notifications settings decide (plans, friends going, organizer updates; friend requests always go). Person-to-
// person pushes go right away. Friends going and organizer updates wait out quiet hours (9 PM to 9 AM, Dearborn).
// Passport stamps are in-app only. Rows older than two days are dropped, never sent late.
import { serviceClient } from '../_shared/common.ts';

const EXPO_PUSH = 'https://exp.host/--/api/v2/push/send';
const QUIET_FROM_H = 21;
const QUIET_UNTIL_H = 9;
const NOW_TYPES = ['friend_request', 'friend_accepted', 'plan_invite', 'plan_joined', 'plan_locked'];
const QUIET_TYPES = ['friends_going', 'organizer_update'];
/** Which switch in the app's Notifications settings each type follows (none: always on). */
const PREF: Record<string, string> = { plan_invite: 'plan', plan_joined: 'plan', plan_locked: 'plan', friends_going: 'friends_going', organizer_update: 'organizer' };
const DEFAULT_ON: Record<string, boolean> = { plan: true, friends_going: true, organizer: true };

type Row = {
  id: string;
  user_id: string;
  type: string;
  link: string;
  payload: {
    person?: { name?: string };
    count?: number;
    reply?: string;
    event?: { title?: string; title_ar?: string | null };
    plan?: { title?: string };
    body?: string;
  };
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function text(a: Row, ar: boolean): { title: string; body: string } | null {
  const p = a.payload;
  const who = p.person?.name || (ar ? 'صديق' : 'A friend');
  const plan = p.plan?.title ?? '';
  const ev = (ar && p.event?.title_ar) || p.event?.title || '';
  switch (a.type) {
    case 'friend_request':
      return ar ? { title: `${who} يريد أن يكون صديقك`, body: 'اقبل لتريا خطط بعضكما' } : { title: `${who} wants to be friends`, body: 'Accept to see each other’s plans' };
    case 'friend_accepted':
      return ar ? { title: `${who} في دائرتك الآن 🎉`, body: 'خططا لشيء ممتع معًا' } : { title: `${who} is in your circle now 🎉`, body: 'Go make some plans together' };
    case 'plan_invite':
      return ar ? { title: `${who} دعاك إلى خطة 📅`, body: plan } : { title: `${who} invited you to a plan 📅`, body: plan };
    case 'plan_joined':
      if (p.reply === 'late') return ar ? { title: `${who} معك، لكنه سيتأخر قليلًا`, body: plan } : { title: `${who} is in, running a bit late`, body: plan };
      return ar ? { title: `${who} معك! 🙌`, body: plan } : { title: `${who} is in! 🙌`, body: plan };
    case 'plan_locked':
      return ar ? { title: 'تم تثبيت الخطة 🔒', body: plan } : { title: 'Plan locked 🔒', body: plan };
    case 'friends_going':
      if (!p.count) return ar ? { title: `${who} ذاهب`, body: ev } : { title: `${who} is going`, body: ev };
      return ar
        ? { title: `${who} و${p.count} من أصدقائك ذاهبون`, body: ev }
        : { title: `${who} + ${p.count} friend${p.count === 1 ? '' : 's'} are going`, body: ev };
    case 'organizer_update':
      return { title: ar ? `تحديث: ${ev}` : `Update: ${ev}`, body: p.body ?? '' };
    default:
      return null;
  }
}

function detroitHour(d = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', hour: 'numeric', hourCycle: 'h23' }).format(d));
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const db = serviceClient();
  const h = detroitHour();
  const quiet = h >= QUIET_FROM_H || h < QUIET_UNTIL_H;
  const types = quiet ? NOW_TYPES : [...NOW_TYPES, ...QUIET_TYPES];
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();

  // Too old to be news: decided without a push.
  await db.from('activity').update({ push_decided_at: new Date().toISOString() }).is('push_decided_at', null).lt('created_at', since);

  const { data: waiting, error } = await db.from('activity').select('id').is('push_decided_at', null).gte('created_at', since).in('type', types).limit(300);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  if (!waiting?.length) {
    // Anything else waiting (stamps, other types) never pushes; quiet-hour types wait for the next call.
    await db.from('activity').update({ push_decided_at: new Date().toISOString() }).is('push_decided_at', null).not('type', 'in', `(${[...NOW_TYPES, ...QUIET_TYPES].join(',')})`);
    return Response.json({ sent: 0 });
  }

  // Claim them: a row another call already took is skipped, so nothing goes out twice.
  const { data: claimed } = await db
    .from('activity')
    .update({ push_decided_at: new Date().toISOString() })
    .in('id', waiting.map((w) => w.id))
    .is('push_decided_at', null)
    .select('id, user_id, type, link, payload');
  const rows = (claimed ?? []) as Row[];
  await db.from('activity').update({ push_decided_at: new Date().toISOString() }).is('push_decided_at', null).not('type', 'in', `(${[...NOW_TYPES, ...QUIET_TYPES].join(',')})`);
  if (!rows.length) return Response.json({ sent: 0 });

  const users = [...new Set(rows.map((r) => r.user_id))];
  const [{ data: tokens }, { data: profiles }] = await Promise.all([
    db.from('push_tokens').select('token, user_id, prefs').eq('enabled', true).in('user_id', users),
    db.from('profiles').select('id, notif_prefs').in('id', users),
  ]);
  const prefsOf = new Map((profiles ?? []).map((p) => [p.id as string, (p.notif_prefs ?? {}) as Record<string, { push?: boolean }>]));

  type Msg = { to: string; title: string; body: string; sound: 'default'; data: { link: string; notification_id: string }; activity: string };
  const messages: Msg[] = [];
  for (const r of rows) {
    const pref = PREF[r.type];
    if (pref && (prefsOf.get(r.user_id)?.[pref]?.push ?? DEFAULT_ON[pref]) === false) continue;
    for (const t of (tokens ?? []).filter((x) => x.user_id === r.user_id)) {
      const m = text(r, (t.prefs as { lang?: string } | null)?.lang === 'ar');
      if (!m) continue;
      messages.push({ to: t.token, title: clip(m.title, 80), body: clip(m.body, 180), sound: 'default', data: { link: r.link, notification_id: r.id }, activity: r.id });
    }
  }

  const pushed = new Set<string>();
  const dead: string[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    try {
      const res = await fetch(EXPO_PUSH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(batch.map(({ activity: _a, ...m }) => m)),
      });
      const out = (await res.json().catch(() => ({}))) as { data?: { status: string; details?: { error?: string } }[] };
      (out.data ?? []).forEach((ticket, j) => {
        if (ticket.status === 'ok') pushed.add(batch[j].activity);
        else if (ticket.details?.error === 'DeviceNotRegistered') dead.push(batch[j].to);
      });
    } catch (e) {
      console.error('expo push', e instanceof Error ? e.message : e);
    }
  }
  if (pushed.size) await db.from('activity').update({ pushed: true }).in('id', [...pushed]);
  if (dead.length) await db.from('push_tokens').update({ enabled: false }).in('token', dead);
  return Response.json({ rows: rows.length, messages: messages.length, sent: pushed.size });
});
