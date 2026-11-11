// Expands a recurring event into its dates, in local (America/Detroit) wall time. Used by the seed import and by
// the console's Create event form, so a recurring event always becomes the same list of dates.
// Supports the RRULE subset organizers need: FREQ=DAILY|WEEKLY, INTERVAL, BYDAY, UNTIL, COUNT, plus exception dates.

export interface Recurrence {
  rrule: string;            // e.g. 'FREQ=WEEKLY;BYDAY=TH;UNTIL=20261217T235900'
  dtstart_local: string;    // 'YYYY-MM-DDTHH:MM'
  end_time_local?: string | null; // 'HH:MM' on the same day
  exdates?: string[];       // 'YYYY-MM-DD' dates with no session (e.g. a holiday closure)
}

export interface LocalOccurrence {
  start_local: string; // 'YYYY-MM-DDTHH:MM'
  end_local: string | null;
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MAX = 400;

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function parseRrule(rule: string): Record<string, string> {
  return Object.fromEntries(
    rule
      .replace(/^RRULE:/i, '')
      .split(';')
      .filter(Boolean)
      .map((p) => {
        const [k, v] = p.split('=');
        return [k.toUpperCase(), (v ?? '').toUpperCase()];
      }),
  );
}

export function expandRecurrence(r: Recurrence): LocalOccurrence[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(r.dtstart_local);
  if (!m) throw new Error(`dtstart_local must be YYYY-MM-DDTHH:MM, got ${r.dtstart_local}`);
  const time = `${m[4]}:${m[5]}`;
  const p = parseRrule(r.rrule);
  const freq = p.FREQ;
  if (freq !== 'DAILY' && freq !== 'WEEKLY') throw new Error(`Unsupported FREQ ${freq}`);
  const interval = Math.max(1, Number(p.INTERVAL ?? 1));
  const count = p.COUNT ? Number(p.COUNT) : Infinity;
  // UNTIL is inclusive of that whole local day; only its date part matters for evening events.
  const until = p.UNTIL ? `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}` : null;
  if (!until && count === Infinity) throw new Error('A recurrence needs UNTIL or COUNT');
  const start = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const byday = p.BYDAY ? p.BYDAY.split(',').map((d) => DAYS.indexOf(d.slice(-2))) : [start.getUTCDay()];
  if (byday.some((d) => d < 0)) throw new Error(`Bad BYDAY ${p.BYDAY}`);
  const skip = new Set(r.exdates ?? []);
  const out: LocalOccurrence[] = [];
  let produced = 0;

  for (let day = new Date(start), i = 0; i < 3660 && produced < count && out.length < MAX; i++, day.setUTCDate(day.getUTCDate() + 1)) {
    const date = ymd(day);
    if (until && date > until) break;
    const daysFrom = Math.round((day.getTime() - start.getTime()) / 86_400_000);
    const ok =
      freq === 'DAILY'
        ? daysFrom % interval === 0
        : byday.includes(day.getUTCDay()) && Math.floor((daysFrom + start.getUTCDay()) / 7) % interval === 0;
    if (!ok) continue;
    produced++;
    if (skip.has(date)) continue;
    out.push({ start_local: `${date}T${time}`, end_local: r.end_time_local ? `${date}T${r.end_time_local}` : null });
  }
  return out;
}
