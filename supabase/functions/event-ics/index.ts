// A public event as a calendar file (linked from the site). Reads only published event details.
import { serviceClient } from '../_shared/common.ts';
import { eventIcs } from '../_shared/ics.ts';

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
  const venue = e.venue as unknown as { name: string; address: string | null } | null;
  const body = eventIcs({ id: e.id, title: e.title, starts_at: d.starts_at, ends_at: d.ends_at, all_day: d.all_day, where: venue?.address ?? e.location_text ?? '' });
  return new Response(body, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="event.ics"' },
  });
});
