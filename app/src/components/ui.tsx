/**
 * The v2 building blocks (docs/v2-spec/docs/04-design-system.md): buttons, chips, pills, section headers,
 * skeletons, rank badges and avatar stacks. Colors only from the palette; 44 pt minimum targets; every
 * icon-only control has a label.
 */
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/themed-text';
import { MinTarget, Radius, Spacing, Swatch } from '@/constants/theme';
import { t } from '@/i18n';
import { useTheme } from '@/lib/theme';

type ButtonVariant = 'primary' | 'secondary' | 'inverse' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: SFSymbol;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const p = useTheme();
  const look = {
    primary: { bg: p.accent, fg: p.onAccent, border: p.accent },
    secondary: { bg: 'transparent', fg: p.text, border: p.line2 },
    inverse: { bg: p.activeBg, fg: p.activeText, border: p.activeBg },
    ghost: { bg: p.chip, fg: p.text, border: p.chip },
    danger: { bg: 'transparent', fg: p.danger, border: p.line2 },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: look.bg, borderColor: look.border, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={look.fg} />
      ) : (
        <>
          {icon ? <SymbolView name={icon} tintColor={look.fg} size={17} /> : null}
          <Text variant="button" style={{ color: look.fg }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** A round, 44 pt icon button. `label` is read by screen readers (and required). */
export function IconButton({
  icon,
  label,
  onPress,
  tone = 'card',
  badge,
  size = 44,
  iconSize = 19,
}: {
  icon: SFSymbol;
  label: string;
  onPress?: () => void;
  tone?: 'card' | 'overlay' | 'plain';
  badge?: boolean;
  size?: number;
  iconSize?: number;
}) {
  const p = useTheme();
  const bg = tone === 'card' ? p.card : tone === 'overlay' ? 'rgba(11,16,32,0.55)' : 'transparent';
  const fg = tone === 'overlay' ? '#FFFFFF' : p.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={Math.max(0, (MinTarget - size) / 2)}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg, opacity: pressed ? 0.7 : 1 },
        tone === 'card' && { borderWidth: 1, borderColor: p.line },
      ]}>
      <SymbolView name={icon} tintColor={fg} size={iconSize} />
      {badge ? <View style={[styles.badge, { borderColor: bg === 'transparent' ? p.bg : bg }]} /> : null}
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, icon, tab = false }: { label: string; selected?: boolean; onPress?: () => void; icon?: SFSymbol; tab?: boolean }) {
  const p = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={tab ? 'tab' : 'button'}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        styles.chip,
        selected ? { backgroundColor: p.activeBg, borderColor: p.activeBg } : { backgroundColor: p.card, borderColor: p.line },
        pressed && { opacity: 0.8 },
      ]}>
      {icon ? <SymbolView name={icon} tintColor={selected ? p.activeText : p.soft} size={14} /> : null}
      <Text variant="smallStrong" style={{ color: selected ? p.activeText : p.soft }} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </Pressable>
  );
}

export type PillKind = 'tba' | 'live' | 'changed' | 'cancelled' | 'ended' | 'soldOut' | 'new' | 'en' | 'accent';

export function Pill({ kind, label }: { kind: PillKind; label?: string }) {
  const p = useTheme();
  const text =
    label ??
    {
      tba: t('pills.dateTba'),
      live: t('pills.live'),
      changed: t('pills.changed'),
      cancelled: t('pills.cancelled'),
      ended: t('pills.ended'),
      soldOut: t('pills.soldOut'),
      new: t('pills.new'),
      en: t('pills.en'),
      accent: '',
    }[kind];
  const look = {
    tba: { bg: p.chip, fg: p.soft },
    live: { bg: p.live, fg: '#FFFFFF' },
    changed: { bg: p.accent, fg: p.onAccent },
    cancelled: { bg: p.danger, fg: p.dark ? p.ink : '#FFFFFF' },
    ended: { bg: p.chip, fg: p.muted },
    soldOut: { bg: p.chip, fg: p.soft },
    new: { bg: p.teal, fg: p.dark ? p.ink : '#FFFFFF' },
    en: { bg: p.chip, fg: p.muted },
    accent: { bg: p.accent, fg: p.onAccent },
  }[kind];
  return (
    <View style={[styles.pill, { backgroundColor: look.bg }]}>
      {kind === 'live' ? <View style={styles.liveDot} /> : null}
      <Text variant="eyebrow" style={{ color: look.fg, letterSpacing: 0.6 }} maxFontSizeMultiplier={1.3}>
        {text}
      </Text>
    </View>
  );
}

