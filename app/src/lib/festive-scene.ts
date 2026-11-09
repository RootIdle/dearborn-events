import {
  BlendMode,
  BlurStyle,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  type SkCanvas,
  type SkPaint,
  type SkPath,
  type SkShader,
} from '@shopify/react-native-skia';

import type { Layer } from '@/lib/festive';

/**
 * The seasonal scenes behind components/festive-effect.tsx, as Skia drawing: each layer is built once (shapes,
 * gradients, randomised pieces) and returns a worklet that draws it at time t on the UI thread.
 */

/** Pieces keep starting for this long (s), so it feels like weather, not a single drop. */
const EMIT = 3.2;
/** The whole scene, in seconds. */
export const LIFE = 11.5;

/** One layer of the scene: draws itself at time t (s), faded by env (0…1). */
export type Draw = (c: SkCanvas, t: number, env: number) => void;
/** Screen size, theme, the status bar inset, and a size factor (1 on a 390-wide phone). */
export type Ctx = { W: number; H: number; dark: boolean; top: number; scale: number };

export function buildScene(layers: Layer[], ctx: Ctx): Draw[] {
  return layers.map((l) => BUILD[l](ctx));
}

/* ───────────────────────── helpers ───────────────────────── */

const rand = (a: number, b: number) => a + Math.random() * (b - a);
// Runs inside the draw worklets too: without the directive, calling it on the UI thread crashes the app.
const lerp = (a: number, b: number, k: number) => {
  'worklet';
  return a + (b - a) * k;
};
const svg = (d: string) => Skia.Path.MakeFromSVGString(d)!;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Blend two #rrggbb colors (k = 0 → a, 1 → b). */
const mix = (a: string, b: string, k: number) => {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
};
const rgba = (h: string, a: number) => `rgba(${rgb(h).join(',')},${a})`;
const linear = (x0: number, y0: number, x1: number, y1: number, colors: string[], pos: number[] | null = null) =>
  Skia.Shader.MakeLinearGradient({ x: x0, y: y0 }, { x: x1, y: y1 }, colors.map((c) => Skia.Color(c)), pos, TileMode.Clamp);
/** A radial gradient of radius 1 at the origin: scale the canvas to size it. */
const disc = (colors: string[], pos: number[] | null = null) => Skia.Shader.MakeRadialGradient({ x: 0, y: 0 }, 1, colors.map((c) => Skia.Color(c)), pos, TileMode.Clamp);
/** A soft glow of a color, as a unit disc. */
const glowOf = (h: string, a = 0.8) => disc([rgba(h, a), rgba(h, a * 0.35), rgba(h, 0)], [0, 0.35, 1]);
/** Blur in screen pixels, whatever the piece's scale. */
const blur = (sigma: number) => Skia.MaskFilter.MakeBlur(BlurStyle.Normal, sigma, false);

function fill(color?: string): SkPaint {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  if (color) p.setColor(Skia.Color(color));
  return p;
}
function stroke(width: number, color?: string): SkPaint {
  const p = fill(color);
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(width);
  p.setStrokeCap(StrokeCap.Round);
  p.setStrokeJoin(StrokeJoin.Round);
  return p;
}
/** Light that adds up (glows) on dark screens; on the light theme that would vanish into the background. */
function glowPaint(dark: boolean): SkPaint {
  const p = fill();
  if (dark) p.setBlendMode(BlendMode.Plus);
  return p;
}

