import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'device-id';
let cached: Promise<string> | null = null;

/** Anonymous per-install id, used only to count unique viewers for sponsor reports. */
export function getDeviceId(): Promise<string> {
  cached ??= (async () => {
    const existing = await AsyncStorage.getItem(KEY).catch(() => null);
    if (existing) return existing;
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    await AsyncStorage.setItem(KEY, id).catch(() => {});
    return id;
  })();
  return cached;
}
