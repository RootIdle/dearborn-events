import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, fromLocalInput, safeUrl, supabase, toLocalInput } from '../supabase';
import { loadEditorContext, type Category } from './Events';

type Status = 'pending' | 'approved' | 'rejected' | 'withdrawn';
type SessionIn = { starts_at: string; ends_at: string | null; all_day: boolean };

type Submission = {
  id: string;
  created_at: string;
  status: Status;
  submitter_name: string;
  submitter_email: string;
  phone: string | null;
  organization: string | null;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  sessions: SessionIn[] | null;
  venue_name: string;
  address: string | null;
  category_id: number | null;
  price_text: string | null;
  is_free: boolean | null;
  url: string | null;
  ticket_url: string | null;
  proof_url: string | null;
  image_path: string | null;
  image_paths: string[] | null;
  user_id: string | null;
  via: 'web' | 'app';
  review_note: string | null;
  feedback: string | null;
  event_id: string | null;
};

/** What we know about the organizer: their account and how their earlier submissions went. */
type Organizer = { blocked: boolean; website: string | null; approved: number; rejected: number };

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Detroit', hour: 'numeric', minute: '2-digit' });

type Ctx = { categories: Category[]; adminSource: number | null };

const TABS: { status: Status; label: string }[] = [
  { status: 'pending', label: 'Waiting' },
  { status: 'approved', label: 'Approved' },
  { status: 'rejected', label: 'Rejected' },
  { status: 'withdrawn', label: 'Withdrawn' },
];

/**
 * Events organizers sent from their accounts at exploredearborn.com/submit (the app links there).
 * Nothing is public until approved here. Check the proof link first: it's how we know the event is real.
 */
export function SubmissionsPage({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState<Status>('pending');
  const [rows, setRows] = useState<Submission[] | null>(null);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('event_submissions').select('*').eq('status', status).order('created_at', { ascending: status === 'pending' }).limit(200).returns<Submission[]>();
    setRows(data ?? []);
    onChange();
  }, [status, onChange]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    loadEditorContext().then(setCtx);
  }, []);

  return (
    <>
      <div className="head">
        <div>
          <h1>Submissions</h1>
          <p className="muted">
            Events organizers sent from their accounts. Open the proof link to make sure the event is real, edit anything, then approve to publish it in the app.
          </p>
        </div>
        <a className="btn" href="https://exploredearborn.com/submit/" target="_blank" rel="noreferrer noopener">Open the organizer page</a>
      </div>
      <div className="row" style={{ marginBottom: 16 }}>
        {TABS.map((t) => (
          <button key={t.status} className={`btn${status === t.status ? ' primary' : ''}`} onClick={() => setStatus(t.status)}>
            {t.label}
          </button>
        ))}
      </div>
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}
      {!rows ? <p className="muted">Loading…</p> : null}
      {rows && !rows.length ? <div className="card empty">{status === 'pending' ? 'No submissions waiting. Share exploredearborn.com/submit with organizers.' : 'Nothing here yet.'}</div> : null}
      <div className="grid">
        {rows?.map((s) => (
          <SubmissionCard key={s.id} s={s} ctx={ctx} onDone={(text, ok) => { setMsg({ ok, text }); load(); }} />
        ))}
      </div>
    </>
  );
}

