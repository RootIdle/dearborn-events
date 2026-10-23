// The organizer's promotion results (exploredearborn.com/report/?t=<token>), from promotion_report().
(function () {
  var root = document.getElementById('report');
  if (!root) return;
  var d = root.dataset;
  var $ = function (k) { return root.querySelector('[data-r="' + k + '"]'); };
  var token = new URLSearchParams(location.search).get('t') || '';
  var day = function (s) { return new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  var n = function (x) { return Number(x || 0).toLocaleString('en-US'); };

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
      $('sub').textContent = (r.kind === 'featured' ? 'Featured' : 'Boost') + ' · ' + day(r.starts_on) + ' – ' + day(r.ends_on) + (r.organization ? ' · ' + r.organization : '');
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
