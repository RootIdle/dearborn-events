import { useEffect, useState } from 'react';

import { errorText, fmtDate, supabase } from '../supabase';

type Daily = { day: string; active: number; new: number; signups: number; likes: number };
type Insights = {
  totals: { users: number; signups: number; active_devices: number; new_devices: number; active_users: number; likes: number; saves: number; going: number; submissions: number };
  today: { active_devices: number; new_devices: number; active_7: number; active_30: number };
  daily: Daily[];
  top_liked: { id: string; title: string; starts_at: string; likes: number }[];
  top_saved: { id: string; title: string; starts_at: string; saves: number; going: number }[];
};

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
const minus = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const PRESETS = { today: 'Today', 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days' } as const;
type Preset = keyof typeof PRESETS | 'custom';

export function InsightsPage() {
  const [preset, setPreset] = useState<Preset>(7);
  const [from, setFrom] = useState(minus(todayStr(), 6));
  const [to, setTo] = useState(todayStr());
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = (p: Preset) => {
    setPreset(p);
    if (p === 'custom') return;
    const t = todayStr();
    setTo(t);
    setFrom(p === 'today' ? t : minus(t, Number(p) - 1));
  };

  useEffect(() => {
    setError(null);
    supabase.rpc('admin_insights', { p_from: from, p_to: to }).then(({ data, error }) => {
      if (error) setError(errorText(error));
      setData(data as Insights);
    });
  }, [from, to]);

  const t = data?.totals;
  return (
    <>
      <div className="head">
        <div>
          <h1>Insights</h1>
          <p className="muted">Who’s using Explore Dearborn and what they love. Device counts are anonymous phones that opened the app. Downloads themselves are in App Store Connect → Analytics (a day or two behind).</p>
        </div>
      </div>
      <div className="toolbar">
        {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((p) => (
          <button key={p} className={`btn small${preset === p ? ' primary' : ''}`} onClick={() => choose(p)}>{PRESETS[p]}</button>
        ))}
        <button className={`btn small${preset === 'custom' ? ' primary' : ''}`} onClick={() => choose('custom')}>Custom</button>
        {preset === 'custom' ? (
          <>
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            <span className="faint">to</span>
            <input type="date" value={to} min={from} max={todayStr()} onChange={(e) => setTo(e.target.value)} />
          </>
        ) : null}
      </div>
      {error ? <div className="notice err">{error}</div> : null}
      {!data ? <p className="muted">Loading…</p> : null}
      {data && t ? (
        <>
          <div className="grid stats" style={{ marginBottom: 14 }}>
            <Stat label="New devices" value={t.new_devices} hint="opened the app for the first time (about the same as installs)" />
            <Stat label="Active devices" value={t.active_devices} hint={`in ${label(preset, from, to)}`} />
            <Stat label="Signed-in users active" value={t.active_users} hint="opened the app while signed in" />
            <Stat label="New sign-ups" value={t.signups} hint={`${data.totals.users} accounts in total`} />
            <Stat label="Likes" value={t.likes} />
            <Stat label="Saves" value={t.saves} hint={`${t.going} marked Going`} />
            <Stat label="Event submissions" value={t.submissions} />
          </div>
          <div className="grid stats" style={{ marginBottom: 18 }}>
            <Stat label="New today" value={data.today.new_devices} hint="first-time opens" small />
            <Stat label="Active today" value={data.today.active_devices} small />
            <Stat label="Active this week" value={data.today.active_7} hint="last 7 days" small />
            <Stat label="Active this month" value={data.today.active_30} hint="last 30 days" small />
          </div>

          {data.daily.length > 1 ? (
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', marginBottom: 18 }}>
              <Bars title="New devices per day" daily={data.daily} k="new" color="#2f8aa3" />
              <Bars title="Active devices per day" daily={data.daily} k="active" color="var(--teal)" />
              <Bars title="Sign-ups per day" daily={data.daily} k="signups" color="var(--amber)" />
              <Bars title="Likes per day" daily={data.daily} k="likes" color="#e0245e" />
            </div>
          ) : null}

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))' }}>
            <Ranked title="Most liked" rows={data.top_liked.map((r) => ({ id: r.id, title: r.title, when: r.starts_at, value: `${r.likes} ❤️` }))} />
            <Ranked title="Most saved" rows={data.top_saved.map((r) => ({ id: r.id, title: r.title, when: r.starts_at, value: `${r.saves} saved · ${r.going} going` }))} />
          </div>
        </>
      ) : null}
    </>
  );
}

const label = (p: Preset, from: string, to: string) => (p === 'today' ? 'today' : p === 'custom' ? `${fmtDate(from, false)} – ${fmtDate(to, false)}` : PRESETS[p].toLowerCase());

function Stat({ label, value, hint, small }: { label: string; value: number; hint?: string; small?: boolean }) {
  return (
    <div className="card stat">
      <b style={small ? { fontSize: 24 } : undefined}>{value.toLocaleString()}</b>
      {label}
      {hint ? <div className="faint">{hint}</div> : null}
    </div>
  );
}

/** A plain bar chart: one bar per day, labeled at the ends, hover shows the exact number. */
function Bars({ title, daily, k, color }: { title: string; daily: Daily[]; k: 'active' | 'new' | 'signups' | 'likes'; color: string }) {
  const max = Math.max(1, ...daily.map((d) => d[k]));
  const w = 100 / daily.length;
  return (
    <div className="card">
      <h2 style={{ fontSize: 16 }}>{title}</h2>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" style={{ width: '100%', height: 120, display: 'block' }} role="img" aria-label={title}>
        {daily.map((d, i) => {
          const h = (d[k] / max) * 38;
          return (
            <rect key={d.day} x={i * w + w * 0.15} y={40 - h} width={w * 0.7} height={Math.max(h, d[k] ? 0.6 : 0)} fill={color} rx={0.6}>
              <title>{`${fmtDate(d.day, false)}: ${d[k]}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="row faint" style={{ justifyContent: 'space-between', marginTop: 6 }}>
        <span>{fmtDate(daily[0].day, false)}</span>
        <span>peak {max}</span>
        <span>{fmtDate(daily[daily.length - 1].day, false)}</span>
      </div>
    </div>
  );
}

function Ranked({ title, rows }: { title: string; rows: { id: string; title: string; when: string; value: string }[] }) {
  return (
    <div className="card">
      <h2 style={{ fontSize: 16 }}>{title}</h2>
      {rows.length ? (
        <ol style={{ margin: 0, paddingInlineStart: 22, display: 'grid', gap: 6 }}>
          {rows.map((r) => (
            <li key={r.id}>
              <b>{r.title}</b> <span className="faint">{fmtDate(r.when, false)} · {r.value}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">Nothing yet in this range.</p>
      )}
    </div>
  );
}
