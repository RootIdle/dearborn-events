// Contact form: posts to the "contact" edge function, which validates, rate-limits and stores the message,
// then emails the team with Reply-To set to the sender.
(function () {
  var form = document.getElementById('contact-form');
  if (!form) return;
  var d = form.dataset;
  var msg = form.querySelector('.form-msg');
  var button = form.querySelector('button[type=submit]');

  // ?topic=correction (for example) picks the topic.
  var asked = (location.search.match(/[?&]topic=([a-z]+)/) || [])[1];
  if (asked && form.topic.querySelector('option[value="' + asked + '"]')) form.topic.value = asked;

  function show(text, ok) {
    msg.textContent = text;
    msg.className = 'form-msg ' + (ok ? 'ok' : 'err');
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    // The browser's own checks first (required, email, length), with its messages in the page's language.
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    button.disabled = true;
    button.textContent = d.sending;
    show('', true);
    fetch(d.url + '/functions/v1/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: d.key, Authorization: 'Bearer ' + d.key },
      body: JSON.stringify({
        name: form.name.value,
        email: form.email.value,
        topic: form.topic.value,
        message: form.message.value,
        website: form.website.value,
        page: document.referrer || '',
        lang: d.lang,
      }),
    })
      .then(function (r) {
        return r.json().then(function (body) { return { ok: r.ok, body: body }; });
      })
      .then(function (res) {
        if (!res.ok) throw new Error((res.body && res.body.error) || d.error);
        form.reset();
        show(d.thanks, true);
      })
      .catch(function (err) {
        show(err && err.message && err.message !== 'Failed to fetch' ? err.message : d.error, false);
      })
      .then(function () {
        button.disabled = false;
        button.textContent = d.send;
      });
  });
})();
