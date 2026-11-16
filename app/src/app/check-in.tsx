/**
 * Check in at a place (Passport). Finds where you are (location only while this screen is open) and, at a place,
 * keeps checking quietly until the server counts the visit (stamp on the first one). How close and how long are
 * the server's business (place_ping) and never shown, so the copy only says "be there, enjoy it".
 * Below: events on now at their venues, then every named place, nearest first, with directions.
 */
import { router, Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/themed-text';
import { Button, Card, Skeleton } from '@/components/ui';
import { Radius, Spacing, Swatch } from '@/constants/theme';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/failure';
import { directionsUrl, distanceLabel, getPlaces, IN_RANGE_M, locate, pingPlace, PLACE_ICON, placeName, STAY_SECONDS, type Fix, type Place, type PingResult } from '@/lib/places';
import { useTheme } from '@/lib/theme';

const KIND_COLOR: Record<Place['kind'], string> = {
  library: Swatch.sky,
  museum: Swatch.violet,
  park: Swatch.green,
  cafe: Swatch.peach,
  treats: Swatch.pink,
  landmark: Swatch.yellow,
  venue: Swatch.teal,
};
const PING_EVERY_MS = 30_000;

type Status =
  | { kind: 'loading' }
  | { kind: 'denied' }
  | { kind: 'noFix' }
  | { kind: 'away'; nearest: Place | null }
  | { kind: 'here'; place: Place; result: PingResult }
  | { kind: 'error'; message: string };

export default function CheckInScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [left, setLeft] = useState(STAY_SECONDS);
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  /** Read the location, refresh distances, and if you're at a place, tell the server. */
  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const fix = await locate();
      if (fix === 'denied') {
        setStatus({ kind: 'denied' });
        setPlaces(await getPlaces(null));
        return;
      }
      if (!fix) {
        setStatus({ kind: 'noFix' });
        setPlaces(await getPlaces(null));
        return;
      }
      const list = await getPlaces(fix);
      setPlaces(list);
      const at = list.find((x) => x.meters !== null && x.meters <= IN_RANGE_M + Math.min(fix.acc ?? 0, 20));
      if (!at || !user) {
        setStatus({ kind: 'away', nearest: list[0] ?? null });
        return;
      }
      const result = await pingPlace(at.slug, fix as Fix);
      if (result.state === 'far' || result.state === 'closed') setStatus({ kind: 'away', nearest: result.state === 'far' ? at : null });
      else {
        setStatus({ kind: 'here', place: at, result });
        if (result.state === 'started' || result.state === 'waiting') setLeft(result.seconds_left);
      }
    } catch (e) {
      setStatus({ kind: 'error', message: friendlyError(e) });
    } finally {
      busy.current = false;
    }
  }, [user]);

  useEffect(() => {
    const first = setTimeout(check, 0);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [check]);

  // While the 5 minutes run: count down every second, re-check every 30 seconds and right at zero.
  const counting = status.kind === 'here' && (status.result.state === 'started' || status.result.state === 'waiting');
  useEffect(() => {
    if (!counting) return;
    const tick = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    const ping = setInterval(check, PING_EVERY_MS);
    return () => {
      clearInterval(tick);
      clearInterval(ping);
    };
  }, [counting, check]);
  useEffect(() => {
    if (!counting || left > 0) return;
    const id = setTimeout(check, 0);
    return () => clearTimeout(id);
  }, [counting, left, check]);

  const onNow = (places ?? []).filter((x) => x.event);
  const rest = (places ?? []).filter((x) => !x.event);

  const refresh = async () => {
    setRefreshing(true);
    await check();
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: p.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: Spacing.gutter, gap: 20, paddingBottom: insets.bottom + 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={p.muted} />}>
      <Stack.Screen options={{ title: t('places.title') }} />

      <StatusCard status={status} onRetry={check} signedIn={!!user} />

      <HowItWorks />

      {onNow.length ? (
        <View style={{ gap: 10 }}>
          <Text variant="section" accessibilityRole="header">
            {t('places.onNow')}
          </Text>
          {onNow.map((pl) => (
            <PlaceRow key={pl.slug} place={pl} />
          ))}
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <Text variant="section" accessibilityRole="header">
          {t('places.all')}
        </Text>
        {!places ? [0, 1, 2].map((i) => <Skeleton key={i} height={76} radius={Radius.card} />) : rest.map((pl) => <PlaceRow key={pl.slug} place={pl} />)}
      </View>
    </ScrollView>
  );
}

function StatusCard({ status, onRetry, signedIn }: { status: Status; onRetry: () => void; signedIn: boolean }) {
  const p = useTheme();
  if (status.kind === 'loading') {
    return (
      <Card style={{ gap: 8 }}>
        <Text variant="section">{t('places.finding')}</Text>
        <Skeleton height={8} radius={4} />
      </Card>
    );
  }
  if (status.kind === 'denied') {
    return (
      <Card style={{ gap: 12 }}>
        <Text variant="section">{t('places.locationOff')}</Text>
        <Text variant="small" color="muted">
          {t('places.locationOffMsg')}
        </Text>
        <Button label={t('map.openSettings')} variant="inverse" onPress={() => Linking.openSettings()} />
      </Card>
    );
  }
  if (status.kind === 'noFix' || status.kind === 'error') {
    return (
      <Card style={{ gap: 12 }}>
        <Text variant="section">{status.kind === 'error' ? status.message : t('map.locationFailed')}</Text>
        <Button label={t('states.retry')} variant="inverse" onPress={onRetry} />
      </Card>
    );
  }
  if (status.kind === 'away') {
    const n = status.nearest;
    return (
      <Card style={{ gap: 12 }}>
        <Text variant="section">{t('places.notAtPlace')}</Text>
        {n && n.meters !== null ? (
          <Text variant="small" color="muted">
            {t('places.nearest', { name: placeName(n), distance: distanceLabel(n.meters) })}
          </Text>
        ) : null}
        {!signedIn ? <Button label={t('me.signIn')} onPress={() => router.push('/sign-in')} /> : null}
        {n ? <Button label={t('places.directions')} icon="arrow.triangle.turn.up.right.diamond.fill" variant="inverse" onPress={() => Linking.openURL(directionsUrl(n)).catch(() => {})} /> : null}
      </Card>
    );
  }
  const { place, result } = status;
  const done = result.state === 'done' || result.state === 'already';
  return (
    <View style={[styles.here, { backgroundColor: KIND_COLOR[place.kind] }]} accessible accessibilityLiveRegion="polite"
      accessibilityLabel={`${placeName(place)}. ${done ? (result.state === 'done' ? t('places.doneTitle') : t('places.alreadyTitle')) : t('places.stay')}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.hereIcon, { backgroundColor: 'rgba(11,16,32,0.12)' }]}>
          <SymbolView name={done ? 'checkmark.seal.fill' : PLACE_ICON[place.kind]} tintColor={p.ink} size={24} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="caption" style={{ color: p.ink, fontWeight: 700 }}>
            {t('places.youreAt').toLocaleUpperCase()}
          </Text>
          <Text variant="headline" style={{ color: p.ink }}>
            {placeName(place)}
          </Text>
          {place.event ? (
            <Text variant="small" style={{ color: p.ink }} numberOfLines={2}>
              {place.event.title}
            </Text>
          ) : null}
        </View>
      </View>
      {done ? (
        <View style={{ gap: 4 }}>
          <Text variant="bodyStrong" style={{ color: p.ink }}>
            {result.state === 'done' ? t('places.doneTitle') : t('places.alreadyTitle')}
          </Text>
          <Text variant="small" style={{ color: p.ink }}>
            {result.state === 'done' ? (place.visits === 0 ? t('places.doneFirst') : t('places.donePoints')) : t('places.alreadyMsg')}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <ActivityIndicator color={p.ink} size="small" />
            <Text variant="bodyStrong" style={{ color: p.ink, flex: 1 }}>
              {t('places.stay')}
            </Text>
          </View>
          <Text variant="caption" style={{ color: p.ink }}>
            {t('places.keepOpen')}
          </Text>
        </View>
      )}
    </View>
  );
}

function HowItWorks() {
  const p = useTheme();
  return (
    <Card style={{ gap: 10 }}>
      <Text variant="bodyStrong">{t('places.howTitle')}</Text>
      {[t('places.how1'), t('places.how2'), t('places.how3')].map((line, i) => (
        <View key={line} style={{ flexDirection: 'row', gap: 10 }}>
          <View style={[styles.num, { backgroundColor: p.accent }]}>
            <Text variant="caption" style={{ color: p.onAccent, fontWeight: 700 }} maxFontSizeMultiplier={1}>
              {i + 1}
            </Text>
          </View>
          <Text variant="small" style={{ flex: 1 }}>
            {line}
          </Text>
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <SymbolView name="lock.fill" tintColor={p.muted} size={12} />
        <Text variant="caption" color="muted" style={{ flex: 1 }}>
          {t('places.privacy')}
        </Text>
      </View>
    </Card>
  );
}

function PlaceRow({ place }: { place: Place }) {
  const p = useTheme();
  const meta = [place.address, place.meters !== null ? distanceLabel(place.meters) : null].filter(Boolean).join(' · ');
  const ev = place.event;
  return (
    <View style={[styles.row, { backgroundColor: p.card, borderColor: p.line }]}>
      <View style={[styles.rowIcon, { backgroundColor: KIND_COLOR[place.kind] }]} accessibilityElementsHidden>
        <SymbolView name={place.visits ? 'checkmark' : PLACE_ICON[place.kind]} tintColor={p.ink} size={18} />
      </View>
      {/* With an event on there, the text side opens it. */}
      <Pressable
        style={({ pressed }) => ({ flex: 1, gap: 2, opacity: pressed && ev ? 0.7 : 1 })}
        disabled={!ev}
        onPress={() => ev && router.push({ pathname: '/event/[id]', params: { id: ev.id } })}
        accessibilityRole={ev ? 'link' : undefined}
        accessibilityLabel={[placeName(place), ev ? t('places.eventHere', { title: ev.title }) : null, meta, place.visits ? t('places.visits', { count: place.visits }) : t('places.notYet')].filter(Boolean).join('. ')}>
        <Text variant="bodyStrong">{placeName(place)}</Text>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {meta}
        </Text>
        {ev ? (
          <Text variant="caption" color="teal" style={{ fontWeight: 700 }} numberOfLines={1}>
            {t('places.eventHere', { title: ev.title })}
          </Text>
        ) : null}
        <Text variant="caption" color={place.visits ? 'teal' : 'muted'} style={{ fontWeight: 600 }}>
          {place.visited_today ? t('places.today') : place.visits ? t('places.visits', { count: place.visits }) : t('places.notYet')}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => Linking.openURL(directionsUrl(place)).catch(() => {})}
        accessibilityRole="button"
        accessibilityLabel={`${t('places.directions')}: ${placeName(place)}`}
        style={({ pressed }) => [styles.dir, { borderColor: p.line2, opacity: pressed ? 0.7 : 1 }]}>
        <SymbolView name="arrow.triangle.turn.up.right.diamond.fill" tintColor={p.accentText} size={20} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  here: { borderRadius: Radius.xl, padding: 20, gap: 16 },
  hereIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  num: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: Radius.card, borderWidth: 1 },
  rowIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dir: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
