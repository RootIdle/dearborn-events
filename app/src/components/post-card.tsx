/**
 * A Circle item or wall post with its one action, plus Report / Mute / Block in the overflow menu
 * (docs/v2-spec 03 Circle: "Each card has one action. Report and hide in the overflow menu").
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import { openEvent, Poster } from '@/components/event-card';
import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { Button, Pill } from '@/components/ui';
import { timeLeft } from '@/lib/time-left';
import { Radius } from '@/constants/theme';
import { getLang, t } from '@/i18n';
import { eventFacts, eventText, type EventItem } from '@/lib/api';
import { formatDayHeading, formatTime, whenLine } from '@/lib/dates';
import { useSaved } from '@/lib/saved';
import { blockUser, deletePost, momentUrl, reportPost, setMute, startPlan, type FeedItem, type Person, type Post, type ReportReason } from '@/lib/social';
import { useTheme } from '@/lib/theme';

function ago(iso: string) {
  return `${formatDayHeading(iso)} · ${formatTime(iso)}`;
}

/** Report, mute or block a person (and delete, for your own posts). */
export function moreMenu(person: Person, post: Pick<Post, 'id' | 'is_mine'> | null, onChanged: () => void) {
  const report = () => {
    if (!post) return;
    const reasons: [ReportReason, string][] = [
      ['spam', t('circle.reasonSpam')],
      ['harassment', t('circle.reasonHarassment')],
      ['inappropriate', t('circle.reasonInappropriate')],
      ['other', t('circle.reasonOther')],
    ];
    Alert.alert(t('circle.report'), undefined, [
      ...reasons.map(([r, label]) => ({ text: label, onPress: () => void reportPost(post.id, r).then(() => Alert.alert(t('circle.reportThanks'))).then(onChanged) })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };
  const options = post?.is_mine
    ? [{ label: t('plan.delete'), destructive: true, run: () => deletePost(post.id).then(onChanged) }]
    : [
        ...(post ? [{ label: t('circle.report'), destructive: false, run: report }] : []),
        { label: t('circle.mute'), destructive: false, run: () => setMute(person.id, true).then(onChanged) },
        { label: t('circle.block'), destructive: true, run: () => blockUser(person.id).then(onChanged) },
      ];
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...options.map((o) => o.label), t('common.cancel')],
        cancelButtonIndex: options.length,
        destructiveButtonIndex: options.findIndex((o) => o.destructive),
      },
      (i) => void options[i]?.run(),
    );
  } else {
    Alert.alert(person.name, undefined, [...options.map((o) => ({ text: o.label, style: o.destructive ? ('destructive' as const) : ('default' as const), onPress: () => void o.run() })), { text: t('common.cancel'), style: 'cancel' }]);
  }
}

