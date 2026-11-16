/**
 * Move and scale: frame a profile photo inside the circle it will show in. Drag to move, pinch to zoom (iPhone),
 * then Use photo. What is inside the circle is exactly what is saved (lib/avatar.ts uploadProfilePhoto), so it
 * never comes out cropped differently than it looked here.
 */
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Text } from '@/components/themed-text';
import { t } from '@/i18n';
import type { Crop, PickedPhoto } from '@/lib/avatar';

export function PhotoCropper({ photo, onCancel, onSave }: { photo: PickedPhoto | null; onCancel: () => void; onSave: (crop: Crop) => Promise<void> }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  // The viewport is the circle's square.
  const S = Math.min(width - 48, 360);
  const w = photo?.width ?? 1;
  const h = photo?.height ?? 1;
  // At zoom 1 the photo just covers the square (its short side fits).
  const base = S / Math.min(w, h);
  const dispW = w * base;
  const dispH = h * base;
  // Start centered across, a little below the top (where faces usually are).
  const start = { x: (dispW - S) / 2, y: (dispH - S) * 0.2 };
  const view = useRef({ ...start, zoom: 1 });

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const n = e.nativeEvent;
    view.current = { x: n.contentOffset.x, y: n.contentOffset.y, zoom: n.zoomScale ?? 1 };
  };

  const save = async () => {
    const { x, y, zoom } = view.current;
    const scale = base * (zoom || 1);
    setBusy(true);
    try {
      await onSave({ x: x / scale, y: y / scale, size: S / scale });
    } finally {
      setBusy(false);
    }
  };

  const r = S / 2;
  // A dark veil with a round hole: the square minus the circle (even-odd).
  const veil = `M0 0H${S}V${S}H0Z M${r} 0A${r} ${r} 0 1 0 ${r} ${S}A${r} ${r} 0 1 0 ${r} 0Z`;

  return (
    <Modal visible={!!photo} animationType="slide" presentationStyle="fullScreen" onRequestClose={onCancel}>
      <View style={[styles.page, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
        <View style={styles.top}>
          <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" style={styles.topBtn}>
            <Text variant="body" style={{ color: '#FFFFFF' }}>
              {t('common.cancel')}
            </Text>
          </Pressable>
          <Text variant="bodyStrong" style={{ color: '#FFFFFF', flex: 1, textAlign: 'center' }} accessibilityRole="header">
            {t('editProfile.moveScale')}
          </Text>
          <View style={styles.topBtn} />
        </View>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: S, height: S }}>
            {photo ? (
              <ScrollView
                style={{ width: S, height: S }}
                contentContainerStyle={{ width: dispW, height: dispH }}
                contentOffset={start}
                maximumZoomScale={4}
                minimumZoomScale={1}
                bouncesZoom
                bounces
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
                scrollEventThrottle={16}
                onScroll={onScroll}
                onScrollEndDrag={onScroll}
                onMomentumScrollEnd={onScroll}
                accessibilityLabel={t('editProfile.moveScaleHint')}>
                <Image source={photo.uri} style={{ width: dispW, height: dispH }} contentFit="fill" />
              </ScrollView>
            ) : null}
            <Svg width={S} height={S} style={StyleSheet.absoluteFill} pointerEvents="none">
              <Path d={veil} fill="rgba(0,0,0,0.6)" fillRule="evenodd" />
              <Circle cx={r} cy={r} r={r - 1} stroke="#FFFFFF" strokeWidth={2} fill="none" />
            </Svg>
          </View>
          <Text variant="small" style={{ color: 'rgba(255,255,255,0.8)', marginTop: 20, textAlign: 'center', paddingHorizontal: 24 }}>
            {t('editProfile.moveScaleHint')}
          </Text>
        </View>

        <Pressable onPress={save} disabled={busy} accessibilityRole="button" accessibilityState={{ busy }} style={({ pressed }) => [styles.use, { opacity: pressed || busy ? 0.8 : 1 }]}>
          {busy ? <ActivityIndicator color="#0B1020" /> : <Text variant="bodyStrong" style={{ color: '#0B1020' }}>{t('editProfile.usePhoto')}</Text>}
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000', paddingHorizontal: 24 },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  topBtn: { minWidth: 72, minHeight: 44, justifyContent: 'center' },
  use: { minHeight: 52, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
});