function clamp01(x: number) {
  'worklet';
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
/** Fade in over half a second, out over the last 1.6 s. */
export function envelope(t: number) {
  'worklet';
  return clamp01(t / 0.5) * clamp01((LIFE - t) / 1.6);
}
/** Distance covered by something thrown at speed v through air with drag k, after tau seconds. */
function thrown(v: number, k: number, tau: number) {
  'worklet';
  return (v * (1 - Math.exp(-k * tau))) / k;
}
/** Distance fallen under gravity with drag k, settling at terminal speed vt. */
function fallen(vt: number, k: number, tau: number) {
  'worklet';
  return vt * (tau - (1 - Math.exp(-k * tau)) / k);
}
function backOut(x: number) {
  'worklet';
  const c1 = 1.5;
  return 1 + (c1 + 1) * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

/* ───────────────────────── shapes (about 100 units across, centred) ───────────────────────── */

const MAPLE =
  'M0,30 L4,22 L24,30 L20,18 L44,6 L35,0 L42,-14 L27,-11 L24,-21 L14,-10 L17,-33 L8,-28 L0,-48 L-8,-28 L-17,-33 L-14,-10 L-24,-21 L-27,-11 L-42,-14 L-35,0 L-44,6 L-20,18 L-24,30 L-4,22 Z M-1.6,26 L-2.2,50 L2.2,50 L1.6,26 Z';
const MAPLE_VEINS = 'M0,26 L0,-42 M0,10 L38,4 M0,10 L-38,4 M0,2 L36,-12 M0,2 L-36,-12 M0,-4 L15,-29 M0,-4 L-15,-29 M0,16 L20,26 M0,16 L-20,26';
const OVAL = 'M0,-50 C16,-42 28,-22 26,0 C24,20 12,36 0,44 C-12,36 -24,20 -26,0 C-28,-22 -16,-42 0,-50 Z M-1.6,42 L-1.2,55 L1.2,55 L1.6,42 Z';
const OVAL_VEINS = 'M0,-46 L0,44 M0,-24 L15,-33 M0,-24 L-15,-33 M0,-8 L21,-17 M0,-8 L-21,-17 M0,8 L21,0 M0,8 L-21,0 M0,24 L14,17 M0,24 L-14,17';
const PETAL = 'M0,44 C-20,30 -28,-6 -16,-36 C-12,-44 -5,-46 0,-38 C5,-46 12,-44 16,-36 C28,-6 20,30 0,44 Z';
const PETAL_CREASE = 'M0,38 C-2,14 -1,-10 0,-32';
/** Heart as cubic segments from its point, so the shamrock can reuse it. */
const HEART_SEGS: number[][] = [
  [-30, 14, -48, -4, -48, -20],
  [-48, -38, -32, -46, -22, -46],
  [-12, -46, -4, -40, 0, -30],
  [4, -40, 12, -46, 22, -46],
  [32, -46, 48, -38, 48, -20],
  [48, -4, 30, 14, 0, 36],
];
function heartPath(map: (x: number, y: number) => number[] = (x, y) => [x, y]) {
  const p = (x: number, y: number) => map(x, y).map((v) => v.toFixed(2)).join(',');
  return `M${p(0, 36)} ${HEART_SEGS.map((s) => `C${p(s[0], s[1])} ${p(s[2], s[3])} ${p(s[4], s[5])}`).join(' ')} Z`;
}
/** Three heart leaves around the centre, and a curved stem. */
function shamrock() {
  const leaves = [0, 120, 240].map((deg) => {
    const a = (deg * Math.PI) / 180;
    return heartPath((x, y) => {
      const lx = x * 0.46;
      const ly = (y - 36) * 0.46;
      return [lx * Math.cos(a) - ly * Math.sin(a), lx * Math.sin(a) + ly * Math.cos(a)];
    });
  });
  const ribs = [0, 120, 240]
    .map((deg) => {
      const a = (deg * Math.PI) / 180;
      return `M0,0 L${(28 * Math.sin(a)).toFixed(1)},${(-28 * Math.cos(a)).toFixed(1)}`;
    })
    .join(' ');
  return { body: `${leaves.join(' ')} M-2,2 C2,18 8,34 18,48 L21,46 C12,32 6,18 2,2 Z`, ribs };
}
/** A six-armed snow crystal, as strokes. */
function crystal() {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    d += `M0,0 L${(Math.sin(a) * 46).toFixed(1)},${(-Math.cos(a) * 46).toFixed(1)} `;
    for (const [r, len] of [
      [20, 14],
      [32, 10],
    ]) {
      const bx = Math.sin(a) * r;
      const by = -Math.cos(a) * r;
      for (const s of [-0.8, 0.8]) d += `M${bx.toFixed(1)},${by.toFixed(1)} l${(Math.sin(a + s) * len).toFixed(1)},${(-Math.cos(a + s) * len).toFixed(1)} `;
    }
  }
  return d;
}
const STAR4 = 'M0,-50 C4,-12 12,-4 50,0 C12,4 4,12 0,50 C-4,12 -12,4 -50,0 C-12,-4 -4,-12 0,-50 Z';
/** Crescent opening to the right (outer radius 40). */
const CRESCENT = 'M0,-40 A40,40 0 1,0 0,40 A46,46 0 0,1 0,-40 Z';

/* ───────────────────────── falling / floating foliage ───────────────────────── */

type Piece = { path: SkPath; detail?: SkPath; front: SkShader; back: SkShader };
type FoliageSpec = {
  pieces: Piece[];
  count: number;
  size: [number, number];
  /** Seconds to cross the screen: far (slow), near (fast). */
  dur: [number, number];
  /** How far each piece swings either way as it falls (radians), and how long one swing takes (s). */
  swing: [number, number];
  period: [number, number];
  /** Share of pieces that tumble end over end instead of swinging. */
  tumble: number;
  rise?: boolean;
  detailColor?: string;
  gloss?: boolean;
};

/** Front and back (duller) gradients for a palette of 3 colors, across a ~100-unit piece. */
function shaded(path: SkPath, colors: string[], muted: string, detail?: SkPath): Piece {
  return {
    path,
    detail,
    front: linear(-40, -50, 40, 50, colors),
    back: linear(-40, -50, 40, 50, colors.map((c) => mix(c, muted, 0.45))),
  };
}

/** Samples a second along each precomputed flight (blended in between, so smooth at 120 Hz too). */
const RATE = 60;

type FlightInput = { x0: number; y0: number; vt: number; A: number; P: number; th0: number; tumble: number; delay: number; wind: (t: number) => number; exitY: number };

/**
 * One piece's flight, worked out up front with real physics instead of scripted waves. Air pushes back hard on
 * the flat of a leaf and barely on its edge, so a tilted leaf glides toward its low side, speeds up through the
 * middle of a swing, stalls and turns at the end of it, and swings back: the falling-leaf zigzag. The swing keeps
 * itself going (a self-sustained pendulum), tumblers roll steadily instead, and everything rides one gusty wind.
 * Returns x, y and tilt per sample, and how long it takes to leave the screen.
 */
function flight(o: FlightInput) {
  const g = 650;
  const kN = g / (o.vt * o.vt);
  const kT = kN * 0.06;
  const S = ((2 * Math.PI) / o.P) ** 2;
  const mu = 1.6 * Math.sqrt(S);
  const sub = 4; // physics steps per sample
  const dt = 1 / (RATE * sub);
  let x = o.x0;
  let y = o.y0;
  let vx = 0;
  let vy = o.vt * 0.5;
  let th = o.th0;
  let om = o.tumble;
  const xs: number[] = [];
  const ys: number[] = [];
  const ths: number[] = [];
  for (let i = 0; i < RATE * 16 * sub; i++) {
    if (i % sub === 0) {
      xs.push(x);
      ys.push(y);
      ths.push(th);
      if (y > o.exitY) break;
    }
    const rx = vx - o.wind(o.delay + i * dt);
    const s = Math.sin(th);
    const c = Math.cos(th);
    const an = -rx * s + vy * c; // air across the leaf
    const at = rx * c + vy * s; // air along it
    const fn = kN * an * Math.abs(an);
    const ft = kT * at * Math.abs(at);
    vx += (fn * s - ft * c) * dt;
    vy += (g - fn * c - ft * s) * dt;
    if (!o.tumble) om += (-S * Math.sin(th) + mu * (1 - ((2 * th) / o.A) ** 2) * om - 0.0003 * at * an) * dt;
    th += om * dt;
    x += vx * dt;
    y += vy * dt;
  }
  return { xs, ys, ths, life: xs.length / RATE };
}

/**
 * Pieces drift down (or up) through the screen like the real thing: see `flight`. Depth z (0 far … 1 near) sets
 * size and speed; the farthest go a little soft. The flat of each piece faces you, so its swing shows as a tilt
 * with slight foreshortening; tumblers narrow to an edge and come back showing their duller side.
 */
function foliage(s: FoliageSpec, { W, H, scale }: Ctx): Draw {
  // One wind for the whole scene: a steady breeze with slow gusts on top.
  const breeze = rand(-25, 35);
  const gust = rand(15, 30);
  const g1 = rand(0, 6.283);
  const g2 = rand(0, 6.283);
  const wind = (t: number) => breeze + gust * Math.sin(0.45 * t + g1) * (0.65 + 0.35 * Math.sin(1.1 * t + g2));
  // Everything is off screen before the scene's closing fade, so nothing fades out in mid-air.
  const latest = LIFE - 1.7;

  const items = Array.from({ length: Math.round(s.count * scale) }, () => {
    const z = Math.random() ** 0.75;
    const size = lerp(s.size[0], s.size[1], z);
    const dur = lerp(s.dur[0], s.dur[1], z) * rand(0.9, 1.1);
    const A = rand(s.swing[0], s.swing[1]);
    const tumble = Math.random() < s.tumble ? rand(1.8, 3.2) * (Math.random() < 0.5 ? -1 : 1) : 0;
    const want = (H + size * 2.4) / dur;
    let delay = rand(0, EMIT);
    const input = { x0: rand(-0.05, 1.05) * W, y0: -size * 1.2, A, P: rand(s.period[0], s.period[1]), th0: rand(-A, A) * 0.5, tumble, delay, wind, exitY: H + size * 1.2 };
    // Two passes: guess the drag from the crossing time we want, then correct it by what the flight really took.
    let f = flight({ ...input, vt: want * 0.8 });
    f = flight({ ...input, vt: want * 0.8 * (f.life / dur) });
    if (delay + f.life > latest) delay = Math.max(0, latest - f.life);
    return {
      z,
      size,
      delay,
      xs: f.xs,
      ys: f.ys,
      ths: f.ths,
      n: f.xs.length,
      yaw: rand(-35, 35),
      piece: Math.floor(Math.random() * s.pieces.length),
      tumbles: tumble !== 0,
    };
  }).sort((a, b) => a.z - b.z); // far ones underneath

  const pieces = s.pieces;
  const paint = fill();
  // Softer corners, so cut-out shapes read as leaves rather than clip art.
  paint.setPathEffect(Skia.PathEffect.MakeCorner(4));
  const far = blur(1.4);
  const detail = stroke(1.6, s.detailColor ?? '#5A2A10');
  const gloss = fill('#FFFFFF');
  gloss.setMaskFilter(blur(1.6));
  const glossRect = Skia.XYWHRect(-36, -34, 26, 13);
  const hasGloss = !!s.gloss;
  const rise = !!s.rise;
  const DEG = 180 / Math.PI;

  return (c, t, env) => {
    'worklet';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const f = (t - it.delay) * RATE;
      if (f < 0 || f >= it.n - 1) continue;
      const j = Math.floor(f);
      const k = f - j;
      const x = it.xs[j] + (it.xs[j + 1] - it.xs[j]) * k;
      const yy = it.ys[j] + (it.ys[j + 1] - it.ys[j]) * k;
      const th = it.ths[j] + (it.ths[j + 1] - it.ths[j]) * k;
      const y = rise ? H - yy : yy;
      const unit = it.size / 100;
      // Swingers: the tilt shows as rotation, a little thinner at the ends of a swing.
      // Tumblers: they roll over, narrowing to an edge and coming back on the other side.
      const face = it.tumbles ? Math.cos(th) : 1;
      const sx = it.tumbles ? (face >= 0 ? Math.max(0.08, face) : Math.min(-0.08, face)) : 1;
      const sy = it.tumbles ? 1 : 0.7 + 0.3 * Math.cos(th);
      const rot = it.yaw + (it.tumbles ? th * 0.25 : th) * DEG * (rise ? -1 : 1);
      const piece = pieces[it.piece];

      c.save();
      c.translate(x, y);
      c.rotate(rot, 0, 0);
      c.scale(unit * sx, unit * sy);
      paint.setShader(face >= 0 ? piece.front : piece.back);
      paint.setMaskFilter(it.z < 0.22 ? far : null);
      paint.setAlphaf(env * (0.82 + 0.18 * it.z));
      c.drawPath(piece.path, paint);
      if (piece.detail && it.z >= 0.35) {
        detail.setAlphaf(env * 0.22 * Math.abs(face));
        c.drawPath(piece.detail, detail);
      }
      if (hasGloss && face > 0.25) {
        gloss.setAlphaf(env * 0.5 * face);
        c.drawOval(glossRect, gloss);
      }
      c.restore();
    }
  };
}

