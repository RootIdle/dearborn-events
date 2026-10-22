import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, fromLocalInput, supabase, toLocalInput } from '../supabase';
import { Drawer } from './Promotions';

export type Alert = {
  id: string;
  title: string;
  body: string | null;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  starts_at: string;
  expires_at: string;
  url: string | null;
  event_id: string | null;
};

export function AlertsPage() {
  const [rows, setRows] = useState<Alert[] | null>(null);
  const [editing, setEditing] = useState<Alert | 'new' | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('alerts').select('*').gte('expires_at', new Date().toISOString()).order('starts_at').returns<Alert[]>();
    setRows(data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const now = Date.now();
  return (
    <>
      <div className="head">
        <div>
          <h1>City alerts</h1>
          <p className="muted">Closures, siren tests, voting and anything urgent. Calendar alerts appear on their own; add your own here.</p>
        </div>
        <button className="btn primary" onClick={() => setEditing('new')}>+ Add alert</button>
      </div>
      {!rows ? <p className="muted">Loading…</p> : null}
      {rows && !rows.length ? <div className="card empty">No current or upcoming alerts.</div> : null}
      {rows?.length ? (
        <table>
          <thead>
            <tr>
              <th>Alert</th>
              <th>Priority</th>
              <th>Shows</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const live = Date.parse(a.starts_at) <= now;
              return (
                <tr key={a.id} className="click" onClick={() => setEditing(a)}>
                  <td>
                    <b>{a.title}</b>
                    {a.body ? <div className="faint">{a.body.slice(0, 120)}</div> : null}
                  </td>
                  <td>
                    <span className={`tag ${a.priority === 'urgent' || a.priority === 'high' ? 'red' : a.priority === 'normal' ? 'amber' : ''}`}>{a.priority}</span>
                  </td>
                  <td>
                    {live ? <span className="tag green">Live</span> : null}
                    {fmtDate(a.starts_at)} – {fmtDate(a.expires_at)}
                  </td>
                  <td className="faint">{a.event_id ? 'City calendar' : 'You'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      {editing ? <AlertEditor alert={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} /> : null}
    </>
  );
}

export function AlertEditor({ alert, onClose, onSaved }: { alert: Alert | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    title: alert?.title ?? '',
    body: alert?.body ?? '',
    priority: alert?.priority ?? 'normal',
    starts_at: toLocalInput(alert?.starts_at ?? new Date().toISOString()),
    expires_at: toLocalInput(alert?.expires_at ?? new Date(Date.now() + 86_400_000).toISOString()),
    url: alert?.url ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    setBusy(true);
    setError(null);
    const row = {
      title: f.title.trim(),
      body: f.body.trim() || null,
      priority: f.priority,
      starts_at: fromLocalInput(f.starts_at),
      expires_at: fromLocalInput(f.expires_at),
      url: f.url.trim() || null,
    };
    // Saving counts as reviewed.
    const reviewed = { ...row, reviewed_at: new Date().toISOString() };
    const { error } = !row.title ? { error: new Error('Title is required.') } : alert ? await supabase.from('alerts').update(reviewed).eq('id', alert.id) : await supabase.from('alerts').insert(reviewed);
    setBusy(false);
    if (error) setError(errorText(error));
    else onSaved();
  };

  const remove = async () => {
    if (!alert || !confirm(`Remove “${alert.title}”?`)) return;
    // Calendar-made alerts would come back on the next import, so end them instead of deleting.
    const { error } = alert.event_id
      ? await supabase.from('alerts').update({ expires_at: new Date().toISOString() }).eq('id', alert.id)
      : await supabase.from('alerts').delete().eq('id', alert.id);
    if (error) setError(errorText(error));
    else onSaved();
  };

  return (
    <Drawer title={alert ? 'Edit alert' : 'Add alert'} busy={busy} error={error} onClose={onClose} onSave={save}>
      <div className="form">
        <div className="field full">
          <label>Title</label>
          <input value={f.title} onChange={(e) => set('title', e.target.value)} />
        </div>
        <div className="field full">
          <label>Details</label>
          <textarea value={f.body} onChange={(e) => set('body', e.target.value)} />
        </div>
        <div className="field">
          <label>Priority</label>
          <select value={f.priority} onChange={(e) => set('priority', e.target.value)}>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>
        <div className="field">
          <label>Link (optional)</label>
          <input value={f.url} onChange={(e) => set('url', e.target.value)} />
        </div>
        <div className="field">
          <label>Show from</label>
          <input type="datetime-local" value={f.starts_at} onChange={(e) => set('starts_at', e.target.value)} />
        </div>
        <div className="field">
          <label>Until</label>
          <input type="datetime-local" value={f.expires_at} onChange={(e) => set('expires_at', e.target.value)} />
        </div>
      </div>
      {alert ? (
        <div style={{ marginTop: 24 }}>
          <button className="btn danger" onClick={remove}>{alert.event_id ? 'End this alert now' : 'Delete alert'}</button>
        </div>
      ) : null}
    </Drawer>
  );
}
