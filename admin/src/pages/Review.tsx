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

/** An upcoming event its source stopped listing (ingest sets removed_at); hidden from the app until checked. */
type Removed = { id: string; title: string; starts_at: string; url: string | null; removed_at: string; source: { name: string } | null };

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

/** A post (Circle, Moment or event wall) with open reports. */
type PostReport = {
  post_id: string;
  scope: 'circle' | 'event_wall' | 'moment';
  body: string | null;
  media_path: string | null;
  state: string;
  created_at: string;
  author_id: string;
  author: string | null;
  event: string | null;
  reports: number;
  reasons: string[];
  first_at: string;
};

/** A new event from a feed or an import, waiting for an admin before it shows in the app. */
type Pending = {
  id: string;
  title: string;
  starts_at: string | null;
  date_status: 'confirmed' | 'tba';
  location_text: string | null;
  needs: string[];
  source: { name: string } | null;
  possible: { title: string; starts_at: string | null } | null;
};

const SCOPE_LABEL: Record<PostReport['scope'], string> = { circle: 'Circle post', moment: 'Moment (photo)', event_wall: 'Event wall' };

type UserReport = { id: string; reported: string; reason: string; name_seen: string | null; photo_seen: string | null; created_at: string; event: { title: string } | null };
const REPORT_LABEL: Record<string, string> = { photo: 'Photo', name: 'Name', spam: 'Spam', other: 'Other' };

