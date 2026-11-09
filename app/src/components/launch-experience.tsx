import * as AppleAuthentication from 'expo-apple-authentication';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedLogo, LOGO_DRIVE_MS } from '@/components/animated-logo';
import { EventArtwork } from '@/components/event-artwork';
import { SignInPanel, TermsCheckbox } from '@/components/sign-in-panel';
import { ThemedText } from '@/components/themed-text';
import { App } from '@/constants/app';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { markLaunchDone } from '@/lib/launch-state';
import { useTheme } from '@/hooks/use-theme';
import { t, useI18n } from '@/i18n';
import { eventText, getEvents, type EventItem } from '@/lib/api';
import { acceptTerms, AuthProviders, sendWelcome, signInWithApple, signInWithGoogle, useAuth } from '@/lib/auth';
import { startOfDay } from '@/lib/dates';

const MARK = require('@/assets/images/logo-mark.png');

/** Splash beats (ms): the tagline rises after the car arrives, the car cruises for a while, then drives off as it fades. */
const TAGLINE_MS = 420;
const CRUISE_HOLD_MS = 1600;
const EXIT_MS = 450;
/** The car starts driving off this long before the fade begins. */
const LEAVE_LEAD_MS = 150;
const LEAVE_AT_S = (LOGO_DRIVE_MS + TAGLINE_MS + CRUISE_HOLD_MS - LEAVE_LEAD_MS) / 1000;

// Survives the re-mount that happens when the language changes, so the splash plays once per launch.
let splashPlayed = false;
let welcomeDismissed = false;

/**
 * Launch sequence drawn above the app: animated splash, then (for signed-out users) a welcome
 * screen with sign-in options. Guests can skip; the app is fully usable without an account.
 */
