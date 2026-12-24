/* Kingsland Church — room-finder.js
   The room finder on /room-hire/. The server (worker/room-finder.js) works out
   which rooms fit, look free and what they cost; this only shows its answer.
   A room is never called booked or confirmed here: our team does that in Hallmaster. */
const form = document.getElementById('room-finder');
const results = document.getElementById('rf-results');
const summary = document.getElementById('rf-summary');
const button = document.getElementById('rf-submit');
const SHOWN = 3;
const PHONE = '01206 508948';
/* Each room's number in Hallmaster (startRoom in its embed link). A room without
   one opens the calendar for all rooms. */
const CALENDAR = {
  daniel: 35164, 'joshua-genesis': 37301, john: 37297, samuel: 36380, ruth: 35165, joel: 35166, esther: 35167,
  peter: 37296, mary: 37302, hosea: 36375, amos: 36370, lydia: 37298, tabitha: 37299, martha: 37300
};
const NEEDS = { av: 'projector or TV', sound: 'sound system', aircon: 'air conditioning', private: 'private setting', catering: 'café catering' };
const money = n => '£' + n.toFixed(2);

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (v !== false && v != null) n.setAttribute(k, v); });
  n.append(...kids.flat().filter(k => k || k === 0));
  return n;
}
const press = (label, cls, act) => { const b = el('button', { type: 'button', class: cls }, label); b.addEventListener('click', act); return b; };
const card = id => document.querySelector(`.rc-card[data-room="${id}"]`);
const roomName = id => card(id)?.querySelector('h3').textContent.trim() || id;
const facts = id => card(id)?.querySelector('.rc-facts').textContent.trim() || '';
const clock = m => `${Math.floor(m / 60) % 12 || 12}${m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''}${m < 720 || m === 1440 ? 'am' : 'pm'}`;
const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3);
const hours = m => { const h = m / 60; return `${+h.toFixed(2)} hour${h === 1 ? '' : 's'}`; };
const longDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
form.elements.date.min = today;

function read() {
  const f = new FormData(form);
  const label = form.querySelector('[name=for]:checked')?.closest('label');
  return {
    for: f.get('for') || '', occasion: label ? label.lastChild.textContent.trim() : '',
    date: f.get('date'), from: f.get('from'), to: f.get('to'), people: String(f.get('people')).trim(), needs: f.getAll('needs')
  };
}

/* Say what's missing in words, next to the question */
let tried = false;
function check(a, move = true) {
  const when = !a.date ? ['date', 'Please choose a date.']
    : a.date < today ? ['date', 'That date has passed. Please choose another.']
    : !a.from ? ['from', 'Please choose a start time.']
    : !a.to ? ['to', 'Please choose a finish time.']
    : a.to <= a.from ? ['to', 'The finish time needs to be after the start time.']
    : !(/^\d{1,4}$/.test(a.people) && +a.people) ? ['people', 'Please tell us how many people are coming.'] : null;
  const show = (id, text) => { const n = document.getElementById(id); n.textContent = text || ''; n.hidden = !text; };
  show('rf-for-problem', a.for ? '' : 'Please choose the closest match.');
  show('rf-when-problem', when && when[1]);
  ['date', 'from', 'to', 'people'].forEach(k => form.elements[k].setAttribute('aria-invalid', String(!!when && when[0] === k)));
  if (!move) return;
  if (!a.for) form.querySelector('[name=for]').focus();
  else if (when) form.elements[when[0]].focus();
  return a.for && !when;
}

/* What goes into the contact form when someone asks our team instead */
function details(a) {
  return [
    ['Date', longDate(a.date)],
    ['Time', `${clock(minutes(a.from))} to ${clock(minutes(a.to))}, including setting up and clearing away`],
    ['People', a.people],
    ['Occasion', a.occasion],
    ...(a.needs.length ? [['Needs', a.needs.map(n => NEEDS[n]).join(', ')]] : [])
  ];
}
const asText = rows => rows.map(([k, v]) => `${k}: ${v}`).join('\n');

