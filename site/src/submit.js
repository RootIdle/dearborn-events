// The organizer area (exploredearborn.com/submit/). Organizers sign in with a 6-digit email code, add their name
// and phone once (save_submitter_profile), then submit events: photos go to their own folder of the private
// "submissions" bucket, and submit_organizer_event() validates everything (proof link included) and stores it
// as pending for admin review. "Your events" lists what they've sent and where it stands (my_submissions).
(function () {
  var root = document.getElementById('organizer');
  if (!root) return;
  var d = root.dataset;
  var W = JSON.parse(document.getElementById('organizer-words').textContent);
  var KEY = 'ed-organizer-account';
  var via = /[?&]via=app\b/.test(location.search) ? 'app' : 'web';
  var session = null;
  var profile = null;
  var email = '';

  var o = function (name) { return root.querySelector('[data-o="' + name + '"]'); };
  var stepEl = function (name) { return root.querySelector('.org-step[data-step="' + name + '"]'); };
  var emailForm = stepEl('email');
  var codeForm = stepEl('code');
  var profileForm = stepEl('profile');
  var form = stepEl('event');
  var fill = function (text, vars) { return text.replace(/\{(\w+)\}/g, function (_, k) { return vars[k]; }); };

  function step(name) {
    root.querySelectorAll('.org-step').forEach(function (el) { el.hidden = el.dataset.step !== name; });
    var top = root.getBoundingClientRect().top;
    if (top < 0) root.scrollIntoView({ block: 'start' });
  }
  function say(el, text, ok) {
    var m = el.querySelector('.form-msg');
    m.textContent = text;
    m.className = 'form-msg ' + (ok ? 'ok' : 'err');
  }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(session)); } catch (e) {} }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function clear() { session = null; profile = null; try { localStorage.removeItem(KEY); } catch (e) {} }

  /** One request to Supabase. JSON in and out, or a file (Blob) as the body. */
  function http(method, path, body, token, extra) {
    var isFile = typeof Blob !== 'undefined' && body instanceof Blob;
    var headers = Object.assign({ apikey: d.key, Authorization: 'Bearer ' + (token || d.key) }, isFile ? {} : { 'Content-Type': 'application/json' }, extra || {});
    return fetch(d.url + path, { method: method, headers: headers, body: body == null ? undefined : isFile ? body : JSON.stringify(body) }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) {
          var err = new Error((j && (j.message || j.msg || j.error_description)) || W.error);
          err.status = r.status;
          throw err;
        }
        return j;
      });
    });
  }

  function remember(s) {
    session = { token: s.access_token, refresh: s.refresh_token, uid: s.user && s.user.id, email: (s.user && s.user.email) || email, until: Date.now() + (s.expires_in || 3600) * 1000 };
    save();
  }
  function expired() { var e = new Error(W.expired); e.expired = true; return e; }
  /** A current access token, renewed with the refresh token when it's about to run out. */
  function token() {
    if (!session || !session.refresh) return Promise.reject(expired());
    if (session.until > Date.now() + 120000) return Promise.resolve(session.token);
    return http('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh })
      .then(function (s) { remember(s); return session.token; })
      .catch(function () { throw expired(); });
  }
  function api(method, path, body, extra) {
    return token().then(function (t) { return http(method, path, body, t, extra); });
  }
  /** Signed out (or the session ran out): back to the email step. Returns true when that's what happened. */
  function signedOut(err) {
    if (!err || !(err.expired || err.status === 401)) return false;
    clear();
    step('email');
    say(emailForm, W.expired, false);
    return true;
  }

  // ------------------------------------------------------------------ sign in
  emailForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!emailForm.reportValidity()) return;
    email = emailForm.email.value.trim().toLowerCase();
    var btn = emailForm.querySelector('button');
    btn.disabled = true;
    say(emailForm, '', true);
    http('POST', '/auth/v1/otp', { email: email, create_user: true })
      .then(function () {
        o('sent').textContent = fill(W.sentTo, { email: email });
        codeForm.reset();
        step('code');
        codeForm.code.focus();
      })
      .catch(function (err) { say(emailForm, err.message, false); })
      .then(function () { btn.disabled = false; });
  });

  codeForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var code = codeForm.code.value.replace(/\D/g, '');
    if (code.length !== 6) return say(codeForm, W.codeLength, false);
    var btn = codeForm.querySelector('button[type=submit]');
    btn.disabled = true;
    say(codeForm, '', true);
    http('POST', '/auth/v1/verify', { type: 'email', email: email, token: code })
      .then(function (s) { remember(s); return signedIn(); })
      .catch(function () { say(codeForm, W.badCode, false); })
      .then(function () { btn.disabled = false; });
  });
  o('back').addEventListener('click', function () { say(emailForm, '', true); step('email'); });

  /** After sign-in: account details first if we don't have them, then the organizer's home. */
  function signedIn() {
    return api('GET', '/rest/v1/submitter_profiles?select=full_name,phone,organization,website&user_id=eq.' + session.uid).then(function (rows) {
      profile = rows && rows[0] ? rows[0] : null;
      if (profile) return showHome();
      showProfile();
    });
  }

  // ------------------------------------------------------------------ account details
  function showProfile() {
    profileForm.reset();
    say(profileForm, '', true);
    ['full_name', 'phone', 'organization', 'website'].forEach(function (k) { profileForm.elements[k].value = (profile && profile[k]) || ''; });
    o('agree').hidden = !!profile;
    o('profile-cancel').hidden = !profile;
    step('profile');
  }
  profileForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!profileForm.reportValidity()) return;
    var v = function (k) { return profileForm.elements[k].value.trim(); };
    var p = { full_name: v('full_name'), phone: v('phone'), organization: v('organization'), website: v('website'), agree: profileForm.elements.agree.checked };
    var btn = profileForm.querySelector('button[type=submit]');
    btn.disabled = true;
    say(profileForm, '', true);
    api('POST', '/rest/v1/rpc/save_submitter_profile', { p: p })
      .then(function () {
        profile = { full_name: p.full_name, phone: p.phone, organization: p.organization, website: p.website };
        return showHome();
      })
      .catch(function (err) { if (!signedOut(err)) say(profileForm, err.message, false); })
      .then(function () { btn.disabled = false; });
  });
  o('profile-cancel').addEventListener('click', function () { showHome(); });
  o('edit').addEventListener('click', showProfile);
  o('out').addEventListener('click', function () {
    clear();
    emailForm.reset();
    say(emailForm, '', true);
    step('email');
  });

  // ------------------------------------------------------------------ your events
  var LOCALE = d.lang === 'ar' ? 'ar' : 'en-US';
  var when = function (iso) { return new Date(iso).toLocaleDateString(LOCALE, { timeZone: 'America/Detroit', weekday: 'short', month: 'short', day: 'numeric' }); };
  var STATUS = {
    pending: [W.statusPending, W.statusPendingText],
    approved: [W.statusApproved, W.statusApprovedText],
    rejected: [W.statusRejected, ''],
    withdrawn: [W.statusWithdrawn, ''],
  };

  function showHome(done) {
    o('who').textContent = fill(W.signedInAs, { email: session.email });
    o('done').textContent = done || '';
    step('home');
    var list = o('list');
    return api('POST', '/rest/v1/rpc/my_submissions', {})
      .then(function (rows) {
        list.innerHTML = '';
        if (!rows || !rows.length) {
          var none = document.createElement('p');
          none.className = 'card-empty';
          none.textContent = W.noEvents;
          list.appendChild(none);
        }
        (rows || []).forEach(function (s) {
          var st = STATUS[s.status] || [s.status, ''];
          var card = document.createElement('div');
          card.className = 'report-event';
          card.innerHTML = '<div><h3 data-f="title"></h3><p class="faint" data-f="when"></p><p><span class="pill" data-f="status"></span></p><p data-f="detail"></p><p data-f="note" hidden></p></div>';
          var f = function (k) { return card.querySelector('[data-f="' + k + '"]'); };
          f('title').textContent = s.title;
          f('when').textContent = when(s.starts_at) + ' · ' + s.venue_name;
          f('status').textContent = st[0];
          f('detail').textContent = st[1];
          if (s.feedback) {
            f('note').hidden = false;
            f('note').textContent = W.fromUs + ' ' + s.feedback;
          }
          if (s.status === 'pending') {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn ghost';
            b.textContent = W.withdraw;
            b.addEventListener('click', function () {
              if (!confirm(W.withdrawConfirm)) return;
              b.disabled = true;
              api('POST', '/rest/v1/rpc/withdraw_submission', { p_id: s.id })
                .then(function () { showHome(); })
                .catch(function (err) { if (!signedOut(err)) { b.disabled = false; alert(err.message); } });
            });
            card.firstChild.appendChild(b);
          }
          list.appendChild(card);
        });
      })
      .catch(function (err) { signedOut(err); });
  }

  // ------------------------------------------------------------------ the event form
  o('new').addEventListener('click', function () {
    form.reset();
    say(form, '', true);
    o('dates').innerHTML = '';
    addDate();
    o('thumbs').innerHTML = '';
    form.elements.organization.value = (profile && profile.organization) || '';
    priceMode();
    step('event');
    form.elements.title.focus();
  });
  o('event-cancel').addEventListener('click', function () { showHome(); });

  // Categories from the database, in the page's language where we know the Arabic name.
  var AR = { entertainment: 'ترفيه', festivals: 'مهرجانات وأسواق', 'arts-culture': 'فنون وثقافة', family: 'العائلة والأطفال', 'sports-rec': 'رياضة واستجمام', library: 'المكتبة', seniors: 'كبار السن', community: 'المجتمع' };
  var select = form.elements.category_id;
  select.innerHTML = '<option value="">' + W.chooseCategory + '</option>';
  http('GET', '/rest/v1/categories?select=id,slug,name&order=sort_order')
    .then(function (rows) {
      rows
        .filter(function (c) { return ['government', 'city-services', 'elections', 'food-help'].indexOf(c.slug) < 0; })
        .forEach(function (c) {
          var opt = document.createElement('option');
          opt.value = c.id;
          opt.textContent = d.lang === 'ar' && AR[c.slug] ? AR[c.slug] : c.name;
          select.appendChild(opt);
        });
    })
    .catch(function () {});

  // The optional "Promote it" step (promote.js builds the choices from the database).
  var promoBox = form.querySelector('.promo-options');
  if (promoBox && window.EDPromote) window.EDPromote.buildOptions(promoBox, form.dataset);

  // Dates: one row each; all-day rows need no times.
  var MAX_DATES = 30;
  function syncDates() {
    var rows = o('dates').querySelectorAll('.org-date');
    rows.forEach(function (row) { row.querySelector('[data-k="remove"]').hidden = rows.length < 2; });
    o('add-date').hidden = rows.length >= MAX_DATES;
  }
  function addDate() {
    var rows = o('dates').querySelectorAll('.org-date');
    var row = o('date-row').content.firstElementChild.cloneNode(true);
    var last = rows[rows.length - 1];
    // A new row starts as a copy of the one above (same times), a week later.
    if (last) {
      ['start', 'end'].forEach(function (k) { row.querySelector('[data-k="' + k + '"]').value = last.querySelector('[data-k="' + k + '"]').value; });
      var lastDate = last.querySelector('[data-k="date"]').value;
      if (lastDate) {
        var next = new Date(lastDate + 'T12:00:00Z');
        next.setUTCDate(next.getUTCDate() + 7);
        row.querySelector('[data-k="date"]').value = next.toISOString().slice(0, 10);
      }
    }
    row.querySelector('[data-k="date"]').min = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' });
    var allDay = row.querySelector('[data-k="all_day"]');
    allDay.addEventListener('change', function () {
      ['start', 'end'].forEach(function (k) {
        var input = row.querySelector('[data-k="' + k + '"]');
        input.disabled = allDay.checked;
        if (k === 'start') input.required = !allDay.checked;
      });
    });
    row.querySelector('[data-k="remove"]').addEventListener('click', function () { row.remove(); syncDates(); });
    o('dates').appendChild(row);
    syncDates();
  }
  o('add-date').addEventListener('click', addDate);

  // Price: required unless it's free.
  function priceMode() {
    var free = form.querySelector('input[name=is_free]:checked').value === '1';
    var price = form.elements.price_text;
    price.closest('label').hidden = free;
    price.required = !free;
  }
  form.querySelectorAll('input[name=is_free]').forEach(function (r) { r.addEventListener('change', priceMode); });

  // Photos: small previews of what's picked.
  var TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  function photos() {
    return [].slice.call(form.elements.photo.files, 0, 1).concat([].slice.call(form.elements.more.files));
  }
  function thumbs() {
    var box = o('thumbs');
    box.innerHTML = '';
    photos().forEach(function (file) {
      if (!TYPES[file.type]) return;
      var img = document.createElement('img');
      img.alt = '';
      img.src = URL.createObjectURL(file);
      box.appendChild(img);
    });
  }
  form.elements.photo.addEventListener('change', thumbs);
  form.elements.more.addEventListener('change', thumbs);

  /** "2026-11-01" + "18:30" in Dearborn time → ISO instant (handles daylight saving). */
  function detroit(date, time) {
    var p = date.split('-').map(Number);
    var t = (time || '00:00').split(':').map(Number);
    var guess = Date.UTC(p[0], p[1] - 1, p[2], t[0], t[1]);
    var parts = {};
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(guess))
      .forEach(function (x) { parts[x.type] = Number(x.value); });
    var shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    return new Date(guess - (shown - guess)).toISOString();
  }

  function dates() {
    return [].map.call(o('dates').querySelectorAll('.org-date'), function (row) {
      var k = function (n) { return row.querySelector('[data-k="' + n + '"]'); };
      var day = k('date').value;
      if (k('all_day').checked) return { starts_at: detroit(day, '00:00'), ends_at: detroit(day, '23:59'), all_day: true };
      var starts = detroit(day, k('start').value);
      var ends = '';
      if (k('end').value) {
        ends = detroit(day, k('end').value);
        // Ends after midnight (e.g. 9 PM – 1 AM): the next day.
        if (ends <= starts) ends = new Date(Date.parse(ends) + 86400000).toISOString();
      }
      return { starts_at: starts, ends_at: ends, all_day: false };
    });
  }

  function uuid() {
    return crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
  /** Uploads each photo into this account's folder, in order; resolves with their paths. */
  function upload(files) {
    var paths = [];
    return files.reduce(function (chain, file) {
      return chain.then(function () {
        var path = 'user/' + session.uid + '/' + uuid() + '.' + TYPES[file.type];
        return api('POST', '/storage/v1/object/submissions/' + path, file, { 'Content-Type': file.type, 'x-upsert': 'false' }).then(function () { paths.push(path); });
      });
    }, Promise.resolve()).then(function () { return paths; });
  }

  var button = form.querySelector('button[type=submit]');
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    var files = photos();
    if (form.elements.more.files.length > 3) return say(form, W.tooMany, false);
    if (files.some(function (f) { return !TYPES[f.type]; })) return say(form, W.badType, false);
    if (files.some(function (f) { return f.size > 5 * 1024 * 1024; })) return say(form, W.tooBig, false);
    var v = function (n) { return (form.elements[n].value || '').trim(); };
    var free = form.querySelector('input[name=is_free]:checked').value === '1';
    var payload;
    try {
      payload = {
        title: v('title'),
        category_id: v('category_id'),
        organization: v('organization'),
        description: v('description'),
        dates: dates(),
        venue_name: v('venue_name'),
        address: v('address'),
        is_free: free,
        price_text: free ? '' : v('price_text'),
        ticket_url: v('ticket_url'),
        url: v('url'),
        proof_url: v('proof_url'),
        confirm: form.elements.confirm.checked,
        via: via,
      };
    } catch (e) {
      return say(form, W.error, false);
    }

    var label = button.textContent;
    button.disabled = true;
    button.textContent = W.sending;
    say(form, '', true);
    upload(files)
      .then(function (paths) {
        payload.image_path = paths[0];
        payload.image_paths = paths.slice(1);
        return api('POST', '/rest/v1/rpc/submit_organizer_event', { p: payload });
      })
      .then(function (submissionId) {
        var choice = form.querySelector('input[name=package]:checked');
        if (choice && choice.value && window.EDPromote) {
          // Promoted: the submission is saved; now send the promotion request (invoiced after review).
          button.textContent = form.dataset.paying;
          return window.EDPromote.request(form.dataset, {
            package: choice.value,
            submission_id: submissionId,
            starts_on: choice.dataset.kind === 'featured' ? form.elements.starts_on.value : undefined,
            contact_name: profile.full_name,
            contact_email: session.email,
            organization: payload.organization,
          }).then(function (err) {
            if (!err) return new Promise(function () {}); // going to the thanks page; keep the button busy
            showHome(form.dataset.payFailed + ' ' + (err === 'error' ? '' : err) + ' ' + form.dataset.payLater);
          });
        }
        showHome(W.thanks);
      })
      .catch(function (err) { if (!signedOut(err)) say(form, W.error + ' ' + (err.status ? err.message : ''), false); })
      .then(function () {
        button.disabled = false;
        button.textContent = label;
      });
  });

  // ------------------------------------------------------------------ start
  session = load();
  if (session && session.refresh) {
    signedIn().catch(function () { clear(); step('email'); });
  } else {
    step('email');
  }
})();
