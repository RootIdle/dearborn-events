// Promotions on the website: /promote/ (what Boost and Featured are, where they show, and the form),
// /promote/thanks/, the submit form's "Promote it" step, and the organizer's private results page (/report/).
import { layout } from './pages.mjs';
import { DEFAULT_PRICES, promoteStrings } from './promote-strings.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (cents) => `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;
const href = (lang, p) => (lang === 'ar' ? `/ar${p}` : p);

/**
 * A phone showing the Discover page with the placement highlighted: 'boost' (first bubble in Happening soon
 * and a card near the top of the feed) or 'featured' (the big Featured card). Also used in the rate card.
 */
export function placementMock(kind, lang = 'en') {
  const ar = lang === 'ar';
  const you = ar ? 'فعاليتك' : 'Your event';
  const bubbles = Array.from({ length: 4 }, (_, i) =>
    `<span class="pm-bubble${i === 0 && kind === 'boost' ? ' pm-you' : ''}"><i></i><b>${i === 0 && kind === 'boost' ? esc(you) : ['Sat 7 PM', 'Sun', 'Tue', 'Fri'][i]}</b></span>`).join('');
  const featured = `
    <div class="pm-featured${kind === 'featured' ? ' pm-you' : ''}">
      <div class="pm-fimg"><span class="pm-badge">★ ${ar ? 'مميّز' : 'FEATURED'}</span>
        <div><small>${ar ? 'السبت ٧ م' : 'Sat, Nov 14 · 7 PM'}</small><strong>${esc(kind === 'featured' ? you : ar ? 'فعالية أخرى' : 'Holiday Market')}</strong></div></div>
      <div class="pm-actions"><span class="pm-btn primary">${ar ? 'شاهد الفعالية' : 'See event'}</span><span class="pm-btn">${ar ? 'التذاكر' : 'Get tickets'}</span></div>
    </div>`;
  const card = (title, mine) => `<div class="pm-card${mine ? ' pm-you' : ''}"><div class="pm-cimg"></div><div class="pm-ctext"><small>${ar ? 'الجمعة ٧:٣٠ م' : 'Fri · 7:30 PM'}</small><strong>${esc(title)}</strong></div></div>`;
  return `
  <div class="pm" dir="${ar ? 'rtl' : 'ltr'}" aria-hidden="true"><div class="pm-screen">
    <div class="pm-head"><span class="pm-logo"></span><strong>${ar ? 'عندك خطط؟' : 'Got plans?<br>Get some.'}</strong><span class="pm-wx">☀ 58°</span></div>
    <div class="pm-kicker">${ar ? 'قريبًا جدًا' : 'HAPPENING SOON'}</div>
    <div class="pm-bubbles">${bubbles}</div>
    <div class="pm-kicker">${ar ? 'يومياتك في ديربورن' : 'YOUR DEARBORN FEED'}</div>
    ${kind === 'featured' ? `${card(ar ? 'أمسية موسيقية' : 'Symphony Night', false)}${featured}` : `${card(ar ? 'أمسية موسيقية' : 'Symphony Night', false)}${card(you, true)}`}
  </div></div>`;
}

function packageCards(lang) {
  const s = promoteStrings[lang];
  const tile = (kind) => {
    const k = s[kind];
    const codes = Object.keys(DEFAULT_PRICES).filter((c) => c.startsWith(kind));
    return `<div class="slot${kind === 'featured' ? ' featured' : ''}">
      <p class="pkg-tag">${esc(k.tag)}</p>
      <h3>${esc(k.name)}</h3>
      <p class="pkg-price">${esc(s.from)} <strong data-price="${codes[0]}">${money(DEFAULT_PRICES[codes[0]])}</strong></p>
      <ul class="checks">${k.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
      <p class="pkg-options">${codes.map((c) => `<span data-package-label="${c}">${esc(c.endsWith('14') ? (lang === 'ar' ? '14 يومًا' : '14 days') : lang === 'ar' ? '7 أيام' : '7 days')}</span> <strong data-price="${c}">${money(DEFAULT_PRICES[c])}</strong>`).join(' · ')}</p>
    </div>`;
  };
  return `<div class="slots">${tile('boost')}${tile('featured')}</div>`;
}

