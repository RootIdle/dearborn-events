/**
 * The Map tab's map: one pin per place (events at the same spot, like FCPAC's rooms, share a pin with a count),
 * colored by category. Map tiles never flip in Arabic; only the controls around them do.
 */
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { Text } from '@/components/themed-text';
import { useTheme } from '@/lib/theme';

export type Pin = { key: string; lat: number; lng: number; color: string; count: number; label: string };

export const DEARBORN = { latitude: 42.3125, longitude: -83.2105, latitudeDelta: 0.11, longitudeDelta: 0.11 };

export function EventsMap({ pins, selected, onSelect, center }: { pins: Pin[]; selected: string | null; onSelect: (key: string | null) => void; center?: { lat: number; lng: number } | null }) {
  const p = useTheme();
  const ref = useRef<MapView>(null);
  useEffect(() => {
    if (center) ref.current?.animateToRegion({ latitude: center.lat, longitude: center.lng, latitudeDelta: 0.04, longitudeDelta: 0.04 }, 400);
  }, [center]);
  return (
    <MapView
      ref={ref}
      style={StyleSheet.absoluteFill}
      initialRegion={DEARBORN}
      userInterfaceStyle={p.mode}
      showsUserLocation={!!center}
      showsPointsOfInterests={false}
      toolbarEnabled={false}
      onPress={(e) => {
        if (e.nativeEvent.action !== 'marker-press') onSelect(null);
      }}>
      {pins.map((pin) => {
        const on = pin.key === selected;
        return (
          <Marker
            key={pin.key}
            coordinate={{ latitude: pin.lat, longitude: pin.lng }}
            onPress={(e) => {
              e.stopPropagation?.();
              onSelect(pin.key);
            }}
            accessibilityLabel={pin.label}
            tracksViewChanges={on}>
            <View style={styles.hit}>
              <View style={[styles.pin, { backgroundColor: pin.color, borderColor: on ? p.text : p.card, transform: [{ scale: on ? 1.15 : 1 }] }]}>
                <Text variant="caption" style={{ color: p.ink, fontWeight: 700 }} maxFontSizeMultiplier={1}>
                  {pin.count > 1 ? String(pin.count) : ''}
                </Text>
              </View>
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}

const styles = StyleSheet.create({
  hit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pin: { minWidth: 26, height: 26, borderRadius: 13, borderWidth: 3, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
