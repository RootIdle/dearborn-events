import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, fromLocalInput, supabase, toLocalInput, uploadImage } from '../supabase';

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
  location_text: string | null;
  category_id: number | null;
  price_text: string | null;
  is_free: boolean | null;
  url: string | null;
  image_url: string | null;
  why: string | null;
  why_ar: string | null;
  fun_fact: string | null;
  fun_fact_ar: string | null;
  hidden: boolean;
  text_flags: string[] | null;
  status: string;
  likes: number;
  going: number;
  source: { slug: string; name: string } | null;
  venue: { name: string; address: string | null } | null;
  organizer: { name: string } | null;
};

const SELECT =
  'id, source_id, external_uid, title, title_ar, description, description_ar, starts_at, ends_at, all_day, location_text, category_id, price_text, is_free, url, image_url, why, why_ar, fun_fact, fun_fact_ar, hidden, text_flags, status, likes, going, source:sources(slug, name), venue:venues(name, address), organizer:organizers(name)';

/** Fields a portal edit may override on an imported event (apply_event_corrections in SQL knows these). */
const OVERRIDABLE = ['title', 'title_ar', 'description', 'description_ar', 'starts_at', 'ends_at', 'all_day', 'category_id', 'price_text', 'is_free', 'url', 'image_url', 'why', 'why_ar', 'fun_fact', 'fun_fact_ar', 'hidden'] as const;
type Overridable = (typeof OVERRIDABLE)[number];

type Form = Record<Overridable, unknown> & { venue_name: string; address: string };

function placeOf(e: Pick<EventRow, 'venue' | 'location_text'>): { venue_name: string; address: string } {
  if (e.venue) return { venue_name: e.venue.name, address: e.venue.address && e.venue.address !== e.venue.name ? e.venue.address.replace(`${e.venue.name}, `, '') : '' };
  const [first, ...rest] = (e.location_text ?? '').split(',');
  return { venue_name: first?.trim() ?? '', address: rest.join(',').trim() };
}

function toForm(e: EventRow | null): Form {
  const base = Object.fromEntries(OVERRIDABLE.map((k) => [k, e ? e[k] : null])) as Form;
  return {
    ...base,
    starts_at: e ? toLocalInput(e.starts_at) : '',
    ends_at: e ? toLocalInput(e.ends_at) : '',
    all_day: e?.all_day ?? false,
    hidden: e?.hidden ?? false,
    ...(e ? placeOf(e) : { venue_name: '', address: '' }),
  };
}

/** Form values as database values (empty → null, local times → ISO). */
function toDb(f: Form): Record<Overridable, unknown> {
  const out = {} as Record<Overridable, unknown>;
  for (const k of OVERRIDABLE) {
    let v = f[k];
    if (typeof v === 'string') v = v.trim() === '' ? null : v.trim();
    if (k === 'starts_at' || k === 'ends_at') v = v ? fromLocalInput(String(v)) : null;
    if (k === 'category_id') v = v ? Number(v) : null;
    out[k] = v;
  }
  // An all-day event lasts its whole day: without an end, the app would treat it as over once the day began.
  if (out.all_day && out.starts_at && !out.ends_at) {
    const day = toLocalInput(String(out.starts_at)).slice(0, 10);
    const next = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    out.ends_at = fromLocalInput(`${next}T00:00`);
  }
  return out;
}

