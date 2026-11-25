// The organizer's promotion results (exploredearborn.com/report/?t=<token>), from promotion_report().
(function () {
  // Save as PDF (no inline handlers: the site's content security policy blocks them).
  document.querySelectorAll('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });
  var root = document.getElementById('report');
  if (!root) return;
  var d = root.dataset;
  var $ = function (k) { return root.querySelector('[data-r="' + k + '"]'); };
  var token = new URLSearchParams(location.search).get('t') || '';
  // 'spot-2-7' → 'Spotlight 2nd card'; older promotions were Featured or Boost.
  var kindName = function (r) {
    if (r.kind !== 'spot') return r.kind === 'featured' ? 'Featured' : 'Boost';
    var n = Number(((r.package || '').match(/^spot-(\d)/) || [])[1]);
    return n ? 'Spotlight ' + ['1st', '2nd', '3rd', '4th', '5th'][n - 1] + ' card' : 'Spotlight';
  };
  var day = function (s) { return new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  var n = function (x) { return Number(x || 0).toLocaleString('en-US'); };

  /** The event this report is about: photo, name, when, where, and a link to it. Text is set, never parsed as HTML. */
  function showEvent(e) {
    var box = $('event');
    var when = new Date(e.starts_at).toLocaleString('en-US', e.all_day
      ? { timeZone: 'America/Detroit', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }
      : { timeZone: 'America/Detroit', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    if (!e.all_day && e.ends_at && new Date(e.ends_at) - new Date(e.starts_at) < 86400000) {
      when += ' – ' + new Date(e.ends_at).toLocaleTimeString('en-US', { timeZone: 'America/Detroit', hour: 'numeric', minute: '2-digit' });
    }
    var place = (e.location || '').split(',');
    var name = e.venue || place[0] || '';
    var address = place.slice(e.venue && e.venue !== place[0] ? 0 : 1).join(',').trim();
    box.innerHTML = (e.image_url ? '<img alt="" data-f="img">' : '') +
      '<div><p class="eyebrow">Your event</p><h3 data-f="title"></h3><p data-f="when"></p><p data-f="place"></p>' +
      '<p class="faint" data-f="status"></p><a class="btn ghost" data-f="link" target="_blank" rel="noopener">View event</a></div>';
    var f = function (k) { return box.querySelector('[data-f="' + k + '"]'); };
    if (e.image_url) f('img').src = e.image_url;
    f('title').textContent = e.title;
    f('when').textContent = when + (e.all_day ? ' · All day' : '');
    f('place').textContent = [name, address].filter(Boolean).join(' · ');
    f('status').textContent = e.status === 'cancelled' ? 'This event was cancelled.' : '';
    f('link').href = '/e/' + e.id;
    box.hidden = false;
  }

  if (!/^[0-9a-f-]{36}$/i.test(token)) { $('title').textContent = 'This link isn’t valid.'; return; }

  fetch(d.url + '/rest/v1/rpc/promotion_report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: d.key, Authorization: 'Bearer ' + d.key },
    body: JSON.stringify({ p_token: token }),
  })
    .then(function (r) { return r.json(); })
    .then(function (r) {
      if (!r || !r.event) { $('title').textContent = 'We couldn’t find these results.'; return; }
      $('title').textContent = r.event.title;
      $('sub').textContent = kindName(r) + ' promotion · ' + day(r.starts_on) + ' – ' + day(r.ends_on) + (r.organization ? ' · ' + r.organization : '');
      showEvent(r.event);
      var t = r.totals;
      var stats = [['Views', t.views], ['People reached', t.people], ['Taps', t.taps], ['Ticket taps', t.tickets], ['Saves', t.saves], ['Likes', t.likes]];
      $('stats').innerHTML = stats.map(function (s) { return '<div><b>' + n(s[1]) + '</b><span>' + s[0] + '</span></div>'; }).join('');
      var max = Math.max.apply(null, r.daily.map(function (x) { return x.views; }).concat([1]));
      $('chart').innerHTML = r.daily.map(function (x) {
        return '<div class="bar"><i style="height:' + Math.round((x.views / max) * 100) + '%"></i><b>' + n(x.views) + '</b><span>' + day(x.day) + '</span></div>';
      }).join('') || '<p class="hint">Results start on the first day.</p>';
    })
    .catch(function () { $('title').textContent = 'Results couldn’t load. Please try again.'; });
})();
