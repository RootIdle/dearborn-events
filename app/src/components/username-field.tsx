import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { checkUsername, cleanUsername, USERNAME_MAX, usernameMessage, usernameShapeProblem } from '@/lib/username';

/** True when `value` can be saved: right shape, and the server has said it's free (or it's what they already have). */
export function useUsernameCheck(value: string, current: string | null | undefined) {
  const [result, setResult] = useState<{ name: string; problem: string | null } | null>(null);
  const unchanged = !!current && value === current;
  const shape = value ? usernameShapeProblem(value) : null;
  const needsCheck = !!value && !shape && !unchanged;

  useEffect(() => {
    if (!needsCheck) return;
    let live = true;
    const timer = setTimeout(() => {
      // If the check itself fails, let them try; saving runs every rule again.
      checkUsername(value)
        .then((problem) => live && setResult({ name: value, problem }))
        .catch(() => live && setResult({ name: value, problem: null }));
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [value, needsCheck]);

  const known = result?.name === value ? result : null;
  const problem = shape ?? known?.problem ?? null;
  return {
    problem,
    checking: needsCheck && !known,
    ok: !!value && !problem && (unchanged || !!known),
    unchanged,
  };
}

/** The @username box: lowercase as you type, with a live answer underneath. */
export function UsernameField({
  value,
  onChange,
  check,
  autoFocus,
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  check: ReturnType<typeof useUsernameCheck>;
  autoFocus?: boolean;
  onSubmit?: () => void;
}) {
  const theme = useTheme();
  const { problem, checking, ok, unchanged } = check;
  return (
    <View style={{ gap: 6 }}>
      <View style={[styles.box, { backgroundColor: theme.surface, borderColor: problem ? theme.danger : theme.border }]}>
        <ThemedText style={[styles.at, { color: theme.textSecondary }]}>@</ThemedText>
        <TextInput
          value={value}
          onChangeText={(v) => onChange(cleanUsername(v))}
          placeholder={t('username.placeholder')}
          placeholderTextColor={theme.textTertiary}
          accessibilityLabel={t('username.label')}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          textContentType="nickname"
          keyboardType="ascii-capable"
          maxLength={USERNAME_MAX}
          autoFocus={autoFocus}
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          style={[styles.input, { color: theme.text }]}
        />
        {checking ? <ActivityIndicator size="small" /> : ok && !unchanged ? <SymbolView name="checkmark.circle.fill" tintColor={theme.success} size={20} /> : null}
      </View>
      <ThemedText style={[styles.hint, problem ? { color: theme.danger } : null]} themeColor="textSecondary">
        {problem ? usernameMessage(problem) : ok && !unchanged ? t('username.available') : t('username.rules')}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  // Always left to right: usernames are Latin letters, even in Arabic.
  box: { flexDirection: 'row', direction: 'ltr', alignItems: 'center', gap: 2, borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: Spacing.three },
  at: { fontSize: 17, lineHeight: 24, fontWeight: 600 },
  input: { flex: 1, paddingVertical: 14, fontSize: 17, letterSpacing: 0, textAlign: 'left', writingDirection: 'ltr' },
  hint: { fontSize: 13, lineHeight: 18 },
});
