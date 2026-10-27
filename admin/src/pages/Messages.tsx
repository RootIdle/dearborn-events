import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, supabase } from '../supabase';

type Message = {
  id: string;
  created_at: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  page: string | null;
  lang: 'en' | 'ar';
  status: 'new' | 'done';
  email_id: string | null;
  email_error: string | null;
};

const TOPICS: Record<string, string> = {
  general: 'General question',
  correction: 'Event correction',
  promote: 'Promoting an event',
  account: 'Account or privacy request',
  partner: 'Partnership or press',
  other: 'Something else',
};

/** Messages from exploredearborn.com/contact. Each one is also emailed to the team; reply from your email. */
export function MessagesPage({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState<'new' | 'done'>('new');
  const [rows, setRows] = useState<Message[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('contact_messages').select('*').eq('status', status).order('created_at', { ascending: false }).limit(200).returns<Message[]>();
    setRows(data ?? []);
    onChange();
  }, [status, onChange]);

  useEffect(() => {
    load();
  }, [load]);

  const mark = async (m: Message, next: 'new' | 'done') => {
    const { error } = await supabase.from('contact_messages').update({ status: next, handled_at: next === 'done' ? new Date().toISOString() : null }).eq('id', m.id);
    setMsg(error ? { ok: false, text: errorText(error) } : null);
    load();
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>Messages</h1>
          <p className="muted">Sent through the website’s contact form. Each one is also emailed to you; reply to that email to answer.</p>
        </div>
        <a className="btn" href="https://exploredearborn.com/contact/" target="_blank" rel="noreferrer noopener">Open the form</a>
      </div>
      <div className="row" style={{ marginBottom: 16 }}>
        {(['new', 'done'] as const).map((s) => (
          <button key={s} className={`btn${status === s ? ' primary' : ''}`} onClick={() => setStatus(s)}>
            {s === 'new' ? 'New' : 'Answered'}
          </button>
        ))}
      </div>
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}
      {!rows ? <p className="muted">Loading…</p> : null}
      {rows && !rows.length ? <div className="card empty">{status === 'new' ? 'No new messages.' : 'Nothing here yet.'}</div> : null}
      <div className="grid">
        {rows?.map((m) => (
          <div key={m.id} className="card">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <strong>{TOPICS[m.topic] ?? m.topic}</strong>
              <span className="muted">{fmtDate(m.created_at)}</span>
            </div>
            <p style={{ margin: '6px 0' }}>
              {m.name} · <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${TOPICS[m.topic] ?? 'Your message'}`)}`}>{m.email}</a>
              {m.lang === 'ar' ? <span className="muted"> · wrote in Arabic</span> : null}
            </p>
            <p style={{ whiteSpace: 'pre-wrap', margin: '10px 0' }} dir="auto">{m.message}</p>
            {m.email_error ? <div className="notice err">The email to you didn’t send ({m.email_error}). Reply from here instead.</div> : null}
            <div className="row">
              <a className="btn primary" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${TOPICS[m.topic] ?? 'Your message'}`)}`}>Reply</a>
              {m.status === 'new' ? (
                <button className="btn" onClick={() => mark(m, 'done')}>Mark answered</button>
              ) : (
                <button className="btn" onClick={() => mark(m, 'new')}>Move back to new</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
