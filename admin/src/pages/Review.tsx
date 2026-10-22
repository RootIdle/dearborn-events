import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, supabase } from '../supabase';

type Correction = {
  id: number;
  field: 'location' | 'url' | 'image' | 'time' | 'text' | 'override';
  current_value: string | null;
  proposed_value: Record<string, unknown>;
  evidence_url: string | null;
  note: string | null;
  source_id: number;
  external_uid: string;
  event: { id: string; title: string; starts_at: string } | null;
};

type Draft = {
  id: string;
  permalink: string | null;
  image_url: string | null;
  caption: string | null;
  extracted: { title?: string; starts_at?: string; location?: string; description?: string; confidence?: string; price_text?: string } | null;
  account: { username: string } | null;
};

const LABEL: Record<Correction['field'], string> = { location: 'Location', time: 'Date & time', url: 'More info link', image: 'Image', text: 'Possible typos', override: 'Edit' };

function proposedText(c: Correction): string {
  const v = c.proposed_value;
  if (c.field === 'location') return `${v.name}, ${v.address}`;
  if (c.field === 'url') return String(v.url);
  if (c.field === 'image') return String(v.image_url);
  if (c.field === 'text') return `These words are correct as written: ${(v.words as string[]).join(', ')}`;
  if (c.field === 'time') return `${fmtDate(String(v.starts_at), !v.all_day)}${v.ends_at ? ` – ${fmtDate(String(v.ends_at))}` : ''}${v.all_day ? ' (all day)' : ''}`;
  return JSON.stringify(v);
}