// Muted, sun-faded tones that sit on the app's cream and teal instead of shouting over them.
const AUTUMN = [
  ['#E9A25B', '#C2622D', '#7E3518'],
  ['#F2C46B', '#D9963A', '#9C5E1C'],
  ['#D98A62', '#A8492E', '#6B2616'],
  ['#D8B47A', '#A27A45', '#644626'],
];
const EARLY = [
  ['#D3DC92', '#97B04E', '#5A7A2E'],
  ['#EEDF92', '#C8B84E', '#86832A'],
  ['#F0D27A', '#D39A3A', '#93601C'],
  ['#C6D48A', '#86A44A', '#4C6A2A'],
];
const HALLOWEEN = [
  ['#F2A04A', '#D2601E', '#7E2A10'],
  ['#E0706A', '#A3302E', '#5A1418'],
  ['#F2B05A', '#C8702A', '#6B3414'],
  ['#C98A4E', '#84482A', '#40200E'],
];
/** Maple and oval leaves, alternating, in a set of palettes. */
function leaves(palettes: string[][]) {
  return (ctx: Ctx) => {
    const shapes = [
      [svg(MAPLE), svg(MAPLE_VEINS)],
      [svg(OVAL), svg(OVAL_VEINS)],
    ];
    const pieces = palettes.map((p, i) => shaded(shapes[i % 2][0], p, '#D8C3A0', shapes[i % 2][1]));
    return foliage({ pieces, count: 14, size: [22, 46], dur: [8.4, 6], swing: [0.45, 0.8], period: [1.5, 2.4], tumble: 0.2 }, ctx);
  };
}

function petals(ctx: Ctx) {
  const path = svg(PETAL);
  const crease = svg(PETAL_CREASE);
  const pos = [0, 0.5, 1];
  const pieces = [
    ['#F06C9B', '#FFC2D6', '#FFF4F8'],
    ['#E98AAE', '#FFD6E4', '#FFFFFF'],
    ['#F49AB8', '#FFE1EB', '#FFF0F5'],
  ].map((colors) => ({
    path,
    detail: crease,
    // Deeper pink at the base, pale at the notched tip.
    front: linear(0, 44, 0, -46, colors, pos),
    back: linear(0, 44, 0, -46, colors.map((x) => mix(x, '#C9809A', 0.3)), pos),
  }));
  return foliage({ pieces, count: 26, size: [14, 30], dur: [9, 6.5], swing: [0.5, 0.9], period: [1, 1.6], tumble: 0.35, detailColor: '#C2185B' }, ctx);
}

function hearts(ctx: Ctx) {
  const path = svg(heartPath());
  // Lit from the top left, like a foil balloon.
  const lit = (colors: string[]) => Skia.Shader.MakeRadialGradient({ x: -18, y: -22 }, 78, colors.map((x) => Skia.Color(x)), [0, 0.45, 1], TileMode.Clamp);
  const pieces = [
    ['#FF9CB3', '#F2295B', '#A3082F'],
    ['#FFC4D6', '#FF6F9C', '#C2185B'],
    ['#FFE0D6', '#F4A6A0', '#B5655E'],
    ['#FF7A8A', '#D6002F', '#7A0019'],
  ].map((colors) => ({ path, front: lit(colors), back: lit(colors.map((x) => mix(x, '#3A0010', 0.3))) }));
  return foliage({ pieces, count: 16, size: [18, 40], dur: [10, 7.5], swing: [0.15, 0.3], period: [2.6, 3.6], tumble: 0, rise: true, gloss: true }, ctx);
}

