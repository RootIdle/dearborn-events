import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { I18nProvider, t } from '@/i18n';
import { AuthProvider } from '@/lib/auth';
import { SavedProvider } from '@/lib/saved';

export default function RootLayout() {
  return (
    <I18nProvider>
      <AppNavigator />
    </I18nProvider>
  );
}

function AppNavigator() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: Colors[scheme].tint, background: Colors[scheme].background, card: Colors[scheme].background },
  };

  return (
    <AuthProvider>
      <SavedProvider>
        <ThemeProvider value={navTheme}>
          <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="event/[id]" options={{ headerShown: false }} />
            <Stack.Screen name="category/[slug]" options={{ title: '' }} />
            <Stack.Screen name="alerts" options={{ title: t('screens.cityAlerts') }} />
            <Stack.Screen name="sign-in" options={{ presentation: 'modal', headerShown: false }} />
            <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
            <Stack.Screen name="attendees/[id]" options={{ title: t('screens.whosGoing'), presentation: 'formSheet', sheetAllowedDetents: [0.6, 1], sheetGrabberVisible: true }} />
            <Stack.Screen name="edit-profile" options={{ title: t('screens.editProfile'), presentation: 'modal' }} />
            <Stack.Screen name="e/[id]" options={{ headerShown: false }} />
          </Stack>
        </ThemeProvider>
      </SavedProvider>
    </AuthProvider>
  );
}
