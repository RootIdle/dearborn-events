import { promoteFieldset } from './promote-pages.mjs';
import { promoteStrings } from './promote-strings.mjs';
import { strings } from './strings.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICONS = {
  calendar: '<path d="M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V2Zm12 8H5v9h14v-9Z"/>',
  bell: '<path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z"/>',
  heart: '<path d="M12 21s-7.5-4.6-10-9.3C.4 8.6 2.2 4.5 6 4.1c2.2-.2 3.6 1 4.5 2.2h3C14.4 5.1 15.8 3.9 18 4.1c3.8.4 5.6 4.5 4 7.6C19.5 16.4 12 21 12 21Z"/>',
  globe: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 6h-3a15.7 15.7 0 0 0-1.3-3.9A8 8 0 0 1 18.9 8ZM12 4c.8 1.1 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.9 1.9-4ZM4.3 14a8.2 8.2 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4H4.3Zm.8 2h3a15.7 15.7 0 0 0 1.3 3.9A8 8 0 0 1 5.1 16Zm3-8h-3a8 8 0 0 1 4.3-3.9C8.9 5.3 8.4 6.6 8.1 8ZM12 20c-.8-1.1-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.9-1.9 4Zm2.3-6H9.7a14.6 14.6 0 0 1 0-4h4.6a14.6 14.6 0 0 1 0 4Zm.3 5.9c.6-1.2 1-2.5 1.3-3.9h3a8 8 0 0 1-4.3 3.9Zm1.7-5.9a16.5 16.5 0 0 0 0-4h3.4a8.2 8.2 0 0 1 0 4h-3.4Z"/>',
  music: '<path d="M9 18.5A3.5 3.5 0 1 1 7 15.3V5l12-2v12.5a3.5 3.5 0 1 1-2-3.2V7.4l-8 1.3v9.8Z"/>',
  sparkles: '<path d="M10 2c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7Zm8 11c.3 2.3 1.2 3.2 3.5 3.5-2.3.3-3.2 1.2-3.5 3.5-.3-2.3-1.2-3.2-3.5-3.5 2.3-.3 3.2-1.2 3.5-3.5Z"/>',
  palette: '<path d="M12 2C6.5 2 2 6 2 11c0 3.9 3.1 7 7 7h1.5a1.5 1.5 0 0 1 1.1 2.5A1.5 1.5 0 0 0 12.7 23C18 22.6 22 18.3 22 13c0-6-4.5-11-10-11Zm-5.5 10a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"/>',
  family: '<path d="M8 4a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Zm8 1a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM4 22v-7l-1-1v-3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3l-1 1v7H4Zm10 0v-5l-1-1v-3a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v3l-1 1v5h-4Z"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/** Path of the same page in the other language. */
function altPath(lang, page) {
  const base = page === 'home' ? '/' : `/${page}/`;
  return lang === 'en' ? `/ar${base}` : base;
}

