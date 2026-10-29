// Event submission form: uploads the optional flyer to the private "submissions" bucket, then calls
// submit_event(), which validates, rate-limits and stores it as pending for admin review.
(function () {
  var form = document.getElementById('submit-event');
  if (!form) return;
  var d = form.dataset;
  var msg = form.querySelector('.form-msg');
  var button = form.querySelector('button[type=submit]');
  var headers = { apikey: d.key, Authorization: 'Bearer ' + d.key };
  var via = /[?&]via=app\b/.test(location.search) ? 'app' : 'web';
  // The optional "Promote it" step (promote.js builds the choices from the database).
  var promoBox = form.querySelector('.promo-options');
  if (promoBox && window.EDPromote) window.EDPromote.buildOptions(promoBox, d);

  // Categories from the database, in the page's language where we know the Arabic name.
  var AR = { entertainment: 'ترفيه', festivals: 'مهرجانات وأسواق', 'arts-culture': 'فنون وثقافة', family: 'العائلة والأطفال', 'sports-rec': 'رياضة واستجمام', library: 'المكتبة', seniors: 'كبار السن', community: 'المجتمع' };
  var select = form.querySelector('#s-cat');
  select.innerHTML = '<option value="">' + d.choose + '</option>';
  fetch(d.url + '/rest/v1/categories?select=id,slug,name&order=sort_order', { headers: headers })
    .then(function (r) { return r.json(); })
    .then(function (rows) {
      rows
        .filter(function (c) { return ['government', 'city-services', 'elections', 'food-help'].indexOf(c.slug) < 0; })
        .forEach(function (c) {
          var o = document.createElement('option');
          o.value = c.id;
          o.textContent = d.lang === 'ar' && AR[c.slug] ? AR[c.slug] : c.name;
          select.appendChild(o);
        });
    })
    .catch(function () {});

  var allDay = form.querySelector('#s-allday');
  allDay.addEventListener('change', function () {
    form.querySelector('#s-start').disabled = allDay.checked;
    form.querySelector('#s-end').disabled = allDay.checked;
  });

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

  function show(text, ok) {
    msg.textContent = text;
    msg.className = 'form-msg ' + (ok ? 'ok' : 'err');
  }

  function uuid() {
    return crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    var v = function (n) { return (form.elements[n].value || '').trim(); };
    var file = form.elements.flyer.files[0];
    if (file && file.size > 5 * 1024 * 1024) return show(d.error + ' Max 5 MB.', false);

    button.disabled = true;
    button.textContent = d.sending;
    show('', true);

    var upload = Promise.resolve(null);
    if (file) {
      var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
      if (!ext) {
        button.disabled = false;
        button.textContent = d.send;
        return show(d.error + ' JPG, PNG or WebP only.', false);
      }
      var path = 'pending/' + uuid() + '.' + ext;
      upload = fetch(d.url + '/storage/v1/object/submissions/' + path, {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': file.type, 'x-upsert': 'false' }, headers),
        body: file,
      }).then(function (r) {
        if (!r.ok) throw new Error('upload');
        return path;
      });
    }

    upload
      .then(function (imagePath) {
        var all = allDay.checked;
        var payload = {
          submitter_name: v('submitter_name'),
          submitter_email: v('submitter_email'),
          organization: v('organization'),
          title: v('title'),
          description: v('description'),
          starts_at: detroit(v('date'), all ? '00:00' : v('start')),
          ends_at: !all && v('end') ? detroit(v('date'), v('end')) : '',
          all_day: all || !v('start'),
          venue_name: v('venue_name'),
          address: v('address'),
          category_id: v('category_id'),
          price_text: v('price_text'),
          url: v('url'),
          image_path: imagePath,
          website: v('website'),
          via: via,
        };
        return fetch(d.url + '/rest/v1/rpc/submit_event', {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
          body: JSON.stringify({ p: payload }),
        });
      })
      .then(function (r) {
        if (r.ok) {
          var choice = form.querySelector('input[name=package]:checked');
          if (choice && choice.value && window.EDPromote) {
            // Promoted: the submission is saved; now send the promotion request (invoiced after review).
            return r.json().then(function (submissionId) {
              button.textContent = d.paying;
              return window.EDPromote.request(d, {
                package: choice.value,
                submission_id: submissionId,
                starts_on: choice.dataset.kind === 'featured' ? form.elements.starts_on.value : undefined,
                contact_name: v('submitter_name'),
                contact_email: v('submitter_email'),
                organization: v('organization'),
              }).then(function (err) {
                if (!err) return new Promise(function () {}); // going to the thanks page; keep the button busy
                form.reset();
                show(d.payFailed + ' ' + (err === 'error' ? '' : err) + ' ' + d.payLater, false);
              });
            });
          }
          form.reset();
          show(d.thanks, true);
          form.querySelector('fieldset').scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        return r.json().then(function (j) { show(d.error + ' ' + (j && j.message ? j.message : ''), false); });
      })
      .catch(function () { show(d.error, false); })
      .finally(function () {
        button.disabled = false;
        button.textContent = d.send;
      });
  });
})();
