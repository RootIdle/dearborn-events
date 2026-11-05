// Home page: show the waitlist result passed back by waitlist.php (?joined=1 / ?error=1).
(function () {
  var q = new URLSearchParams(location.search);
  document.querySelectorAll('[data-show]').forEach(function (el) { if (q.has(el.dataset.show)) el.hidden = false; });
})();
