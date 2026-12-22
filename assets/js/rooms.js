/* Live room figures from /api/rooms.json (built in worker/rooms.js).
   Everything here starts hidden and stays hidden if the figures can't load. */
(function () {
  var home = document.getElementById('rooms-live');
  var quiet = document.getElementById('quiet-times');
  var cards = document.querySelectorAll('.rc-card[data-room]');
  if (!home && !quiet && !cards.length) return;

  var MIN_BOOKINGS_TO_SHOW = 20; // a small number in a holiday week undersells the building
  var LEVELS = { quiet: 'Quiet', steady: 'Steady', busy: 'Busy' };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function showHome(d) {
    if (d.freeRooms) {
      var line = el('p', 'rl-free');
      line.appendChild(el('strong', '', d.freeRooms.free === d.freeRooms.total ? 'All ' + d.freeRooms.total + ' of our rooms' :
        d.freeRooms.free + ' of our ' + d.freeRooms.total + ' rooms'));
      line.appendChild(document.createTextNode(' are free ' + d.freeRooms.when));
      home.appendChild(line);
    }
    if (d.bookingsNext7Days >= MIN_BOOKINGS_TO_SHOW) {
      home.appendChild(el('p', 'rl-week', d.bookingsNext7Days + ' bookings are coming up here in the next 7 days'));
    }
    home.hidden = !home.children.length;
  }

  function showQuiet(q) {
    document.getElementById('qt-headline').textContent =
      q.quietest.join(' and ') + ' are usually our quietest times';
    var body = document.getElementById('qt-body');
    var days = {};
    q.grid.forEach(function (g) { (days[g.day] = days[g.day] || {})[g.part] = g.level; });
    Object.keys(days).forEach(function (day) {
      var tr = el('tr');
      var th = el('th', '', day);
      th.scope = 'row';
      tr.appendChild(th);
      ['morning', 'afternoon', 'evening'].forEach(function (part) {
        var level = days[day][part];
        tr.appendChild(el('td', level ? 'qt-' + level : '', level ? LEVELS[level] : 'Closed'));
      });
      body.appendChild(tr);
    });
    quiet.hidden = false;
  }

  function showCard(card, r) {
    var box = el('div', 'rc-live');
    if (r.nextFree) box.appendChild(el('p', 'rc-next', r.nextFree === 'now' ? 'Free now' : 'Next free: ' + r.nextFree));
    if (r.freePercent === 100) {
      box.appendChild(el('p', 'rc-pct', 'Free all week'));
    } else if (r.freePercent) {
      var bar = el('span', 'rc-bar');
      bar.setAttribute('aria-hidden', 'true');
      bar.appendChild(el('span')).style.width = r.freePercent + '%';
      box.appendChild(bar);
      box.appendChild(el('p', 'rc-pct', r.freePercent + '% free, next 7 days'));
    }
    if (box.children.length) card.querySelector('.rc-book').before(box);
  }

  fetch('/api/rooms.json')
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      if (home) showHome(d);
      if (quiet && d.quietTimes) showQuiet(d.quietTimes);
      cards.forEach(function (c) { var r = d.rooms[c.dataset.room]; if (r) showCard(c, r); });
    })
    .catch(function () { /* leave the page as it is */ });
})();
