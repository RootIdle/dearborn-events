import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, supabase } from '../supabase';

type Stats = { devices: number; new_events: number; updates: number; reminders: number; sent_7d: number; errors_7d: number };
type Announcement = { id: string; created_at: string; title: string; body: string; audience: string; status: string; sent_count: number | null; sent_at: string | null };
type Log = { id: number; kind: string; title: string; body: string; status: string; error: string | null; sent_at: string };

/** Push notifications: who opted in, announcements, and what was sent. Sending runs after each import. */
export function NotificationsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [items, setItems] = useState<Announcement[]>([]);
  const [log, setLog] = useState<Log[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'new_events' | 'all'>('new_events');
  const [eventQuery, setEventQuery] = useState('');
  const [eventOptions, setEventOptions] = useState<{ id: string; title: string; starts_at: string }[]>([]);
  const [eventId, setEventId] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const [s, a, l] = await Promise.all([
      supabase.rpc('admin_push_stats'),
      supabase.from('push_announcements').select('*').order('created_at', { ascending: false }).limit(20).returns<Announcement[]>(),
      supabase.from('notification_log').select('id, kind, title, body, status, error, sent_at').order('sent_at', { ascending: false }).limit(50).returns<Log[]>(),
    ]);
    setStats(s.data as Stats);
    setItems(a.data ?? []);
    setLog(l.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (eventQuery.trim().length < 2) return setEventOptions([]);
    const t = setTimeout(async () => {
      const { data } = await supabase.from('events').select('id, title, starts_at').ilike('title', `%${eventQuery.trim()}%`).gte('starts_at', new Date().toISOString()).is('duplicate_of', null).order('starts_at').limit(8);
      setEventOptions(data ?? []);
    }, 250);
    return () => clearTimeout(t);
  }, [eventQuery]);

  const queue = async () => {
    setMsg(null);
    const { error } = await supabase.from('push_announcements').insert({ title: title.trim(), body: body.trim(), audience, event_id: eventId || null });
    if (error) return setMsg({ ok: false, text: errorText(error) });
    setTitle('');
    setBody('');
    setEventId('');
    setEventQuery('');
    setMsg({ ok: true, text: 'Queued. It goes out with the next notification run (after the next import).' });
    load();
  };

  const cancel = async (id: string) => {
    await supabase.from('push_announcements').update({ status: 'cancelled' }).eq('id', id).eq('status', 'queued');
    load();
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>Notifications</h1>
          <p className="muted">People choose what they get: updates to events they follow, day-before reminders, and new-event roundups.</p>
        </div>
      </div>

      {stats ? (
        <div className="grid stats" style={{ marginBottom: 18 }}>
          <div className="card stat"><b>{stats.devices}</b>devices opted in</div>
          <div className="card stat"><b>{stats.updates}</b>get updates</div>
          <div className="card stat"><b>{stats.reminders}</b>get reminders</div>
          <div className="card stat"><b>{stats.new_events}</b>get new-event roundups</div>
          <div className="card stat"><b>{stats.sent_7d}</b>sent in 7 days<div className="faint">{stats.errors_7d} failed</div></div>
        </div>
      ) : null}

      <div className="card" style={{ marginBottom: 18 }}>
        <h2>Send an announcement</h2>
        {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}
        <div className="form">
          <div className="field full">
            <label>Title ({title.length}/60)</label>
            <input maxLength={60} value={title} placeholder="This weekend in Dearborn" onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field full">
            <label>Message ({body.length}/180)</label>
            <textarea maxLength={180} value={body} placeholder="Festival of Trees opens Saturday. Rooms full of decorated trees, all for a good cause." onChange={(e) => setBody(e.target.value)} />
          </div>
          <div className="field">
            <label>Open this event when tapped (optional)</label>
            <input value={eventQuery} placeholder="Search events" onChange={(e) => { setEventQuery(e.target.value); setEventId(''); }} />
            {eventOptions.length && !eventId ? (
              <div className="card" style={{ padding: 6 }}>
                {eventOptions.map((o) => (
                  <button key={o.id} className="btn small" style={{ margin: 3 }} onClick={() => { setEventId(o.id); setEventQuery(o.title); setEventOptions([]); }}>
                    {o.title} · {fmtDate(o.starts_at, false)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="field">
            <label>Who gets it</label>
            <select value={audience} onChange={(e) => setAudience(e.target.value as 'new_events' | 'all')}>
              <option value="new_events">People who want new-event roundups ({stats?.new_events ?? 0})</option>
              <option value="all">Everyone with notifications on ({stats?.devices ?? 0}), for important news only</option>
            </select>
          </div>
        </div>
        <button className="btn primary" style={{ marginTop: 12 }} disabled={title.trim().length < 3 || body.trim().length < 3} onClick={() => confirm('Queue this announcement?') && queue()}>
          Queue announcement
        </button>
      </div>

      {items.length ? (
        <>
          <h2>Announcements</h2>
          <table style={{ marginBottom: 18 }}>
            <thead>
              <tr><th>Announcement</th><th>Audience</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.title}</b><div className="faint">{a.body}</div></td>
                  <td className="faint">{a.audience === 'all' ? 'Everyone' : 'Roundup subscribers'}</td>
                  <td>
                    <span className={`tag ${a.status === 'sent' ? 'green' : a.status === 'cancelled' ? 'red' : 'amber'}`}>{a.status}</span>
                    {a.sent_at ? <div className="faint">{a.sent_count} sent · {fmtDate(a.sent_at)}</div> : null}
                  </td>
                  <td>{a.status === 'queued' ? <button className="btn small danger" onClick={() => cancel(a.id)}>Cancel</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}

      <h2>Recently sent</h2>
      {log.length ? (
        <table>
          <thead>
            <tr><th>When</th><th>Type</th><th>Notification</th><th>Result</th></tr>
          </thead>
          <tbody>
            {log.map((l) => (
              <tr key={l.id}>
                <td className="faint" style={{ whiteSpace: 'nowrap' }}>{fmtDate(l.sent_at)}</td>
                <td><span className="tag">{l.kind.replace('_', ' ')}</span></td>
                <td><b>{l.title}</b><div className="faint">{l.body}</div></td>
                <td>{l.status === 'sent' ? <span className="tag green">sent</span> : <span className="tag red">{l.error ?? 'error'}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="card empty">Nothing sent yet. Notifications start once people turn them on in the App Store version.</div>
      )}
    </>
  );
}
