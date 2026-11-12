/**
 * The opening, once per cold start: it picks up exactly where the native splash leaves off (same colors, same
 * mark), then the pin grows, the car starts driving (body bouncing on the road, wheels spinning, speed lines
 * streaming behind it, the road sliding by underneath), "Explore Dearborn" rises in big underneath, and the car
 * drives off to the right as the screen fades into the app. A tap skips it. Reduce Motion shows the finished logo
 * for a moment, with no motion.
 *
 * Drawn with react-native-svg from the brand paths. The car is a cut-out of the pin, so its "cut" layers are painted
 * in the background color, which is solid here, and everything is clipped to the pin.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { CAR, CAR_AT, PIN } from '@/components/logo-paths';
import { Text } from '@/components/themed-text';
import { App } from '@/constants/app';

/** The native splash's colors (app.json → expo-splash-screen), so the handoff is seamless. */
const SPLASH = {
  light: { bg: '#F0E7D6', pin: '#0E4A5C', text: '#12232B' },
  dark: { bg: '#0B1A20', pin: '#FFFFFF', text: '#FFFFFF' },
};

/** Seconds. */
const GROW = 0.5;
const WORDS_AT = 0.45;
const LEAVE_AT = 1.75;
const FADE_AT = 2.05;
const END = 2.45;

// Car units: about 30 wide and 22 tall; wheels at (5.8, 16) and (22.6, 16), radius 5.2.
const WHEELS = [5.8, 22.6];
const SPOKES = [0, 1, 2]
  .map((i) => {
    const a = (i * 2 * Math.PI) / 3;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return `M${(2.5 * c).toFixed(3)} ${(2.5 * s).toFixed(3)}L${(4.2 * c).toFixed(3)} ${(4.2 * s).toFixed(3)}`;
  })
  .join('');
const DASH = 3;
const GAP = 4;
const ROAD = Array.from({ length: 14 }, (_, i) => `M${-28 + i * (DASH + GAP)} 22.6h${DASH}`).join('');
const LINES = ['M-1.6 3.5H-6.5', 'M-2.2 8.5H-9', 'M-1.6 13.5H-5.5'];

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (x: number) => 1 - (1 - x) ** 3;
const easeIn = (x: number) => x * x * x;

/** Shown already this launch (a remount, e.g. after a language switch, doesn't replay it). */
let shown = false;

export function LaunchDrive({ dark, onDone }: { dark: boolean; onDone: () => void }) {
  const reduce = useReducedMotion();
  const { width } = useWindowDimensions();
  const [t, setT] = useState(0);
  const [done, setDone] = useState(shown);
  const c = dark ? SPLASH.dark : SPLASH.light;

  useEffect(() => {
    if (done) {
      onDone();
      return;
    }
    shown = true;
    if (reduce) {
      const id = setTimeout(() => setDone(true), 900);
      return () => clearTimeout(id);
    }
    let raf = 0;
    let last = 0;
    let acc = 0;
    const tick = (now: number) => {
      // At most 1/30 s per frame, so a busy moment while the app starts slows the car instead of making it jump.
      acc += last ? Math.min((now - last) / 1000, 1 / 30) : 0;
      last = now;
      if (acc >= END) {
        setDone(true);
        return;
      }
      setT(acc);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [done, reduce, onDone]);

  if (done) return null;

  const time = reduce ? 1.2 : t;
  // The pin: from the splash's size up to big.
  // The 64-unit box: the splash draws it 110 wide (app.json imageWidth), so it starts there and grows.
  const pinTo = Math.min(width * 0.64, 260);
  const pinFrom = 110;
  const grow = easeOut(clamp01(time / GROW));
  const size = pinFrom + (pinTo - pinFrom) * grow;

  // The car: rolling from the start, cruising, then off to the right.
  const energy = reduce ? 0 : clamp01(time / 0.35);
  const leave = reduce ? 0 : easeIn(clamp01((time - LEAVE_AT) / 0.5));
  const carX = 48 * leave;
  const bob = -0.55 * Math.abs(Math.sin(time * 19)) * energy;
  const road = 34 * Math.max(0, time - 0.15);
  const roll = ((road + carX) / 5.2) * (180 / Math.PI);
  const words = easeOut(clamp01((time - WORDS_AT) / 0.5));
  const fade = 1 - clamp01((time - FADE_AT) / (END - FADE_AT));

  return (
    <Pressable
      onPress={() => setDone(true)}
      accessibilityLabel={App.name}
      accessibilityRole="image"
      style={[StyleSheet.absoluteFill, styles.wrap, { backgroundColor: c.bg, opacity: fade }]}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Defs>
            <ClipPath id="launch-pin">
              <Path d={PIN} />
            </ClipPath>
          </Defs>
          <G clipPath="url(#launch-pin)">
            <Path d={PIN} fill={c.pin} />
            <G transform={`translate(${CAR_AT.x} ${CAR_AT.y}) scale(${CAR_AT.scale})`}>
              {reduce ? null : (
                <G opacity={energy}>
                  <Path d={ROAD} transform={`translate(${-(road % (DASH + GAP))} 0)`} stroke={c.bg} strokeWidth={0.8} strokeLinecap="round" />
                </G>
              )}
              {CAR.map((p, i) => (
                <Path key={i} d={p.d} fill={p.op === 'cut' ? c.bg : c.pin} transform={p.part === 'body' ? `translate(${carX} ${bob})` : `translate(${carX} 0)`} />
              ))}
              {reduce
                ? null
                : WHEELS.map((cx) => (
                    <Path
                      key={cx}
                      d={SPOKES}
                      transform={`translate(${carX + cx} 16) rotate(${roll})`}
                      stroke={c.pin}
                      strokeWidth={0.9}
                      strokeLinecap="round"
                    />
                  ))}
              {reduce
                ? null
                : LINES.map((d, i) => {
                    const phase = (time * 1.8 + i * 0.37) % 1;
                    return (
                      <Path
                        key={d}
                        d={d}
                        transform={`translate(${carX - 3.5 * phase} 0)`}
                        stroke={c.bg}
                        strokeWidth={1.3}
                        strokeLinecap="round"
                        opacity={Math.sin(Math.PI * phase) * Math.max(energy * 0.9, clamp01(leave * 4))}
                      />
                    );
                  })}
            </G>
          </G>
        </Svg>
      </View>
      <View style={{ opacity: words, transform: [{ translateY: 14 * (1 - words) }], alignItems: 'center', paddingHorizontal: 24 }}>
        <Text variant="display" numberOfLines={1} adjustsFontSizeToFit style={[styles.name, { color: c.text }]}>
          {App.name}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', gap: 22, zIndex: 100 },
  name: { fontSize: 44, lineHeight: 52, letterSpacing: -0.5, textAlign: 'center' },
});
