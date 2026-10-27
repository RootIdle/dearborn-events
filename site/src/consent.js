// Cookie choice banner, shown at the bottom of every page until the visitor accepts or declines.
// The choice is kept for a year in the "ed_consent" cookie. Anything non-essential (analytics) must wait for
// window.EDConsent.onAccept(fn), which runs fn now if they already accepted or later if they accept.
// "Cookie settings" in the footer shows the banner again.
(function () {
  var NAME = 'ed_consent';
  var ar = document.documentElement.lang === 'ar';
  var T = ar
    ? { text: 'نستخدم ملفات تعريف الارتباط لفهم كيفية استخدام هذا الموقع. اقرأ ', link: 'سياسة الخصوصية', after: ' قبل أن تختار.', accept: 'قبول', decline: 'رفض', settings: 'إعدادات ملفات تعريف الارتباط', label: 'اختيار ملفات تعريف الارتباط' }
    : { text: 'We use cookies to understand how this site is used. Read the ', link: 'Privacy Policy', after: ' before you choose.', accept: 'Accept', decline: 'Decline', settings: 'Cookie settings', label: 'Cookie choice' };
  var waiting = [];

  function get() {
    var m = document.cookie.match(/(?:^|;\s*)ed_consent=(accepted|declined)/);
    return m ? m[1] : null;
  }
  function set(v) {
    document.cookie = NAME + '=' + v + '; max-age=31536000; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    if (v === 'accepted') waiting.splice(0).forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  window.EDConsent = {
    get: get,
    onAccept: function (fn) {
      if (get() === 'accepted') fn();
      else waiting.push(fn);
    },
  };

  // Dark brand teal so it stands out from the cream page.
  var css =
    '.cookie-bar{position:fixed;inset-inline:16px;bottom:16px;z-index:50;max-width:760px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;' +
    'padding:18px 22px;padding-bottom:calc(18px + env(safe-area-inset-bottom));background:var(--brand-teal,#0e4a5c);color:#fff;' +
    'border-radius:var(--radius-md,14px);box-shadow:0 14px 40px rgba(10,30,38,.35),0 0 0 1px rgba(255,255,255,.08);font-size:15px;line-height:1.5}' +
    '.cookie-bar p{flex:1 1 280px;margin:0;color:#fff}.cookie-bar a{color:#fff;font-weight:700;text-decoration:underline;text-underline-offset:2px}' +
    '.cookie-bar .actions{display:flex;gap:10px;flex:0 0 auto}' +
    '.cookie-bar .btn{padding:11px 22px;font-size:15px;min-width:110px}' +
    '.cookie-bar .btn.decline{background:transparent;color:#fff;border:2px solid rgba(255,255,255,.85)}' +
    '.cookie-bar .btn.decline:hover{background:rgba(255,255,255,.12)}' +
    '.cookie-bar .btn:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
    '@media (max-width:520px){.cookie-bar .actions{flex:1 1 100%}.cookie-bar .btn{flex:1}}';

  var bar;
  function show() {
    if (bar) return;
    if (!document.getElementById('cookie-css')) {
      var style = document.createElement('style');
      style.id = 'cookie-css';
      style.textContent = css;
      document.head.appendChild(style);
    }
    bar = document.createElement('div');
    bar.className = 'cookie-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', T.label);
    var p = document.createElement('p');
    var a = document.createElement('a');
    a.href = '/privacy/';
    a.textContent = T.link;
    p.appendChild(document.createTextNode(T.text));
    p.appendChild(a);
    p.appendChild(document.createTextNode(T.after));
    var actions = document.createElement('div');
    actions.className = 'actions';
    // Both choices are the same size and equally visible, so declining is as easy as accepting.
    [['declined', T.decline], ['accepted', T.accept]].forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (c[0] === 'declined' ? 'decline' : 'amber');
      b.textContent = c[1];
      b.addEventListener('click', function () {
        set(c[0]);
        bar.remove();
        bar = null;
      });
      actions.appendChild(b);
    });
    bar.appendChild(p);
    bar.appendChild(actions);
    document.body.appendChild(bar);
  }

  function init() {
    var nav = document.querySelector('.site-footer nav');
    if (nav) {
      var link = document.createElement('a');
      link.href = '#';
      link.textContent = T.settings;
      link.addEventListener('click', function (e) {
        e.preventDefault();
        show();
      });
      nav.appendChild(link);
    }
    if (!get()) show();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
