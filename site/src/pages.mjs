import { promoteFieldset } from './promote-pages.mjs';
import { promoteStrings } from './promote-strings.mjs';
import { strings } from './strings.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICONS = {
  phone: '<path d="M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm0 2v16h8V4H8Zm3 13h2v1.5h-2V17Z"/>',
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
  const hasAlt = ['home', 'advertise', 'promote', 'submit', 'contact'].includes(page);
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
${cfg.appStoreUrl && cfg.appStoreId ? `<meta name="apple-itunes-app" content="app-id=${cfg.appStoreId}">` : ''}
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
      <a href="${href('/contact/')}">${esc(s.nav.contact)}</a>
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
      <a href="${href('/contact/')}">${esc(s.footer.contact)}</a>
    </nav>
    <a class="logo" href="${href('/')}"><img src="/assets/brand/explore-dearborn-horizontal.svg" alt="${esc(cfg.name)}" width="200" height="32"></a>
    <span>© ${new Date().getFullYear()} ${esc(cfg.legalName)} · ${esc(s.footer.madeBy)} <a href="${esc(cfg.operatorUrl)}">Spectecle</a></span>
    ${s.legalNote ? `<p class="fine">${esc(s.legalNote)}</p>` : ''}
  </div>
</footer>
<script src="/assets/consent.js?v=${cfg.buildId}" defer></script>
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
    <span class="pill">${esc(cfg.appStoreUrl ? h.eyebrowLive : h.eyebrow)}</span>
    <h1>${esc(h.h1)}</h1>
    <p class="lead">${esc(h.lead)}</p>
    ${cfg.appStoreUrl ? `<div class="get-app">
      <a class="store-badge" href="${esc(cfg.appStoreUrl)}"><img src="/assets/app-store-badge.svg" alt="${esc(h.storeAlt)}" width="162" height="54"></a>
      ${cfg.appStoreQr ? `<div class="store-qr"><img src="/assets/app-store-qr.svg" alt="${esc(h.qrAlt)}" width="92" height="92"><span>${esc(h.qrHint)}</span></div>` : ''}
    </div>` : `<form class="waitlist" method="post" action="/waitlist.php">
      <label for="email">${esc(h.waitlistLabel)}</label>
      <div class="row">
        <input id="email" name="email" type="email" required autocomplete="email" placeholder="${esc(h.waitlistPlaceholder)}">
        <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        <input type="hidden" name="lang" value="${lang}">
        <button class="btn" type="submit">${esc(h.waitlistButton)}</button>
      </div>
      <p class="notice ok" data-show="joined" hidden>${esc(h.waitlistThanks)}</p>
      <p class="notice err" data-show="error" hidden>${esc(h.waitlistError)}</p>
    </form>`}
    <p class="android-soon">${icon('phone')}<span><b>${esc(h.androidTitle)}</b> ${esc(h.androidText)}</span></p>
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
<script src="/assets/home.js?v=${cfg.buildId}" defer></script>`;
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
  // Spectecle's company-wide policy (Oct 27, 2026). Its date and contact are its own, not the site config's.
  const mail = '<a href="mailto:admin@spectecle.com">admin@spectecle.com</a>';
  const body = `
<article class="legal">
<h1>Privacy Policy</h1>
<p class="meta">Effective November 15, 2026</p>

<p>This Privacy Policy explains how Spectecle LLC (“Spectecle,” “we,” “us,” each meaning Spectecle LLC only and never any individual) collects, uses and shares information through spectecle.com, The Loop client portal, and Spectecle apps, software and online services, including Explore Dearborn (together, the “Services”). It does not cover websites we build or host for clients. Each client is responsible for its own website’s privacy practices.</p>

