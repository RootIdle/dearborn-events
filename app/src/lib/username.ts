import { t, type TKey } from '@/i18n';
import { supabase } from '@/lib/supabase';

export const USERNAME_MAX = 30;

/** Only what a username can contain, as it's typed. */
export const cleanUsername = (v: string) => v.toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, USERNAME_MAX);

/** The shape rules, checked instantly; the server has the final say on everything. */
export function usernameShapeProblem(v: string): string | null {
  if (v.length < 3) return 'too_short';
  if (/^\.|\.$|\.\./.test(v)) return 'periods';
  if (!/[a-z]/.test(v)) return 'needs_letter';
  if (/\.(com|net|org|gov|edu|info|biz|xyz|app)$/.test(v)) return 'looks_like_link';
  return null;
}

export function usernameMessage(problem: string): string {
  const key = `username.${problem}` as TKey;
  const text = t(key);
  return text === key ? t('username.unavailable') : text;
}

/** Null when it's free. */
export async function checkUsername(name: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('username_status', { p_name: name });
  if (error) throw error;
  return data as string | null;
}

/** Saves it, or throws the reason in words. */
export async function saveUsername(name: string): Promise<void> {
  const { data, error } = await supabase.rpc('set_my_username', { p_name: name });
  if (error) throw error;
  if (data) throw new Error(usernameMessage(data as string));
}
