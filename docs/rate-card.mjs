/**
 * The promotion rate card (for review and for organizers): writes docs/rate-card.html, which Chrome prints to
 * docs/rate-card.pdf. The phone mockups and their styles come from the website, so they always match.
 *
 *   node docs/rate-card.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { placementMock } from '../site/src/promote-pages.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const siteCss = readFileSync(join(here, '../site/src/styles.css'), 'utf8');
const mockCss = siteCss.slice(siteCss.indexOf('/* Phone mockups'), siteCss.indexOf('/* Results page'));

// Stripe's standard US card rate (Apple Pay and Google Pay are charged as cards).
const net = (d) => d - (d * 0.029 + 0.3);
const $ = (d) => '$' + d.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(d) ? 0 : 2, maximumFractionDigits: 2 });

// Stages follow monthly active users (Admin → Insights). Featured views/week ≈ 0.28 × MAU: about 40% of monthly
// users open the app in a given week, ~3 times, ~70% scroll past the first card, and 3 events share the card.
const STAGES = [
  { name: 'Launch', when: 'Now, under 2,500 monthly users', mau: 'under 2,500', views: 'up to ~700', boost: [25, 39], featured: [79, 139], now: true },
  { name: 'Growing', when: '2,500 – 7,500 monthly users', mau: '2,500 – 7,500', views: '~700 – 2,100', boost: [35, 55], featured: [119, 209] },
  { name: 'Established', when: '7,500 – 20,000 monthly users', mau: '7,500 – 20,000', views: '~2,100 – 5,600', boost: [49, 79], featured: [179, 319] },
  { name: 'Citywide', when: '20,000+ monthly users', mau: '20,000+', views: '5,600+', boost: [75, 119], featured: [279, 499] },
];

const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Explore Dearborn · Event promotion rate card</title>
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  :root { --brand-teal: #0e4a5c; --brand-amber: #f2b43c; --ink: #12232b; --ink-muted: #4f6670; --line: #e3ddd2; --card: #fffdf9;
    --space-2: 8px; --space-4: 16px; --space-6: 24px; --radius-sm: 6px; --radius-md: 12px; --radius-full: 999px; --shadow: 0 8px 24px rgba(18,35,43,.12); }
  @page { size: Letter; margin: 0.55in 0.6in; }
  * { box-sizing: border-box; }
  body { font-family: Outfit, system-ui, sans-serif; color: var(--ink); margin: 0; font-size: 11.5pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h1 { font-size: 30pt; line-height: 1.05; margin: 0 0 10px; letter-spacing: -0.5px; }
  h2 { font-size: 17pt; margin: 26px 0 10px; color: var(--brand-teal); }
  h3 { font-size: 13pt; margin: 0 0 4px; }
  p { margin: 0 0 8px; }
  .muted { color: var(--ink-muted); }
  .eyebrow { text-transform: uppercase; letter-spacing: 1.2px; font-size: 9pt; font-weight: 600; color: var(--ink-muted); }
  .cover { border-bottom: 4px solid var(--brand-amber); padding-bottom: 18px; margin-bottom: 8px; }
  .page { break-after: page; }
  figure, table, .box, .keep { break-inside: avoid; }
  h2, h3 { break-after: avoid; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .box { border: 1px solid var(--line); border-radius: var(--radius-md); padding: 14px 16px; background: var(--card); }
  .box.amber { border-top: 4px solid var(--brand-amber); }
  .box.teal { border-top: 4px solid var(--brand-teal); }
  ul { margin: 6px 0 0; padding-left: 18px; } li { margin-bottom: 3px; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; font-size: 10.5pt; }
  th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { font-size: 9pt; text-transform: uppercase; letter-spacing: .6px; color: var(--ink-muted); }
  tr.now td { background: #fdf1dc; font-weight: 600; }
  .big { font-size: 22pt; font-weight: 700; }
  .note { font-size: 9.5pt; color: var(--ink-muted); }
  .mocks { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 8px; }
  .mocks figure { margin: 0; display: grid; gap: 10px; justify-items: center; text-align: center; }
  .mocks figcaption { font-size: 10pt; color: var(--ink-muted); max-width: 20em; }
  .legend { display: inline-block; width: 22px; height: 12px; border: 2.5px dashed #e0245e; border-radius: 4px; vertical-align: middle; margin-right: 6px; }
  ${mockCss.replace(/\.mocks[^\n]*\n/g, '')}
  .pm { width: 250px; } .pm-screen { min-height: 470px; }
  .mocks { margin-top: 24px; }
</style></head><body>

<section class="page">
  <div class="cover">
    <p class="eyebrow">Explore Dearborn · Event promotions</p>
    <h1>Rate card</h1>
    <p class="muted">Prices, placements and policies for promoting events in the Explore Dearborn app. Prepared ${today}. Draft for review.</p>
  </div>

  <h2>Two ways to promote an event</h2>
  <p>Listing an event is always free. Organizers who want more people to see it can Boost it or make it Featured. <b>Events only</b>: concerts, shows, festivals, markets, classes, fundraisers, sports and grand openings. We don’t run general business ads.</p>
  <div class="two">
    <div class="box teal">
      <p class="eyebrow">More eyes, right away</p>
      <h3>Boost</h3>
      <p class="big">from $25</p>
      <ul>
        <li>First in <b>Happening soon</b>, the row of bubbles at the top of Discover (right after city reminders like Election Day)</li>
        <li>Placed near the top of the Discover feed (second card)</li>
        <li>Starts when approved, runs 7 or 14 days, ends with the event</li>
        <li>Up to <b>6</b> boosted events at a time</li>
        <li>Private results link: views, people reached, taps, ticket taps, saves</li>
      </ul>
    </div>
    <div class="box amber">
      <p class="eyebrow">The big spotlight</p>
      <h3>Featured</h3>
      <p class="big">from $79</p>
      <ul>
        <li>The large <b>Featured</b> card on Discover: event photo, date, title, place, and <b>See event</b> / <b>Get tickets</b> buttons</li>
        <li>Everything in Boost</li>
        <li>Up to <b>3</b> Featured events at a time, taking turns (each app open shows one)</li>
        <li>Organizer picks the start date; runs 1 or 2 weeks, ends with the event</li>
        <li>Labeled “Featured”</li>
      </ul>
    </div>
  </div>
</section>

<section class="page">
  <h2>Where each one shows</h2>
  <p>Both placements are on <b>Discover</b>, the first screen people see when they open the app.</p>
  <p class="note"><span class="legend"></span>The highlighted outline marks the paid placement.</p>
  <div class="mocks">
    <figure>${placementMock('boost')}<figcaption><b>Boost.</b> The event’s bubble leads Happening soon, and its card sits near the top of the feed.</figcaption></figure>
    <figure>${placementMock('featured')}<figcaption><b>Featured.</b> The big card on Discover, with Get tickets when the event sells tickets. Includes Boost.</figcaption></figure>
  </div>
</section>

<section>
  <h2>Pricing: launch, then as the app grows</h2>
  <p>Start low while the audience is small, and raise prices in steps as monthly active users grow (Admin → Insights). Moving up a stage: once monthly users stay above the next line for 60 days, announce new prices 30 days ahead. Bookings already made keep their price.</p>
  <table>
    <thead><tr><th>Stage</th><th>Monthly users</th><th>Boost 7 days</th><th>Boost 14 days</th><th>Featured 1 week</th><th>Featured 2 weeks</th><th>Est. Featured views / week</th></tr></thead>
    <tbody>
      ${STAGES.map((s) => `<tr${s.now ? ' class="now"' : ''}><td>${s.name}${s.now ? ' (now)' : ''}</td><td>${s.mau}</td><td>${$(s.boost[0])}</td><td>${$(s.boost[1])}</td><td>${$(s.featured[0])}</td><td>${$(s.featured[1])}</td><td>${s.views}</td></tr>`).join('')}
    </tbody>
  </table>
  <p class="note">Views estimate: about 40% of monthly users open the app in a given week, about 3 times; about 70% scroll past the first card; 3 Featured events share the card. So a Featured event gets roughly 0.28 × monthly users views per week, counted once per person per day. Boosted bubbles sit at the top of the screen, so most people who open the app that week see them.</p>

  <h3>What you keep (after Stripe’s 2.9% + 30¢ per card payment)</h3>
  <table>
    <thead><tr><th>Stage</th><th>Boost 7 days</th><th>Boost 14 days</th><th>Featured 1 week</th><th>Featured 2 weeks</th></tr></thead>
    <tbody>
      ${STAGES.map((s) => `<tr${s.now ? ' class="now"' : ''}><td>${s.name}</td>${[...s.boost, ...s.featured].map((p) => `<td>${$(Math.round(net(p) * 100) / 100)}</td>`).join('')}</tr>`).join('')}
    </tbody>
  </table>
  <p class="note">Refunds don’t return Stripe’s fee. A rejected promotion costs nothing: the card is only authorized at checkout, never charged.</p>

  <h3>Capacity and what a full month could bring</h3>
  <table>
    <thead><tr><th>Stage</th><th>Max at once</th><th>If every spot sells (4 weeks, 1-week Featured + 7-day Boost)</th></tr></thead>
    <tbody>
      ${STAGES.map((s) => `<tr${s.now ? ' class="now"' : ''}><td>${s.name}</td><td>3 Featured · 6 Boost</td><td>${$(4 * (3 * s.featured[0] + 6 * s.boost[0]))} / month</td></tr>`).join('')}
    </tbody>
  </table>
  <p class="note">A ceiling, not a forecast: early on, expect a few promotions a month. The limits keep the app from feeling like an ad wall, which is what keeps people opening it.</p>

  <div class="keep">
  <h3>Later options (not built yet)</h3>
  <ul>
    <li><b>Season pass for venues</b> (Established stage): 6 Featured weeks across a season at 20% off.</li>
    <li><b>Community rate</b>: 25% off for registered nonprofits, schools and places of worship (needs discount codes at checkout).</li>
    <li><b>Founding partners</b>: until then, use “Add a free promotion” in the admin portal for the first organizers you bring on.</li>
  </ul>
  </div>
</section>

<section>
  <h2>How it works for the organizer</h2>
  <ol>
    <li><b>Pick the event</b> at exploredearborn.com/promote, or submit a new event and choose a promotion in the same form.</li>
    <li><b>Pay</b> on Stripe’s secure checkout: Apple Pay, Google Pay, or a debit or credit card. The card is <b>authorized, not charged</b>.</li>
    <li><b>We review it</b> in the admin portal (Promotions → Review), usually within one business day. Approve charges the card; Reject releases the hold. Authorizations lapse after about 7 days, so review within a week.</li>
    <li><b>It goes live</b>: Boost from the day it’s approved; Featured on the date they picked.</li>
    <li><b>Results</b>: send them their private results link (Promotions → Results → Email it to them). It updates daily and saves as a PDF.</li>
  </ol>

  <h2>Rules and policies</h2>
  <table>
    <tbody>
      <tr><td><b>What qualifies</b></td><td>Events people can attend in or near Dearborn. A grand opening, launch party, class or tasting is an event; a standing ad for a business, product or service is not.</td></tr>
      <tr><td><b>Review</b></td><td>Every promotion is approved by an admin before it goes live. Event details stay accurate: paying doesn’t change names, dates, times or places.</td></tr>
      <tr><td><b>Sold out or cancelled</b></td><td>Promotions step aside automatically when an event sells out or is cancelled (ticket status is checked every 2 hours from the venue’s own ticketing).</td></tr>
      <tr><td><b>Refunds</b></td><td>Cancelled event: full refund if the promotion hasn’t started, unused days if it has (Promotions → Refund issues a full refund; partial refunds are done in the Stripe dashboard).</td></tr>
      <tr><td><b>Dates</b></td><td>A promotion never runs past its event. Featured dates are held at checkout, so two organizers can’t book the same spot.</td></tr>
      <tr><td><b>Results</b></td><td>Views are counted once per person per day. Taps are opens of the event; ticket taps are taps on Get tickets. Nothing identifies individual people.</td></tr>
      <tr><td><b>Languages</b></td><td>Promotions show in both English and Arabic, like everything else in the app.</td></tr>
    </tbody>
  </table>

  <h2>Before you launch it</h2>
  <ul>
    <li>Create a Stripe account for Spectecle LLC, then add the keys (setup steps are in the hand-off notes).</li>
    <li>Confirm the refund policy above and the launch prices; prices can be changed anytime in Promotions → Prices.</li>
    <li>Paid placements are labeled “Featured” only. Have the labeling reviewed against FTC guidance on paid placements before launch.</li>
  </ul>
</section>
</body></html>`;

const out = join(here, 'rate-card.html');
writeFileSync(out, html);
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=8000', `--print-to-pdf=${join(here, 'rate-card.pdf')}`, pathToFileURL(out).href], { stdio: 'ignore' });
console.log('wrote docs/rate-card.html and docs/rate-card.pdf');
