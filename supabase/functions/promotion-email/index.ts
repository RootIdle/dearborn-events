// Results emails to organizers, from the admin portal. Admins only (is_admin(): listed, confirmed, MFA).
//   send    email the promotion's private results link (to the contact, or another address) through Resend
//   status  ask Resend how each email sent for a promotion did (delivered, bounced, …) and record it
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

import { cors, detroitDate, json, serviceClient, SITE } from '../_shared/common.ts';

const RESEND = 'https://api.resend.com';
const FROM = 'Explore Dearborn <hello@exploredearborn.com>';
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function resend<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) throw new Error('RESEND_API_KEY is not set');
  const res = await fetch(`${RESEND}${path}`, { ...init, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...init.headers } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.message ?? `Resend ${res.status}`);
  return body as T;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });

type EventInfo = { title: string; starts_at: string; all_day: boolean; location_text: string | null; image_url: string | null };

/** "Saturday, October 24 · 7:00 PM" (or "· All day"), in Dearborn time. */
function whenOf(e: EventInfo): string {
  const date = new Date(e.starts_at).toLocaleDateString('en-US', { timeZone: 'America/Detroit', weekday: 'long', month: 'long', day: 'numeric' });
  return e.all_day ? `${date} · All day` : `${date} · ${new Date(e.starts_at).toLocaleTimeString('en-US', { timeZone: 'America/Detroit', hour: 'numeric', minute: '2-digit' })}`;
}

