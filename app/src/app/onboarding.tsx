/**
 * Onboarding (docs/v2-spec 03, Onboarding.dc.html), six steps, skippable after step 2:
 * 1 language (switches direction at once), 2 sign in with the 13+ age gate (or just browse), 3 interests,
 * 4 neighborhoods, 5 friends (username search and an invite link; contacts are never uploaded),
 * 6 notifications (one line about caps and quiet hours, then the OS prompt; never asked before this).
 * Finishing saves the choices on the account and queues the welcome email.
 */
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SignInPanel } from '@/components/sign-in-panel';
import { Text } from '@/components/themed-text';
import { Button, Chip } from '@/components/ui';
import { App } from '@/constants/app';
import { fontFamilyFor } from '@/constants/fonts';
import { Radius, Spacing } from '@/constants/theme';
import { t, useI18n, type Lang } from '@/i18n';
import { INTERESTS, NEIGHBORHOODS } from '@/lib/api';
import { savePreferences, sendWelcome, useAuth } from '@/lib/auth';
import { enableNotifications } from '@/lib/notifications';
import { finishOnboarding, getPicks, getStep, setPicks, setStep } from '@/lib/onboarding';
import { searchPeople, type Person, type Relation } from '@/lib/social';
import { PersonRow } from '@/components/person-row';
import { useTheme } from '@/lib/theme';

const TOTAL = 6;

