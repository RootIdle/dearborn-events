import { Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { Brand, Radius } from '@/constants/theme';
import { t } from '@/i18n';

/** A small map of the venue. It doesn't scroll, so it can't trap the page; tapping it opens Maps. */
export function VenueMap({ lat, lng, onPress }: { lat: number; lng: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t('event.getDirections')} style={styles.frame}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <MapView
          style={StyleSheet.absoluteFill}
          initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
          scrollEnabled={false}
          zoomEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}
          userInterfaceStyle="light">
          <Marker coordinate={{ latitude: lat, longitude: lng }} pinColor={Brand.teal} />
        </MapView>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { height: 190, borderRadius: Radius.lg, overflow: 'hidden' },
});
