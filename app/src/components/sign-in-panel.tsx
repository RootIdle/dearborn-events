import * as AppleAuthentication from 'expo-apple-authentication';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { PrimaryButton } from '@/components/empty-state';
import { ThemedText } from '@/components/themed-text';
import { App } from '@/constants/app';
import { Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { getLang, t } from '@/i18n';
import {
  acceptTerms,
  sendWelcome,
  AuthProviders,
  getMyProfile,
  sendEmailCode,
  signInWithApple,
  signInWithGoogle,
  updateMyProfile,
  useAuth,
  verifyEmailCode,
} from '@/lib/auth';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Props = {
  /** Called after a successful sign-in (and the optional name step). */
  onDone: () => void;
  /** Close button / "Skip". */
  onClose: () => void;
  /** Hide Apple/Google (e.g. when the caller already showed them). */
  showProviders?: boolean;
  /** The caller already had them check the Terms box. */
  agreed?: boolean;
};

/** Email-code sign-in → optional name step. Used by the sign-in sheet and the welcome screen. */
export function SignInPanel({ onDone, onClose, showProviders = true, agreed: agreedBefore = false }: Props) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const { refreshProfile } = useAuth();
  const [step, setStep] = useState<'start' | 'code' | 'name'>('start');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Signing in also creates the account, so every way in waits for the Terms box.
  const [agreed, setAgreed] = useState(agreedBefore);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      await sendEmailCode(email);
      setCode('');
      setStep('code');
    });

  /** After any sign-in: ask for a name if we don't have one yet, otherwise close. */
  const finish = async () => {
    await acceptTerms(App.termsVersion);
    const profile = await getMyProfile();
    if (profile?.display_name) {
      await refreshProfile();
      sendWelcome();
      onDone();
    } else {
      setStep('name');
    }
  };

  const verify = (value: string) =>
    run(async () => {
      await verifyEmailCode(email, value);
      await finish();
    });

  const saveName = () =>
    run(async () => {
      const profile = await getMyProfile();
      if (profile) await updateMyProfile(profile.id, { display_name: `${first.trim()} ${last.trim()}`.trim() });
      await refreshProfile();
      sendWelcome();
      onDone();
    });

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            {step === 'code' ? (
              <Pressable onPress={() => setStep('start')} hitSlop={12} style={[styles.close, { backgroundColor: theme.backgroundElement }]}>
                <SymbolView name="chevron.backward" tintColor={theme.text} size={15} />
              </Pressable>
            ) : (
              <View />
            )}
            <Pressable onPress={onClose} hitSlop={12} style={[styles.close, { backgroundColor: theme.backgroundElement }]}>
              <SymbolView name="xmark" tintColor={theme.text} size={14} />
            </Pressable>
          </View>

          {step === 'start' ? (
            <>
              <Image source={require('@/assets/images/logo-mark.png')} style={styles.markImage} contentFit="contain" />
              <ThemedText style={styles.title}>{t('signIn.title')}</ThemedText>
              <ThemedText style={styles.subtitle} themeColor="textSecondary">
                {t('signIn.subtitle')}
              </ThemedText>

              <TermsCheckbox agreed={agreed} onChange={setAgreed} />

              <View style={[styles.providers, !agreed && styles.locked]} pointerEvents={agreed ? 'auto' : 'none'}>
                {showProviders && AuthProviders.apple ? (
                  <AppleAuthentication.AppleAuthenticationButton
                    buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                    buttonStyle={
                      scheme === 'dark'
                        ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                        : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                    }
                    cornerRadius={Radius.pill}
                    style={styles.appleBtn}
                    onPress={() => run(async () => void ((await signInWithApple()) && (await finish())))}
                  />
                ) : null}
                {showProviders && AuthProviders.google ? (
                  <Pressable
                    disabled={busy || !agreed}
                    onPress={() => run(async () => void ((await signInWithGoogle()) && (await finish())))}
                    style={({ pressed }) => [styles.googleBtn, { borderColor: theme.border, backgroundColor: theme.surface, opacity: pressed ? 0.8 : 1 }]}>
                    <ThemedText style={styles.googleG}>G</ThemedText>
                    <ThemedText style={styles.googleText}>{t('signIn.continueGoogle')}</ThemedText>
                  </Pressable>
                ) : null}
              </View>

              {showProviders && (AuthProviders.apple || AuthProviders.google) ? (
                <View style={styles.dividerRow}>
                  <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
                  <ThemedText style={styles.dividerText} themeColor="textTertiary">
                    {t('signIn.or')}
                  </ThemedText>
                  <View style={[styles.dividerLine, { backgroundColor: theme.border }]} />
                </View>
              ) : null}

              {/* Each step gets its own input (key): iOS keeps the code box's wide letter spacing if one is reused. */}
              <TextInput
                key="email"
                value={email}
                onChangeText={setEmail}
                placeholder="you@email.com"
                placeholderTextColor={theme.textTertiary}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={() => agreed && EMAIL_RE.test(email.trim()) && sendCode()}
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text, writingDirection: 'ltr', textAlign: getLang() === 'ar' ? 'right' : 'left' }]}
              />
              <PrimaryButton label={busy ? t('signIn.sending') : t('signIn.continueEmail')} onPress={sendCode} disabled={busy || !agreed || !EMAIL_RE.test(email.trim())} />
            </>
          ) : step === 'name' ? (
            <>
              <View style={[styles.mark, { backgroundColor: theme.tintSoft }]}>
                <SymbolView name="person.crop.circle.fill" tintColor={theme.tint} size={34} />
              </View>
              <ThemedText style={styles.title}>{t('signIn.nameTitle')}</ThemedText>
              <ThemedText style={styles.subtitle} themeColor="textSecondary">
                {t('signIn.nameMsg')}
              </ThemedText>
              <TextInput
                key="first"
                value={first}
                onChangeText={setFirst}
                placeholder={t('signIn.firstName')}
                placeholderTextColor={theme.textTertiary}
                textContentType="givenName"
                autoComplete="given-name"
                autoFocus
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text, textAlign: getLang() === 'ar' ? 'right' : 'left' }]}
              />
              <TextInput
                key="last"
                value={last}
                onChangeText={setLast}
                placeholder={t('signIn.lastName')}
                placeholderTextColor={theme.textTertiary}
                textContentType="familyName"
                autoComplete="family-name"
                returnKeyType="done"
                onSubmitEditing={() => first.trim() && saveName()}
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text, marginTop: 0, textAlign: getLang() === 'ar' ? 'right' : 'left' }]}
              />
              <PrimaryButton label={busy ? t('common.saving') : t('signIn.continue')} onPress={saveName} disabled={busy || !first.trim()} />
              <Pressable onPress={() => { sendWelcome(); onDone(); }} hitSlop={8} style={{ alignSelf: 'center' }}>
                <ThemedText style={[styles.link, { color: theme.textSecondary }]}>{t('signIn.skip')}</ThemedText>
              </Pressable>
            </>
          ) : (
            <>
              <View style={[styles.mark, { backgroundColor: theme.tintSoft }]}>
                <SymbolView name="envelope.open.fill" tintColor={theme.tint} size={32} />
              </View>
              <ThemedText style={styles.title}>{t('signIn.checkEmail')}</ThemedText>
              <ThemedText style={styles.subtitle} themeColor="textSecondary">
                {t('signIn.sentCode')} <ThemedText style={{ fontWeight: 700 }}>{email.trim()}</ThemedText>
              </ThemedText>
              <TextInput
                key="code"
                value={code}
                onChangeText={(v) => {
                  const digits = v.replace(/\D/g, '').slice(0, 6);
                  setCode(digits);
                  if (digits.length === 6) verify(digits);
                }}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                placeholder="••••••"
                placeholderTextColor={theme.textTertiary}
                style={[styles.input, styles.codeInput, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
              />
              {busy ? <ActivityIndicator /> : null}
              <Pressable onPress={sendCode} disabled={busy} hitSlop={8} style={{ alignSelf: 'center' }}>
                <ThemedText style={[styles.link, { color: theme.tint }]}>{t('signIn.resend')}</ThemedText>
              </Pressable>
            </>
          )}

          {error ? <ThemedText style={[styles.error, { color: theme.danger }]}>{error}</ThemedText> : null}

          {/* The checkbox carries the agreement; this only says what we collect. */}
          {step === 'start' ? (
            <ThemedText style={styles.legal} themeColor="textTertiary">
              {t('signIn.collect')}
            </ThemedText>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** "I agree to the Terms of Use and Privacy Policy." The links open the pages; tapping anywhere else toggles. */
export function TermsCheckbox({ agreed, onChange }: { agreed: boolean; onChange: (v: boolean) => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!agreed)}
      hitSlop={6}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: agreed }}
      style={styles.agreeRow}>
      <View style={[styles.box, { borderColor: agreed ? theme.tint : theme.textTertiary, backgroundColor: agreed ? theme.tint : 'transparent' }]}>
        {agreed ? <SymbolView name="checkmark" tintColor={theme.onTint} size={13} weight="bold" /> : null}
      </View>
      <ThemedText style={styles.agreeText} themeColor="textSecondary">
        {t('signIn.agreeStart')}{' '}
        <ThemedText style={[styles.agreeText, styles.legalLink]} themeColor="text" onPress={() => WebBrowser.openBrowserAsync(App.termsUrl)}>
          {t('signIn.terms')}
        </ThemedText>{' '}
        {t('signIn.and')}{' '}
        <ThemedText style={[styles.agreeText, styles.legalLink]} themeColor="text" onPress={() => WebBrowser.openBrowserAsync(App.privacyUrl)}>
          {t('signIn.privacy')}
        </ThemedText>
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.two },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two },
  markImage: { width: 60, height: 60, marginBottom: Spacing.two },
  title: { fontSize: 30, lineHeight: 36, fontWeight: 800, letterSpacing: -0.7 },
  subtitle: { fontSize: 16, lineHeight: 23 },
  providers: { gap: Spacing.two + 2, marginTop: Spacing.three },
  appleBtn: { height: 52 },
  googleBtn: { height: 52, borderRadius: Radius.pill, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two + 2 },
  googleG: { fontSize: 20, fontWeight: 800, color: '#4285F4' },
  googleText: { fontSize: 17, fontWeight: 600 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginVertical: Spacing.one },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { fontSize: 13, fontWeight: 600 },
  // letterSpacing 0 on purpose: iOS can keep a text box's earlier spacing (the code box's) unless it's set.
  input: { borderWidth: 1, borderRadius: Radius.lg, paddingHorizontal: Spacing.three, paddingVertical: 15, fontSize: 17, marginTop: Spacing.two, letterSpacing: 0 },
  codeInput: { fontSize: 30, fontWeight: 700, letterSpacing: 12, textAlign: 'center' },
  link: { fontSize: 15, fontWeight: 700 },
  error: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  legal: { fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: Spacing.three },
  legalLink: { textDecorationLine: 'underline', marginTop: 0 },
  agreeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two + 2, marginTop: Spacing.two },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  agreeText: { flex: 1, fontSize: 14, lineHeight: 20 },
  locked: { opacity: 0.45 },
});
