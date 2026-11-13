/**
 * Ask before throwing away what someone typed: going back (button or swipe) from a screen with unsaved text shows
 * "Discard your changes?". Call `allow()` right before leaving on purpose (after saving or posting).
 */
import { useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';

import { t } from '@/i18n';

export function useConfirmLeave(dirty: boolean) {
  const navigation = useNavigation();
  const allowed = useRef(false);
  usePreventRemove(dirty, ({ data }) => {
    if (allowed.current) {
      navigation.dispatch(data.action);
      return;
    }
    Alert.alert(t('common.discardTitle'), t('common.discardMsg'), [
      { text: t('common.keepEditing'), style: 'cancel' },
      { text: t('common.discard'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  return useCallback(() => {
    allowed.current = true;
  }, []);
}