<h2>1. Information we collect</h2>
<table>
<tr><th>Category</th><th>Examples</th><th>Source</th></tr>
<tr><td><strong>Contact information</strong></td><td>Name, business name, email, phone</td><td>You, through forms, email or sign-up</td></tr>
<tr><td><strong>Account information</strong></td><td>Login email, password (stored encrypted), preferences, saved items</td><td>You</td></tr>
<tr><td><strong>Client and billing records</strong></td><td>Contracts, invoices, project files, support requests</td><td>You; payments are processed by third-party processors, and we do not store full card numbers</td></tr>
<tr><td><strong>Usage and device data</strong></td><td>Pages viewed, features used, app version, device type, operating system, IP address, crash logs</td><td>Automatically, through cookies, SDKs and server logs</td></tr>
<tr><td><strong>Approximate location</strong></td><td>City-level location derived from IP address; precise location only if you allow it in your device settings</td><td>Automatically or with your permission</td></tr>
<tr><td><strong>App profile and activity</strong></td><td>The username and profile photo you choose (shown on events you’re going to, unless you turn that off), events you like, save or mark Going, hearts you send to people going, and people you block or report. Others only ever see how many hearts someone got, never who sent them</td><td>You, in the app; we use your activity to suggest events you may like, inside the app only, and never share it for advertising</td></tr>
<tr><td><strong>Circle and Dearborn Pulse</strong></td><td>People in your circle (up to 25, added by request or invite link), your plans, votes and quick replies, and the tips you post to Dearborn Pulse with the votes on them. Tips are public but never show who posted them; your circle sees your username, photo, plans and the events you mark Going or save (unless you hide that). We do not collect or store your location for tips: a tip is attached to an event, not to where you are. Tips are deleted automatically within a day after they expire</td><td>You, in the app</td></tr>
<tr><td><strong>Organizer account information</strong></td><td>Full name, email, phone number, organization and website, plus the events, photos and links you submit</td><td>Organizers who create an account to submit events; we use it to review submissions and contact you about them, and we do not show your phone or email in the app</td></tr>
<tr><td><strong>Business listing data</strong></td><td>Business name, address, hours, images and descriptions submitted for featured listings</td><td>Businesses that submit them</td></tr>
<tr><td><strong>Public event information</strong></td><td>Event names, dates, locations and descriptions</td><td>Public calendars and websites</td></tr>
</table>

<h2>2. How we use information</h2>
<p>We use information to provide, operate and improve the Services; create and manage accounts; respond to requests; send service messages; send marketing emails you can opt out of at any time; measure performance; prevent fraud and abuse; enforce our terms; and comply with law.</p>

<h2>3. How we share information</h2>
<p>We share information only with: service providers that host, analyze, process payments, or send messages for us, under obligations to protect it; app stores and platforms as needed to deliver the app; authorities or other parties when required by law or to protect rights, safety and property; and a successor in a merger, acquisition or sale of assets. <strong>We do not sell your personal information</strong>, and we do not share it for cross-context behavioral advertising.</p>

<h2>4. Cookies and analytics</h2>
<p>We use cookies and similar tools to keep the Services working and to understand usage, including analytics services such as Google Analytics. You can control cookies in your browser settings and limit ad tracking in your device settings.</p>

<h2>5. Retention</h2>
<p>We keep information only as long as needed for the purposes above, to meet legal, tax and accounting obligations, and to resolve disputes. Client records are generally kept for seven (7) years after the relationship ends.</p>

<h2>6. Security</h2>
<p>We use reasonable administrative, technical and physical safeguards. No system is completely secure, and we cannot guarantee the security of information.</p>

<h2>7. Children</h2>
<p>The Services are not directed to children under 13, and we do not knowingly collect their personal information. If you believe a child has provided us information, contact us and we will delete it.</p>

<h2>8. Your choices and rights</h2>
<p>You may request access to, correction of or deletion of your personal information, and you may close your account at any time, by contacting us at ${mail}. If the law of your state gives you additional privacy rights, we will honor requests as that law requires. We will verify your identity before acting on a request.</p>

<h2>9. Changes</h2>
<p>We may update this Privacy Policy by posting a new version with a new effective date. Material changes will be highlighted on the Services or sent by email.</p>

