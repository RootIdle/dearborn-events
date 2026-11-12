/**
 * The opening flourish on Home (back from 1.0): a few seconds of falling leaves in fall, snow in winter and the
 * Christmas season, petals in spring, confetti in summer and on July 4th, stars for Ramadan and Eid. Once per app
 * launch. Decorative only: it never takes taps, it's hidden from screen readers, and Reduce Motion turns it off.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

type Kind = 'leaf' | 'snow' | 'petal' | 'confetti' | 'star';

const PALETTES: Record<Kind, string[]> = {
  leaf: ['#C8553D', '#FF8A3D', '#FFC145', '#8A3508', '#E0712C'],
  snow: ['#FFFFFF', '#E6F2FF', '#CFE6FF'],
  petal: ['#FF9CC8', '#FFC2DC', '#FFFFFF'],
  confetti: ['#FF5A3C', '#FFC145', '#4D7CFE', '#2EC4B6', '#FFFFFF'],
  star: ['#FFC145', '#FFE29A', '#2EC4B6'],
};

export function kindFor(theme: string): Kind {
  if (['fall', 'thanksgiving', 'halloween'].includes(theme)) return 'leaf';
  if (['winter', 'christmas', 'nye'].includes(theme)) return 'snow';
  if (['spring', 'heritage'].includes(theme)) return 'petal';
  if (['ramadan', 'eid'].includes(theme)) return 'star';
  return 'confetti';
}

/** Played already in this launch (the flourish is for the opening, not every visit to Home). */
let played = false;

const COUNT = 16;

function Shape({ kind, color, size }: { kind: Kind; color: string; size: number }) {
  if (kind === 'snow') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={6} fill={color} opacity={0.9} />
      </Svg>
    );
  }
  if (kind === 'star') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M12 2l2.6 6.3 6.8.6-5.2 4.5 1.6 6.6L12 16.6 6.2 20l1.6-6.6L2.6 8.9l6.8-.6z" fill={color} />
      </Svg>
    );
  }
  if (kind === 'confetti') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M6 9h12v6H6z" fill={color} />
      </Svg>
    );
  }
  if (kind === 'petal') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M12 3c5 4 5 12 0 18C7 15 7 7 12 3z" fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 2c6 4 7 12 0 19C5 14 6 6 12 2z" fill={color} />
      <Path d="M12 4v19" stroke="rgba(11,16,32,0.35)" strokeWidth={1.2} />
    </Svg>
  );
}

function Particle({ kind, i, width, height }: { kind: Kind; i: number; width: number; height: number }) {
  // Fixed per particle, varied across them.
  const seed = useMemo(() => {
    const r = (n: number) => {
      const x = Math.sin(i * 9301 + n * 49297) * 233280;
      return x - Math.floor(x);
    };
    return {
      x: r(1) * width,
      size: (kind === 'snow' ? 8 : 16) + r(2) * (kind === 'snow' ? 8 : 14),
      delay: r(3) * 1400,
      duration: 3600 + r(4) * 2600,
      sway: 18 + r(5) * 36,
      turns: (r(6) > 0.5 ? 1 : -1) * (0.6 + r(7) * 1.4),
      color: PALETTES[kind][Math.floor(r(8) * PALETTES[kind].length)],
    };
  }, [i, kind, width]);
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(seed.delay, withTiming(1, { duration: seed.duration, easing: Easing.linear })));
  }, [seed, t]);
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: v === 0 ? 0 : v > 0.85 ? (1 - v) / 0.15 : 1,
      transform: [
        { translateX: seed.x + Math.sin(v * Math.PI * 3) * seed.sway },
        { translateY: -40 + v * (height + 80) },
        { rotate: `${v * 360 * seed.turns}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[styles.particle, style]}>
      <Shape kind={kind} color={seed.color} size={seed.size} />
    </Animated.View>
  );
}

export function FallingLeaves({ theme }: { theme: string }) {
  const reduce = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [show, setShow] = useState(() => !played);
  useEffect(() => {
    if (!show) return;
    played = true;
    const id = setTimeout(() => setShow(false), 8000);
    return () => clearTimeout(id);
  }, [show]);
  if (!show || reduce) return null;
  const kind = kindFor(theme);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {Array.from({ length: COUNT }, (_, i) => (
        <Particle key={i} kind={kind} i={i} width={width} height={height} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  particle: { position: 'absolute', top: 0, left: 0 },
});