/** The organizer's earlier submissions (not this one) and whether the account is blocked. */
function useOrganizer(s: Submission): [Organizer | null, (blocked: boolean) => Promise<string | null>] {
  const [org, setOrg] = useState<Organizer | null>(null);
  useEffect(() => {
    if (!s.user_id) return;
    Promise.all([
      supabase.from('submitter_profiles').select('blocked, website').eq('user_id', s.user_id).maybeSingle<{ blocked: boolean; website: string | null }>(),
      supabase.from('event_submissions').select('status').eq('user_id', s.user_id).neq('id', s.id).returns<{ status: Status }[]>(),
    ]).then(([p, h]) => {
      const past = h.data ?? [];
      setOrg({
        blocked: !!p.data?.blocked,
        website: p.data?.website ?? null,
        approved: past.filter((x) => x.status === 'approved').length,
        rejected: past.filter((x) => x.status === 'rejected').length,
      });
    });
  }, [s.user_id, s.id]);
  const setBlocked = async (blocked: boolean) => {
    const { error } = await supabase.from('submitter_profiles').update({ blocked }).eq('user_id', s.user_id!);
    if (error) return errorText(error);
    setOrg((o) => (o ? { ...o, blocked } : o));
    return null;
  };
  return [org, setBlocked];
}

