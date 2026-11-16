import { useCallback, useEffect, useState } from 'react';

import { errorText, fmtDate, supabase } from '../supabase';

/**
 * Circle moderation (Apple 1.2): tips, plans and people reported in the app, most reported first. Three reports
 * hide a tip or plan (or a person's tips) until you decide. Hide removes it for good; Restore puts it back; Ban
 * signs the person out, keeps them from signing in, posting, voting or adding anyone, and removes their tips.
 * Also: the words a tip can never use (on top of the slur list shared with usernames).
 */
type Report = {
  type: 'tip' | 'plan' | 'user';
  id: string;
  reports: number;
  reasons: string[];
  first_at: string;
  text: string | null;
  state: string | null;
  author: { id: string; username: string | null } | null;
  event: string | null;
};
type Term = { term: string; match: 'word' | 'anywhere' };

const TYPE_LABEL = { tip: 'Pulse tip', plan: 'Plan', user: 'Person' } as const;

export function ModerationPage() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [terms, setTerms] = useState<Term[]>([]);
  const [term, setTerm] = useState('');
  const [anywhere, setAnywhere] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [r, w] = await Promise.all([supabase.rpc('admin_circle_reports'), supabase.from('tip_terms').select('term, match').order('term')]);
    if (r.error) setMsg({ ok: false, text: errorText(r.error) });
    setReports((r.data as Report[] | null) ?? []);
    setTerms((w.data as Term[] | null) ?? []);
  }, []);
  useEffect(() => {
    load();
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

  const resolve = (r: Report, action: 'hide' | 'restore') =>
    guard(async () => {
      const { error } = await supabase.rpc('resolve_circle_report', { p_type: r.type, p_id: r.id, p_action: action });
      if (error) throw error;
      return action === 'hide' ? `${TYPE_LABEL[r.type]} hidden; reports closed.` : `${TYPE_LABEL[r.type]} restored; reports closed.`;
    });

  const ban = (r: Report) =>
    guard(async () => {
      if (!r.author) throw new Error('No account to ban.');
      const { error } = await supabase.rpc('admin_ban_user', { p_user: r.author.id, p_on: true, p_reason: `${TYPE_LABEL[r.type]} report: ${r.reasons.join(', ')}` });
      if (error) throw error;
      if (r.type !== 'user') await supabase.rpc('resolve_circle_report', { p_type: r.type, p_id: r.id, p_action: 'hide' });
      return `@${r.author.username ?? 'account'} banned. Their tips are gone and they're signed out.`;
    });

  const addTerm = () =>
    guard(async () => {
      const w = term.trim().toLowerCase();
      if (!w) throw new Error('Type a word first.');
      const { error } = await supabase.from('tip_terms').upsert({ term: w, match: anywhere ? 'anywhere' : 'word' });
      if (error) throw error;
      // Tips already live that use it come down now.
      await supabase.rpc('sweep_tips');
      setTerm('');
      return `“${w}” is blocked in tips.`;
    });

  const removeTerm = (t: Term) =>
    guard(async () => {
      const { error } = await supabase.from('tip_terms').delete().eq('term', t.term);
      if (error) throw error;
      return `“${t.term}” is allowed again.`;
    });

  return (
    <>
      <div className="head">
        <div>
          <h1>Circle moderation</h1>
          <p className="muted">Reports on Pulse tips, plans and people. Three reports hide something until you decide. Apple expects reports handled within a day.</p>
        </div>
      </div>
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}

      {reports === null ? <div className="card empty">Loading…</div> : !reports.length ? <div className="card empty">All caught up. No open Circle reports.</div> : (
        <div className="grid" style={{ marginBottom: 28 }}>
          {reports.map((r) => (
            <div className="card" key={`${r.type}-${r.id}`}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span className="tag red">{r.reports} report{r.reports === 1 ? '' : 's'} · {r.reasons.join(', ')}</span>{' '}
                  {r.state && r.state !== 'active' ? <span className="tag amber">{r.state === 'banned' ? 'Banned' : 'Hidden until reviewed'}</span> : null}
                  <div>
                    <b>{TYPE_LABEL[r.type]}</b>{' '}
                    <span className="faint">
                      {r.author ? `by @${r.author.username ?? 'unknown'}` : ''}
                      {r.event ? ` at “${r.event}”` : ''} · first reported {fmtDate(r.first_at)}
                    </span>
                  </div>
                  {r.text ? <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{r.text}</p> : <p className="faint">(deleted)</p>}
                </div>
                <div className="row">
                  <button className="btn danger small" disabled={busy} onClick={() => resolve(r, 'hide')}>{r.type === 'user' ? "Hide their tips" : 'Hide'}</button>
                  {r.author ? (
                    <button className="btn danger small" disabled={busy} onClick={() => confirm(`Ban @${r.author?.username ?? 'this person'}? They're signed out and can't sign in, post or add anyone until you lift it in Users.`) && ban(r)}>
                      Ban
                    </button>
                  ) : null}
                  <button className="btn small" disabled={busy} onClick={() => resolve(r, 'restore')}>Restore</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <section>
        <h2>Words not allowed ({terms.length})</h2>
        <p className="muted">Refused in plan names, on top of the slur list shared with usernames and posts. “Whole word” matches the word on its own (and with ال or و in Arabic); “Anywhere” also matches inside longer words, so use it only for words that are never part of an innocent one. Adding a word applies right away.</p>
        <div className="toolbar">
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Word or phrase" onKeyDown={(e) => e.key === 'Enter' && addTerm()} />
          <label className="row" style={{ gap: 6 }}>
            <input type="checkbox" checked={anywhere} onChange={(e) => setAnywhere(e.target.checked)} /> Anywhere
          </label>
          <button className="btn small" disabled={busy || !term.trim()} onClick={addTerm}>Block word</button>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {terms.map((t) => (
            <button key={t.term} className="tag" title="Remove" disabled={busy} onClick={() => confirm(`Allow “${t.term}” in tips again?`) && removeTerm(t)}>
              {t.term}{t.match === 'anywhere' ? ' *' : ''} ×
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