function clover(ctx: Ctx) {
  const { body, ribs } = shamrock();
  const path = svg(body);
  const detail = svg(ribs);
  const pieces = [
    ['#9BE07A', '#36B558', '#15703A'],
    ['#B6EA7E', '#4CC064', '#1F8A45'],
    ['#7ED68A', '#22A06B', '#0E6142'],
  ].map((p) => shaded(path, p, '#B9D6B0', detail));
  return foliage({ pieces, count: 16, size: [20, 40], dur: [8.4, 6], swing: [0.4, 0.7], period: [1.5, 2.2], tumble: 0.2, detailColor: '#0B4A26' }, ctx);
}

/* ───────────────────────── snow ───────────────────────── */

/**
 * Snow already falling as the screen opens: tiny sharp flakes far away, soft bokeh discs right in front of the
 * lens, and a few six-armed crystals turning slowly up close. On the light theme each flake gets a faint cool
 * shadow so white still reads against the cream.
 */
function snow({ W, H, dark, scale }: Ctx): Draw {
  const wind = rand(-30, 40);
  const items = Array.from({ length: Math.round(110 * scale) }, (_, i) => {
    const z = Math.random();
    const kind = i < 9 ? 2 : z > 0.95 ? 1 : 0; // 2 crystal, 1 bokeh, 0 flake
    const dur = kind === 2 ? rand(9, 12) : lerp(14, 7, z);
    return {
      kind,
      x0: rand(-0.05, 1.05) * W,
      delay: rand(-dur * 0.9, EMIT),
      dur,
      r: kind === 1 ? rand(7, 12) : kind === 2 ? rand(11, 19) : 0.9 + z * 3.2,
      drift: wind * (0.5 + z),
      sway: rand(8, 26),
      swayF: rand(0.4, 1.1),
      ph: rand(0, 6.283),
      spin: rand(-35, 35),
    };
  });
  const flake = fill();
  flake.setShader(disc(['#FFFFFF', 'rgba(255,255,255,0.9)', 'rgba(255,255,255,0)'], [0, 0.45, 1]));
  const bokeh = fill();
  bokeh.setShader(disc(['rgba(255,255,255,0.7)', 'rgba(255,255,255,0.32)', 'rgba(255,255,255,0)'], [0, 0.45, 1]));
  const shade = fill();
  shade.setShader(disc(['rgba(40,70,105,0.4)', 'rgba(40,70,105,0)'], [0.25, 1]));
  const path = svg(crystal());
  const arm = stroke(5, '#FFFFFF');
  const halo = stroke(12, dark ? '#CFE6FF' : '#5F86AE');
  halo.setMaskFilter(blur(3));

  return (c, t, env) => {
    'worklet';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const u = t - it.delay;
      if (u < 0 || u > it.dur) continue;
      const p = u / it.dur;
      const x = it.x0 + it.drift * p + it.sway * Math.sin(it.swayF * u + it.ph);
      const y = -20 + p * (H + 40);
      c.save();
      c.translate(x, y);
      if (it.kind === 2) {
        c.rotate(it.ph * 57 + it.spin * u, 0, 0);
        c.scale((it.r / 50) * (0.75 + 0.25 * Math.cos(0.8 * u + it.ph)), it.r / 50);
        halo.setAlphaf(env * (dark ? 0.35 : 0.3));
        c.drawPath(path, halo);
        arm.setAlphaf(env * 0.95);
        c.drawPath(path, arm);
      } else {
        if (!dark) {
          c.save();
          c.scale(it.r * 2.2, it.r * 2.2);
          shade.setAlphaf(env * (it.kind === 1 ? 0.35 : 0.7));
          c.drawCircle(0, 0, 1, shade);
          c.restore();
        }
        c.scale(it.r * 1.5, it.r * 1.5);
        const paint = it.kind === 1 ? bokeh : flake;
        paint.setAlphaf(env);
        c.drawCircle(0, 0, 1, paint);
      }
      c.restore();
    }
  };
}

/* ───────────────────────── summer ───────────────────────── */

/** A warm light leak from the top corner, slow golden bokeh drifting up, and sparkling dust in the sun. */
function sunlight({ W, H, dark, scale }: Ctx): Draw {
  const R = Math.max(W, H) * 0.8;
  const leak = fill();
  leak.setShader(
    Skia.Shader.MakeRadialGradient({ x: W * 0.92, y: -40 }, R, ['rgba(255,214,140,0.6)', 'rgba(255,190,110,0.22)', 'rgba(255,180,90,0)'].map((x) => Skia.Color(x)), [0, 0.35, 1], TileMode.Clamp),
  );
  if (dark) leak.setBlendMode(BlendMode.Plus);
  const screen = Skia.XYWHRect(0, 0, W, H);
  const orbShaders = ['#FFD978', '#FFB980', '#FFF0B0'].map((h) => disc([rgba(h, 0.42), rgba(h, 0.2), rgba(h, 0)], [0, 0.55, 1]));
  const orbs = Array.from({ length: Math.round(11 * scale) }, () => {
    const z = Math.random();
    return { x: rand(0, W), y: rand(0.1, 1) * H, r: lerp(10, 46, z), vy: -lerp(5, 22, z), vx: rand(-8, 8), sh: Math.floor(rand(0, 3)), ph: rand(0, 6.283), f: rand(0.5, 1.1) };
  });
  const motes = Array.from({ length: Math.round(28 * scale) }, () => ({ x: rand(0, W), y: rand(0, 0.8) * H, r: rand(1.1, 2.4), vy: rand(-12, 4), ph: rand(0, 6.283), f: rand(1.5, 3.5) }));
  const orb = glowPaint(dark);
  const mote = glowPaint(dark);
  mote.setColor(Skia.Color(dark ? '#FFE7A3' : '#E3A132'));
  const strength = dark ? 1 : 1.35;

  return (c, t, env) => {
    'worklet';
    leak.setAlphaf(env * (0.8 + 0.2 * Math.sin(0.7 * t)));
    c.drawRect(screen, leak);
    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      c.save();
      c.translate(o.x + o.vx * t + 10 * Math.sin(0.4 * t + o.ph), o.y + o.vy * t);
      c.scale(o.r, o.r);
      orb.setShader(orbShaders[o.sh]);
      orb.setAlphaf(Math.min(1, env * strength * (0.7 + 0.3 * Math.sin(o.f * t + o.ph))));
      c.drawCircle(0, 0, 1, orb);
      c.restore();
    }
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      const tw = Math.sin(m.f * t + m.ph);
      if (tw <= 0) continue;
      mote.setAlphaf(env * tw);
      c.drawCircle(m.x + 6 * Math.sin(0.6 * t + m.ph), m.y + m.vy * t, m.r * (0.6 + 0.4 * tw), mote);
    }
  };
}

const BUTTERFLY_FORE = 'M2,-8 C20,-40 54,-38 49,-14 C46,-2 30,4 4,2 Z';
const BUTTERFLY_HIND = 'M3,2 C26,4 42,16 31,33 C22,43 8,31 2,12 Z';

