import * as Haptics from 'expo-haptics';
import { ActionSheetIOS, Alert, Linking, Platform } from 'react-native';

import { t } from '@/i18n';
import { eventText, type EventItem, type EventSession } from '@/lib/api';
import { calendarDates, formatSessionLine } from '@/lib/dates';

type CalendarModule = typeof import('expo-calendar');
type LegacyCalendarModule = typeof import('expo-calendar/legacy');

/** expo-calendar is native; load it lazily so a missing module never crashes the screen. */
function load<T>(get: () => T): T | null {
  try {
    return get();
  } catch {
    return null;
  }
}

function details(e: EventItem) {
  const start = new Date(e.starts_at);
  return {
    title: eventText(e).title,
    startDate: start,
    endDate: e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 3_600_000),
    allDay: e.all_day,
    location: e.location_text ?? undefined,
    url: e.url ?? undefined,
    timeZone: 'America/Detroit',
  };
}

function googleCalendarUrl(e: EventItem): string {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const d = details(e);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: d.title,
    dates: `${stamp(d.startDate)}/${stamp(d.endDate)}`,
    location: d.location ?? '',
    ctz: 'America/Detroit',
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Saves straight into the default calendar (write-only access: we never read the user's calendar). */
async function saveToDefaultCalendar(e: EventItem): Promise<boolean> {
  // App builds: the current API.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Calendar = load(() => require('expo-calendar') as CalendarModule);
  if (Calendar) {
    try {
      const { granted } = await Calendar.requestCalendarPermissions(true);
      if (!granted) return false;
      await Calendar.getDefaultCalendarSync().createEvent(details(e));
      return true;
    } catch {
      // Expo Go ships a stub of the current API; try the legacy one below.
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Legacy = load(() => require('expo-calendar/legacy') as LegacyCalendarModule);
  if (!Legacy) return false;
  const { granted } = await Legacy.requestCalendarPermissionsAsync();
  if (!granted) return false;
  const calendar = await Legacy.getDefaultCalendarAsync();
  await Legacy.createEventAsync(calendar.id, details(e));
  return true;
}

/**
 * Adds an event to the calendar. An event on several dates asks which one (the next one first);
 * one date, or only one still ahead, is added straight away.
 */
export function addToCalendar(e: EventItem): void {
  const dates = calendarDates(e);
  if (dates.length < 2) {
    void addOne(dates.length ? asOf(e, dates[0]) : e);
    return;
  }
  const lines = dates.map(formatSessionLine);
  const pick = (i: number) => void addOne(asOf(e, dates[i]));
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: t('event.pickDateTitle'), message: eventText(e).title, options: [...lines, t('common.cancel')], cancelButtonIndex: lines.length },
      (i) => {
        if (i < lines.length) pick(i);
      },
    );
    return;
  }
  // Android alerts hold three buttons: the next two dates.
  Alert.alert(t('event.pickDateTitle'), eventText(e).title, [
    ...lines.slice(0, 2).map((text, i) => ({ text, onPress: () => pick(i) })),
    { text: t('common.cancel'), style: 'cancel' as const },
  ]);
}

/** The event on one of its dates. */
function asOf(e: EventItem, s: EventSession): EventItem {
  return { ...e, starts_at: s.starts_at, ends_at: s.ends_at, all_day: s.all_day, location_text: s.location ?? e.location_text };
}

/** One tap: the event lands in the phone's default calendar, with a short confirmation. */
async function addOne(e: EventItem): Promise<void> {
  if (Platform.OS === 'ios') {
    try {
      if (await saveToDefaultCalendar(e)) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        Alert.alert(t('event.addedTitle'), t('event.addedMsg', { title: eventText(e).title }));
        return;
      }
      Alert.alert(t('event.calendarDeniedTitle'), t('event.calendarDeniedMsg'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('event.openSettings'), onPress: () => Linking.openSettings() },
      ]);
      return;
    } catch {
      // fall through to the web fallback
    }
  }
  await Linking.openURL(googleCalendarUrl(e));
}
