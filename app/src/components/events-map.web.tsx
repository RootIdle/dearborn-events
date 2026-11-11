/** react-native-maps has no web version; the web preview shows a plain panel where the map goes. */
import { View } from 'react-native';

import { Text } from '@/components/themed-text';
import { useTheme } from '@/lib/theme';

export type Pin = { key: string; lat: number; lng: number; color: string; count: number; label: string };

export const DEARBORN = { latitude: 42.3125, longitude: -83.2105, latitudeDelta: 0.11, longitudeDelta: 0.11 };

export function EventsMap({ pins }: { pins: Pin[]; selected: string | null; onSelect: (key: string | null) => void; center?: { lat: number; lng: number } | null }) {
  const p = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: p.map.base, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="small" color="muted">
        Map preview · {pins.length}
      </Text>
    </View>
  );
}
