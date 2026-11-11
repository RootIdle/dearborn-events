/**
 * Season and holiday motifs, rebuilt from the design boards (Main.dc.html, HolidayBanner.dc.html).
 * Decorative only: hidden from screen readers, mirrored in Arabic (side-anchored art flips, per the spec).
 */
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { tokens } from '@/shared/tokens';

/** Banner fill and text color. Most use the accent with ink; a few holidays have a darker card with white text. */
export function bannerColors(key: string, accent: string): { bg: string; fg: string } {
  switch (key) {
    case 'christmas':
      return { bg: '#1E5E3C', fg: '#FFFFFF' };
    case 'nye':
      return { bg: '#0B1020', fg: '#FFFFFF' };
    case 'ramadan':
      return { bg: '#1F2A5C', fg: '#FFFFFF' };
    default:
      return { bg: accent, fg: tokens.inkOnAccent };
  }
}

const ink = tokens.inkOnAccent;

function Motif({ art }: { art: string }) {
  switch (art) {
    case 'spring':
      return (
        <Svg width={170} height={128} viewBox="0 0 170 128" fill="none">
          <G fill="#FF9CC8">
            {[0, 72, 144, 216, 288].map((r) => (
              <Ellipse key={r} cx={120} cy={40} rx={9} ry={16} transform={`rotate(${r} 120 56)`} />
            ))}
          </G>
          <Circle cx={120} cy={56} r={7} fill="#FFC145" />
          <G fill="#FFFFFF" fillOpacity={0.85}>
            <Ellipse cx={60} cy={100} rx={5} ry={9} transform="rotate(30 60 100)" />
            <Ellipse cx={156} cy={108} rx={5} ry={9} transform="rotate(-40 156 108)" />
            <Ellipse cx={80} cy={22} rx={4} ry={7} transform="rotate(60 80 22)" />
          </G>
          <Path d="M40 128 C 60 100, 70 90, 100 92" stroke={ink} strokeOpacity={0.35} strokeWidth={2} />
        </Svg>
      );
    case 'summer':
      return (
        <Svg width={170} height={128} viewBox="0 0 170 128" fill="none">
          <Circle cx={120} cy={64} r={30} fill="#FF5A3C" />
          <G stroke={ink} strokeOpacity={0.55} strokeWidth={3} strokeLinecap="round">
            <Path d="M120 14v12M120 102v12M70 64h12M158 64h12M85 29l8 8M147 91l8 8M155 29l-8 8M93 91l-8 8" />
          </G>
        </Svg>
      );
    case 'fall':
      return (
        <Svg width={170} height={128} viewBox="0 0 170 128" fill="none">
          <Path d="M118 20 C 150 30, 152 70, 118 96 C 86 70, 88 30, 118 20 Z" fill="#C8553D" />
          <Path d="M118 22 V 112" stroke={ink} strokeOpacity={0.5} strokeWidth={2} />
          <Path d="M60 60 C 78 62, 82 82, 64 96 C 48 84, 46 66, 60 60 Z" fill="#FFC145" transform="rotate(-25 64 78)" />
          <Path d="M156 92 C 168 96, 168 112, 154 120 C 144 110, 146 96, 156 92 Z" fill={ink} fillOpacity={0.75} />
        </Svg>
      );
    case 'winter':
      return (
        <Svg width={170} height={128} viewBox="0 0 170 128" fill="none">
          <G stroke={ink} strokeOpacity={0.7} strokeWidth={2.5} strokeLinecap="round">
            <Path d="M120 30v68M90 47l60 34M150 47l-60 34M112 34l8 8 8-8M112 94l8-8 8 8" />
          </G>
          <G stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round">
            <Path d="M58 92v20M49 97l18 10M67 97l-18 10" />
            <Path d="M160 16v14M153 20l14 7M167 20l-14 7" />
          </G>
        </Svg>
      );
    case 'halloween':
      return (
        <Svg width={160} height={136} viewBox="0 0 160 136" fill="none">
          <Ellipse cx={96} cy={84} rx={40} ry={34} fill={ink} />
          <Path d="M96 50v-14c6 0 10-4 12-8" stroke="#2E8B57" strokeWidth={5} strokeLinecap="round" />
          <Path d="M80 78l8-8 8 8zM104 78l8-8 8 8z" fill="#FFC145" />
          <Path d="M78 96c10 8 26 8 36 0l-6 2-6-4-6 4-6-4-6 4z" fill="#FFC145" />
          <Path d="M128 22c4 4 10 4 14 0-2 6-2 10 0 14-4-4-10-4-14 0 2-4 2-10 0-14z" fill={ink} />
        </Svg>
      );
    case 'thanksgiving':
      return (
        <Svg width={160} height={136} viewBox="0 0 160 136" fill="none">
          <G stroke="#8A3508" strokeWidth={3} strokeLinecap="round">
            <Path d="M110 130V40M130 130V54M90 130V58" />
          </G>
          <G fill="#C8553D">
            <Ellipse cx={110} cy={40} rx={6} ry={14} />
            <Ellipse cx={130} cy={54} rx={6} ry={14} />
            <Ellipse cx={90} cy={58} rx={6} ry={14} />
          </G>
          <Path d="M40 112h70a35 35 0 0 1-70 0z" fill={ink} fillOpacity={0.85} transform="translate(-10 -10)" />
        </Svg>
      );
    case 'christmas':
      return (
        <Svg width={160} height={136} viewBox="0 0 160 136" fill="none">
          <Path d="M108 22l34 60h-14l20 34H68l20-34H74z" fill="#7BD389" />
          <Rect x={102} y={116} width={12} height={16} fill="#8A3508" />
          <Path d="M108 8l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#FFC145" />
          <G fill="#FF5A3C">
            <Circle cx={98} cy={70} r={4} />
            <Circle cx={120} cy={92} r={4} />
            <Circle cx={94} cy={104} r={4} />
          </G>
          <G fill="#FFFFFF" fillOpacity={0.8}>
            <Circle cx={40} cy={30} r={2.5} />
            <Circle cx={60} cy={90} r={2} />
            <Circle cx={150} cy={20} r={2} />
          </G>
        </Svg>
      );
    case 'nye':
      return (
        <Svg width={160} height={136} viewBox="0 0 160 136" fill="none">
          <G stroke="#FFC145" strokeWidth={2.5} strokeLinecap="round">
            <Path d="M110 50v-26M110 50l18-18M110 50h26M110 50l18 18M110 50v26M110 50l-18 18M110 50H84M110 50L92 32" />
          </G>
          <G stroke="#B8A4FF" strokeWidth={2} strokeLinecap="round">
            <Path d="M60 100v-14M60 100l10-10M60 100h14M60 100l10 10M60 100v14M60 100l-10 10M60 100H46M60 100L50 90" />
          </G>
          <Circle cx={140} cy={110} r={3} fill="#FF7AB6" />
        </Svg>
      );
    case 'ramadan':
      return (
        <Svg width={160} height={136} viewBox="0 0 160 136" fill="none">
          <Path d="M120 20a34 34 0 1 0 22 60 28 28 0 1 1-22-60z" fill="#FFC145" />
          <Path d="M78 10v18" stroke="#FFC145" strokeWidth={2} />
          <Path d="M70 28h16l4 10v26l-6 8H72l-6-8V38z" fill="#FF8A3D" />
          <Path d="M72 40h12v22H72z" fill="#FFC145" fillOpacity={0.8} />
          <G fill="#FFFFFF">
            <Circle cx={40} cy={30} r={2} />
            <Circle cx={150} cy={110} r={2.5} />
            <Circle cx={104} cy={118} r={2} />
          </G>
        </Svg>
      );
    case 'eid':
      return (
        <Svg width={160} height={136} viewBox="0 0 160 136" fill="none">
          <Path d="M118 24a40 40 0 1 0 26 70 32 32 0 1 1-26-70z" fill={ink} />
          <G fill="#FFFFFF">
            <Path d="M140 40l3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z" />
            <Path d="M70 30l2 4 4 1-3 3 1 4-4-2-4 2 1-4-3-3 4-1z" />
            <Path d="M60 100l2 4 4 1-3 3 1 4-4-2-4 2 1-4-3-3 4-1z" />
          </G>
        </Svg>
      );
    case 'july4':
      return (
        <Svg width={160} height={136} viewBox="0 0 160 136" fill="none">
          <G stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round">
            <Path d="M112 54v-24M112 54l17-17M112 54h24M112 54l17 17M112 54v24M112 54l-17 17M112 54H88M112 54L95 37" />
          </G>
          <G stroke="#FF5A3C" strokeWidth={2} strokeLinecap="round">
            <Path d="M64 104v-12M64 104l9-9M64 104h12M64 104l9 9M64 104v12M64 104l-9 9M64 104H52M64 104l-9-9" />
          </G>
          <Path d="M140 104l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#FFFFFF" />
        </Svg>
      );
    case 'heritage':
      return (
        <Svg width={160} height={136} viewBox="0 0 160 136" fill="none">
          <G transform="translate(112 68)">
            <Rect x={-30} y={-30} width={60} height={60} fill={ink} />
            <Rect x={-30} y={-30} width={60} height={60} fill={ink} transform="rotate(45)" />
            <Rect x={-16} y={-16} width={32} height={32} fill="#FFC145" />
            <Rect x={-16} y={-16} width={32} height={32} fill="#FFC145" transform="rotate(45)" />
            <Circle r={8} fill={ink} />
          </G>
        </Svg>
      );
    default:
      return null;
  }
}

/** The motif for a season or holiday theme key, pinned to the end side of its banner. */
export function SeasonArt({ art, rtl }: { art: string; rtl: boolean }) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, bottom: 0, end: 0, justifyContent: 'center', transform: rtl ? [{ scaleX: -1 }] : undefined }}>
      <Motif art={art} />
    </View>
  );
}
