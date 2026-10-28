import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { festiveFor, type Festive } from '@/lib/festive';

/**
 * A few seconds of the season over Discover when the app opens (lib/festive.ts picks it): snow, leaves,
 * hearts or crescents drift down and fade away; fireworks around the 4th of July; Christmas lights with snow
 * in December. Never blocks a tap, plays once per launch, and is skipped when Reduce Motion is on.
 */
let playedThisLaunch = false;
const LIFETIME_MS = 6500;

export function FestiveEffect() {
  const [theme] = useState<Festive | null>(() => (playedThisLaunch ? null : festiveFor()));
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!theme) return;
    playedThisLaunch = true;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || reduce) return;
      setShow(true);
      timer = setTimeout(() => setShow(false), LIFETIME_MS);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [theme]);

  if (!theme || !show) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {theme.motion === 'fireworks' ? <Fireworks /> : null}
      {theme.motion === 'lights' ? <Lights /> : null}
      {theme.motion !== 'fireworks' ? <Falling pieces={theme.pieces} count={theme.motion === 'lights' ? 14 : 16} /> : null}
    </View>
  );
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Pieces drift down with a gentle sway and spin, fading out before they reach the bottom. */
function Falling({ pieces, count }: { pieces: string[]; count: number }) {
  const { width, height } = useWindowDimensions();
  const [items] = useState(() =>
    Array.from({ length: count }, (_, i) => ({
      char: pieces[i % pieces.length],
      x: rand(0, width - 30),
      size: rand(16, 28),
      delay: rand(0, 1600),
      duration: rand(3200, 4800),
      sway: rand(14, 34) * (Math.random() < 0.5 ? -1 : 1),
      spin: rand(-200, 200),
      fall: rand(height * 0.55, height * 0.85),
      t: new Animated.Value(0),
    })),
  );

  useEffect(() => {
    const anims = items.map((p) => Animated.timing(p.t, { toValue: 1, duration: p.duration, delay: p.delay, easing: Easing.linear, useNativeDriver: true }));
    Animated.parallel(anims).start();
    return () => anims.forEach((a) => a.stop());
  }, [items]);

  return (
    <>
      {items.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: p.x,
            top: -40,
            opacity: p.t.interpolate({ inputRange: [0, 0.08, 0.65, 1], outputRange: [0, 1, 0.9, 0] }),
            transform: [
              { translateY: p.t.interpolate({ inputRange: [0, 1], outputRange: [0, p.fall] }) },
              { translateX: p.t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, p.sway, 0, -p.sway, 0] }) },
              { rotate: p.t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
            ],
          }}>
          <Text style={{ fontSize: p.size }}>{p.char}</Text>
        </Animated.View>
      ))}
    </>
  );
}

const FIREWORK_COLORS = ['#E63946', '#FFFFFF', '#3A7BD5', '#F2B43C', '#E63946', '#3A7BD5'];
const SPARKS = 12;

/** Rockets shoot up from the bottom and burst into sparks that spread and fade. */
function Fireworks() {
  const { width, height } = useWindowDimensions();
  const [rockets] = useState(() =>
    Array.from({ length: 5 }, (_, i) => ({
      x: rand(width * 0.15, width * 0.85),
      peak: rand(height * 0.15, height * 0.42),
      color: FIREWORK_COLORS[i % FIREWORK_COLORS.length],
      delay: i * 650 + rand(0, 250),
      radius: rand(55, 85),
      rise: new Animated.Value(0),
      burst: new Animated.Value(0),
    })),
  );

  useEffect(() => {
    const anims = rockets.map((r) =>
      Animated.sequence([
        Animated.delay(r.delay),
        Animated.timing(r.rise, { toValue: 1, duration: 750, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(r.burst, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
    );
    Animated.parallel(anims).start();
    return () => anims.forEach((a) => a.stop());
  }, [rockets]);

  return (
    <>
      {rockets.map((r, i) => (
        <View key={i} style={{ position: 'absolute', left: r.x, top: r.peak }}>
          {/* The rocket's trail, up to the peak. */}
          <Animated.View
            style={[
              styles.rocket,
              {
                backgroundColor: r.color,
                opacity: r.rise.interpolate({ inputRange: [0, 0.9, 1], outputRange: [1, 1, 0] }),
                transform: [{ translateY: r.rise.interpolate({ inputRange: [0, 1], outputRange: [height - r.peak, 0] }) }],
              },
            ]}
          />
          {Array.from({ length: SPARKS }, (_, s) => {
            const angle = (s / SPARKS) * Math.PI * 2;
            return (
              <Animated.View
                key={s}
                style={[
                  styles.spark,
                  {
                    backgroundColor: s % 3 === 0 ? '#FFFFFF' : r.color,
                    opacity: r.burst.interpolate({ inputRange: [0, 0.05, 0.6, 1], outputRange: [0, 1, 0.8, 0] }),
                    transform: [
                      { translateX: r.burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * r.radius] }) },
                      // A little gravity: sparks drift down as they spread.
                      { translateY: r.burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * r.radius + 24] }) },
                      { scale: r.burst.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1, 0.6] }) },
                    ],
                  },
                ]}
              />
            );
          })}
        </View>
      ))}
    </>
  );
}

const BULB_COLORS = ['#E63946', '#F2B43C', '#2BB3A3', '#3A7BD5', '#F4A6C1'];

/** A string of Christmas lights across the top that twinkle, then fade with the snow. */
function Lights() {
  const { width } = useWindowDimensions();
  const count = Math.max(8, Math.round(width / 34));
  const [twinkle] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(twinkle, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }));
    const life = Animated.sequence([
      Animated.timing(fade, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.delay(LIFETIME_MS - 1400),
      Animated.timing(fade, { toValue: 0, duration: 800, useNativeDriver: true }),
    ]);
    loop.start();
    life.start();
    return () => {
      loop.stop();
      life.stop();
    };
  }, [twinkle, fade]);

  return (
    <Animated.View style={[styles.lights, { opacity: fade }]}>
      {Array.from({ length: count }, (_, i) => {
        // Sag of the wire: lower in the middle of each span.
        const sag = Math.sin((i / (count - 1)) * Math.PI * 3) * 6 + 10;
        const odd = i % 2 === 1;
        return (
          <Animated.View
            key={i}
            style={[
              styles.bulb,
              {
                backgroundColor: BULB_COLORS[i % BULB_COLORS.length],
                shadowColor: BULB_COLORS[i % BULB_COLORS.length],
                marginTop: Math.abs(sag),
                opacity: twinkle.interpolate({ inputRange: [0, 1], outputRange: odd ? [1, 0.45] : [0.45, 1] }),
              },
            ]}
          />
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  rocket: { position: 'absolute', width: 4, height: 14, borderRadius: 2 },
  spark: { position: 'absolute', width: 6, height: 6, borderRadius: 3 },
  lights: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-around', paddingTop: 52 },
  bulb: { width: 10, height: 15, borderRadius: 6, shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
});
