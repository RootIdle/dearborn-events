import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

export type AppearancePref = 'system' | 'light' | 'dark';

const KEY = 'appearance.v1';
const OVERRIDE = { system: 'unspecified', light: 'light', dark: 'dark' } as const;

function apply(pref: AppearancePref) {
  // Sets it natively too, so the tab bar, alerts and keyboard follow.
  Appearance.setColorScheme?.(OVERRIDE[pref]);
}

/** The saved choice ("Match system" until someone picks). */
export async function getAppearance(): Promise<AppearancePref> {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

export function setAppearance(pref: AppearancePref) {
  apply(pref);
  AsyncStorage.setItem(KEY, pref).catch(() => {});
}

/** At launch: only an explicit choice needs applying, the phone's setting is already in effect. */
export async function restoreAppearance() {
  const pref = await getAppearance();
  if (pref !== 'system') apply(pref);
}
