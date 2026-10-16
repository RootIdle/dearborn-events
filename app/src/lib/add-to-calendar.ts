import { Linking, Platform } from 'react-native';

import { eventText, type EventItem } from '@/lib/api';

type CalendarModule = typeof import('expo-calendar');

/** expo-calendar is a native module that isn't in Expo Go; load it lazily so the app still runs there. */
function loadCalendar(): CalendarModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-calendar') as CalendarModule;
  } catch {
    return null;
  }
}

function googleCalendarUrl(e: EventItem): string {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const start = new Date(e.starts_at);
  const end = e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 3_600_000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: eventText(e).title,
    dates: `${stamp(start)}/${stamp(end)}`,
    details: eventText(e).description ?? '',
    location: e.location_text ?? '',
    ctz: 'America/Detroit',
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Opens the system "new event" sheet pre-filled; falls back to a Google Calendar link. */
export async function addToCalendar(e: EventItem): Promise<void> {
  const Calendar = Platform.OS === 'ios' ? loadCalendar() : null;
  if (Calendar) {
    try {
      const { granted } = await Calendar.requestCalendarPermissions(true);
      if (granted) {
        await Calendar.getDefaultCalendarSync().addEventWithForm({
          title: eventText(e).title,
          startDate: new Date(e.starts_at),
          endDate: e.ends_at ? new Date(e.ends_at) : new Date(new Date(e.starts_at).getTime() + 3_600_000),
          allDay: e.all_day,
          location: e.location_text ?? undefined,
          notes: eventText(e).description ?? undefined,
          url: e.url ?? undefined,
        });
        return;
      }
    } catch {
      // fall through to the web fallback
    }
  }
  await Linking.openURL(googleCalendarUrl(e));
}
