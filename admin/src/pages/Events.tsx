import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { errorText, fmtDate, fromLocalInput, supabase, toLocalInput, uploadImage } from '../supabase';
import { fingerprint, issuesOf, ISSUES, parseRichText, sharedImagesOf, tidyDescription, titleCase, type Issue, type IssueId } from '../quality';

export type Category = { id: number; name: string };

/** One event, fully loaded for the editor (used when opening it from the review queue). */
export async function loadEventForEdit(id: string): Promise<EventRow | null> {
  const { data } = await supabase.from('events').select(SELECT).eq('id', id).maybeSingle<EventRow>();
  return data;
}

export async function loadEditorContext(): Promise<{ categories: Category[]; adminSource: number | null }> {
  const [c, s] = await Promise.all([supabase.from('categories').select('id, name').order('sort_order'), supabase.from('sources').select('id').eq('slug', 'admin').single()]);
  return { categories: c.data ?? [], adminSource: s.data?.id ?? null };
}

/** One date of an event; label names a special one ("Preview Gala"), location one held elsewhere. */
type Session = { starts_at: string; ends_at: string | null; all_day: boolean; status: 'scheduled' | 'cancelled'; label?: string; location?: string };

export type EventRow = {
  id: string;
  source_id: number;
  external_uid: string;
  title: string;
  title_ar: string | null;
  description: string | null;
  description_ar: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  sessions: Session[] | null;
  hours_text: string | null;
  location_text: string | null;
  category_id: number | null;
  price_text: string | null;
  is_free: boolean | null;
  url: string | null;
  ticket_url: string | null;
  presale_at: string | null;
  on_sale_at: string | null;
  sale_queue_at: string | null;
  sale_time_known: boolean;
  image_url: string | null;
  why: string | null;
  why_ar: string | null;
  fun_fact: string | null;
  fun_fact_ar: string | null;
  hidden: boolean;
  text_flags: string[] | null;
  status: string;
  kind: string;
  likes: number;
  going: number;
  reviewed_at: string | null;
  reviewed_fp: string | null;
  /** Set while this event is the app's Pick of the day (only one at a time). */
  picked_at: string | null;
  /** Home screen placement: 'top' leads the home feed, 'low' stays off it, null is placed by saves and likes. */
  home_tier: 'top' | 'low' | null;
  source: { slug: string; name: string } | null;
  venue: { name: string; address: string | null } | null;
  organizer: { name: string } | null;
};

const SELECT =
  'id, source_id, external_uid, title, title_ar, description, description_ar, starts_at, ends_at, all_day, sessions, hours_text, location_text, category_id, price_text, is_free, url, ticket_url, presale_at, on_sale_at, sale_queue_at, sale_time_known, image_url, why, why_ar, fun_fact, fun_fact_ar, hidden, text_flags, status, kind, likes, going, reviewed_at, reviewed_fp, picked_at, home_tier, source:sources(slug, name), venue:venues(name, address), organizer:organizers(name)';

/** Fields a portal edit may override on an imported event (apply_event_corrections in SQL knows these). */
const OVERRIDABLE = [
  'title', 'title_ar', 'description', 'description_ar', 'starts_at', 'ends_at', 'all_day', 'sessions', 'hours_text', 'status', 'category_id',
  'price_text', 'is_free', 'url', 'ticket_url', 'presale_at', 'on_sale_at', 'sale_queue_at', 'sale_time_known', 'image_url', 'why', 'why_ar', 'fun_fact', 'fun_fact_ar', 'hidden',
] as const;
type Overridable = (typeof OVERRIDABLE)[number];

type DateRow = { starts_at: string; ends_at: string; all_day: boolean; status: Session['status']; label: string; location: string };
/** merged: other listings of the same event folded into this one (hidden on save). */
type Form = Omit<Record<Overridable, unknown>, 'sessions'> & { venue_name: string; address: string; dates: DateRow[]; merged: { id: string; title: string }[] };

/** Reviewed, and nothing the app shows has changed since. */
const isReviewed = (e: EventRow) => !!e.reviewed_fp && e.reviewed_fp === fingerprint(e);

function placeOf(e: Pick<EventRow, 'venue' | 'location_text'>): { venue_name: string; address: string } {
  if (e.venue) return { venue_name: e.venue.name, address: e.venue.address && e.venue.address !== e.venue.name ? e.venue.address.replace(`${e.venue.name}, `, '') : '' };
  const [first, ...rest] = (e.location_text ?? '').split(',');
  return { venue_name: first?.trim() ?? '', address: rest.join(',').trim() };
}

function toForm(e: EventRow | null): Form {
  const base = Object.fromEntries(OVERRIDABLE.filter((k) => k !== 'sessions').map((k) => [k, e ? e[k] : null])) as unknown as Form;
  return {
    ...base,
    starts_at: e ? toLocalInput(e.starts_at) : '',
    ends_at: e ? toLocalInput(e.ends_at) : '',
    all_day: e?.all_day ?? false,
    presale_at: e ? toLocalInput(e.presale_at) : '',
    on_sale_at: e ? toLocalInput(e.on_sale_at) : '',
    sale_queue_at: e ? toLocalInput(e.sale_queue_at) : '',
    sale_time_known: e?.sale_time_known ?? true,
    hidden: e?.hidden ?? false,
    status: e?.status ?? 'scheduled',
    dates: (e?.sessions?.length ?? 0) > 1
      ? e!.sessions!.map((s) => ({ starts_at: toLocalInput(s.starts_at), ends_at: toLocalInput(s.ends_at), all_day: s.all_day, status: s.status, label: s.label ?? '', location: s.location ?? '' }))
      : [],
    merged: [],
    ...(e ? placeOf(e) : { venue_name: '', address: '' }),
  };
}