export function layout({ lang = 'en', page, title, description, body, cfg, canonical, ogImage, noindex = false }) {
  const s = strings[lang];
  const href = (p) => (lang === 'ar' ? `/ar${p}` : p);
  const hasAlt = ['home', 'advertise', 'promote', 'submit'].includes(page);
  const url = cfg.url + (canonical ?? (page === 'home' ? href('/') : href(`/${page}/`)));
  return `<!doctype html>
<html lang="${lang}" dir="${s.dir}" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#0e4a5c">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`}
${hasAlt ? `<link rel="alternate" hreflang="en" href="${cfg.url}${altPath('ar', page)}"><link rel="alternate" hreflang="ar" href="${cfg.url}${altPath('en', page)}">` : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(cfg.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(ogImage ?? cfg.url + '/og-image-1200x630.png')}">
<meta name="twitter:card" content="summary_large_image">
${cfg.appleTeamId && cfg.appStoreId ? `<meta name="apple-itunes-app" content="app-id=${cfg.appStoreId}">` : ''}
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600${lang === 'ar' ? '&family=IBM+Plex+Sans+Arabic:wght@400;500;600' : ''}&display=swap">
<link rel="stylesheet" href="/assets/tokens.css?v=${cfg.buildId}">
<link rel="stylesheet" href="/assets/styles.css?v=${cfg.buildId}">
</head>
<body>
<header class="site-header">
  <div class="wrap">
    <a class="logo" href="${href('/')}"><img src="/assets/brand/explore-dearborn-horizontal.svg" alt="${esc(cfg.name)}" width="250" height="40"></a>
    <nav class="nav">
      <a href="${href('/promote/')}">${esc(s.nav.advertise)}</a>
      <a href="mailto:${cfg.contactEmail}">${esc(s.nav.contact)}</a>
      ${hasAlt ? `<a class="lang" href="${altPath(lang, page)}" hreflang="${lang === 'en' ? 'ar' : 'en'}">${esc(s.otherLang)}</a>` : ''}
    </nav>
  </div>
</header>
<main>
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <nav>
      <a href="/privacy/">${esc(s.footer.privacy)}</a>
      <a href="/terms/">${esc(s.footer.terms)}</a>
      <a href="${href('/submit/')}">${esc(s.footer.submit)}</a>
      <a href="/support/">${esc(s.footer.support)}</a>
      <a href="${href('/promote/')}">${esc(s.footer.advertise)}</a>
      <a href="mailto:${cfg.contactEmail}">${esc(s.footer.contact)}</a>
    </nav>
    <a class="logo" href="${href('/')}"><img src="/assets/brand/explore-dearborn-horizontal.svg" alt="${esc(cfg.name)}" width="200" height="32"></a>
    <span>© ${new Date().getFullYear()} ${esc(cfg.legalName)}</span>
    <p class="fine">${esc(s.footer.disclaimer)}${s.legalNote ? ' ' + esc(s.legalNote) : ''}</p>
  </div>
</footer>
</body>
</html>
`;
}

function phoneMockup(lang) {
  const ar = lang === 'ar';
  const t = ar
    ? { loc: 'ديربورن، ميشيغان', title: '<span dir="ltr">Explore Dearborn</span>', h: 'يحدث اليوم', f: 'مميز اليوم · إعلان', c1: ['السبت · 7:00 م', 'حفل أوركسترا ديربورن', '24 مشارك'], c2: ['الأحد · طوال اليوم', 'مهرجان الأشجار', '12 مهتم'], month: 'أكتوبر' }
    : { loc: 'DEARBORN, MI', title: 'Explore<br>Dearborn', h: 'Happening today', f: 'FEATURED TODAY · SPONSORED', c1: ['Sat · 7:00 PM', 'Dearborn Symphony Concert', '24 going'], c2: ['Sun · All day', 'Festival of Trees', '12 interested'], month: 'OCT' };
  const card = ([when, name, meta], g, ic, day) => `
      <div class="s-card"><div class="s-art ${g}">${icon(ic)}<span class="s-badge"><b>${t.month}</b><i>${day}</i></span></div>
      <div class="s-body"><div class="s-when">${when}</div><div class="s-name">${name}</div><div class="s-meta">${meta}</div></div></div>`;
  return `
  <div class="phone" aria-hidden="true"><div class="screen">
    <div class="s-loc">${t.loc}</div>
    <div class="s-title">${t.title}</div>
    <div class="s-search"></div>
    <div class="s-cats"><span class="s-cat c1">${icon('music')}</span><span class="s-cat c2">${icon('sparkles')}</span><span class="s-cat c3">${icon('palette')}</span><span class="s-cat c4">${icon('family')}</span><span class="s-cat c5">${icon('heart')}</span></div>
    <div class="s-h">${t.h}</div>
    <div class="s-cards">${card(t.c1, 'c1', 'music', '24')}${card(t.c2, 'c2', 'sparkles', '25')}</div>
    <div class="s-featured"><small>${t.f}</small><strong>Sample Café</strong></div>
  </div></div>`;
}

export function homePage(lang, cfg) {
  const s = strings[lang];
  const h = s.home;
  const advertise = lang === 'ar' ? '/ar/promote/' : '/promote/';
  const body = `
<div class="hero"><div class="wrap">
  <div>
    <span class="pill">${esc(h.eyebrow)}</span>
    <h1>${esc(h.h1)}</h1>
    <p class="lead">${esc(h.lead)}</p>
    <form class="waitlist" method="post" action="/waitlist.php">
      <label for="email">${esc(h.waitlistLabel)}</label>
      <div class="row">
        <input id="email" name="email" type="email" required autocomplete="email" placeholder="${esc(h.waitlistPlaceholder)}">
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        <input type="hidden" name="lang" value="${lang}">
        <button class="btn" type="submit">${esc(h.waitlistButton)}</button>
      </div>
      <p class="notice ok" data-show="joined" hidden>${esc(h.waitlistThanks)}</p>
      <p class="notice err" data-show="error" hidden>${esc(h.waitlistError)}</p>
    </form>
  </div>
  ${phoneMockup(lang)}
</div></div>

<section><div class="wrap">
  <h2>${esc(h.featuresTitle)}</h2>
  <div class="grid">
    ${h.features.map(([ic, title, text]) => `<div class="card"><div class="icon">${icon(ic)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`).join('')}
  </div>
</div></section>

<section><div class="wrap">
  <div class="band">
    <div><h2>${esc(h.businessTitle)}</h2><p>${esc(h.businessText)}</p></div>
    <a class="btn amber" href="${advertise}">${esc(h.businessCta)}</a>
  </div>
</div></section>
<script>
  // Show the waitlist result passed back by waitlist.php (?joined=1 / ?error=1).
  for (const el of document.querySelectorAll('[data-show]')) if (new URLSearchParams(location.search).has(el.dataset.show)) el.hidden = false;
</script>`;
  return layout({ lang, page: 'home', title: h.title, description: h.description, body, cfg });
}

export function advertisePage(lang, cfg) {
  const a = strings[lang].advertise;
  const body = `
<div class="hero"><div class="wrap" style="grid-template-columns:1fr">
  <div>
    <h1>${esc(a.h1)}</h1>
    <p class="lead">${esc(a.lead)}</p>
    <a class="btn" href="mailto:${cfg.contactEmail}?subject=${encodeURIComponent(a.ctaSubject)}">${esc(a.cta)}</a>
  </div>
</div></div>
<section><div class="wrap">
  <h2>${esc(a.slotsTitle)}</h2>
  <div class="slots">${a.slots.map(([t, d], i) => `<div class="slot${i === 0 ? ' featured' : ''}"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div>
</div></section>
<section><div class="wrap">
  <h2>${esc(a.includesTitle)}</h2>
  <ul class="checks">${a.includes.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
</div></section>
<section><div class="wrap">
  <div class="band">
    <div><h2>${esc(a.foundingTitle)}</h2><p>${esc(a.foundingText)}</p></div>
    <a class="btn amber" href="mailto:${cfg.contactEmail}?subject=${encodeURIComponent(a.ctaSubject)}">${esc(a.cta)}</a>
  </div>
</div></section>`;
  return layout({ lang, page: 'advertise', title: a.title, description: a.description, body, cfg });
}

export function privacyPage(cfg) {
  const n = esc(cfg.name);
  const co = esc(cfg.legalName);
  const mail = `<a href="mailto:${cfg.contactEmail}">${cfg.contactEmail}</a>`;
  const body = `
<article class="legal">
<h1>Privacy Policy</h1>
<p class="meta">Effective ${esc(cfg.effectiveDate)}</p>

<p>${n} (“we”, “us”) is an events app for ${esc(cfg.city)}, operated by ${co}. This policy explains what information we collect through the ${n} app and website, how we use it, and the choices you have. We collect as little as we can: you can browse every event without an account.</p>

<h2>Information we collect</h2>
<table>
<tr><th>What</th><th>When</th><th>Why</th></tr>
<tr><td><strong>Email address</strong></td><td>If you sign in with email, or with Apple or Google (Apple may give us a private relay address)</td><td>To sign you in and contact you about your account</td></tr>
<tr><td><strong>First and last name</strong> and, if Google provides one, a <strong>profile photo</strong></td><td>When you create an account (the name step is optional)</td><td>To show you as “First L.” on events you mark as Going, only if you leave “Show me on events I’m going to” on. Your full name and email are never shown to other users</td></tr>
<tr><td><strong>When you last used the app</strong></td><td>When you open the app while signed in</td><td>To understand how many people use Explore Dearborn and keep the service running well</td></tr>
<tr><td><strong>Saved events and RSVPs</strong> (Interested / Going)</td><td>When you tap Save or “I’m going”</td><td>To keep your list in sync across devices and to show event counts (counts never identify you)</td></tr>
<tr><td><strong>Likes</strong></td><td>When you tap the heart on an event</td><td>To show how many people like an event (counts never identify you) and to help rank what’s trending</td></tr>
<tr><td><strong>Anonymous device ID</strong></td><td>When you like an event without an account, or when a featured-business card is shown or tapped</td><td>To remember your likes without an account, to count views and taps for that business’s report, and to count how many devices use the app each day. It is a random ID created by the app, not linked to your name or email</td></tr>
<tr><td><strong>Push notification token</strong> and your notification choices</td><td>Only if you turn on notifications</td><td>To send only what you chose: changes to events you liked, saved or are going to, day-before reminders, and new-event roundups. Turn them off anytime in the app or in your phone’s settings</td></tr>
<tr><td><strong>Event submissions</strong>: your name, email, organization, the event details and any flyer you upload</td><td>When you submit an event through our form</td><td>To review the event and contact you about it. Only the event details are published (if approved); your name and email are not</td></tr>
<tr><td><strong>Waitlist email</strong></td><td>If you join the waitlist on our website</td><td>To email you once when the app launches</td></tr>
</table>
<p>Your <strong>language preference</strong> is stored only on your device. If you use “Add to calendar”, the app asks for permission to <strong>add</strong> that event to your calendar; we cannot read your calendar. The weather shown in the app comes from the U.S. National Weather Service; the app asks it for Dearborn’s forecast and sends nothing about you.</p>

<h2>What we don’t collect</h2>
<ul>
<li>Your location, contacts, photos or other files</li>
<li>Advertising identifiers, and we don’t track you across other apps or websites</li>
<li>Third-party analytics or advertising SDKs</li>
</ul>
<p>We do not sell or rent your personal information, and we don’t share it for advertising.</p>

<h2>How we share information</h2>
<p>We use service providers to run ${n}. They process data only on our behalf:</p>
<ul>
<li><strong>Supabase</strong>: hosts our database and sign-in</li>
<li><strong>Our email provider</strong>: delivers sign-in codes</li>
<li><strong>Apple and Google</strong>: if you choose to sign in with them</li>
<li><strong>SiteGround</strong>: hosts this website</li>
<li><strong>Anthropic</strong>: we use Claude to read public event listings (for example, public Instagram posts by local businesses) and to translate event details into Arabic. This involves public event information, not your personal data</li>
</ul>
<p>If you mark an event as Going and keep attendance visible, other users can see your first name, last initial and profile photo on that event. Featured businesses receive totals only (views, unique viewers, taps), never who you are.</p>
<p>We may disclose information if required by law or to protect the safety of our users.</p>

<h2>Keeping and deleting your information</h2>
<p>We keep your account information until you delete your account. You can delete it at any time in the app under <strong>Profile → Delete account</strong>; this permanently removes your account, profile and saved events. You can also email us at ${mail}. Waitlist emails are deleted after we send the launch announcement, or sooner on request. Event submissions are kept while we review them and for up to 12 months after, then deleted; email us to remove one sooner. Daily usage counts are kept as totals.</p>

<h2>Your choices</h2>
<ul>
<li>Use the app without an account</li>
<li>Edit your name or hide yourself from attendee lists in <strong>Profile → Edit profile</strong></li>
<li>Turn notifications off in your phone’s settings</li>
<li>Ask us for a copy of your information, or to correct or delete it, at ${mail}</li>
</ul>
<p>Depending on where you live (for example, California), you may have additional rights; contact us and we will honor them.</p>

<h2>Children</h2>
<p>${n} is not directed to children under 13, and we do not knowingly collect personal information from them. If you believe a child has given us information, contact us and we will delete it.</p>

<h2>Security</h2>
<p>Data is encrypted in transit, and access to our database is restricted so each person can only read and change their own account data. No system is perfectly secure, but we work to protect your information.</p>

<h2>Changes</h2>
<p>If we change this policy, we will update the date above and, for significant changes, tell you in the app.</p>

<h2>Contact</h2>
<p>${co} · <a href="${esc(cfg.operatorUrl)}">${esc(cfg.operatorUrl.replace(/^https?:\/\//, ''))}</a><br>${mail}</p>
</article>`;
  return layout({ lang: 'en', page: 'privacy', title: `Privacy Policy | ${cfg.name}`, description: `How ${cfg.name} collects and uses information.`, body, cfg });
}

export function termsPage(cfg) {
  const n = esc(cfg.name);
  const co = esc(cfg.legalName);
  const mail = `<a href="mailto:${cfg.contactEmail}">${cfg.contactEmail}</a>`;
  const body = `
<article class="legal">
<h1>Terms of Use</h1>
<p class="meta">Effective ${esc(cfg.effectiveDate)}</p>

<p>These terms apply to the ${n} app and website, operated by ${co}. By using ${n}, you agree to them.</p>

<h2>What ${n} is</h2>
<p>${n} lists events, city notices and local businesses in and around ${esc(cfg.city)}. Event information comes from public sources such as the City of Dearborn’s public calendar and public posts by local organizations. <strong>${n} is independent and is not affiliated with or endorsed by the City of Dearborn.</strong></p>

<h2>Event information</h2>
<p>We work to keep listings accurate, but events change. Dates, times, locations, prices and availability are provided “as is” and may be incomplete or out of date. Always confirm details with the organizer, especially for city deadlines, elections and closures. We are not responsible for events run by others.</p>

<h2>Your account</h2>
<ul>
<li>You must be at least 13 to create an account.</li>
<li>Give us accurate information and keep your sign-in secure. You are responsible for activity on your account.</li>
<li>Your name as you enter it is shown to others as first name and last initial on events you mark as Going, unless you turn that off.</li>
<li>You can delete your account at any time in the app.</li>
</ul>

<h2>Acceptable use</h2>
<p>Don’t misuse ${n}. For example, don’t impersonate others or use offensive names, interfere with or overload the service, scrape or copy it in bulk, or use it to break the law. We may suspend accounts that do.</p>

<h2>Sponsored content</h2>
<p>Featured businesses pay to appear and are always labeled as sponsored. A placement is not an endorsement by us. Businesses are responsible for their own offers and claims.</p>

<h2>Links and third parties</h2>
<p>${n} links to other websites, maps, calendars and services. We don’t control them and aren’t responsible for their content or practices.</p>

<h2>Our content</h2>
<p>The ${n} name, design and software belong to ${co}. Event details belong to their respective organizers and are shown for informational purposes.</p>

<h2>Disclaimers</h2>
<p>${n} is provided “as is” and “as available”, without warranties of any kind, to the fullest extent permitted by law.</p>

<h2>Limitation of liability</h2>
<p>To the fullest extent permitted by law, ${co} will not be liable for indirect, incidental, special or consequential damages, or for any loss arising from your use of ${n} or reliance on event information. Our total liability for any claim is limited to $50 or the amount you paid us in the past 12 months, whichever is greater.</p>

<h2>Changes and termination</h2>
<p>We may update these terms; if changes are significant, we will tell you in the app. You can stop using ${n} at any time. We may stop offering it or suspend access for violations of these terms.</p>

<h2>Governing law</h2>
<p>These terms are governed by the laws of the State of Michigan, and disputes will be handled in the courts of Wayne County, Michigan.</p>

<h2>Contact</h2>
<p>${co} · <a href="${esc(cfg.operatorUrl)}">${esc(cfg.operatorUrl.replace(/^https?:\/\//, ''))}</a><br>${mail}</p>
</article>`;
  return layout({ lang: 'en', page: 'terms', title: `Terms of Use | ${cfg.name}`, description: `The terms for using ${cfg.name}.`, body, cfg });
}

/** Event submissions: posted straight to Supabase (submit_event, validated and rate-limited there). */
export function submitPage(lang, cfg) {
  const f = strings[lang].submit;
  const field = (id, label, input) => `<label class="f" for="${id}"><span>${esc(label)}</span>${input}</label>`;
  const body = `
<div class="hero"><div class="wrap" style="grid-template-columns:1fr">
  <div>
    <h1>${esc(f.h1)}</h1>
    <p class="lead">${esc(f.lead)}</p>
  </div>
</div></div>
<section><div class="wrap">
<form id="submit-event" class="submit-form" novalidate
  data-url="${esc(cfg.supabaseUrl)}" data-key="${esc(cfg.supabaseAnonKey)}"
  data-sending="${esc(f.sending)}" data-send="${esc(f.send)}" data-thanks="${esc(f.thanks)}" data-error="${esc(f.error)}" data-choose="${esc(f.chooseCategory)}" data-lang="${lang}"
  data-pay-label="${esc(promoteStrings[lang].submit.sendPay)}" data-paying="${esc(promoteStrings[lang].paying)}" data-pay-failed="${esc(promoteStrings[lang].submit.payFailed)}" data-pay-later="${esc(promoteStrings[lang].submit.payLater)}">
  <fieldset>
    <legend>${esc(f.you)}</legend>
    ${field('s-name', f.name, '<input id="s-name" name="submitter_name" required maxlength="80" autocomplete="name">')}
    ${field('s-email', f.email, '<input id="s-email" name="submitter_email" type="email" required maxlength="254" autocomplete="email" dir="ltr">')}
    ${field('s-org', f.org, '<input id="s-org" name="organization" maxlength="140" autocomplete="organization">')}
  </fieldset>
  <fieldset>
    <legend>${esc(f.event)}</legend>
    ${field('s-title', f.eventTitle, '<input id="s-title" name="title" required minlength="3" maxlength="140">')}
    <div class="row3">
      ${field('s-date', f.date, '<input id="s-date" name="date" type="date" required>')}
      ${field('s-start', f.start, '<input id="s-start" name="start" type="time">')}
      ${field('s-end', f.end, '<input id="s-end" name="end" type="time">')}
    </div>
    <label class="check"><input type="checkbox" name="all_day" id="s-allday"> ${esc(f.allDay)}</label>
    ${field('s-venue', f.venue, '<input id="s-venue" name="venue_name" required maxlength="140">')}
    ${field('s-address', f.address, '<input id="s-address" name="address" maxlength="200" autocomplete="street-address">')}
    <div class="row2">
      ${field('s-cat', f.category, '<select id="s-cat" name="category_id"></select>')}
      ${field('s-price', f.price, '<input id="s-price" name="price_text" maxlength="60">')}
    </div>
    ${field('s-url', f.link, '<input id="s-url" name="url" type="url" maxlength="500" placeholder="https://" dir="ltr">')}
    ${field('s-desc', f.details, '<textarea id="s-desc" name="description" maxlength="4000" rows="5"></textarea>')}
    ${field('s-flyer', f.flyer, '<input id="s-flyer" name="flyer" type="file" accept="image/jpeg,image/png,image/webp">')}
    <p class="hint">${esc(f.flyerHint)}</p>
    <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
  </fieldset>
  ${promoteFieldset(lang)}
  <p class="hint">${esc(f.note)}</p>
  <p class="form-msg" role="status" aria-live="polite"></p>
  <button class="btn" type="submit">${esc(f.send)}</button>
</form>
</div></section>
<script src="/assets/promote.js?v=${cfg.buildId}" defer></script>
<script src="/assets/submit.js?v=${cfg.buildId}" defer></script>`;
  return layout({ lang, page: 'submit', title: f.title, description: f.description, body, cfg });
}

export function supportPage(cfg) {
  const n = esc(cfg.name);
  const mail = `<a href="mailto:${cfg.contactEmail}">${cfg.contactEmail}</a>`;
  const body = `
<article class="legal">
<h1>Support</h1>
<p>Questions, a wrong event, or something not working? Email us at ${mail} and we’ll get back to you, usually within a day or two.</p>

<h2>Do I need an account?</h2>
<p>No. You can browse every event and city alert without one. An account lets you save events, mark yourself as Interested or Going, and keep your list on all your devices.</p>

<h2>I didn’t get my sign-in code</h2>
<p>Codes come from ${esc(cfg.contactEmail)} and usually arrive within a minute. Check your spam or promotions folder, make sure the email address is spelled right, then tap “Resend code” in the app.</p>

<h2>An event is wrong or missing</h2>
<p>Most events come from the City of Dearborn’s public calendar and public posts by local organizations. Details change, so please confirm with the organizer. If something is wrong in ${n}, email us the event name and we’ll fix it.</p>

<h2>How do I hide my name on events?</h2>
<p>Go to <strong>Profile → Edit profile</strong> and turn off “Show me on events I’m going to”.</p>

<h2>Switching to Arabic</h2>
<p>Go to <strong>Profile → Language</strong> and choose العربية. The whole app switches to Arabic with a right-to-left layout.</p>

<h2>Deleting your account</h2>
<p>Go to <strong>Profile → Delete account</strong>. This permanently removes your account, profile, saved events and RSVPs. You can also email us and we’ll do it for you. See our <a href="/privacy/">Privacy Policy</a> for details.</p>

<h2>Featuring your business</h2>
<p>See <a href="/advertise/">For businesses</a>.</p>
</article>`;
  return layout({ lang: 'en', page: 'support', title: `Support | ${cfg.name}`, description: `Help with ${cfg.name}: sign-in, events, your account and contacting us.`, body, cfg });
}

export function notFoundPage(cfg) {
  const s = strings.en.notFound;
  const body = `<article class="legal" style="text-align:center"><h1>${esc(s.title)}</h1><p>${esc(s.text)}</p><p><a class="btn" href="/">${esc(s.home)}</a></p></article>`;
  return layout({ lang: 'en', page: '404', title: `${s.title} | ${cfg.name}`, description: s.text, body, cfg, noindex: true });
}
