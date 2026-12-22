/* "Plan your journey" on /im-new/. Shows a Google Maps route on the page and
   builds links that open the same journey in Google Maps or Apple Maps.
   No API key. Nothing typed here is stored or sent to the church; it only goes
   to the map service. Without JavaScript the form opens Google Maps itself. */
export const CHURCH = 'Kingsland Church, 86 London Road, Colchester CO3 9DW';
const ADDRESS = '86 London Road, Colchester CO3 9DW, UK'; // Apple finds the street address more reliably than the name

// Google's and Apple's older short codes: d = drive, r = public transport, w = walk
const FLAGS = { driving: 'd', transit: 'r', walking: 'w' };

const POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?)(\d[A-Z]{2})$/;

// "co39dw" -> "CO3 9DW, UK"; "Stanway" -> "Stanway, UK"; blank -> ""
export function tidyStart(text) {
  const start = String(text || '').trim().replace(/\s+/g, ' ');
  if (!start) return '';
  const pc = start.toUpperCase().replace(/ /g, '').match(POSTCODE);
  if (pc) return `${pc[1]} ${pc[2]}, UK`;
  return /\b(uk|united kingdom|england)$/i.test(start) ? start : start + ', UK';
}

export function routeLinks(start, mode) {
  const flag = FLAGS[mode] || 'd';
  const travelmode = FLAGS[mode] ? mode : 'driving';
  return {
    embed: 'https://www.google.com/maps?' + new URLSearchParams({ saddr: start, daddr: CHURCH, dirflg: flag, output: 'embed' }),
    google: 'https://www.google.com/maps/dir/?' + new URLSearchParams({ api: '1', origin: start, destination: CHURCH, travelmode }),
    apple: 'https://maps.apple.com/?' + new URLSearchParams({ saddr: start, daddr: ADDRESS, dirflg: flag })
  };
}

const NAMES = { driving: 'Driving', transit: 'Bus and train', walking: 'Walking' };

function setUp(form) {
  const input = form.elements.origin;
  const error = document.getElementById('dir-error');
  const result = document.getElementById('dir-result');
  const status = document.getElementById('dir-status');
  const map = document.getElementById('dir-map');

  function show() {
    const start = tidyStart(input.value);
    error.hidden = !!start;
    input.setAttribute('aria-invalid', String(!start));
    if (!start) { input.focus(); return false; }
    const mode = form.elements.travelmode.value;
    const links = routeLinks(start, mode);
    const from = start.replace(/, UK$/, '');
    map.src = links.embed;
    map.title = `Map showing the route from ${from} to Kingsland Church`;
    document.getElementById('dir-google').href = links.google;
    document.getElementById('dir-apple').href = links.apple;
    document.getElementById('dir-transit-note').hidden = mode !== 'transit';
    status.textContent = `${NAMES[mode]} from ${from} to Kingsland Church`;
    result.hidden = false;
    return true;
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    // On a phone the map sits below the form, so bring the result into view
    if (show() && matchMedia('(max-width: 900px)').matches) result.scrollIntoView({ block: 'start' });
  });
  form.addEventListener('change', e => {
    if (e.target.name === 'travelmode' && !result.hidden && input.value.trim()) show();
  });
}

if (typeof document !== 'undefined') {
  const form = document.getElementById('dir-form');
  if (form) setUp(form);
}
