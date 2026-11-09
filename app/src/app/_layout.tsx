import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Appearance, Platform, View } from 'react-native';

import { LaunchExperience } from '@/components/launch-experience';
import { BrandFonts, fontFamilyFor } from '@/constants/fonts';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { restoreAppearance } from '@/lib/appearance';

import { Colors } from '@/constants/theme';
import { getLang, I18nProvider, t } from '@/i18n';
import { trackAppOpens } from '@/lib/activity';
import { refreshRegistration, startNotifications } from '@/lib/notifications';
import { AuthProvider, useAuth } from '@/lib/auth';
import { LikesProvider } from '@/lib/likes';
import { SavedProvider } from '@/lib/saved';

// Light theme only: also tell iOS/Android to draw system UI (tab bar, alerts, keyboard) in light style.
if (Platform.OS !== 'web') Appearance.setColorScheme('light');

// Keep the native splash up until our animated splash takes over (it hides it on first layout).
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 250, fade: true });

export default function RootLayout() {
  // The native splash stays up until the brand fonts are ready, so text never flashes in the system font.
  const [fontsLoaded, fontError] = useFonts(BrandFonts);
  if (!fontsLoaded && !fontError) return null;

  return (
    <I18nProvider>
      <AppNavigator />
    </I18nProvider>
  );
}

function AppNavigator() {
  // Daily active-device count for the admin dashboard (anonymous; see lib/activity).
  useEffect(() => trackAppOpens(), []);
  // Light or dark, if the person chose one in Profile.
  useEffect(() => void restoreAppearance(), []);
  // Push: open the event when a notification is tapped; keep this device's registration fresh.
  useEffect(() => startNotifications(), []);
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: Colors[scheme].tint, background: Colors[scheme].background, card: Colors[scheme].background },
  };

  return (
    <AuthProvider>
      <SavedProvider>
        <LikesProvider>
        <PushAccountLink />
        <ThemeProvider value={navTheme}>
          <View style={{ flex: 1 }}>
          <StatusBar style="auto" />
          <Stack
            screenOptions={{
              headerBackButtonDisplayMode: 'minimal',
              headerShadowVisible: false,
              headerTitleStyle: { fontFamily: fontFamilyFor(600, getLang() === 'ar') },
            }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="event/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="category/[slug]" options={{ title: '' }} />
            <Stack.Screen name="alerts" options={{ title: t('screens.cityAlerts') }} />
            <Stack.Screen name="notifications" options={{ title: t('screens.notifications') }} />
            <Stack.Screen name="sign-in" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
            <Stack.Screen name="attendees/[id]" options={{ title: t('screens.whosGoing'), presentation: 'formSheet', sheetAllowedDetents: [0.6, 1], sheetGrabberVisible: true }} />
            <Stack.Screen name="edit-profile" options={{ title: t('screens.editProfile'), presentation: 'modal' }} />
            <Stack.Screen name="e/[id]" options={{ headerShown: false }} />
          </Stack>
          <LaunchExperience />
          </View>
        </ThemeProvider>
        </LikesProvider>
      </SavedProvider>
    </AuthProvider>
  );
}

/** When someone signs in or out, re-link this device's notifications to that account (for saves and RSVPs). */
function PushAccountLink() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => refreshRegistration(), [userId]);
  return null;
}
