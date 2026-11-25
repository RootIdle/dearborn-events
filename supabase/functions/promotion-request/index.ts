// A promotion request (POST from exploredearborn.com/promote or the submit form). Nothing is paid here: the
// team reviews it and sends an invoice from Zoho Books, and it goes live once marked paid in the admin portal.
// Public, so it trusts nothing from the browser: the price comes from promotion_packages, the event must be a
// real upcoming event (or the organizer's own fresh submission), and spots are limited per week.
import { addDays, CAPACITY, cors, detroitDate, json, serviceClient, SITE } from '../_shared/common.ts';
import { esc, sendEmail, shell } from '../_shared/email.ts';

type Body = {
  package?: string;
  event_id?: string;
  submission_id?: string;
  starts_on?: string;
  contact_name?: string;
  contact_email?: string;
  organization?: string;
  lang?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// Both inboxes get every request. CONTACT_TO (comma-separated) overrides, as for the contact form.
const TEAM = () => (Deno.env.get('CONTACT_TO') ?? 'hello@exploredearborn.com').split(',').map((a) => a.trim()).filter(Boolean);
const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  let b: Body;
  try {
    b = await req.json();
  } catch {
    return json(req, { error: 'Invalid request' }, 400);
  }
  const fail = (error: string, status = 400) => json(req, { error }, status);
  const db = serviceClient();
  const ar = b.lang === 'ar';

  const name = (b.contact_name ?? '').trim();
  const email = (b.contact_email ?? '').trim().toLowerCase();
  const organization = (b.organization ?? '').trim().slice(0, 140) || null;
  if (name.length < 2 || name.length > 80) return fail('Please add your name.');
  if (!EMAIL.test(email) || email.length > 254) return fail('Please add a valid email address.');

  const { data: pkg } = await db.from('promotion_packages').select('*').eq('code', b.package ?? '').eq('active', true).maybeSingle();
  if (!pkg) return fail('Please choose a promotion.');

  // A couple of requests is normal; dozens from one address are not.
  const { count: recent } = await db.from('promotions').select('id', { count: 'exact', head: true })
    .eq('contact_email', email).gte('created_at', new Date(Date.now() - 3_600_000).toISOString());
  if ((recent ?? 0) >= 5) return fail('Too many requests. Please try again in an hour.', 429);
  // And overall: each request emails the address typed in, so a flood from many addresses is stopped too.
  const { count: all } = await db.from('promotions').select('id', { count: 'exact', head: true })
    .gte('created_at', new Date(Date.now() - 3_600_000).toISOString());
  if ((all ?? 0) >= 30) return fail('We’re getting a lot of requests right now. Please try again in an hour, or email hello@exploredearborn.com.', 429);

  // What's being promoted: an event already in the app, or the submission just sent.
  let title: string;
  let eventDay: string;
  let eventId: string | null = null;
  let submissionId: string | null = null;
  if (b.event_id && UUID.test(b.event_id)) {
    const { data: e } = await db.from('events').select('id, title, starts_at, ends_at, kind, status, hidden, duplicate_of, sold_out').eq('id', b.event_id).maybeSingle();
    if (!e || e.kind !== 'event' || e.status !== 'scheduled' || e.hidden || e.duplicate_of) return fail('That event can’t be promoted.');
    if (e.sold_out) return fail('That event is sold out.');
    if (new Date(e.ends_at ?? e.starts_at).getTime() < Date.now()) return fail('That event has already happened.');
    title = e.title;
    eventDay = detroitDate(new Date(e.starts_at));
    eventId = e.id;
  } else if (b.submission_id && UUID.test(b.submission_id)) {
    const { data: s } = await db.from('event_submissions').select('id, title, starts_at, submitter_email, status, created_at').eq('id', b.submission_id).maybeSingle();
    if (!s || s.status !== 'pending' || s.submitter_email.toLowerCase() !== email) return fail('We couldn’t find that submission.');
    if (Date.now() - new Date(s.created_at).getTime() > 2 * 3_600_000) return fail('Please promote this event from exploredearborn.com/promote.');
    if (new Date(s.starts_at).getTime() < Date.now()) return fail('That event has already happened.');
    title = s.title;
    eventDay = detroitDate(new Date(s.starts_at));
    submissionId = s.id;
  } else {
    return fail('Please choose an event.');
  }

  // Dates. Spotlight (and the old Featured) starts on the chosen day; Boost started when paid. None runs past the event.
  const today = detroitDate(new Date());
  let startsOn = today;
  if (pkg.kind !== 'boost') {
    if (!b.starts_on || !/^\d{4}-\d{2}-\d{2}$/.test(b.starts_on)) return fail('Please choose a start date.');
    if (b.starts_on < today) return fail('The start date has passed.');
    if (b.starts_on > eventDay) return fail('The start date is after the event.');
    startsOn = b.starts_on;
  }
  const endsOn = [addDays(startsOn, pkg.days - 1), eventDay].sort()[0];

  const { data: load, error: loadErr } = await db.rpc('promotion_load', { p_kind: pkg.kind, p_from: startsOn, p_to: endsOn, p_position: pkg.position ?? null });
  if (loadErr) return fail('Something went wrong. Please try again.', 500);
  if ((load as number) >= CAPACITY[pkg.kind]) {
    if (pkg.kind === 'spot') {
      return fail(ar ? 'هذا الموضع محجوز في تلك التواريخ. اختر تاريخ بدء آخر أو موضعًا آخر.' : 'That Spotlight position is booked for those dates. Please pick another start date or another position.', 409);
    }
    return fail(pkg.kind === 'featured' ? 'Featured is fully booked for those dates. Please pick another start date.' : 'Boost is fully booked right now. Please try again in a few days.', 409);
  }

  const { data: promo, error: insErr } = await db.from('promotions').insert({
    kind: pkg.kind, position: pkg.position ?? null, package: pkg.code, price_cents: pkg.price_cents, event_id: eventId, submission_id: submissionId,
    starts_on: startsOn, ends_on: endsOn, contact_name: name, contact_email: email, organization,
    status: 'pending', payment_status: 'unpaid',
  }).select('id').single();
  if (insErr || !promo) return fail('Something went wrong. Please try again.', 500);

  // Emails: the team gets everything needed for the invoice; the organizer gets a confirmation. The request
  // is saved either way, so a failed email doesn't fail it.
  const dates = pkg.kind !== 'boost' ? `${day(startsOn)} – ${day(endsOn)}` : `${pkg.days} days from when it’s paid (ends by ${day(endsOn)})`;
  const rows: [string, string][] = [
    ['Promotion', `${pkg.label} · ${money(pkg.price_cents)}`],
    ['Event', title],
    ['Dates', dates],
    ['Name', name],
    ['Email', email],
    ...(organization ? ([['Organization', organization]] as [string, string][]) : []),
    ...(submissionId ? ([['Note', 'New event from the submit form: approve it in Submissions first.']] as [string, string][]) : []),
  ];
  const table = rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#66737a;white-space:nowrap">${esc(k)}</td><td style="padding:4px 0"><strong>${esc(v)}</strong></td></tr>`).join('');
  try {
    await sendEmail({
      to: TEAM(),
      subject: `Promotion request: ${pkg.label} for ${title}`.slice(0, 150),
      html: shell(`<p style="margin:0 0 12px"><strong>New promotion request.</strong> Invoice it from Zoho Books, then approve and mark it paid in the admin portal.</p><table role="presentation" cellpadding="0" cellspacing="0" style="font-size:15px">${table}</table><p style="margin:16px 0 0"><a href="${SITE()}/admin/">Open the admin portal</a></p>`),
      text: `New promotion request. Invoice it from Zoho Books, then approve and mark it paid in the admin portal.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}`,
      reply_to: `${name.replace(/[<>",]/g, '')} <${email}>`,
    });
  } catch (e) {
    console.error('team email', e instanceof Error ? e.message : e);
  }
  try {
    const first = name.split(' ')[0];
    await sendEmail({
      to: email,
      subject: ar ? `استلمنا طلب الترويج: ${title}`.slice(0, 150) : `We got your promotion request: ${title}`.slice(0, 150),
      html: shell(
        ar
          ? `<div dir="rtl"><p>مرحبًا ${esc(first)}،</p><p>شكرًا لطلبك ترويج <strong>${esc(title)}</strong> (${esc(pkg.label)}، ${esc(money(pkg.price_cents))}). سنراجعه خلال يوم عمل واحد عادةً، ثم نرسل لك فاتورة بالبريد الإلكتروني. يبدأ الترويج بعد دفع الفاتورة.</p><p>لا يلزمك فعل أي شيء الآن.</p></div>`
          : `<p>Hi ${esc(first)},</p><p>Thanks for your request to promote <strong>${esc(title)}</strong> (${esc(pkg.label)}, ${esc(money(pkg.price_cents))}). We usually review requests within one business day, then email you an invoice. The promotion starts once the invoice is paid.</p><p>There’s nothing else you need to do right now.</p>`,
      ),
      text: ar
        ? `مرحبًا ${first}،\n\nشكرًا لطلبك ترويج ${title}. سنراجعه خلال يوم عمل واحد عادةً، ثم نرسل لك فاتورة. يبدأ الترويج بعد دفع الفاتورة.`
        : `Hi ${first},\n\nThanks for your request to promote ${title} (${pkg.label}, ${money(pkg.price_cents)}). We usually review requests within one business day, then email you an invoice. The promotion starts once the invoice is paid.`,
    });
  } catch (e) {
    console.error('confirmation email', e instanceof Error ? e.message : e);
  }

  return json(req, { ok: true, id: promo.id });
});
