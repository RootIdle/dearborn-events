/**
 * The admin portal guide, as a 16:9 slide deck: writes docs/admin-guide.html, which Chrome prints to
 * docs/admin-guide.pdf. Colors are the portal's own (admin/src/styles.css).
 *
 *   node docs/admin-guide.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// As images, so the logos' masks (same ids in each file) never clash.
const logo = (name) => `data:image/svg+xml;base64,${readFileSync(join(here, `../brand/logos/svg/${name}.svg`)).toString('base64')}`;
const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

// Line icons (24×24, stroke).
const ICON = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  insights: '<line x1="6" y1="20" x2="6" y2="12"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="18" y1="20" x2="18" y2="9"/>',
  review: '<circle cx="12" cy="12" r="9"/><polyline points="8 12.5 11 15.5 16.5 9"/>',
  submissions: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  messages: '<rect x="2.5" y="4.5" width="19" height="15" rx="2"/><polyline points="3 6 12 13 21 6"/>',
  events: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><line x1="16" y1="2.5" x2="16" y2="6.5"/><line x1="8" y1="2.5" x2="8" y2="6.5"/><line x1="3" y1="10" x2="21" y2="10"/>',
  promotions: '<polygon points="12 2.5 15 8.6 21.6 9.5 16.8 14.2 17.9 20.8 12 17.7 6.1 20.8 7.2 14.2 2.4 9.5 9 8.6 12 2.5"/>',
  alerts: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  notifications: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  feed: '<path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1.5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><line x1="11" y1="18" x2="13" y2="18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
};
const icon = (name, size = 22, color = 'currentColor') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;

let page = 0;
const slide = (body, { dark = false, cls = '' } = {}) => {
  page++;
  return `<section class="slide ${dark ? 'dark' : ''} ${cls}">${body}${
    dark ? '' : `<footer><img src="${logo('explore-dearborn-mark')}" alt=""><span>Admin portal guide</span><span class="pg">${page}</span></footer>`
  }</section>`;
};
const head = (eyebrow, title, lede = '') =>
  `<div class="eyebrow">${eyebrow}</div><h2>${title}</h2>${lede ? `<p class="lede">${lede}</p>` : ''}`;

/** One page of the portal, as a detail card: where things come from, what you do, how often. */
const pageCard = (p) => `
  <div class="pcard">
    <div class="pcard-top"><span class="ico ${p.group}">${icon(p.icon, 20)}</span><h3>${p.name}</h3>${p.when ? `<span class="when">${p.when}</span>` : ''}</div>
    <p>${p.what}</p>
    ${p.from ? `<div class="kv"><b>Comes from</b><span>${p.from}</span></div>` : ''}
    ${p.do ? `<div class="kv"><b>You</b><span>${p.do}</span></div>` : ''}
  </div>`;

const PAGES = [
  { name: 'Review queue', icon: 'review', group: 'daily', line: 'Changes the import flagged that need your yes or no.' },
  { name: 'Submissions', icon: 'submissions', group: 'daily', line: 'Events organizers send through the website form.' },
  { name: 'Messages', icon: 'messages', group: 'daily', line: 'The website’s contact form.' },
  { name: 'Promotions', icon: 'promotions', group: 'daily', line: 'Paid Featured and Boost placements, invoiced by you.' },
  { name: 'Events', icon: 'events', group: 'content', line: 'Every event in the app, and the quality pass.' },
  { name: 'City alerts', icon: 'alerts', group: 'content', line: 'Closures, siren tests, voting: the City tab banners.' },
  { name: 'Notifications', icon: 'notifications', group: 'content', line: 'Push messages: automatic ones and your announcements.' },
  { name: 'Dashboard', icon: 'dashboard', group: 'overview', line: 'One-screen summary: what’s waiting, what’s live, the top 5 this week.' },
  { name: 'Insights', icon: 'insights', group: 'overview', line: 'How the app is used: devices, top events, categories.' },
  { name: 'Settings', icon: 'settings', group: 'overview', line: 'App users, admins, security, change log.' },
];

