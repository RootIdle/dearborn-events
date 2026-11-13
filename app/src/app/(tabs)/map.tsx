/**
 * Map (docs/v2-spec 03, Map.dc.html): published events for a date range, pins by category, the selected pin's
 * events in a bottom card. Events outside the map (Camp Dearborn and Mystic Creek in Milford) gather under a chip.
 * Near me uses the phone's location on the phone only.
 */
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventRow } from '@/components/event-card';
import { EventsMap, type Pin } from '@/components/events-map';
import { Text } from '@/components/themed-text';
import { Button, Chip, IconButton } from '@/components/ui';
import { BottomTabInset, posterColor, Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { hScrollStyles, t, useI18n } from '@/i18n';
import { eventFacts, getEvents, type EventItem } from '@/lib/api';
import { startOfDay, weekendRange } from '@/lib/dates';
import { useTheme } from '@/lib/theme';

type Filter = 'today' | 'weekend' | 'free' | 'family' | 'near';

export default function MapTab() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { lang } = useI18n();
  const [filters, setFilters] = useState<Set<Filter>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [offMapOpen, setOffMapOpen] = useState(false);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);

  const range = filters.has('today') ? 'today' : filters.has('weekend') ? 'weekend' : 'week';
  const { data, error, loading, refresh, reload } = useAsync(async () => {
    const now = new Date();
    const r = range === 'today' ? { from: now, to: startOfDay(now, 1) } : range === 'weekend' ? weekendRange(now) : { from: now, to: new Date(now.getTime() + 7 * 86_400_000) };
    return getEvents({ ...r, kinds: ['event'], limit: 300 });
  }, [range, lang]);

  // Back on the tab: today's map, quietly.
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      reload();
    }, [reload]),
  );

  const events = useMemo(
    () =>
      (data ?? []).filter(
        (e) =>
          e.status !== 'cancelled' &&
          (!filters.has('free') || e.is_free || /^free$/i.test(e.price_text?.trim() ?? '')) &&
          (!filters.has('family') || e.category?.slug === 'family'),
      ),
    [data, filters],
  );
  const offMap = events.filter((e) => e.venue?.off_map);
  const groups = useMemo(() => {
    const m = new Map<string, EventItem[]>();
    for (const e of events) {
      if (e.venue?.off_map || e.venue?.lat == null || e.venue?.lng == null) continue;
      const key = `${e.venue.lat.toFixed(3)},${e.venue.lng.toFixed(3)}`;
      m.set(key, [...(m.get(key) ?? []), e]);
    }
    return m;
  }, [events]);
  const pins: Pin[] = [...groups].map(([key, list]) => ({
    key,
    lat: list[0].venue!.lat!,
    lng: list[0].venue!.lng!,
    color: posterColor(list[0]),
    count: list.length,
    label: `${eventFacts(list[0]).venue ?? ''}: ${t('map.events', { count: list.length })}`,
  }));
  let shown = selected ? (groups.get(selected) ?? []) : offMapOpen ? offMap : [];
  if (me && filters.has('near') && !selected && !offMapOpen) {
    const d = (e: EventItem) => Math.hypot((e.venue?.lat ?? 0) - me.lat, ((e.venue?.lng ?? 0) - me.lng) * Math.cos((me.lat * Math.PI) / 180));
    shown = events.filter((e) => e.venue?.lat != null && !e.venue.off_map).sort((a, b) => d(a) - d(b)).slice(0, 8);
  }

  const toggle = async (f: Filter) => {
    const next = new Set(filters);
    if (next.has(f)) next.delete(f);
    else {
      next.add(f);
      if (f === 'today') next.delete('weekend');
      if (f === 'weekend') next.delete('today');
    }
    if (f === 'near' && next.has('near')) {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(t('map.locationOff'), t('map.locationOffMsg'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('map.openSettings'), onPress: () => void Linking.openSettings() },
        ]);
        return;
      }
      try {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      } catch {
        Alert.alert(t('map.locationOff'), t('map.locationFailed'));
        return;
      }
    }
    if (f === 'near' && !next.has('near')) setMe(null);
    setSelected(null);
    setFilters(next);
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.map.base }}>
      <EventsMap pins={pins} selected={selected} onSelect={(k) => (setSelected(k), setOffMapOpen(false))} center={me} />

      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={hScrollStyles().scroller} contentContainerStyle={styles.chips}>
          {(['today', 'weekend', 'free', 'family', 'near'] as Filter[]).map((f) => (
            <View key={f} style={hScrollStyles().item}>
              <Chip label={t(f === 'near' ? 'map.nearMe' : (`map.${f}` as const))} selected={filters.has(f)} onPress={() => toggle(f)} icon={f === 'near' ? 'location.fill' : undefined} />
            </View>
          ))}
        </ScrollView>
        {offMap.length ? (
          <Pressable
            onPress={() => (setOffMapOpen((v) => !v), setSelected(null))}
            accessibilityRole="button"
            accessibilityState={{ expanded: offMapOpen }}
            style={[styles.offMap, { backgroundColor: offMapOpen ? p.activeBg : p.card, borderColor: p.line }]}>
            <Text variant="smallStrong" style={{ color: offMapOpen ? p.activeText : p.text }}>
              {t('map.offMapChip')} · {offMap.length}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {shown.length ? (
        <View style={[styles.sheet, { backgroundColor: p.bg, borderColor: p.line, bottom: insets.bottom + BottomTabInset + 12 }]}>
          <View style={styles.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {offMapOpen ? t('map.offMapChip') : selected ? (eventFacts(shown[0]).venue ?? '') : t('map.nearMe')}
              </Text>
              <Text variant="caption" color="muted">
                {t('map.events', { count: shown.length })}
              </Text>
            </View>
            <IconButton
              icon="xmark"
              label={t('map.close')}
              size={36}
              onPress={() => {
                setSelected(null);
                setOffMapOpen(false);
                if (filters.has('near')) toggle('near');
              }}
            />
          </View>
          <ScrollView contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: 16 }}>
            {shown.map((e) => (
              <EventRow key={e.id} event={e} />
            ))}
          </ScrollView>
        </View>
      ) : !data && loading ? (
        <View style={[styles.empty, { backgroundColor: p.card, borderColor: p.line, bottom: insets.bottom + BottomTabInset + 12 }]}>
          <ActivityIndicator color={p.muted} />
        </View>
      ) : !data && error ? (
        <View style={[styles.empty, { gap: 10, alignItems: 'center', backgroundColor: p.card, borderColor: p.line, bottom: insets.bottom + BottomTabInset + 12 }]}>
          <Text variant="small" color="muted" style={{ textAlign: 'center' }}>
            {t('states.loadError')}
          </Text>
          <Button label={t('states.retry')} variant="ghost" onPress={refresh} />
        </View>
      ) : data && !events.length ? (
        <View style={[styles.empty, { backgroundColor: p.card, borderColor: p.line, bottom: insets.bottom + BottomTabInset + 12 }]}>
          <Text variant="small" color="muted">
            {t('map.empty')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, start: 0, end: 0, gap: 10 },
  chips: { gap: 8, paddingHorizontal: Spacing.gutter },
  offMap: { alignSelf: 'flex-start', marginStart: Spacing.gutter, minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: Radius.pill, borderWidth: 1 },
  sheet: { position: 'absolute', start: 12, end: 12, maxHeight: '48%', borderRadius: Radius.sheet, borderWidth: 1, overflow: 'hidden' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  empty: { position: 'absolute', alignSelf: 'center', maxWidth: 340, marginHorizontal: 16, padding: 14, borderRadius: Radius.card, borderWidth: 1 },
});
