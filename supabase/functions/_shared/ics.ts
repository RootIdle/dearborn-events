// One event as a calendar file (.ics): served by event-ics and attached to the going email.
import { SITE } from './common.ts';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Detroit' }).replace(/-/g, '');

export type IcsEvent = { id: string; title: string; starts_at: string; ends_at: string | null; all_day: boolean; where: string };

export function eventIcs(e: IcsEvent): string {
  const start = new Date(e.starts_at);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Explore Dearborn//EN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.id}@exploredearborn.com`,
    `DTSTAMP:${stamp(new Date())}`,
    ...(e.all_day
      ? [`DTSTART;VALUE=DATE:${day(start.getTime())}`, `DTEND;VALUE=DATE:${day(start.getTime() + 86_400_000)}`]
      : [`DTSTART:${stamp(start)}`, `DTEND:${stamp(e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 2 * 3_600_000))}`]),
    `SUMMARY:${esc(e.title)}`,
    `LOCATION:${esc(e.where)}`,
    `URL:${SITE()}/e/${e.id}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

/** Base64 of UTF-8 text, for an email attachment. */
export function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
