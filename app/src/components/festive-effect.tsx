import { Canvas, createPicture, Picture, type SkPicture } from '@shopify/react-native-skia';
import { useIsFocused } from 'expo-router';
import { Accelerometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { festiveFor, type Festive, type Layer } from '@/lib/festive';
import { buildScene, envelope, LIFE } from '@/lib/festive-scene';
import { afterLaunch } from '@/lib/launch-state';

/**
 * The season over Discover when the app opens (lib/festive.ts picks it), drawn with Skia on the UI thread:
 * real leaf, petal and heart shapes with gradient shading that tumble in 3D (lit front, duller back), depth of
 * field (far pieces small and soft, near ones large with a soft shadow), bokeh snow with crystals up close,
 * glowing fireworks, Christmas bulbs and Ramadan lanterns. Shake the phone to play it again.
 * Never blocks a tap, and stays off when Reduce Motion is on.
 */
let playedThisLaunch = false;
/** A shake: two jolts above this (in g, gravity included) within SHAKE_WINDOW_MS. */
const SHAKE_G = 2.1;
const SHAKE_WINDOW_MS = 900;

export function FestiveEffect() {
  const [theme] = useState<Festive | null>(() => festiveFor());
  const [run, setRun] = useState(0);
  const [show, setShow] = useState(false);
  const [reduce, setReduce] = useState<boolean | null>(null);
  const focused = useIsFocused();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const play = () => {
    clearTimeout(timer.current);
    setRun((n) => n + 1);
    setShow(true);
    timer.current = setTimeout(() => setShow(false), LIFE * 1000);
  };

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      sub.remove();
      clearTimeout(timer.current);
    };
  }, []);

  // Once per launch, as the app opens.
  useEffect(() => {
    if (!theme || reduce !== false || playedThisLaunch) return;
    playedThisLaunch = true;
    // Building a scene is heavy, so it waits for the opening animation to finish.
    return afterLaunch(() => requestAnimationFrame(play));
  }, [theme, reduce]);

  // Shake to replay, only while Discover is on screen.
  useEffect(() => {
    if (!theme || reduce !== false || !focused) return;
    let lastJolt = 0;
    let lastPlay = 0;
    Accelerometer.setUpdateInterval(80);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      if (Math.sqrt(x * x + y * y + z * z) < SHAKE_G) return;
      const now = Date.now();
      if (now - lastJolt < SHAKE_WINDOW_MS && now - lastJolt > 120 && now - lastPlay > 1500) {
        lastPlay = now;
        play();
      }
      lastJolt = now;
    });
    return () => sub.remove();
  }, [theme, reduce, focused]);

  if (!theme || !show) return null;
  return (
    <View key={run} style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Scene layers={theme.layers} />
    </View>
  );
}

function Scene({ layers }: { layers: Layer[] }) {
  const { width: W, height: H } = useWindowDimensions();
  const dark = useColorScheme() === 'dark';
  const top = useSafeAreaInsets().top;
  const [draws] = useState(() => buildScene(layers, { W, H, dark, top, scale: Math.min(1.5, W / 390) }));
  const time = useSharedValue(0);
  const last = useSharedValue<SkPicture | null>(null);
  const older = useSharedValue<SkPicture | null>(null);
  useFrameCallback((frame) => {
    time.value = frame.timeSinceFirstFrame / 1000;
  });
  // A new picture every frame. Free the one from two frames back (long since on screen): left to the garbage
  // collector, a run piles up a thousand of them and iOS kills the app.
  const picture = useDerivedValue(() => {
    const next = createPicture(
      (c) => {
        const t = time.value;
        const env = envelope(t);
        for (let i = 0; i < draws.length; i++) draws[i](c, t, env);
      },
      { width: W, height: H },
    );
    older.value?.dispose();
    older.value = last.value;
    last.value = next;
    return next;
  });
  return (
    <Canvas style={StyleSheet.absoluteFill}>
      <Picture picture={picture} />
    </Canvas>
  );
}
