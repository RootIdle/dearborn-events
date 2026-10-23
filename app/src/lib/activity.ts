import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

import { dayKey } from '@/lib/dates';
import { getDeviceId } from '@/lib/device-id';
import { supabase } from '@/lib/supabase';

const KEY = 'last-active-day';

/**
 * Counts this device once per day for the admin's active-user numbers (see log_app_open in SQL).
 * Anonymous: only the app's random per-install id; signed-in users also get their "last active" time.
 */
async function logOpen() {
  const today = dayKey(new Date());
  const last = await AsyncStorage.getItem(KEY).catch(() => null);
  if (last === today) return;
  const { error } = await supabase.rpc('log_app_open', { p_device_id: await getDeviceId() });
  if (!error) await AsyncStorage.setItem(KEY, today).catch(() => {});
}

/** Call once at startup: logs now and whenever the app comes back to the foreground on a new day. */
export function trackAppOpens(): () => void {
  logOpen().catch(() => {});
  const sub = AppState.addEventListener('change', (s) => s === 'active' && logOpen().catch(() => {}));
  return () => sub.remove();
}
