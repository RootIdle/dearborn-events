import { useIsFocused } from 'expo-router';
import { Accelerometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { festiveFor, type Festive } from '@/lib/festive';

/**
 * The season over Discover when the app opens (lib/festive.ts picks it): leaves, hearts or crescents tumble
 * down through the screen with depth (near pieces bigger, sharper and faster), soft snow in winter, fireworks
 * around the 4th of July, glowing Christmas lights in December. Shake the phone to play it again.
 * Never blocks a tap, and stays off when Reduce Motion is on.
 */
let playedThisLaunch = false;
/** Pieces keep starting for this long, so it feels like weather, not a single drop. */
const EMIT_MS = 3200;
const LIFETIME_MS = 11500;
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
    timer.current = setTimeout(() => setShow(false), LIFETIME_MS);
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
    // Next frame, once the screen has drawn.
    const frame = requestAnimationFrame(play);
    return () => cancelAnimationFrame(frame);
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
      {theme.snow ? <Snow /> : null}
      {theme.motion === 'lights' ? <Lights /> : null}
      {theme.motion === 'fireworks' ? <Fireworks /> : <Falling pieces={theme.pieces} flutter={!!theme.flutter} count={theme.motion === 'lights' ? 14 : 30} />}
    </View>
  );
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Pieces fall all the way through the screen. Depth z (0 far … 1 near) sets size, sharpness and speed;
 * the wind pushes them sideways while they sway, and fluttering pieces flip in 3D like a real leaf.
 */