export function SectionHeader({ title, action, onAction, live }: { title: string; action?: string; onAction?: () => void; live?: boolean }) {
  const p = useTheme();
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 }}>
        {live ? <View style={[styles.sectionDot, { backgroundColor: p.teal }]} /> : null}
        <Text variant="section" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={12} style={{ minHeight: 32, justifyContent: 'center' }}>
          <Text variant="smallStrong" color="accentText">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A surface block: card fill and a hairline border (borders separate before shadows). */
export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const p = useTheme();
  return <View style={[{ backgroundColor: p.card, borderColor: p.line, borderWidth: 1, borderRadius: Radius.card }, padded && { padding: 20 }, style]}>{children}</View>;
}

/** Loading placeholder: a soft pulse, or a still block when Reduce Motion is on. */
export function Skeleton({ width, height, radius = Radius.md, style }: { width?: number | `${number}%`; height: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const p = useTheme();
  const reduce = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (!reduce) o.value = withRepeat(withTiming(0.5, { duration: 800 }), -1, true);
  }, [reduce, o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View accessibilityElementsHidden style={[{ width: width ?? '100%', height, borderRadius: radius, backgroundColor: p.chip }, anim, style]} />;
}

export function RankBadge({ rank, label }: { rank: number; label?: string }) {
  const p = useTheme();
  return (
    <View style={[styles.rank, { backgroundColor: p.ink }]}>
      <Text variant="eyebrow" style={{ color: '#FFFFFF', letterSpacing: 0.8 }} maxFontSizeMultiplier={1.3}>
        {label ?? `#${rank}`}
      </Text>
    </View>
  );
}

const AVATAR_COLORS = [Swatch.pink, Swatch.teal, Swatch.yellow, Swatch.violet, Swatch.green, Swatch.sky];

/** Overlapping initials (or photos later) with a "+n" bubble. People only; never placeholder names. */
export function AvatarStack({ people, extra = 0, size = 28 }: { people: { name: string; avatar_url?: string | null }[]; extra?: number; size?: number }) {
  const p = useTheme();
  return (
    <View style={{ flexDirection: 'row' }} accessibilityElementsHidden>
      {people.slice(0, 4).map((person, i) => (
        <View
          key={`${person.name}-${i}`}
          style={[
            styles.avatar,
            { width: size, height: size, borderRadius: size / 2, marginStart: i ? -size / 3 : 0, backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length], borderColor: p.card },
          ]}>
          <Text variant="caption" style={{ color: p.ink, fontSize: size * 0.4 }} maxFontSizeMultiplier={1}>
            {person.name.replace(/^@/, '').charAt(0).toUpperCase()}
          </Text>
        </View>
      ))}
      {extra > 0 ? (
        <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, marginStart: -size / 3, backgroundColor: p.chip, borderColor: p.card }]}>
          <Text variant="caption" style={{ fontSize: size * 0.36 }} maxFontSizeMultiplier={1}>
            +{extra}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Empty or error state: one short line and, when there is something to do, one action. */
export function StateMessage({ title, body, action, onAction, icon = 'sparkles' }: { title: string; body?: string; action?: string; onAction?: () => void; icon?: SFSymbol }) {
  const p = useTheme();
  return (
    <View style={styles.state}>
      <View style={[styles.stateIcon, { backgroundColor: p.chip }]}>
        <SymbolView name={icon} tintColor={p.accentText} size={22} />
      </View>
      <Text variant="bodyStrong" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {body ? (
        <Text variant="small" color="muted" style={{ textAlign: 'center' }}>
          {body}
        </Text>
      ) : null}
      {action && onAction ? <Button label={action} onPress={onAction} variant="ghost" style={{ marginTop: Spacing.two, alignSelf: 'center' }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: Radius.button,
    borderWidth: 1,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
  badge: { position: 'absolute', top: 10, end: 11, width: 10, height: 10, borderRadius: 5, backgroundColor: Swatch.alert, borderWidth: 2 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: Radius.pill, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three, paddingHorizontal: Spacing.gutter },
  sectionDot: { width: 10, height: 10, borderRadius: 5 },
  rank: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill },
  avatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  state: { alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.five, paddingVertical: Spacing.five },
  stateIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.one },
});