export function EventsPage() {
  const [rows, setRows] = useState<EventRow[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [adminSource, setAdminSource] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [range, setRange] = useState('30');
  const [show, setShow] = useState('all');
  const [editing, setEditing] = useState<EventRow | 'new' | null>(null);

  useEffect(() => {
    supabase.from('categories').select('id, name').order('sort_order').then(({ data }) => setCategories(data ?? []));
    supabase.from('sources').select('id').eq('slug', 'admin').single().then(({ data }) => setAdminSource(data?.id ?? null));
  }, []);

  const load = useCallback(async () => {
    const now = new Date();
    let query = supabase.from('events').select(SELECT).is('duplicate_of', null);
    if (range === 'past') query = query.lt('starts_at', now.toISOString()).gte('starts_at', new Date(now.getTime() - 60 * 86_400_000).toISOString());
    else {
      query = query.gte('starts_at', new Date(now.getTime() - 86_400_000).toISOString());
      if (range !== 'all') query = query.lt('starts_at', new Date(now.getTime() + Number(range) * 86_400_000).toISOString());
    }
    if (q.trim()) query = query.ilike('title', `%${q.trim().replace(/[%_]/g, ' ')}%`);
    if (show === 'hidden') query = query.eq('hidden', true);
    if (show === 'held') query = query.not('text_flags', 'is', null);
    if (show === 'mine' && adminSource) query = query.eq('source_id', adminSource);
    const { data } = await query.order('starts_at', { ascending: range !== 'past' }).limit(400).returns<EventRow[]>();
    setRows(data ?? []);
  }, [q, range, show, adminSource]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <>
      <div className="head">
        <div>
          <h1>Events</h1>
          <p className="muted">Edit anything. Changes to imported events are kept through future imports.</p>
        </div>
        <button className="btn primary" onClick={() => setEditing('new')}>+ Add event</button>
      </div>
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
          <option value="all">All events</option>
          <option value="mine">Added by you</option>
          <option value="hidden">Hidden</option>
          <option value="held">Held for typos</option>
        </select>
        <span className="faint">{rows ? `${rows.length} shown` : ''}</span>
      </div>

      {!rows ? <p className="muted">Loading…</p> : null}
      {rows && !rows.length ? <div className="card empty">No events match.</div> : null}
      {rows?.length ? (
        <table>
          <thead>
            <tr>
              <th style={{ width: 64 }}></th>
              <th>Event</th>
              <th>When</th>
              <th>Where</th>
              <th>Source</th>
              <th>❤️ / Going</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="click" onClick={() => setEditing(e)}>
                <td>{e.image_url ? <img className="thumb" src={e.image_url} alt="" /> : <div className="thumb" />}</td>
                <td>
                  <b>{e.title}</b>
                  <div>
                    {e.hidden ? <span className="tag red">Hidden</span> : null}
                    {e.text_flags?.length ? <span className="tag red">Held: {e.text_flags.join(', ')}</span> : null}
                    {e.status === 'cancelled' ? <span className="tag red">Cancelled</span> : null}
                    {e.organizer ? <span className="tag">{e.organizer.name}</span> : null}
                  </div>
                </td>
                <td>{fmtDate(e.starts_at, !e.all_day)}{e.all_day ? <span className="faint"> · all day</span> : null}</td>
                <td>{e.venue?.name ?? e.location_text ?? <span className="tag amber">No location</span>}</td>
                <td className="faint">{e.source?.slug === 'admin' ? 'Added by you' : e.source?.name}</td>
                <td>{e.likes} / {e.going}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {editing ? (
        <EventEditor
          event={editing === 'new' ? null : editing}
          categories={categories}
          adminSource={adminSource}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      ) : null}
    </>
  );
}

export function EventEditor({
  event,
  categories,
  adminSource,
  onClose,
  onSaved,
}: {
  event: EventRow | null;
  categories: Category[];
  adminSource: number | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState<Form>(() => toForm(event));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = !event || event.source?.slug === 'admin';
  const set = (k: keyof Form, v: unknown) => setF((prev) => ({ ...prev, [k]: v }));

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

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = toDb(f);
      if (!next.title) throw new Error('Title is required.');
      if (!next.starts_at) throw new Error('Start date is required.');
      const placeChanged = !event || f.venue_name.trim() !== placeOf(event).venue_name || f.address.trim() !== placeOf(event).address;
      const place = placeChanged && f.venue_name.trim() ? { name: f.venue_name.trim(), address: f.address.trim() } : null;

      if (!event) {
        if (!adminSource) throw new Error('The admin source is missing (run the latest migration).');
        const uid = crypto.randomUUID();
        const { data, error } = await supabase
          .from('events')
          .insert({ ...next, source_id: adminSource, external_uid: uid, dedupe_hash: `admin:${uid}`, status: 'scheduled' })
          .select('id')
          .single();
        if (error) throw error;
        await saveCorrections(adminSource, uid, data.id, {}, place);
      } else {
        const before = toDb(toForm(event));
        const changes = Object.fromEntries(OVERRIDABLE.filter((k) => JSON.stringify(next[k]) !== JSON.stringify(before[k])).map((k) => [k, next[k]]));
        await saveCorrections(event.source_id, event.external_uid, event.id, changes, place);
      }
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!event || !confirm(`Delete “${event.title}”? This can’t be undone.`)) return;
    setBusy(true);
    const { error } = await supabase.from('events').delete().eq('id', event.id);
    if (!error) await supabase.from('event_corrections').delete().eq('source_id', event.source_id).eq('external_uid', event.external_uid);
    setBusy(false);
    if (error) setError(errorText(error));
    else onSaved();
  };

  const text = (k: keyof Form, label: string, opts: { area?: boolean; full?: boolean; dir?: 'rtl'; type?: string } = {}) => (
    <div className={`field${opts.full ? ' full' : ''}`}>
      <label>{label}</label>
      {opts.area ? (
        <textarea dir={opts.dir} value={String(f[k] ?? '')} onChange={(e) => set(k, e.target.value)} />
      ) : (
        <input dir={opts.dir} type={opts.type ?? 'text'} value={String(f[k] ?? '')} onChange={(e) => set(k, e.target.value)} />
      )}
    </div>
  );

  return (
    <div className="drawer-bg" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="bar">
          <div>
            <h1 style={{ fontSize: 22 }}>{event ? 'Edit event' : 'Add event'}</h1>
            <span className="faint">{event ? `From ${mine ? 'you' : event.source?.name}` : 'Added by you; imports never change it.'}</span>
          </div>
          <div className="row">
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
        {error ? <div className="notice err">{error}</div> : null}
        {event?.text_flags?.length ? (
          <div className="notice err">Description hidden in the app until fixed: possible typos “{event.text_flags.join('”, “')}”. Fix them below and save.</div>
        ) : null}

        <div className="form">
          {text('title', 'Title', { full: true })}
          {text('starts_at', 'Starts', { type: 'datetime-local' })}
          {text('ends_at', 'Ends (optional)', { type: 'datetime-local' })}
          <label className="check full">
            <input type="checkbox" checked={!!f.all_day} onChange={(e) => set('all_day', e.target.checked)} /> All day
          </label>
          {text('venue_name', 'Venue')}
          {text('address', 'Address')}
          <div className="field">
            <label>Category</label>
            <select value={String(f.category_id ?? '')} onChange={(e) => set('category_id', e.target.value)}>
              <option value="">(none)</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          {text('price_text', 'Price (e.g. Free, $10, $15–25)')}
          <label className="check">
            <input type="checkbox" checked={!!f.is_free} onChange={(e) => set('is_free', e.target.checked)} /> Free
          </label>
          {text('url', 'More info link')}
          <div className="field full">
            <label>Image (from the organizer; no stock photos)</label>
            {f.image_url ? <img className="preview" src={String(f.image_url)} alt="" /> : null}
            <div className="row">
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setBusy(true);
                  try {
                    set('image_url', await uploadImage(file, 'admin'));
                  } catch (err) {
                    setError(errorText(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
              {f.image_url ? <button className="btn small" onClick={() => set('image_url', '')}>Remove image</button> : null}
            </div>
          </div>
          {text('description', 'Description', { area: true, full: true })}
          {text('why', 'Why go (one short, playful line)', { full: true })}
          {text('fun_fact', 'Fun fact (only if verified)', { full: true })}
          <details className="full">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Arabic</summary>
            <div className="form" style={{ marginTop: 12 }}>
              {text('title_ar', 'Title (Arabic)', { full: true, dir: 'rtl' })}
              {text('description_ar', 'Description (Arabic)', { area: true, full: true, dir: 'rtl' })}
              {text('why_ar', 'Why go (Arabic)', { full: true, dir: 'rtl' })}
              {text('fun_fact_ar', 'Fun fact (Arabic)', { full: true, dir: 'rtl' })}
            </div>
          </details>
          <label className="check full">
            <input type="checkbox" checked={!!f.hidden} onChange={(e) => set('hidden', e.target.checked)} /> Hide from the app
          </label>
        </div>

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
