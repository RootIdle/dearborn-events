import { SymbolView } from 'expo-symbols';
import { Linking, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, CardShadow, Radius } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { getWeather } from '@/lib/weather';

const FORECAST_PAGE = 'https://forecast.weather.gov/MapClick.php?lat=42.3223&lon=-83.1763';

/** Live temperature + condition icon. Hidden until it loads (and if the weather service is down). */
export function WeatherChip({ refreshKey }: { refreshKey?: number }) {
  const theme = useTheme();
  const { data } = useAsync(() => getWeather(), [refreshKey]);
  if (!data) return null;

  const sunny = /sun/.test(data.symbol);
  return (
    <Pressable
      onPress={() => Linking.openURL(FORECAST_PAGE)}
      accessibilityLabel={`${t('discover.weather', { temp: data.temp })}, ${data.summary}`}
      style={({ pressed }) => [styles.chip, CardShadow, { backgroundColor: theme.surface, opacity: pressed ? 0.8 : 1 }]}>
      <SymbolView name={data.symbol} size={22} type="multicolor" tintColor={sunny ? Brand.amber : theme.tint} />
      <ThemedText style={styles.temp}>{`${data.temp}°`}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { alignItems: 'center', justifyContent: 'center', gap: 2, width: 64, height: 64, borderRadius: Radius.xl },
  temp: { fontSize: 17, lineHeight: 21, fontWeight: 600 },
});