export function LaunchExperience() {
  const { session, ready } = useAuth();
  const theme = useTheme();
  const [phase, setPhase] = useState<'splash' | 'welcome' | 'done'>(splashPlayed ? 'welcome' : 'splash');
  const [collage, setCollage] = useState<EventItem[]>([]);

  // Load events for the welcome collage while the splash plays.
  useEffect(() => {
    const now = new Date();
    getEvents({ from: now, to: startOfDay(now, 45), limit: 60 })
      .then((events) => {
        const withImages = events.filter((e) => e.image_url);
        const rest = events.filter((e) => !e.image_url && e.category?.slug !== 'government');
        setCollage([...withImages, ...rest].slice(0, 18));
      })
      .catch(() => {});
  }, []);

  const signedIn = ready && !!session;
  if (phase === 'done') return null;

  // What sits under the splash and stays after it: the welcome for someone not signed in, or a plain cover
  // while sign-in is still loading. So the splash fades straight into it and Discover never shows first.
  // Same tree in both phases, so the welcome isn't mounted twice.
  const under = !ready ? (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]} />
  ) : !signedIn && !welcomeDismissed ? (
    <Welcome
      events={collage}
      onDone={() => {
        welcomeDismissed = true;
        setPhase('done');
      }}
    />
  ) : null;
  return (
    <>
      {under}
      {phase === 'splash' ? (
        <Splash
          onDone={() => {
            splashPlayed = true;
            markLaunchDone();
            setPhase('welcome');
          }}
        />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Splash
// ---------------------------------------------------------------------------

function Splash({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  // Keep the latest callback without restarting the animation when the parent re-renders.
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  const [words] = useState(() => new Animated.Value(0));
  const [exit] = useState(() => new Animated.Value(1));
  // Null until Reduce Motion is known, so the logo starts once, either driving in or already parked.
  const [still, setStill] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      setStill(reduce);
      if (reduce) words.setValue(1);
      Animated.sequence([
        // The car drives in and the wordmark rises (AnimatedLogo), then the tagline.
        Animated.delay(reduce ? 0 : LOGO_DRIVE_MS),
        Animated.timing(words, { toValue: 1, duration: TAGLINE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        // The car keeps cruising in the logo, then drives off as the splash fades (AnimatedLogo `leaveAt`).
        Animated.delay(reduce ? 300 : CRUISE_HOLD_MS),
        Animated.timing(exit, { toValue: 0, duration: reduce ? 320 : EXIT_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]).start(() => !cancelled && onDoneRef.current());
    });
    return () => {
      cancelled = true;
    };
  }, [words, exit]);

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.splash, { backgroundColor: theme.background, opacity: exit }]}
      // Our first frame matches the native splash, so hide it now for a seamless hand-off.
      onLayout={() => SplashScreen.hide()}>
      <View style={styles.splashLogo} accessible accessibilityRole="image" accessibilityLabel={App.name}>
        {still !== null ? <AnimatedLogo width={styles.splashLogo.width} still={still} leaveAt={LEAVE_AT_S} /> : null}
      </View>
      <Animated.View
        style={{
          alignItems: 'center',
          opacity: words,
          transform: [{ translateY: words.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
        }}>
        <ThemedText style={styles.tagline} themeColor="textSecondary">
          {t('welcome.tagline')}
        </ThemedText>
      </Animated.View>
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------
// Welcome (Eventbrite-style)
// ---------------------------------------------------------------------------

function Welcome({ events, onDone }: { events: EventItem[]; onDone: () => void }) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const { lang, setLang } = useI18n();
  const [mode, setMode] = useState<'home' | 'email'>('home');
  const [error, setError] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [fadeIn] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(fadeIn, { toValue: 1, duration: 380, useNativeDriver: true }).start();
  }, [fadeIn]);

  const social = async (fn: () => Promise<boolean>) => {
    setError(null);
    try {
      if (await fn()) {
        await acceptTerms(App.termsVersion);
        sendWelcome();
        onDone();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  if (mode === 'email') {
    return (
      <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}>
        <SignInPanel onDone={onDone} onClose={() => setMode('home')} showProviders={false} agreed={agreed} />
      </SafeAreaView>
    );
  }

  return (
    // Solid from the first frame (nothing behind it shows through); only the content fades in.
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fadeIn }]}>
      <Collage events={events} />

      <SafeAreaView edges={['top']} style={styles.topRow} pointerEvents="box-none">
        <Pressable
          onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')}
          style={[styles.langPill, { backgroundColor: 'rgba(255,253,248,0.92)' }]}
          hitSlop={8}>
          <ThemedText style={styles.langText}>{lang === 'ar' ? 'English' : 'العربية'}</ThemedText>
        </Pressable>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: theme.background }]}>
        <Image source={MARK} style={styles.sheetMark} tintColor={theme.logo} contentFit="contain" />
        <ThemedText style={styles.title}>{t('welcome.title')}</ThemedText>
        <ThemedText style={styles.subtitle} themeColor="textSecondary">
          {t('welcome.subtitle')}
        </ThemedText>

        <TermsCheckbox agreed={agreed} onChange={setAgreed} />

        {/* Guests can still browse without agreeing; signing in creates an account, so it waits for the box. */}
        <View style={[styles.buttons, !agreed && styles.locked]} pointerEvents={agreed ? 'auto' : 'none'}>
          {AuthProviders.apple ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={
                scheme === 'dark'
                  ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
              }
              cornerRadius={Radius.pill}
              style={styles.btn}
              onPress={() => social(signInWithApple)}
            />
          ) : null}
          {AuthProviders.google ? (
            <Pressable
              onPress={() => social(signInWithGoogle)}
              style={({ pressed }) => [styles.btn, styles.outlineBtn, { borderColor: theme.border, backgroundColor: theme.surface, opacity: pressed ? 0.85 : 1 }]}>
              <ThemedText style={styles.googleG}>G</ThemedText>
              <ThemedText style={styles.btnText}>{t('signIn.continueGoogle')}</ThemedText>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setMode('email')}
            style={({ pressed }) => [styles.btn, styles.solidBtn, { backgroundColor: theme.tint, opacity: pressed ? 0.88 : 1 }]}>
            <ThemedText style={[styles.btnText, { color: theme.onTint }]}>{t('welcome.continueEmail')}</ThemedText>
          </Pressable>
        </View>

        {error ? <ThemedText style={[styles.error, { color: theme.danger }]}>{error}</ThemedText> : null}

        <Pressable onPress={onDone} hitSlop={10} style={styles.guest}>
          <ThemedText style={styles.guestText} themeColor="textSecondary">
            {t('welcome.guest')}
          </ThemedText>
        </Pressable>
      </SafeAreaView>
      </Animated.View>
    </View>
  );
}

