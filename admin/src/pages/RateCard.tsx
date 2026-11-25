import { useEffect, useState } from 'react';

import { errorText, supabase } from '../supabase';

/**
 * The promotion rate card, live: Spotlight (the 5 swipeable cards at the top of Trending on Discover) priced by
 * position, the price stages, which stage the app is in by monthly users, what's booked right now, and a one-click
 * switch to the next stage's prices. Print it (or Save as PDF) to send to an organizer.
 */
type Package = { code: string; kind: string; position?: number | null; label: string; days: number; price_cents: number; active: boolean };

const POSITIONS = [1, 2, 3, 4, 5] as const;
const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th'];
const code = (pos: number, days: 7 | 14) => `spot-${pos}-${days}`;

/** Price per week by position; two weeks cost double. */
const STAGES: { name: string; from: number; to: number | null; week: number[] }[] = [
  { name: 'Launch', from: 0, to: 2500, week: [9900, 7900, 6400, 5400, 4400] },
  { name: 'Growing', from: 2500, to: 7500, week: [13900, 10900, 8900, 7400, 5900] },
  { name: 'Established', from: 7500, to: 20000, week: [19900, 15900, 12900, 10900, 8900] },
  { name: 'Citywide', from: 20000, to: null, week: [29900, 23900, 18900, 15900, 12900] },
];

const money = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const num = (n: number) => n.toLocaleString('en-US');
/** Every position sold for 4 weeks. */
const fullMonth = (week: number[]) => 4 * week.reduce((a, b) => a + b, 0);
/** ~40% open the app in a week, ~3 times, ~70% see the top of Discover, once per person per day ≈ 0.35 × monthly users. */
const firstCardViews = (users: number) => Math.round(users * 0.35);
const range = (s: (typeof STAGES)[number]) => (s.to ? `${num(s.from)} – ${num(s.to)}` : `${num(s.from)}+`);
const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });

export function RateCard({ packages, onPricesChanged }: { packages: Package[]; onPricesChanged: () => void }) {
  const [users, setUsers] = useState<number | null>(null);
  const [live, setLive] = useState<number[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const to = new Date();
    const from = new Date(to.getTime() - 29 * 86_400_000);
    // Monthly users: devices that opened the app in the last 30 days.
    supabase.rpc('admin_insights', { p_from: ymd(from), p_to: ymd(to) }).then(({ data }) => setUsers(Number((data as { totals?: { active_devices?: number } })?.totals?.active_devices ?? 0)));
    const today = ymd(to);
    supabase
      .from('promotions')
      .select('position')
      .eq('kind', 'spot')
      .eq('status', 'approved')
      .lte('starts_on', today)
      .gte('ends_on', today)
      .then(({ data }) => setLive((data ?? []).map((p) => p.position as number)));
  }, []);

  const price = (c: string) => packages.find((p) => p.code === c)?.price_cents ?? 0;
  const current = POSITIONS.map((pos) => price(code(pos, 7)));
  // The stage whose prices are in effect (or none, if prices were set by hand).
  const pricedAt = STAGES.findIndex((s) => POSITIONS.every((pos, i) => s.week[i] === price(code(pos, 7)) && s.week[i] * 2 === price(code(pos, 14))));
  // The stage monthly users point to.
  const earned = users === null ? -1 : STAGES.findIndex((s) => users >= s.from && (s.to === null || users < s.to));
  const next = STAGES[earned + 1];

  const applyStage = async (i: number) => {
    const s = STAGES[i];
    if (!confirm(`Switch to ${s.name} prices (${s.week.map((c, j) => `${ORDINAL[j]} ${money(c)}`).join(', ')} a week)?\n\nNew requests use them right away; bookings already made keep their price. The rate card's rule is to announce new prices 30 days ahead.`)) return;
    setBusy(true);
    setMsg(null);
    try {
      for (const pos of POSITIONS) {
        for (const days of [7, 14] as const) {
          const { error } = await supabase.from('promotion_packages').update({ price_cents: s.week[pos - 1] * (days / 7) }).eq('code', code(pos, days));
          if (error) throw error;
        }
      }
      setMsg({ ok: true, text: `${s.name} prices are live.` });
      onPricesChanged();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ratecard">
      {msg ? <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div> : null}

      <div className="grid rc-stats">
        <div className="card">
          <div className="faint">Monthly users (last 30 days)</div>
          <div className="rc-big">{users === null ? '…' : num(users)}</div>
          <div className="faint">
            {earned >= 0 ? <>That’s the <b>{STAGES[earned].name}</b> stage.</> : null}{' '}
            {next ? <>Next: {next.name} at {num(next.from)}.</> : null}
          </div>
        </div>
        <div className="card">
          <div className="faint">Prices in effect (per week)</div>
          <div className="rc-big">{pricedAt >= 0 ? STAGES[pricedAt].name : 'Custom'}</div>
          <div className="faint">{current.map((c, i) => `${ORDINAL[i]} ${money(c)}`).join(' · ')}</div>
        </div>
        <div className="card">
          <div className="faint">Running today</div>
          <div className="rc-big">{live ? `${live.length}/5` : '…'}</div>
          <div className="faint">{live ? POSITIONS.map((pos) => `${ORDINAL[pos - 1]} ${live.includes(pos) ? '●' : '○'}`).join('  ') : 'Spotlight positions'}</div>
        </div>
      </div>
      {earned > pricedAt && pricedAt >= 0 ? (
        <div className="notice ok no-print">
          Monthly users have reached the {STAGES[earned].name} stage. Move up once they’ve stayed there for 60 days, and tell organizers 30 days ahead.
        </div>
      ) : null}

      <div className="row no-print" style={{ margin: '16px 0 4px' }}>
        <button className="btn" onClick={() => window.print()}>Print or save as PDF</button>
      </div>

      <section className="card rc-sheet">
        <div className="rc-cover">
          <div className="rc-eyebrow">Explore Dearborn · Event promotions</div>
          <h2>Rate card</h2>
          <p className="muted">Listing an event is always free. Organizers who want more people to see it can put it in the Spotlight. Events only: concerts, shows, festivals, markets, classes, fundraisers, sports and grand openings. We don’t run general business ads.</p>
        </div>

        <div className="rc-two">
          <div className="rc-box teal">
            <div className="rc-eyebrow">The big cards at the top of Discover</div>
            <h3>Spotlight</h3>
            <ul>
              <li>A big card with the event’s photo, date, title and place, at the top of <b>Trending</b> on Discover, the first screen people see</li>
              <li>Five positions people swipe through sideways. The 1st card shows first; each later card is one more swipe</li>
              <li>One event per position at a time, labeled “Sponsored”</li>
              <li>Organizer picks the position and start date; runs 1 or 2 weeks, ends with the event</li>
              <li>The Trending #1 to #5 list under the cards is the real ranking and is never sold</li>
              <li>Private results link: views, people reached, taps, ticket taps, saves</li>
            </ul>
          </div>
          <div className="rc-box amber">
            <div className="rc-eyebrow">Price by position</div>
            <h3>Now: {pricedAt >= 0 ? STAGES[pricedAt].name : 'Custom'}</h3>
            <table>
              <thead><tr><th>Position</th><th>1 week</th><th>2 weeks</th></tr></thead>
              <tbody>
                {POSITIONS.map((pos) => (
                  <tr key={pos}><td>{ORDINAL[pos - 1]} card</td><td>{money(price(code(pos, 7)))}</td><td>{money(price(code(pos, 14)))}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <h3 className="rc-h">Where it shows</h3>
        <p className="faint">On Discover, the first screen people see when they open the app. The dashed outline marks the paid card.</p>
        <div className="rc-mocks">
          <figure>
            <Phone position={1} />
            <figcaption><b>1st card.</b> The big card on screen when Discover opens.</figcaption>
          </figure>
          <figure>
            <Phone position={2} />
            <figcaption><b>2nd card.</b> Peeks in from the side; one swipe shows it. 3rd to 5th follow.</figcaption>
          </figure>
        </div>

        <h3 className="rc-h">Prices as the app grows</h3>
        <p className="faint">Start low while the audience is small and raise prices in steps. Move up a stage once monthly users stay above the next line for 60 days, and announce new prices 30 days ahead. Bookings already made keep their price. Two weeks cost double.</p>
        <table>
          <thead>
            <tr><th>Stage</th><th>Monthly users</th>{POSITIONS.map((pos) => <th key={pos}>{ORDINAL[pos - 1]} / week</th>)}<th>1st card views / week</th><th>Full month</th><th className="no-print" /></tr>
          </thead>
          <tbody>
            {STAGES.map((s, i) => (
              <tr key={s.name} className={i === pricedAt ? 'rc-now' : ''}>
                <td><b>{s.name}</b>{i === pricedAt ? <span className="tag green" style={{ marginLeft: 6 }}>now</span> : null}</td>
                <td>{range(s)}</td>
                {s.week.map((c, j) => <td key={j}>{money(c)}</td>)}
                <td>{s.to ? `~${num(firstCardViews(s.from))} – ${num(firstCardViews(s.to))}` : `${num(firstCardViews(s.from))}+`}</td>
                <td>{money(fullMonth(s.week))}</td>
                <td className="no-print">{i !== pricedAt ? <button className="btn small" disabled={busy} onClick={() => applyStage(i)}>Use these prices</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="faint rc-note">
          Prices are invoiced in full from Zoho Books; payment fees depend on how each customer pays. A rejected request costs nothing. “Full month” is a ceiling, not a forecast: all 5 positions sold for 4 weeks.
          The 5-card limit keeps the app from feeling like an ad wall, which is what keeps people opening it. 1st card views ≈ 0.35 × monthly users per week, counted once per person per day; later cards get fewer, since fewer people swipe that far.
        </p>

        <div className="rc-two">
          <div>
            <h3 className="rc-h">How it works for the organizer</h3>
            <ol>
              <li><b>Pick the event</b> at exploredearborn.com/promote, or submit a new event and choose a position in the same form.</li>
              <li><b>Choose a position, a start date and 1 or 2 weeks</b>, and send the request. Nothing to pay yet.</li>
              <li><b>We review it</b>, usually within one business day, and email an invoice from Zoho Books if we approve it.</li>
              <li><b>It goes live once the invoice is paid</b>, on the dates they picked.</li>
              <li><b>Results</b>: a private results link that updates daily and saves as a PDF.</li>
            </ol>
          </div>
          <div>
            <h3 className="rc-h">Rules</h3>
            <ul>
              <li><b>What qualifies:</b> events people can attend in or near Dearborn. A grand opening, class or tasting is an event; a standing ad for a business is not.</li>
              <li><b>Review:</b> every promotion is approved before it goes live. Paying never changes an event’s name, date, time or place.</li>
              <li><b>Sold out or cancelled:</b> promotions step aside automatically.</li>
              <li><b>Refunds:</b> cancelled event, full refund if the promotion hasn’t started, unused days if it has.</li>
              <li><b>Dates:</b> a promotion never runs past its event, and its position is held for its dates from the request.</li>
              <li><b>Open positions</b> show big upcoming events (not labeled Sponsored), so the row is never empty.</li>
              <li><b>Languages:</b> promotions show in English and Arabic.</li>
            </ul>
          </div>
        </div>

        <div className="no-print">
          <h3 className="rc-h">Later options (not built yet)</h3>
          <ul>
            <li><b>Season pass for venues</b> (Established stage): 6 weeks in the Spotlight across a season at 20% off.</li>
            <li><b>Community rate</b>: 25% off for registered nonprofits, schools and places of worship (needs discount codes).</li>
            <li><b>Founding partners</b>: use “Add a free promotion” for the first organizers you bring on.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}

/** Discover with the Spotlight cards at the top of Trending; the paid card (1st, or the 2nd peeking in) outlined. */
function Phone({ position }: { position: 1 | 2 }) {
  return (
    <div className="pm" aria-hidden="true">
      <div className="pm-screen">
        <div className="pm-head">
          <span className="pm-logo" />
          <strong>Explore Dearborn</strong>
          <span className="pm-wx">☀ 58°</span>
        </div>
        <div className="pm-search" />
        <div className="pm-kicker">TRENDING IN DEARBORN</div>
        <div className="pm-spot">
          <div className={`pm-featured${position === 1 ? ' pm-you' : ''}`}>
            <div className="pm-fimg">
              <span className="pm-badge">SPONSORED</span>
              <div><small>Sat, Nov 14 · 7 PM</small><strong>{position === 1 ? 'Your event' : 'Holiday Market'}</strong></div>
            </div>
          </div>
          <div className={`pm-peek${position === 2 ? ' pm-you' : ''}`} />
        </div>
        <div className="pm-dots"><i className="on" /><i /><i /><i /><i /></div>
        <div className="pm-card"><div className="pm-cimg" /><div className="pm-ctext"><small>#1 TRENDING</small><strong>Symphony Night</strong></div></div>
        <div className="pm-card"><div className="pm-cimg" /><div className="pm-ctext"><small>#2 TRENDING</small><strong>Movie Night</strong></div></div>
      </div>
    </div>
  );
}
