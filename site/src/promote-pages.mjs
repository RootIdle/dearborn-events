// Promotions on the website: /promote/ (what Spotlight is, where it shows, its prices by position, and the form),
// /promote/thanks/, the submit form's "Promote it" step, and the organizer's private results page (/report/).
import { layout } from './pages.mjs';
import { DEFAULT_PRICES, promoteStrings } from './promote-strings.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (cents) => `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;
const href = (lang, p) => (lang === 'ar' ? `/ar${p}` : p);

/**
 * A phone showing Discover with the Spotlight cards at the top of Trending, the paid card outlined: `position`
 * 1 to 5 (1 is the big card on screen; 2 peeks in from the side). Also used in the rate card.
 */
export function placementMock(position = 1, lang = 'en') {
  const ar = lang === 'ar';
  const you = ar ? 'فعاليتك' : 'Your event';
  const big = (title, mine) => `
      <div class="pm-featured${mine ? ' pm-you' : ''}">
        <div class="pm-fimg"><span class="pm-badge">${ar ? 'برعاية' : 'SPONSORED'}</span>
          <div><small>${ar ? 'السبت ٧ م' : 'Sat, Nov 14 · 7 PM'}</small><strong>${esc(title)}</strong></div></div>
      </div>`;
  const row = (n, title) => `<div class="pm-card"><div class="pm-cimg"></div><div class="pm-ctext"><small>#${n} ${ar ? 'الأكثر رواجًا' : 'TRENDING'}</small><strong>${esc(title)}</strong></div></div>`;
  const other = ar ? 'سوق العيد' : 'Holiday Market';
  const dots = Array.from({ length: 5 }, (_, i) => `<i class="${i === Math.max(0, position - 1) ? 'on' : ''}"></i>`).join('');
  return `
  <div class="pm" dir="${ar ? 'rtl' : 'ltr'}" aria-hidden="true"><div class="pm-screen">
    <div class="pm-head"><span class="pm-logo"></span><strong>Explore Dearborn</strong><span class="pm-wx">☀ 58°</span></div>
    <div class="pm-kicker">${ar ? 'الأكثر رواجًا في ديربورن' : 'TRENDING IN DEARBORN'}</div>
    <div class="pm-spot">${big(position === 1 ? you : other, position === 1)}<div class="pm-peek${position === 2 ? ' pm-you' : ''}"></div></div>
    <div class="pm-dots">${dots}</div>
    ${row(1, ar ? 'أمسية موسيقية' : 'Symphony Night')}
    ${row(2, ar ? 'ليلة أفلام' : 'Movie Night')}
    ${row(3, ar ? 'سوق المزارعين' : 'Farmers Market')}
  </div></div>`;
}

function packageCards(lang) {
  const s = promoteStrings[lang];
  const k = s.spot;
  const rows = s.positions.map(([name, note], i) => `<tr><th scope="row">${esc(name)}<small>${esc(note)}</small></th>
      <td><strong data-price="spot-${i + 1}-7">${money(DEFAULT_PRICES[`spot-${i + 1}-7`])}</strong></td>
      <td><strong data-price="spot-${i + 1}-14">${money(DEFAULT_PRICES[`spot-${i + 1}-14`])}</strong></td></tr>`).join('');
  return `<div class="slots spot-pkg">
    <div class="slot featured">
      <p class="pkg-tag">${esc(k.tag)}</p>
      <h3>${esc(k.name)}</h3>
      <ul class="checks">${k.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    </div>
    <div class="slot">
      <table class="spot-prices"><thead><tr><th scope="col">${esc(s.position)}</th><th scope="col">${esc(s.week1)}</th><th scope="col">${esc(s.week2)}</th></tr></thead><tbody>${rows}</tbody></table>
    </div>
  </div>`;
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
    <figure>${placementMock(1, lang)}<figcaption>${esc(s.whereSpot)}</figcaption></figure>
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
      data-spot-desc="${esc(s.submit.spotDesc)}"></div>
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
  const mail = `<a href="mailto:${cfg.contactEmail}">${cfg.contactEmail}</a>`;
  const body = `
<article class="legal">
<h1>Promotion Terms</h1>
<p class="meta">Effective November 24, 2026</p>
<p>These Promotion Terms apply when you buy or receive a Spotlight promotion (a “Promotion”) for an event in Explore Dearborn, a product of Explore Dearborn LLC (“we,” “us”). They add to our <a href="/terms/">Terms of Use</a> and <a href="/privacy/">Privacy Policy</a>, which also apply. Where they differ about a Promotion, these Promotion Terms control.</p>

<h2>1. What a Promotion is</h2>
<p><strong>Spotlight</strong> places your event in one of five large cards at the top of Trending on the Discover screen, which people swipe through sideways, for 1 or 2 weeks. You choose the position: the 1st card shows first, and each later card is one more swipe away. Each position holds one event at a time. Positions you have not bought may show other events; the Trending list below the cards is never paid. Current prices are shown on the <a href="/promote/">Promote</a> page; the price shown when you send your request is the price on your invoice.</p>

<h2>2. What can be promoted</h2>
<p>Events people can attend in or near Dearborn, Michigan: concerts, shows, festivals, markets, classes, fundraisers, sports, grand openings and similar. We do not sell general advertising for businesses, products or services. You must be at least 18 and authorized to promote the event.</p>

<h2>3. Review and approval</h2>
<p>Every Promotion is reviewed before it runs, usually within one business day. We may approve, decline or remove any Promotion at our discretion, including if the event or its content is inaccurate, unlawful, misleading, offensive, unsafe, or not a good fit for the app. Paying for a Promotion does not change how we present an event’s name, date, time or place, and does not let you edit them.</p>

<h2>4. Your content and responsibilities</h2>
<p>You are responsible for your event and for the information and images you provide. You confirm they are accurate, lawful and yours to use, and you grant us the license described in our Terms of Use to display them in the Product and in our marketing of the Product. Tell us promptly if your event changes or is cancelled.</p>

<h2>5. Labeling</h2>
<p>Spotlight placements are labeled “Sponsored.” A Promotion is a paid placement and is not a recommendation or endorsement by us.</p>

<h2>6. Payment</h2>
<p>You pay by invoice. Sending a request costs nothing. If we approve your Promotion, we email you an invoice for its price, payable by the methods the invoice lists. A Promotion runs only once its invoice is paid. If we decline your request, you pay nothing. An invoice that is not paid before the Promotion’s booked dates pass may be cancelled, and its spot released.</p>

<h2>7. Timing</h2>
<p>A Promotion runs from the start date you chose, beginning on that date or, if the invoice is paid later, on the day it is paid. A Promotion ends at the end of its term or when your event ends, whichever comes first. Promotions step aside automatically while an event is sold out or cancelled.</p>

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
<p>Explore Dearborn LLC, ${mail}. For a specific Promotion, include the event name and the email you booked with.</p>
</article>`;
  return layout({ lang: 'en', page: 'promote/terms', title: 'Promotion Terms | Explore Dearborn', description: 'The terms for promoting an event in Explore Dearborn.', body, cfg });
}
