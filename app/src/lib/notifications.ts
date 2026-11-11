import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { AppState, Platform } from 'react-native';

import { getLang } from '@/i18n';
import { syncCityAlerts } from '@/lib/city-alerts';
import { getDeviceId } from '@/lib/device-id';
import { openLink } from '@/lib/links';
import { supabase } from '@/lib/supabase';

/**
 * Push notifications (sent by ingest/src/notify.ts):
 *   new_events  a daily roundup of newly added events
 *   updates     time, place or cancellation changes to events you liked, saved or are going to
 *   reminders   the day before events you're going to
 *   on_sale     when tickets for big events go on sale (signed-in accounts)
 *   city_alerts urgent city alerts; planned ones (siren tests, Election Day, closures) are scheduled on the
 *               phone for the exact moment (lib/city-alerts.ts)
 * Off until the user turns them on. Nothing is sent to a device that hasn't opted in.
 */
export type NotifyPrefs = { new_events: boolean; updates: boolean; reminders: boolean; on_sale: boolean; city_alerts: boolean; hearts: boolean };

/**
 * Version 2 notification types (docs/v2-spec 02 §9), each by push and by email. "changed" is always on.
 * Social pushes are capped at 2 a day and promo at 1 a week by the server; extras go to Activity only.
 */
export const NOTIFY_TYPES = ['plan', 'friends_going', 'reminder', 'changed', 'organizer', 'weekly', 'season', 'followed'] as const;
export type NotifyType = (typeof NOTIFY_TYPES)[number];
export type Channels = { push: boolean; email: boolean };
export const NOTIFY_DEFAULTS: Record<NotifyType, Channels> = {
  plan: { push: true, email: false },
  friends_going: { push: true, email: false },
  reminder: { push: true, email: true },
  changed: { push: true, email: true },
  organizer: { push: true, email: false },
  weekly: { push: true, email: true },
  season: { push: true, email: false },
  followed: { push: false, email: false },
};
export function typePrefs(saved: Record<string, Partial<Channels>> | null | undefined): Record<NotifyType, Channels> {
  const out = {} as Record<NotifyType, Channels>;
  for (const k of NOTIFY_TYPES) out[k] = { ...NOTIFY_DEFAULTS[k], ...(saved?.[k] ?? {}) };
  out.changed = { push: true, email: true };
  return out;
}
export type NotifyState = { enabled: boolean; prefs: NotifyPrefs };

const KEY = 'notify-settings';
const DEFAULTS: NotifyState = { enabled: false, prefs: { new_events: true, updates: true, reminders: true, on_sale: true, city_alerts: true, hearts: true } };

/** Remote push needs a real build of the app; Expo Go can't receive it. */
export const pushAvailable = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && Platform.OS !== 'web';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function getNotifyState(): Promise<NotifyState> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  if (!raw) return DEFAULTS;
  const saved = JSON.parse(raw) as NotifyState;
  // Settings added since this was saved start on.
  return { ...DEFAULTS, ...saved, prefs: { ...DEFAULTS.prefs, ...saved.prefs } };
}

async function saveState(s: NotifyState) {
  await AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});
}

async function pushToken(): Promise<string | null> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data ?? null;
}

async function register(prefs: NotifyPrefs) {
  const token = await pushToken();
  if (!token) throw new Error('No push token');
  const { error } = await supabase.rpc('register_push_token', {
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    p_device_id: await getDeviceId(),
    p_prefs: { ...prefs, lang: getLang() },
  });
  if (error) throw error;
}

export type EnableResult = 'on' | 'denied' | 'unavailable' | 'error';

/** Ask permission (once), register the device, and remember the choice. */
export async function enableNotifications(prefs?: NotifyPrefs): Promise<EnableResult> {
  if (!pushAvailable) return 'unavailable';
  const current = await Notifications.getPermissionsAsync();
  const asked = current.granted ? current : await Notifications.requestPermissionsAsync();
  if (!asked.granted) return 'denied';
  const next: NotifyState = { enabled: true, prefs: prefs ?? (await getNotifyState()).prefs };
  try {
    await register(next.prefs);
    await saveState(next);
    syncCityAlerts(next.prefs.city_alerts).catch(() => {});
    return 'on';
  } catch {
    return 'error';
  }
}

export async function disableNotifications() {
  const s = await getNotifyState();
  await saveState({ ...s, enabled: false });
  syncCityAlerts(false).catch(() => {});
  if (!pushAvailable) return;
  try {
    const token = await pushToken();
    if (token) await supabase.rpc('unregister_push_token', { p_token: token });
  } catch {
    // Offline: the device stays registered until the next try, and notify.ts drops dead tokens.
  }
}

export async function updatePrefs(prefs: NotifyPrefs) {
  const s = await getNotifyState();
  await saveState({ ...s, prefs });
  syncCityAlerts(s.enabled && prefs.city_alerts).catch(() => {});
  if (s.enabled && pushAvailable) await register(prefs).catch(() => {});
}

/**
 * At startup: refresh the registration (links the account after sign-in, keeps the language current)
 * and open the event when someone taps a notification.
 */
export function startNotifications(): () => void {
  getNotifyState().then((s) => {
    if (s.enabled && pushAvailable) register(s.prefs).catch(() => {});
  });
  // Planned city alerts: re-scheduled at launch and whenever the app comes back to the front.
  const syncAlerts = () => getNotifyState().then((s) => syncCityAlerts(s.enabled && s.prefs.city_alerts)).catch(() => {});
  syncAlerts();
  const appState = AppState.addEventListener('change', (st) => st === 'active' && syncAlerts());
  const open = (r: Notifications.NotificationResponse | null) => {
    const data = r?.notification.request.content.data;
    // v2 pushes carry `link` (and `notification_id`, logged as push_opened); 1.0 pushes carry eventId.
    if (typeof data?.notification_id === 'string') supabase.rpc('push_opened', { p_id: data.notification_id }).then(() => {});
    if (typeof data?.link === 'string') openLink(data.link);
    else if (typeof data?.eventId === 'string') router.push({ pathname: '/event/[id]', params: { id: data.eventId } });
    else if (data?.url === '/alerts') router.push('/activity');
  };
  Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => {
    sub.remove();
    appState.remove();
  };
}

/** Re-link this device to the account that just signed in (or out). */
export function refreshRegistration() {
  getNotifyState().then((s) => {
    if (s.enabled && pushAvailable) register(s.prefs).catch(() => {});
  });
}