<h2>10. Contact</h2>
<p>Spectecle LLC, ${mail}.</p>
</article>`;
  return layout({ lang: 'en', page: 'privacy', title: `Privacy Policy | ${cfg.name}`, description: 'How Spectecle LLC collects, uses and shares information through Explore Dearborn and its other services.', body, cfg });
}

export function termsPage(cfg) {
  // Spectecle's Explore Dearborn Terms (Oct 27, 2026). Its date and contact are its own, not the site config's.
  // The app records which version each account accepted (App.termsVersion); bump both when this text changes.
  const mail = '<a href="mailto:admin@spectecle.com">admin@spectecle.com</a>';
  const body = `
<article class="legal">
<h1>Explore Dearborn Terms of Use</h1>
<p class="meta">Effective November 15, 2026</p>

<p>These Terms of Use (“Terms”) are a binding agreement between you and Spectecle LLC, a Michigan limited liability company (“Spectecle,” “we,” “us,” each meaning Spectecle LLC only and never any individual), and govern your use of Explore Dearborn, a product developed by Spectecle LLC, and any related app, website, software or online service we provide (the “Product”). By creating an account, checking the box, downloading or using the Product, you agree to these Terms and our <a href="/privacy/">Privacy Policy</a>. <strong>These Terms include a binding arbitration agreement and class action waiver in Section 13 that affect your legal rights.</strong></p>

<h2>1. Eligibility and accounts</h2>
<p>You must be at least 13 years old to use the Product, and at least 18 (or the age of majority where you live) to make purchases or submit business listings. You are responsible for your account, its security and everything done through it. Give us accurate information and keep it current.</p>

<h2>2. License</h2>
<p>We grant you a limited, personal, revocable, non-exclusive, non-transferable license to use the Product for its intended purpose, subject to these Terms. We and our licensors keep all other rights.</p>

<h2>3. Event, listing and local information</h2>
<p>3.1 The Product displays events, business listings and local information collected from public sources, organizers, businesses and users. <strong>We do not verify this information and do not guarantee that it is accurate, complete or current.</strong> Events can be changed, canceled or moved. Always confirm details with the organizer, venue or official source before relying on them.</p>
<p>3.2 <strong>Explore Dearborn is an independent product developed by Spectecle LLC. It is not affiliated with, endorsed by or operated by the City of Dearborn or any government agency</strong>, unless we state otherwise in writing.</p>
<p>3.3 We do not organize, host, sell tickets to or supervise any event or business listed in the Product. Your attendance at any event and your dealings with any business are solely between you and that party, at your own risk.</p>
<p>3.4 Some listings are paid placements and are labeled “Featured” or “Sponsored.” A featured listing is not a recommendation or endorsement.</p>

<h2>4. Your content</h2>
<p>If you submit reviews, photos, events, comments or other content, you keep ownership and grant us a worldwide, non-exclusive, royalty-free, sublicensable license to host, display, reproduce, modify for formatting and distribute it in connection with the Product. You confirm you have the right to submit it and that it is lawful and accurate. We may remove any content at any time for any reason.</p>

<h2>5. Acceptable use</h2>
<p>We have zero tolerance for objectionable content or abusive users. In the app you can report a person’s username or photo, or block them, from any Going list, and report or block from any Dearborn Pulse tip, plan or person in your circle. Tips are checked before they post: tips with curse words, slurs, insults, accusations about people, phone numbers, license plates or @names are refused. Three reports hide a tip, plan or person’s tips until we review it. We review reports within 24 hours and remove content or ban accounts that break these Terms.</p>
<p>Dearborn Pulse tips are about places and events, not people. Do not name, photograph or describe private people, and do not post anything you know to be false. Tips are shared “as is” by other users; we do not check them and are not responsible for them.</p>
<p>You will not: break the law; post false, defamatory, hateful, harassing, sexual or infringing content; impersonate anyone; scrape, copy or resell the Product or its data; reverse engineer it except as law allows; interfere with its security or operation; use bots or automated access; or use it to send spam.</p>

