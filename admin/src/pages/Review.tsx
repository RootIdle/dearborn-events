import { useCallback, useEffect, useState } from 'react';

import { isPast } from '../queue';
import { errorText, fmtDate, fromLocalInput, safeUrl, supabase, toLocalInput } from '../supabase';
import { AlertEditor, type Alert } from './Alerts';
import { EventEditor, loadEditorContext, loadEventForEdit, type Category, type EventRow } from './Events';

type Field = 'location' | 'url' | 'image' | 'time' | 'text' | 'override' | 'status';

type Correction = {
  id: number;
  field: Field;
  current_value: string | null;
  proposed_value: Record<string, unknown>;
  evidence_url: string | null;
  note: string | null;
  event: { id: string; title: string; starts_at: string; ends_at: string | null; sessions: { starts_at: string; ends_at: string | null }[] | null } | null;
};

type Extracted = {
  title?: string | null;
  description?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  all_day?: boolean | null;
  location?: string | null;
  price_text?: string | null;
  confidence?: string | null;
  [k: string]: unknown;
};

/** An upcoming event its source stopped listing (ingest sets removed_at); hidden from the app until checked. */
type Removed = { id: string; title: string; starts_at: string; url: string | null; removed_at: string; source: { name: string } | null };

type Draft = { id: string; permalink: string | null; image_url: string | null; caption: string | null; extracted: Extracted | null; account: { username: string } | null };

const LABEL: Record<Field, string> = { location: 'Location', time: 'Date & time', url: 'More info link', image: 'Image', text: 'Possible typos', override: 'Edit', status: 'Cancelled?' };

function proposedText(c: Correction): string {
  const v = c.proposed_value;
  if (c.field === 'location') return `${v.name}, ${v.address}`;
  if (c.field === 'status') return v.status === 'cancelled' ? 'Mark as cancelled (it stays listed with a Cancelled tag)' : 'Mark as scheduled';
  if (c.field === 'url') return String(v.url);
  if (c.field === 'text') return `These words are correct as written: ${(v.words as string[]).join(', ')}`;
  if (c.field === 'time') return `${fmtDate(String(v.starts_at), !v.all_day)}${v.ends_at ? ` – ${fmtDate(String(v.ends_at))}` : ''}${v.all_day ? ' (all day)' : ''}`;
  return JSON.stringify(v);
}

const Link = ({ href, children }: { href: string | null; children?: React.ReactNode }) => {
  const safe = safeUrl(href);
  return safe ? <a href={safe} target="_blank" rel="noreferrer noopener">{children ?? safe}</a> : <span className="faint">{href}</span>;
};

