import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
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
  const style = [{ width: size, height: size, borderRadius: size / 2 }, ring ? { borderWidth: 2, borderColor: ring } : null];
  return person.avatar_url ? (
    <Image source={person.avatar_url} style={style} contentFit="cover" />
  ) : (
    <View style={[style, styles.initials, { backgroundColor: colorFor(person.name) }]}>
      <ThemedText style={{ color: '#0B1020', fontSize: size * 0.42, lineHeight: size * 0.52, fontWeight: 700 }}>
        {person.name.charAt(0).toUpperCase()}
      </ThemedText>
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
