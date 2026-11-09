import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const TIMING = { duration: 300, easing: Easing.out(Easing.cubic) };

/**
 * Folds content open and shut. The content is always laid out, floating inside the frame, so its full height is
 * known even while the frame is shut at zero. (Measuring it inside a zero-height frame is what doesn't work.)
 */
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const height = useSharedValue(0);
  const [natural, setNatural] = useState(0);

  useEffect(() => {
    height.value = withTiming(open ? natural : 0, TIMING);
  }, [open, natural, height]);

  const onLayout = (e: LayoutChangeEvent) => setNatural(e.nativeEvent.layout.height);

  const style = useAnimatedStyle(() => ({ height: height.value }));

  return (
    <Reanimated.View style={[styles.frame, style]}>
      <View
        onLayout={onLayout}
        collapsable={false}
        style={styles.content}
        pointerEvents={open ? 'auto' : 'none'}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
        {children}
      </View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  content: { position: 'absolute', top: 0, left: 0, right: 0 },
});
