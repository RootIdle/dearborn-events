import { createClient } from '@supabase/supabase-js';

/**
 * Same project and public key as the app. What an admin may change is enforced by the database
 * (is_admin() + row-level security), not by this page.
 */
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY, {
  auth: { persistSession: true, storageKey: 'explore-dearborn-admin' },
});

export const TZ = 'America/Detroit';

// A date-only value ("2026-10-22") is a calendar day; read it at noon so no timezone shifts it a day.
const asDate = (iso: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso);

export const fmtDate = (iso: string | null, withTime = true) =>
  iso
    ? asDate(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) })
    : '';

/** "2026-10-23T18:00" in Detroit time, for <input type="datetime-local">. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** The reverse of toLocalInput: a Detroit wall time to an ISO instant. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const [d, t = '00:00'] = value.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = t.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, day, hh, mm);
  const shown = toLocalInput(new Date(guess).toISOString());
  const [sd, st] = shown.split('T');
  const [sy, sm, sday] = sd.split('-').map(Number);
  const [sh, smin] = st.split(':').map(Number);
  const offset = Date.UTC(sy, sm - 1, sday, sh, smin) - guess;
  return new Date(guess - offset).toISOString();
}

/** Uploads an image to the public event-images bucket and returns its URL. */
export async function uploadImage(file: File, folder: 'admin' | 'businesses'): Promise<string> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('event-images').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl;
}

/** Only http(s) links are ever rendered as links (no javascript: or data: URLs from imported data). */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

export function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  if (/conflicting key value violates exclusion constraint/i.test(msg)) return 'That slot is already booked for some of those dates.';
  if (/row-level security/i.test(msg)) return 'Not allowed: this account is not an admin.';
  return msg;
}
