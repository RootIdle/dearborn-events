import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { getLang } from '@/i18n';
import { getDeviceId } from '@/lib/device-id';
import { supabase } from '@/lib/supabase';

/**
 * Push notifications (sent by ingest/src/notify.ts):
 *   new_events  a daily roundup of newly added events
 *   updates     time, place or cancellation changes to events you liked, saved or are going to
 *   reminders   the day before events you're going to
 *   on_sale     when tickets for big events go on sale (signed-in accounts)
 * Off until the user turns them on. Nothing is sent to a device that hasn't opted in.
 */
export type NotifyPrefs = { new_events: boolean; updates: boolean; reminders: boolean; on_sale: boolean };
export type NotifyState = { enabled: boolean; prefs: NotifyPrefs };

const KEY = 'notify-settings';
const DEFAULTS: NotifyState = { enabled: false, prefs: { new_events: true, updates: true, reminders: true, on_sale: true } };

/** Remote push needs a real build of the app; Expo Go can't receive it. */
export const pushAvailable = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && Platform.OS !== 'web';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function getNotifyState(): Promise<NotifyState> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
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
    return 'on';
  } catch {
    return 'error';
  }
}

export async function disableNotifications() {
  const s = await getNotifyState();
  await saveState({ ...s, enabled: false });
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
  const open = (r: Notifications.NotificationResponse | null) => {
    const id = r?.notification.request.content.data?.eventId;
    if (typeof id === 'string') router.push({ pathname: '/event/[id]', params: { id } });
  };
  Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => sub.remove();
}

/** Re-link this device to the account that just signed in (or out). */
export function refreshRegistration() {
  getNotifyState().then((s) => {
    if (s.enabled && pushAvailable) register(s.prefs).catch(() => {});
  });
}
