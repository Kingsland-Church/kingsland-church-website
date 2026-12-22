/* Children & youth page: "find your group" age picker.
   Each tile lists the ages it suits in data-ages. Without JS the picker
   stays hidden and every group shows. */
(function () {
  var picker = document.getElementById('age-picker');
  if (!picker) return;
  var chips = [].slice.call(picker.querySelectorAll('.ky-chip'));
  var tiles = [].slice.call(document.querySelectorAll('.ky-tile[data-ages]'));
  var found = document.getElementById('age-found');

  function show(chip) {
    var age = chip.getAttribute('data-age');
    var n = 0;
    chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
    tiles.forEach(function (t) {
      var match = age === 'all' || t.getAttribute('data-ages').split(' ').indexOf(age) > -1;
      t.hidden = !match;
      if (match && !t.hasAttribute('data-planned')) n++;
    });
    found.textContent = age === 'all' ? '' :
      n + ' groups for ' + chip.getAttribute('data-name') + '.';
  }

  chips.forEach(function (c) { c.addEventListener('click', function () { show(c); }); });

  /* A link straight to one group must never land on a hidden tile */
  window.addEventListener('hashchange', function () {
    var el = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (el && el.hidden) { show(chips[0]); el.scrollIntoView(); }
  });

  picker.hidden = false;
})();