export function ReviewPage({ onChange }: { onChange: () => void }) {
  const [items, setItems] = useState<Correction[] | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [c, d] = await Promise.all([
      supabase
        .from('event_corrections')
        .select('id, field, current_value, proposed_value, evidence_url, note, source_id, external_uid, event:events(id, title, starts_at)')
        .eq('status', 'pending')
        .order('field')
        .order('id')
        .returns<Correction[]>(),
      supabase.from('event_candidates').select('id, permalink, image_url, caption, extracted, account:instagram_accounts(username)').eq('status', 'pending').order('created_at').returns<Draft[]>(),
    ]);
    setItems(c.data ?? []);
    setDrafts(d.data ?? []);
    onChange();
  }, [onChange]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (list: Correction[], status: 'approved' | 'rejected') => {
    if (!list.length) return;
    setBusy(true);
    setMsg(null);
    try {
      const { error } = await supabase.from('event_corrections').update({ status, reviewed_at: new Date().toISOString() }).in('id', list.map((c) => c.id));
      if (error) throw error;
      if (status === 'approved') {
        const { error: applyErr } = await supabase.rpc('apply_event_corrections');
        if (applyErr) throw applyErr;
        // OK'd words: release those descriptions now instead of waiting for the next import.
        const texts = list.filter((c) => c.field === 'text' && c.event).map((c) => c.event!.id);
        if (texts.length) await supabase.from('events').update({ text_flags: null }).in('id', texts);
      }
      setMsg({ ok: true, text: `${status === 'approved' ? 'Approved and live' : 'Rejected'}: ${list.length} item${list.length === 1 ? '' : 's'}.` });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const decideDraft = async (d: Draft, status: 'approved' | 'rejected') => {
    setBusy(true);
    const { error } = await supabase.from('event_candidates').update({ status, reviewed_at: new Date().toISOString() }).eq('id', d.id);
    setMsg(error ? { ok: false, text: errorText(error) } : { ok: true, text: status === 'approved' ? 'Published to the app.' : 'Rejected.' });
    setBusy(false);
    await load();
  };

  if (!items) return <p className="muted">Loading…</p>;
  const kinds = [...new Set(items.map((c) => c.field))];
  const shown = filter === 'all' ? items : items.filter((c) => c.field === filter);

  return (
    <>
      <div className="head">
        <div>
          <h1>Review queue</h1>
          <p className="muted">Nothing here is live until you approve it. Check the source link when in doubt.</p>
        </div>
      </div>
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}

      {drafts.length ? (
        <section style={{ marginBottom: 28 }}>
          <h2>Instagram drafts ({drafts.length})</h2>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
            {drafts.map((d) => (
              <div className="card" key={d.id}>
                {d.image_url ? <img className="preview" src={d.image_url} alt="" /> : null}
                <h2 style={{ marginTop: 10 }}>{d.extracted?.title ?? '(no title)'}</h2>
                <dl className="diff">
                  <dt>When</dt>
                  <dd>{d.extracted?.starts_at ? fmtDate(d.extracted.starts_at) : '?'}</dd>
                  <dt>Where</dt>
                  <dd>{d.extracted?.location ?? '?'}</dd>
                  <dt>From</dt>
                  <dd>
                    @{d.account?.username} {d.permalink ? <a href={d.permalink} target="_blank" rel="noreferrer">view post</a> : null}
                  </dd>
                  <dt>Confidence</dt>
                  <dd>{d.extracted?.confidence ?? '?'}</dd>
                </dl>
                <div className="row">
                  <button className="btn ok small" disabled={busy} onClick={() => decideDraft(d, 'approved')}>Publish</button>
                  <button className="btn danger small" disabled={busy} onClick={() => decideDraft(d, 'rejected')}>Reject</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All kinds ({items.length})</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {LABEL[k]} ({items.filter((c) => c.field === k).length})
            </option>
          ))}
        </select>
        {shown.length ? (
          <>
            <button className="btn ok small" disabled={busy} onClick={() => confirm(`Approve all ${shown.length} shown?`) && decide(shown, 'approved')}>
              Approve all shown
            </button>
            <button className="btn danger small" disabled={busy} onClick={() => confirm(`Reject all ${shown.length} shown?`) && decide(shown, 'rejected')}>
              Reject all shown
            </button>
          </>
        ) : null}
      </div>

      {!shown.length ? <div className="card empty">All caught up. Nothing waiting for review.</div> : null}
      <div className="grid">
        {shown.map((c) => (
          <div className="card" key={c.id}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <span className={`tag ${c.field === 'text' ? 'red' : c.field === 'location' || c.field === 'time' ? 'amber' : ''}`}>{LABEL[c.field]}</span>
                <b>{c.event?.title ?? '(event no longer listed)'}</b>{' '}
                <span className="faint">{c.event ? fmtDate(c.event.starts_at) : ''}</span>
              </div>
              <div className="row">
                <button className="btn ok small" disabled={busy} onClick={() => decide([c], 'approved')}>Approve</button>
                <button className="btn danger small" disabled={busy} onClick={() => decide([c], 'rejected')}>Reject</button>
              </div>
            </div>
            <dl className="diff">
              <dt>Now</dt>
              <dd>{c.current_value ? (c.field === 'text' ? c.current_value.slice(0, 400) + (c.current_value.length > 400 ? '…' : '') : c.current_value) : <span className="faint">(nothing)</span>}</dd>
              <dt>Proposed</dt>
              <dd>{c.field === 'image' ? <img className="preview" src={String(c.proposed_value.image_url)} alt="" /> : proposedText(c)}</dd>
              {c.note ? (
                <>
                  <dt>Why</dt>
                  <dd>{c.note}</dd>
                </>
              ) : null}
              {c.evidence_url ? (
                <>
                  <dt>Source</dt>
                  <dd>
                    <a href={c.evidence_url} target="_blank" rel="noreferrer">{c.evidence_url}</a>
                  </dd>
                </>
              ) : null}
            </dl>
            {c.field === 'text' ? <p className="faint">To fix the wording instead, edit the event’s description under Events; that also releases it.</p> : null}
          </div>
        ))}
      </div>
    </>
  );
}