<h2>6. Purchases and subscriptions</h2>
<p>Purchases made through the Apple App Store or Google Play are processed and billed by that store under its terms, including its refund policy. Subscriptions renew automatically until you cancel in your store account settings. Purchases made directly with us are non-refundable except as required by law.</p>

<h2>7. Changes and availability</h2>
<p>We may change, suspend or discontinue all or part of the Product at any time. We may suspend or terminate your access if you violate these Terms or if needed to protect the Product or others.</p>

<h2>8. Third-party services</h2>
<p>The Product may link to or rely on third-party maps, calendars, ticketing, payment and other services. We are not responsible for them.</p>

<h2>9. Disclaimer of warranties</h2>
<p>THE PRODUCT AND ALL INFORMATION IN IT ARE PROVIDED “AS IS” AND “AS AVAILABLE.” TO THE MAXIMUM EXTENT PERMITTED BY LAW, WE DISCLAIM ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, ACCURACY, NON-INFRINGEMENT AND UNINTERRUPTED OR ERROR-FREE OPERATION.</p>

<h2>10. Limitation of liability</h2>
<p>TO THE MAXIMUM EXTENT PERMITTED BY LAW, SPECTECLE WILL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, OR FOR LOST PROFITS, DATA OR GOODWILL, OR FOR ANY HARM ARISING FROM ANY EVENT, VENUE, BUSINESS OR THIRD PARTY SHOWN IN THE PRODUCT. OUR TOTAL LIABILITY FOR ALL CLAIMS RELATING TO THE PRODUCT WILL NOT EXCEED THE GREATER OF FIFTY DOLLARS ($50) OR THE AMOUNT YOU PAID US FOR THE PRODUCT IN THE TWELVE (12) MONTHS BEFORE THE CLAIM. Some jurisdictions do not allow certain limits, so some of these may not apply to you.</p>

<h2>11. No personal liability</h2>
<p>You agree that the Product is provided solely by Spectecle LLC, and that you will bring any claim only against Spectecle LLC and not against any of its members, managers, employees or contractors individually, to the maximum extent permitted by law.</p>

<h2>12. Indemnity</h2>
<p>You will indemnify and hold harmless Spectecle and its members, managers, employees and contractors from claims, losses and costs, including attorney fees, arising from your content, your use of the Product or your violation of these Terms or the law.</p>

<h2>13. Arbitration and class action waiver</h2>
<p>13.1 Before filing any claim, you agree to email ${mail} a description of the dispute and give us thirty (30) days to resolve it informally.</p>
<p>13.2 Any unresolved dispute will be decided by binding individual arbitration administered by the American Arbitration Association under its Consumer Arbitration Rules. Arbitration fees will be allocated as those rules provide. The arbitration may be held by video or in Wayne County, Michigan, or in the county where you live if you prefer.</p>
<p>13.3 Either party may instead bring an individual claim in small claims court. Either party may seek an injunction in court to stop infringement or misuse of intellectual property.</p>
<p>13.4 <strong>YOU AND SPECTECLE WAIVE THE RIGHT TO A JURY TRIAL AND TO PARTICIPATE IN ANY CLASS, COLLECTIVE OR REPRESENTATIVE ACTION.</strong></p>
<p>13.5 <strong>Opt-out.</strong> You may opt out of this Section 13 by emailing ${mail} within thirty (30) days of first accepting these Terms, with your name and a statement that you opt out of arbitration. If you opt out, Section 14 applies to all disputes.</p>
<p>13.6 Any claim must be filed within one (1) year after it arises, unless applicable law requires a longer period.</p>

<h2>14. Governing law and venue</h2>
<p>These Terms are governed by Michigan law. Any matter not subject to arbitration will be heard exclusively in the state or federal courts located in Wayne County, Michigan.</p>