/** The event this email is about, as a small card: photo, name, when, where. */
function eventCard(e: EventInfo | null): string {
  if (!e) return '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e3ddd2;border-radius:12px;margin:0 0 22px">
${e.image_url ? `<tr><td><img src="${esc(e.image_url)}" alt="" width="456" style="display:block;width:100%;max-height:240px;object-fit:cover;border-radius:12px 12px 0 0"></td></tr>` : ''}
<tr><td style="padding:14px 16px">
<div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#4f6670;font-weight:600">Your event</div>
<div style="font-size:18px;font-weight:700;margin:4px 0">${esc(e.title)}</div>
<div style="font-size:14px;color:#4f6670">${esc(whenOf(e))}</div>
${e.location_text ? `<div style="font-size:14px;color:#4f6670">${esc(e.location_text)}</div>` : ''}
</td></tr></table>`;
}

function message(p: { contact_name: string; kind: string; starts_on: string; ends_on: string; report_token: string; event: EventInfo | null }) {
  const title = p.event?.title ?? 'your event';
  const link = `${SITE()}/report/?t=${p.report_token}`;
  const what = p.kind === 'featured' ? 'Featured' : 'Boost';
  const live = p.starts_on <= detroitDate(new Date());
  const intro = live
    ? `Your ${what} promotion for “${title}” is live in the Explore Dearborn app (${day(p.starts_on)} – ${day(p.ends_on)}).`
    : `Your ${what} promotion for “${title}” starts ${day(p.starts_on)} and runs through ${day(p.ends_on)}.`;
  const subject = `Your Explore Dearborn results: ${title}`;
  const details = p.event ? `${p.event.title}\n${whenOf(p.event)}${p.event.location_text ? `\n${p.event.location_text}` : ''}\n\n` : '';
  const text = `Hi ${p.contact_name},\n\n${intro}\n\n${details}Follow its results here, updated every day: views, people reached, taps and ticket taps.\n${link}\n\nAll your promotions, any time: ${SITE()}/promote/my/\n\nThanks for being part of Explore Dearborn.\nhello@exploredearborn.com`;
  const html = `<!doctype html><html><body style="margin:0;background:#f7f4ee;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#12232b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px">
<tr><td><img src="${SITE()}/assets/brand/explore-dearborn-horizontal.png" alt="Explore Dearborn" width="220" style="display:block;margin-bottom:24px"></td></tr>
<tr><td style="font-size:16px;line-height:1.55">
<p style="margin:0 0 14px">Hi ${esc(p.contact_name)},</p>
<p style="margin:0 0 18px">${esc(intro)}</p>
${eventCard(p.event)}
<p style="margin:0 0 22px">Follow its results here, updated every day: views, people reached, taps and ticket taps.</p>
<p style="margin:0 0 26px"><a href="${link}" style="display:inline-block;background:#0e4a5c;color:#ffffff;text-decoration:none;font-weight:600;padding:13px 22px;border-radius:10px">See your results</a></p>
<p style="margin:0 0 14px;color:#4f6670;font-size:14px">See all your promotions any time at <a href="${SITE()}/promote/my/" style="color:#0e4a5c">My promotions</a>.</p>
<p style="margin:0;color:#4f6670;font-size:14px">Thanks for being part of Explore Dearborn.<br>Questions? Just reply to this email.</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

// Resend's last event for an email, as our status.
const STATUS: Record<string, string> = {
  sent: 'sent', delivered: 'delivered', delivery_delayed: 'delivery_delayed', bounced: 'bounced', complained: 'complained',
  opened: 'delivered', clicked: 'delivered', failed: 'failed', canceled: 'failed', scheduled: 'sending', queued: 'sending',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: admin } = await asCaller.rpc('is_admin');
  if (admin !== true) return json(req, { error: 'Not allowed' }, 403);
  const { data: who } = await asCaller.auth.getUser();

  const { promotion_id, action, to } = (await req.json().catch(() => ({}))) as { promotion_id?: string; action?: string; to?: string };
  const db = serviceClient();
  const { data: p } = await db.from('promotions').select('id, status, kind, starts_on, ends_on, contact_name, contact_email, report_token, event:events(title, starts_at, all_day, location_text, image_url)').eq('id', promotion_id ?? '').maybeSingle();
  if (!p) return json(req, { error: 'Promotion not found' }, 404);

  if (action === 'send') {
    if (p.status !== 'approved') return json(req, { error: 'Only approved promotions have a results page to send.' }, 409);
    const address = (to ?? p.contact_email).trim().toLowerCase();
    if (!EMAIL.test(address)) return json(req, { error: 'That email address doesn’t look right.' }, 400);
    const m = message(p as never);
    const { data: row } = await db.from('promotion_emails').insert({ promotion_id: p.id, to_email: address, subject: m.subject, sent_by: who.user?.email ?? null }).select('id').single();
    try {
      const sent = await resend<{ id: string }>('/emails', {
        method: 'POST',
        headers: { 'Idempotency-Key': `results-${row!.id}` },
        body: JSON.stringify({ from: FROM, to: [address], reply_to: 'hello@exploredearborn.com', subject: m.subject, html: m.html, text: m.text, tags: [{ name: 'type', value: 'promotion_results' }] }),
      });
      await db.from('promotion_emails').update({ resend_id: sent.id, status: 'sent' }).eq('id', row!.id);
      return json(req, { ok: true, to: address });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      await db.from('promotion_emails').update({ status: 'failed', error }).eq('id', row!.id);
      return json(req, { error: `Not sent: ${error}` }, 502);
    }
  }

  if (action === 'status') {
    const { data: emails } = await db.from('promotion_emails').select('id, resend_id, status').eq('promotion_id', p.id).not('resend_id', 'is', null);
    for (const e of emails ?? []) {
      if (['delivered', 'bounced', 'complained', 'failed'].includes(e.status)) continue; // final
      try {
        const info = await resend<{ last_event?: string }>(`/emails/${e.resend_id}`);
        await db.from('promotion_emails').update({ status: STATUS[info.last_event ?? ''] ?? e.status, checked_at: new Date().toISOString() }).eq('id', e.id);
      } catch (err) {
        console.warn('status check failed', e.id, err);
      }
    }
    return json(req, { ok: true });
  }

  return json(req, { error: 'Unknown action' }, 400);
});
