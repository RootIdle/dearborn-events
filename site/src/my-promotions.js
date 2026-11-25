// The organizer portal (exploredearborn.com/promote/my/): sign in with a 6-digit code sent to the email the
// promotion was booked with, then list those promotions (my_promotions()) with a link to each results report.
(function () {
  var root = document.getElementById('my-promotions');
  if (!root) return;
  var d = root.dataset;
  var KEY = 'ed-organizer-session';
  var email = '';
  var $ = function (sel) { return root.querySelector(sel); };
  var step = function (name) {
    root.querySelectorAll('.mp-step').forEach(function (el) { el.hidden = el.dataset.step !== name; });
  };
  var say = function (form, text, ok) {
    var m = form.querySelector('.form-msg');
    m.textContent = text;
    m.className = 'form-msg ' + (ok ? 'ok' : 'err');
  };

  function api(path, body, token) {
    return fetch(d.url + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: d.key, Authorization: 'Bearer ' + (token || d.key) },
      body: JSON.stringify(body || {}),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (!r.ok) throw new Error(b.msg || b.message || b.error_description || 'Something went wrong. Please try again.');
        return b;
      });
    });
  }

  function save(s) { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function load() { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function clear() { try { sessionStorage.removeItem(KEY); } catch (e) {} }

  var KIND = { featured: 'Featured', boost: 'Boost', spot: 'Spotlight' };
  /** What the organizer needs to know, in their words. */
  function statusOf(p) {
    var today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
    if (p.status === 'pending') return ['In review', 'We usually review within one business day, then email you an invoice.'];
    if (p.status === 'rejected') return ['Not approved', 'Nothing is owed.'];
    if (p.status === 'cancelled') return [p.payment_status === 'refunded' ? 'Refunded' : 'Cancelled', ''];
    if (p.status === 'expired') return ['Expired', 'It wasn’t reviewed in time, so nothing is owed.'];
    // Approved but not yet paid: waiting on the invoice (live only once it's paid).
    if (p.status === 'approved' && ['invoiced', 'unpaid'].indexOf(p.payment_status) >= 0) return ['Invoice sent', 'It starts once the invoice is paid. Check your email for it.'];
    if (p.status === 'approved' && p.starts_on > today) return ['Scheduled', 'Starts ' + day(p.starts_on) + '.'];
    if (p.status === 'approved' && p.ends_on >= today) return ['Live now', 'Running through ' + day(p.ends_on) + '.'];
    return ['Finished', 'Ran ' + day(p.starts_on) + ' – ' + day(p.ends_on) + '.'];
  }
  var day = function (s) { return s ? new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }) : ''; };
  var money = function (c) { return c ? '$' + (c / 100).toFixed(c % 100 ? 2 : 0) : 'Free'; };

  function show(rows) {
    var list = $('[data-mp="list"]');
    list.innerHTML = '';
    if (!rows.length) {
      var none = document.createElement('p');
      none.className = 'card-empty';
      none.textContent = 'No promotions booked with ' + email + ' yet. Booked with a different email? Sign out and use that one.';
      list.appendChild(none);
    }
    rows.forEach(function (p) {
      var s = statusOf(p);
      var card = document.createElement('div');
      card.className = 'report-event';
      card.innerHTML = (p.event_image ? '<img alt="" data-f="img">' : '') +
        '<div><p class="eyebrow" data-f="kind"></p><h3 data-f="title"></h3><p><span class="pill" data-f="status"></span></p><p data-f="detail"></p><p class="faint" data-f="price"></p></div>';
      var f = function (k) { return card.querySelector('[data-f="' + k + '"]'); };
      if (p.event_image) f('img').src = p.event_image;
      f('kind').textContent = KIND[p.kind] || p.kind;
      f('title').textContent = p.event_title || 'Your event';
      f('status').textContent = s[0];
      f('detail').textContent = s[1];
      f('price').textContent = money(p.price_cents) + (p.starts_on ? ' · ' + day(p.starts_on) + ' – ' + day(p.ends_on) : '');
      if (p.status === 'approved') {
        var a = document.createElement('a');
        a.className = 'btn';
        a.href = '/report/?t=' + encodeURIComponent(p.report_token);
        a.textContent = 'See results';
        card.lastChild.appendChild(a);
      }
      list.appendChild(card);
    });
    $('[data-mp="who"]').textContent = 'Signed in as ' + email + '.';
    step('list');
  }

  function fetchList(session) {
    email = session.email;
    return api('/rest/v1/rpc/my_promotions', {}, session.token).then(show).catch(function () {
      // Expired session: start over.
      clear();
      step('email');
    });
  }

  var emailForm = root.querySelector('[data-step="email"]');
  var codeForm = root.querySelector('[data-step="code"]');

  emailForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!emailForm.checkValidity()) return emailForm.reportValidity();
    email = emailForm.email.value.trim().toLowerCase();
    var btn = emailForm.querySelector('button');
    btn.disabled = true;
    say(emailForm, '', true);
    api('/auth/v1/otp', { email: email, create_user: true })
      .then(function () {
        $('[data-mp="sent"]').textContent = 'We sent a code to ' + email + '. It usually arrives within a minute; check spam if not.';
        step('code');
        codeForm.code.focus();
      })
      .catch(function (err) { say(emailForm, err.message, false); })
      .then(function () { btn.disabled = false; });
  });

  codeForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var code = codeForm.code.value.replace(/\D/g, '');
    if (code.length !== 6) return say(codeForm, 'Enter the 6-digit code from the email.', false);
    var btn = codeForm.querySelector('button[type=submit]');
    btn.disabled = true;
    say(codeForm, '', true);
    api('/auth/v1/verify', { type: 'email', email: email, token: code })
      .then(function (s) {
        var session = { token: s.access_token, email: email, until: Date.now() + (s.expires_in || 3600) * 1000 };
        save(session);
        return fetchList(session);
      })
      .catch(function () { say(codeForm, 'That code didn’t work. Check it, or go back and send a new one.', false); })
      .then(function () { btn.disabled = false; });
  });

  $('[data-mp="back"]').addEventListener('click', function () { step('email'); });
  $('[data-mp="out"]').addEventListener('click', function () { clear(); email = ''; emailForm.reset(); codeForm.reset(); step('email'); });

  var saved = load();
  if (saved && saved.until > Date.now() + 60000) fetchList(saved);
})();
