// The weekly newsletter: the best events of the coming week, to every account that hasn't turned it off.
//   POST (service role, or a signed-in admin)   send this week's issue, once per week
//        body { test_to: "you@x.com" }           send only a test copy to that address
//        body { dry: true }                      just return what it would send
//   GET/POST ?unsubscribe=<token>                one-click unsubscribe from the link in each issue
// Sent Monday mornings by .github/workflows/newsletter.yml. US law (CAN-SPAM) needs a postal address in
// every marketing email, so it won't send until NEWSLETTER_ADDRESS is set.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

import { cors, json, serviceClient, SITE } from '../_shared/common.ts';
import { button, esc, sendBatch, shell, type Email } from '../_shared/email.ts';

const TZ = 'America/Detroit';
const PICKS = 6;

type Ev = { id: string; title: string; title_ar: string | null; starts_at: string; all_day: boolean; location_text: string | null; image_url: string | null; url: string | null; ticket_url: string | null; price_text: string | null; is_free: boolean | null };
type Recipient = { email: string; first_name: string | null; token: string; lang: string };

const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });
/** The Monday of this week in Dearborn. */
function weekOf(now: Date): string {
  const day = new Date(`${ymd(now)}T12:00:00Z`);
  const back = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

function when(e: Ev, lang: 'en' | 'ar') {
  const locale = lang === 'ar' ? 'ar-u-nu-latn' : 'en-US';
  const date = new Date(e.starts_at).toLocaleDateString(locale, { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric' });
  if (e.all_day) return date;
  return `${date} · ${new Date(e.starts_at).toLocaleTimeString(locale, { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}`;
}

function card(e: Ev, lang: 'en' | 'ar', big: boolean) {
  const title = lang === 'ar' && e.title_ar ? e.title_ar : e.title;
  const link = e.ticket_url ?? e.url ?? SITE();
  const price = e.is_free ? (lang === 'ar' ? 'مجاني' : 'Free') : e.price_text && e.price_text.length <= 24 ? e.price_text : null;
  const place = e.location_text?.split(',')[0] ?? null;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3ddd2;border-radius:12px;margin:0 0 16px">
${e.image_url ? `<tr><td><a href="${esc(link)}"><img src="${esc(e.image_url)}" alt="" width="494" style="display:block;width:100%;max-height:${big ? 260 : 180}px;object-fit:cover;border-radius:12px 12px 0 0"></a></td></tr>` : ''}
<tr><td style="padding:14px 16px">
<div style="font-size:13px;color:#0e7a8c;font-weight:600">${esc(when(e, lang))}</div>
<div style="font-size:${big ? 20 : 17}px;font-weight:700;margin:3px 0"><a href="${esc(link)}" style="color:#12232b;text-decoration:none">${esc(title)}</a></div>
<div style="font-size:14px;color:#4f6670">${[place, price].filter(Boolean).map((x) => esc(x!)).join(' · ')}</div>
</td></tr></table>`;
}

function issue(events: Ev[], r: Recipient, unsubscribe: string, address: string): Email {
  const lang = r.lang === 'ar' ? 'ar' : 'en';
  const [top, ...rest] = events;
  const topTitle = lang === 'ar' && top.title_ar ? top.title_ar : top.title;
  const footer = lang === 'ar'
    ? `تصلك هذه الرسالة لأن لديك حسابًا في Explore Dearborn. <a href="${esc(unsubscribe)}" style="color:#7a8a90">إلغاء الاشتراك</a><br>${esc(address)}`
    : `You’re getting this because you have an Explore Dearborn account. <a href="${esc(unsubscribe)}" style="color:#7a8a90">Unsubscribe</a><br>${esc(address)}`;
  const hi = r.first_name ? (lang === 'ar' ? `أهلًا ${esc(r.first_name)}،` : `Hi ${esc(r.first_name)},`) : lang === 'ar' ? 'أهلًا،' : 'Hi there,';
  const inner = `<div${lang === 'ar' ? ' dir="rtl" style="text-align:right"' : ''}>
<p style="margin:0 0 6px;font-size:22px;font-weight:700">${lang === 'ar' ? '🎉 هذا الأسبوع في ديربورن' : '🎉 This week in Dearborn'}</p>
<p style="margin:0 0 18px;color:#4f6670">${hi} ${lang === 'ar' ? 'هذه أفضل الفعاليات هذا الأسبوع. اختر ما يعجبك!' : 'here’s the best of what’s happening this week. Pick your plans!'}</p>
${card(top, lang, true)}
${rest.map((e) => card(e, lang, false)).join('')}
<p style="margin:8px 0 0">${button(SITE(), lang === 'ar' ? 'شاهد كل الفعاليات' : 'See everything this week')}</p></div>`;
  const text = [
    lang === 'ar' ? 'هذا الأسبوع في ديربورن' : 'This week in Dearborn',
    '',
    ...events.map((e) => `${lang === 'ar' && e.title_ar ? e.title_ar : e.title}\n${when(e, lang)}${e.location_text ? `\n${e.location_text.split(',')[0]}` : ''}\n${e.ticket_url ?? e.url ?? SITE()}\n`),
    `${lang === 'ar' ? 'إلغاء الاشتراك' : 'Unsubscribe'}: ${unsubscribe}`,
    address,
  ].join('\n');
  return {
    to: r.email,
    subject: lang === 'ar' ? `🎉 هذا الأسبوع في ديربورن: ${topTitle} والمزيد` : `🎉 This week in Dearborn: ${topTitle} & more`,
    html: shell(inner, footer),
    text,
    // Lets mail apps show their own Unsubscribe button (one click, no sign-in).
    headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

const page = (msg: string) =>
  new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Explore Dearborn</title><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f7f4ee;color:#12232b;display:grid;place-items:center;min-height:90vh;margin:0;padding:16px"><div style="max-width:420px;background:#fff;border-radius:16px;padding:28px;text-align:center"><h1 style="font-size:22px;margin:0 0 8px">${msg}</h1><p style="color:#4f6670;margin:0">You can turn the weekly email back on anytime in the app: Profile → Notifications.</p></div>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  const url = new URL(req.url);
  const db = serviceClient();

  // Unsubscribe: from the link (GET) or a mail app's one-click button (POST).
  const token = url.searchParams.get('unsubscribe');
  if (token) {
    if (!/^[0-9a-f-]{36}$/i.test(token)) return page('That link doesn’t look right.');
    await db.rpc('newsletter_unsubscribe', { p_token: token });
    return req.method === 'POST' ? new Response('ok') : page('You’re unsubscribed.');
  }
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  // Sending: the scheduled job (service role key) or an admin in the portal.
  const auth = req.headers.get('Authorization') ?? '';
  const bearer = auth.replace(/^Bearer\s+/i, '');
  // A service key (legacy JWT or new secret key) can list users; nothing else can.
  let allowed = !!bearer && (bearer === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    || !(await createClient(Deno.env.get('SUPABASE_URL')!, bearer, { auth: { persistSession: false } }).auth.admin.listUsers({ perPage: 1 })).error);
  if (!allowed && auth) {
    const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    allowed = (await asCaller.rpc('is_admin')).data === true;
  }
  if (!allowed) return json(req, { error: 'Not allowed' }, 403);

  const { test_to, dry } = (await req.json().catch(() => ({}))) as { test_to?: string; dry?: boolean };
  const address = Deno.env.get('NEWSLETTER_ADDRESS')?.trim();
  if (!address && !dry) return json(req, { error: 'NEWSLETTER_ADDRESS is not set (a postal address is required in marketing email).' }, 400);

  // The week's best: the app's own trending ranking (photos first), Monday through Sunday.
  const now = new Date();
  const week = weekOf(now);
  const end = new Date(Date.parse(`${week}T12:00:00Z`) + 7 * 86_400_000);
  const { data: ranked, error } = await db.rpc('trending_events', { p_from: now.toISOString(), p_to: end.toISOString(), p_limit: 20 });
  if (error) return json(req, { error: error.message }, 500);
  const events = (ranked as Ev[]).filter((e) => e.image_url).slice(0, PICKS);
  if (events.length < 3) return json(req, { error: `Only ${events.length} events with photos this week; not sending.` }, 400);

  if (test_to) {
    const mail = issue(events, { email: test_to, first_name: null, token: '00000000-0000-0000-0000-000000000000', lang: 'en' }, `${Deno.env.get('SUPABASE_URL')}/functions/v1/newsletter?unsubscribe=00000000-0000-0000-0000-000000000000`, address ?? '');
    await sendBatch([{ ...mail, subject: `[Test] ${mail.subject}` }]);
    return json(req, { ok: true, test: true, events: events.map((e) => e.title) });
  }

  const { data: people, error: rErr } = await db.rpc('newsletter_recipients');
  if (rErr) return json(req, { error: rErr.message }, 500);
  const recipients = people as Recipient[];
  if (dry) return json(req, { ok: true, week, recipients: recipients.length, events: events.map((e) => e.title) });

  // Once per week, even if the job runs twice.
  const subject = issue(events, recipients[0] ?? { email: '', first_name: null, token: '', lang: 'en' }, '', address!).subject;
  const { data: claimed, error: cErr } = await db.from('newsletter_issues').insert({ week_of: week, subject, event_ids: events.map((e) => e.id) }).select('id').single();
  if (cErr) return json(req, { ok: true, skipped: 'already sent this week' });

  try {
    const base = `${Deno.env.get('SUPABASE_URL')}/functions/v1/newsletter?unsubscribe=`;
    const sent = await sendBatch(recipients.map((r) => issue(events, r, base + r.token, address!)));
    await db.from('newsletter_issues').update({ status: 'sent', sent_count: sent, sent_at: new Date().toISOString() }).eq('id', claimed.id);
    return json(req, { ok: true, week, sent });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.from('newsletter_issues').update({ status: 'failed', error: message }).eq('id', claimed.id);
    return json(req, { error: message }, 502);
  }
});
