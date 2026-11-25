// Admin decisions on a promotion request (from the admin portal). Only signed-in admins with MFA (is_admin()).
// Payment is by invoice from Zoho Books, outside the app; a promotion is live only once paid or comped.
//   approve    book its dates and mark it invoiced (optionally with the Zoho invoice number)
//   paid       the invoice is paid: it goes live on its booked dates (the old Boost ran its days from today)
//   comp       live at no charge
//   reject     decline the request
//   cancel     take an approved promotion down (any refund happens in Zoho)
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

import { addDays, CAPACITY, cors, detroitDate, json, serviceClient } from '../_shared/common.ts';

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

  const { promotion_id, action, note, invoice_number } = (await req.json().catch(() => ({}))) as {
    promotion_id?: string;
    action?: string;
    note?: string;
    invoice_number?: string;
  };
  const db = serviceClient();
  const { data: p } = await db.from('promotions').select('*, package_row:promotion_packages(days), event:events(starts_at, ends_at, status)').eq('id', promotion_id ?? '').maybeSingle();
  if (!p) return json(req, { error: 'Promotion not found' }, 404);
  const now = new Date().toISOString();
  const reviewed = { reviewed_at: now, review_note: (note ?? '').slice(0, 500) || p.review_note };
  const invoice = (invoice_number ?? '').trim().slice(0, 60) || p.invoice_number;
  const today = detroitDate(new Date());

  /** Its dates from `from` (Boost: its package's days; Spotlight and Featured: what's left of its booked dates), checked for room. */
  async function datesFrom(from: string): Promise<{ startsOn: string; endsOn: string } | Response> {
    if (!p.event_id || !p.event) return json(req, { error: 'Approve the event in Submissions first, then the promotion.' }, 409);
    if (p.event.status !== 'scheduled') return json(req, { error: 'The event is cancelled. Reject the promotion instead.' }, 409);
    const eventDay = detroitDate(new Date(p.event.starts_at));
    const startsOn = p.kind === 'boost' ? from : [p.starts_on, from].sort().reverse()[0];
    const endsOn = p.kind === 'boost' ? [addDays(from, (p.package_row?.days ?? 7) - 1), eventDay].sort()[0] : p.ends_on;
    if (endsOn < startsOn) return json(req, { error: 'Its dates have passed. Reject it instead.' }, 409);
    const { data: load } = await db.rpc('promotion_load', { p_kind: p.kind, p_from: startsOn, p_to: endsOn, p_except: p.id, p_position: p.position ?? null });
    if ((load as number) >= CAPACITY[p.kind]) {
      return json(req, { error: p.kind === 'spot' ? `Spotlight position ${p.position} is taken for some of those dates.` : `All ${CAPACITY[p.kind]} ${p.kind} spots are taken for those dates.` }, 409);
    }
    return { startsOn, endsOn };
  }

  if (action === 'approve') {
    if (p.status !== 'pending') return json(req, { error: `Can’t approve: it’s ${p.status}.` }, 409);
    const dates = await datesFrom(today);
    if (dates instanceof Response) return dates;
    await db.from('promotions').update({ status: 'approved', payment_status: 'invoiced', invoiced_at: now, invoice_number: invoice, starts_on: dates.startsOn, ends_on: dates.endsOn, ...reviewed }).eq('id', p.id);
    return json(req, { ok: true, starts_on: dates.startsOn, ends_on: dates.endsOn });
  }

  if (action === 'paid' || action === 'comp') {
    if (p.status !== 'approved' || !['invoiced', 'unpaid'].includes(p.payment_status)) return json(req, { error: `Can’t mark it ${action === 'paid' ? 'paid' : 'comped'}: it’s ${p.status} / ${p.payment_status}.` }, 409);
    // Boost runs its full length from the day it goes live; Featured keeps its booked dates.
    const dates = await datesFrom(today);
    if (dates instanceof Response) return dates;
    await db.from('promotions').update({
      payment_status: action === 'paid' ? 'paid' : 'comped',
      paid_at: action === 'paid' ? now : null,
      invoice_number: invoice,
      starts_on: dates.startsOn,
      ends_on: dates.endsOn,
      ...reviewed,
    }).eq('id', p.id);
    return json(req, { ok: true, starts_on: dates.startsOn, ends_on: dates.endsOn });
  }

  if (action === 'reject') {
    if (!['pending', 'awaiting_payment', 'expired'].includes(p.status)) return json(req, { error: `Can’t reject: it’s ${p.status}.` }, 409);
    await db.from('promotions').update({ status: 'rejected', ...reviewed }).eq('id', p.id);
    return json(req, { ok: true });
  }

  if (action === 'cancel') {
    if (p.status !== 'approved') return json(req, { error: 'Only approved promotions can be taken down.' }, 409);
    await db.from('promotions').update({ status: 'cancelled', ...reviewed }).eq('id', p.id);
    return json(req, { ok: true });
  }

  return json(req, { error: 'Unknown action' }, 400);
});