<h2>15. Apple and Google app store terms</h2>
<p>If you downloaded the Product from the Apple App Store: (a) these Terms are between you and Spectecle only, not Apple, and Spectecle, not Apple, is solely responsible for the Product and its content; (b) Apple has no obligation to provide maintenance or support; (c) if the Product fails to conform to any applicable warranty, you may notify Apple, and Apple will refund the purchase price, if any, and Apple has no other warranty obligation; (d) Spectecle, not Apple, is responsible for addressing any product liability, legal compliance or consumer protection claims relating to the Product; (e) Spectecle, not Apple, is responsible for investigating and resolving any claim that the Product infringes third-party intellectual property; (f) you represent that you are not located in a country subject to a U.S. government embargo or listed on any U.S. government restricted-party list; (g) you must comply with applicable third-party terms when using the Product; and (h) Apple and its subsidiaries are third-party beneficiaries of these Terms and may enforce them against you. Similar terms apply to Google Play, whose terms also govern your download.</p>

<h2>16. General</h2>
<p>If any provision is unenforceable, the rest remains in effect. Our failure to enforce a provision is not a waiver. You may not assign these Terms; we may. These Terms, with our Privacy Policy, are the entire agreement about the Product. We may update these Terms by posting a new version; continued use after the effective date is acceptance, and material changes will be notified in the Product or by email.</p>

<h2>17. Contact</h2>
<p>Spectecle LLC, ${mail}.</p>
</article>`;
  return layout({ lang: 'en', page: 'terms', title: `Terms of Use | ${cfg.name}`, description: `The terms for using ${cfg.name}, a product developed by Spectecle LLC.`, body, cfg });
}

export function contactPage(lang, cfg) {
  const c = strings[lang].contact;
  const href = (p) => (lang === 'ar' ? `/ar${p}` : p);
  const field = (id, label, input) => `<label class="f" for="${id}"><span>${esc(label)}</span>${input}</label>`;
  const topics = Object.entries(c.topics).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  const body = `
<div class="hero"><div class="wrap" style="grid-template-columns:1fr">
  <div>
    <h1>${esc(c.h1)}</h1>
    <p class="lead">${esc(c.lead)}</p>
  </div>
</div></div>
<section><div class="wrap">
<form id="contact-form" class="submit-form" novalidate
  data-url="${esc(cfg.supabaseUrl)}" data-key="${esc(cfg.supabaseAnonKey)}" data-lang="${lang}"
  data-sending="${esc(c.sending)}" data-send="${esc(c.send)}" data-thanks="${esc(c.thanks)}" data-error="${esc(c.error)}">
  <fieldset>
    <div class="row2">
      ${field('c-name', c.name, '<input id="c-name" name="name" required minlength="2" maxlength="80" autocomplete="name">')}
      ${field('c-email', c.email, '<input id="c-email" name="email" type="email" required maxlength="254" autocomplete="email" dir="ltr">')}
    </div>
    ${field('c-topic', c.topic, `<select id="c-topic" name="topic">${topics}</select>`)}
    ${field('c-message', c.message, '<textarea id="c-message" name="message" required minlength="10" maxlength="4000" rows="7"></textarea>')}
    <p class="hint">${esc(c.messageHint)} ${esc(c.submitLink)} <a href="${href('/submit/')}">${esc(c.submitLinkText)}</a>.</p>
    <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
  </fieldset>
  <p class="form-msg" role="status" aria-live="polite"></p>
  <button class="btn" type="submit">${esc(c.send)}</button>
</form>
</div></section>
<script src="/assets/contact.js?v=${cfg.buildId}" defer></script>`;
  return layout({ lang, page: 'contact', title: c.title, description: c.description, body, cfg });
}

export function submitPage(lang, cfg) {
  const f = strings[lang].submit;
  const field = (id, label, input, cls = 'f') => `<label class="${cls}" for="${id}"><span>${esc(label)}</span>${input}</label>`;
  // submit.js reads its words from here, in the page's language.
  const words = JSON.stringify(f).replace(/</g, '\\u003c');
  const body = `
<div class="hero"><div class="wrap" style="grid-template-columns:1fr">
  <div>
    <h1>${esc(f.h1)}</h1>
    <p class="lead">${esc(f.lead)}</p>
  </div>
