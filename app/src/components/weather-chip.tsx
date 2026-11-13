/**
 * Dearborn's weather right now (National Weather Service, lib/weather.ts): condition icon and temperature, in the
 * Home header. Display only; hidden until it loads and if the service is down. Refreshes every few minutes and
 * when the app comes back to the front.
 */
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/themed-text';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { getWeather } from '@/lib/weather';

const REFRESH_MS = 5 * 60_000;
/** The National Weather Service forecast for Dearborn. */
const FORECAST = 'https://forecast.weather.gov/MapClick.php?lat=42.3223&lon=-83.1763';

export function WeatherChip() {
  const p = useTheme();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setTick((n) => n + 1));
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  const { data } = useAsync(() => getWeather(), [tick]);
  if (!data) return <View style={{ width: 44, height: 44 }} />;
  return (
    <Pressable
      onPress={() => WebBrowser.openBrowserAsync(FORECAST).catch(() => {})}
      accessibilityRole="button"
      accessibilityLabel={`${t('discover.weather', { temp: data.temp })}, ${data.summary}`}
      accessibilityHint={t('home.weatherHint')}
      style={({ pressed }) => [styles.chip, { backgroundColor: p.card, borderColor: p.line, opacity: pressed ? 0.7 : 1 }]}>
      <SymbolView name={data.symbol} size={20} type="multicolor" tintColor={p.accentText} />
      <Text variant="bodyStrong" maxFontSizeMultiplier={1.5}>{`${data.temp}°`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { height: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
});
