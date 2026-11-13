/**
 * Host mode (docs/v2-spec 03, HostMode.dc.html), for the organizer's Owner, Editor and Door staff on event day.
 * Scan: the attendee's QR code or their 8-character code (the counter starts at 0). Update: a pinned wall post
 * that also notifies everyone with an RSVP. Crowd: the live crowd level. Wall: pin or hide posts.
 * The server checks the role on every action; Door staff only scan.
 */
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { PostCard } from '@/components/post-card';
import { Text } from '@/components/themed-text';
import { Button, Card, Skeleton, StateMessage } from '@/components/ui';
import { fontFamilyFor } from '@/constants/fonts';
import { Radius, Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t, useI18n } from '@/i18n';
import { eventText, getEvent } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import type { Person, Post } from '@/lib/social';
import { showFailure } from '@/lib/failure';
import { useTheme } from '@/lib/theme';

type Tab = 'scan' | 'update' | 'crowd' | 'wall';
type Summary = { role: 'owner' | 'editor' | 'door_staff'; checked_in: number; going: number; live: boolean; crowd_level: number | null; wall: Post[] | null };

export default function HostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useTheme();
  const [tab, setTab] = useState<Tab>('scan');
  const { data, loading, refresh } = useAsync(async () => {
    const [event, s] = await Promise.all([getEvent(id), supabase.rpc('host_summary', { p_event: id })]);
    return { event, summary: (s.data as Summary | null) ?? null };
  }, [id]);
  const summary = data?.summary;
  const tabs: Tab[] = summary?.role === 'door_staff' ? ['scan'] : ['scan', 'update', 'crowd', 'wall'];

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Stack.Screen options={{ title: t('host.title') }} />
      {loading && !data ? (
        <Skeleton height={300} style={{ margin: Spacing.gutter }} />
      ) : !summary ? (
        <StateMessage title={t('states.loadError')} icon="lock.fill" />
      ) : (
        <ScrollView contentContainerStyle={{ padding: Spacing.gutter, gap: 16 }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
          <Text variant="headline" numberOfLines={2}>
            {data?.event ? eventText(data.event).title : ''}
          </Text>
          <View style={[styles.tabs, { backgroundColor: p.card, borderColor: p.line }]} accessibilityRole="tablist">
            {tabs.map((k) => (
              <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} style={[styles.tab, tab === k && { backgroundColor: p.activeBg }]}>
                <Text variant="smallStrong" style={{ color: tab === k ? p.activeText : p.muted }} numberOfLines={1}>
                  {t(`host.${k}`)}
                </Text>
              </Pressable>
            ))}
          </View>
          {tab === 'scan' ? <Scan eventId={id} summary={summary} onScanned={refresh} /> : null}
          {tab === 'update' ? <Update eventId={id} /> : null}
          {tab === 'crowd' ? <Crowd eventId={id} level={summary.crowd_level} onSet={refresh} /> : null}
          {tab === 'wall' ? <Wall posts={summary.wall ?? []} onChanged={refresh} /> : null}
        </ScrollView>
      )}
    </View>
  );
}

