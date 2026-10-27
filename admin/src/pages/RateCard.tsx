import { useEffect, useState } from 'react';

import { errorText, supabase } from '../supabase';

/**
 * The promotion rate card (docs/rate-card.html), live: where each placement shows, the price stages,
 * which stage the app is in by monthly users, what's booked right now, and a one-click switch to the
 * next stage's prices. Print it (or Save as PDF) to send to an organizer.
 */
type Package = { code: string; kind: string; label: string; days: number; price_cents: number; active: boolean };

const CODES = ['boost-7', 'boost-14', 'featured-7', 'featured-14'] as const;
type Code = (typeof CODES)[number];

const STAGES: { name: string; from: number; to: number | null; prices: Record<Code, number> }[] = [
  { name: 'Launch', from: 0, to: 2500, prices: { 'boost-7': 2500, 'boost-14': 3900, 'featured-7': 7900, 'featured-14': 13900 } },
  { name: 'Growing', from: 2500, to: 7500, prices: { 'boost-7': 3500, 'boost-14': 5500, 'featured-7': 11900, 'featured-14': 20900 } },
  { name: 'Established', from: 7500, to: 20000, prices: { 'boost-7': 4900, 'boost-14': 7900, 'featured-7': 17900, 'featured-14': 31900 } },
  { name: 'Citywide', from: 20000, to: null, prices: { 'boost-7': 7500, 'boost-14': 11900, 'featured-7': 27900, 'featured-14': 49900 } },
];
/** Spots at once (also enforced by the database). */
const SPOTS = { featured: 3, boost: 6 };

const money = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const num = (n: number) => n.toLocaleString('en-US');
/** What's left of a card payment after Stripe's 2.9% + 30¢. */
const keep = (c: number) => Math.round(c - c * 0.029 - 30);
/** Every spot sold for 4 weeks: 1-week Featured and 7-day Boost. */
const fullMonth = (p: Record<Code, number>) => 4 * (SPOTS.featured * p['featured-7'] + SPOTS.boost * p['boost-7']);
/** ~40% open the app in a week, ~3 times, ~70% scroll past the top card, 3 Featured share it: ≈ 0.28 × monthly users. */
const featuredViews = (users: number) => Math.round(users * 0.28);
const range = (s: (typeof STAGES)[number]) => (s.to ? `${num(s.from)} – ${num(s.to)}` : `${num(s.from)}+`);
const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });

