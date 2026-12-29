/* "Plan your journey" on /im-new/. Shows a Google Maps route on the page and
   builds links that open the same journey in Google Maps or Apple Maps.
   No API key. Nothing typed here is stored or sent to the church; it only goes
   to the map service. Without JavaScript the form opens Google Maps itself. */
import { clock, londonDay, noticeFor, weeklyBetween } from './church-calendar.js';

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

/* ---- Written bus and train directions (from worker/journey.js) ---- */
const EARLY = 10 * 6e4; // aim to arrive 10 minutes before a service
const DEFAULT_SERVICE = 'sunday-1100';
const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' });

// The next date of each service, soonest first
export function serviceTimes(now) {
  const seen = new Set();
  return weeklyBetween(now, 15).filter(w => {
    if (!w.url.startsWith('/im-new/') || w.start - now < 30 * 6e4 || seen.has(w.id)) return false;
    return seen.add(w.id);
  }).map(w => ({ id: w.id, once: !!w.once, arriveBy: new Date(w.start - EARLY).toISOString(),
    label: `${dayFmt.format(w.start)}, ${clock(w.start)} service` }));
}

const minutes = secs => Math.max(1, Math.round(secs / 60));

export function stepText(step, next) {
  if (step.type === 'walk') {
    const miles = step.metres / 1609.344;
    const far = miles < 0.1 ? '' : ` (${miles.toFixed(1)} miles)`;
    return `Walk about ${minutes(step.seconds)} min${far} to ${next ? next.from : 'Kingsland Church'}`;
  }
  const what = step.type === 'train' ? 'train' : step.type === 'bus' ? 'bus' : 'service';
  const line = step.type === 'bus' && step.line ? `bus ${step.line}` : `the ${[step.type !== 'bus' && step.operator, what].filter(Boolean).join(' ')}`;
  const stops = step.stops ? ` (${step.stops} ${step.stops === 1 ? 'stop' : 'stops'})` : '';
  return `${clock(new Date(step.departs))}: take ${line}${step.towards ? ` towards ${step.towards}` : ''} from ${step.from}. ` +
    `Get off at ${step.to} at ${clock(new Date(step.arrives))}${stops}`;
}

export function journeyTitle(j) {
  const leave = new Date(j.leave), arrive = new Date(j.arrive);
  const rides = j.steps.filter(s => s.type !== 'walk').map(s => (s.type === 'bus' && s.line ? `bus ${s.line}` : s.type === 'other' ? 'service' : s.type));
  const day = londonDay(leave) === londonDay(new Date()) ? '' : `${dayFmt.format(leave)}: `;
  return `${day}leave ${clock(leave)}, arrive ${clock(arrive)} (${rides.join(', then ')})`.replace(/^./, c => c.toUpperCase());
}

function setUpWritten() {
  const box = document.getElementById('dir-written');
  const when = document.getElementById('dir-when');
  const list = document.getElementById('dir-journeys');
  const message = document.getElementById('dir-journeys-msg');
  const note = document.getElementById('dir-transit-note');
  const credit = document.getElementById('dir-credit');
  let start = '', asked = 0, off = false;

  function el(tag, text) {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    return n;
  }

  const times = serviceTimes(new Date());
  const usual = times.find(s => s.once || s.id === DEFAULT_SERVICE);
  times.forEach(s => {
    const o = el('option', s.label);
    o.value = s.arriveBy;
    o.selected = s === usual;
    when.append(o);
  });

  async function load() {
    const mine = ++asked;
    const arriveBy = when.value || undefined;
    list.replaceChildren();
    credit.hidden = true;
    message.textContent = 'Looking up buses and trains…';
    let data = {};
    try {
      const res = await fetch('/api/journey.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: start, arriveBy }) });
      data = await res.json();
    } catch (e) { /* shown as unavailable below */ }
    if (mine !== asked) return; // a newer question has been asked since
    if (data.error === 'off') { off = true; box.hidden = true; return; }
    box.hidden = false;
    note.textContent = 'The map shows journeys leaving about now, so it may not match the times written here.';
    if (!data.journeys) {
      message.textContent = "We can't show written directions right now. Please open your route in Google or Apple Maps below.";
      return;
    }
    if (!data.journeys.length) {
      message.textContent = "We couldn't find a bus or train that fits. Check the postcode, or try another service time.";
      return;
    }
    const notice = arriveBy && noticeFor(new Date(arriveBy));
    message.textContent = notice ? notice.text : 'Times can change, so please check again before you travel.';
    credit.hidden = false;
    data.journeys.forEach((j, i) => {
      const d = el('details');
      d.open = i === 0;
      d.append(el('summary', journeyTitle(j)));
      const ol = el('ol');
      j.steps.forEach((s, k) => ol.append(el('li', stepText(s, j.steps[k + 1]))));
      d.append(ol);
      list.append(d);
    });
  }

  when.addEventListener('change', load);
  return {
    show(from) { start = from; if (!off) load(); },
    hide() { asked++; box.hidden = true; }
  };
}

const NAMES = { driving: 'Driving', transit: 'Bus and train', walking: 'Walking' };

function setUp(form) {
  const input = form.elements.origin;
  const error = document.getElementById('dir-error');
  const result = document.getElementById('dir-result');
  const status = document.getElementById('dir-status');
  const map = document.getElementById('dir-map');
  const written = setUpWritten();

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
    if (mode === 'transit') written.show(start); else written.hide();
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
