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
    <div class="pm-search"></div>
    <div class="pm-kicker">${ar ? 'قريبًا جدًا' : 'HAPPENING SOON'}</div>
    <div class="pm-bubbles">${bubbles}</div>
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
  <p class="no-print"><button class="btn ghost" type="button" onclick="print()">Save as PDF</button></p>
</article>
<script src="/assets/report.js?v=${cfg.buildId}" defer></script>`;
  return layout({ lang: 'en', page: 'report', title: 'Promotion results | Explore Dearborn', description: 'Your promotion results.', body, cfg, noindex: true });
}
