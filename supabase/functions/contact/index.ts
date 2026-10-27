// The website's contact form (POST from exploredearborn.com/contact). Public, so it trusts nothing from the
// browser: submit_contact() validates, rate-limits and stores the message, then the team gets it by email
// with Reply-To set to the sender. The message is saved even if the email fails; admins also see it in the portal.
import { cors, json, serviceClient } from '../_shared/common.ts';

const FROM = 'Explore Dearborn <hello@exploredearborn.com>';
// Both inboxes get every message. CONTACT_TO (comma-separated) overrides.
const TO = () => (Deno.env.get('CONTACT_TO') ?? 'admin@spectecle.com,hello@exploredearborn.com').split(',').map((a) => a.trim()).filter(Boolean);

const TOPICS: Record<string, string> = {
  general: 'General question',
  correction: 'Event correction',
  promote: 'Promoting an event',
  account: 'Account or privacy request',
  partner: 'Partnership or press',
  other: 'Something else',
};

const ERRORS: Record<string, { en: string; ar: string }> = {
  name: { en: 'Please add your name.', ar: 'يرجى إضافة اسمك.' },
  email: { en: 'Please add a valid email address.', ar: 'يرجى إضافة بريد إلكتروني صحيح.' },
  message: { en: 'Please write a message (at least 10 characters).', ar: 'يرجى كتابة رسالة (10 أحرف على الأقل).' },
  too_many: { en: 'You’ve sent several messages today. We’ll reply soon.', ar: 'أرسلت عدة رسائل اليوم. سنرد عليك قريبًا.' },
  busy: { en: 'We’re getting a lot of messages right now. Please try again in an hour.', ar: 'نتلقى رسائل كثيرة الآن. يرجى المحاولة بعد ساعة.' },
  failed: { en: 'Something went wrong. Please try again.', ar: 'حدث خطأ ما. يرجى المحاولة مرة أخرى.' },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json(req, { error: ERRORS.failed.en }, 400);
  }
  const lang = b.lang === 'ar' ? 'ar' : 'en';
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : '');
  const p = { name: str('name'), email: str('email'), topic: str('topic'), message: str('message'), page: str('page'), website: str('website'), lang };

  const db = serviceClient();
  const { data: id, error } = await db.rpc('submit_contact', { p });
  if (error) {
    // The honeypot: look like it worked.
    if (/rejected/.test(error.message)) return json(req, { ok: true });
    const code = Object.keys(ERRORS).find((k) => error.message.includes(k)) ?? 'failed';
    if (code === 'failed') console.error('submit_contact', error.message);
    return json(req, { error: ERRORS[code][lang] }, 400);
  }

  // Tell the team. Failure is recorded on the message; the sender still sees "sent" since it's saved.
  const topic = TOPICS[p.topic] ?? TOPICS.general;
  const name = p.name.trim();
  const email = p.email.trim().toLowerCase();
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#1d2a30">
<p style="margin:0 0 4px;color:#66737a;font-size:13px">${esc(topic)}${lang === 'ar' ? ' · Arabic' : ''}</p>
<p style="margin:0 0 16px"><strong>${esc(name)}</strong> &lt;${esc(email)}&gt;</p>
<div style="white-space:pre-wrap;padding:14px 16px;background:#f6f3ec;border-radius:10px">${esc(p.message.trim())}</div>
<p style="margin:16px 0 0;color:#66737a;font-size:13px">Reply to this email to answer ${esc(name.split(' ')[0])}.${p.page ? ` Sent from ${esc(p.page.slice(0, 300))}.` : ''}</p>
</div>`;
  const patch: Record<string, string | null> = {};
  try {
    const key = Deno.env.get('RESEND_API_KEY');
    if (!key) throw new Error('RESEND_API_KEY is not set');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM,
        to: TO(),
        reply_to: `${name.replace(/[<>",]/g, '')} <${email}>`,
        subject: `${topic}: ${name}`.slice(0, 150),
        html,
      }),
    });
    const sent = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(sent?.message ?? `Resend ${res.status}`);
    patch.email_id = sent.id ?? null;
  } catch (e) {
    patch.email_error = e instanceof Error ? e.message : String(e);
    console.error('contact email', patch.email_error);
  }
  await db.from('contact_messages').update(patch).eq('id', id);
  return json(req, { ok: true });
});
