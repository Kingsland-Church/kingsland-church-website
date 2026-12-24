/* "Next meeting" on each community group's card, from /api/groups.json
   (built in worker/groups.js). Groups without a public booking stay as they are. */
(function () {
  var cards = document.querySelectorAll('.gd-card[data-group]');
  if (!cards.length) return;
  fetch('/api/groups.json').then(function (r) { return r.ok ? r.json() : {}; }).then(function (next) {
    cards.forEach(function (card) {
      var n = next[card.dataset.group], facts = card.querySelector('.gd-facts');
      if (!n || !n.date || !facts) return;
      var row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      row.className = 'gd-next';
      dt.textContent = 'Next meeting';
      dd.textContent = n.date + (n.room ? ', ' + n.room : '');
      row.append(dt, dd);
      facts.prepend(row);
    });
  }).catch(function () {});
})();