export function ReviewPage({ onChange }: { onChange: () => void }) {
  const [items, setItems] = useState<Correction[] | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [removed, setRemoved] = useState<Removed[]>([]);
  const [reports, setReports] = useState<UserReport[]>([]);
  const [postReports, setPostReports] = useState<PostReport[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ctx, setCtx] = useState<{ categories: Category[]; adminSource: number | null } | null>(null);
  const [openEvent, setOpenEvent] = useState<EventRow | null>(null);
  const [openAlert, setOpenAlert] = useState<Alert | null>(null);

  const load = useCallback(async () => {
    const [c, a, r, u, pr, pe] = await Promise.all([
      supabase
        .from('event_corrections')
        .select('id, field, current_value, proposed_value, evidence_url, note, event:events(id, title, starts_at, ends_at, sessions)')
        .eq('status', 'pending')
        .order('field')
        .order('id')
        .returns<Correction[]>(),
      supabase.from('alerts').select('*').is('reviewed_at', null).gte('expires_at', new Date().toISOString()).order('starts_at').returns<Alert[]>(),
      supabase.from('events').select('id, title, starts_at, url, removed_at, source:sources(name)').not('removed_at', 'is', null).gte('starts_at', new Date().toISOString()).order('starts_at').returns<Removed[]>(),
      supabase.from('user_reports').select('id, reported, reason, name_seen, photo_seen, created_at, event:events(title)').is('resolved_at', null).order('created_at').returns<UserReport[]>(),
      supabase.rpc('admin_post_reports'),
      supabase
        .from('events')
        .select('id, title, starts_at, date_status, location_text, needs, source:sources(name), possible:events!possible_duplicate_of(title, starts_at)')
        .eq('review_status', 'pending_review')
        .order('starts_at', { nullsFirst: false })
        .returns<Pending[]>(),
    ]);
    setReports(u.data ?? []);
    setPostReports((pr.data as PostReport[] | null) ?? []);
    setPending(pe.data ?? []);
    setItems(c.data ?? []);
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

  // One decision covers every open report about that person.
  const resolveReport = (r: UserReport, action: 'photo' | 'hide' | 'username' | 'dismiss') =>
    guard(async () => {
      const { error } = await supabase.rpc('resolve_user_report', { p_report: r.id, p_action: action });
      if (error) throw error;
      return action === 'photo' ? 'Photo removed.' : action === 'hide' ? 'Taken off every Going list.' : 'Report dismissed.';
    });

  const resolvePost = (r: PostReport, action: 'remove' | 'keep') =>
    guard(async () => {
      const { error } = await supabase.rpc('resolve_post_report', { p_post: r.post_id, p_action: action });
      if (error) throw error;
      return action === 'remove' ? 'Post removed from the app.' : 'Post kept; reports closed.';
    });

  const banAuthor = (r: PostReport) =>
    guard(async () => {
      const { error } = await supabase.rpc('admin_set_user_ban', { p_user: r.author_id, p_days: 30 });
      if (error) throw error;
      const { error: e2 } = await supabase.rpc('resolve_post_report', { p_post: r.post_id, p_action: 'remove' });
      if (e2) throw e2;
      return `Post removed and @${r.author ?? 'author'} suspended for 30 days.`;
    });

  const review = (ids: string[], decision: 'publish' | 'decline') =>
    guard(async () => {
      const reason = decision === 'decline' ? prompt('Why decline? (kept with the event, not shown in the app)') : null;
      if (decision === 'decline' && !reason) return 'Nothing declined.';
      const { data, error } = await supabase.rpc('review_events', { p_ids: ids, p_decision: decision, p_reason: reason });
      if (error) throw error;
      return decision === 'publish' ? `Published ${data} event${data === 1 ? '' : 's'}: live in the app now.` : `Declined ${data}.`;
    });

  const momentUrl = (path: string) => supabase.storage.from('moments').getPublicUrl(path).data.publicUrl;

  const editEvent = async (id: string) => {
    const e = await loadEventForEdit(id);
    if (e) setOpenEvent(e);
    else setMsg({ ok: false, text: 'That event is no longer listed.' });
  };

  if (!items) return <p className="muted">Loading…</p>;
  const nothing = !items.length && !alerts.length && !removed.length && !reports.length && !postReports.length && !pending.length;
  // Search by event name across every section.
  const term = q.trim().toLowerCase();
  const matches = (...texts: (string | null | undefined)[]) => !term || texts.some((t) => t?.toLowerCase().includes(term));
  const alertsShown = alerts.filter((a) => matches(a.title));
  const removedShown = removed.filter((e) => matches(e.title));
  // Events that are over with no date still to come wait in Past events, out of the way.
  const fixesAll = items.filter((c) => matches(c.event?.title));
  const fixes = fixesAll.filter((c) => !isPast(c.event));
  const pastFixes = fixesAll.filter((c) => isPast(c.event));
  const pastCount = pastFixes.length;
  const kinds = [...new Set(fixes.map((c) => c.field))];
  const shown = filter === 'all' ? fixes : fixes.filter((c) => c.field === filter);
  const noMatch = !nothing && !reports.length && !postReports.length && !pending.length && !alertsShown.length && !removedShown.length && !fixes.length && !pastCount;
  const upcomingNothing = !nothing && !noMatch && !term && !reports.length && !postReports.length && !pending.length && !alertsShown.length && !removedShown.length && !fixes.length;

  // Clears Past events: their fixes are rejected (nothing left to fix on an event that's over).
  const clearPast = () =>
    guard(async () => {
      const now = new Date().toISOString();
      if (pastFixes.length) {
        const { error } = await supabase.from('event_corrections').update({ status: 'rejected', reviewed_at: now, note: 'Event is over' }).in('id', pastFixes.map((c) => c.id));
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

      {postReports.length ? (
        <section style={{ marginBottom: 28 }}>
          <h2>Reported posts ({postReports.length})</h2>
          <p className="muted">Posts, Moments and wall posts people reported in the app. Three reports hide a post until you decide. Apple expects reports handled within a day.</p>
          <div className="grid">
            {postReports.map((r) => (
              <div className="card" key={r.post_id}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    {r.media_path ? <img src={momentUrl(r.media_path)} alt="" width={96} height={72} style={{ borderRadius: 8, objectFit: 'cover' }} /> : null}
                    <div>
                      <span className="tag red">{r.reports} report{r.reports === 1 ? '' : 's'} · {r.reasons.join(', ')}</span>
                      {r.state === 'auto_hidden' ? <span className="tag amber">Hidden until reviewed</span> : null}
                      <div><b>@{r.author ?? 'unknown'}</b> <span className="faint">{SCOPE_LABEL[r.scope]}{r.event ? ` on “${r.event}”` : ''} · posted {fmtDate(r.created_at)}</span></div>
                      {r.body ? <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{r.body}</p> : null}
                    </div>
                  </div>
                  <div className="row">
                    <button className="btn danger small" disabled={busy} onClick={() => resolvePost(r, 'remove')}>Remove post</button>
                    <button className="btn danger small" disabled={busy} onClick={() => confirm(`Remove this post and suspend @${r.author ?? 'this person'} for 30 days?`) && banAuthor(r)}>Remove + suspend</button>
                    <button className="btn small" disabled={busy} onClick={() => resolvePost(r, 'keep')}>Keep</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {pending.length ? (
        <section style={{ marginBottom: 28 }}>
          <h2>New events waiting for review ({pending.length})</h2>
          <p className="muted">From imports and feeds that aren’t set to publish on their own. They aren’t in the app until you publish them. “Possible duplicate” means something similar is already listed; compare before publishing.</p>
          <div className="toolbar">
            <button className="btn ok small" disabled={busy} onClick={() => confirm(`Publish all ${pending.length}?`) && review(pending.map((e) => e.id), 'publish')}>Publish all</button>
          </div>
          <div className="grid">
            {pending.map((e) => (
              <div className="card" key={e.id}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <b>{e.title}</b>{' '}
                    <span className="faint">
                      {e.date_status === 'tba' ? 'Date TBA' : fmtDate(e.starts_at)}
                      {e.location_text ? ` · ${e.location_text.split(',')[0]}` : ''}
                      {e.source ? ` · ${e.source.name}` : ''}
                    </span>
                    {e.needs?.length ? <div className="faint">Missing: {e.needs.join(', ')} (shows “Details coming soon”)</div> : null}
                    {e.possible ? <div><span className="tag amber">Possible duplicate</span> <span className="faint">“{e.possible.title}”{e.possible.starts_at ? ` on ${fmtDate(e.possible.starts_at)}` : ''}</span></div> : null}
                  </div>
                  <div className="row">
                    <button className="btn ok small" disabled={busy} onClick={() => review([e.id], 'publish')}>Publish</button>
                    <button className="btn small" disabled={busy} onClick={() => editEvent(e.id)}>Edit</button>
                    <button className="btn danger small" disabled={busy} onClick={() => review([e.id], 'decline')}>Decline</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {reports.length ? (
        <section style={{ marginBottom: 28 }}>
          <h2>Reported people ({reports.length})</h2>
          <p className="muted">Someone in the app reported a person on a Going list. Two photo reports take the photo down on their own; you decide the rest. Apple expects reports handled within a day.</p>
          <div className="grid">
            {reports.map((r) => (
              <div className="card" key={r.id}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="row" style={{ alignItems: 'flex-start' }}>
                    {r.photo_seen ? <img src={r.photo_seen} alt="" width={56} height={56} style={{ borderRadius: 28, objectFit: 'cover' }} /> : null}
                    <div>
                      <span className="tag red">{REPORT_LABEL[r.reason] ?? r.reason}</span>
                      <b>{r.name_seen ? `@${r.name_seen}` : 'No username'}</b>
                      <div className="faint">{r.event ? `On “${r.event.title}” · ` : ''}reported {fmtDate(r.created_at)}</div>
                    </div>
                  </div>
                  <div className="row">
                    {r.name_seen ? <button className="btn danger small" disabled={busy} onClick={() => confirm('Remove this username and retire it for good? They’ll need to pick a new one.') && resolveReport(r, 'username')}>Remove username</button> : null}
                    {r.photo_seen ? <button className="btn danger small" disabled={busy} onClick={() => resolveReport(r, 'photo')}>Remove photo</button> : null}
                    <button className="btn danger small" disabled={busy} onClick={() => confirm('Hide this person on every Going list and remove their photo?') && resolveReport(r, 'hide')}>Hide from lists</button>
                    <button className="btn small" disabled={busy} onClick={() => resolveReport(r, 'dismiss')}>Dismiss</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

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
