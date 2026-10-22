import { useEffect, useState } from 'react';

import type { PageKey } from '../App';
import { fmtDate, supabase } from '../supabase';

type Stats = {
  corrections: number;
  drafts: number;
  upcoming: number;
  hidden: number;
  held: number;
  featured: { name: string; slot: string; ends_on: string } | null;
  trending: { id: string; title: string; starts_at: string }[];
};

export function Dashboard({ go }: { go: (p: PageKey) => void }) {
  const [s, setS] = useState<Stats | null>(null);

  useEffect(() => {
    const now = new Date();
    const month = new Date(now.getTime() + 30 * 86_400_000);
    const count = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? 0);
    Promise.all([
      count(supabase.from('event_corrections').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
      count(supabase.from('event_candidates').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
      count(supabase.from('events').select('id', { count: 'exact', head: true }).gte('starts_at', now.toISOString()).lt('starts_at', month.toISOString()).is('duplicate_of', null).eq('hidden', false)),
      count(supabase.from('events').select('id', { count: 'exact', head: true }).gte('starts_at', now.toISOString()).eq('hidden', true)),
      count(supabase.from('events').select('id', { count: 'exact', head: true }).gte('starts_at', now.toISOString()).not('text_flags', 'is', null)),
      supabase.from('current_featured').select('name, slot, ends_on').limit(1).maybeSingle(),
      supabase.rpc('trending_events', { p_from: now.toISOString(), p_to: new Date(now.getTime() + 7 * 86_400_000).toISOString(), p_limit: 5 }).select('id, title, starts_at'),
    ]).then(([corrections, drafts, upcoming, hidden, held, featured, trending]) =>
      setS({ corrections, drafts, upcoming, hidden, held, featured: featured.data, trending: (trending.data ?? []) as Stats['trending'] }),
    );
  }, []);

  if (!s) return <p className="muted">Loading…</p>;
  const toReview = s.corrections + s.drafts;
  return (
    <>
      <div className="head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">What needs you, and what’s live in the app.</p>
        </div>
      </div>

      <div className="grid stats" style={{ marginBottom: 18 }}>
        <button className="card stat" style={{ textAlign: 'left', cursor: 'pointer', borderColor: toReview ? 'var(--amber)' : undefined }} onClick={() => go('review')}>
          <b>{toReview}</b>
          waiting for review
          <div className="faint">{s.corrections} page fixes · {s.drafts} Instagram drafts</div>
        </button>
        <div className="card stat">
          <b>{s.upcoming}</b>
          events in the next 30 days
        </div>
        <div className="card stat">
          <b>{s.held}</b>
          descriptions held for typos
        </div>
        <div className="card stat">
          <b>{s.hidden}</b>
          upcoming events hidden
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="card">
          <h2>Featured today</h2>
          {s.featured ? (
            <p>
              <b>{s.featured.name}</b> <span className="tag amber">Business of the {s.featured.slot}</span>
              <br />
              <span className="faint">until {fmtDate(s.featured.ends_on, false)}</span>
            </p>
          ) : (
            <p className="muted">No featured business today. The spot is open.</p>
          )}
          <button className="btn small" onClick={() => go('promotions')}>Manage promotions</button>
        </div>
        <div className="card">
          <h2>Top 5 this week</h2>
          <ol style={{ margin: 0, paddingInlineStart: 20 }}>
            {s.trending.map((e) => (
              <li key={e.id}>
                {e.title} <span className="faint">{fmtDate(e.starts_at, false)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
