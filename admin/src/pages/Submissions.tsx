import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, fromLocalInput, safeUrl, supabase, toLocalInput } from '../supabase';
import { loadEditorContext, type Category } from './Events';

type Submission = {
  id: string;
  created_at: string;
  status: 'pending' | 'approved' | 'rejected';
  submitter_name: string;
  submitter_email: string;
  organization: string | null;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  venue_name: string;
  address: string | null;
  category_id: number | null;
  price_text: string | null;
  url: string | null;
  image_path: string | null;
  via: 'web' | 'app';
  review_note: string | null;
  event_id: string | null;
};

/** Events sent in through exploredearborn.com/submit (and the app's link to it). Nothing is public until approved. */
export function SubmissionsPage({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [rows, setRows] = useState<Submission[] | null>(null);
  const [ctx, setCtx] = useState<{ categories: Category[]; adminSource: number | null } | null>(null);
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
          <p className="muted">Events organizers sent through the form. Edit anything, then approve to publish it in the app.</p>
        </div>
        <a className="btn" href="https://exploredearborn.com/submit/" target="_blank" rel="noreferrer noopener">Open the form</a>
      </div>
      <div className="row" style={{ marginBottom: 16 }}>
        {(['pending', 'approved', 'rejected'] as const).map((s) => (
          <button key={s} className={`btn${status === s ? ' primary' : ''}`} onClick={() => setStatus(s)}>
            {s === 'pending' ? 'Waiting' : s === 'approved' ? 'Approved' : 'Rejected'}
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

function SubmissionCard({ s, ctx, onDone }: { s: Submission; ctx: { categories: Category[]; adminSource: number | null } | null; onDone: (text: string, ok: boolean) => void }) {
  const [flyer, setFlyer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(s.review_note ?? '');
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
    url: s.url ?? '',
  });
  const set = (k: keyof typeof f, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const pending = s.status === 'pending';

  // The flyer bucket is private: admins see it through a short-lived link.
  useEffect(() => {
    if (!s.image_path) return;
    supabase.storage.from('submissions').createSignedUrl(s.image_path, 600).then(({ data }) => setFlyer(data?.signedUrl ?? null));
  }, [s.image_path]);

  const approve = async () => {
    if (!ctx?.adminSource) return onDone('The admin source is missing (run the latest migration).', false);
    setBusy(true);
    try {
      // Copy the flyer into the public image bucket.
      let imageUrl: string | null = null;
      if (s.image_path) {
        const { data: blob, error } = await supabase.storage.from('submissions').download(s.image_path);
        if (error) throw error;
        const path = `admin/${crypto.randomUUID()}.${s.image_path.split('.').pop()}`;
        const up = await supabase.storage.from('event-images').upload(path, blob, { contentType: blob.type, upsert: false });
        if (up.error) throw up.error;
        imageUrl = supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl;
      }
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
          starts_at: fromLocalInput(f.starts_at),
          ends_at: f.ends_at && !f.all_day ? fromLocalInput(f.ends_at) : null,
          all_day: f.all_day,
          category_id: f.category_id ? Number(f.category_id) : null,
          price_text: f.price_text.trim() || null,
          is_free: /^free$/i.test(f.price_text.trim()) || null,
          url: safeUrl(f.url.trim()),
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
      const done = await supabase.from('event_submissions').update({ status: 'approved', event_id: ev.id, reviewed_at: new Date().toISOString(), review_note: note || null }).eq('id', s.id);
      if (done.error) throw done.error;
      onDone(`Published “${f.title}”.`, true);
    } catch (e) {
      onDone(errorText(e), false);
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    setBusy(true);
    const { error } = await supabase.from('event_submissions').update({ status: 'rejected', reviewed_at: new Date().toISOString(), review_note: note || null }).eq('id', s.id);
    setBusy(false);
    onDone(error ? errorText(error) : `Rejected “${s.title}”.`, !error);
  };

  const input = (k: keyof typeof f, label: string, type = 'text', full = false) => (
    <div className={`field${full ? ' full' : ''}`}>
      <label>{label}</label>
      <input type={type} value={String(f[k])} disabled={!pending} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <b>{s.submitter_name}</b> <span className="faint">{s.submitter_email}{s.organization ? ` · ${s.organization}` : ''} · sent {fmtDate(s.created_at)} from the {s.via === 'app' ? 'app' : 'website'}</span>
        </div>
        {pending ? (
          <div className="row">
            <button className="btn ok small" disabled={busy || !f.title.trim() || !f.starts_at} onClick={approve}>Approve and publish</button>
            <button className="btn danger small" disabled={busy} onClick={reject}>Reject</button>
          </div>
        ) : (
          <span className={`tag ${s.status === 'approved' ? 'green' : 'red'}`}>{s.status}</span>
        )}
      </div>
      <div className="grid" style={{ gridTemplateColumns: flyer ? '1fr 260px' : '1fr', marginTop: 12 }}>
        <div className="form">
          {input('title', 'Event name', 'text', true)}
          {input('starts_at', 'Starts', 'datetime-local')}
          {input('ends_at', 'Ends', 'datetime-local')}
          <label className="check full">
            <input type="checkbox" checked={f.all_day} disabled={!pending} onChange={(e) => set('all_day', e.target.checked)} /> All day
          </label>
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
          {input('price_text', 'Price')}
          {input('url', 'Link', 'text', true)}
          <div className="field full">
            <label>Description</label>
            <textarea value={f.description} disabled={!pending} onChange={(e) => set('description', e.target.value)} />
          </div>
          <div className="field full">
            <label>Private note (only admins see it)</label>
            <input value={note} disabled={!pending} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        {flyer ? <img className="preview" style={{ maxHeight: 360, objectFit: 'contain', background: '#fff' }} src={flyer} alt="Flyer" /> : null}
      </div>
    </div>
  );
}
