// Sending through Resend, and the branded email shell, for the welcome email and the newsletter.
import { SITE } from './common.ts';

export const FROM = 'Explore Dearborn <hello@exploredearborn.com>';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export type Attachment = { filename: string; content: string; content_type?: string };
export type Email = { from?: string; to: string | string[]; reply_to?: string; subject: string; html: string; text: string; headers?: Record<string, string>; attachments?: Attachment[] };

async function resend<T>(path: string, body: unknown): Promise<T> {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) throw new Error('RESEND_API_KEY is not set');
  const res = await fetch(`https://api.resend.com${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out?.message ?? `Resend ${res.status}`);
  return out as T;
}

export const sendEmail = (e: Email) => resend<{ id: string }>('/emails', { from: FROM, ...e });

/** Up to 100 emails per call. Returns how many were accepted. */
export async function sendBatch(list: Email[]): Promise<number> {
  let sent = 0;
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100).map((e) => ({ from: FROM, ...e }));
    const out = await resend<{ data?: unknown[] }>('/emails/batch', chunk);
    sent += out.data?.length ?? chunk.length;
  }
  return sent;
}

/** The white card on cream, logo on top; `footer` is small print under the card (unsubscribe, address). */
export function shell(inner: string, footer = ''): string {
  return `<!doctype html><html><body style="margin:0;background:#f7f4ee;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#12232b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:32px">
<tr><td><img src="${SITE()}/assets/brand/explore-dearborn-horizontal.png" alt="Explore Dearborn" width="220" style="display:block;margin-bottom:24px"></td></tr>
<tr><td style="font-size:16px;line-height:1.55">${inner}</td></tr></table>
${footer ? `<p style="max-width:560px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#7a8a90;text-align:center">${footer}</p>` : ''}
</td></tr></table></body></html>`;
}

export const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#0e4a5c;color:#ffffff;text-decoration:none;font-weight:600;padding:13px 22px;border-radius:10px">${esc(label)}</a>`;
