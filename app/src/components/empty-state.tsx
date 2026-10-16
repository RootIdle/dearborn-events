import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon: SFSymbol;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.wrap}>
      <View style={[styles.iconCircle, { backgroundColor: theme.tintSoft }]}>
        <SymbolView name={icon} tintColor={theme.tint} size={34} />
      </View>
      <ThemedText style={styles.title}>{title}</ThemedText>
      <ThemedText style={styles.message} themeColor="textSecondary">
        {message}
      </ThemedText>
      {actionLabel && onAction ? <PrimaryButton label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

export function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: theme.tint, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}>
      <ThemedText style={[styles.buttonText, { color: theme.onTint }]}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: Spacing.four, paddingVertical: Spacing.five, gap: Spacing.two },
  iconCircle: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two },
  title: { fontSize: 22, lineHeight: 28, fontWeight: 800, letterSpacing: -0.3, textAlign: 'center' },
  message: { fontSize: 15, lineHeight: 21, textAlign: 'center', maxWidth: 300 },
  button: { marginTop: Spacing.three, paddingVertical: 14, paddingHorizontal: Spacing.five, borderRadius: Radius.pill, alignSelf: 'stretch', alignItems: 'center' },
  buttonText: { fontSize: 16, fontWeight: 700 },
});