function SubmissionCard({ s, ctx, onDone }: { s: Submission; ctx: Ctx | null; onDone: (text: string, ok: boolean) => void }) {
  const [photos, setPhotos] = useState<{ path: string; url: string }[]>([]);
  const [main, setMain] = useState(s.image_path);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(s.review_note ?? '');
  const [feedback, setFeedback] = useState(s.feedback ?? '');
  const [org, setBlocked] = useOrganizer(s);
  const dates = s.sessions && s.sessions.length > 1 ? s.sessions : null;
  const [f, setF] = useState({
    title: s.title,
    description: s.description ?? '',
    starts_at: toLocalInput(s.starts_at),
    ends_at: toLocalInput(s.ends_at),
    all_day: s.all_day,
    venue_name: s.venue_name,
    address: s.address ?? '',
    category_id: s.category_id ? String(s.category_id) : '',
    price_text: s.price_text ?? '',
    is_free: s.is_free ?? /^free$/i.test(s.price_text ?? ''),
    url: s.url ?? '',
    ticket_url: s.ticket_url ?? '',
  });
  const set = (k: keyof typeof f, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const pending = s.status === 'pending';
  const proof = safeUrl(s.proof_url);

  // The photo bucket is private: admins see the photos through short-lived links.
  useEffect(() => {
    const paths = [s.image_path, ...(s.image_paths ?? [])].filter((p): p is string => !!p);
    if (!paths.length) return;
    supabase.storage.from('submissions').createSignedUrls(paths, 600).then(({ data }) =>
      setPhotos((data ?? []).flatMap((x) => (x.signedUrl && x.path ? [{ path: x.path, url: x.signedUrl }] : []))),
    );
  }, [s.image_path, s.image_paths]);

  const approve = async () => {
    if (!ctx?.adminSource) return onDone('The admin source is missing (run the latest migration).', false);
    setBusy(true);
    try {
      // Copy the chosen photo into the public image bucket.
      let imageUrl: string | null = null;
      if (main) {
        const { data: blob, error } = await supabase.storage.from('submissions').download(main);
        if (error) throw error;
        const path = `admin/${crypto.randomUUID()}.${main.split('.').pop()}`;
        const up = await supabase.storage.from('event-images').upload(path, blob, { contentType: blob.type, upsert: false });
        if (up.error) throw up.error;
        imageUrl = supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl;
      }
      // Several dates: the event sits on the next one still to come, with all of them in sessions.
      const sessions = dates?.map((d) => ({ ...d, status: 'scheduled' as const }));
      const next = sessions?.find((d) => Date.parse(d.ends_at ?? d.starts_at) > Date.now()) ?? sessions?.[sessions.length - 1];
      const uid = `submission:${s.id}`;
      const { data: ev, error } = await supabase
        .from('events')
        .insert({
          source_id: ctx.adminSource,
          external_uid: uid,
          dedupe_hash: `admin:${uid}`,
          status: 'scheduled',
          kind: 'event',
          title: f.title.trim(),
          description: f.description.trim() || null,
          starts_at: next ? next.starts_at : fromLocalInput(f.starts_at),
          ends_at: next ? next.ends_at : f.ends_at ? fromLocalInput(f.ends_at) : null,
          all_day: next ? next.all_day : f.all_day,
          sessions: sessions ?? null,
          category_id: f.category_id ? Number(f.category_id) : null,
          price_text: f.is_free ? 'Free' : f.price_text.trim() || null,
          is_free: f.is_free,
          url: safeUrl(f.url.trim()),
          ticket_url: safeUrl(f.ticket_url.trim()),
          image_url: imageUrl,
          organizer_name: s.organization,
        })
        .select('id')
        .single();
      if (error) throw error;
      // Venue + address through the same path as every other location (venues table).
      const loc = await supabase.from('event_corrections').insert({
        source_id: ctx.adminSource, external_uid: uid, event_id: ev.id, field: 'location',
        proposed_value: { name: f.venue_name.trim(), address: f.address.trim() }, status: 'approved', reviewed_at: new Date().toISOString(), note: 'From an approved submission',
      });
      if (loc.error) throw loc.error;
      await supabase.rpc('apply_event_corrections');
      const done = await supabase
        .from('event_submissions')
        .update({ status: 'approved', event_id: ev.id, reviewed_at: new Date().toISOString(), review_note: note || null, feedback: feedback.trim() || null })
        .eq('id', s.id);
      if (done.error) throw done.error;
      onDone(`Published “${f.title}”. Open it in Events to add the Arabic, a why line, or its home screen spot.`, true);
    } catch (e) {
      onDone(errorText(e), false);
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    setBusy(true);
    const { error } = await supabase
      .from('event_submissions')
      .update({ status: 'rejected', reviewed_at: new Date().toISOString(), review_note: note || null, feedback: feedback.trim() || null })
      .eq('id', s.id);
    setBusy(false);
    onDone(error ? errorText(error) : `Rejected “${s.title}”.`, !error);
  };

  const block = async () => {
    if (!org) return;
    const next = !org.blocked;
    if (next && !confirm(`Block ${s.submitter_name}? They won’t be able to submit events anymore.`)) return;
    const err = await setBlocked(next);
    if (err) onDone(err, false);
  };

  const input = (k: keyof typeof f, label: string, type = 'text', full = false, placeholder = '') => (
    <div className={`field${full ? ' full' : ''}`}>
      <label>{label}</label>
      <input type={type} value={String(f[k])} placeholder={placeholder} disabled={!pending} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <b>{s.submitter_name}</b>
          {s.organization ? <span className="faint"> · {s.organization}</span> : null}
          <div className="faint">
            <a href={`mailto:${s.submitter_email}`}>{s.submitter_email}</a>
            {s.phone ? <> · <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>{s.phone}</a></> : null}
            {org?.website && safeUrl(org.website) ? <> · <a href={safeUrl(org.website)!} target="_blank" rel="noreferrer noopener">website ↗</a></> : null}
            {' '}· sent {fmtDate(s.created_at)}
          </div>
          <div style={{ marginTop: 4 }}>
            {!s.user_id ? <span className="tag">Old form, no account</span> : null}
            {org ? (
              org.approved || org.rejected ? (
                <span className="tag">{org.approved} approved · {org.rejected} rejected before</span>
              ) : (
                <span className="tag amber">First submission</span>
              )
            ) : null}
            {org?.blocked ? <span className="tag red">Blocked</span> : null}
            {org ? (
              <button className="btn small" style={{ marginLeft: 4 }} onClick={block}>{org.blocked ? 'Unblock' : 'Block organizer'}</button>
            ) : null}
          </div>
        </div>
        {pending ? (
          <div className="row">
            <button className="btn ok small" disabled={busy || !f.title.trim() || (!dates && !f.starts_at)} onClick={approve}>Approve and publish</button>
            <button className="btn danger small" disabled={busy} onClick={reject}>Reject</button>
          </div>
        ) : (
          <span className={`tag ${s.status === 'approved' ? 'green' : s.status === 'rejected' ? 'red' : ''}`}>{s.status}</span>
        )}
      </div>

      <div className={`notice ${proof ? 'warn' : 'err'}`} style={{ marginTop: 12 }}>
        {proof ? (
          <>
            <b>Proof:</b>{' '}
            <a href={proof} target="_blank" rel="noreferrer noopener">{proof}</a>
            <div className="faint">Open it and check the name, date and place match before approving.</div>
          </>
        ) : (
          'No proof link (sent with the old form). Check the event yourself before approving.'
        )}
      </div>

      <div className="grid" style={{ gridTemplateColumns: photos.length ? '1fr 260px' : '1fr', marginTop: 12 }}>
        <div className="form">
          {input('title', 'Event name', 'text', true)}
          {dates ? (
            <div className="field full">
              <label>{dates.length} dates</label>
              <div className="faint">
                {dates.map((d) => (
                  <div key={d.starts_at}>{fmtDate(d.starts_at, !d.all_day)}{d.all_day ? ' · all day' : d.ends_at ? ` – ${timeOf(d.ends_at)}` : ''}</div>
                ))}
              </div>
              <span className="faint">Fix any date after publishing, in Events.</span>
            </div>
          ) : (
            <>
              {input('starts_at', 'Starts', 'datetime-local')}
              {input('ends_at', 'Ends', 'datetime-local')}
              <label className="check full">
                <input type="checkbox" checked={f.all_day} disabled={!pending} onChange={(e) => set('all_day', e.target.checked)} /> All day
              </label>
            </>
          )}
          {input('venue_name', 'Venue')}
          {input('address', 'Address')}
          <div className="field">
            <label>Category</label>
            <select value={f.category_id} disabled={!pending} onChange={(e) => set('category_id', e.target.value)}>
              <option value="">(none)</option>
              {ctx?.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Price</label>
            <div className="row">
              <label className="check">
                <input type="checkbox" checked={f.is_free} disabled={!pending} onChange={(e) => set('is_free', e.target.checked)} /> Free
              </label>
              {!f.is_free ? <input value={f.price_text} placeholder="$10 · kids $5" disabled={!pending} onChange={(e) => set('price_text', e.target.value)} /> : null}
            </div>
          </div>
          {input('ticket_url', 'Tickets or registration link', 'text', true, 'https://')}
          {input('url', 'Event page', 'text', true, 'https://')}
          <div className="field full">
            <label>Description</label>
            <textarea rows={8} value={f.description} disabled={!pending} onChange={(e) => set('description', e.target.value)} />
          </div>
          <div className="field full">
            <label>Message to the organizer (they see it on their submit page)</label>
            <input value={feedback} placeholder="e.g. Approved with a shorter description, or why it wasn’t approved" disabled={!pending} onChange={(e) => setFeedback(e.target.value)} />
          </div>
          <div className="field full">
            <label>Private note (only admins see it)</label>
            <input value={note} disabled={!pending} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        {photos.length ? (
          <div className="grid" style={{ gap: 8, alignContent: 'start' }}>
            {photos.map((p) => (
              <button
                key={p.path}
                type="button"
                className={`photo-pick${p.path === main ? ' on' : ''}`}
                disabled={!pending}
                onClick={() => setMain(p.path)}
                title={p.path === main ? 'The event’s photo' : 'Use this photo for the event'}>
                <img className="preview" style={{ maxHeight: 360, objectFit: 'contain', background: '#fff' }} src={p.url} alt="Submitted photo" />
                {photos.length > 1 ? <span className="faint">{p.path === main ? '✓ Event photo' : 'Use this one'}</span> : null}
              </button>
            ))}
            <a className="faint" href={photos.find((p) => p.path === main)?.url ?? photos[0].url} target="_blank" rel="noreferrer noopener">Open full size ↗</a>
          </div>
        ) : null}
      </div>
    </div>
  );
}
