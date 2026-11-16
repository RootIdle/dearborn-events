import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider as NavThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect } from 'react';
import { View } from 'react-native';

import { LaunchDrive } from '@/components/launch-drive';
import { BrandFonts, fontFamilyFor } from '@/constants/fonts';
import { getLang, I18nProvider, t } from '@/i18n';
import { trackAppOpens } from '@/lib/activity';
import { AuthProvider, useAuth } from '@/lib/auth';
import { refreshRegistration, startNotifications } from '@/lib/notifications';
import { isOnboarded } from '@/lib/onboarding';
import { LikesProvider } from '@/lib/likes';
import { SavedProvider } from '@/lib/saved';
import { ThemeProvider, useTheme } from '@/lib/theme';

// Links that open the app straight onto a screen (an invite, an event) always have the tabs underneath, so Back
// and every button on that screen have somewhere to go.
export const unstable_settings = { anchor: '(tabs)' };

SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 250, fade: true });

export default function RootLayout() {
  // The native splash stays up until the fonts are ready, so text never flashes in the system font.
  const [fontsLoaded, fontError] = useFonts(BrandFonts);
  if (!fontsLoaded && !fontError) return null;

  return (
    <I18nProvider>
      <ThemeProvider>
        <AppNavigator />
      </ThemeProvider>
    </I18nProvider>
  );
}

function AppNavigator() {
  const p = useTheme();
  // Daily active-device count for the admin dashboard (anonymous; see lib/activity).
  useEffect(() => trackAppOpens(), []);
  // Push: open the screen a notification names; keep this device's registration fresh.
  useEffect(() => startNotifications(), []);
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  // After the opening drive: until onboarding is finished or skipped, the app opens on it (and resumes its step after a language switch).
  const launched = useCallback(() => {
    isOnboarded().then((done) => {
      if (!done) router.push('/onboarding');
    });
  }, []);

  const base = p.dark ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, primary: p.accentText, background: p.bg, card: p.bg, text: p.text, border: p.line } };
  const header = { headerBackButtonDisplayMode: 'minimal' as const, headerShadowVisible: false, headerTintColor: p.text, headerStyle: { backgroundColor: p.bg } };

  return (
    <AuthProvider>
      <SavedProvider>
        <LikesProvider>
        <PushAccountLink />
        <NavThemeProvider value={navTheme}>
          <View style={{ flex: 1, backgroundColor: p.bg }}>
            <StatusBar style={p.dark ? 'light' : 'dark'} />
            <Stack screenOptions={{ ...header, headerTitleStyle: { fontFamily: fontFamilyFor(600, getLang() === 'ar') } }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="event/[id]" options={{ headerShown: false }} />
              <Stack.Screen name="events/[id]" options={{ headerShown: false }} />
              <Stack.Screen name="e/[id]" options={{ headerShown: false }} />
              <Stack.Screen name="trending" options={{ title: t('trending.title') }} />
              <Stack.Screen name="collections/[key]" options={{ title: '' }} />
              <Stack.Screen name="search" options={{ title: t('search.title') }} />
              <Stack.Screen name="activity" options={{ title: t('activity.title') }} />
              <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
              <Stack.Screen name="blocked" options={{ title: t('settings.blockedPeople') }} />
              <Stack.Screen name="notifications" options={{ title: t('notif.title') }} />
              <Stack.Screen name="onboarding" options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }} />
              <Stack.Screen name="sign-in" options={{ presentation: 'modal', headerShown: false }} />
              <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
              <Stack.Screen name="i/[code]" options={{ title: t('cir.title') }} />
              <Stack.Screen name="check-in" options={{ title: t('places.title') }} />
              <Stack.Screen name="edit-profile" options={{ title: t('me.editProfile'), presentation: 'modal' }} />
            </Stack>
            <LaunchDrive dark={p.dark} onDone={launched} />
          </View>
        </NavThemeProvider>
        </LikesProvider>
      </SavedProvider>
    </AuthProvider>
  );
}

/** When someone signs in or out, re-link this device's notifications to that account. */
function PushAccountLink() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => refreshRegistration(), [userId]);
  return null;
}
