// "You're going!" The app calls this when someone taps I'm going. It sends once per person per event
// (going_emails), and only if the database agrees they're going, so it can't be used to mail anyone anything.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

import { cors, json, serviceClient, SITE } from '../_shared/common.ts';
import { button, esc, sendEmail, shell } from '../_shared/email.ts';
import { base64, eventIcs } from '../_shared/ics.ts';

const TZ = 'America/Detroit';
type Session = { starts_at: string; ends_at: string | null; all_day: boolean; status: string };
type Ev = {
  id: string;
  title: string;
  title_ar: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  image_url: string | null;
  url: string | null;
  price_text: string | null;
  is_free: boolean | null;
  organizer: { website: string | null } | null;
  location_text: string | null;
  sessions: Session[] | null;
  venue: { name: string; address: string | null } | null;
};

/** The next date of an event on several, or the event's own date. */
function nextDate(e: Ev): Pick<Ev, 'starts_at' | 'ends_at' | 'all_day'> {
  const next = (e.sessions ?? []).find((s) => s.status !== 'cancelled' && new Date(s.ends_at ?? s.starts_at).getTime() > Date.now());
  return next ?? e;
}

function whenText(d: Pick<Ev, 'starts_at' | 'ends_at' | 'all_day'>, lang: 'en' | 'ar') {
  const locale = lang === 'ar' ? 'ar-u-nu-latn' : 'en-US';
  const day = new Date(d.starts_at).toLocaleDateString(locale, { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  if (d.all_day) return lang === 'ar' ? `${day} · طوال اليوم` : `${day} · All day`;
  const at = (s: string) => new Date(s).toLocaleTimeString(locale, { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  if (lang === 'ar') return d.ends_at ? `${day} من ${at(d.starts_at)} إلى ${at(d.ends_at)}` : `${day} الساعة ${at(d.starts_at)}`;
  return d.ends_at ? `${day} from ${at(d.starts_at)} to ${at(d.ends_at)} (ET)` : `${day} at ${at(d.starts_at)} (ET)`;
}

/** Google, Outlook, Yahoo and iCal links for the date. */
function calendarLinks(e: Ev, d: Pick<Ev, 'starts_at' | 'ends_at' | 'all_day'>, title: string, where: string) {
  const start = new Date(d.starts_at);
  const end = d.ends_at ? new Date(d.ends_at) : new Date(start.getTime() + 2 * 3_600_000);
  const stamp = (x: Date) => x.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ }).replace(/-/g, '');
  const from = d.all_day ? dayOf(start.getTime()) : stamp(start);
  const to = d.all_day ? dayOf(start.getTime() + 86_400_000) : stamp(end);
  const details = `${SITE()}/e/${e.id}`;
  return {
    google: `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${from}/${to}`, location: where, details })}`,
    outlook: `https://outlook.live.com/calendar/0/deeplink/compose?${new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: title, startdt: start.toISOString(), enddt: end.toISOString(), location: where, body: details })}`,
    yahoo: `https://calendar.yahoo.com/?${new URLSearchParams({ v: '60', title, st: from, et: to, in_loc: where, desc: details })}`,
  };
}

const APP_STORE = 'https://apps.apple.com/us/app/explore-dearborn/id6828070630';