/** What "Fill from a link" returns (supabase/functions/event-from-link). */
type LinkFields = {
  title: string | null; description: string | null; why: string | null;
  dates: { starts_at: string; ends_at: string | null; all_day: boolean; label: string | null }[];
  venue_name: string | null; address: string | null; price_text: string | null; is_free: boolean | null;
  ticket_url: string | null; url: string | null; image_url: string | null; category_id: number | null; hours_text: string | null;
  presale_at: string | null; on_sale_at: string | null; sale_queue_at: string | null; sale_time_known: boolean;
  title_ar: string | null; description_ar: string | null; why_ar: string | null;
};

/** The form with the link's details in it, and which boxes changed. `replace`: also overwrite boxes already filled in. */
function fillFromLink(f: Form, x: LinkFields, replace: boolean): { next: Form; filled: string[] } {
  const next: Form = { ...f };
  const filled: string[] = [];
  const empty = (v: unknown) => v === null || v === undefined || String(v).trim() === '';
  const put = (k: keyof Form, v: unknown, label: string) => {
    if (empty(v) || (!replace && !empty(f[k]))) return;
    (next as Record<string, unknown>)[k] = v;
    filled.push(label);
  };
  put('title', x.title, 'title');
  // A longer description from the page beats a thin one from a feed.
  if (x.description && (replace || empty(f.description) || x.description.length > String(f.description).length * 1.5)) {
    next.description = x.description;
    filled.push('description');
  }
  put('why', x.why, 'why go');
  put('venue_name', x.venue_name, 'venue');
  put('address', x.address, 'address');
  put('price_text', x.price_text, 'price');
  if (x.is_free !== null && (replace || f.is_free === null || f.is_free === undefined)) {
    next.is_free = x.is_free;
    filled.push('free?');
  }
  put('ticket_url', x.ticket_url, 'tickets link');
  put('url', x.url, 'more info link');
  put('image_url', x.image_url, 'photo');
  put('category_id', x.category_id, 'category');
  put('hours_text', x.hours_text, 'daily hours');
  put('presale_at', toLocalInput(x.presale_at), 'presale');
  put('on_sale_at', toLocalInput(x.on_sale_at), 'on sale');
  put('sale_queue_at', toLocalInput(x.sale_queue_at), 'online line');
  if (x.presale_at || x.on_sale_at || x.sale_queue_at) next.sale_time_known = x.sale_time_known;
  put('title_ar', x.title_ar, 'Arabic title');
  put('description_ar', x.description_ar, 'Arabic description');
  put('why_ar', x.why_ar, 'Arabic why go');

  // Dates: several become the dates list; one fills Starts / Ends.
  const hasDates = f.dates.length > 0 || !empty(f.starts_at);
  if (x.dates.length && (replace || !hasDates)) {
    if (x.dates.length > 1) {
      next.dates = x.dates.map((d) => ({ starts_at: toLocalInput(d.starts_at), ends_at: toLocalInput(d.ends_at), all_day: d.all_day, status: 'scheduled', label: d.label ?? '', location: '' }));
    } else {
      Object.assign(next, { dates: [], starts_at: toLocalInput(x.dates[0].starts_at), ends_at: toLocalInput(x.dates[0].ends_at), all_day: x.dates[0].all_day });
    }
    filled.push(x.dates.length > 1 ? `${x.dates.length} dates` : 'date');
  }
  return { next, filled };
}

/** An all-day event lasts its whole day: without an end, the app would treat it as over once the day began. */
function endOfDay(startIso: string): string | null {
  const day = toLocalInput(startIso).slice(0, 10);
  const next = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return fromLocalInput(`${next}T00:00`);
}

/** Form values as database values (empty → null, local times → ISO, several dates → sessions + the next one). */
function toDb(f: Form): Record<Overridable, unknown> {
  const out = {} as Record<Overridable, unknown>;
  for (const k of OVERRIDABLE) {
    if (k === 'sessions') continue;
    let v = f[k];
    if (typeof v === 'string') v = v.trim() === '' ? null : v.trim();
    if (k === 'starts_at' || k === 'ends_at' || k === 'presale_at' || k === 'on_sale_at' || k === 'sale_queue_at') v = v ? fromLocalInput(String(v)) : null;
    if (k === 'category_id') v = v ? Number(v) : null;
    out[k] = v;
  }
  if (out.all_day && out.starts_at && !out.ends_at) out.ends_at = endOfDay(String(out.starts_at));

  const sessions: Session[] = f.dates
    .filter((d) => d.starts_at)
    .map((d) => {
      const starts_at = fromLocalInput(d.starts_at)!;
      const ends_at = d.ends_at ? fromLocalInput(d.ends_at) : d.all_day ? endOfDay(starts_at) : null;
      return { starts_at, ends_at, all_day: d.all_day, status: d.status, ...(d.label.trim() ? { label: d.label.trim() } : {}), ...(d.location.trim() ? { location: d.location.trim() } : {}) };
    })
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  out.sessions = sessions.length > 1 ? sessions : null;
  // Several dates: the event sits on the next one still to come (the database does the same as dates pass).
  if (sessions.length > 1) {
    const next = sessions.find((s) => Date.parse(s.ends_at ?? s.starts_at) > Date.now()) ?? sessions[sessions.length - 1];
    Object.assign(out, { starts_at: next.starts_at, ends_at: next.ends_at, all_day: next.all_day });
  } else if (sessions.length === 1) {
    Object.assign(out, { starts_at: sessions[0].starts_at, ends_at: sessions[0].ends_at, all_day: sessions[0].all_day });
  }
  return out;
}

const SHOW_OPTIONS: Record<string, string> = {
  attention: 'Needs attention',
  all: 'All events',
  reviewed: 'Reviewed',
  mine: 'Added by you',
  top: 'Top picks',
  low: 'Off the home feed',
  cancelled: 'Cancelled',
  hidden: 'Hidden',
};

