/**
 * Create a post, the familiar way: who's posting and to whom (Friends, or the event's attendees for a wall post),
 * a big text area, a photo preview, a Post button at the top, and Photo / Camera at the bottom. A photo makes it a
 * Moment (gone after 24 hours). Blocked words are refused by the server with a friendly message.
 */
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { fontFamilyFor } from '@/constants/fonts';
import { Radius } from '@/constants/theme';
import { t, useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { pickMomentPhoto } from '@/lib/avatar';
import { createPost, uploadMoment } from '@/lib/social';
import { showFailure } from '@/lib/failure';
import { useConfirmLeave } from '@/hooks/use-confirm-leave';
import { useTheme } from '@/lib/theme';

export default function Compose() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { isRTL } = useI18n();
  const { profile, user } = useAuth();
  const { event, moment } = useLocalSearchParams<{ event?: string; moment?: string }>();
  // Circle posts and Moments are gone (the Circle is Pulse tips and plans now); this only posts to an event wall.
  useEffect(() => {
    if (!event) router.replace('/circle');
  }, [event]);
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = profile?.username ? `@${profile.username}` : (user?.email ?? '');
  const isMoment = !event && (!!photo || !!moment);
  const ready = isMoment ? !!photo : !!body.trim() || !!photo;
  const allowLeave = useConfirmLeave(!!body.trim() || !!photo);

  const pick = async (source: 'camera' | 'library') => {
    const b64 = await pickMomentPhoto(source).catch(() => null);
    if (b64) setPhoto(b64);
  };
  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const media = photo ? await uploadMoment(photo) : null;
      await createPost(event ? 'event_wall' : media ? 'moment' : 'circle', body, event ?? null, media);
      allowLeave();
      router.back();
    } catch (e) {
      showFailure(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: p.card }} keyboardVerticalOffset={insets.top + 44}>
      <Stack.Screen
        options={{
          title: event ? t('ev.wall') : isMoment ? t('circle.composeTitleMoment') : t('circle.composeTitlePost'),
          headerStyle: { backgroundColor: p.card },
          headerRight: () =>
            busy ? (
              <ActivityIndicator color={p.accentText} />
            ) : (
              <Pressable onPress={send} disabled={!ready} accessibilityRole="button" hitSlop={10} style={[styles.post, { backgroundColor: ready ? p.accent : p.chip }]}>
                <Text variant="smallStrong" style={{ color: ready ? p.onAccent : p.muted }}>
                  {t('circle.newPost')}
                </Text>
              </Pressable>
            ),
        }}
      />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <PersonAvatar person={{ name, avatar_url: profile?.avatar_url ?? null }} size={44} />
          <View style={{ gap: 4 }}>
            <Text variant="bodyStrong">{name}</Text>
            <View style={[styles.audience, { backgroundColor: p.chip }]}>
              <SymbolView name={event ? 'ticket.fill' : 'person.2.fill'} tintColor={p.soft} size={11} />
              <Text variant="caption" color="soft" style={{ fontWeight: 600 }}>
                {event ? t('ev.wallAttendees') : t('social.friends')}
                {isMoment ? ` · ${t('circle.gone24')}` : ''}
              </Text>
            </View>
          </View>
        </View>
        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder={isMoment ? t('circle.captionPlaceholder') : t('circle.mind')}
          placeholderTextColor={p.nav}
          multiline
          maxLength={1000}
          autoFocus={!moment}
          keyboardAppearance={p.dark ? 'dark' : 'light'}
          accessibilityLabel={t('circle.mind')}
          style={[styles.input, { color: p.text, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(400, isRTL), fontSize: body.length < 90 && !photo ? 22 : 17 }]}
        />
        {photo ? (
          <View>
            <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={styles.photo} contentFit="cover" />
            <Pressable onPress={() => setPhoto(null)} accessibilityRole="button" accessibilityLabel={t('social.removePhoto')} style={styles.removePhoto}>
              <SymbolView name="xmark" tintColor="#FFFFFF" size={14} />
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
      {!event ? (
        <View style={[styles.tools, { borderTopColor: p.line, paddingBottom: Math.max(insets.bottom, 10) }]}>
          <Pressable onPress={() => pick('library')} accessibilityRole="button" style={styles.tool}>
            <SymbolView name="photo.on.rectangle.angled" tintColor="#2EAD5B" size={22} />
            <Text variant="smallStrong" color="soft">
              {t('circle.library')}
            </Text>
          </Pressable>
          <Pressable onPress={() => pick('camera')} accessibilityRole="button" style={styles.tool}>
            <SymbolView name="camera.fill" tintColor="#4D7CFE" size={22} />
            <Text variant="smallStrong" color="soft">
              {t('circle.camera')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  post: { minHeight: 34, paddingHorizontal: 16, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  audience: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  input: { minHeight: 140, textAlignVertical: 'top', padding: 0 },
  photo: { width: '100%', aspectRatio: 4 / 5, borderRadius: Radius.lg },
  removePhoto: { position: 'absolute', top: 10, end: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(11,16,32,0.6)', alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 6, paddingHorizontal: 8 },
  tool: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48 },
});