export function promotePage(lang, cfg, page = 'promote') {
  const s = promoteStrings[lang];
  const body = `
<div class="hero"><div class="wrap" style="grid-template-columns:1fr">
  <div>
    <h1>${esc(s.h1)}</h1>
    <p class="lead">${esc(s.lead)}</p>
    <p class="lead small">${esc(s.eventsOnly)}</p>
    <a class="btn" href="#promote">${esc(s.formTitle)}</a>
  </div>
</div></div>
<section><div class="wrap">${packageCards(lang)}</div></section>
<section><div class="wrap">
  <h2>${esc(s.whereTitle)}</h2>
  <div class="mocks">
    <figure>${placementMock('boost', lang)}<figcaption>${esc(s.whereBoost)}</figcaption></figure>
    <figure>${placementMock('featured', lang)}<figcaption>${esc(s.whereFeatured)}</figcaption></figure>
  </div>
</div></section>
<section><div class="wrap">
  <h2>${esc(s.howTitle)}</h2>
  <ol class="steps">${s.how.map(([t, d]) => `<li><strong>${esc(t)}</strong><span>${esc(d)}</span></li>`).join('')}</ol>
  <h2>${esc(s.whatTitle)}</h2>
  <p class="prose">${esc(s.whatText)}</p>
</div></section>
<section id="promote"><div class="wrap">
<form id="promote-form" class="submit-form" novalidate
  data-url="${esc(cfg.supabaseUrl)}" data-key="${esc(cfg.supabaseAnonKey)}" data-lang="${lang}"
  data-pay="${esc(s.pay)}" data-paying="${esc(s.paying)}" data-error="${esc(s.error)}" data-pick-event="${esc(s.pickEvent)}" data-pick-package="${esc(s.pickPackage)}"
  data-no-results="${esc(s.noResults)}" data-cancelled="${esc(s.cancelled)}">
  <h2>${esc(s.formTitle)}</h2>
  <fieldset>
    <legend>${esc(s.find)}</legend>
    <input id="p-search" type="search" autocomplete="off" placeholder="${esc(s.findPlaceholder)}" aria-label="${esc(s.find)}">
    <div class="event-results" role="listbox"></div>
    <input type="hidden" name="event_id">
    <p class="hint">${esc(s.notListed)} <a href="${href(lang, '/submit/')}#promote">${esc(s.submitLink)}</a></p>
  </fieldset>
  <fieldset>
    <legend>${esc(s.choose)}</legend>
    <div class="promo-options" data-with-free="0"></div>
    <label class="f featured-start" hidden><span>${esc(s.start)}</span><input name="starts_on" type="date"><small class="hint">${esc(s.startHint)}</small></label>
  </fieldset>
  <fieldset>
    <legend>${esc(s.you)}</legend>
    <label class="f"><span>${esc(s.name)}</span><input name="contact_name" required maxlength="80" autocomplete="name"></label>
    <label class="f"><span>${esc(s.email)}</span><input name="contact_email" type="email" required maxlength="254" autocomplete="email" dir="ltr"></label>
    <label class="f"><span>${esc(s.org)}</span><input name="organization" maxlength="140" autocomplete="organization"></label>
  </fieldset>
  <p class="hint">${esc(s.payNote)}</p>
  <p class="form-msg" role="status" aria-live="polite"></p>
  <button class="btn" type="submit">${esc(s.pay)}</button>
</form>
</div></section>
<section><div class="wrap">
  <h2>${esc(s.faqTitle)}</h2>
  <div class="faq">${s.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
</div></section>
<script src="/assets/promote.js?v=${cfg.buildId}" defer></script>`;
  return layout({ lang, page, title: s.title, description: s.description, body, cfg });
}

/** The "Promote it" step on the submit form: free listing (default), or a package from the database. */
export function promoteFieldset(lang) {
  const s = promoteStrings[lang];
  return `
  <fieldset id="promote">
    <legend>${esc(s.submit.legend)}</legend>
    <div class="promo-options" data-with-free="1"
      data-free="${esc(s.submit.none)}" data-free-desc="${esc(s.submit.noneDesc)}"
      data-boost-desc="${esc(s.submit.boostDesc)}" data-featured-desc="${esc(s.submit.featuredDesc)}"></div>
    <label class="f featured-start" hidden><span>${esc(s.start)}</span><input name="starts_on" type="date"><small class="hint">${esc(s.startHint)}</small></label>
    <p class="hint"><a href="${href(lang, '/promote/')}" target="_blank" rel="noopener">${esc(s.submit.more)}</a>. ${esc(s.submit.note)}</p>
  </fieldset>`;
}

