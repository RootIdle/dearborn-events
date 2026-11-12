import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import type { Attendee } from '@/lib/api';

// The v2 poster colors (constants/theme.ts); initials are ink on them.
const PALETTE = ['#FF8A3D', '#2EC4B6', '#B8A4FF', '#7BD389', '#FFC145', '#FF7AB6', '#8CC8FF'];

/** Stable color per name so the same person always gets the same avatar. */
function colorFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function Avatar({ person, size = 36, ring }: { person: Pick<Attendee, 'name' | 'avatar_url'>; size?: number; ring?: string }) {
  // A circle that crops the photo to fit (never stretched or cut by the frame), or the initial, centered.
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colorFor(person.name) }, ring ? { borderWidth: 2, borderColor: ring } : null]}>
      {person.avatar_url ? (
        <Image source={person.avatar_url} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" />
      ) : (
        <Text style={{ color: '#0B1020', fontSize: size * 0.42, fontWeight: 700, includeFontPadding: false, textAlign: 'center' }} maxFontSizeMultiplier={1}>
          {person.name.replace(/^@/, '').charAt(0).toUpperCase()}
        </Text>
      )}
    </View>
  );
}

/** Overlapping avatars ("facepile"). */
export function AvatarStack({ people, max = 5, size = 34 }: { people: Attendee[]; max?: number; size?: number }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {people.slice(0, max).map((p, i) => (
        <View key={`${p.name}-${i}`} style={{ marginStart: i === 0 ? 0 : -size * 0.3, zIndex: max - i }}>
          <Avatar person={p} size={size} ring={theme.background} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  initials: { alignItems: 'center', justifyContent: 'center' },
});
