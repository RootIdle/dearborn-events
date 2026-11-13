/** People you blocked: they can't see you and you can't see them. Unblock any of them here. */
import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';

import { PersonRow } from '@/components/person-row';
import { Button, Skeleton, StateMessage } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { getMyPeople, unblockUser } from '@/lib/social';
import { attempt } from '@/lib/failure';
import { useTheme } from '@/lib/theme';

export default function Blocked() {
  const p = useTheme();
  const { data, loading, error, refresh, reload } = useAsync(() => getMyPeople(), []);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ padding: Spacing.gutter, gap: 10 }} contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: t('settings.blockedPeople') }} />
      {loading && !data ? (
        <Skeleton height={64} />
      ) : error && !data ? (
        <StateMessage title={t('states.loadError')} action={t('states.retry')} onAction={refresh} icon="wifi.exclamationmark" />
      ) : data?.blocked.length ? (
        data.blocked.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            right={<Button label={t('circle.unblock')} variant="secondary" onPress={() => void attempt(unblockUser(person.id)).then(reload)} style={{ minHeight: 44, paddingHorizontal: 14 }} />}
          />
        ))
      ) : (
        <StateMessage title={t('settings.blockedEmpty')} icon="hand.raised" />
      )}
    </ScrollView>
  );
}
