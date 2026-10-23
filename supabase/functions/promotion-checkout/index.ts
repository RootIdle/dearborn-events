// Starts a Stripe Checkout for a promotion (POST from exploredearborn.com/submit or /promote). Public, so it
// trusts nothing from the browser: the price comes from promotion_packages, the event must be a real
// upcoming event (or the organizer's own fresh submission), and spots are limited per week.
// The card is only authorized here; promotion-review charges it on approval.
import { addDays, CAPACITY, cors, detroitDate, json, serviceClient, SITE } from '../_shared/common.ts';
import { stripe } from '../_shared/stripe.ts';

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

  // A few abandoned checkouts are normal; dozens from one address are not.
  const { count: recent } = await db.from('promotions').select('id', { count: 'exact', head: true })
    .eq('contact_email', email).gte('created_at', new Date(Date.now() - 3_600_000).toISOString());
  if ((recent ?? 0) >= 5) return fail('Too many attempts. Please try again in an hour.', 429);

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

  // Dates. Featured starts on the chosen day; Boost starts when it's approved. Neither runs past the event.
  const today = detroitDate(new Date());
  let startsOn = today;
  if (pkg.kind === 'featured') {
    if (!b.starts_on || !/^\d{4}-\d{2}-\d{2}$/.test(b.starts_on)) return fail('Please choose a start date.');
    if (b.starts_on < today) return fail('The start date has passed.');
    if (b.starts_on > eventDay) return fail('The start date is after the event.');
    startsOn = b.starts_on;
  }
  const endsOn = [addDays(startsOn, pkg.days - 1), eventDay].sort()[0];

  const { data: load, error: loadErr } = await db.rpc('promotion_load', { p_kind: pkg.kind, p_from: startsOn, p_to: endsOn });
  if (loadErr) return fail('Something went wrong. Please try again.', 500);
  if ((load as number) >= CAPACITY[pkg.kind]) {
    return fail(pkg.kind === 'featured' ? 'Featured is fully booked for those dates. Please pick another start date.' : 'Boost is fully booked right now. Please try again in a few days.', 409);
  }

  const { data: promo, error: insErr } = await db.from('promotions').insert({
    kind: pkg.kind, package: pkg.code, price_cents: pkg.price_cents, event_id: eventId, submission_id: submissionId,
    starts_on: startsOn, ends_on: endsOn, contact_name: name, contact_email: email, organization,
  }).select('id').single();
  if (insErr || !promo) return fail('Something went wrong. Please try again.', 500);

  const base = `${SITE()}${ar ? '/ar' : ''}`;
  try {
    const session = await stripe<{ id: string; url: string }>('/checkout/sessions', {
      mode: 'payment',
      // Card covers Apple Pay and Google Pay too: Checkout offers the wallet the device supports.
      payment_method_types: ['card'],
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: pkg.price_cents, product_data: { name: `${pkg.label}: ${title}`.slice(0, 250) } } }],
      customer_email: email,
      client_reference_id: promo.id,
      metadata: { promotion_id: promo.id },
      payment_intent_data: {
        capture_method: 'manual',
        description: `Explore Dearborn ${pkg.label} for “${title}”`.slice(0, 500),
        metadata: { promotion_id: promo.id },
      },
      submit_type: 'pay',
      custom_text: { submit: { message: ar ? 'لن تُخصم أي رسوم إلا بعد موافقتنا على الترويج. إذا لم نوافق، يُلغى الحجز على بطاقتك.' : 'You’re only charged once we approve the promotion. If we don’t, the hold on your card is released.' } },
      success_url: `${base}/promote/thanks/?p=${promo.id}`,
      cancel_url: `${base}/promote/?cancelled=1`,
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
    }, { idempotencyKey: `checkout-${promo.id}` });
    await db.from('promotions').update({ stripe_session_id: session.id }).eq('id', promo.id);
    return json(req, { url: session.url });
  } catch (err) {
    console.error('checkout failed', err);
    await db.from('promotions').update({ status: 'cancelled', payment_status: 'failed', review_note: String(err).slice(0, 300) }).eq('id', promo.id);
    return fail('Payment couldn’t start. Please try again.', 502);
  }
});