/** Butterflies wander across: wings beat, then glide open, their shadow following on the screen below. */
function butterflies({ W, H, scale }: Ctx): Draw {
  const fore = svg(BUTTERFLY_FORE);
  const hind = svg(BUTTERFLY_HIND);
  const kinds = [
    { colors: ['#FFCF70', '#F57C00', '#B34700'], edge: '#2A1A12' }, // monarch
    { colors: ['#A8E8FF', '#2F8FEA', '#123E9C'], edge: '#0B1B3A' }, // morpho
    { colors: ['#FFF8C2', '#F7D739', '#C9A10C'], edge: '#3A2E0A' }, // swallowtail
  ].map((k) => ({ wing: Skia.Shader.MakeRadialGradient({ x: 0, y: 0 }, 56, k.colors.map((x) => Skia.Color(x)), [0, 0.55, 1], TileMode.Clamp), edge: stroke(3, k.edge) }));
  const items = Array.from({ length: Math.round(4 * scale) }, (_, i) => {
    const dir = i % 2 ? 1 : -1;
    return {
      x0: dir > 0 ? -40 : W + 40,
      y0: rand(0.45, 0.92) * H,
      vx: dir * rand(55, 85),
      vy: -rand(12, 36),
      delay: rand(0, 4),
      s: rand(0.44, 0.66),
      kind: i % 3,
      flapF: rand(8.5, 11),
      ph: rand(0, 6.283),
    };
  });
  const wing = fill();
  const shadow = fill('#000000');
  shadow.setMaskFilter(blur(4));
  const body = fill('#2B2118');
  const bodyRect = Skia.XYWHRect(-3, -20, 6, 38);
  const feelers = svg('M-1,-18 C-4,-28 -8,-32 -11,-34 M1,-18 C4,-28 8,-32 11,-34');
  const feeler = stroke(1.6, '#2B2118');

  return (c, t, env) => {
    'worklet';
    for (let i = 0; i < items.length; i++) {
      const b = items[i];
      const u = t - b.delay;
      if (u < 0) continue;
      const x = b.x0 + b.vx * u + 26 * Math.sin(0.9 * u + b.ph);
      const y = b.y0 + b.vy * u + 22 * Math.sin(1.6 * u + b.ph * 1.3);
      // Head points where it's going.
      const dx = b.vx + 23.4 * Math.cos(0.9 * u + b.ph);
      const dy = b.vy + 35.2 * Math.cos(1.6 * u + b.ph * 1.3);
      const heading = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      const beat = Math.abs(Math.cos(b.flapF * u));
      const glide = 0.5 + 0.5 * Math.sin(0.7 * u + b.ph);
      const wx = lerp(0.16 + 0.84 * beat, 0.95, glide * glide * 0.7);
      const kind = kinds[b.kind];
      for (let pass = 0; pass < 2; pass++) {
        c.save();
        c.translate(x + (pass === 0 ? 10 : 0), y + (pass === 0 ? 18 : 0));
        c.rotate(heading, 0, 0);
        c.scale(b.s, b.s);
        for (let side = -1; side <= 1; side += 2) {
          c.save();
          c.scale(side * wx, 1);
          if (pass === 0) {
            shadow.setAlphaf(env * 0.14);
            c.drawPath(fore, shadow);
            c.drawPath(hind, shadow);
          } else {
            wing.setShader(kind.wing);
            wing.setAlphaf(env * (0.75 + 0.25 * wx));
            c.drawPath(hind, wing);
            c.drawPath(fore, wing);
            kind.edge.setAlphaf(env);
            c.drawPath(hind, kind.edge);
            c.drawPath(fore, kind.edge);
          }
          c.restore();
        }
        if (pass === 1) {
          body.setAlphaf(env);
          c.drawOval(bodyRect, body);
          feeler.setAlphaf(env);
          c.drawPath(feelers, feeler);
        }
        c.restore();
      }
    }
  };
}

/* ───────────────────────── Halloween ───────────────────────── */

const BAT_WING = 'M0,0 C8,-10 22,-20 46,-22 C42,-14 40,-8 42,-2 C34,-6 28,-4 24,2 C20,-4 14,-4 10,2 C8,-2 4,-2 0,3 Z';
const BAT_EARS = 'M-4,-11 L-3,-18 L-0.5,-12 Z M4,-11 L3,-18 L0.5,-12 Z';

/** Bats flapping across the top half; on the dark theme they're backlit by a faint orange glow. */
function bats({ W, H, dark, top }: Ctx): Draw {
  const wingPath = svg(BAT_WING);
  const ears = svg(BAT_EARS);
  const bodyRect = Skia.XYWHRect(-5, -7, 10, 17);
  const items = Array.from({ length: 5 }, (_, i) => {
    const dir = i % 2 ? 1 : -1;
    const z = Math.random();
    return {
      dir,
      x0: dir > 0 ? -60 : W + 60,
      y0: rand(top + 50, H * 0.5),
      speed: lerp(80, 170, z),
      delay: 0.4 + i * 1.1 + rand(-0.3, 0.3),
      s: lerp(0.45, 1.05, z),
      flapF: rand(13, 17),
      ph: rand(0, 6.283),
    };
  }).sort((a, b) => a.s - b.s);
  const bat = fill(dark ? '#251B30' : '#1E1626');
  const rim = fill('#FF9A4A');
  rim.setMaskFilter(blur(2.5));

  return (c, t, env) => {
    'worklet';
    for (let i = 0; i < items.length; i++) {
      const b = items[i];
      const u = t - b.delay;
      if (u < 0) continue;
      const x = b.x0 + b.dir * b.speed * u;
      if (x < -80 || x > W + 80) continue;
      const y = b.y0 + 26 * Math.sin(1.4 * u + b.ph) - 8 * u;
      const flap = Math.cos(b.flapF * u);
      c.save();
      c.translate(x, y);
      c.rotate(5 * Math.sin(2 * u + b.ph) * b.dir, 0, 0);
      c.scale(b.s, b.s);
      for (let pass = dark ? 0 : 1; pass < 2; pass++) {
        const paint = pass === 0 ? rim : bat;
        paint.setAlphaf(env * (pass === 0 ? 0.7 : 0.95));
        for (let side = -1; side <= 1; side += 2) {
          c.save();
          c.scale(side, flap);
          c.drawPath(wingPath, paint);
          c.restore();
        }
        c.drawOval(bodyRect, paint);
        c.drawCircle(0, -9, 4.5, paint);
        c.drawPath(ears, paint);
      }
      c.restore();
    }
  };
}

/* ───────────────────────── fireworks ───────────────────────── */

const SHELL_COLORS = ['#FF4D6D', '#FFD166', '#4CC9F0', '#B388FF', '#7CFFB2', '#FF9F1C', '#FFFFFF'];
const GOLD = 1;

