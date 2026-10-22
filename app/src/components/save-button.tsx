import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet } from 'react-native';

import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { useSaved } from '@/lib/saved';

/**
 * Bookmark toggle (Interested). Shows a check when the user is Going. (The heart is for likes.)
 * `overlay` sits on top of artwork; `plain` sits on a regular surface.
 */
export function SaveButton({
  eventId,
  variant = 'overlay',
  size = 34,
}: {
  eventId: string;
  variant?: 'overlay' | 'plain';
  size?: number;
}) {
  const theme = useTheme();
  const { statuses, toggle } = useSaved();
  const status = statuses.get(eventId);

  return (
    <Pressable
      onPress={() => toggle(eventId)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={status ? t('a11y.unsave') : t('a11y.save')}
      style={({ pressed }) => [
        styles.btn,
        { width: size, height: size, borderRadius: size / 2, transform: [{ scale: pressed ? 0.9 : 1 }] },
        status === 'going'
          ? { backgroundColor: theme.tint }
          : variant === 'overlay'
            ? { backgroundColor: 'rgba(255,255,255,0.92)' }
            : { backgroundColor: theme.backgroundElement },
      ]}>
      <SymbolView
        name={status === 'going' ? 'checkmark' : status ? 'bookmark.fill' : 'bookmark'}
        tintColor={status === 'going' ? theme.onTint : status ? theme.tint : variant === 'overlay' ? Brand.ink : theme.text}
        size={size * 0.5}
        weight={status === 'going' ? 'bold' : undefined}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { alignItems: 'center', justifyContent: 'center' },
});