</div></div>
<section><div class="wrap">
<div id="organizer" data-url="${esc(cfg.supabaseUrl)}" data-key="${esc(cfg.supabaseAnonKey)}" data-lang="${lang}">
  <script type="application/json" id="organizer-words">${words}</script>

  <form class="submit-form org-step" data-step="email" novalidate hidden>
    <fieldset>
      <legend>${esc(f.signIn)}</legend>
      ${field('o-email', f.email, '<input id="o-email" name="email" type="email" required maxlength="254" autocomplete="email" dir="ltr">')}
      <p class="hint">${esc(f.emailHint)}</p>
    </fieldset>
    <p class="form-msg" role="status" aria-live="polite"></p>
    <button class="btn" type="submit">${esc(f.sendCode)}</button>
  </form>

  <form class="submit-form org-step" data-step="code" novalidate hidden>
    <fieldset>
      <p class="hint" data-o="sent"></p>
      ${field('o-code', f.code, '<input id="o-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required dir="ltr">')}
    </fieldset>
    <p class="form-msg" role="status" aria-live="polite"></p>
    <div class="row-btns">
      <button class="btn" type="submit">${esc(f.verify)}</button>
      <button class="btn ghost" type="button" data-o="back">${esc(f.otherEmail)}</button>
    </div>
  </form>

  <form class="submit-form org-step" data-step="profile" novalidate hidden>
    <fieldset>
      <legend>${esc(f.about)}</legend>
      <p class="hint">${esc(f.aboutLead)}</p>
      <div class="row2">
        ${field('o-name', f.name, '<input id="o-name" name="full_name" required minlength="2" maxlength="80" autocomplete="name">')}
        ${field('o-phone', f.phone, '<input id="o-phone" name="phone" type="tel" required maxlength="20" autocomplete="tel" dir="ltr">')}
      </div>
      ${field('o-org', f.org, '<input id="o-org" name="organization" maxlength="140" autocomplete="organization">')}
      ${field('o-site', f.website, '<input id="o-site" name="website" type="url" maxlength="500" placeholder="https://" dir="ltr">')}
      <label class="check" data-o="agree"><input type="checkbox" name="agree"> <span>${esc(f.agree)} <a href="/terms/" target="_blank">${esc(f.terms)}</a> ${esc(f.and)} <a href="/privacy/" target="_blank">${esc(f.privacy)}</a>.</span></label>
    </fieldset>
    <p class="form-msg" role="status" aria-live="polite"></p>
    <div class="row-btns">
      <button class="btn" type="submit">${esc(f.saveDetails)}</button>
      <button class="btn ghost" type="button" data-o="profile-cancel" hidden>${esc(f.cancel)}</button>
    </div>
  </form>

  <div class="org-step org-home" data-step="home" hidden>
    <p class="faint"><span data-o="who"></span> <button class="link" type="button" data-o="edit">${esc(f.editDetails)}</button> · <button class="link" type="button" data-o="out">${esc(f.signOut)}</button></p>
    <p class="form-msg ok" role="status" aria-live="polite" data-o="done"></p>
    <button class="btn" type="button" data-o="new">${esc(f.newEvent)}</button>
    <h2>${esc(f.yourEvents)}</h2>
    <div class="mp-list" data-o="list"></div>
  </div>

  <form id="submit-event" class="submit-form org-step" data-step="event" novalidate hidden
    data-url="${esc(cfg.supabaseUrl)}" data-key="${esc(cfg.supabaseAnonKey)}" data-lang="${lang}" data-send="${esc(f.send)}"
    data-pay-label="${esc(promoteStrings[lang].submit.sendPay)}" data-paying="${esc(promoteStrings[lang].paying)}" data-pay-failed="${esc(promoteStrings[lang].submit.payFailed)}" data-pay-later="${esc(promoteStrings[lang].submit.payLater)}">
    <fieldset>
      <legend>${esc(f.event)}</legend>
      ${field('e-title', f.eventTitle, '<input id="e-title" name="title" required minlength="3" maxlength="140">')}
      <div class="row2">
        ${field('e-cat', f.category, '<select id="e-cat" name="category_id" required></select>')}
        ${field('e-host', f.host, '<input id="e-host" name="organization" maxlength="140">')}
      </div>
      ${field('e-desc', f.details, '<textarea id="e-desc" name="description" required minlength="80" maxlength="4000" rows="7"></textarea>')}
      <p class="hint">${esc(f.detailsHint)}</p>
    </fieldset>
    <fieldset>
      <legend>${esc(f.when)}</legend>
      <div class="org-dates" data-o="dates"></div>
      <template data-o="date-row">
        <div class="org-date">
          <div class="row3">
            <label class="f"><span>${esc(f.date)}</span><input type="date" data-k="date" required></label>
            <label class="f"><span>${esc(f.start)}</span><input type="time" data-k="start" required></label>
            <label class="f"><span>${esc(f.end)}</span><input type="time" data-k="end"></label>
          </div>
          <div class="row-btns">
            <label class="check"><input type="checkbox" data-k="all_day"> ${esc(f.allDay)}</label>
            <button class="link" type="button" data-k="remove">${esc(f.removeDate)}</button>
          </div>
        </div>
      </template>
      <button class="btn ghost" type="button" data-o="add-date">${esc(f.addDate)}</button>
      <p class="hint">${esc(f.datesHint)}</p>
    </fieldset>
    <fieldset>
      <legend>${esc(f.where)}</legend>
      ${field('e-venue', f.venue, '<input id="e-venue" name="venue_name" required minlength="2" maxlength="140">')}
      ${field('e-address', f.address, '<input id="e-address" name="address" required minlength="5" maxlength="200" autocomplete="street-address">')}
    </fieldset>
    <fieldset>
      <legend>${esc(f.price)}</legend>
      <div class="row-btns">
        <label class="check"><input type="radio" name="is_free" value="1"> ${esc(f.free)}</label>
        <label class="check"><input type="radio" name="is_free" value="0" checked> ${esc(f.paid)}</label>
      </div>
      ${field('e-price', f.priceText, '<input id="e-price" name="price_text" maxlength="60">')}
      ${field('e-ticket', f.ticketLink, '<input id="e-ticket" name="ticket_url" type="url" maxlength="500" placeholder="https://" dir="ltr">')}
      ${field('e-url', f.eventLink, '<input id="e-url" name="url" type="url" maxlength="500" placeholder="https://" dir="ltr">')}
    </fieldset>
    <fieldset>
      <legend>${esc(f.proof)}</legend>
      ${field('e-proof', f.proofLink, '<input id="e-proof" name="proof_url" type="url" required maxlength="500" placeholder="https://" dir="ltr">')}
      <p class="hint">${esc(f.proofHint)}</p>
    </fieldset>
    <fieldset>
      <legend>${esc(f.photos)}</legend>
      ${field('e-photo', f.mainPhoto, '<input id="e-photo" name="photo" type="file" required accept="image/jpeg,image/png,image/webp">')}
      ${field('e-more', f.morePhotos, '<input id="e-more" name="more" type="file" multiple accept="image/jpeg,image/png,image/webp">')}
      <div class="org-thumbs" data-o="thumbs"></div>
      <p class="hint">${esc(f.photosHint)}</p>
    </fieldset>
    ${promoteFieldset(lang)}
    <label class="check"><input type="checkbox" name="confirm" required> <span>${esc(f.confirm)}</span></label>
    <p class="hint">${esc(f.note)}</p>
    <p class="form-msg" role="status" aria-live="polite"></p>
    <div class="row-btns">
      <button class="btn" type="submit">${esc(f.send)}</button>
      <button class="btn ghost" type="button" data-o="event-cancel">${esc(f.cancel)}</button>
    </div>
  </form>
</div>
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
<p>Go to <strong>Profile → Delete account</strong>. This permanently removes your account, profile, saved events and RSVPs, your circle, plans, votes and Pulse tips. You can also email us and we’ll do it for you. See our <a href="/privacy/">Privacy Policy</a> for details.</p>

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
