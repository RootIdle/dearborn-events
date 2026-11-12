import { Share } from 'react-native';

import { App } from '@/constants/app';
import { eventFacts, eventText, type EventItem } from '@/lib/api';
import { runLine, whenLine } from '@/lib/dates';

/** The event's web page (exploredearborn.com/e/<id>): opens the app when it's installed, the page otherwise. */
export function eventLink(id: string): string {
  return `https://${App.appDomain}/e/${id}`;
}

/** The share sheet with the event's name, when, where and link. Date TBA events say so. */
export function shareEvent(e: EventItem) {
  const url = eventLink(e.id);
  const message = [eventText(e).title, runLine(e) ?? whenLine(e), eventFacts(e).venue, url].filter(Boolean).join('\n');
  // iOS shows `url` as a rich link preview; Android only reads `message`.
  Share.share({ message, url }).catch(() => {});
}