/** Three columns of event cards drifting slowly in alternating directions. */
function Collage({ events }: { events: EventItem[] }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const gap = 10;
  const colWidth = (width - gap * 4) / 3;
  const columns = [0, 1, 2].map((c) => events.filter((_, i) => i % 3 === c));

  return (
    <View style={[styles.collage, { height: height * 0.56 }]} pointerEvents="none">
      <View style={[styles.columns, { gap, paddingHorizontal: gap }]}>
        {columns.map((items, c) => (
          <Column key={c} items={items} width={colWidth} gap={gap} reverse={c === 1} offset={c * 40} />
        ))}
      </View>
      <LinearGradient
        colors={['transparent', theme.background]}
        locations={[0.55, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const HEIGHTS = [170, 220, 150, 200, 180, 240];

function Column({ items, width, gap, reverse, offset }: { items: EventItem[]; width: number; gap: number; reverse: boolean; offset: number }) {
  const [progress] = useState(() => new Animated.Value(0));
  const cards = items.length ? items : [];
  const heights = cards.map((_, i) => HEIGHTS[(i + (reverse ? 2 : 0)) % HEIGHTS.length]);
  const loopHeight = heights.reduce((sum, h) => sum + h + gap, 0);

  useEffect(() => {
    if (!loopHeight) return;
    let anim: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      anim = Animated.loop(
        Animated.timing(progress, { toValue: 1, duration: loopHeight * 45, easing: Easing.linear, useNativeDriver: true }),
      );
      anim.start();
    });
    return () => anim?.stop();
  }, [progress, loopHeight]);

  if (!cards.length) return <View style={{ width }} />;

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: reverse ? [-loopHeight - offset, -offset] : [-offset, -loopHeight - offset],
  });

  // Render the list twice so the loop is seamless.
  return (
    <Animated.View style={{ width, gap, transform: [{ translateY }] }}>
      {[...cards, ...cards].map((e, i) => (
        <EventArtwork key={`${e.id}-${i}`} event={e} iconSize={30} style={[styles.card, { height: heights[i % cards.length] }]}>
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)']} style={styles.cardShade} />
          <ThemedText style={styles.cardTitle} numberOfLines={2}>
            {eventText(e).title}
          </ThemedText>
        </EventArtwork>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  splash: { alignItems: 'center', justifyContent: 'center', gap: Spacing.four, zIndex: 100 },
  // 153 × 172 brand proportions; big enough that the spinning wheels read.
  splashLogo: { width: 196, height: 220 },
  tagline: { fontSize: 16, lineHeight: 22, fontWeight: 500, textAlign: 'center', marginTop: 4 },

  collage: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  columns: { flexDirection: 'row', paddingTop: 54 },
  card: { borderRadius: Radius.lg, justifyContent: 'flex-end' },
  cardShade: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 },
  cardTitle: { color: '#fff', fontSize: 13, lineHeight: 17, fontWeight: 700, padding: 10, letterSpacing: -0.1 },

  topRow: { position: 'absolute', top: 0, start: 0, end: 0, alignItems: 'flex-end', paddingHorizontal: Spacing.three },
  langPill: { marginTop: Spacing.two, paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.pill },
  langText: { fontSize: 14, fontWeight: 600, color: Brand.ink },

  sheet: { position: 'absolute', start: 0, end: 0, bottom: 0, paddingHorizontal: Spacing.four, paddingTop: Spacing.two, gap: Spacing.two },
  sheetMark: { width: 48, height: 48, marginBottom: Spacing.one },
  title: { fontSize: 31, lineHeight: 37, fontWeight: 800, letterSpacing: -0.8 },
  subtitle: { fontSize: 16, lineHeight: 23 },
  buttons: { gap: Spacing.two + 2, marginTop: Spacing.two },
  locked: { opacity: 0.45 },
  btn: { height: 54, borderRadius: Radius.pill },
  solidBtn: { alignItems: 'center', justifyContent: 'center' },
  outlineBtn: { borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two + 2 },
  googleG: { fontSize: 20, fontWeight: 800, color: '#4285F4' },
  btnText: { fontSize: 17, fontWeight: 700 },
  error: { fontSize: 14, textAlign: 'center' },
  guest: { alignSelf: 'center', paddingVertical: Spacing.three },
  guestText: { fontSize: 16, fontWeight: 700, textDecorationLine: 'underline' },
});
