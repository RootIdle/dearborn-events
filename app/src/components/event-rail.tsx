import { router, type Href } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { EventCardLarge } from '@/components/event-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { hScrollStyles, t } from '@/i18n';
import type { EventItem } from '@/lib/api';

export function SectionHeader({ title, subtitle, href }: { title: string; subtitle?: string; href?: Href }) {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <ThemedText style={styles.title}>{title}</ThemedText>
        {subtitle ? (
          <ThemedText style={styles.subtitle} themeColor="textSecondary">
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
      {href ? (
        <Pressable onPress={() => router.push(href)} hitSlop={10}>
            <ThemedText style={[styles.seeAll, { color: theme.tint }]}>{t('common.seeAll')}</ThemedText>
          </Pressable>
      ) : null}
    </View>
  );
}

/** Titled horizontal carousel of large event cards. Renders nothing when empty. */
export function EventRail({
  title,
  subtitle,
  events,
  href,
}: {
  title: string;
  subtitle?: string;
  events: EventItem[] | undefined;
  href?: Href;
}) {
  if (!events?.length) return null;
  return (
    <View style={styles.section}>
      <View style={styles.pad}>
        <SectionHeader title={title} subtitle={subtitle} href={href} />
      </View>
      <FlatList
        horizontal
        style={hScrollStyles().scroller}
        data={events}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => (
          <View style={hScrollStyles().item}>
            <EventCardLarge event={item} />
          </View>
        )}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={{ width: Spacing.three }} />}
        snapToInterval={280 + Spacing.three}
        decelerationRate="fast"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.three },
  pad: { paddingHorizontal: Spacing.three + 4 },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three },
  title: { fontSize: 22, lineHeight: 28, fontWeight: 800, letterSpacing: -0.4 },
  subtitle: { fontSize: 14, lineHeight: 19, fontWeight: 500 },
  seeAll: { fontSize: 15, fontWeight: 700 },
  // Vertical padding leaves room for card shadows.
  list: { paddingHorizontal: Spacing.three + 4, paddingTop: 2, paddingBottom: Spacing.three },
});
