/**
 * Ask before throwing away what someone typed: going back (button or swipe) from a screen with unsaved text shows
 * "Discard your changes?". To leave on purpose (after saving or posting), call `leave(() => router.back())`: the
 * guard comes off first and the navigation runs after, so it's never blocked or re-sent. (Re-sending a blocked
 * router.replace from the guard is what crashed Create plan.)
 */
import { useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { t } from '@/i18n';

export function useConfirmLeave(dirty: boolean) {
  const navigation = useNavigation();
  const [leaving, setLeaving] = useState(false);
  const next = useRef<(() => void) | null>(null);
  usePreventRemove(dirty && !leaving, ({ data }) => {
    Alert.alert(t('common.discardTitle'), t('common.discardMsg'), [
      { text: t('common.keepEditing'), style: 'cancel' },
      { text: t('common.discard'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  // Runs after the guard is off (its effect is set up before this one, so it updates first).
  useEffect(() => {
    if (!leaving || !next.current) return;
    const go = next.current;
    next.current = null;
    go();
  }, [leaving]);
  return useCallback((go: () => void) => {
    next.current = go;
    setLeaving(true);
  }, []);
}
