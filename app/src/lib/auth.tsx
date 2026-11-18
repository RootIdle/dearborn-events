import type { Session } from '@supabase/supabase-js';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { App } from '@/constants/app';
import { getLang } from '@/i18n';
import { deleteAllProfilePhotos } from '@/lib/avatar';
import { supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

/** Providers stay hidden until their credentials exist (see README → Sign-in setup). */
export const AuthProviders = {
  apple: Platform.OS === 'ios' && process.env.EXPO_PUBLIC_AUTH_APPLE === '1',
  google: process.env.EXPO_PUBLIC_AUTH_GOOGLE === '1',
};

export type Profile = {
  id: string;
  username: string | null;
  avatar_url: string | null;
  show_attendance: boolean;
  locale: 'en' | 'ar';
  theme_pref: 'light' | 'dark' | 'system';
  interests: string[];
  home_neighborhoods: string[];
  birth_year: number | null;
  hide_from_friends_going: boolean;
  leaderboard_opt_out?: boolean;
  notif_prefs: Record<string, { push?: boolean; email?: boolean }>;
  onboarded_at: string | null;
};

type AuthContextValue = {
  session: Session | null;
  profile: Profile | null;
  /** False until the stored session has been read on launch. */
  ready: boolean;
  refreshProfile: () => Promise<Profile | null>;
};

const AuthContext = createContext<AuthContextValue>({
  session: null,
  profile: null,
  ready: false,
  refreshProfile: async () => null,
});

async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase
    .from('profiles')
    .select('id, username, avatar_url, show_attendance, locale, theme_pref, interests, home_neighborhoods, birth_year, hide_from_friends_going, notif_prefs, onboarded_at, leaderboard_opt_out')
    .eq('id', userId)
    .maybeSingle<Profile>();
  return data;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (userId ? fetchProfile(userId) : Promise.resolve(null)).then((p) => !cancelled && setProfile(p));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Reads the live session, not the one from when the caller rendered: the sign-in screen calls this right after
  // signing in, while its copy still dates from signed out (that used to wipe the profile and show the email).
  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const id = data.session?.user.id ?? null;
    const p = id ? await fetchProfile(id) : null;
    if (id && !p) return null; // a failed read never blanks a loaded profile
    setProfile(p);
    return p;
  }, []);

  const value = useMemo(() => ({ session, profile, ready, refreshProfile }), [session, profile, ready, refreshProfile]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const { session, profile, ready, refreshProfile } = use(AuthContext);
  return {
    session,
    profile,
    ready,
    refreshProfile,
    user: session?.user ?? null,
    username: profile?.username ?? null,
  };
}

/** The signed-in user's profile, read fresh (safe to call right after sign-in). */
export async function getMyProfile(): Promise<Profile | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ? fetchProfile(data.session.user.id) : null;
}

/** Whether this person shows on Going lists. (Usernames save through lib/username, where the rules are checked.) */
export async function updateMyProfile(userId: string, patch: { show_attendance?: boolean }) {
  const { error } = await supabase.from('profiles').update(patch).eq('id', userId);
  if (error) throw error;
}

/** The welcome email; the server sends it only once per account, so calling after every sign-in is fine. */
export function sendWelcome() {
  supabase.functions.invoke('welcome-email', { body: { lang: getLang() } }).catch(() => {});
}

/** The weekly email with the best events (accounts only). */
export async function getNewsletter(userId: string): Promise<boolean> {
  const { data } = await supabase.from('profiles').select('newsletter').eq('id', userId).maybeSingle();
  return data?.newsletter ?? true;
}
export async function setNewsletter(userId: string, on: boolean) {
  const { error } = await supabase.from('profiles').update({ newsletter: on }).eq('id', userId);
  if (error) throw error;
}

/** Records that the signed-in account agreed to this version of the Terms and Privacy Policy. */
export async function acceptTerms(version: string) {
  const { error } = await supabase.rpc('accept_terms', { p_version: version });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Sign-in methods
// ---------------------------------------------------------------------------

/**
 * App Review can't receive our emails, so this one account skips the email and its
 * "code" is a 6-digit password (set in Supabase, given to Apple in the review notes).
 */
const isReviewAccount = (email: string) => email.trim().toLowerCase() === App.reviewEmail;

export async function sendEmailCode(email: string) {
  if (isReviewAccount(email)) return;
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase() });
  if (error) throw error;
}

export async function verifyEmailCode(email: string, code: string) {
  const { error } = isReviewAccount(email)
    ? await supabase.auth.signInWithPassword({ email: App.reviewEmail, password: code.trim() })
    : await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
  if (error) throw error;
}

/** Native Sign in with Apple → Supabase ID-token sign-in. Returns false if the user cancelled. */
export async function signInWithApple(): Promise<boolean> {
  const Apple = await import('expo-apple-authentication');
  try {
    const credential = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.EMAIL],
    });
    if (!credential.identityToken) throw new Error('Apple did not return an identity token.');
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken });
    if (error) throw error;
    return true;
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return false;
    throw e;
  }
}

/** Google's native sign-in (not in Expo Go), so iOS asks to use "google.com" rather than our Supabase address. */
const nativeGoogle = Platform.OS === 'ios' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

/** Google sign-in. Returns false if the user cancelled. */
export async function signInWithGoogle(): Promise<boolean> {
  if (!nativeGoogle) return signInWithGoogleWeb();
  const { GoogleSignin, isErrorWithCode, statusCodes } = await import('@react-native-google-signin/google-signin');
  // The ID token is issued for the web client (already trusted by Supabase); the iOS client runs the sheet.
  GoogleSignin.configure({ iosClientId: App.googleIosClientId, webClientId: App.googleWebClientId });
  try {
    const res = await GoogleSignin.signIn();
    if (res.type === 'cancelled') return false;
    if (!res.data.idToken) throw new Error('Google did not return an identity token.');
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: res.data.idToken });
    if (error) throw error;
    return true;
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.IN_PROGRESS) return false;
    throw e;
  }
}

/** Google via Supabase OAuth in an in-app browser sheet: Expo Go and Android. Returns false if cancelled. */
async function signInWithGoogleWeb(): Promise<boolean> {
  const redirectTo = Linking.createURL('auth-callback');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return false;

  const { queryParams } = Linking.parse(result.url);
  const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
  if (!code) throw new Error(String(queryParams?.error_description ?? 'Google sign-in failed.'));
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;
  return true;
}

export async function signOut() {
  await supabase.auth.signOut();
  // Forget the Google account too, so the next sign-in offers the account picker again.
  if (nativeGoogle) {
    const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
    await GoogleSignin.signOut().catch(() => {});
  }
}

export async function deleteAccount() {
  const { data } = await supabase.auth.getSession();
  if (data.session) await deleteAllProfilePhotos(data.session.user.id);
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'local' });
}

/** Saves onboarding and Settings choices on the account (set_my_preferences checks them). */
export async function savePreferences(p: Partial<Pick<Profile, 'locale' | 'theme_pref' | 'interests' | 'home_neighborhoods' | 'birth_year' | 'hide_from_friends_going' | 'notif_prefs' | 'leaderboard_opt_out'>> & { onboarded?: boolean }) {
  const { error } = await supabase.rpc('set_my_preferences', { p });
  if (error) throw error;
}