function Scan({ eventId, summary, onScanned }: { eventId: string; summary: Summary; onScanned: () => void }) {
  const p = useTheme();
  const { isRTL } = useI18n();
  const [perm, requestPerm] = useCameraPermissions();
  const [code, setCode] = useState('');
  const [last, setLast] = useState<{ result: string; person?: Person } | null>(null);
  const busy = useRef(false);

  const submit = async (raw: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { data, error } = await supabase.rpc('host_check_in', { p_event: eventId, p_code: raw.replace(/^.*[:/]/, '') });
      if (error) throw new Error(error.message);
      const r = data as { result: string; person?: Person };
      setLast(r);
      Haptics.notificationAsync(r.result === 'ok' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setCode('');
      onScanned();
    } catch (e) {
      showFailure(e);
    } finally {
      setTimeout(() => (busy.current = false), 1500);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Text variant="display" style={{ fontSize: 44, lineHeight: 46 }} maxFontSizeMultiplier={1.2}>
          {summary.checked_in}
        </Text>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{t('host.checkedIn')}</Text>
          <Text variant="caption" color="muted">
            {t('host.goingCount', { count: summary.going })}
          </Text>
        </View>
      </Card>
      {!summary.live ? (
        <Text variant="small" color="muted">
          {t('checkIn.notNow')}
        </Text>
      ) : perm?.granted ? (
        <View style={styles.camera}>
          <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => submit(data)} />
        </View>
      ) : (
        <Button label={t('host.scan')} icon="qrcode.viewfinder" onPress={requestPerm} />
      )}
      {last ? (
        <Card style={{ borderColor: last.result === 'ok' ? p.teal : p.danger }}>
          <Text variant="bodyStrong">
            {last.result === 'ok'
              ? `${t('checkIn.done')}: ${last.person?.name ?? ''}`
              : last.result === 'already'
                ? `${last.person?.name ?? ''} · ${t('checkIn.done')}`
                : last.result === 'not_live'
                  ? t('host.notLiveCode')
                  : t('host.invalidCode')}
          </Text>
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TextInput
          keyboardAppearance={p.dark ? 'dark' : 'light'}
          value={code}
          onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
          placeholder={t('host.enterCode')}
          placeholderTextColor={p.nav}
          autoCapitalize="characters"
          autoCorrect={false}
          accessibilityLabel={t('host.enterCode')}
          style={[styles.input, { flex: 1, backgroundColor: p.card, borderColor: p.line, color: p.text, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(600, false) }]}
        />
        <Button label={t('checkIn.title')} onPress={() => submit(code)} disabled={code.length !== 8 || !summary.live} />
      </View>
    </View>
  );
}

function Update({ eventId }: { eventId: string }) {
  const p = useTheme();
  const { isRTL } = useI18n();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('host_post_update', { p_event: eventId, p_body: body });
    setBusy(false);
    if (error) showFailure(error);
    else {
      setBody('');
      Alert.alert(t('host.sentTitle'), t('host.sentMsg'));
    }
  };
  return (
    <View style={{ gap: 12 }}>
      <TextInput
        keyboardAppearance={p.dark ? 'dark' : 'light'}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={280}
        placeholder={t('circle.postPlaceholder')}
        placeholderTextColor={p.nav}
        accessibilityLabel={t('host.update')}
        style={[styles.input, { minHeight: 110, paddingTop: 14, backgroundColor: p.card, borderColor: p.line, color: p.text, textAlign: isRTL ? 'right' : 'left', textAlignVertical: 'top', fontFamily: fontFamilyFor(400, isRTL) }]}
      />
      <Button label={t('host.send')} icon="paperplane.fill" onPress={send} loading={busy} disabled={body.trim().length < 2} />
    </View>
  );
}

function Crowd({ eventId, level, onSet }: { eventId: string; level: number | null; onSet: () => void }) {
  const p = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Text variant="section">{t('host.crowdLevel')}</Text>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          onPress={() => void supabase.rpc('host_set_crowd', { p_event: eventId, p_level: n }).then(({ error }) => (error ? showFailure(error) : onSet()))}
          accessibilityRole="radio"
          accessibilityState={{ checked: level === n }}
          style={[styles.level, { backgroundColor: level === n ? p.accent : p.card, borderColor: level === n ? p.accent : p.line }]}>
          <Text variant="bodyStrong" style={{ color: level === n ? p.onAccent : p.text }}>
            {t(`vibe.crowd${n}` as never)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Wall({ posts, onChanged }: { posts: Post[]; onChanged: () => void }) {
  if (!posts.length) return <StateMessage title={t('ev.wallEmpty')} icon="bubble.left.and.bubble.right" />;
  return (
    <View style={{ gap: 12 }}>
      {posts.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          onChanged={onChanged}
          pinAction={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label={post.pinned ? t('host.unpin') : t('host.pin')} variant="ghost" onPress={() => void supabase.rpc('host_moderate', { p_post: post.id, p_action: post.pinned ? 'unpin' : 'pin' }).then(({ error }) => (error ? showFailure(error) : onChanged()))} style={{ flex: 1, minHeight: 44 }} />
              <Button label={t('host.hide')} variant="danger" onPress={() =>
                  Alert.alert(t('host.hideConfirm'), t('host.hideConfirmMsg'), [
                    { text: t('common.cancel'), style: 'cancel' },
                    { text: t('host.hide'), style: 'destructive', onPress: () => void supabase.rpc('host_moderate', { p_post: post.id, p_action: 'hide' }).then(({ error }) => (error ? showFailure(error) : onChanged())) },
                  ])
                }
                style={{ flex: 1, minHeight: 44 }} />
            </View>
          }
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', padding: 4, borderRadius: 16, borderWidth: 1 },
  tab: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  camera: { height: 300, borderRadius: Radius.card, overflow: 'hidden' },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
  level: { minHeight: 56, borderRadius: 16, borderWidth: 1.5, paddingHorizontal: 18, justifyContent: 'center' },
});