const slides = [
  // 1. Cover
  slide(`
    <div class="cover">
      <img class="cover-logo" src="${logo('explore-dearborn-horizontal-reversed')}" alt="Explore Dearborn">
      <div>
        <div class="eyebrow light">Admin portal guide</div>
        <h1>Your admin portal,<br>explained.</h1>
        <p class="cover-sub">What every page does, where everything comes from, and a simple routine to keep the app accurate.</p>
      </div>
      <div class="cover-foot"><span>exploredearborn.com/admin</span><span>${today}</span></div>
    </div>`, { dark: true }),

  // 2. How events get in
  slide(`
    ${head('The big picture', 'How events get into the app', 'Three ways in. Each one lands somewhere different in the portal.')}
    <div class="flow">
      <div class="lane">
        <div class="src">${icon('feed', 26)}<div><b>8 automatic feeds</b><span>City calendar, Ford Center, Chamber, The Henry Ford, 2 bands, Mayor’s walks, holidays</span></div></div>
        <div class="arrow">3× a day →</div>
        <div class="dest teal"><b>Events</b><span>Published right away</span></div>
        <div class="side amber">Anything doubtful → <b>Review queue</b></div>
      </div>
      <div class="lane">
        <div class="src">${icon('person', 26)}<div><b>Organizers</b><span>The form at exploredearborn.com/submit (linked from the app’s Discover and Profile tabs)</span></div></div>
        <div class="arrow">when sent →</div>
        <div class="dest amber"><b>Submissions</b><span>Waits for you</span></div>
        <div class="side teal">You approve → <b>Events</b></div>
      </div>
      <div class="lane">
        <div class="src">${icon('events', 26)}<div><b>You</b><span>Anything the feeds miss: Instagram finds, word of mouth</span></div></div>
        <div class="arrow">any time →</div>
        <div class="dest teal"><b>Events</b><span>+ Add event</span></div>
        <div class="side muted">Imports never change it</div>
      </div>
    </div>
    <div class="callout">${icon('phone', 20)}<span>Everything in <b>Events</b> that isn’t hidden is what people see in the app. Fixes show up the next time an event loads, with no app update.</span></div>`),

  // 3. Review vs Events
  slide(`
    ${head('The question everyone asks', 'Review queue vs. Events')}
    <div class="versus">
      <div class="vcard amberbg">
        <div class="vhead">${icon('review', 28)}<h3>Review queue</h3></div>
        <p class="vbig">The system asks <b>you</b>.</p>
        <ul>
          <li>Only items the import <b>flagged</b> and can’t decide alone</li>
          <li>Nothing here changes the app until you approve</li>
          <li>Each item is a yes / no / edit decision</li>
          <li>Empties itself as you decide: aim for zero daily</li>
        </ul>
        <div class="vfoot">Reactive · a few minutes a day</div>
      </div>
      <div class="vs">vs.</div>
      <div class="vcard tealbg">
        <div class="vhead">${icon('events', 28)}<h3>Events</h3></div>
        <p class="vbig"><b>You</b> go through the listings.</p>
        <ul>
          <li><b>Every</b> event in the app, from every source</li>
          <li>Opens on <b>Needs attention</b>: listings with gaps</li>
          <li>Edit anything; edits survive future imports</li>
          <li>“Reviewed, next” works down the list</li>
        </ul>
        <div class="vfoot">Proactive · when you have time to polish</div>
      </div>
    </div>
    <div class="examples">
      <div><span class="ex-label">Example</span>The city’s page says a lecture moved to a different building than its calendar shows. <b>Approve</b>, and the app shows the new place.</div>
      <div><span class="ex-label">Example</span>A concert has no price and no end time. Open it, add the price and the end time, then <b>Reviewed, next →</b>.</div>
    </div>`),

  // 4. Portal map
  slide(`
    ${head('Map of the portal', 'Ten pages, three kinds of work')}
    <div class="legend"><span class="dot daily"></span>Needs you daily <span class="dot content"></span>Keep content right <span class="dot overview"></span>Look, don’t touch</div>
    <div class="map">
      ${PAGES.map((p) => `<div class="mcard ${p.group}"><span class="ico ${p.group}">${icon(p.icon, 20)}</span><div><b>${p.name}</b><span>${p.line}</span></div></div>`).join('')}
    </div>
    <p class="note">The sidebar shows a number on any page with something waiting.</p>`),

  // 5. Review queue detail
  slide(`
    ${head('Review queue', 'Four kinds of decisions', 'Everything here was flagged by the import. Nothing is live until you act.')}
    <div class="grid2">
      ${pageCard({ icon: 'review', group: 'daily', name: 'Page fixes', when: 'Most common', what: 'The city’s own event page disagrees with its calendar: a different place, time, link or photo. Or the typo check found words it isn’t sure about.', do: 'Approve, edit then approve, or reject. Approved fixes are kept through every import.' })}
      ${pageCard({ icon: 'events', group: 'daily', name: 'No longer listed by the source', what: 'An upcoming event disappeared from its feed, which is often a cancellation. It’s hidden from the app meanwhile.', do: '<b>Mark cancelled</b> (stays listed with a Cancelled tag) or <b>Remove</b>. Check the organizer’s page first.' })}
      ${pageCard({ icon: 'alerts', group: 'daily', name: 'New city alerts', what: 'Closures, siren tests and voting days found in the city calendar.', do: '<b>Looks good</b>, <b>Edit</b>, or <b>End now</b>.' })}
      ${pageCard({ icon: 'submissions', group: 'overview', name: 'Instagram drafts', when: 'Off for now', what: 'Events read from organizers’ Instagram posts. That import isn’t switched on, so this section stays empty.', do: 'Nothing, until it’s turned on.' })}
    </div>
    <div class="callout">${icon('review', 20)}<span><b>Search</b> at the top filters every section by event name.</span></div>`),

  // 6. Events detail
  slide(`
    ${head('Events', 'Make every listing complete and consistent', 'Opens on Needs attention: every event with a gap, soonest first. Click a problem to filter to it.')}
    <div class="cols">
      <div class="col">
        <h4>What gets flagged</h4>
        <div class="chips">
          <span class="chip red">No photo</span><span class="chip amber">Same photo as other events</span><span class="chip red">No description</span>
          <span class="chip amber">Description too short</span><span class="chip amber">Wall of text</span><span class="chip amber">Code or symbols in text</span>
          <span class="chip amber">Title in ALL CAPS</span><span class="chip amber">Title looks off</span><span class="chip red">No price / free info</span>
          <span class="chip red">No link</span><span class="chip red">No location</span><span class="chip amber">No end time</span>
          <span class="chip amber">Check the times</span><span class="chip red">No category</span><span class="chip red">Not translated to Arabic</span><span class="chip red">Held for typos</span>
        </div>
        <p class="note"><span class="chip red sm">Red</span> missing · <span class="chip amber sm">Amber</span> worth a look. City notices aren’t asked for a place, end time or long description.</p>
      </div>
      <div class="col">
        <h4>The editor</h4>
        <ul class="ticks">
          <li><b>To fix</b> list at the top that clears as you fix things</li>
          <li><b>Basics:</b> title (one-click Fix ALL CAPS), category, cancelled</li>
          <li><b>When:</b> start and end, several dates, daily hours</li>
          <li><b>Tickets & links:</b> price wording, free or paid, ticket link, info link</li>
          <li><b>Description:</b> Bold · List · New paragraph · ✨ Tidy up, with a live preview of the app</li>
          <li><b>Arabic</b> opens by itself when it’s missing</li>
        </ul>
        <div class="callout tight">${icon('review', 18)}<span><b>✓ Reviewed, next →</b> saves, takes it off the list, and opens the next one. It comes back only if its source changes it.</span></div>
      </div>
    </div>`),

  // 7. Submissions + Messages
  slide(`
    ${head('Inbox', 'Submissions and Messages', 'Both come from the website. Clear them daily.')}
    <div class="grid2 tall">
      ${pageCard({ icon: 'submissions', group: 'daily', name: 'Submissions', when: 'Daily', what: 'Events organizers send through the form at <b>exploredearborn.com/submit</b>, with a flyer. People reach it from the app (Discover → Submit an event, Profile → Suggest an event) or the website.', from: 'Organizers, community groups, residents', do: 'Edit anything, then <b>Approve</b> (it’s published as your own event) or <b>Reject</b>.' })}
      ${pageCard({ icon: 'messages', group: 'daily', name: 'Messages', when: 'Daily', what: 'Notes sent through the website’s contact form. Each one is also emailed to you.', from: 'Anyone on exploredearborn.com', do: 'Reply from your email, then mark it handled so the list stays clean.' })}
    </div>
    <div class="callout">${icon('events', 20)}<span>Approved submissions show up in <b>Events</b> like any other listing, so you can polish them there any time.</span></div>`),

  // 8. Promotions
  slide(`
    ${head('Promotions', 'Paid placements, invoiced by you', 'Requests come from exploredearborn.com/promote. No payments happen in the app or on the site.')}
    <div class="kinds">
      <div class="kind tealbg"><h3>Featured</h3><p>The big card at the top of Discover. Up to 3 at a time.</p></div>
      <div class="kind amberbg"><h3>Boost</h3><p>First in Happening soon. Up to 6 at a time.</p></div>
    </div>
    <div class="steps">
      <div class="step"><span class="n">1</span><b>Request</b><span>Organizer sends it; you get an email</span></div>
      <div class="step"><span class="n">2</span><b>Approve</b><span>Marked invoiced</span></div>
      <div class="step"><span class="n">3</span><b>Invoice</b><span>Send it from Zoho Books</span></div>
      <div class="step"><span class="n">4</span><b>Mark paid</b><span>Or Comp it for free</span></div>
      <div class="step live"><span class="n">✓</span><b>Live</b><span>Only once paid or comped</span></div>
    </div>
    <p class="note">Each promotion has a report the organizer can see: views, taps and ticket clicks per day. You can also reject or take one down.</p>`),

  // 9. Alerts + Notifications
  slide(`
    ${head('Reaching people', 'City alerts and Notifications')}
    <div class="grid2 tall">
      ${pageCard({ icon: 'alerts', group: 'content', name: 'City alerts', when: 'As needed', what: 'The banners in the City tab: closures, siren tests, voting days, anything urgent.', from: 'The city calendar adds them automatically (they also land in the Review queue). You can add your own.', do: 'Add, edit, or end an alert early.' })}
      ${pageCard({ icon: 'notifications', group: 'content', name: 'Notifications', when: 'As needed', what: 'Push messages. People choose what they get, and those send by themselves.', from: 'Automatic, plus your announcements', do: '<b>Send an announcement</b> (optionally linked to an event). See everything recently sent.' })}
    </div>
    <h4 style="margin-top:22px">What people can turn on in the app</h4>
    <div class="trio">
      <div><b>Event updates</b><span>A new time, a new place or a cancellation, for events they liked, saved or are going to.</span></div>
      <div><b>Reminders</b><span>The day before an event they’re going to. Events on several dates remind before each one.</span></div>
      <div><b>New events</b><span>One roundup a day when new events are added.</span></div>
    </div>`),

  // 10. Dashboard, Insights, Settings
  slide(`
    ${head('Overview pages', 'Dashboard, Insights and Settings')}
    <div class="grid3">
      ${pageCard({ icon: 'dashboard', group: 'overview', name: 'Dashboard', what: 'Start here. What’s waiting in Review, events this month, hidden events, events held for typos, today’s featured business, and the top 5 this week.', do: 'Nothing. It points you to where to go.' })}
      ${pageCard({ icon: 'insights', group: 'overview', name: 'Insights', what: 'How the app is used over any date range: active devices (anonymous), popular events and categories.', do: 'Read only. Use it when pricing promotions.' })}
      ${pageCard({ icon: 'settings', group: 'overview', name: 'Settings', what: 'App users (edit a profile, ban, delete), the admin list, security, and a record of every admin change.', do: 'Rarely: adding an admin or handling a problem account.' })}
    </div>
    <div class="callout">${icon('clock', 20)}<span>You stay signed in across all your portal tabs, and are signed out only after <b>4 hours</b> with no activity.</span></div>`),

  // 11. Schedule
  slide(`
    ${head('Behind the scenes', 'When things update')}
    <div class="sched">
      <div class="srow"><span class="stime">${icon('clock', 20)}<b>6 AM · Noon · 6 PM</b></span><div><b>Full import</b><span>Reads all 8 feeds: adds new events, updates changed ones, merges repeat dates, checks event websites, translates and notifies. (5 AM · 11 AM · 5 PM in winter.)</span></div></div>
      <div class="srow"><span class="stime">${icon('clock', 20)}<b>Every 2 hours</b></span><div><b>Tickets</b><span>Sold-out checks and on-sale alerts.</span></div></div>
      <div class="srow"><span class="stime">${icon('clock', 20)}<b>Mondays, ~8 AM</b></span><div><b>Newsletter</b><span>This week’s issue goes out.</span></div></div>
      <div class="srow"><span class="stime">${icon('review', 20)}<b>Instantly</b></span><div><b>Your edits</b><span>Show in the app the next time the event loads, and are re-applied after every import, so a feed can’t undo them.</span></div></div>
    </div>
    <div class="callout">${icon('feed', 20)}<span>If a source is down, its run fails and its events stay exactly as they are. An event a source stops listing goes to the <b>Review queue</b>, never straight out of the app.</span></div>`),

  // 12. Routine
  slide(`
    ${head('Your routine', 'Ten minutes a day keeps the app accurate')}
    <div class="routine">
      <div class="rcard tealbg"><div class="rwhen">Daily · 5 min</div><ul class="ticks light">
        <li>Open the <b>Dashboard</b></li><li>Clear the <b>Review queue</b></li><li>Approve or reject <b>Submissions</b></li><li>Answer <b>Messages</b></li><li>Move <b>Promotions</b> along</li></ul></div>
      <div class="rcard amberbg"><div class="rwhen">A few times a week</div><ul class="ticks">
        <li><b>Events → Needs attention</b></li><li>Soonest events first</li><li>One problem at a time (e.g. No price)</li><li><b>✓ Reviewed, next →</b></li></ul></div>
      <div class="rcard plain"><div class="rwhen">As needed</div><ul class="ticks">
        <li><b>City alerts</b> for anything urgent</li><li><b>Notifications</b> for big news</li><li><b>Insights</b> when you’re curious</li><li><b>Settings</b> for admins and accounts</li></ul></div>
    </div>`),
];

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Explore Dearborn · Admin portal guide</title>
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  :root { --teal: #0e4a5c; --teal-2: #2f8aa3; --teal-soft: #e8f1f3; --amber: #f2a93b; --amber-soft: #fdf1dc; --ink: #12232b; --muted: #4f6670;
    --faint: #8a9ca3; --page: #faf5ec; --card: #fffdf8; --line: #eae1d2; --danger: #b3261e; --danger-soft: #fbe4e1; --ok: #1f7a55; --ok-soft: #e1f3ea; }
  @page { size: 13.333in 7.5in; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { font-family: Outfit, system-ui, sans-serif; color: var(--ink); font-size: 15pt; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .slide { width: 13.333in; height: 7.5in; padding: 0.6in 0.75in 0.85in; position: relative; overflow: hidden; background: var(--page); page-break-after: always; break-after: page; }
  .slide:last-child { page-break-after: auto; break-after: auto; }
  footer { position: absolute; left: 0.75in; right: 0.75in; bottom: 0.32in; display: flex; align-items: center; gap: 10px; font-size: 10pt; color: var(--faint); border-top: 1px solid var(--line); padding-top: 10px; }
  footer img { width: 22px; height: 22px; }
  footer .pg { margin-left: auto; font-weight: 600; }
  .eyebrow { text-transform: uppercase; letter-spacing: 2px; font-size: 10.5pt; font-weight: 700; color: var(--teal-2); }
  .eyebrow.light { color: var(--amber); }
  h1 { font-size: 54pt; line-height: 1.02; margin: 10px 0 18px; letter-spacing: -1.5px; font-weight: 800; }
  h2 { font-size: 32pt; line-height: 1.1; margin: 4px 0 8px; letter-spacing: -0.8px; font-weight: 800; color: var(--teal); }
  h3 { font-size: 16pt; margin: 0; font-weight: 700; }
  h4 { font-size: 11pt; text-transform: uppercase; letter-spacing: 1.2px; color: var(--muted); margin: 0 0 10px; }
  .lede { font-size: 15pt; color: var(--muted); margin: 0 0 22px; max-width: 10in; }
  .note { font-size: 11pt; color: var(--muted); margin-top: 14px; }
  b { font-weight: 700; }

  /* Cover */
  .slide.dark { background: var(--teal); color: #fff; }
  .cover { height: 100%; display: flex; flex-direction: column; justify-content: space-between; }
  .cover-logo { height: 52px; align-self: flex-start; }
  .cover-sub { font-size: 18pt; color: #cfe3e8; max-width: 8.5in; margin: 0; }
  .cover-foot { display: flex; justify-content: space-between; font-size: 12pt; color: #9fc3cc; border-top: 1px solid rgba(255,255,255,.18); padding-top: 14px; }
  .slide.dark::after { content: ''; position: absolute; right: -1.2in; top: -1.2in; width: 4.5in; height: 4.5in; border-radius: 50%; background: var(--amber); opacity: .95; }
  .slide.dark::before { content: ''; position: absolute; right: 1.6in; top: 2.3in; width: 1.3in; height: 1.3in; border-radius: 50%; background: var(--teal-2); opacity: .55; }

  /* Flow */
  .flow { display: flex; flex-direction: column; gap: 14px; }
  .lane { display: grid; grid-template-columns: 4.3in 1.1in 2in 3.2in; align-items: center; gap: 14px; }
  .src { display: flex; gap: 12px; align-items: center; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 12px 14px; color: var(--teal); }
  .src div { display: flex; flex-direction: column; color: var(--ink); }
  .src span, .dest span { font-size: 10.5pt; color: var(--muted); line-height: 1.3; }
  .arrow { font-size: 11pt; font-weight: 700; color: var(--teal-2); text-align: center; }
  .dest { border-radius: 14px; padding: 12px 16px; display: flex; flex-direction: column; }
  .dest.teal { background: var(--teal); color: #fff; } .dest.teal span { color: #cfe3e8; }
  .dest.amber { background: var(--amber); }  .dest.amber span { color: #5a3a0a; }
  .side { font-size: 11.5pt; border-radius: 999px; padding: 8px 14px; }
  .side.amber { background: var(--amber-soft); color: #6b4510; } .side.teal { background: var(--teal-soft); color: var(--teal); } .side.muted { color: var(--muted); }
  .callout { display: flex; gap: 12px; align-items: center; background: var(--teal-soft); color: var(--teal); border-radius: 14px; padding: 14px 18px; margin-top: 20px; font-size: 13pt; }
  .callout span { color: var(--ink); }
  .callout.tight { margin-top: 12px; font-size: 11.5pt; padding: 10px 14px; }

  /* Versus */
  .versus { display: grid; grid-template-columns: 1fr 0.6in 1fr; gap: 18px; margin-top: 18px; align-items: stretch; }
  .vcard { border-radius: 20px; padding: 26px 28px; display: flex; flex-direction: column; }
  .vhead { display: flex; gap: 12px; align-items: center; }
  .vbig { font-size: 21pt; margin: 14px 0 10px; }
  .vcard ul { margin: 0; padding-left: 20px; font-size: 13.5pt; } .vcard li { margin: 5px 0; }
  .vfoot { margin-top: auto; padding-top: 14px; font-size: 11pt; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; opacity: .8; }
  .vs { align-self: center; text-align: center; font-size: 20pt; font-weight: 800; color: var(--faint); }
  .amberbg { background: var(--amber); color: var(--ink); }
  .tealbg { background: var(--teal); color: #fff; }

  /* Map */
  .legend { display: flex; gap: 8px; align-items: center; font-size: 11.5pt; color: var(--muted); margin: 6px 0 16px; }
  .legend .dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; margin-left: 14px; } .legend .dot:first-child { margin-left: 0; }
  .dot.daily, .ico.daily { background: var(--amber); } .dot.content, .ico.content { background: var(--teal); } .dot.overview, .ico.overview { background: var(--teal-2); }
  .map { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 18px; }
  .mcard { display: flex; gap: 12px; align-items: center; background: var(--card); border: 1px solid var(--line); border-left: 5px solid; border-radius: 12px; padding: 9px 14px; }
  .mcard.daily { border-left-color: var(--amber); } .mcard.content { border-left-color: var(--teal); } .mcard.overview { border-left-color: var(--teal-2); }
  .mcard div { display: flex; flex-direction: column; } .mcard div span { font-size: 11pt; color: var(--muted); line-height: 1.3; }
  .ico { flex: none; width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; color: #fff; }
  .ico.daily { color: var(--ink); }

  /* Page cards */
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 18px; }
  .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 18px; }
  .grid2.tall { margin-top: 10px; } .grid2.tall .pcard { padding: 22px 24px; }
  .pcard { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 14px 18px; font-size: 12pt; }
  .pcard p { margin: 8px 0; }
  .pcard-top { display: flex; gap: 10px; align-items: center; }
  .when { margin-left: auto; font-size: 9.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: .8px; background: var(--amber-soft); color: #6b4510; border-radius: 999px; padding: 3px 10px; }
  .kv { display: grid; grid-template-columns: 1.05in 1fr; gap: 8px; font-size: 11.5pt; margin-top: 6px; }
  .kv > b { color: var(--teal); font-size: 10pt; text-transform: uppercase; letter-spacing: .8px; padding-top: 2px; }

  .grid2.tall .pcard, .grid3 .pcard { font-size: 14pt; padding: 22px 24px; }
  .grid2.tall .pcard h3, .grid3 .pcard h3 { font-size: 19pt; }
  .grid2.tall .kv, .grid3 .kv { font-size: 13pt; grid-template-columns: 1.25in 1fr; margin-top: 10px; }
  .grid3 { margin-top: 24px; }
  .examples { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 18px; font-size: 12.5pt; }
  .examples > div { background: var(--card); border: 1px dashed var(--line); border-radius: 14px; padding: 12px 16px; }
  .ex-label { display: block; font-size: 9.5pt; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: var(--teal-2); margin-bottom: 4px; }
  .trio { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
  .trio > div { background: var(--teal-soft); border-radius: 14px; padding: 14px 18px; display: flex; flex-direction: column; gap: 4px; font-size: 13pt; }
  .trio span { font-size: 11.5pt; color: var(--muted); }

  /* Events */
  .cols { display: grid; grid-template-columns: 1fr 1.1fr; gap: 28px; }
  .chips { display: flex; flex-wrap: wrap; gap: 7px; }
  .chip { font-size: 12.5pt; font-weight: 600; border-radius: 999px; padding: 4px 11px; }
  .chip.red { background: var(--danger-soft); color: var(--danger); } .chip.amber { background: var(--amber-soft); color: #8a5a10; }
  .chip.sm { font-size: 9.5pt; padding: 2px 8px; }
  .ticks { list-style: none; padding: 0; margin: 0; font-size: 14pt; }
  .cols .ticks li { margin: 10px 0; }
  .cols .chips { gap: 9px; }
  .ticks li { position: relative; padding-left: 24px; margin: 7px 0; }
  .ticks li::before { content: ''; position: absolute; left: 0; top: 7px; width: 12px; height: 12px; border-radius: 50%; background: var(--teal-2); }
  .ticks.light li::before { background: var(--amber); }

  /* Promotions */
  .kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 24px; }
  .kind { border-radius: 18px; padding: 26px 28px; } .kind h3 { font-size: 22pt; } .kind p { margin: 8px 0 0; font-size: 15pt; }
  .steps { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0; position: relative; }
  .steps::before { content: ''; position: absolute; left: 10%; right: 10%; top: 22px; height: 3px; background: var(--line); }
  .step { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; position: relative; padding: 0 8px; }
  .steps { margin-top: 30px; } .step b { font-size: 16pt; } .step span:last-child { font-size: 12.5pt !important; }
  .step .n { width: 46px; height: 46px; border-radius: 50%; background: var(--teal); color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 16pt; margin-bottom: 6px; }
  .step.live .n { background: var(--ok); }
  .step span:last-child { font-size: 11pt; color: var(--muted); }

  /* Schedule */
  .sched { display: flex; flex-direction: column; gap: 9px; margin-top: 8px; }
  .srow { display: grid; grid-template-columns: 3in 1fr; gap: 18px; align-items: center; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 11px 22px; }
  .srow div b { font-size: 15pt; } .srow div span { font-size: 12.5pt !important; }
  .stime { display: flex; gap: 10px; align-items: center; color: var(--teal); font-size: 14pt; }
  .srow div { display: flex; flex-direction: column; } .srow div span { font-size: 12pt; color: var(--muted); }

  /* Routine */
  .routine { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 18px; }
  .rcard { border-radius: 20px; padding: 24px 26px; min-height: 3.9in; }
  .rcard.plain { background: var(--card); border: 1px solid var(--line); }
  .rwhen { font-size: 12pt; font-weight: 800; text-transform: uppercase; letter-spacing: 1.2px; margin-bottom: 12px; }
  .rcard .ticks { font-size: 14pt; } .rcard .ticks li { margin: 11px 0; }
  .tealbg .ticks li::before { background: var(--amber); }
  .amberbg .ticks li::before { background: var(--teal); }
</style></head>
<body>${slides.join('\n')}</body></html>`;

const out = join(here, 'admin-guide.html');
writeFileSync(out, html);
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=8000', `--print-to-pdf=${join(here, 'admin-guide.pdf')}`, pathToFileURL(out).href], { stdio: 'ignore' });
console.log(`wrote docs/admin-guide.html and docs/admin-guide.pdf (${slides.length} slides)`);
