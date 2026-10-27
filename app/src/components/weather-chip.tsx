import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, Radius } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { getWeather } from '@/lib/weather';

/** Weather can turn fast: ask again this often while the app is open (lib/weather caches for 5 minutes). */
const REFRESH_MS = 5 * 60_000;

/** Live temperature + condition icon, display only. Hidden until it loads (and if the weather service is down). */
export function WeatherChip({ refreshKey }: { refreshKey?: number }) {
  const theme = useTheme();
  const [tick, setTick] = useState(0);
  // Every few minutes, and as soon as the app comes back to the front.
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setTick((n) => n + 1));
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  const { data } = useAsync(() => getWeather(), [refreshKey, tick]);
  if (!data) return null;

  const sunny = /sun/.test(data.symbol);
  return (
    <View
      accessible
      accessibilityLabel={`${t('discover.weather', { temp: data.temp })}, ${data.summary}`}
      style={[styles.chip, CardShadow, { backgroundColor: theme.surface }]}>
      <SymbolView name={data.symbol} size={22} type="multicolor" tintColor={sunny ? Brand.amber : theme.tint} />
      <ThemedText style={styles.temp}>{`${data.temp}°`}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { alignItems: 'center', justifyContent: 'center', gap: 2, width: 64, height: 64, borderRadius: Radius.xl },
  temp: { fontSize: 17, lineHeight: 21, fontWeight: 600 },
});