function Shell({ person, line, at, children, menu }: { person: Person; line: ReactNode; at: string; children?: ReactNode; menu?: () => void }) {
  const p = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.line }]}>
      <View style={styles.head}>
        <PersonAvatar person={person} />
        <View style={{ flex: 1, gap: 2 }}>
          {line}
          <Text variant="caption" color="muted">
            {ago(at)}
          </Text>
        </View>
        {menu ? (
          <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={t('circle.report')} hitSlop={12} style={styles.more}>
            <SymbolView name="ellipsis" tintColor={p.muted} size={18} />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function MiniEvent({ event }: { event: EventItem }) {
  const p = useTheme();
  return (
    <Pressable onPress={() => openEvent(event.id)} accessibilityRole="button" style={[styles.mini, { backgroundColor: p.bg }]}>
      <Poster event={event} style={{ width: 52, height: 52, borderRadius: 12 }} rounded={false} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {eventText(event).title}
        </Text>
        <Text variant="caption" color="muted" numberOfLines={1}>
          {[eventFacts(event).venue, whenLine(event)].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Pressable>
  );
}

/** One Circle feed item. `events` holds the events items point at. */
export function FeedCard({ item, events, onChanged }: { item: FeedItem; events: Map<string, EventItem>; onChanged: () => void }) {
  const { statuses, setStatus } = useSaved();
  const ev = item.event_id ? events.get(item.event_id) : undefined;
  const who = (
    <Text variant="smallStrong">
      {item.person.name}{' '}
      <Text variant="small" color="soft">
        {item.kind === 'going'
          ? t('circle.isGoingTo')
          : item.kind === 'checkin'
            ? t('circle.checkedIn')
            : item.kind === 'plan'
              ? t('circle.startedPlan')
              : item.kind === 'stamp'
                ? t('circle.earned', { stamp: (getLang() === 'ar' && item.extra?.name_ar) || item.extra?.name || '' })
                : item.kind === 'moment' && ev
                  ? t('circle.posted')
                  : ''}
      </Text>
      {ev && item.kind !== 'going' ? ` ${eventText(ev).title}` : ''}
    </Text>
  );
  const menu = () => moreMenu(item.person, item.kind === 'post' || item.kind === 'moment' ? { id: item.ref!, is_mine: !!item.extra?.is_mine } : null, onChanged);

  if (item.kind === 'post' || item.kind === 'moment') {
    const post = item.extra as Post;
    return (
      <Shell person={item.person} line={who} at={item.at} menu={menu}>
        {item.kind === 'moment' && post.expires_at ? <Pill kind="accent" label={t('circle.momentLeft', { time: timeLeft(post.expires_at) })} /> : null}
        {post.media_path ? <Image source={momentUrl(post.media_path)} style={styles.photo} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
        {post.body ? <Text variant="body">{post.body}</Text> : null}
        {ev ? <MiniEvent event={ev} /> : null}
      </Shell>
    );
  }
  if (item.kind === 'plan') {
    return (
      <Shell person={item.person} line={who} at={item.at}>
        <Text variant="bodyStrong">{item.extra?.title}</Text>
        <Button label={item.extra?.locked ? t('circle.open') : t('plan.vote')} onPress={() => router.push({ pathname: '/plans/[id]', params: { id: item.ref! } })} />
      </Shell>
    );
  }
  if (item.kind === 'stamp') {
    return <Shell person={item.person} line={who} at={item.at} menu={menu} />;
  }
  // going / checkin
  const going = ev ? statuses.get(ev.id) === 'going' : false;
  return (
    <Shell person={item.person} line={who} at={item.at} menu={menu}>
      {ev ? <MiniEvent event={ev} /> : null}
      {ev && item.kind === 'going' ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label={going ? t('ev.youreGoing') : t('circle.imIn')} variant={going ? 'ghost' : 'primary'} onPress={() => setStatus(ev.id, going ? null : 'going')} style={{ flex: 1, paddingHorizontal: 8, minHeight: 46 }} />
          <Button label={t('circle.makePlan')} variant="secondary" onPress={() => startPlan(ev.id)} style={{ flex: 1, paddingHorizontal: 8, minHeight: 46 }} />
        </View>
      ) : ev ? (
        <Button label={t('circle.see')} variant="ghost" onPress={() => openEvent(ev.id)} />
      ) : null}
    </Shell>
  );
}

/** A wall post (event walls and /posts/{id}). */
export function PostCard({ post, onChanged, pinAction }: { post: Post; onChanged: () => void; pinAction?: ReactNode }) {
  const p = useTheme();
  return (
    <Shell
      person={post.author}
      line={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text variant="smallStrong">{post.author.name}</Text>
          {post.pinned ? <SymbolView name="pin.fill" tintColor={p.accentText} size={12} /> : null}
        </View>
      }
      at={post.created_at}
      menu={() => moreMenu(post.author, post, onChanged)}>
      {post.media_path ? <Image source={momentUrl(post.media_path)} style={styles.photo} contentFit="cover" /> : null}
      {post.body ? <Text variant="body">{post.body}</Text> : null}
      {pinAction}
    </Shell>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.card, borderWidth: 1, padding: 16, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  more: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 14 },
});