export function ReviewPage({ onChange }: { onChange: () => void }) {
  const [items, setItems] = useState<Correction[] | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [removed, setRemoved] = useState<Removed[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState<{ categories: Category[]; adminSource: number | null } | null>(null);
  const [openEvent, setOpenEvent] = useState<EventRow | null>(null);
  const [openAlert, setOpenAlert] = useState<Alert | null>(null);

  const load = useCallback(async () => {
    const [c, d, a, r] = await Promise.all([
      supabase
        .from('event_corrections')
        .select('id, field, current_value, proposed_value, evidence_url, note, event:events(id, title, starts_at, ends_at, sessions)')
        .eq('status', 'pending')
        .order('field')
        .order('id')
        .returns<Correction[]>(),
      supabase.from('event_candidates').select('id, permalink, image_url, caption, extracted, account:instagram_accounts(username)').eq('status', 'pending').order('created_at').returns<Draft[]>(),
      supabase.from('alerts').select('*').is('reviewed_at', null).gte('expires_at', new Date().toISOString()).order('starts_at').returns<Alert[]>(),
      supabase.from('events').select('id, title, starts_at, url, removed_at, source:sources(name)').not('removed_at', 'is', null).gte('starts_at', new Date().toISOString()).order('starts_at').returns<Removed[]>(),
    ]);
    setItems(c.data ?? []);
    setDrafts(d.data ?? []);
    setAlerts(a.data ?? []);
    setRemoved(r.data ?? []);
    onChange();
  }, [onChange]);

  useEffect(() => {
    load();
    loadEditorContext().then(setCtx);
  }, [load]);

  const guard = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const decide = (list: Correction[], status: 'approved' | 'rejected', edited?: Record<string, unknown>) =>
    guard(async () => {
      if (edited && list.length === 1) {
        const { error } = await supabase.from('event_corrections').update({ proposed_value: edited }).eq('id', list[0].id);
        if (error) throw error;
      }
      const { error } = await supabase.from('event_corrections').update({ status, reviewed_at: new Date().toISOString() }).in('id', list.map((c) => c.id));
      if (error) throw error;
      if (status === 'approved') {
        const { error: applyErr } = await supabase.rpc('apply_event_corrections');
        if (applyErr) throw applyErr;
        // OK'd words: release those descriptions now instead of at the next import.
        const texts = list.filter((c) => c.field === 'text' && c.event).map((c) => c.event!.id);
        if (texts.length) await supabase.from('events').update({ text_flags: null }).in('id', texts);
      }
      return `${status === 'approved' ? 'Approved and live' : 'Rejected'}: ${list.length} item${list.length === 1 ? '' : 's'}.`;
    });

  const publishDraft = (d: Draft, status: 'approved' | 'rejected', edited?: Extracted) =>
    guard(async () => {
      const { error } = await supabase
        .from('event_candidates')
        .update({ ...(edited ? { extracted: { ...d.extracted, ...edited } } : {}), status, reviewed_at: new Date().toISOString() })
        .eq('id', d.id);
      if (error) throw error;
      return status === 'approved' ? 'Published to the app.' : 'Rejected.';
    });

  const markAlert = (a: Alert, end: boolean) =>
    guard(async () => {
      const patch = end ? { reviewed_at: new Date().toISOString(), expires_at: new Date().toISOString() } : { reviewed_at: new Date().toISOString() };
      const { error } = await supabase.from('alerts').update(patch).eq('id', a.id);
      if (error) throw error;
      return end ? 'Alert ended.' : 'Alert OK’d.';
    });

  // Cancelled: back in the app, marked “Cancelled by the organizer”. Remove: gone for good.
  const settleRemoved = (e: Removed, cancelled: boolean) =>
    guard(async () => {
      const { error } = cancelled
        ? await supabase.from('events').update({ status: 'cancelled', removed_at: null }).eq('id', e.id)
        : await supabase.from('events').delete().eq('id', e.id);
      if (error) throw error;
      return cancelled ? `“${e.title}” is back in the app, marked cancelled.` : `“${e.title}” removed.`;
    });

  const editEvent = async (id: string) => {
    const e = await loadEventForEdit(id);
    if (e) setOpenEvent(e);
    else setMsg({ ok: false, text: 'That event is no longer listed.' });
  };

  if (!items) return <p className="muted">Loading…</p>;
  const nothing = !items.length && !drafts.length && !alerts.length && !removed.length;
  // Search by event name across every section.
  const term = q.trim().toLowerCase();
  const matches = (...texts: (string | null | undefined)[]) => !term || texts.some((t) => t?.toLowerCase().includes(term));
  const alertsShown = alerts.filter((a) => matches(a.title));
  const removedShown = removed.filter((e) => matches(e.title));
  // Events that are over with no date still to come wait in Past events, out of the way.
  const draftsAll = drafts.filter((d) => matches(d.extracted?.title, d.caption));
  const draftsShown = draftsAll.filter((d) => !isPast(d.extracted));
  const pastDrafts = draftsAll.filter((d) => isPast(d.extracted));
  const fixesAll = items.filter((c) => matches(c.event?.title));
  const fixes = fixesAll.filter((c) => !isPast(c.event));
  const pastFixes = fixesAll.filter((c) => isPast(c.event));
  const pastCount = pastFixes.length + pastDrafts.length;
  const kinds = [...new Set(fixes.map((c) => c.field))];
  const shown = filter === 'all' ? fixes : fixes.filter((c) => c.field === filter);
  const noMatch = !nothing && !alertsShown.length && !removedShown.length && !draftsShown.length && !fixes.length && !pastCount;
  const upcomingNothing = !nothing && !noMatch && !term && !alertsShown.length && !removedShown.length && !draftsShown.length && !fixes.length;

  // Clears Past events: their fixes and drafts are rejected (nothing left to fix on an event that's over).
  const clearPast = () =>
    guard(async () => {
      const now = new Date().toISOString();
      if (pastFixes.length) {
        const { error } = await supabase.from('event_corrections').update({ status: 'rejected', reviewed_at: now, note: 'Event is over' }).in('id', pastFixes.map((c) => c.id));
        if (error) throw error;
      }
      if (pastDrafts.length) {
        const { error } = await supabase.from('event_candidates').update({ status: 'rejected', reviewed_at: now }).in('id', pastDrafts.map((d) => d.id));
        if (error) throw error;
      }
      return `Cleared ${pastCount} past item${pastCount === 1 ? '' : 's'}.`;
    });

  return (
    <>
      <div className="head">
        <div>
          <h1>Review queue</h1>
          <p className="muted">Nothing here is live until you approve it. Edit anything first if it isn’t quite right, and check the source when in doubt.</p>
        </div>
      </div>
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}
      {nothing ? <div className="card empty">All caught up. Nothing waiting for review.</div> : (
        <div className="toolbar">
          <input type="search" placeholder="Search by event name" value={q} onChange={(e) => setQ(e.target.value)} />
          {term ? <button className="btn small" onClick={() => setQ('')}>Clear</button> : null}
        </div>
      )}
      {noMatch ? <div className="card empty">Nothing in the queue matches “{q.trim()}”.</div> : null}
      {upcomingNothing ? <div className="card empty">All caught up on upcoming events. Only past ones are left, below.</div> : null}

      {alertsShown.length ? (
        <section style={{ marginBottom: 28 }}>
          <h2>New city alerts ({alertsShown.length})</h2>
          <div className="grid">
            {alertsShown.map((a) => (
              <div className="card" key={a.id}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <span className={`tag ${a.priority === 'high' || a.priority === 'urgent' ? 'red' : 'amber'}`}>{a.priority}</span>
                    <b>{a.title}</b> <span className="faint">{fmtDate(a.starts_at)} – {fmtDate(a.expires_at)}</span>
                  </div>
                  <div className="row">
                    <button className="btn ok small" disabled={busy} onClick={() => markAlert(a, false)}>Looks good</button>
                    <button className="btn small" disabled={busy} onClick={() => setOpenAlert(a)}>Edit</button>
                    <button className="btn danger small" disabled={busy} onClick={() => markAlert(a, true)}>End now</button>
                  </div>
                </div>
                {a.body ? <p className="faint" style={{ marginBottom: 0 }}>{a.body}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {removedShown.length ? (
        <section style={{ marginBottom: 28 }}>
          <h2>No longer listed by the source ({removedShown.length})</h2>
          <p className="muted">These upcoming events disappeared from their source, often because they were cancelled. They’re hidden from the app until you decide. Check the organizer’s page first.</p>
          <div className="grid">
            {removedShown.map((e) => (
              <div className="card" key={e.id}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <b>{e.title}</b> <span className="faint">{fmtDate(e.starts_at)}{e.source ? ` · ${e.source.name}` : ''} · gone since {fmtDate(e.removed_at)}</span>
                    {e.url ? <div><Link href={e.url}>Organizer’s page</Link></div> : null}
                  </div>
                  <div className="row">
                    <button className="btn small" disabled={busy} onClick={() => settleRemoved(e, true)}>Mark cancelled</button>
                    <button className="btn danger small" disabled={busy} onClick={() => settleRemoved(e, false)}>Remove</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {draftsShown.length ? (
        <section style={{ marginBottom: 28 }}>
          <h2>Instagram drafts ({draftsShown.length})</h2>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))' }}>
            {draftsShown.map((d) => (
              <DraftCard key={d.id} draft={d} busy={busy} onDecide={publishDraft} />
            ))}
          </div>
        </section>
      ) : null}

      {fixes.length ? (
        <>
          <h2>Page fixes ({fixes.length})</h2>
          <div className="toolbar">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All kinds ({fixes.length})</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {LABEL[k]} ({fixes.filter((c) => c.field === k).length})
                </option>
              ))}
            </select>
            <button className="btn ok small" disabled={busy || !shown.length} onClick={() => confirm(`Approve all ${shown.length} shown?`) && decide(shown, 'approved')}>
              Approve all shown
            </button>
            <button className="btn danger small" disabled={busy || !shown.length} onClick={() => confirm(`Reject all ${shown.length} shown?`) && decide(shown, 'rejected')}>
              Reject all shown
            </button>
          </div>
          <div className="grid">
            {shown.map((c) => (
              <CorrectionCard key={c.id} c={c} busy={busy} onDecide={decide} onEditEvent={editEvent} />
            ))}
          </div>
        </>
      ) : null}

      {pastCount ? (
        <details className="section past" style={{ marginTop: 28 }} open={!!term}>
          <summary>Past events ({pastCount})</summary>
          <div className="toolbar">
            <span className="muted">These events are over and have no dates still to come, so nothing here shows in the app. Clear them, or open one if you still want to fix it.</span>
            <button className="btn small" disabled={busy} onClick={() => confirm(`Clear all ${pastCount} past items from the queue?`) && clearPast()}>
              Clear all past
            </button>
          </div>
          <div className="grid">
            {pastFixes.map((c) => (
              <CorrectionCard key={c.id} c={c} busy={busy} onDecide={decide} onEditEvent={editEvent} />
            ))}
          </div>
          {pastDrafts.length ? (
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', marginTop: 12 }}>
              {pastDrafts.map((d) => (
                <DraftCard key={d.id} draft={d} busy={busy} onDecide={publishDraft} />
              ))}
            </div>
          ) : null}
        </details>
      ) : null}

      {openEvent && ctx ? (
        <EventEditor
          event={openEvent}
          categories={ctx.categories}
          adminSource={ctx.adminSource}
          onClose={() => setOpenEvent(null)}
          onSaved={() => {
            setOpenEvent(null);
            setMsg({ ok: true, text: 'Event saved.' });
            load();
          }}
        />
      ) : null}
      {openAlert ? (
        <AlertEditor
          alert={openAlert}
          onClose={() => setOpenAlert(null)}
          onSaved={() => {
            setOpenAlert(null);
            setMsg({ ok: true, text: 'Alert saved.' });
            load();
          }}
        />
      ) : null}
    </>
  );
}

function CorrectionCard({
  c,
  busy,
  onDecide,
  onEditEvent,
}: {
  c: Correction;
  busy: boolean;
  onDecide: (list: Correction[], status: 'approved' | 'rejected', edited?: Record<string, unknown>) => void;
  onEditEvent: (id: string) => void;
}) {
  const editable = c.field === 'location' || c.field === 'url' || c.field === 'time';
  // Two city sources disagree: no recommendation, just a choice.
  const conflict = c.field === 'location' && !!c.proposed_value.conflict;
  const [editing, setEditing] = useState(false);
  const v = c.proposed_value;
  const [form, setForm] = useState({
    name: String(v.name ?? ''),
    address: String(v.address ?? ''),
    url: String(v.url ?? ''),
    starts_at: toLocalInput((v.starts_at as string) ?? null),
    ends_at: toLocalInput((v.ends_at as string) ?? null),
    all_day: !!v.all_day,
  });
  const set = (k: keyof typeof form, val: unknown) => setForm((p) => ({ ...p, [k]: val }));

  const edited = (): Record<string, unknown> =>
    c.field === 'location'
      ? { name: form.name.trim(), address: form.address.trim() }
      : c.field === 'url'
        ? { url: form.url.trim() }
        : { starts_at: fromLocalInput(form.starts_at), ends_at: form.ends_at ? fromLocalInput(form.ends_at) : null, all_day: form.all_day };

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <span className={`tag ${c.field === 'text' || c.field === 'status' || conflict ? 'red' : c.field === 'location' || c.field === 'time' ? 'amber' : ''}`}>{conflict ? 'Sources disagree' : LABEL[c.field]}</span>
          <b>{c.event?.title ?? '(event no longer listed)'}</b> <span className="faint">{c.event ? fmtDate(c.event.starts_at) : ''}</span>
        </div>
        <div className="row">
          {editing ? (
            <button className="btn ok small" disabled={busy} onClick={() => onDecide([c], 'approved', edited())}>Approve with edits</button>
          ) : (
            <button className="btn ok small" disabled={busy} onClick={() => onDecide([c], 'approved')}>{conflict ? 'Use the page’s place' : 'Approve'}</button>
          )}
          {editable ? <button className="btn small" onClick={() => setEditing(!editing)}>{editing ? 'Cancel edit' : 'Edit'}</button> : null}
          {c.event ? <button className="btn small" onClick={() => onEditEvent(c.event!.id)}>Open event</button> : null}
          <button className="btn danger small" disabled={busy} onClick={() => onDecide([c], 'rejected')}>{conflict ? 'Keep the calendar’s' : 'Reject'}</button>
        </div>
      </div>
      <dl className="diff">
        <dt>Now</dt>
        <dd>{c.current_value ? (c.field === 'text' ? c.current_value.slice(0, 400) + (c.current_value.length > 400 ? '…' : '') : c.current_value) : <span className="faint">(nothing)</span>}</dd>
        <dt>Proposed</dt>
        <dd>
          {editing ? (
            <div className="form" style={{ marginTop: 4 }}>
              {c.field === 'location' ? (
                <>
                  <div className="field"><label>Venue</label><input value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
                  <div className="field"><label>Address</label><input value={form.address} onChange={(e) => set('address', e.target.value)} /></div>
                </>
              ) : c.field === 'url' ? (
                <div className="field full"><label>Link</label><input value={form.url} onChange={(e) => set('url', e.target.value)} /></div>
              ) : (
                <>
                  <div className="field"><label>Starts</label><input type="datetime-local" value={form.starts_at} onChange={(e) => set('starts_at', e.target.value)} /></div>
                  <div className="field"><label>Ends</label><input type="datetime-local" value={form.ends_at} onChange={(e) => set('ends_at', e.target.value)} /></div>
                  <label className="check full"><input type="checkbox" checked={form.all_day} onChange={(e) => set('all_day', e.target.checked)} /> All day</label>
                </>
              )}
            </div>
          ) : c.field === 'image' ? (
            safeUrl(String(v.image_url)) ? <img className="preview" src={safeUrl(String(v.image_url))!} alt="" /> : null
          ) : (
            proposedText(c)
          )}
        </dd>
        {c.note ? (
          <>
            <dt>Why</dt>
            <dd>{c.note}</dd>
          </>
        ) : null}
        {c.evidence_url ? (
          <>
            <dt>Source</dt>
            <dd><Link href={c.evidence_url} /></dd>
          </>
        ) : null}
      </dl>
      {c.field === 'text' ? <p className="faint">To fix the wording instead, use Open event and edit the description; saving releases it.</p> : null}
    </div>
  );
}

function DraftCard({ draft, busy, onDecide }: { draft: Draft; busy: boolean; onDecide: (d: Draft, s: 'approved' | 'rejected', edited?: Extracted) => void }) {
  const x = draft.extracted ?? {};
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({
    title: x.title ?? '',
    starts_at: toLocalInput(x.starts_at ?? null),
    ends_at: toLocalInput(x.ends_at ?? null),
    all_day: !!x.all_day,
    location: x.location ?? '',
    price_text: x.price_text ?? '',
    description: x.description ?? '',
  });
  const set = (k: keyof typeof f, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const edited = (): Extracted => ({
    title: f.title.trim(),
    starts_at: fromLocalInput(f.starts_at),
    ends_at: f.ends_at ? fromLocalInput(f.ends_at) : null,
    all_day: f.all_day,
    location: f.location.trim() || null,
    price_text: f.price_text.trim() || null,
    description: f.description.trim() || null,
  });

  return (
    <div className="card">
      {safeUrl(draft.image_url) ? <img className="preview" src={safeUrl(draft.image_url)!} alt="" /> : null}
      {editing ? (
        <div className="form" style={{ marginTop: 12 }}>
          <div className="field full"><label>Title</label><input value={f.title} onChange={(e) => set('title', e.target.value)} /></div>
          <div className="field"><label>Starts</label><input type="datetime-local" value={f.starts_at} onChange={(e) => set('starts_at', e.target.value)} /></div>
          <div className="field"><label>Ends</label><input type="datetime-local" value={f.ends_at} onChange={(e) => set('ends_at', e.target.value)} /></div>
          <label className="check full"><input type="checkbox" checked={f.all_day} onChange={(e) => set('all_day', e.target.checked)} /> All day</label>
          <div className="field full"><label>Where</label><input value={f.location} onChange={(e) => set('location', e.target.value)} /></div>
          <div className="field full"><label>Price</label><input value={f.price_text} onChange={(e) => set('price_text', e.target.value)} /></div>
          <div className="field full"><label>Description</label><textarea value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        </div>
      ) : (
        <>
          <h2 style={{ marginTop: 10 }}>{x.title ?? '(no title)'}</h2>
          <dl className="diff">
            <dt>When</dt>
            <dd>{x.starts_at ? fmtDate(x.starts_at) : '?'}</dd>
            <dt>Where</dt>
            <dd>{x.location ?? '?'}</dd>
            <dt>From</dt>
            <dd>
              @{draft.account?.username} <Link href={draft.permalink}>view post</Link>
            </dd>
            <dt>Confidence</dt>
            <dd>{x.confidence ?? '?'}</dd>
          </dl>
        </>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn ok small" disabled={busy || (editing && !f.title.trim())} onClick={() => onDecide(draft, 'approved', editing ? edited() : undefined)}>
          {editing ? 'Publish with edits' : 'Publish'}
        </button>
        <button className="btn small" onClick={() => setEditing(!editing)}>{editing ? 'Cancel edit' : 'Edit'}</button>
        <button className="btn danger small" disabled={busy} onClick={() => onDecide(draft, 'rejected')}>Reject</button>
      </div>
    </div>
  );
}