/**
 * Fireworks over a dusk sky that fades in behind the top of the screen: rockets climb on a sparkling trail,
 * burst with a flash into peonies, tilted rings and gold willows, and the sparks slow in the air, droop under
 * gravity, leave glowing trails and crackle out.
 */
function fireworks({ W, H, dark, scale }: Ctx): Draw {
  const sky = fill();
  sky.setShader(linear(0, 0, 0, H * 0.78, ['rgba(6,10,32,0.85)', 'rgba(14,18,48,0.55)', 'rgba(14,18,48,0)'], [0, 0.55, 1]));
  const skyRect = Skia.XYWHRect(0, 0, W, H * 0.78);
  const colors = SHELL_COLORS.map((h) => Skia.Color(h));
  const glows = SHELL_COLORS.map((h) => glowOf(h, 0.9));
  const shells = Array.from({ length: 12 }, (_, i) => {
    const type = i % 4 === 3 ? 2 : i % 4 === 1 ? 1 : 0; // 0 peony, 1 ring, 2 willow
    const xl = rand(0.15, 0.85) * W;
    const color = type === 2 ? GOLD : Math.floor(rand(0, SHELL_COLORS.length));
    const color2 = type === 2 ? GOLD : (color + 1 + Math.floor(rand(0, SHELL_COLORS.length - 1))) % SHELL_COLORS.length;
    const n = type === 2 ? 70 : 96;
    const S = rand(230, 320) * scale;
    const tilt = rand(0.45, 0.85);
    const sparks = Array.from({ length: n }, (_, j) => {
      const a = (j / n) * Math.PI * 2 + rand(-0.04, 0.04);
      let sp = S * rand(0.92, 1);
      if (type === 0) sp *= Math.sqrt(1 - rand(-1, 1) ** 2); // a sphere seen from the side
      if (type === 2) sp *= rand(0.6, 0.95);
      return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * (type === 1 ? tilt : 1), life: rand(1.5, 2.2) * (type === 2 ? 1.6 : 1), c: j % 3 === 0 ? color2 : color, seed: rand(0, 100) };
    });
    return {
      type,
      launch: 0.1 + i * 0.62 + rand(-0.15, 0.15),
      xl,
      bx: xl + rand(-30, 30),
      by: rand(0.1, 0.4) * H,
      rise: rand(0.9, 1.25),
      color,
      sparks,
      k: type === 2 ? 1.1 : 1.7,
      g: type === 2 ? 55 : 80,
      trail: type === 2 ? 0.55 : 0.22,
    };
  });
  const trail = stroke(2);
  if (dark) trail.setBlendMode(BlendMode.Plus);
  const glow = glowPaint(true);
  const core = fill('#FFFFFF');
  const rocket = fill('#FFD9A0');

  return (c, t, env) => {
    'worklet';
    sky.setAlphaf(env);
    c.drawRect(skyRect, sky);
    for (let i = 0; i < shells.length; i++) {
      const s = shells[i];
      const u = t - s.launch;
      if (u < 0) continue;
      if (u < s.rise) {
        // Climbing, slowing near the top, with a fading spark trail.
        for (let n = 0; n < 7; n++) {
          const q = Math.max(0, (u - n * 0.035) / s.rise);
          const e = 1 - (1 - q) * (1 - q);
          rocket.setAlphaf(env * (1 - n / 7));
          c.drawCircle(lerp(s.xl, s.bx, e) + 1.5 * Math.sin(q * 30), lerp(H + 10, s.by, e), 2.4 * (1 - n / 8), rocket);
        }
        continue;
      }
      const tau = u - s.rise;
      if (tau < 0.4) {
        c.save();
        c.translate(s.bx, s.by);
        c.scale(40 + 320 * tau, 40 + 320 * tau);
        glow.setShader(glows[s.color]);
        glow.setAlphaf(env * (1 - tau / 0.4) * 0.7);
        c.drawCircle(0, 0, 1, glow);
        c.restore();
      }
      const fall = s.g / s.k;
      for (let j = 0; j < s.sparks.length; j++) {
        const sp = s.sparks[j];
        if (tau > sp.life) continue;
        const left = 1 - tau / sp.life;
        let a = left * Math.sqrt(left);
        if (s.type === 2 || left < 0.4) a *= 0.55 + 0.45 * Math.sin(tau * 38 + sp.seed);
        if (a <= 0.01) continue;
        const t0 = Math.max(0, tau - s.trail);
        const x0 = s.bx + thrown(sp.vx, s.k, t0);
        const y0 = s.by + thrown(sp.vy, s.k, t0) + fallen(fall, s.k, t0);
        const x1 = s.bx + thrown(sp.vx, s.k, tau);
        const y1 = s.by + thrown(sp.vy, s.k, tau) + fallen(fall, s.k, tau);
        trail.setColor(colors[sp.c]);
        trail.setAlphaf(env * a * 0.85);
        trail.setStrokeWidth(s.type === 2 ? 1.6 : 2.4);
        c.drawLine(x0, y0, x1, y1, trail);
        c.save();
        c.translate(x1, y1);
        c.scale(9, 9);
        glow.setShader(glows[sp.c]);
        glow.setAlphaf(env * a * 0.9);
        c.drawCircle(0, 0, 1, glow);
        c.restore();
        core.setAlphaf(env * a);
        c.drawCircle(x1, y1, 1.6, core);
      }
    }
  };
}

/* ───────────────────────── Christmas lights ───────────────────────── */

const BULB = 'M-5,6 C-9,12 -9,20 -6,26 C-4,30 -1,33 0,34 C1,33 4,30 6,26 C9,20 9,12 5,6 Z';
const BULB_COLORS = ['#FF3B4E', '#FFC23D', '#2BD4A3', '#4D8DFF', '#FF7AC8'];

/**
 * A string of glass bulbs sagging between hooks along the top: they switch on left to right, then twinkle in
 * turns with a halo of light, swaying a little on the wire.
 */