export function RateCard({ packages, onPricesChanged }: { packages: Package[]; onPricesChanged: () => void }) {
  const [users, setUsers] = useState<number | null>(null);
  const [live, setLive] = useState<{ featured: number; boost: number } | null>(null);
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
      .select('kind')
      .eq('status', 'approved')
      .lte('starts_on', today)
      .gte('ends_on', today)
      .then(({ data }) => setLive({ featured: (data ?? []).filter((p) => p.kind === 'featured').length, boost: (data ?? []).filter((p) => p.kind === 'boost').length }));
  }, []);

  const price = (code: Code) => packages.find((p) => p.code === code)?.price_cents ?? 0;
  const current = Object.fromEntries(CODES.map((c) => [c, price(c)])) as Record<Code, number>;
  // The stage whose prices are in effect (or none, if prices were set by hand).
  const pricedAt = STAGES.findIndex((s) => CODES.every((c) => s.prices[c] === current[c]));
  // The stage monthly users point to.
  const earned = users === null ? -1 : STAGES.findIndex((s) => users >= s.from && (s.to === null || users < s.to));
  const next = STAGES[earned + 1];

  const applyStage = async (i: number) => {
    const s = STAGES[i];
    if (!confirm(`Switch to ${s.name} prices (Boost ${money(s.prices['boost-7'])} / ${money(s.prices['boost-14'])}, Featured ${money(s.prices['featured-7'])} / ${money(s.prices['featured-14'])})?\n\nNew checkouts use them right away; bookings already made keep their price. The rate card's rule is to announce new prices 30 days ahead.`)) return;
    setBusy(true);
    setMsg(null);
    try {
      for (const c of CODES) {
        const { error } = await supabase.from('promotion_packages').update({ price_cents: s.prices[c] }).eq('code', c);
        if (error) throw error;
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
          <div className="faint">Prices in effect</div>
          <div className="rc-big">{pricedAt >= 0 ? STAGES[pricedAt].name : 'Custom'}</div>
          <div className="faint">Boost {money(current['boost-7'])} / {money(current['boost-14'])} · Featured {money(current['featured-7'])} / {money(current['featured-14'])}</div>
        </div>
        <div className="card">
          <div className="faint">Running today</div>
          <div className="rc-big">{live ? `${live.featured}/${SPOTS.featured} · ${live.boost}/${SPOTS.boost}` : '…'}</div>
          <div className="faint">Featured spots · Boost spots</div>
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
          <p className="muted">Listing an event is always free. Organizers who want more people to see it can Boost it or make it Featured. Events only: concerts, shows, festivals, markets, classes, fundraisers, sports and grand openings. We don’t run general business ads.</p>
        </div>

        <div className="rc-two">
          <div className="rc-box amber">
            <div className="rc-eyebrow">More eyes, right away</div>
            <h3>Boost</h3>
            <div className="rc-price">{money(current['boost-7'])} <span>7 days</span> · {money(current['boost-14'])} <span>14 days</span></div>
            <ul>
              <li>First in <b>Happening soon</b>, the row of bubbles at the top of Discover (right after city reminders like Election Day)</li>
              <li>Placed near the top of the Discover feed (second card)</li>
              <li>Starts when approved, runs 7 or 14 days, ends with the event</li>
              <li>Up to {SPOTS.boost} boosted events at a time</li>
              <li>Private results link: views, people reached, taps, ticket taps, saves</li>
            </ul>
          </div>
          <div className="rc-box teal">
            <div className="rc-eyebrow">The big spotlight</div>
            <h3>Featured</h3>
            <div className="rc-price">{money(current['featured-7'])} <span>1 week</span> · {money(current['featured-14'])} <span>2 weeks</span></div>
            <ul>
              <li>The large <b>Featured card</b> on Discover: event photo, date, title, place, and See event / Get tickets buttons</li>
              <li>Everything in Boost</li>
              <li>Up to {SPOTS.featured} Featured events at a time, taking turns (each app open shows one)</li>
              <li>Organizer picks the start date; runs 1 or 2 weeks, ends with the event</li>
              <li>Labeled “Featured”</li>
            </ul>
          </div>
        </div>

        <h3 className="rc-h">Where each one shows</h3>
        <p className="faint">Both are on Discover, the first screen people see when they open the app. The dashed outline marks the paid spot.</p>
        <div className="rc-mocks">
          <figure>
            <Phone boost />
            <figcaption><b>Boost.</b> The event’s bubble leads Happening soon, and its card sits near the top of the feed.</figcaption>
          </figure>
          <figure>
            <Phone />
            <figcaption><b>Featured.</b> The big card on Discover, with Get tickets when the event sells tickets. Includes Boost.</figcaption>
          </figure>
        </div>

        <h3 className="rc-h">Prices as the app grows</h3>
        <p className="faint">Start low while the audience is small and raise prices in steps. Move up a stage once monthly users stay above the next line for 60 days, and announce new prices 30 days ahead. Bookings already made keep their price.</p>
        <table>
          <thead>
            <tr><th>Stage</th><th>Monthly users</th><th>Boost 7 days</th><th>Boost 14 days</th><th>Featured 1 week</th><th>Featured 2 weeks</th><th>Featured views / week</th><th>Full month</th><th className="no-print" /></tr>
          </thead>
          <tbody>
            {STAGES.map((s, i) => (
              <tr key={s.name} className={i === pricedAt ? 'rc-now' : ''}>
                <td><b>{s.name}</b>{i === pricedAt ? <span className="tag green" style={{ marginLeft: 6 }}>now</span> : null}</td>
                <td>{range(s)}</td>
                {CODES.map((c) => (
                  <td key={c}>{money(s.prices[c])}<div className="faint rc-keep">keep {money(keep(s.prices[c]))}</div></td>
                ))}
                <td>{s.to ? `~${num(featuredViews(s.from))} – ${num(featuredViews(s.to))}` : `${num(featuredViews(s.from))}+`}</td>
                <td>{money(fullMonth(s.prices))}</td>
                <td className="no-print">{i !== pricedAt ? <button className="btn small" disabled={busy} onClick={() => applyStage(i)}>Use these prices</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="faint rc-note">
          “Keep” is after Stripe’s 2.9% + 30¢ per card payment; refunds don’t return Stripe’s fee, and a rejected promotion costs nothing (the card is only authorized). “Full month” is a ceiling, not a forecast: every spot sold for 4 weeks
          ({SPOTS.featured} Featured, {SPOTS.boost} Boost). The limits keep the app from feeling like an ad wall, which is what keeps people opening it. Featured views ≈ 0.28 × monthly users per week, counted once per person per day.
        </p>

        <div className="rc-two">
          <div>
            <h3 className="rc-h">How it works for the organizer</h3>
            <ol>
              <li><b>Pick the event</b> at exploredearborn.com/promote, or submit a new event and choose a promotion in the same form.</li>
              <li><b>Pay</b> on Stripe’s secure checkout: Apple Pay, Google Pay, or a debit or credit card. The card is authorized, not charged.</li>
              <li><b>We review it</b>, usually within one business day. Approval charges the card; rejection releases the hold.</li>
              <li><b>It goes live</b>: Boost from the day it’s approved; Featured on the date they picked.</li>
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
              <li><b>Dates:</b> a promotion never runs past its event, and Featured dates are held at checkout.</li>
              <li><b>Languages:</b> promotions show in English and Arabic.</li>
            </ul>
          </div>
        </div>

        <div className="no-print">
          <h3 className="rc-h">Later options (not built yet)</h3>
          <ul>
            <li><b>Season pass for venues</b> (Established stage): 6 Featured weeks across a season at 20% off.</li>
            <li><b>Community rate</b>: 25% off for registered nonprofits, schools and places of worship (needs discount codes at checkout).</li>
            <li><b>Founding partners</b>: use “Add a free promotion” for the first organizers you bring on.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}

/** The Discover screen with the paid spot outlined: Boost (bubble + second card) or Featured (the big card). */
function Phone({ boost = false }: { boost?: boolean }) {
  return (
    <div className="pm" aria-hidden="true">
      <div className="pm-screen">
        <div className="pm-head">
          <span className="pm-logo" />
          <strong>Got plans?<br />Get some.</strong>
          <span className="pm-wx">☀ 58°</span>
        </div>
        <div className="pm-search" />
        <div className="pm-kicker">HAPPENING SOON</div>
        <div className="pm-bubbles">
          <span className={`pm-bubble${boost ? ' pm-you' : ''}`}><i /><b>{boost ? 'Your event' : 'Sat 7 PM'}</b></span>
          <span className="pm-bubble"><i /><b>Sun</b></span>
          <span className="pm-bubble"><i /><b>Tue</b></span>
          <span className="pm-bubble"><i /><b>Fri</b></span>
        </div>
        <div className="pm-card"><div className="pm-cimg" /><div className="pm-ctext"><small>Fri · 7:30 PM</small><strong>Symphony Night</strong></div></div>
        {boost ? (
          <div className="pm-card pm-you"><div className="pm-cimg" /><div className="pm-ctext"><small>Fri · 7:30 PM</small><strong>Your event</strong></div></div>
        ) : (
          <div className="pm-featured pm-you">
            <div className="pm-fimg">
              <span className="pm-badge">★ FEATURED</span>
              <div><small>Sat, Nov 14 · 7 PM</small><strong>Your event</strong></div>
            </div>
            <div className="pm-actions"><span className="pm-btn primary">See event</span><span className="pm-btn">Get tickets</span></div>
          </div>
        )}
      </div>
    </div>
  );
}
