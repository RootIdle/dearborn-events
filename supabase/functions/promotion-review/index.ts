// Admin decisions on a paid promotion (from the admin portal). Only signed-in admins with MFA (is_admin()).
//   approve  charge the authorized card and put the promotion live on its dates
//   reject   release the hold (or refund, if it was already charged)
//   refund   refund an approved promotion and take it down (e.g. the event was cancelled)
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

import { addDays, CAPACITY, cors, detroitDate, json, serviceClient } from '../_shared/common.ts';
import { stripe } from '../_shared/stripe.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  // Who's asking: the caller's own session must pass is_admin() (listed, confirmed, MFA).
  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: admin } = await asCaller.rpc('is_admin');
  if (admin !== true) return json(req, { error: 'Not allowed' }, 403);

  const { promotion_id, action, note } = (await req.json().catch(() => ({}))) as { promotion_id?: string; action?: string; note?: string };
  const db = serviceClient();
  const { data: p } = await db.from('promotions').select('*, package_row:promotion_packages(days), event:events(starts_at, ends_at, status)').eq('id', promotion_id ?? '').maybeSingle();
  if (!p) return json(req, { error: 'Promotion not found' }, 404);
  const reviewed = { reviewed_at: new Date().toISOString(), review_note: (note ?? '').slice(0, 500) || p.review_note };

  try {
    if (action === 'approve') {
      if (p.status !== 'pending' || p.payment_status !== 'authorized') return json(req, { error: `Can’t approve: it’s ${p.status} / ${p.payment_status}.` }, 409);
      if (!p.event_id || !p.event) return json(req, { error: 'Approve the event in Submissions first, then approve the promotion.' }, 409);
      if (p.event.status !== 'scheduled') return json(req, { error: 'The event is cancelled. Reject the promotion instead.' }, 409);
      const today = detroitDate(new Date());
      const eventDay = detroitDate(new Date(p.event.starts_at));
      // Boost runs from today; Featured keeps its booked week (whatever is left of it).
      const startsOn = p.kind === 'boost' ? today : [p.starts_on, today].sort().reverse()[0];
      const endsOn = p.kind === 'boost' ? [addDays(today, (p.package_row?.days ?? 7) - 1), eventDay].sort()[0] : p.ends_on;
      if (endsOn < startsOn) return json(req, { error: 'Its dates have passed. Reject it to release the hold.' }, 409);
      const { data: load } = await db.rpc('promotion_load', { p_kind: p.kind, p_from: startsOn, p_to: endsOn, p_except: p.id });
      if ((load as number) >= CAPACITY[p.kind]) return json(req, { error: `All ${CAPACITY[p.kind]} ${p.kind} spots are taken for those dates.` }, 409);
      await stripe(`/payment_intents/${p.stripe_payment_intent}/capture`, {}, { idempotencyKey: `capture-${p.id}` });
      await db.from('promotions').update({ status: 'approved', payment_status: 'captured', starts_on: startsOn, ends_on: endsOn, ...reviewed }).eq('id', p.id);
      return json(req, { ok: true, starts_on: startsOn, ends_on: endsOn });
    }

    if (action === 'reject') {
      if (!['pending', 'awaiting_payment', 'expired'].includes(p.status)) return json(req, { error: `Can’t reject: it’s ${p.status}.` }, 409);
      let payment = p.payment_status;
      if (p.payment_status === 'authorized') {
        await stripe(`/payment_intents/${p.stripe_payment_intent}/cancel`, {}, { idempotencyKey: `cancel-${p.id}` });
        payment = 'released';
      }
      await db.from('promotions').update({ status: 'rejected', payment_status: payment, ...reviewed }).eq('id', p.id);
      return json(req, { ok: true });
    }

    if (action === 'refund') {
      if (p.payment_status !== 'captured') return json(req, { error: 'Only charged promotions can be refunded.' }, 409);
      await stripe('/refunds', { payment_intent: p.stripe_payment_intent }, { idempotencyKey: `refund-${p.id}` });
      await db.from('promotions').update({ status: 'cancelled', payment_status: 'refunded', ...reviewed }).eq('id', p.id);
      return json(req, { ok: true });
    }

    return json(req, { error: 'Unknown action' }, 400);
  } catch (err) {
    console.error('review failed', err);
    return json(req, { error: `Stripe: ${err instanceof Error ? err.message : String(err)}` }, 502);
  }
});