export function EventsPage() {
  const [rows, setRows] = useState<EventRow[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [adminSource, setAdminSource] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [range, setRange] = useState('30');
  const [show, setShow] = useState('attention');
  const [problem, setProblem] = useState<IssueId | ''>('');
  const [editing, setEditing] = useState<EventRow | 'new' | null>(null);

  useEffect(() => {
    loadEditorContext().then(({ categories: c, adminSource: a }) => {
      setCategories(c);
      setAdminSource(a);
    });
  }, []);

  const load = useCallback(async () => {
    const now = new Date();
    let query = supabase.from('events').select(SELECT).is('duplicate_of', null).is('removed_at', null);
    if (range === 'past') query = query.lt('starts_at', now.toISOString()).gte('starts_at', new Date(now.getTime() - 60 * 86_400_000).toISOString());
    else {
      query = query.gte('starts_at', new Date(now.getTime() - 86_400_000).toISOString());
      if (range !== 'all') query = query.lt('starts_at', new Date(now.getTime() + Number(range) * 86_400_000).toISOString());
    }
    if (q.trim()) query = query.ilike('title', `%${q.trim().replace(/[%_]/g, ' ')}%`);
    const { data } = await query.order('starts_at', { ascending: range !== 'past' }).limit(1000).returns<EventRow[]>();
    setRows(data ?? []);
  }, [q, range]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  // Problems are worked out here, over everything loaded (a photo shared by several events needs them all).
  const checked = useMemo(() => {
    if (!rows) return null;
    const shared = sharedImagesOf(rows.filter((r) => !r.hidden));
    return rows.map((e) => ({ e, issues: issuesOf(e, shared), reviewed: isReviewed(e) }));
  }, [rows]);

  const inView = useMemo(() => {
    if (!checked) return [];
    return checked.filter(({ e, issues, reviewed }) => {
      if (show === 'hidden') return e.hidden;
      if (e.hidden) return show === 'all';
      if (show === 'attention') return issues.length > 0 && !reviewed;
      if (show === 'reviewed') return reviewed;
      if (show === 'mine') return e.source?.slug === 'admin';
      if (show === 'top') return e.home_tier === 'top' || !!e.picked_at;
      if (show === 'low') return e.home_tier === 'low';
      if (show === 'cancelled') return e.status === 'cancelled';
      return true;
    });
  }, [checked, show]);

  const counts = useMemo(() => {
    const c = new Map<IssueId, number>();
    for (const { issues } of inView) for (const i of issues) c.set(i.id, (c.get(i.id) ?? 0) + 1);
    return c;
  }, [inView]);
  const shown = problem ? inView.filter(({ issues }) => issues.some((i) => i.id === problem)) : inView;
  const upcoming = checked?.filter(({ e }) => !e.hidden) ?? [];
  const needing = upcoming.filter(({ issues, reviewed }) => issues.length && !reviewed).length;

  // Working through the list: after "Reviewed, next", open the next event shown.
  const nextAfter = (id: string) => {
    const i = shown.findIndex(({ e }) => e.id === id);
    return i >= 0 ? shown[i + 1]?.e ?? null : null;
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>Events</h1>
          <p className="muted">
            Every listing should have a photo of its own, a formatted description, price, link, place, times and Arabic.
            Edits to imported events are kept through future imports.
          </p>
        </div>
        <button className="btn primary" onClick={() => setEditing('new')}>+ Add event</button>
      </div>

      {checked ? (
        <div className="card quality-summary">
          <div>
            <b style={{ fontSize: 22 }}>{needing}</b> <span className="muted">of {upcoming.length} events in this range need attention</span>
          </div>
          <div className="row">
            {[...counts].sort((a, b) => b[1] - a[1]).map(([id, n]) => (
              <button key={id} className={`chip ${problem === id ? 'on' : ''} ${ISSUES[id].level}`} onClick={() => setProblem(problem === id ? '' : id)}>
                {ISSUES[id].label} <b>{n}</b>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="toolbar">
        <input placeholder="Search titles" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={range} onChange={(e) => setRange(e.target.value)}>
          <option value="7">Next 7 days</option>
          <option value="30">Next 30 days</option>
          <option value="90">Next 90 days</option>
          <option value="all">All upcoming</option>
          <option value="past">Past 60 days</option>
        </select>
        <select value={show} onChange={(e) => setShow(e.target.value)}>
          {Object.entries(SHOW_OPTIONS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <select value={problem} onChange={(e) => setProblem(e.target.value as IssueId | '')}>
          <option value="">Any problem</option>
          {(Object.keys(ISSUES) as IssueId[]).map((id) => (
            <option key={id} value={id}>{ISSUES[id].label} ({counts.get(id) ?? 0})</option>
          ))}
        </select>
        <span className="faint">{rows ? `${shown.length} shown` : ''}</span>
      </div>

      {!rows ? <p className="muted">Loading…</p> : null}
      {rows && !shown.length ? (
        <div className="card empty">{show === 'attention' ? 'Nothing needs attention here. Nice work.' : 'No events match.'}</div>
      ) : null}
      {shown.length ? (
        <table>
          <thead>
            <tr>
              <th style={{ width: 64 }}></th>
              <th>Event</th>
              <th>When</th>
              <th>Where</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ e, issues, reviewed }) => (
              <tr key={e.id} className="click" onClick={() => setEditing(e)}>
                <td>{e.image_url ? <img className="thumb" src={e.image_url} alt="" /> : <div className="thumb" />}</td>
                <td>
                  <b>{e.title}</b>
                  <div>
                    {e.hidden ? <span className="tag red">Hidden</span> : null}
                    {e.status === 'cancelled' ? <span className="tag red">Cancelled</span> : null}
                    {reviewed ? <span className="tag green">✓ Reviewed</span> : null}
                    {e.picked_at ? <span className="tag amber">★ Pick of the day</span> : null}
                    {e.home_tier === 'top' ? <span className="tag amber">🔥 Top pick</span> : null}
                    {e.home_tier === 'low' ? <span className="tag">Off the home feed</span> : null}
                    <IssueTags issues={issues} />
                  </div>
                </td>
                <td>
                  {fmtDate(e.starts_at, !e.all_day)}
                  {e.all_day ? <span className="faint"> · all day</span> : null}
                  {(e.sessions?.length ?? 0) > 1 ? <div className="faint">{e.sessions!.length} dates</div> : null}
                </td>
                <td>{e.venue?.name ?? e.location_text ?? <span className="faint">—</span>}</td>
                <td className="faint">{e.source?.slug === 'admin' ? 'Added by you' : e.source?.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {editing ? (
        <EventEditor
          key={editing === 'new' ? 'new' : editing.id}
          event={editing === 'new' ? null : editing}
          categories={categories}
          adminSource={adminSource}
          sharedImages={rows ? sharedImagesOf(rows.filter((r) => !r.hidden)) : undefined}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
          onNext={
            editing !== 'new' && nextAfter(editing.id)
              ? () => {
                  const next = nextAfter(editing.id);
                  setEditing(next);
                  load();
                }
              : undefined
          }
        />
      ) : null}
    </>
  );
}

function IssueTags({ issues }: { issues: Issue[] }) {
  return (
    <>
      {issues.map((i) => (
        <span key={i.id} className={`tag ${i.level === 'missing' ? 'red' : 'amber'}`}>{i.label}</span>
      ))}
    </>
  );
}

export function EventEditor({
  event,
  categories,
  adminSource,
  sharedImages,
  onClose,
  onSaved,
  onNext,
}: {
  event: EventRow | null;
  categories: Category[];
  adminSource: number | null;
  sharedImages?: Set<string>;
  onClose: () => void;
  onSaved: () => void;
  /** Working through a list: open the next event after marking this one reviewed. */
  onNext?: () => void;
}) {
  const initial = useMemo(() => toForm(event), [event]);
  const [f, setF] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = !event || event.source?.slug === 'admin';
  const set = (k: keyof Form, v: unknown) => setF((prev) => ({ ...prev, [k]: v }));
  const dirty = JSON.stringify(f) !== JSON.stringify(initial);

  // Live check of the form as it stands, so problems disappear as they're fixed.
  const draft = toDb(f);
  const live = issuesOf(
    {
      ...(draft as unknown as EventRow),
      title: String(draft.title ?? ''),
      starts_at: String(draft.starts_at ?? new Date().toISOString()),
      location_text: f.venue_name.trim() ? [f.venue_name.trim(), f.address.trim()].filter(Boolean).join(', ') : null,
      text_flags: event?.text_flags ?? null,
      kind: event?.kind ?? 'event',
    },
    sharedImages,
  );

  const close = () => {
    if (!dirty || confirm('Discard your changes?')) onClose();
  };

  /** Saves through event_corrections (approved), so imports re-apply it; then applies at once. */
  const saveCorrections = async (sourceId: number, uid: string, eventId: string, changes: Partial<Record<Overridable, unknown>>, place: { name: string; address: string } | null) => {
    const now = new Date().toISOString();
    const rows: { source_id: number; external_uid: string; event_id: string; field: string; proposed_value: Record<string, unknown>; status: string; reviewed_at: string; note: string }[] = [
      ...(Object.keys(changes).length
        ? [{ source_id: sourceId, external_uid: uid, event_id: eventId, field: 'override', proposed_value: changes, status: 'approved', reviewed_at: now, note: 'Edited in the admin portal' }]
        : []),
      ...(place ? [{ source_id: sourceId, external_uid: uid, event_id: eventId, field: 'location', proposed_value: place, status: 'approved', reviewed_at: now, note: 'Edited in the admin portal' }] : []),
    ];
    for (const r of rows) {
      const { error } = await supabase.from('event_corrections').insert(r);
      // The same edit made before: bump it so it's applied last (latest wins).
      if (error?.code === '23505') {
        await supabase.from('event_corrections').update({ status: 'approved', reviewed_at: now }).eq('source_id', sourceId).eq('external_uid', uid).eq('field', r.field).eq('proposed_value', JSON.stringify(r.proposed_value));
      } else if (error) throw error;
    }
    const { error } = await supabase.rpc('apply_event_corrections');
    if (error) throw error;
  };

  /** Saves the form; returns the event's id. */
  const persist = async (): Promise<string> => {
    const next = toDb(f);
    if (!next.title) throw new Error('Title is required.');
    if (!next.starts_at) throw new Error('Start date is required.');
    if (next.ends_at && Date.parse(String(next.ends_at)) <= Date.parse(String(next.starts_at))) throw new Error('The end is before the start.');
    const placeChanged = !event || f.venue_name.trim() !== placeOf(event).venue_name || f.address.trim() !== placeOf(event).address;
    const place = placeChanged && f.venue_name.trim() ? { name: f.venue_name.trim(), address: f.address.trim() } : null;

    if (!event) {
      if (!adminSource) throw new Error('The admin source is missing (run the latest migration).');
      const uid = crypto.randomUUID();
      const { data, error } = await supabase
        .from('events')
        .insert({ ...next, source_id: adminSource, external_uid: uid, dedupe_hash: `admin:${uid}` })
        .select('id')
        .single();
      if (error) throw error;
      // Dates kept as an edit too, so the event moves on to its next date as they pass.
      await saveCorrections(adminSource, uid, data.id, next.sessions ? { sessions: next.sessions } : {}, place);
      await hideMerged(data.id);
      return data.id;
    }
    if (!dirty) return event.id;
    if (f.merged.length && !next.sessions) throw new Error('Merging needs the dates list: keep at least two dates.');
    const before = toDb(initial);
    const changes = Object.fromEntries(OVERRIDABLE.filter((k) => JSON.stringify(next[k]) !== JSON.stringify(before[k])).map((k) => [k, next[k]]));
    // Dates edited: send the whole schedule (the database works out the next date from it).
    if ('starts_at' in changes || 'ends_at' in changes || 'all_day' in changes || 'sessions' in changes) {
      if (next.sessions) changes.sessions = next.sessions;
    }
    await saveCorrections(event.source_id, event.external_uid, event.id, changes, place);
    await hideMerged(event.id);
    return event.id;
  };

  /** Listings merged into this one: hidden through an edit (kept through imports) and pointed at this event. */
  const hideMerged = async (into: string) => {
    for (const m of f.merged) {
      const other = await loadEventForEdit(m.id);
      if (!other) continue;
      const now = new Date().toISOString();
      const { error } = await supabase.from('event_corrections').insert({
        source_id: other.source_id, external_uid: other.external_uid, event_id: other.id, field: 'override',
        proposed_value: { hidden: true }, status: 'approved', reviewed_at: now, note: `Merged into “${String(f.title)}”`,
      });
      if (error && error.code !== '23505') throw error;
      await supabase.from('events').update({ hidden: true, duplicate_of: into }).eq('id', other.id);
    }
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(async () => {
    await persist();
    onSaved();
  });

  /** Saves, then records that an admin checked the event as it now stands. */
  const saveReviewed = (andNext: boolean) => run(async () => {
    const id = await persist();
    const saved = await loadEventForEdit(id);
    if (!saved) throw new Error('Saved, but the event could not be reloaded.');
    const { error } = await supabase.from('events').update({ reviewed_at: new Date().toISOString(), reviewed_fp: fingerprint(saved) }).eq('id', id);
    if (error) throw error;
    if (andNext && onNext) onNext();
    else onSaved();
  });

  const remove = () => {
    if (!event || !confirm(`Delete “${event.title}”? This can’t be undone.`)) return;
    run(async () => {
      const { error } = await supabase.from('events').delete().eq('id', event.id);
      if (error) throw error;
      await supabase.from('event_corrections').delete().eq('source_id', event.source_id).eq('external_uid', event.external_uid);
      onSaved();
    });
  };

  const text = (k: keyof Form, label: ReactNode, opts: { full?: boolean; dir?: 'rtl'; type?: string; placeholder?: string } = {}) => (
    <div className={`field${opts.full ? ' full' : ''}`}>
      <label>{label}</label>
      <input dir={opts.dir} type={opts.type ?? 'text'} placeholder={opts.placeholder} title={opts.placeholder} value={String(f[k] ?? '')} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  const title = String(f.title ?? '');
  const several = f.dates.length > 0;
  const setDate = (i: number, patch: Partial<DateRow>) => set('dates', f.dates.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const freeValue = f.is_free === true ? 'free' : f.is_free === false ? 'paid' : '';

  return (
    <div className="drawer-bg" onClick={close}>
      <div className="drawer wide" onClick={(e) => e.stopPropagation()}>
        <div className="bar sticky">
          <div>
            <h1 style={{ fontSize: 22 }}>{event ? 'Edit event' : 'Add event'}</h1>
            <span className="faint">
              {event ? `From ${mine ? 'you' : event.source?.name}` : 'Added by you; imports never change it.'}
              {event?.reviewed_at ? ` · reviewed ${fmtDate(event.reviewed_at)}` : ''}
            </span>
          </div>
          <div className="row">
            <button className="btn" onClick={close}>Cancel</button>
            <button className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
            <button className="btn primary" disabled={busy} onClick={() => saveReviewed(!!onNext)} title="Save, and take it off the Needs attention list until its source changes it">
              {onNext ? '✓ Reviewed, next →' : '✓ Save as reviewed'}
            </button>
          </div>
        </div>
        {error ? <div className="notice err">{error}</div> : null}
        {event?.text_flags?.length ? (
          <div className="notice err">Description hidden in the app until fixed: possible typos “{event.text_flags.join('”, “')}”. Fix them below and save.</div>
        ) : null}
        <div className={`notice ${live.length ? 'warn' : 'ok'}`}>
          {live.length ? (
            <>
              <b>To fix: </b>
              <IssueTags issues={live} />
            </>
          ) : (
            '✓ This listing has everything.'
          )}
        </div>

        <FillFromLink
          existing={!!event}
          onFill={(x, replace) => {
            const before = f;
            const { next, filled } = fillFromLink(f, x.fields, replace);
            setF(next);
            return { filled, undo: () => setF(before) };
          }}
        />

        <Section title="Basics">
          <div className="field full">
            <label>
              Title{' '}
              {title && title === title.toUpperCase() && /[A-Z]{3}/.test(title) ? (
                <button className="link" onClick={() => set('title', titleCase(title))}>Fix ALL CAPS</button>
              ) : null}
            </label>
            <input placeholder="The event’s name, as the organizer calls it: Festival of Trees" value={title} onChange={(e) => set('title', e.target.value)} />
          </div>
          <div className="field">
            <label>Category</label>
            <select value={String(f.category_id ?? '')} onChange={(e) => set('category_id', e.target.value)}>
              <option value="">(none)</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Status</label>
            <select value={String(f.status ?? 'scheduled')} onChange={(e) => set('status', e.target.value)}>
              <option value="scheduled">On as planned</option>
              <option value="cancelled">Cancelled (stays listed, marked cancelled)</option>
            </select>
          </div>
        </Section>

        <Section title="When">
          {several ? (
            <div className="full dates">
              {f.dates.map((d, i) => (
                <div className="date-row" key={i}>
                  <input type="datetime-local" value={d.starts_at} onChange={(e) => setDate(i, { starts_at: e.target.value })} />
                  <span className="faint">to</span>
                  <input type="datetime-local" value={d.ends_at} onChange={(e) => setDate(i, { ends_at: e.target.value })} />
                  <label className="check"><input type="checkbox" checked={d.all_day} onChange={(e) => setDate(i, { all_day: e.target.checked })} /> All day</label>
                  <label className="check"><input type="checkbox" checked={d.status === 'cancelled'} onChange={(e) => setDate(i, { status: e.target.checked ? 'cancelled' : 'scheduled' })} /> Cancelled</label>
                  <button className="btn small danger" onClick={() => set('dates', f.dates.filter((_, j) => j !== i))} aria-label="Remove this date">✕</button>
                  <input className="date-label" placeholder="Label (optional): Preview Gala, Opening day…" value={d.label} onChange={(e) => setDate(i, { label: e.target.value })} />
                  <input className="date-place" placeholder="Different place for this date (optional)" value={d.location} onChange={(e) => setDate(i, { location: e.target.value })} />
                </div>
              ))}
              <div className="row">
                <button className="btn small" onClick={() => set('dates', [...f.dates, { ...f.dates[f.dates.length - 1], status: 'scheduled', label: '' }])}>+ Add a date</button>
                <span className="faint">One listing in the app, with every date inside it. It shows under its next date.</span>
              </div>
            </div>
          ) : (
            <>
              {text('starts_at', 'Starts', { type: 'datetime-local' })}
              {text('ends_at', 'Ends', { type: 'datetime-local' })}
              <div className="row full">
                <label className="check">
                  <input type="checkbox" checked={!!f.all_day} onChange={(e) => set('all_day', e.target.checked)} /> All day
                </label>
                <button
                  className="btn small"
                  onClick={() => {
                    const first: DateRow = { starts_at: String(f.starts_at ?? ''), ends_at: String(f.ends_at ?? ''), all_day: !!f.all_day, status: 'scheduled', label: '', location: '' };
                    set('dates', [first, { ...first }]);
                  }}>
                  + It's on more than one date
                </button>
              </div>
            </>
          )}
          {text('hours_text', 'Daily hours (long runs, e.g. “10 AM – 5 PM”)', { full: true, placeholder: 'Only for exhibits and runs listed as all day' })}
          {event ? (
            <MergeListings
              eventId={event.id}
              merged={f.merged}
              onMerge={(other) => {
                // Its dates join this event's list (with its place when it's elsewhere); it's hidden on save.
                const here = f.venue_name.trim().toLowerCase();
                const place = other.venue?.name ?? other.location_text?.split(',')[0] ?? '';
                const elsewhere = place && place.trim().toLowerCase() !== here ? (other.location_text ?? place) : '';
                const theirs: DateRow[] = (other.sessions?.length ?? 0) > 1
                  ? other.sessions!.map((s) => ({ starts_at: toLocalInput(s.starts_at), ends_at: toLocalInput(s.ends_at), all_day: s.all_day, status: s.status, label: s.label ?? '', location: s.location ?? elsewhere }))
                  : [{ starts_at: toLocalInput(other.starts_at), ends_at: toLocalInput(other.ends_at), all_day: other.all_day, status: other.status === 'cancelled' ? 'cancelled' : 'scheduled', label: '', location: elsewhere }];
                const mine: DateRow[] = f.dates.length
                  ? f.dates
                  : [{ starts_at: String(f.starts_at ?? ''), ends_at: String(f.ends_at ?? ''), all_day: !!f.all_day, status: 'scheduled', label: '', location: '' }];
                setF((prev) => ({
                  ...prev,
                  dates: [...mine, ...theirs].sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
                  merged: [...prev.merged, { id: other.id, title: other.title }],
                }));
              }}
            />
          ) : null}
        </Section>

        <Section title="Where">
          {text('venue_name', 'Venue', { placeholder: 'Ford Community & Performing Arts Center' })}
          {text('address', 'Address', { placeholder: '15801 Michigan Ave, Dearborn, MI 48126' })}
        </Section>

        <Section title="Tickets & links">
          {text('price_text', 'Price, as the organizer words it', { placeholder: 'Free · $10 · $15–25 · $8, cash only' })}
          <div className="field">
            <label>Free?</label>
            <select value={freeValue} onChange={(e) => set('is_free', e.target.value === 'free' ? true : e.target.value === 'paid' ? false : null)}>
              <option value="">Not set</option>
              <option value="free">Free</option>
              <option value="paid">Costs money</option>
            </select>
          </div>
          {text('ticket_url', 'Tickets / registration link', { placeholder: 'https://… (shows a Get tickets button)' })}
          {text('url', 'More info link', { placeholder: 'https://… (the organizer’s event page)' })}
          {text('presale_at', 'Member presale opens (optional)', { type: 'datetime-local' })}
          {text('on_sale_at', 'Tickets go on sale (optional)', { type: 'datetime-local' })}
          {text('sale_queue_at', 'Online line opens (optional)', { type: 'datetime-local' })}
          <label className="check">
            <input type="checkbox" checked={!f.sale_time_known} onChange={(e) => set('sale_time_known', !e.target.checked)} /> Sale time not announced yet (show the date only)
          </label>
          <span className="faint full">Sale dates show in the app until they pass, with the date and time, e.g. “Tickets go on sale Wed, Nov 4 · 10:00 AM”.</span>
        </Section>

        <Section title="Photo">
          <div className="field full">
            <label>From the organizer; no stock photos</label>
            {f.image_url ? <img className="preview" src={String(f.image_url)} alt="" /> : <div className="faint">No photo yet.</div>}
            <div className="row">
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) run(async () => set('image_url', await uploadImage(file, 'admin')));
                }}
              />
              {f.image_url ? <button className="btn small" onClick={() => set('image_url', '')}>Remove photo</button> : null}
            </div>
          </div>
        </Section>

        <Section title="Description">
          <DescriptionEditor value={String(f.description ?? '')} onChange={(v) => set('description', v)} />
          {text('why', 'Why go (one short, playful line)', { full: true, placeholder: 'Twinkly trees, Santa photos and a toy train. Peak holiday mood.' })}
          {text('fun_fact', 'Fun fact (only if verified)', { full: true, placeholder: 'Leave empty unless the organizer’s site says it. E.g. “This is the festival’s 42nd year.”' })}
        </Section>

        <details className="section" open={live.some((i) => i.id === 'no_arabic')}>
          <summary>Arabic</summary>
          <div className="form" style={{ marginTop: 12 }}>
            {text('title_ar', 'Title (Arabic)', { full: true, dir: 'rtl', placeholder: 'مهرجان الأشجار' })}
            <DescriptionEditor value={String(f.description_ar ?? '')} onChange={(v) => set('description_ar', v)} dir="rtl" label="Description (Arabic)" />
            {text('why_ar', 'Why go (Arabic)', { full: true, dir: 'rtl', placeholder: 'The Why go line, in Arabic' })}
            {text('fun_fact_ar', 'Fun fact (Arabic)', { full: true, dir: 'rtl', placeholder: 'The fun fact, in Arabic (empty if there’s none)' })}
          </div>
        </details>

        <Section title="Visibility">
          <label className="check full">
            <input type="checkbox" checked={!!f.hidden} onChange={(e) => set('hidden', e.target.checked)} /> Hide from the app
          </label>
        </Section>

        <Section title="Home screen">
          <PickToggle event={event} />
          <HomeTier event={event} />
        </Section>

        {event && mine ? (
          <div style={{ marginTop: 24 }}>
            <button className="btn danger" disabled={busy} onClick={remove}>Delete event</button>
          </div>
        ) : event ? (
          <p className="faint" style={{ marginTop: 24 }}>Imported events can’t be deleted (the next import would bring them back); hide them instead.</p>
        ) : null}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="section">
      <h3>{title}</h3>
      <div className="form">{children}</div>
    </section>
  );
}

/**
 * Pick of the day: one event at a time, chosen only here. Ticking it takes the slot from whatever holds it now.
 * Takes effect right away (no Save needed); the app shows it until it's over or another event is picked.
 */
function PickToggle({ event }: { event: EventRow | null }) {
  const [on, setOn] = useState(!!event?.picked_at);
  const [current, setCurrent] = useState<{ id: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('events').select('id, title').not('picked_at', 'is', null).maybeSingle<{ id: string; title: string }>().then(({ data }) => setCurrent(data));
  }, [on]);

  if (!event) return <span className="faint full">Pick of the day: save the event first, then open it again to pick it.</span>;
  const toggle = async (next: boolean) => {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.rpc('set_pick', { p_event: event.id, p_on: next });
    setBusy(false);
    if (err) return setError(errorText(err));
    setOn(next);
  };
  const other = current && current.id !== event.id ? current : null;
  return (
    <div className="field full">
      <label className="check">
        <input type="checkbox" checked={on} disabled={busy} onChange={(e) => toggle(e.target.checked)} /> ★ Pick of the day
      </label>
      <span className="faint">
        {on
          ? 'This is the Pick of the day now. It stays until it’s over or you pick another event.'
          : other
            ? `Now: “${other.title}”. Ticking this replaces it.`
            : 'No pick right now, so a Top pick stands in (a different one each day). Ticking this puts this event there right away.'}
      </span>
      {error ? <div className="notice err">{error}</div> : null}
    </div>
  );
}

const TIERS: { value: '' | 'top' | 'low'; label: string; hint: string }[] = [
  { value: 'top', label: '🔥 Top pick', hint: 'Big crowds and buzz. Leads the home feed right under the Pick of the day, and stands in for it when none is picked.' },
  { value: '', label: 'Normal', hint: 'Placed in the home feed by how many people save and like it.' },
  { value: 'low', label: 'Keep off the home feed', hint: 'Niche (lectures, meetings, talks). Still in What’s hot, Explore, search and the calendar.' },
];

/** Where the event sits on the home screen. Like the pick, it takes effect right away (no Save needed). */
function HomeTier({ event }: { event: EventRow | null }) {
  const [tier, setTier] = useState<'' | 'top' | 'low'>(event?.home_tier ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!event) return <span className="faint full">Home feed: save the event first, then open it again to place it.</span>;
  const choose = async (next: '' | 'top' | 'low') => {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.from('events').update({ home_tier: next || null }).eq('id', event.id);
    setBusy(false);
    if (err) return setError(errorText(err));
    setTier(next);
  };
  return (
    <div className="field full">
      <span>Home feed</span>
      {TIERS.map((t) => (
        <label key={t.value} className="check">
          <input type="radio" name="home_tier" checked={tier === t.value} disabled={busy} onChange={() => choose(t.value)} /> {t.label}
          <span className="faint"> · {t.hint}</span>
        </label>
      ))}
      {error ? <div className="notice err">{error}</div> : null}
    </div>
  );
}

type LinkResult = { fields: LinkFields; check: string[]; source_url: string };

/** Paste the event's web page; its details fill the form for you to check and save. */
function FillFromLink({ existing, onFill }: { existing: boolean; onFill: (x: LinkResult, replace: boolean) => { filled: string[]; undo: () => void } }) {
  const [url, setUrl] = useState('');
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ filled: string[]; check: string[]; undo: () => void } | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    const { data, error: err } = await supabase.functions.invoke('event-from-link', { body: { url: url.trim() } });
    let text = data?.error ?? (err ? errorText(err) : '');
    if (err) {
      try {
        text = (await (err as { context?: Response }).context?.json())?.error ?? text;
      } catch {
        // keep the generic message
      }
    }
    setBusy(false);
    if (text || !data?.fields) return setError(text || 'Couldn’t read that page.');
    const { filled, undo } = onFill(data as LinkResult, replace || !existing);
    setDone({ filled, check: (data as LinkResult).check, undo });
  };

  return (
    <div className="section link-fill">
      <h3>Fill from a link</h3>
      <div className="row">
        <input
          type="url"
          placeholder="Paste the event’s page: organizer site, ticket or registration page (https://…)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && url.trim() && !busy && go()}
        />
        <button className="btn primary" disabled={busy || !/^https?:\/\/\S+\.\S+/.test(url.trim())} onClick={go}>
          {busy ? 'Reading the page…' : 'Fill in'}
        </button>
      </div>
      {existing ? (
        <label className="check">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Also replace what’s already filled in (otherwise only empty boxes, and a thin description)
        </label>
      ) : null}
      <span className="faint">Takes about 20 seconds. Nothing is saved until you press Save, so check everything first.</span>
      {error ? <div className="notice err">{error}</div> : null}
      {done ? (
        <div className={`notice ${done.filled.length ? 'ok' : 'warn'}`}>
          {done.filled.length ? <>Filled in: {done.filled.join(', ')}. </> : 'Nothing new on that page for the empty boxes. '}
          {done.filled.length ? <button className="link" onClick={() => { done.undo(); setDone(null); }}>Undo</button> : null}
          {done.check.length ? (
            <ul style={{ margin: '6px 0 0' }}>
              {done.check.map((c) => <li key={c}>{c}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Finds another listing of the same event (any source) to fold into this one. */
function MergeListings({ eventId, merged, onMerge }: { eventId: string; merged: { id: string; title: string }[]; onMerge: (e: EventRow) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<EventRow[]>([]);

  useEffect(() => {
    if (!open || q.trim().length < 2) return setFound([]);
    const t = setTimeout(async () => {
      const { data } = await supabase.from('events').select(SELECT)
        .ilike('title', `%${q.trim().replace(/[%_]/g, ' ')}%`)
        .neq('id', eventId).is('duplicate_of', null).eq('hidden', false)
        .gte('starts_at', new Date(Date.now() - 86_400_000).toISOString())
        .order('starts_at').limit(12).returns<EventRow[]>();
      setFound((data ?? []).filter((e) => !merged.some((m) => m.id === e.id)));
    }, 250);
    return () => clearTimeout(t);
  }, [open, q, eventId, merged]);

  return (
    <div className="field full merge">
      {merged.length ? (
        <div className="notice warn">
          Merging on save: {merged.map((m) => `“${m.title}”`).join(', ')}. Their dates are in the list above; they’ll be hidden from the app.
        </div>
      ) : null}
      {open ? (
        <>
          <label>Same event listed again? Find the other listing</label>
          <input autoFocus placeholder="Search by title" value={q} onChange={(e) => setQ(e.target.value)} />
          {found.map((e) => (
            <div key={e.id} className="merge-row">
              <div>
                <b>{e.title}</b>{' '}
                <span className="faint">
                  {fmtDate(e.starts_at, !e.all_day)}
                  {(e.sessions?.length ?? 0) > 1 ? ` · ${e.sessions!.length} dates` : ''} · {e.venue?.name ?? e.location_text ?? 'no place'} · {e.source?.slug === 'admin' ? 'you' : e.source?.name}
                </span>
              </div>
              <button className="btn small" onClick={() => onMerge(e)}>Merge into this one</button>
            </div>
          ))}
          {q.trim().length >= 2 && !found.length ? <span className="faint">No other upcoming listings match.</span> : null}
        </>
      ) : (
        <button className="btn small" onClick={() => setOpen(true)}>⇄ Merge another listing of this event into this one</button>
      )}
    </div>
  );
}

/**
 * The description as the app formats it: paragraphs (blank line between), "- " bullets and **bold**,
 * with buttons for each and a live preview of how it will read in the app.
 */
function DescriptionEditor({ value, onChange, dir, label = 'Description' }: { value: string; onChange: (v: string) => void; dir?: 'rtl'; label?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Applies an edit to the selected text, then puts the selection back around it.
  const edit = (fn: (before: string, selected: string, after: string) => [string, string, string]) => {
    const el = ref.current;
    if (!el) return;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    const [before, selected, after] = fn(value.slice(0, a), value.slice(a, b), value.slice(b));
    onChange(before + selected + after);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length, before.length + selected.length);
    });
  };

  const bold = () => edit((b, s, a) => (s.startsWith('**') && s.endsWith('**') ? [b, s.slice(2, -2), a] : [b, `**${s.trim() || 'bold text'}**`, a]));
  const bullets = () =>
    edit((b, s, a) => {
      // Whole lines: from the start of the first selected line to the end of the last.
      const start = b.lastIndexOf('\n') + 1;
      const endIdx = a.indexOf('\n');
      const head = b.slice(start);
      const tail = endIdx < 0 ? a : a.slice(0, endIdx);
      const lines = (head + s + tail).split('\n');
      const on = lines.every((l) => !l.trim() || /^-\s/.test(l));
      const out = lines.map((l) => (!l.trim() ? l : on ? l.replace(/^-\s+/, '') : `- ${l.replace(/^[•*–—]\s*/, '')}`)).join('\n');
      return [b.slice(0, start), out, endIdx < 0 ? '' : a.slice(endIdx)];
    });
  const paragraph = () => edit((b, s, a) => [`${b.replace(/\s+$/, '')}\n\n`, s.trimStart(), a]);

  return (
    <div className="field full">
      <label>{label}</label>
      <div className="desc-tools">
        <button className="btn small" onClick={bold} title="Bold (Ctrl+B)"><b>B</b></button>
        <button className="btn small" onClick={bullets} title="Bullet list">• List</button>
        <button className="btn small" onClick={paragraph} title="Start a new paragraph here">¶ New paragraph</button>
        <button className="btn small" onClick={() => onChange(tidyDescription(value))} title="Remove code, fix bullets and spacing">✨ Tidy up</button>
        <span className="faint">{value.length} characters</span>
      </div>
      <div className="desc-grid">
        <textarea
          ref={ref}
          dir={dir}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
              e.preventDefault();
              bold();
            }
          }}
          placeholder={'Opening line about the event.\n\n- **Saturday:** 10am – 5pm\n- **Admission:** $8, cash only\n\nAnything else worth knowing.'}
        />
        <div className="desc-preview" dir={dir}>
          <div className="faint" style={{ marginBottom: 6 }}>In the app</div>
          {value.trim() ? <RichPreview text={value} /> : <span className="faint">Nothing yet.</span>}
        </div>
      </div>
    </div>
  );
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

function RichPreview({ text }: { text: string }) {
  return (
    <>
      {parseRichText(text).map((b, i) =>
        b.kind === 'para' ? (
          <p key={i} style={{ whiteSpace: 'pre-line' }}><Inline text={b.text} /></p>
        ) : (
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j} style={{ whiteSpace: 'pre-line' }}><Inline text={it} /></li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}
