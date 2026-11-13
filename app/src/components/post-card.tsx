/**
 * Circle cards in a familiar social layout: edge-to-edge cards with the person, the time and who can see it on
 * top; the post's text and photo; an event shown as a large preview; a like count; and an action bar (Like, and
 * the action that fits: I'm in, Make it a plan, Vote, Share). Report, Mute and Block are in the "…" menu.
 */
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { openEvent, Poster } from '@/components/event-card';
import { HEART } from '@/components/like-button';
import { PersonAvatar } from '@/components/person-row';
import { Text } from '@/components/themed-text';
import { Pill } from '@/components/ui';
import { getLang, t } from '@/i18n';
import { eventFacts, eventText, type EventItem } from '@/lib/api';
import { formatDayHeading, formatTime, whenLine } from '@/lib/dates';
import { useSaved } from '@/lib/saved';
import { shareEvent } from '@/lib/share';
import { blockUser, deletePost, momentUrl, reportPost, setMute, startPlan, togglePostLike, type FeedItem, type Person, type Post, type ReportReason } from '@/lib/social';
import { attempt, showFailure } from '@/lib/failure';
import { useTheme } from '@/lib/theme';
import { timeLeft } from '@/lib/time-left';

/** "Just now", "12m", "3h", or the day and time. */
function when(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return t('social.now');
  if (mins < 60) return t('social.mins', { count: mins });
  if (mins < 24 * 60) return t('social.hours', { count: Math.round(mins / 60) });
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
      ...reasons.map(([r, label]) => ({
        text: label,
        onPress: () =>
          void reportPost(post.id, r).then(() => {
            Alert.alert(t('circle.reportThanks'));
            onChanged();
          }, showFailure),
      })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };
  const options = post?.is_mine
    ? [
        {
          label: t('social.deletePost'),
          destructive: true,
          run: () =>
            Alert.alert(t('social.deleteConfirm'), t('social.deleteConfirmMsg'), [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('social.deletePost'), style: 'destructive', onPress: () => void attempt(deletePost(post.id)).then(onChanged) },
            ]),
        },
      ]
    : [
        ...(post ? [{ label: t('circle.report'), destructive: false, run: report }] : []),
        { label: t('circle.mute'), destructive: false, run: () => attempt(setMute(person.id, true)).then(onChanged) },
        { label: t('circle.block'), destructive: true, run: () => attempt(blockUser(person.id)).then(onChanged) },
      ];
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { options: [...options.map((o) => o.label), t('common.cancel')], cancelButtonIndex: options.length, destructiveButtonIndex: options.findIndex((o) => o.destructive) },
      (i) => void options[i]?.run(),
    );
  } else {
    Alert.alert(person.name, undefined, [...options.map((o) => ({ text: o.label, style: o.destructive ? ('destructive' as const) : ('default' as const), onPress: () => void o.run() })), { text: t('common.cancel'), style: 'cancel' }]);
  }
}

/** Person, what they did, when and who can see it, and the "…" menu. */
function Header({ person, action, at, menu, scope }: { person: Person; action?: string; at: string; menu?: () => void; scope: 'friends' | 'attendees' }) {
  const p = useTheme();
  return (
    <View style={styles.header}>
      <PersonAvatar person={person} size={42} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {person.name}
          {action ? (
            <Text variant="body" color="soft">
              {' '}
              {action}
            </Text>
          ) : null}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant="caption" color="muted">
            {when(at)} ·
          </Text>
          <SymbolView name={scope === 'friends' ? 'person.2.fill' : 'ticket.fill'} tintColor={p.muted} size={11} />
          <Text variant="caption" color="muted">
            {scope === 'friends' ? t('social.friends') : t('ev.wallAttendees')}
          </Text>
        </View>
      </View>
      {menu ? (
        <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={t('social.more')} hitSlop={12} style={styles.more}>
          <SymbolView name="ellipsis" tintColor={p.muted} size={20} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** One button in the action bar. */
function Action({ icon, label, onPress, active, color }: { icon: SFSymbol; label: string; onPress: () => void; active?: boolean; color?: string }) {
  const p = useTheme();
  const c = color ?? (active ? p.accentText : p.soft);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }} style={({ pressed }) => [styles.action, pressed && { backgroundColor: p.chip }]}>
      <SymbolView name={icon} tintColor={c} size={18} />
      <Text variant="smallStrong" style={{ color: c }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
        {label}
      </Text>
    </Pressable>
  );
}

function ActionBar({ children }: { children: ReactNode }) {
  const p = useTheme();
  return <View style={[styles.actions, { borderTopColor: p.line }]}>{children}</View>;
}

/** Like on a post: shows at once, rolls back if the server says no. */
function useLike(post: Post) {
  const [liked, setLiked] = useState(!!post.liked);
  const [count, setCount] = useState(post.like_count ?? 0);
  const toggle = () => {
    const next = !liked;
    setLiked(next);
    setCount((n) => Math.max(0, n + (next ? 1 : -1)));
    if (next) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    togglePostLike(post.id).catch(() => {
      setLiked(!next);
      setCount((n) => Math.max(0, n + (next ? -1 : 1)));
    });
  };
  return { liked, count, toggle };
}

function LikeCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <View style={styles.counts}>
      <View style={[styles.heartDot, { backgroundColor: HEART }]}>
        <SymbolView name="heart.fill" tintColor="#FFFFFF" size={10} />
      </View>
      <Text variant="caption" color="muted">
        {t('cards.likes', { count })}
      </Text>
    </View>
  );
}

