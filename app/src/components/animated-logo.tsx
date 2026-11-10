import { Canvas, Group, Paint, Path, Skia, type SkPath } from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue, type DerivedValue, type SharedValue } from 'react-native-reanimated';

import { CAR, CAR_AT, PIN, STACKED, WORDMARK } from '@/components/logo-paths';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The stacked logo for the launch screen, drawn from the brand SVGs so the car can drive: the pin pops in and
 * the car rolls in from the left, then keeps cruising (wheels spinning, speed lines streaming behind it, the road
 * sliding past underneath) until `leaveAt`, when it drives off to the right. The car stays what the brand says it
 * is: a cut-out of the pin, never recolored, outlined or rotated. The wordmark rises in after the car arrives.
 * With Reduce Motion the finished logo shows at once, with none of the motion extras.
 */
export const LOGO_DRIVE_MS = 1300;

const pinPath = Skia.Path.MakeFromSVGString(PIN)!;
const carPaths = CAR.map((p) => ({ ...p, path: Skia.Path.MakeFromSVGString(p.d)! }));
const wordmark = WORDMARK.map((w) => ({ color: w.color, path: Skia.Path.MakeFromSVGString(w.d)! }));

// Car units: the car is about 30 wide and 22 tall; wheels at (5.8, 16) and (22.6, 16), radius 5.2.
const WHEELS = [5.8, 22.6];
const WHEEL_Y = 16;
const WHEEL_R = 5.2;
/** How fast the road goes by while cruising, in car units per second. */
const ROAD_SPEED = 34;
const DASH = 3;
const DASH_GAP = 4;
const ROAD_Y = 22.6;
/** Cruising fades in from this second, over this long, as the drive-in slows to its spot. */
const CRUISE_FROM = 0.7;
const CRUISE_RAMP = 0.4;

// Three speed lines trailing the car, each its own path so they can stream one after another.
const speedLines = ['M-1.6 3.5H-6.5', 'M-2.2 8.5H-9', 'M-1.6 13.5H-5.5'].map((d) => Skia.Path.MakeFromSVGString(d)!);
const lineStroke = 1.3;
// Spokes across the gap between hub and tire, so the spin shows (the wheel itself is all circles).
const spokes = Skia.Path.MakeFromSVGString(
  [0, 1, 2]
    .map((i) => {
      const a = (i * 2 * Math.PI) / 3;
      const c = Math.cos(a);
      const s = Math.sin(a);
      return `M${(2.5 * c).toFixed(3)} ${(2.5 * s).toFixed(3)}L${(4.2 * c).toFixed(3)} ${(4.2 * s).toFixed(3)}`;
    })
    .join(''),
)!;
// Road dashes, wider than the pin on both sides (the pin clips them), one dash period of slack to scroll.
const road = Skia.Path.MakeFromSVGString(
  Array.from({ length: 12 }, (_, i) => `M${-24 + i * (DASH + DASH_GAP)} ${ROAD_Y}h${DASH}`).join(''),
)!;