export function promoteThanksPage(lang, cfg) {
  const s = promoteStrings[lang];
  const body = `
<article class="legal" style="text-align:center">
  <h1>${esc(s.thanksTitle)}</h1>
  <p class="lead">${esc(s.thanksText)}</p>
  <p>${esc(s.thanksSub)}</p>
  <p><a class="btn" href="${href(lang, '/')}">${esc(s.thanksCta)}</a></p>
</article>`;
  return layout({ lang, page: 'promote/thanks', title: s.thanksTitle, description: s.thanksText, body, cfg, noindex: true });
}

/** The organizer's private results page: exploredearborn.com/report/?t=<token>. */
export function reportPage(cfg) {
  const body = `
<article class="legal report" id="report" data-url="${esc(cfg.supabaseUrl)}" data-key="${esc(cfg.supabaseAnonKey)}">
  <p class="meta">Explore Dearborn · Promotion results</p>
  <h1 data-r="title">Loading…</h1>
  <p class="lead" data-r="sub"></p>
  <div class="report-event" data-r="event" hidden></div>
  <h2>Results so far</h2>
  <div class="report-stats" data-r="stats"></div>
  <h2>Day by day</h2>
  <div class="report-chart" data-r="chart"></div>
  <p class="hint">Views count each person once a day. Taps are opens of your event; ticket taps are taps on Get tickets. Saves and likes are what people did with your event during the promotion.</p>
  <p class="no-print"><button class="btn ghost" type="button" data-print>Save as PDF</button> <a class="btn ghost" href="/promote/my/">All my promotions</a></p>
</article>
<script src="/assets/report.js?v=${cfg.buildId}" defer></script>`;
  return layout({ lang: 'en', page: 'report', title: 'Promotion results | Explore Dearborn', description: 'Your promotion results.', body, cfg, noindex: true });
}

/** The organizer portal: sign in with an emailed code, then every promotion booked under that email. */
export function myPromotionsPage(cfg) {
  const body = `
<article class="legal report" id="my-promotions" data-url="${esc(cfg.supabaseUrl)}" data-key="${esc(cfg.supabaseAnonKey)}">
  <p class="meta">Explore Dearborn · For organizers</p>
  <h1>My promotions</h1>
  <p class="lead">See the status and results of every promotion booked with your email.</p>
  <form class="submit-form mp-step" data-step="email" novalidate>
    <label class="f" for="mp-email"><span>Your email</span><input id="mp-email" name="email" type="email" required maxlength="254" autocomplete="email" dir="ltr"></label>
    <p class="hint">Use the email you booked with. We’ll send you a 6-digit code.</p>
    <p class="form-msg" role="status" aria-live="polite"></p>
    <button class="btn" type="submit">Email me a code</button>
  </form>
  <form class="submit-form mp-step" data-step="code" hidden novalidate>
    <label class="f" for="mp-code"><span>6-digit code</span><input id="mp-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required dir="ltr"></label>
    <p class="hint" data-mp="sent"></p>
    <p class="form-msg" role="status" aria-live="polite"></p>
    <button class="btn" type="submit">Show my promotions</button>
    <button class="btn ghost" type="button" data-mp="back">Use a different email</button>
  </form>
  <div class="mp-step" data-step="list" hidden>
    <p class="hint" data-mp="who"></p>
    <div class="mp-list" data-mp="list"></div>
    <p><a class="btn ghost" href="/promote/">Promote another event</a> <button class="btn ghost" type="button" data-mp="out">Sign out</button></p>
  </div>
  <p class="hint">Questions about a promotion? <a href="/contact/?topic=promote">Contact us</a>. See the <a href="/promote/terms/">Promotion Terms</a>.</p>
</article>
<script src="/assets/my-promotions.js?v=${cfg.buildId}" defer></script>`;
  return layout({ lang: 'en', page: 'promote/my', title: 'My promotions | Explore Dearborn', description: 'Status and results of your Explore Dearborn promotions.', body, cfg, noindex: true });
}

