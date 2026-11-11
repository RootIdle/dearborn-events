/** One post or Moment (/posts/{id}), opened from a push, an email or the Circle's Moments row. */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';

import { PostCard } from '@/components/post-card';
import { Skeleton, StateMessage } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAsync } from '@/hooks/use-async';
import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';
import type { Post } from '@/lib/social';
import { useTheme } from '@/lib/theme';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useTheme();
  const { data, loading, refresh } = useAsync(async () => {
    const { data: post, error } = await supabase.rpc('get_post', { p_post: id });
    if (error) throw new Error(error.message);
    return (post as Post | null) ?? null;
  }, [id]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ padding: Spacing.gutter }} contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: t('circle.title') }} />
      {loading ? <Skeleton height={240} /> : data ? <PostCard post={data} onChanged={() => (refresh(), router.back())} /> : <StateMessage title={t('states.empty')} icon="eye.slash" />}
    </ScrollView>
  );
}