function clamp01(x: number) {
  'worklet';
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function easeOut(x: number) {
  'worklet';
  return 1 - (1 - x) ** 3;
}
function easeIn(x: number) {
  'worklet';
  return x * x * x;
}

export function AnimatedLogo({ width, still = false, leaveAt = 99 }: { width: number; still?: boolean; leaveAt?: number }) {
  const logo = useTheme().logo;
  const k = width / STACKED.width;
  const height = STACKED.height * k;
  // Seconds of animation; parked at the end with Reduce Motion. The launch screen unmounts it after.
  // Each frame adds at most 1/30 s, so a busy moment while the app starts slows the car a touch instead of making it jump.
  const t = useSharedValue(still ? 10 : 0);
  useFrameCallback((f) => {
    t.value = Math.min(t.value + Math.min((f.timeSincePreviousFrame ?? 0) / 1000, 1 / 30), 10);
  }, !still);

  // Pin: fade and a gentle scale up, around its tip.
  const pinIn = useDerivedValue(() => easeOut(clamp01(t.value / 0.35)));
  const pinTransform = useDerivedValue(() => {
    const s = 0.92 + 0.08 * pinIn.value;
    return [{ translateX: 32 }, { translateY: 58 }, { scale: s }, { translateX: -32 }, { translateY: -58 }];
  });

  // Drive in: 0.15 s → 1.05 s, easing out from 44 units left of its spot (outside the pin, so hidden by the clip).
  const drive = useDerivedValue(() => clamp01((t.value - 0.15) / 0.9));
  const entrySpeed = useDerivedValue(() => 3 * (1 - drive.value) ** 2 * (drive.value > 0 ? 1 : 0));
  // Once in, it cruises: everything keeps moving even though the car holds its spot.
  const cruise = useDerivedValue(() => (still ? 0 : clamp01((t.value - CRUISE_FROM) / CRUISE_RAMP)));
  // Drive off: accelerates out to the right, past the pin's edge.
  const leave = useDerivedValue(() => (still ? 0 : easeIn(clamp01((t.value - leaveAt) / 0.55))));
  const carX = useDerivedValue(() => -44 * (1 - easeOut(drive.value)) + 46 * leave.value);
  // How busy the motion extras look: strong on the way in and out, steady while cruising.
  const energy = useDerivedValue(() => Math.max(clamp01(entrySpeed.value * 1.6), 0.85 * cruise.value, clamp01(leave.value * 4)));

  // Bumps on the road the whole time it moves.
  const bodyY = useDerivedValue(() => -0.5 * Math.abs(Math.sin(t.value * 19)) * Math.max(clamp01(entrySpeed.value), 0.6 * cruise.value));
  const wheelT = useDerivedValue(() => [{ translateX: carX.value }]);
  const bodyT = useDerivedValue(() => [{ translateX: carX.value }, { translateY: bodyY.value }]);

  // How far the road has gone by: it speeds up as the car arrives (the integral of `cruise`), then holds speed.
  const roadDist = useDerivedValue(() => {
    const a = t.value - CRUISE_FROM;
    const r = a <= 0 ? 0 : a < CRUISE_RAMP ? (a * a) / (2 * CRUISE_RAMP) : CRUISE_RAMP / 2 + (a - CRUISE_RAMP);
    return ROAD_SPEED * r;
  });
  // Wheels roll with the ground: the distance driven in, plus the road going by.
  const roll = useDerivedValue(() => (44 * easeOut(drive.value) + roadDist.value) / WHEEL_R);
  // Road: dashes sliding left under the car.
  const roadT = useDerivedValue(() => [{ translateX: -(roadDist.value % (DASH + DASH_GAP)) }]);

  const words = useDerivedValue(() => easeOut(clamp01((t.value - 0.85) / 0.45)));
  const wordsT = useDerivedValue(() => [{ translateY: 8 * (1 - words.value) }]);

  return (
    <Canvas style={{ width, height }}>
      <Group transform={[{ scale: k }]}>
        <Group transform={[{ translateX: STACKED.pinX }, { scale: STACKED.pinScale }]}>
          <Group transform={pinTransform} opacity={pinIn}>
            {/* One layer, so the car's cut-outs show whatever is behind the logo, like the brand mark. */}
            <Group layer={<Paint />} clip={pinPath}>
              <Path path={pinPath} color={logo} />
              <Group transform={[{ translateX: CAR_AT.x }, { translateY: CAR_AT.y }, { scale: CAR_AT.scale }]}>
                {carPaths.map((p, i) => (
                  <Group key={i} transform={p.part === 'body' ? bodyT : wheelT}>
                    <Path path={p.path} color={logo} blendMode={p.op === 'cut' ? 'dstOut' : 'srcOver'} />
                  </Group>
                ))}
                {still ? null : (
                  <>
                    <Group transform={wheelT}>
                      {WHEELS.map((cx) => (
                        <Spokes key={cx} cx={cx} roll={roll} />
                      ))}
                    </Group>
                    <Group transform={roadT} opacity={cruise}>
                      <Path path={road} style="stroke" strokeWidth={0.8} strokeCap="round" color="black" blendMode="dstOut" />
                    </Group>
                    {speedLines.map((path, i) => (
                      <SpeedLine key={i} path={path} index={i} t={t} carX={carX} energy={energy} />
                    ))}
                  </>
                )}
              </Group>
            </Group>
          </Group>
        </Group>
        <Group opacity={words} transform={wordsT}>
          {wordmark.map((w, i) => (
            <Path key={i} path={w.path} color={logo === Colors.light.logo ? w.color : logo} />
          ))}
        </Group>
      </Group>
    </Canvas>
  );
}

/** One wheel's spokes, turning with the road. */
function Spokes({ cx, roll }: { cx: number; roll: DerivedValue<number> }) {
  const logo = useTheme().logo;
  const transform = useDerivedValue(() => [{ translateX: cx }, { translateY: WHEEL_Y }, { rotate: roll.value }]);
  return (
    <Group transform={transform}>
      <Path path={spokes} style="stroke" strokeWidth={0.9} strokeCap="round" color={logo} />
    </Group>
  );
}

/** A speed line streaming back from the car and fading, staggered from the others. */
function SpeedLine({
  path,
  index,
  t,
  carX,
  energy,
}: {
  path: SkPath;
  index: number;
  t: SharedValue<number>;
  carX: DerivedValue<number>;
  energy: DerivedValue<number>;
}) {
  const transform = useDerivedValue(() => [{ translateX: carX.value - 3.5 * ((t.value * 1.8 + index * 0.37) % 1) }]);
  const opacity = useDerivedValue(() => Math.sin(Math.PI * ((t.value * 1.8 + index * 0.37) % 1)) * energy.value);
  return (
    <Group transform={transform} opacity={opacity}>
      <Path path={path} style="stroke" strokeWidth={lineStroke} strokeCap="round" color="black" blendMode="dstOut" />
    </Group>
  );
}
