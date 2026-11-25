// Promotions on the website. Loads the packages (prices live in the database), builds the Spotlight
// choices (position × 1 or 2 weeks) on /promote/ and on the submit form, searches upcoming events on /promote/, and sends the request to
// the promotion-request function. Nothing is paid here: the team invoices it (Zoho Books) after review.
// The submit form calls EDPromote after its own submit.
(function () {
  var cache = null;

  function money(c) { return '$' + (c % 100 ? (c / 100).toFixed(2) : c / 100); }
  function today() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Detroit' }); }

  function packages(d) {
    if (!cache) {
      cache = fetch(d.url + '/rest/v1/promotion_packages?select=code,kind,label,label_ar,days,price_cents&active=eq.true&order=sort_order', {
        headers: { apikey: d.key, Authorization: 'Bearer ' + d.key },
      }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    }
    return cache;
  }

  /** Live prices into every [data-price="code"] on the page. */
  function fillPrices(d) {
    packages(d).then(function (list) {
      list.forEach(function (p) {
        document.querySelectorAll('[data-price="' + p.code + '"]').forEach(function (el) { el.textContent = money(p.price_cents); });
      });
    });
  }

  /** Radio choices inside a .promo-options box; shows the start date once a paid choice is picked. */
  function buildOptions(box, d) {
    var form = box.closest('form');
    var start = form.querySelector('.featured-start');
    var ar = d.lang === 'ar';
    return packages(d).then(function (list) {
      var html = '';
      if (box.dataset.withFree === '1') {
        html += '<label class="opt"><input type="radio" name="package" value="" checked><span><strong>' + box.dataset.free + '</strong><small>' + box.dataset.freeDesc + '</small></span><em>' + (ar ? 'مجانًا' : 'Free') + '</em></label>';
      }
      list.forEach(function (p) {
        var desc = box.dataset[p.kind + 'Desc'] || '';
        html += '<label class="opt opt-' + p.kind + '"><input type="radio" name="package" value="' + p.code + '" data-kind="' + p.kind + '"><span><strong>' +
          ((ar && p.label_ar) || p.label) + '</strong>' + (desc ? '<small>' + desc + '</small>' : '') + '</span><em>' + money(p.price_cents) + '</em></label>';
      });
      box.innerHTML = html;
      var input = start && start.querySelector('input');
      if (input) { input.min = today(); if (!input.value) input.value = today(); }
      box.addEventListener('change', function () {
        var picked = box.querySelector('input:checked');
        if (start) start.hidden = !(picked && picked.value && picked.dataset.kind !== 'boost');
        var button = form.querySelector('button[type=submit]');
        if (button && form.dataset.payLabel) button.textContent = picked && picked.value ? form.dataset.payLabel : form.dataset.send;
      });
      if (location.hash === '#promote' && box.dataset.withFree === '1') box.closest('fieldset').scrollIntoView({ block: 'start' });
    });
  }

  /** Sends the request, then shows the thanks page. Resolves with an error message if it can't. */
  function request(d, body) {
    return fetch(d.url + '/functions/v1/promotion-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: d.key, Authorization: 'Bearer ' + d.key },
      body: JSON.stringify(Object.assign({ lang: d.lang }, body)),
    })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (j) {
        if (j && j.ok) { location.href = (d.lang === 'ar' ? '/ar' : '') + '/promote/thanks/?p=' + encodeURIComponent(j.id); return null; }
        return (j && j.error) || 'error';
      })
      .catch(function () { return 'error'; });
  }

  window.EDPromote = { buildOptions: buildOptions, request: request, fillPrices: fillPrices };

  // ------------------------------------------------------------------ /promote/
  var form = document.getElementById('promote-form');
  if (!form) {
    var sub = document.getElementById('submit-event');
    if (sub) fillPrices(sub.dataset);
    return;
  }
  var d = form.dataset;
  var msg = form.querySelector('.form-msg');
  var button = form.querySelector('button[type=submit]');
  function show(text, ok) { msg.textContent = text; msg.className = 'form-msg ' + (ok ? 'ok' : 'err'); }

  fillPrices(d);
  buildOptions(form.querySelector('.promo-options'), d);

  // Event search: upcoming events that can be promoted.
  var search = form.querySelector('#p-search');
  var results = form.querySelector('.event-results');
  var picked = form.elements.event_id;
  var timer;
  function fmt(iso) {
    return new Date(iso).toLocaleString(d.lang === 'ar' ? 'ar' : 'en-US', { timeZone: 'America/Detroit', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function render(list) {
    results.innerHTML = list.length ? list.map(function (e) {
      var place = (e.location_text || '').split(',')[0];
      return '<button type="button" class="event-hit" data-id="' + e.id + '" data-day="' + new Date(e.starts_at).toLocaleDateString('en-CA', { timeZone: 'America/Detroit' }) + '"><strong></strong><small></small></button>';
    }).join('') : '<p class="hint">' + d.noResults + '</p>';
    // Text set safely (titles come from the database).
    results.querySelectorAll('.event-hit').forEach(function (b, i) {
      b.querySelector('strong').textContent = list[i].title;
      b.querySelector('small').textContent = fmt(list[i].starts_at) + ((list[i].location_text || '') ? ' · ' + list[i].location_text.split(',')[0] : '');
    });
  }
  search.addEventListener('input', function () {
    clearTimeout(timer);
    picked.value = '';
    var q = search.value.trim().replace(/[%_*(),]/g, ' ');
    if (q.length < 2) { results.innerHTML = ''; return; }
    timer = setTimeout(function () {
      var now = new Date().toISOString();
      fetch(d.url + '/rest/v1/events?select=id,title,starts_at,location_text&kind=eq.event&status=eq.scheduled&hidden=eq.false&duplicate_of=is.null&sold_out=eq.false' +
        '&starts_at=gte.' + encodeURIComponent(now) + '&title=ilike.' + encodeURIComponent('*' + q + '*') + '&order=starts_at&limit=8', {
        headers: { apikey: d.key, Authorization: 'Bearer ' + d.key },
      }).then(function (r) { return r.json(); }).then(render).catch(function () { render([]); });
    }, 250);
  });
  results.addEventListener('click', function (ev) {
    var b = ev.target.closest('.event-hit');
    if (!b) return;
    picked.value = b.dataset.id;
    results.querySelectorAll('.event-hit').forEach(function (x) { x.classList.toggle('on', x === b); });
    var startInput = form.querySelector('.featured-start input');
    if (startInput) startInput.max = b.dataset.day;
  });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!picked.value) return show(d.pickEvent, false);
    var choice = form.querySelector('input[name=package]:checked');
    if (!choice) return show(d.pickPackage, false);
    if (!form.reportValidity()) return;
    button.disabled = true;
    button.textContent = d.paying;
    show('', true);
    request(d, {
      package: choice.value,
      event_id: picked.value,
      starts_on: choice.dataset.kind !== 'boost' ? form.elements.starts_on.value : undefined,
      contact_name: form.elements.contact_name.value.trim(),
      contact_email: form.elements.contact_email.value.trim(),
      organization: form.elements.organization.value.trim(),
    }).then(function (err) {
      if (!err) return;
      button.disabled = false;
      button.textContent = d.pay;
      show(err === 'error' ? d.error : err, false);
    });
  });
})();
