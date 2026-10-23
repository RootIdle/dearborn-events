// Stripe → us. Signed events only. Moves a promotion along as its payment changes:
//   checkout.session.completed  card authorized → waits in the review queue ('pending')
//   checkout.session.expired    checkout abandoned → 'cancelled'
//   payment_intent.canceled     hold released (by a rejection, or it lapsed before review → 'expired')
//   charge.refunded             refunded
import { serviceClient } from '../_shared/common.ts';
import { stripe, verifyWebhook } from '../_shared/stripe.ts';

type StripeEvent = { type: string; data: { object: Record<string, unknown> } };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const raw = await req.text();
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!secret || !(await verifyWebhook(raw, req.headers.get('Stripe-Signature'), secret))) return new Response('Bad signature', { status: 400 });

  const event = JSON.parse(raw) as StripeEvent;
  const o = event.data.object;
  const promotionId = (o.metadata as Record<string, string> | undefined)?.promotion_id;
  if (!promotionId) return new Response('ok'); // not ours
  const db = serviceClient();

  switch (event.type) {
    case 'checkout.session.completed': {
      const pi = await stripe<{ id: string; status: string }>(`/payment_intents/${o.payment_intent}`, {}, { method: 'GET' });
      if (pi.status !== 'requires_capture') break;
      await db.from('promotions').update({ status: 'pending', payment_status: 'authorized', stripe_payment_intent: pi.id })
        .eq('id', promotionId).eq('status', 'awaiting_payment');
      break;
    }
    case 'checkout.session.expired':
      await db.from('promotions').update({ status: 'cancelled' }).eq('id', promotionId).eq('status', 'awaiting_payment');
      break;
    case 'payment_intent.canceled':
      await db.from('promotions').update({ payment_status: 'released' }).eq('id', promotionId).eq('payment_status', 'authorized');
      // Still waiting for review means the authorization lapsed (about 7 days for cards).
      await db.from('promotions').update({ status: 'expired' }).eq('id', promotionId).eq('status', 'pending');
      break;
    case 'charge.refunded':
      await db.from('promotions').update({ payment_status: 'refunded' }).eq('id', promotionId);
      break;
  }
  return new Response('ok');
});
