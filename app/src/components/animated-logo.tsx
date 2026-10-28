import { Canvas, Group, Paint, Path, Skia } from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';

import { CAR, CAR_AT, PIN, STACKED, WORDMARK } from '@/components/logo-paths';
import { Brand } from '@/constants/theme';

/**
 * The stacked logo for the launch screen, drawn from the brand SVGs so the car can drive: the pin pops in and
 * the car rolls in from the left, bouncing on its springs with speed lines behind it, brakes and settles.
 * The car stays what the brand says it is: a cut-out of the pin, never recolored, outlined or rotated.
 * The wordmark then rises in. With Reduce Motion the finished logo shows at once.
 */
export const LOGO_DRIVE_MS = 1300;

const pinPath = Skia.Path.MakeFromSVGString(PIN)!;
const carPaths = CAR.map((p) => ({ ...p, path: Skia.Path.MakeFromSVGString(p.d)! }));
const wordmark = WORDMARK.map((w) => ({ color: w.color, path: Skia.Path.MakeFromSVGString(w.d)! }));
// Three speed lines trailing the car (car units; the car is about 30 wide, 22 tall).
const lines = Skia.Path.MakeFromSVGString('M-1.6 3.5H-6.5M-2.2 8.5H-9M-1.6 13.5H-5.5')!;
const lineStroke = 1.3;

function clamp01(x: number) {
  'worklet';
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function easeOut(x: number) {
  'worklet';
  return 1 - (1 - x) ** 3;
}

export function AnimatedLogo({ width, still = false }: { width: number; still?: boolean }) {
  const k = width / STACKED.width;
  const height = STACKED.height * k;
  // Seconds since the first frame; parked at the end with Reduce Motion. The launch screen unmounts it after.
  const t = useSharedValue(still ? 10 : 0);
  useFrameCallback((f) => {
    t.value = Math.min(f.timeSinceFirstFrame / 1000, 10);
  }, !still);

  // Pin: fade and a gentle scale up, around its tip.
  const pinIn = useDerivedValue(() => easeOut(clamp01(t.value / 0.35)));
  const pinTransform = useDerivedValue(() => {
    const s = 0.92 + 0.08 * pinIn.value;
    return [{ translateX: 32 }, { translateY: 58 }, { scale: s }, { translateX: -32 }, { translateY: -58 }];
  });

  // Drive: 0.15 s → 1.05 s, easing out from 44 units left of its spot (outside the pin, so hidden by the clip).
  const drive = useDerivedValue(() => clamp01((t.value - 0.15) / 0.9));
  const speed = useDerivedValue(() => 3 * (1 - drive.value) ** 2 * (drive.value > 0 ? 1 : 0));
  const carX = useDerivedValue(() => -44 * (1 - easeOut(drive.value)));
  // Bumps on the way in, then a forward dip as it brakes.
  const bodyY = useDerivedValue(() => {
    const bump = -0.55 * Math.abs(Math.sin(t.value * 21)) * clamp01(speed.value);
    const brake = 0.6 * Math.sin(Math.PI * clamp01((t.value - 0.95) / 0.3));
    return bump + brake;
  });
  const wheelT = useDerivedValue(() => [{ translateX: carX.value }]);
  const bodyT = useDerivedValue(() => [{ translateX: carX.value }, { translateY: bodyY.value }]);
  const linesOpacity = useDerivedValue(() => clamp01(speed.value * 1.6));

  const words = useDerivedValue(() => easeOut(clamp01((t.value - 0.85) / 0.45)));
  const wordsT = useDerivedValue(() => [{ translateY: 8 * (1 - words.value) }]);

  return (
    <Canvas style={{ width, height }}>
      <Group transform={[{ scale: k }]}>
        <Group transform={[{ translateX: STACKED.pinX }, { scale: STACKED.pinScale }]}>
          <Group transform={pinTransform} opacity={pinIn}>
            {/* One layer, so the car's cut-outs show whatever is behind the logo, like the brand mark. */}
            <Group layer={<Paint />} clip={pinPath}>
              <Path path={pinPath} color={Brand.teal} />
              <Group transform={[{ translateX: CAR_AT.x }, { translateY: CAR_AT.y }, { scale: CAR_AT.scale }]}>
                {carPaths.map((p, i) => (
                  <Group key={i} transform={p.part === 'body' ? bodyT : wheelT}>
                    <Path path={p.path} color={Brand.teal} blendMode={p.op === 'cut' ? 'dstOut' : 'srcOver'} />
                  </Group>
                ))}
                <Group transform={wheelT} opacity={linesOpacity}>
                  <Path path={lines} style="stroke" strokeWidth={lineStroke} strokeCap="round" color="black" blendMode="dstOut" />
                </Group>
              </Group>
            </Group>
          </Group>
        </Group>
        <Group opacity={words} transform={wordsT}>
          {wordmark.map((w, i) => (
            <Path key={i} path={w.path} color={w.color} />
          ))}
        </Group>
      </Group>
    </Canvas>
  );
}
