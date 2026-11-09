// The "iCal" link in the going email: a public event as a calendar file. Reads only published event details.
import { serviceClient, SITE } from '../_shared/common.ts';

const ics = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const day = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Detroit' }).replace(/-/g, '');

type Session = { starts_at: string; ends_at: string | null; all_day: boolean; status: string };

Deno.serve(async (req) => {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const { data: e } = await serviceClient()
    .from('events')
    .select('id, title, starts_at, ends_at, all_day, location_text, sessions, hidden, venue:venues(name, address)')
    .eq('id', id)
    .maybeSingle();
  if (!e || e.hidden) return new Response('Not found', { status: 404 });

  const sessions = (e.sessions ?? []) as Session[];
  const d = sessions.find((s) => s.status !== 'cancelled' && new Date(s.ends_at ?? s.starts_at).getTime() > Date.now()) ?? e;
  const start = new Date(d.starts_at);
  const venue = e.venue as unknown as { name: string; address: string | null } | null;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Explore Dearborn//EN',
    'BEGIN:VEVENT',
    `UID:${e.id}@exploredearborn.com`,
    `DTSTAMP:${stamp(new Date())}`,
    ...(d.all_day
      ? [`DTSTART;VALUE=DATE:${day(start.getTime())}`, `DTEND;VALUE=DATE:${day(start.getTime() + 86_400_000)}`]
      : [`DTSTART:${stamp(start)}`, `DTEND:${stamp(d.ends_at ? new Date(d.ends_at) : new Date(start.getTime() + 2 * 3_600_000))}`]),
    `SUMMARY:${ics(e.title)}`,
    `LOCATION:${ics(venue?.address ?? e.location_text ?? '')}`,
    `URL:${SITE()}/e/${e.id}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return new Response(lines.join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="event.ics"' },
  });
});