function lights({ W, dark, top }: Ctx): Draw {
  const y0 = top + 2;
  const spans = W > 500 ? 4 : 3;
  const span = W / spans;
  const cy = y0 + 40; // control point: the wire sags 20 between hooks
  let d = `M0,${y0}`;
  const bulbs: { x: number; y: number; ci: number; tilt: number; ph: number }[] = [];
  for (let i = 0; i < spans; i++) {
    const a = i * span;
    const b = a + span;
    const cx = (a + b) / 2;
    d += ` Q${cx},${cy} ${b},${y0}`;
    for (const q of [0.14, 0.38, 0.62, 0.86]) {
      const x = (1 - q) ** 2 * a + 2 * (1 - q) * q * cx + q * q * b;
      const y = (1 - q) ** 2 * y0 + 2 * (1 - q) * q * cy + q * q * y0;
      const slope = Math.atan2(2 * (1 - q) * (cy - y0) + 2 * q * (y0 - cy), 2 * (1 - q) * (cx - a) + 2 * q * (b - cx));
      bulbs.push({ x, y, ci: bulbs.length % BULB_COLORS.length, tilt: ((slope * 180) / Math.PI) * 0.4 + rand(-10, 10), ph: rand(0, 6.283) });
    }
  }
  const wire = svg(d);
  const wirePaint = stroke(2.4, '#203A28');
  const wireShine = stroke(0.8, '#5E8A6A');
  const bulbPath = svg(BULB);
  const glassShader = (colors: string[], pos: number[] | null) => Skia.Shader.MakeRadialGradient({ x: -2, y: 16 }, 17, colors.map((x) => Skia.Color(x)), pos, TileMode.Clamp);
  const lit = BULB_COLORS.map((h) => glassShader([mix(h, '#FFFFFF', 0.7), h, mix(h, '#000000', 0.2)], [0, 0.5, 1]));
  const unlit = BULB_COLORS.map((h) => glassShader([mix(h, '#000000', 0.2), mix(h, '#000000', 0.55)], null));
  const halos = BULB_COLORS.map((h) => glowOf(h, dark ? 0.8 : 0.6));
  const glass = fill();
  const halo = glowPaint(dark);
  const socket = fill('#2E4A36');
  const socketRect = Skia.XYWHRect(-3.5, -1, 7, 8);
  const shine = fill('#FFFFFF');
  shine.setMaskFilter(blur(0.6));
  const shineRect = Skia.XYWHRect(-4, 10, 2.6, 9);

  return (c, t, env) => {
    'worklet';
    const level: number[] = [];
    for (let i = 0; i < bulbs.length; i++) {
      const on = clamp01((t - 0.2 - i * 0.06) / 0.25);
      const tw = 0.5 + 0.5 * Math.sin(t * 2.6 + (i % 3) * 2.094);
      level.push(on * (0.4 + 0.6 * tw * Math.sqrt(tw)));
    }
    for (let i = 0; i < bulbs.length; i++) {
      const b = bulbs[i];
      c.save();
      c.translate(b.x, b.y + 20);
      c.scale(38, 38);
      halo.setShader(halos[b.ci]);
      halo.setAlphaf(env * level[i]);
      c.drawCircle(0, 0, 1, halo);
      c.restore();
    }
    wirePaint.setAlphaf(env);
    c.drawPath(wire, wirePaint);
    wireShine.setAlphaf(env * 0.7);
    c.drawPath(wire, wireShine);
    for (let i = 0; i < bulbs.length; i++) {
      const b = bulbs[i];
      c.save();
      c.translate(b.x, b.y);
      c.rotate(b.tilt + 3 * Math.sin(t * 1.3 + b.ph), 0, 0);
      c.scale(1.15, 1.15);
      socket.setAlphaf(env);
      c.drawRect(socketRect, socket);
      glass.setShader(unlit[b.ci]);
      glass.setAlphaf(env);
      c.drawPath(bulbPath, glass);
      glass.setShader(lit[b.ci]);
      glass.setAlphaf(env * level[i]);
      c.drawPath(bulbPath, glass);
      shine.setAlphaf(env * 0.75);
      c.drawOval(shineRect, shine);
      c.restore();
    }
  };
}

/* ───────────────────────── Ramadan and Eid ───────────────────────── */

/** A glowing crescent that rises gently into the top corner. */
function moon({ W, dark, top }: Ctx): Draw {
  const path = svg(CRESCENT);
  const body = fill();
  body.setShader(linear(-40, -40, 20, 40, ['#FFF3C4', '#F5C84A', '#D99A1E']));
  const halo = glowPaint(dark);
  halo.setShader(disc(['rgba(255,236,180,0.6)', 'rgba(255,226,150,0.2)', 'rgba(255,226,150,0)'], [0, 0.4, 1]));
  const x = W * 0.8;
  const y = top + 70;
  return (c, t, env) => {
    'worklet';
    const k = backOut(clamp01(t / 1.1));
    c.save();
    c.translate(x, y + 30 * (1 - k) + 3 * Math.sin(t * 0.9));
    c.save();
    c.scale(95 * k, 95 * k);
    halo.setAlphaf(env * (0.85 + 0.15 * Math.sin(t * 1.7)));
    c.drawCircle(0, 0, 1, halo);
    c.restore();
    c.rotate(-25, 0, 0);
    c.scale(0.72 * k, 0.72 * k);
    body.setAlphaf(env);
    c.drawPath(path, body);
    c.restore();
  };
}

const LANTERN_CAP = 'M-11,16 C-10,9 -5,6 0,6 C5,6 10,9 11,16 Z';
const LANTERN_GLASS = 'M-14,20 L14,20 L19,40 L14,60 L-14,60 L-19,40 Z';
const LANTERN_FRAME = 'M-14,20 L-19,40 L-14,60 M14,20 L19,40 L14,60 M-5,20 L-6.5,40 L-5,60 M5,20 L6.5,40 L5,60 M-19,40 L19,40';
const LANTERN_BASE = 'M-10,64 L10,64 L6,71 L-6,71 Z';

/**
 * Brass lanterns lower on chains from the top of the screen, settle with a little bounce and keep swaying;
 * the candle inside flickers and lights the glass and the air around it.
 */