/** The event a post is about, as a big preview (photo or artwork, when, title, where). */
function EventPreview({ event }: { event: EventItem }) {
  const p = useTheme();
  return (
    <Pressable onPress={() => openEvent(event.id)} accessibilityRole="button" accessibilityLabel={eventText(event).title} style={{ backgroundColor: p.chip }}>
      <Poster event={event} style={{ height: 180 }} rounded={false} />
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 3 }}>
        <Text variant="eyebrow" color="muted" numberOfLines={1}>
          {whenLine(event).toLocaleUpperCase()}
        </Text>
        <Text variant="bodyStrong" numberOfLines={2}>
          {eventText(event).title}
        </Text>
        {eventFacts(event).venue ? (
          <Text variant="caption" color="muted" numberOfLines={1}>
            {eventFacts(event).venue}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function PostBody({ post, big, by }: { post: Post; big?: boolean; by: string }) {
  return (
    <>
      {post.body ? (
        <Text variant={big && !post.media_path && post.body.length < 90 ? 'headline' : 'body'} style={styles.text}>
          {post.body}
        </Text>
      ) : null}
      {post.media_path ? <Image source={momentUrl(post.media_path)} style={styles.photo} contentFit="cover" accessibilityIgnoresInvertColors accessible accessibilityRole="image" accessibilityLabel={t('social.photoBy', { name: by })} /> : null}
    </>
  );
}

function Card({ children }: { children: ReactNode }) {
  const p = useTheme();
  return <View style={[styles.card, { backgroundColor: p.card }]}>{children}</View>;
}

/** A post or Moment (Circle) with Like and Share. */
function PostItem({ item, events, onChanged }: { item: FeedItem; events: Map<string, EventItem>; onChanged: () => void }) {
  const post = item.extra as Post;
  const like = useLike(post);
  const ev = item.event_id ? events.get(item.event_id) : undefined;
  return (
    <Card>
      <Header
        person={item.person}
        at={item.at}
        scope="friends"
        action={ev ? `${t('circle.atEvent')} ${eventText(ev).title}` : undefined}
        menu={() => moreMenu(item.person, { id: post.id, is_mine: post.is_mine }, onChanged)}
      />
      {item.kind === 'moment' && post.expires_at ? (
        <View style={styles.pad}>
          <Pill kind="accent" label={t('circle.momentLeft', { time: timeLeft(post.expires_at) })} />
        </View>
      ) : null}
      <PostBody post={post} big by={item.person.name} />
      <LikeCount count={like.count} />
      <ActionBar>
        <Action icon={like.liked ? 'heart.fill' : 'heart'} label={t('social.like')} onPress={like.toggle} active={like.liked} color={like.liked ? HEART : undefined} />
        <Action icon="square.and.arrow.up" label={t('ev.share')} onPress={() => (ev ? shareEvent(ev) : Share.share({ message: post.body ?? '' }).catch(() => {}))} />
      </ActionBar>
    </Card>
  );
}

/** One Circle feed item. `events` holds the events items point at. */
export function FeedCard({ item, events, onChanged }: { item: FeedItem; events: Map<string, EventItem>; onChanged: () => void }) {
  const p = useTheme();
  const { statuses, setStatus } = useSaved();
  if (item.kind === 'post' || item.kind === 'moment') return <PostItem item={item} events={events} onChanged={onChanged} />;
  const ev = item.event_id ? events.get(item.event_id) : undefined;
  const menu = () => moreMenu(item.person, null, onChanged);

  if (item.kind === 'plan') {
    return (
      <Card>
        <Header person={item.person} at={item.at} scope="friends" action={t('circle.startedPlan')} menu={menu} />
        <View style={[styles.planBox, { backgroundColor: p.accent }]}>
          <SymbolView name="person.3.fill" tintColor={p.onAccent} size={26} />
          <View style={{ flex: 1 }}>
            <Text variant="eyebrow" style={{ color: p.onAccent }}>
              {t('plan.title').toLocaleUpperCase()}
            </Text>
            <Text variant="headline" style={{ color: p.onAccent }} numberOfLines={2}>
              {item.extra?.title}
            </Text>
          </View>
        </View>
        <ActionBar>
          <Action
            icon={item.extra?.locked ? 'checkmark.circle' : 'hand.raised'}
            label={item.extra?.locked ? t('circle.open') : t('plan.vote')}
            onPress={() => router.push({ pathname: '/plans/[id]', params: { id: item.ref! } })}
          />
        </ActionBar>
      </Card>
    );
  }

  if (item.kind === 'stamp') {
    const name = (getLang() === 'ar' && item.extra?.name_ar) || item.extra?.name || '';
    return (
      <Card>
        <Header person={item.person} at={item.at} scope="friends" action={t('circle.earnedStamp')} menu={menu} />
        <View style={[styles.stamp, { backgroundColor: p.chip }]}>
          <View style={[styles.stampDisc, { backgroundColor: p.accent }]}>
            <SymbolView name="seal.fill" tintColor={p.onAccent} size={34} />
          </View>
          <Text variant="headline" style={{ textAlign: 'center' }}>
            {name}
          </Text>
          <Text variant="caption" color="muted">
            {t('me.passport')}
          </Text>
        </View>
      </Card>
    );
  }

  // Going to, or checked in at, an event.
  const going = ev ? statuses.get(ev.id) === 'going' : false;
  return (
    <Card>
      <Header person={item.person} at={item.at} scope="friends" action={item.kind === 'going' ? t('circle.isGoingTo') : t('circle.checkedIn')} menu={menu} />
      {ev ? <EventPreview event={ev} /> : null}
      {ev ? (
        <ActionBar>
          {item.kind === 'going' ? (
            <Action icon={going ? 'checkmark.circle.fill' : 'plus.circle'} label={going ? t('ev.youreGoing') : t('circle.imIn')} onPress={() => setStatus(ev.id, going ? null : 'going')} active={going} />
          ) : (
            <Action icon="info.circle" label={t('circle.see')} onPress={() => openEvent(ev.id)} />
          )}
          <Action icon="person.3" label={t('circle.makePlan')} onPress={() => startPlan(ev.id)} />
          <Action icon="square.and.arrow.up" label={t('ev.share')} onPress={() => shareEvent(ev)} />
        </ActionBar>
      ) : null}
    </Card>
  );
}

/** A wall post (event walls and /posts/{id}). */
export function PostCard({ post, onChanged, pinAction }: { post: Post; onChanged: () => void; pinAction?: ReactNode }) {
  const p = useTheme();
  const like = useLike(post);
  return (
    <Card>
      <Header
        person={post.author}
        at={post.created_at}
        scope={post.scope === 'event_wall' ? 'attendees' : 'friends'}
        action={post.pinned ? `· ${t('host.pinned')}` : undefined}
        menu={() => moreMenu(post.author, post, onChanged)}
      />
      <PostBody post={post} by={post.author.name} />
      <LikeCount count={like.count} />
      <ActionBar>
        <Action icon={like.liked ? 'heart.fill' : 'heart'} label={t('social.like')} onPress={like.toggle} active={like.liked} color={like.liked ? HEART : undefined} />
      </ActionBar>
      {pinAction ? <View style={[styles.pad, { paddingBottom: 12, borderTopWidth: 1, borderTopColor: p.line, paddingTop: 10 }]}>{pinAction}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, marginBottom: 10 },
  more: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  pad: { paddingHorizontal: 16, marginBottom: 10 },
  text: { paddingHorizontal: 16, marginBottom: 12 },
  photo: { width: '100%', aspectRatio: 4 / 5, marginBottom: 2 },
  counts: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 10 },
  heartDot: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', marginTop: 10, marginHorizontal: 12, borderTopWidth: 1, paddingVertical: 4 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: 8, paddingHorizontal: 4 },
  planBox: { marginHorizontal: 16, borderRadius: 14, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  stamp: { marginHorizontal: 16, marginBottom: 14, borderRadius: 14, paddingVertical: 22, alignItems: 'center', gap: 6 },
  stampDisc: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
});
