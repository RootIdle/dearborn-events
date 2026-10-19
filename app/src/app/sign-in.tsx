import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignInPanel } from '@/components/sign-in-panel';
import { useTheme } from '@/hooks/use-theme';

/** Sign-in sheet, opened when a signed-out user tries to save or RSVP. */
export default function SignInScreen() {
  const theme = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <SignInPanel onDone={() => router.back()} onClose={() => router.back()} />
    </SafeAreaView>
  );
}