function Falling({ pieces, flutter, count }: { pieces: string[]; flutter: boolean; count: number }) {
  const { width, height } = useWindowDimensions();
  const [wind] = useState(() => rand(-50, 70));
  const [items] = useState(() =>
    Array.from({ length: count }, (_, i) => {
      const z = Math.random() ** 0.8;
      return {
        char: pieces[i % pieces.length],
        z,
        x: rand(-30, width),
        size: 18 + z * 34,
        delay: rand(0, EMIT_MS),
        duration: 8200 - z * 3400,
        drift: wind * (0.5 + z) + rand(-25, 25),
        sway: (10 + z * 30) * (Math.random() < 0.5 ? -1 : 1),
        spin: rand(-260, 260),
        flips: Math.round(rand(1, 3)),
        t: new Animated.Value(0),
      };
    }).sort((a, b) => a.z - b.z), // far ones underneath
  );

  useEffect(() => {
    const anims = items.map((p) =>
      Animated.timing(p.t, { toValue: 1, duration: p.duration, delay: p.delay, easing: Easing.bezier(0.3, 0.05, 0.6, 1), useNativeDriver: true }),
    );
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
            top: -p.size - 10,
            opacity: p.t.interpolate({ inputRange: [0, 0.06, 0.78, 1], outputRange: [0, 0.45 + p.z * 0.55, 0.4 + p.z * 0.55, 0] }),
            transform: [
              { perspective: 700 },
              { translateY: p.t.interpolate({ inputRange: [0, 1], outputRange: [0, height + p.size + 40] }) },
              // Wind drift plus a lazy side-to-side sway.
              { translateX: p.t.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, p.sway + p.drift * 0.2, p.drift * 0.4, -p.sway + p.drift * 0.6, p.drift * 0.8, p.drift] }) },
              { rotate: p.t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
              ...(flutter
                ? [
                    { rotateY: p.t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.flips * 360}deg`] }) },
                    { rotateX: p.t.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '50deg', '0deg'] }) },
                  ]
                : []),
            ],
          }}>
          <Text style={{ fontSize: p.size, textShadowColor: 'rgba(0,0,0,0.18)', textShadowRadius: 3 * p.z, textShadowOffset: { width: 0, height: 2 * p.z } }}>{p.char}</Text>
        </Animated.View>
      ))}
    </>
  );
}

/** Soft, glowing snowflakes in three depths, drifting slowly and melting away. */
function Snow() {
  const { width, height } = useWindowDimensions();
  const [flakes] = useState(() =>
    Array.from({ length: 46 }, () => {
      const z = Math.random();
      return {
        x: rand(0, width),
        size: 3 + z * 8,
        delay: rand(0, EMIT_MS),
        duration: 10500 - z * 4500,
        sway: rand(10, 28) * (Math.random() < 0.5 ? -1 : 1),
        drift: rand(-20, 40),
        alpha: 0.55 + z * 0.45,
        reach: rand(0.75, 1.05),
        t: new Animated.Value(0),
      };
    }),
  );

  useEffect(() => {
    const anims = flakes.map((f) => Animated.timing(f.t, { toValue: 1, duration: f.duration, delay: f.delay, easing: Easing.linear, useNativeDriver: true }));
    Animated.parallel(anims).start();
    return () => anims.forEach((a) => a.stop());
  }, [flakes]);

  return (
    <>
      {flakes.map((f, i) => (
        <Animated.View
          key={i}
          style={[
            styles.flake,
            {
              left: f.x,
              width: f.size,
              height: f.size,
              borderRadius: f.size / 2,
              opacity: f.t.interpolate({ inputRange: [0, 0.08, 0.75, 1], outputRange: [0, f.alpha, f.alpha, 0] }),
              transform: [
                { translateY: f.t.interpolate({ inputRange: [0, 1], outputRange: [0, height * f.reach] }) },
                { translateX: f.t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, f.sway, f.drift / 2, -f.sway, f.drift] }) },
              ],
            },
          ]}
        />
      ))}
    </>
  );
}

const FIREWORK_COLORS = ['#FF4D5E', '#FFFFFF', '#4D8DFF', '#FFC23D', '#FF7AC8', '#6CF0C2'];

/**
 * Rockets climb with a slight wobble, flash, and burst into two rings of glowing sparks that spread, arc down
 * under gravity and twinkle out.
 */
function Fireworks() {
  const { width, height } = useWindowDimensions();
  const [rockets] = useState(() =>
    Array.from({ length: 9 }, (_, i) => ({
      x: rand(width * 0.12, width * 0.88),
      peak: rand(height * 0.12, height * 0.45),
      color: FIREWORK_COLORS[i % FIREWORK_COLORS.length],
      second: FIREWORK_COLORS[(i + 3) % FIREWORK_COLORS.length],
      delay: i * 720 + rand(0, 400),
      radius: rand(95, 150),
      sparks: Math.round(rand(22, 30)),
      wobble: rand(-18, 18),
      rise: new Animated.Value(0),
      burst: new Animated.Value(0),
    })),
  );

  useEffect(() => {
    const anims = rockets.map((r) =>
      Animated.sequence([
        Animated.delay(r.delay),
        Animated.timing(r.rise, { toValue: 1, duration: 850, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(r.burst, { toValue: 1, duration: 1900, easing: Easing.linear, useNativeDriver: true }),
      ]),
    );
    Animated.parallel(anims).start();
    return () => anims.forEach((a) => a.stop());
  }, [rockets]);

  return (
    <>
      {rockets.map((r, i) => (
        <View key={i} style={{ position: 'absolute', left: r.x, top: r.peak }}>
          {/* Climb: a bright head with a fading tail. */}
          {[0, 1, 2].map((k) => (
            <Animated.View
              key={k}
              style={[
                styles.rocket,
                {
                  backgroundColor: k ? r.color : '#FFF8E0',
                  width: 4 - k,
                  height: 4 - k,
                  opacity: r.rise.interpolate({ inputRange: [0, 0.92, 1], outputRange: [1 - k * 0.3, 1 - k * 0.3, 0] }),
                  transform: [
                    { translateY: r.rise.interpolate({ inputRange: [0, 1], outputRange: [height - r.peak + k * 10, k * 10] }) },
                    { translateX: r.rise.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-r.wobble, r.wobble / 2, 0] }) },
                  ],
                },
              ]}
            />
          ))}
          {/* The flash. */}
          <Animated.View
            style={[
              styles.flash,
              {
                width: r.radius * 2,
                height: r.radius * 2,
                borderRadius: r.radius,
                left: -r.radius,
                top: -r.radius,
                backgroundColor: r.color,
                opacity: r.burst.interpolate({ inputRange: [0, 0.04, 0.25, 1], outputRange: [0, 0.22, 0, 0] }),
                transform: [{ scale: r.burst.interpolate({ inputRange: [0, 0.25], outputRange: [0.2, 1], extrapolate: 'clamp' }) }],
              },
            ]}
          />
          {Array.from({ length: r.sparks * 2 }, (_, s) => {
            const inner = s >= r.sparks;
            const angle = ((s % r.sparks) / r.sparks) * Math.PI * 2 + (inner ? Math.PI / r.sparks : 0);
            const reach = r.radius * (inner ? 0.55 : 1) * rand(0.85, 1.05);
            const dx = Math.cos(angle) * reach;
            const dy = Math.sin(angle) * reach;
            const color = inner ? r.second : s % 4 === 0 ? '#FFFFFF' : r.color;
            const size = inner ? 4 : 5.5;
            return (
              <Animated.View
                key={s}
                style={[
                  styles.spark,
                  {
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    backgroundColor: color,
                    shadowColor: color,
                    // Bright, then a twinkle as it burns out.
                    opacity: r.burst.interpolate({ inputRange: [0, 0.03, 0.5, 0.65, 0.75, 0.85, 1], outputRange: [0, 1, 1, 0.45, 0.9, 0.3, 0] }),
                    transform: [
                      // Fast out, then slowing: air drag.
                      { translateX: r.burst.interpolate({ inputRange: [0, 0.2, 0.5, 1], outputRange: [0, dx * 0.7, dx * 0.95, dx * 1.05] }) },
                      // Gravity takes over as it slows.
                      { translateY: r.burst.interpolate({ inputRange: [0, 0.2, 0.5, 1], outputRange: [0, dy * 0.7, dy * 0.95 + 14, dy * 1.05 + 62] }) },
                      { scale: r.burst.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0.3, 1.2, 0.5] }) },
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

const BULB_COLORS = ['#FF3B4E', '#FFC23D', '#2BD4A3', '#4D8DFF', '#FF7AC8'];

/** Glowing bulbs hanging from a sagging wire across the top, twinkling in turns, while snow falls. */
function Lights() {
  const { width } = useWindowDimensions();
  const count = Math.max(9, Math.round(width / 30));
  const [phase] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  const [fade] = useState(() => new Animated.Value(0));
  const spans = 3;
  // Points along the wire: a gentle droop between hooks.
  const points = Array.from({ length: count }, (_, i) => {
    const x = (i + 0.5) * (width / count);
    const u = ((i + 0.5) / count) * spans;
    const y = 40 + Math.sin((u % 1) * Math.PI) * 22;
    return { x, y };
  });

  useEffect(() => {
    const loops = phase.map((v, k) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(k * 300),
          Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ),
    );
    const life = Animated.sequence([
      Animated.timing(fade, { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.delay(LIFETIME_MS - 1800),
      Animated.timing(fade, { toValue: 0, duration: 1000, useNativeDriver: true }),
    ]);
    loops.forEach((l) => l.start());
    life.start();
    return () => {
      loops.forEach((l) => l.stop());
      life.stop();
    };
  }, [phase, fade]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      {/* The wire: short segments between the bulbs. */}
      {points.slice(1).map((p, i) => {
        const a = points[i];
        const len = Math.hypot(p.x - a.x, p.y - a.y);
        const angle = Math.atan2(p.y - a.y, p.x - a.x);
        return (
          <View
            key={`w${i}`}
            style={[styles.wire, { left: (a.x + p.x) / 2 - len / 2, top: (a.y + p.y) / 2, width: len, transform: [{ rotate: `${angle}rad` }] }]}
          />
        );
      })}
      {points.map((p, i) => {
        const color = BULB_COLORS[i % BULB_COLORS.length];
        return (
          <View key={i} style={{ position: 'absolute', left: p.x - 8, top: p.y - 2, alignItems: 'center' }}>
            <View style={styles.socket} />
            <Animated.View
              style={[
                styles.bulb,
                {
                  backgroundColor: color,
                  shadowColor: color,
                  opacity: phase[i % 3].interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }),
                },
              ]}
            >
              <View style={styles.shine} />
            </Animated.View>
          </View>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flake: { position: 'absolute', top: -12, backgroundColor: '#FFFFFF', shadowColor: '#BFE3FF', shadowOpacity: 1, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  rocket: { position: 'absolute', borderRadius: 2 },
  flash: { position: 'absolute' },
  spark: { position: 'absolute', shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
  wire: { position: 'absolute', height: 2, backgroundColor: '#2E3B2F', borderRadius: 1 },
  socket: { width: 7, height: 6, borderRadius: 1.5, backgroundColor: '#3C4A3D' },
  bulb: { width: 16, height: 24, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderBottomLeftRadius: 9, borderBottomRightRadius: 9, marginTop: -1, shadowOpacity: 1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  shine: { position: 'absolute', top: 4, left: 3, width: 4, height: 8, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' },
});