export default function Onboarding() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { lang, setLang, isRTL } = useI18n();
  const { user } = useAuth();
  const [step, setStepState] = useState<number | null>(null);
  const [interests, setInterests] = useState<string[]>([]);
  const [hoods, setHoods] = useState<string[]>([]);
  const [birthYear, setBirthYear] = useState('');
  const [ageError, setAgeError] = useState<string | null>(null);
  const [ageOk, setAgeOk] = useState(false);

  useEffect(() => {
    Promise.all([getStep(), getPicks()]).then(([s, picks]) => {
      setStepState(s);
      setInterests(picks.interests);
      setHoods(picks.hoods);
    });
  }, []);

  const go = (n: number) => {
    setStepState(n);
    setStep(n);
  };
  const finish = async () => {
    if (user) {
      await savePreferences({ interests, home_neighborhoods: hoods, locale: lang, onboarded: true, ...(ageOk ? { birth_year: Number(birthYear) } : {}) }).catch(() => {});
      sendWelcome();
    }
    await finishOnboarding();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  if (step == null) return <View style={{ flex: 1, backgroundColor: p.bg }} />;

  const checkAge = () => {
    const y = Number(birthYear);
    const now = new Date().getFullYear();
    if (!/^\d{4}$/.test(birthYear) || y < 1900 || y > now) {
      setAgeError(t('onboarding.birthYear'));
      return false;
    }
    if (now - y < 13) {
      setAgeError(t('onboarding.tooYoung'));
      return false;
    }
    setAgeError(null);
    setAgeOk(true);
    return true;
  };

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => {
    const next = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
    set(next);
    setPicks({ interests: list === interests ? next : interests, hoods: list === hoods ? next : hoods });
  };

  // Step 2 with the sign-in panel takes the whole screen.
  if (step === 2 && ageOk && !user) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, paddingTop: insets.top }}>
        <SignInPanel
          onDone={() => {
            savePreferences({ birth_year: Number(birthYear) }).catch(() => {});
            go(3);
          }}
          onClose={() => go(3)}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + Spacing.three, paddingHorizontal: Spacing.gutter, paddingBottom: 140, gap: 18 }} keyboardShouldPersistTaps="handled">
        <View style={styles.progressRow} accessibilityLabel={t('onboarding.step', { n: step, total: TOTAL })}>
          {Array.from({ length: TOTAL }, (_, i) => (
            <View key={i} style={[styles.progress, { backgroundColor: i < step ? p.accent : p.line }]} />
          ))}
        </View>
        <Text variant="eyebrow" color="muted">
          {t('onboarding.step', { n: step, total: TOTAL }).toLocaleUpperCase()}
        </Text>

        {step === 1 ? (
          <>
            <Text variant="display">{t('onboarding.language')}</Text>
            <Text variant="body" color="muted">
              {t('onboarding.languageSub')}
            </Text>
            {(['en', 'ar'] as Lang[]).map((l) => (
              <Pressable
                key={l}
                onPress={async () => {
                  await setStep(2);
                  setStepState(2);
                  if (l !== lang) setLang(l);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: lang === l }}
                style={[styles.option, { backgroundColor: p.card, borderColor: lang === l ? p.accent : p.line }]}>
                <Text variant="headline" style={{ fontFamily: fontFamilyFor(700, l === 'ar', true) }}>
                  {l === 'en' ? 'English' : 'العربية'}
                </Text>
                <SymbolView name={lang === l ? 'checkmark.circle.fill' : 'circle'} tintColor={lang === l ? p.accentText : p.nav} size={22} />
              </Pressable>
            ))}
          </>
        ) : step === 2 ? (
          <>
            <Text variant="display">{t('onboarding.signIn')}</Text>
            <Text variant="body" color="muted">
              {user ? t('onboarding.signInSub') : t('onboarding.age')}
            </Text>
            {user ? null : (
              <View style={{ gap: 8 }}>
                <Text variant="smallStrong">{t('onboarding.birthYear')}</Text>
                <TextInput
                  value={birthYear}
                  onChangeText={(v) => setBirthYear(v.replace(/\D/g, '').slice(0, 4))}
                  keyboardType="number-pad"
                  placeholder="2000"
                  placeholderTextColor={p.nav}
                  accessibilityLabel={t('onboarding.birthYear')}
                  style={[styles.input, { backgroundColor: p.card, borderColor: ageError ? p.danger : p.line, color: p.text, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(500, false) }]}
                />
                <Text variant="caption" color={ageError ? 'danger' : 'muted'}>
                  {ageError ?? t('onboarding.birthYearHint')}
                </Text>
              </View>
            )}
          </>
        ) : step === 3 ? (
          <>
            <Text variant="display">{t('onboarding.interests')}</Text>
            <Text variant="body" color="muted">
              {t('onboarding.interestsSub')}
            </Text>
            <View style={styles.chips}>
              {Object.keys(INTERESTS).map((k) => (
                <Chip key={k} label={t(`interests.${k}` as never)} selected={interests.includes(k)} onPress={() => toggle(interests, setInterests, k)} />
              ))}
            </View>
          </>
        ) : step === 4 ? (
          <>
            <Text variant="display">{t('onboarding.neighborhoods')}</Text>
            <Text variant="body" color="muted">
              {t('onboarding.neighborhoodsSub')}
            </Text>
            <View style={styles.chips}>
              {NEIGHBORHOODS.map((k) => (
                <Chip key={k} label={t(`hoods.${k}` as never)} selected={hoods.includes(k)} onPress={() => toggle(hoods, setHoods, k)} />
              ))}
            </View>
          </>
        ) : step === 5 ? (
          <FriendsStep />
        ) : (
          <>
            <Text variant="display">{t('onboarding.notifications')}</Text>
            <Text variant="body" color="muted">
              {t('onboarding.notificationsSub')}
            </Text>
            <View style={[styles.bell, { backgroundColor: p.accent }]}>
              <SymbolView name="bell.badge.fill" tintColor={p.onAccent} size={40} />
            </View>
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12, backgroundColor: p.bg, borderTopColor: p.line }]}>
        {step > 1 ? <Button label={t('onboarding.back')} variant="secondary" onPress={() => go(step - 1)} style={{ flex: 1 }} /> : null}
        {step === 2 && !user ? (
          <>
            <Button label={t('onboarding.browse')} variant="secondary" onPress={() => go(3)} style={{ flex: 1 }} />
            <Button label={t('onboarding.next')} onPress={() => checkAge() && setAgeOk(true)} disabled={birthYear.length !== 4} style={{ flex: 1.3 }} />
          </>
        ) : step === TOTAL ? (
          <Button label={t('onboarding.allowNotifications')} onPress={() => enableNotifications().finally(finish)} style={{ flex: 2 }} />
        ) : step > 1 ? (
          <Button label={t('onboarding.next')} onPress={() => go(step + (step === 4 && !user ? 2 : 1))} style={{ flex: 1.3 }} />
        ) : null}
      </View>
      {step > 2 ? (
        <Pressable onPress={finish} accessibilityRole="button" hitSlop={12} style={[styles.skip, { top: insets.top + 6 }]}>
          <Text variant="smallStrong" color="muted">
            {t('onboarding.skip')}
          </Text>
        </Pressable>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function FriendsStep() {
  const p = useTheme();
  const { isRTL } = useI18n();
  const { profile } = useAuth();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<(Person & { relation: Relation })[]>([]);
  useEffect(() => {
    const id = setTimeout(() => searchPeople(q).then(setPeople).catch(() => setPeople([])), 250);
    return () => clearTimeout(id);
  }, [q]);
  const invite = () =>
    Share.share({ message: t('circle.inviteMessage', { name: profile?.username ? `@${profile.username}` : App.name, url: `https://${App.appDomain}` }) }).catch(() => {});
  return (
    <>
      <Text variant="display">{t('onboarding.friends')}</Text>
      <Text variant="body" color="muted">
        {t('onboarding.friendsSub')}
      </Text>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder={t('circle.searchPlaceholder')}
        placeholderTextColor={p.nav}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={t('circle.searchPlaceholder')}
        style={[styles.input, { backgroundColor: p.card, borderColor: p.line, color: p.text, textAlign: isRTL ? 'right' : 'left', fontFamily: fontFamilyFor(400, isRTL) }]}
      />
      {people.map((person) => (
        <PersonRow key={person.id} person={person} />
      ))}
      <Button label={t('onboarding.friendsShare')} variant="ghost" icon="square.and.arrow.up" onPress={invite} />
    </>
  );
}

const styles = StyleSheet.create({
  progressRow: { flexDirection: 'row', gap: 6 },
  progress: { flex: 1, height: 4, borderRadius: 2 },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, borderRadius: Radius.card, borderWidth: 2, minHeight: 72 },
  input: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, fontSize: 17 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  bell: { width: 96, height: 96, borderRadius: 28, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 24 },
  footer: { position: 'absolute', start: 0, end: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingHorizontal: Spacing.gutter, paddingTop: 12, borderTopWidth: 1 },
  skip: { position: 'absolute', end: Spacing.gutter, minHeight: 32, justifyContent: 'center' },
});
