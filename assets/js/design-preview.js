/*
 * Design preview switcher (temporary — preview branch only).
 * Loads one of three softer design directions on top of the current CSS
 * so they can be compared across the whole site.
 * Pick with ?design=hearth | family | heritage | current — the choice is
 * remembered while you click around.
 */
(function () {
  var OPTIONS = [
    { id: 'current',  label: 'Current' },
    { id: 'hearth',   label: '1 · Hearth' },
    { id: 'family',   label: '2 · Family table' },
    { id: 'heritage', label: '3 · Heritage' }
  ];
  var KEY = 'kingsland-design-preview';
  var pick;
  try {
    var q = new URLSearchParams(location.search).get('design');
    if (q) localStorage.setItem(KEY, q);
    pick = q || localStorage.getItem(KEY) || 'hearth';
  } catch (e) { pick = 'hearth'; }
  if (!OPTIONS.some(function (o) { return o.id === pick; })) pick = 'hearth';

  if (pick !== 'current') {
    document.write('<link rel="stylesheet" href="/assets/css/themes/' + pick + '.css?v=1">');
    document.documentElement.classList.add('design-' + pick);
  }

  function bar() {
    var css = document.createElement('style');
    css.textContent =
      '.dp-bar{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9999;display:flex;gap:4px;align-items:center;' +
      'background:rgba(30,24,40,.92);color:#fff;padding:6px;border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.25);' +
      'font:600 13px/1 system-ui,-apple-system,sans-serif;backdrop-filter:blur(8px);max-width:calc(100vw - 24px);overflow-x:auto}' +
      '.dp-bar span{padding:0 10px 0 12px;opacity:.7;white-space:nowrap}' +
      '.dp-bar button{border:0;background:transparent;color:#fff;padding:9px 14px;border-radius:999px;cursor:pointer;font:inherit;white-space:nowrap}' +
      '.dp-bar button[aria-pressed=true]{background:#fff;color:#1e1828}';
    document.head.appendChild(css);
    var el = document.createElement('div');
    el.className = 'dp-bar';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Design preview');
    el.innerHTML = '<span>Design preview</span>';
    OPTIONS.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.label;
      b.setAttribute('aria-pressed', String(o.id === pick));
      b.addEventListener('click', function () {
        try { localStorage.setItem(KEY, o.id); } catch (e) {}
        var u = new URL(location.href);
        u.searchParams.set('design', o.id);
        location.href = u.toString();
      });
      el.appendChild(b);
    });
    document.body.appendChild(el);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bar);
  else bar();
})();