function askUs(a) {
  const link = el('a', { class: 'btn btn-primary', href: '/contact/?about=room' }, 'Ask our team');
  link.addEventListener('click', () => {
    try { sessionStorage.setItem('room-enquiry', 'I\'d like to ask about hiring a room.\n\n' + asText(details(a))); } catch (err) { /* the form just starts empty */ }
  });
  return el('div', { class: 'rf-actions' }, link, el('a', { class: 'btn btn-light', href: 'tel:' + PHONE.replace(' ', '') }, 'Call ' + PHONE));
}

/* Show one room's month, or every room. The frame is replaced rather than pointed
   elsewhere, so the Back button still leaves the page. */
const allRooms = document.getElementById('wz-hm-iframe').src;
function openCalendar(id) {
  const old = document.getElementById('wz-hm-iframe');
  const src = CALENDAR[id] ? allRooms.replace('startRoom=0', `startRoom=${CALENDAR[id]}&startView=dayGridMonth&firstDay=1`) : allRooms;
  if (old.src === src) return;
  const frame = old.cloneNode();
  frame.src = src;
  frame.title = CALENDAR[id] ? `Booking calendar for ${roomName(id)}` : 'Room availability and booking calendar';
  old.replaceWith(frame);
}

/* Hallmaster's form can't be filled in from here, so go straight to its calendar
   with one reminder of what to pick, and nothing to copy */
function choose(a, room, checked) {
  const from = room.from ?? minutes(a.from), to = room.to ?? minutes(a.to);
  summary.replaceChildren(
    el('h3', {}, `${roomName(room.id)}, ${longDate(a.date)}, ${clock(from)} to ${clock(to)}`),
    el('p', {}, `${CALENDAR[room.id] ? `This calendar is for ${roomName(room.id)}. Find your date` : 'Find this in the calendar'} and press the + to send your request. ${checked ? '' : 'We couldn\'t check this date, so please make sure it\'s free. '}It's only booked once our team confirms it.`)
  );
  openCalendar(room.id);
  summary.hidden = false;
  summary.focus({ preventScroll: true });
  summary.scrollIntoView({ block: 'start' });
}

function roomCard(a, room, checked) {
  const from = room.from ?? minutes(a.from), to = room.to ?? minutes(a.to);
  return el('article', { class: 'wz-room-card' },
    room.from != null && el('p', { class: 'rf-time' }, `${clock(from)} to ${clock(to)}`),
    el('h4', { class: 'wz-room-name' }, roomName(room.id)),
    el('p', { class: 'rf-facts' }, facts(room.id)),
    room.missing.length > 0 && el('p', { class: 'rf-missing' }, 'Not listed for this room: ' + room.missing.map(n => NEEDS[n]).join(', ')),
    el('p', { class: 'rf-price' }, room.price ? [el('strong', {}, `${money(room.price.net)} + VAT`), el('span', {}, `${money(room.price.total)} in total for ${hours(to - from)}`)] : [el('strong', {}, 'Price on request'), el('span', {}, 'Our team will confirm it')]),
    press(`Choose ${roomName(room.id)}`, 'btn btn-primary btn-sm', () => choose(a, room, checked)));
}
function grid(a, rooms, checked) {
  const box = el('div', { class: 'wz-rooms-grid' }, rooms.slice(0, SHOWN).map(r => roomCard(a, r, checked)));
  if (rooms.length <= SHOWN) return [box];
  const more = press(`Show ${rooms.length - SHOWN} more room${rooms.length === SHOWN + 1 ? '' : 's'}`, 'btn btn-light', () => {
    const extra = rooms.slice(SHOWN).map(r => roomCard(a, r, checked));
    box.append(...extra);
    more.remove();
    extra[0].querySelector('button').focus();
  });
  return [box, el('div', { class: 'center rf-more' }, more)];
}

const PERSON = {
  size: a => `${a.people} people is more than our largest room holds, but please talk to us and we'll see how we can help.`,
  closed: a => `We don't usually hire rooms out on a ${longDate(a.date).split(' ')[0].replace(',', '')}, so please ask our team.`,
  hours: (a, d) => `Our usual hours that day are ${clock(d.open[0])} to ${clock(d.open[1])}. Please ask our team about other times.`,
  occasion: (a, d) => d.note || 'Our team would like to talk this one through with you.'
};