/** The terms for buying a promotion. Draft for legal review; prices themselves live on /promote/. */
export function promoteTermsPage(cfg) {
  const mail = '<a href="mailto:admin@spectecle.com">admin@spectecle.com</a>';
  const body = `
<article class="legal">
<h1>Promotion Terms</h1>
<p class="meta">Effective October 29, 2026</p>
<p>These Promotion Terms apply when you buy or receive a Boost or Featured promotion (a “Promotion”) for an event in Explore Dearborn, a product developed by Spectecle LLC (“Spectecle,” “we,” “us”). They add to our <a href="/terms/">Terms of Use</a> and <a href="/privacy/">Privacy Policy</a>, which also apply. Where they differ about a Promotion, these Promotion Terms control.</p>

<h2>1. What a Promotion is</h2>
<p><strong>Boost</strong> places your event first in “Happening soon,” the row at the top of the Discover screen, and near the top of the Discover feed, for 7 or 14 days. <strong>Featured</strong> places your event in the large Featured card on Discover for 1 or 2 weeks, shared in turns with up to two other Featured events, and includes everything in Boost. Placements are limited (3 Featured and 6 Boost at a time). Current prices are shown on the <a href="/promote/">Promote</a> page; the price shown when you send your request is the price on your invoice.</p>

<h2>2. What can be promoted</h2>
<p>Events people can attend in or near Dearborn, Michigan: concerts, shows, festivals, markets, classes, fundraisers, sports, grand openings and similar. We do not sell general advertising for businesses, products or services. You must be at least 18 and authorized to promote the event.</p>

<h2>3. Review and approval</h2>
<p>Every Promotion is reviewed before it runs, usually within one business day. We may approve, decline or remove any Promotion at our discretion, including if the event or its content is inaccurate, unlawful, misleading, offensive, unsafe, or not a good fit for the app. Paying for a Promotion does not change how we present an event’s name, date, time or place, and does not let you edit them.</p>

<h2>4. Your content and responsibilities</h2>
<p>You are responsible for your event and for the information and images you provide. You confirm they are accurate, lawful and yours to use, and you grant us the license described in our Terms of Use to display them in the Product and in our marketing of the Product. Tell us promptly if your event changes or is cancelled.</p>

<h2>5. Labeling</h2>
<p>Featured placements are labeled “Featured.” A Promotion is a paid placement and is not a recommendation or endorsement by Spectecle.</p>

<h2>6. Payment</h2>
<p>You pay by invoice. Sending a request costs nothing. If we approve your Promotion, we email you an invoice for its price, payable by the methods the invoice lists. A Promotion runs only once its invoice is paid. If we decline your request, you pay nothing. An invoice that is not paid before the Promotion’s booked dates pass may be cancelled, and its spot released.</p>

<h2>7. Timing</h2>
<p>Boost starts on the day its invoice is paid and runs its full term from then. Featured runs from the start date you chose, beginning on that date or, if the invoice is paid later, on the day it is paid. A Promotion ends at the end of its term or when your event ends, whichever comes first. Promotions step aside automatically while an event is sold out or cancelled.</p>

<h2>8. Cancellations and refunds</h2>
<ul>
<li><strong>Declined by us:</strong> you pay nothing.</li>
<li><strong>Your event is cancelled:</strong> a full refund if the Promotion has not started, or a refund for the unused days if it has.</li>
<li><strong>You cancel before the Promotion starts:</strong> a full refund. Email us before the start date.</li>
<li><strong>You cancel after it starts:</strong> no refund, except as required by law.</li>
<li><strong>We remove a Promotion</strong> for reasons other than a breach of these terms: a refund for the unused days.</li>
</ul>
<p>Refunds go back to the payment method used for the invoice. Payment processing fees are not refundable where the law allows.</p>

<h2>9. Results</h2>
<p>You get a private results link and can see all your Promotions at <a href="/promote/my/">My promotions</a>. Views count each person once a day; taps are opens of your event; ticket taps are taps on its ticket button. Results are estimates from the app and may differ from other tools. <strong>We do not guarantee any number of views, taps, ticket sales or attendance.</strong> Results never identify individual people.</p>

<h2>10. Availability</h2>
<p>We try to keep the app running and your Promotion visible, but we do not guarantee it will be shown to any particular person, in any particular position, or without interruption. If the app is unavailable for a significant part of your Promotion because of a problem on our side, contact us and we will extend it or refund the affected days.</p>

<h2>11. Limits on our liability</h2>
<p>The disclaimers and limits of liability in our Terms of Use apply to Promotions. Our total liability for any Promotion will not exceed the amount you paid for it.</p>

<h2>12. Changes</h2>
<p>We may change these Promotion Terms or our prices by posting a new version. A Promotion you have already bought keeps the terms and price in effect when you bought it.</p>

<h2>13. Contact</h2>
<p>Spectecle LLC, ${mail}. For a specific Promotion, include the event name and the email you booked with.</p>
</article>`;
  return layout({ lang: 'en', page: 'promote/terms', title: 'Promotion Terms | Explore Dearborn', description: 'The terms for promoting an event in Explore Dearborn.', body, cfg });
}
