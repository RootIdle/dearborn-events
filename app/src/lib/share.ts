import * as Linking from 'expo-linking';
import { Share } from 'react-native';

import { App } from '@/constants/app';
import { eventText, type EventItem } from '@/lib/api';
import { formatEventWhen, formatLongDate } from '@/lib/dates';

/**
 * Link that opens the event. Uses the website once `App.webUrl` is set (universal link + web fallback);
 * until then it's an app link (exploredearborn://e/<id>, or exp://… in Expo Go).
 */
export function eventLink(id: string): string {
  return App.webUrl ? `${App.webUrl}/e/${id}` : Linking.createURL(`e/${id}`);
}

export function shareEvent(e: EventItem) {
  const url = eventLink(e.id);
  const where = e.venue?.name ?? e.location_text?.split(',')[0];
  const message = [
    eventText(e).title,
    `${formatLongDate(e.starts_at)} · ${formatEventWhen(e)}`,
    where,
    url,
  ]
    .filter(Boolean)
    .join('\n');
  // iOS shows `url` as a rich link preview; Android only reads `message`.
  Share.share({ message, url }).catch(() => {});
}