function show(a, d) {
  const when = `${longDate(a.date)}, ${clock(minutes(a.from))} to ${clock(minutes(a.to))}`;
  const head = (title, text) => [el('h3', {}, title), text && el('p', { class: 'rf-lead' }, text)];
  const short = (d.short || []).slice(0, 1).map(s => el('p', { class: 'rf-note' }, `${roomName(s.id)} also looks free, but needs to be hired for at least ${hours(s.hours * 60)} at that time.`));
  const foot = [
    d.quiet && el('p', { class: 'rf-note' }, 'We have very little booked that day, so the building may be closed. Our team will let you know.'),
    el('p', { class: 'rf-note' }, 'Charity or community group? ', el('a', { href: '/contact/?about=room' }, 'Ask us about a discount'), '.')
  ];
  let out;
  if (d.result === 'rooms') {
    const n = d.rooms.length;
    out = [head(n === 1 ? '1 room looks free' : `${n} rooms look free`, `${when}. Best match first. This is provisional until our team confirms it.`), grid(a, d.rooms, true),
      d.other.map(o => el('p', { class: 'rf-cheaper' }, `Flexible on time? ${roomName(o.id)} is ${money(o.price.net)} + VAT from ${clock(o.from)} to ${clock(o.to)}. `, press('Choose this time', 'rf-link', () => choose(a, o, true)))), short, foot];
  } else if (d.result === 'full') {
    out = d.other.length
      ? [head('Nothing suitable is free then', `But these times look free on ${longDate(a.date)}. They're provisional until our team confirms.`), grid(a, d.other, true), short, foot]
      : [head('Nothing suitable is free that day', 'Try another date above, or ask our team to help.'), short, askUs(a)];
  } else if (d.result === 'unchecked') {
    const why = d.why === 'far' ? 'Our calendar doesn\'t reach that far ahead yet, so we can\'t tell what\'s free.' : 'We can\'t check what\'s free just now, so please look in the calendar below.';
    out = d.rooms.length ? [head('These rooms would suit you', why), grid(a, d.rooms, false), foot, askUs(a)] : [head('Please ask our team', why), askUs(a)];
  } else if (d.result === 'person') {
    out = [head('Let\'s talk about this one', PERSON[d.why](a, d)), askUs(a)];
  } else {
    out = [head('That time has passed', 'Please choose a later time.')];
  }
  results.replaceChildren(...out.flat(3).filter(Boolean));
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  const a = read();
  tried = true;
  if (!check(a)) return;
  button.disabled = true;
  button.textContent = 'Checking…';
  summary.hidden = true;
  try {
    const q = new URLSearchParams({ date: a.date, from: a.from, to: a.to, people: a.people, for: a.for, needs: a.needs.join(',') });
    const r = await fetch('/api/room-finder?' + q, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(r.status);
    show(a, await r.json());
  } catch (err) {
    results.replaceChildren(el('h3', {}, 'We couldn\'t check that'), el('p', { class: 'rf-lead' }, err.message === '429' ? 'That\'s a lot of searches in a short time. Please wait a minute and try again.' : 'Please try again in a moment, use the calendar below, or ask our team.'), askUs(a));
  }
  results.hidden = false;
  button.disabled = false;
  button.textContent = 'Show me the rooms';
  results.focus({ preventScroll: true });
  results.scrollIntoView({ block: 'start' });
});
/* An answer on screen always matches the questions above it. This happens while
   typing, so nothing moves just as someone presses the button. */
form.addEventListener('input', () => {
  results.hidden = true;
  summary.hidden = true;
  openCalendar();
  if (tried) check(read(), false);
});

/* Keep the price list further down the same as the rates the finder uses */
fetch('/api/room-finder').then(r => (r.ok ? r.json() : null)).then(d => {
  if (d) document.querySelectorAll('[data-rate]').forEach(n => { const rate = d.rates[n.dataset.rate]; if (rate) n.textContent = `${money(rate)} + VAT/hr`; });
}).catch(() => { /* leave the page as it is */ });
