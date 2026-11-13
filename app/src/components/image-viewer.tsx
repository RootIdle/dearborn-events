/**
 * An event's photo, full screen: the whole image (nothing cropped) on black, pinch to zoom on iPhone,
 * and a Close button. Opened by tapping the photo at the top of an event.
 */
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';

export function ImageViewer({ uri, label, visible, onClose }: { uri: string; label: string; visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  return (
    <Modal visible={visible} animationType="fade" presentationStyle="overFullScreen" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop} accessibilityViewIsModal>
        <ScrollView
          style={StyleSheet.absoluteFill}
          contentContainerStyle={{ width, height }}
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          bouncesZoom
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}>
          <Image source={uri} style={{ width, height }} contentFit="contain" accessible accessibilityRole="image" accessibilityLabel={label} accessibilityIgnoresInvertColors />
        </ScrollView>
        <View style={[styles.close, { top: insets.top + 8 }]}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} style={({ pressed }) => [styles.closeBtn, { opacity: pressed ? 0.7 : 1 }]}>
            <SymbolView name="xmark" tintColor="#FFFFFF" size={18} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000' },
  close: { position: 'absolute', end: 16 },
  closeBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)' },
});
