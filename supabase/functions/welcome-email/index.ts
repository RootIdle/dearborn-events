// The welcome email, sent once per account. The app calls this right after a sign-in (lib/auth); it only
// sends when the account hasn't been welcomed yet (profiles.welcomed_at), so calling it again is harmless.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

import { cors, json, serviceClient, SITE } from '../_shared/common.ts';
import { button, esc, sendEmail, shell } from '../_shared/email.ts';

function welcome(first: string | null, lang: 'en' | 'ar') {
  if (lang === 'ar') {
    const hi = first ? `أهلًا ${esc(first)}! 🎉` : 'أهلًا بك! 🎉';
    const html = `<div dir="rtl" style="text-align:right">
<p style="margin:0 0 14px;font-size:22px;font-weight:700">${hi}</p>
<p style="margin:0 0 14px">مرحبًا بك في Explore Dearborn، كل ما يحدث في ديربورن في مكان واحد.</p>
<ul style="margin:0 0 18px;padding-right:20px">
<li>احفظ الفعاليات التي تعجبك واضغط «سأذهب» لخططك</li>
<li>فعّل الإشعارات لتعرف بأي تغيير وتتذكر قبل يوم</li>
<li>تصلك كل أسبوع رسالة بأفضل فعاليات الأسبوع</li>
</ul>
<p style="margin:0 0 22px">${button(SITE(), 'اكتشف ديربورن')}</p>
<p style="margin:0;color:#4f6670;font-size:14px">أسئلة؟ رد على هذه الرسالة فقط.</p></div>`;
    return { subject: 'أهلًا بك في Explore Dearborn 🎉', html: shell(html), text: `${first ? `أهلًا ${first}!` : 'أهلًا بك!'}\n\nمرحبًا بك في Explore Dearborn.\n\nhello@exploredearborn.com` };
  }
  const hi = first ? `Welcome, ${esc(first)}! 🎉` : 'Welcome! 🎉';
  const html = `<p style="margin:0 0 14px;font-size:22px;font-weight:700">${hi}</p>
<p style="margin:0 0 14px">You’re in. Explore Dearborn has everything happening around town in one place: concerts, festivals, markets, family fun and city events.</p>
<ul style="margin:0 0 18px;padding-left:20px">
<li>Save what catches your eye and tap <b>I’m going</b> for your plans</li>
<li>Turn on notifications for changes and a heads-up the day before</li>
<li>Look out for our weekly email with the best of the week</li>
</ul>
<p style="margin:0 0 22px">${button(SITE(), 'Explore Dearborn')}</p>
<p style="margin:0;color:#4f6670;font-size:14px">Questions? Just reply to this email.</p>`;
  const text = `${first ? `Welcome, ${first}!` : 'Welcome!'}\n\nYou're in. Explore Dearborn has everything happening around town in one place.\n\n- Save events and tap "I'm going" for your plans\n- Turn on notifications for changes and day-before reminders\n- Look out for our weekly email with the best of the week\n\nQuestions? Just reply to this email.\nhello@exploredearborn.com`;
  return { subject: 'Welcome to Explore Dearborn 🎉', html: shell(html), text };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: 'Method not allowed' }, 405);

  // Who's asking: the signed-in account (the function's JWT check already verified the token).
  const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: who } = await asCaller.auth.getUser();
  const user = who.user;
  if (!user?.email) return json(req, { ok: false, reason: 'no email' });

  const { lang } = (await req.json().catch(() => ({}))) as { lang?: string };
  const db = serviceClient();
  // Claim it first, so two sign-ins at once can't both send.
  const { data: claimed } = await db.from('profiles').update({ welcomed_at: new Date().toISOString() }).eq('id', user.id).is('welcomed_at', null).select('first_name');
  if (!claimed?.length) return json(req, { ok: true, already: true });

  try {
    const mail = welcome(claimed[0].first_name ?? null, lang === 'ar' ? 'ar' : 'en');
    await sendEmail({ to: user.email, ...mail });
    return json(req, { ok: true });
  } catch (e) {
    // Let it try again next sign-in.
    await db.from('profiles').update({ welcomed_at: null }).eq('id', user.id);
    console.error('welcome email', e instanceof Error ? e.message : e);
    return json(req, { ok: false }, 502);
  }
});