function goingEmail(e: Ev, lang: 'en' | 'ar', username: string | null) {
  const ar = lang === 'ar';
  const title = (ar && e.title_ar) || e.title;
  const d = nextDate(e);
  const when = whenText(d, lang);
  const place = e.venue?.name ?? e.location_text?.split(',')[0] ?? '';
  const raw = e.venue?.address ?? e.location_text ?? '';
  const address = place && raw.startsWith(`${place}, `) ? raw.slice(place.length + 2) : raw === place ? '' : raw;
  const where = [place, address].filter(Boolean).join(', ');
  const eventUrl = `${SITE()}/e/${e.id}`;
  const openUrl = `${eventUrl}?open=1`;
  const mapUrl = `https://maps.apple.com/?q=${encodeURIComponent(where)}`;
  const hostUrl = e.organizer?.website ?? (e.url?.startsWith('http') ? e.url : null);
  const price = e.is_free ? (ar ? 'مجاني' : 'Free') : e.price_text?.trim() || null;
  const cal = calendarLinks(e, d, title, where);
  const a = (href: string, s: string) => `<a href="${esc(href)}" style="color:#0e4a5c;font-weight:600;text-decoration:none">${s}</a>`;
  const row = (icon: string, html: string) =>
    `<tr><td width="36" valign="top" style="font-size:20px;line-height:24px;padding:0 0 18px">${icon}</td><td valign="top" style="padding:0 0 18px;font-size:16px;line-height:1.45">${html}</td></tr>`;
  const rule = '<div style="height:1px;background:#e7e1d6;margin:6px 0 26px"></div>';
  const t = ar
    ? { head: username ? `@${esc(username)}،<br>ستحضر! 🎉` : 'ستحضر! 🎉', sub: 'تجد خططك وتفاصيل الفعالية في التطبيق', view: 'عرض خططي', blurb: 'افتح الفعالية في Explore Dearborn قبل موعدها لتطلع على أي تحديثات. إذا كانت تتطلب تذاكر، فاحصل عليها من صفحة الفعالية.', add: 'أضف إلى', map: 'عرض على الخريطة', q: 'أسئلة حول هذه الفعالية؟', host: 'زيارة موقع المنظّم', details: 'عرض تفاصيل الفعالية', changed: 'تغيرت خططك؟ افتح الفعالية في التطبيق واضغط على «سأذهب».', app: 'حمّل تطبيق Explore Dearborn', soon: 'أندرويد قريبًا', subject: `ستحضر: ${title} 🎉` }
    : { head: username ? `@${esc(username)},<br>you’re going! 🎉` : 'You’re going! 🎉', sub: 'Your plans and event details are in the app', view: 'See my plans', blurb: 'Check the event in Explore Dearborn before you head out for any updates. If it needs tickets, grab them from the event page.', add: 'Add to', map: 'View on map', q: 'Questions about this event?', host: 'Visit the organizer', details: 'View event details', changed: 'Plans changed? Open the event in the app and tap Going.', app: 'Get the Explore Dearborn app', soon: 'Android coming soon', subject: `You’re going to ${title} 🎉` };
  const img = e.image_url?.startsWith('https://')
    ? `<img src="${esc(e.image_url)}" alt="" width="496" style="display:block;width:100%;height:auto;border-radius:10px;margin:0 0 22px">`
    : '';
  const body = `<div${ar ? ' dir="rtl" style="text-align:right"' : ''}>
<p style="margin:6px 0 22px;font-size:30px;line-height:1.2;font-weight:800;text-align:center">${t.head}</p>
<p style="margin:0 0 16px;font-size:18px;font-weight:700;text-align:center">${t.sub}</p>
<p style="margin:0 0 22px;text-align:center">${button(openUrl, t.view)}</p>
<p style="margin:0 0 26px;color:#4f6670;font-size:15px">${t.blurb}</p>
${rule}
<p style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:600">${esc(title)}</p>
${img}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${price ? row('🎟️', esc(price)) : ''}
${row('🗓️', `${esc(when)}<br><span style="font-size:14px;color:#4f6670">${t.add} ${a(cal.google, 'Google')} · ${a(cal.outlook, 'Outlook')} · ${a(cal.yahoo, 'Yahoo')}</span>`)}
${where ? row('📍', `${place ? `<b style="font-weight:600">${esc(place)}</b><br>` : ''}${address ? `${esc(address)}<br>` : ''}${a(mapUrl, t.map)}`) : ''}
</table>
${rule}
<p style="margin:0 0 10px;font-size:20px;font-weight:600">${t.q}</p>
${hostUrl ? `<p style="margin:0 0 4px">${a(hostUrl, t.host)}</p>` : ''}
<p style="margin:0 0 18px">${a(eventUrl, t.details)}</p>
<p style="margin:0;color:#4f6670;font-size:14px">${t.changed}</p></div>`;
  const footer = `<a href="${APP_STORE}" style="color:#0e4a5c;font-weight:600">${t.app}</a><br>${t.soon} · <a href="${SITE()}" style="color:#7a8a90">exploredearborn.com</a>`;
  const text = `${title}\n${when}\n${where}\n${price ?? ''}\n\n${t.view}: ${openUrl}\n\n${t.blurb}\n${t.changed}`;
  const ics = eventIcs({ id: e.id, title, starts_at: d.starts_at, ends_at: d.ends_at, all_day: d.all_day, where });
  return { subject: t.subject, html: shell(body, footer), text, attachments: [{ filename: 'event.ics', content: base64(ics), content_type: 'text/calendar' }] };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: who } = await asCaller.auth.getUser();
  const user = who.user;
  if (!user?.email) return json(req, { ok: false, reason: 'no email' });

  const { event_id, lang } = (await req.json().catch(() => ({}))) as { event_id?: string; lang?: string };
  if (!event_id || !/^[0-9a-f-]{36}$/i.test(event_id)) return json(req, { error: 'event_id required' }, 400);

  const db = serviceClient();
  const { data: going } = await db.from('saved_events').select('status').eq('user_id', user.id).eq('event_id', event_id).maybeSingle();
  if (going?.status !== 'going') return json(req, { ok: false, reason: 'not going' });

  // Claim it first, so going, not going, going again never sends twice.
  const { error: claimErr } = await db.from('going_emails').insert({ user_id: user.id, event_id });
  if (claimErr) return json(req, { ok: true, already: true });

  try {
    const { data: event, error } = await db
      .from('events')
      .select('id, title, title_ar, starts_at, ends_at, all_day, image_url, url, price_text, is_free, location_text, sessions, venue:venues(name, address), organizer:organizers(website)')
      .eq('id', event_id)
      .single<Ev>();
    if (error) throw error;
    const { data: me } = await db.from('profiles').select('username').eq('id', user.id).maybeSingle();
    await sendEmail({ to: user.email, ...goingEmail(event, lang === 'ar' ? 'ar' : 'en', me?.username ?? null) });
    return json(req, { ok: true });
  } catch (e) {
    await db.from('going_emails').delete().eq('user_id', user.id).eq('event_id', event_id);
    console.error('going email', e instanceof Error ? e.message : e);
    return json(req, { ok: false }, 502);
  }
});