function lanterns({ W, dark, scale }: Ctx): Draw {
  const cap = svg(LANTERN_CAP);
  const glassPath = svg(LANTERN_GLASS);
  const frame = svg(LANTERN_FRAME);
  const base = svg(LANTERN_BASE);
  const band1 = Skia.XYWHRect(-14, 16, 28, 4);
  const band2 = Skia.XYWHRect(-14, 60, 28, 4);
  const metal = fill();
  metal.setShader(linear(-19, 0, 19, 0, ['#7A4E0E', '#C8932E', '#FFF0B8', '#F5D27A', '#8A5A12'], [0, 0.3, 0.48, 0.65, 1]));
  const glass = fill();
  glass.setShader(Skia.Shader.MakeRadialGradient({ x: 0, y: 42 }, 24, ['#FFF8D6', '#FFC64D', '#E07B1A'].map((x) => Skia.Color(x)), [0, 0.5, 1], TileMode.Clamp));
  const ribs = stroke(1.4, '#7A5214');
  const ring = stroke(1.6, '#D9AE52');
  const chain = stroke(1.1, '#C9A24A');
  const halo = glowPaint(dark);
  halo.setShader(disc(['rgba(255,199,90,0.55)', 'rgba(255,170,60,0.18)', 'rgba(255,170,60,0)'], [0, 0.4, 1]));
  const n = W > 500 ? 5 : 4;
  const items = Array.from({ length: n }, (_, i) => ({
    x: ((i + 0.5) / n) * W + rand(-14, 14),
    len: rand(36, 150),
    s: rand(0.85, 1.3) * Math.min(1.2, scale),
    delay: 0.15 + i * 0.22 + rand(0, 0.2),
    amp: rand(4, 8),
    w: rand(1.5, 2.3),
    ph: rand(0, 6.283),
  }));

  return (c, t, env) => {
    'worklet';
    for (let i = 0; i < items.length; i++) {
      const l = items[i];
      const u = t - l.delay;
      if (u < 0) continue;
      const drop = backOut(clamp01(u / 1.3));
      const len = l.len * drop - 80 * (1 - drop);
      const flicker = 0.85 + 0.1 * Math.sin(13 * u + l.ph) + 0.05 * Math.sin(29 * u + 2 * l.ph);
      c.save();
      c.translate(l.x, 0);
      c.rotate(l.amp * Math.sin(l.w * u + l.ph), 0, 0);
      chain.setAlphaf(env);
      c.drawLine(0, 0, 0, Math.max(0, len), chain);
      c.translate(0, len);
      c.scale(l.s, l.s);
      c.save();
      c.translate(0, 40);
      c.scale(80, 80);
      halo.setAlphaf(env * flicker);
      c.drawCircle(0, 0, 1, halo);
      c.restore();
      ring.setAlphaf(env);
      c.drawCircle(0, 3, 3, ring);
      metal.setAlphaf(env);
      c.drawPath(cap, metal);
      c.drawRect(band1, metal);
      glass.setAlphaf(env * flicker);
      c.drawPath(glassPath, glass);
      ribs.setAlphaf(env);
      c.drawPath(frame, ribs);
      c.drawRect(band2, metal);
      c.drawPath(base, metal);
      c.drawCircle(0, 74, 2.2, metal);
      c.restore();
    }
  };
}

/** Golden four-point stars twinkling in and out across the screen. */
function stars({ W, H, dark, top, scale }: Ctx): Draw {
  const path = svg(STAR4);
  const body = fill();
  body.setShader(disc(['#FFFFFF', '#FFE08A', dark ? '#E8A92B' : '#C98A12'], [0, 0.35, 1]));
  const halo = glowPaint(dark);
  halo.setShader(glowOf(dark ? '#FFD36B' : '#E9A825', 0.7));
  const items = Array.from({ length: Math.round(24 * scale) }, () => ({
    x: rand(0, W),
    y: rand(top + 20, H * 0.75),
    size: rand(6, 15),
    period: rand(1.4, 2.6),
    ph: rand(0, 1),
    drift: rand(3, 10),
    rot: rand(0, 45),
  }));
  return (c, t, env) => {
    'worklet';
    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      const tw = Math.sin(Math.PI * 2 * (t / s.period + s.ph));
      if (tw <= 0) continue;
      const k = tw * tw;
      c.save();
      c.translate(s.x, s.y + s.drift * t);
      c.save();
      c.scale(s.size * 2.4 * k, s.size * 2.4 * k);
      halo.setAlphaf(env * k * 0.7);
      c.drawCircle(0, 0, 1, halo);
      c.restore();
      c.rotate(s.rot + 25 * t, 0, 0);
      c.scale((s.size / 50) * k, (s.size / 50) * k);
      body.setAlphaf(env * Math.min(1, k * 1.3));
      c.drawPath(path, body);
      c.restore();
    }
  };
}

/**
 * Metallic confetti: two bursts fired up from the bottom corners, then a light shower from the top. Each piece
 * slows in the air and flutters down, flipping (the back is darker) and catching the light as it turns.
 */
function confetti({ W, H, scale }: Ctx): Draw {
  const palettes = [
    ['#FFF1B5', '#E6B34A', '#A8741A'],
    ['#9FF0E2', '#18A595', '#0B6E64'],
    ['#FFFFFF', '#DCE3EA', '#9AA6B2'],
    ['#FFC2D1', '#F06292', '#B0305A'],
    ['#D8C2FF', '#7B4BE0', '#4A238F'],
  ];
  const fronts = palettes.map((p) => linear(-6, -9, 6, 9, p));
  const backs = palettes.map((p) => linear(-6, -9, 6, 9, p.map((x) => mix(x, '#000000', 0.35))));
  const burst = Math.round(110 * scale);
  const items = Array.from({ length: burst + Math.round(40 * scale) }, (_, i) => {
    const shower = i >= burst;
    const side = i % 2 ? 1 : -1;
    const z = rand(0.7, 1.25);
    const w = rand(5, 8) * z;
    const h = (Math.random() < 0.3 ? w / z : rand(10, 15)) * z;
    return {
      fire: shower ? rand(1.4, 4.5) : 0.1 + (i % 2) * 0.2 + rand(0, 0.2),
      ox: shower ? rand(0, W) : side < 0 ? -10 : W + 10,
      oy: shower ? -20 : H * 0.8,
      vx: shower ? rand(-30, 30) : -side * rand(120, 520) * scale,
      vy: shower ? 0 : -rand(650, 1050) * (H / 850),
      k: rand(2, 2.8),
      vt: rand(55, 95),
      sway: rand(6, 18),
      flipF: rand(5, 11),
      spin: rand(-300, 300),
      rot0: rand(0, 360),
      ph: rand(0, 6.283),
      ci: Math.floor(rand(0, palettes.length)),
      rect: Skia.XYWHRect(-w / 2, -h / 2, w, h),
    };
  });
  const paint = fill();
  const glint = fill('#FFFFFF');

  return (c, t, env) => {
    'worklet';
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const u = t - p.fire;
      if (u < 0) continue;
      const y = p.oy + thrown(p.vy, p.k, u) + fallen(p.vt, p.k, u);
      if (y > H + 30) continue;
      const x = p.ox + thrown(p.vx, p.k, u) + p.sway * Math.sin(2.2 * u + p.ph) * clamp01(u);
      const flip = Math.cos(p.flipF * u + p.ph);
      c.save();
      c.translate(x, y);
      c.rotate(p.rot0 + p.spin * u, 0, 0);
      c.scale(1, flip >= 0 ? Math.max(0.08, flip) : Math.min(-0.08, flip));
      paint.setShader(flip >= 0 ? fronts[p.ci] : backs[p.ci]);
      paint.setAlphaf(env);
      c.drawRect(p.rect, paint);
      if (flip > 0.9) {
        glint.setAlphaf(env * ((flip - 0.9) / 0.1) * 0.7);
        c.drawRect(p.rect, glint);
      }
      c.restore();
    }
  };
}

const BUILD: Record<Layer, (ctx: Ctx) => Draw> = {
  snow,
  leaves: leaves(AUTUMN),
  leavesEarly: leaves(EARLY),
  leavesHalloween: leaves(HALLOWEEN),
  bats,
  petals,
  hearts,
  clover,
  sunlight,
  butterflies,
  fireworks,
  lights,
  moon,
  lanterns,
  stars,
  confetti,
};
