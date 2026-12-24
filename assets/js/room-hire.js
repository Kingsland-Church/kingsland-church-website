/* Kingsland Church — room-hire.js
   The room hire page: runs the room finder (room-finder.js), and shows a room's
   own Hallmaster calendar once it's chosen here or in the "Got a question?" bar. */
import { startFinder, el, clock, longDate, londonToday, minutes } from './room-finder.js';

/* Each room's number in Hallmaster: startRoom in its embed link. A new room needs one. */
const CALENDAR = {
  daniel: 35164, 'joshua-genesis': 37301, john: 37297, samuel: 36380, ruth: 35165, joel: 35166, esther: 35167,
  peter: 37296, mary: 37302, hosea: 36375, amos: 36370, lydia: 37298, tabitha: 37299, martha: 37300
};
const calendarSection = document.getElementById('availability');
const finder = startFinder(document.getElementById('find-your-room'), {
  onChoose: choose,
  onStep(n) {
    /* The calendar for all rooms would only repeat the one in the last step */
    calendarSection.hidden = n === 4;
    document.getElementById('rf-steps').scrollIntoView({ block: 'start' });
  },
  /* Keep the price list further down the same as the rules the finder uses */
  onRates: rates => document.querySelectorAll('[data-rate]').forEach(n => { const rate = rates[n.dataset.rate]; if (rate) n.textContent = `£${rate.toFixed(2)} + VAT/hr`; })
});

/* For people who know what they want: pick a room above the calendar, or press
   "Check availability" on a room. The frame is replaced rather than pointed
   elsewhere, so the browser's Back button still leaves the page. */
const calendarLink = id => `https://v2.hallmaster.co.uk/Scheduler/View/14999?startRoom=${CALENDAR[id] || 0}${id ? '&startView=dayGridMonth&firstDay=1' : ''}`;
const picker = document.getElementById('cal-room');
picker.append(...Object.keys(CALENDAR).map(id => el('option', { value: id }, finder.roomName(id))));
document.getElementById('cal-pick').hidden = false;
function showCalendar(id) {
  picker.value = id;
  const old = document.getElementById('wz-hm-iframe');
  if (old.src === calendarLink(id)) return;
  const frame = old.cloneNode();
  frame.src = calendarLink(id);
  frame.title = id ? `Booking calendar for ${finder.roomName(id)}` : 'Room availability and booking calendar';
  old.replaceWith(frame);
}
picker.addEventListener('change', () => showCalendar(picker.value));
document.querySelectorAll('a[href="#availability"], a[href="#calendar"]').forEach(a => a.addEventListener('click', () => {
  calendarSection.hidden = false;
  const room = a.closest('.rc-card')?.dataset.room;
  if (room) showCalendar(room);
}));

/* The last step: the chosen room's month in Hallmaster. Its links can't open on a
   date or fill in the form, so say exactly where to go and what to press. */
function choose(a, { id, from, to }, checked) {
  const name = finder.roomName(id), today = londonToday();
  const [y, m, d] = a.date.split('-').map(Number);
  const ahead = (y - +today.slice(0, 4)) * 12 + m - +today.slice(5, 7);
  const [day, month] = [{ weekday: 'long', day: 'numeric' }, { month: 'long', year: 'numeric' }].map(o => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d))));
  const frame = el('iframe', { src: calendarLink(id), title: `Booking calendar for ${name}` });
  finder.book.replaceChildren(
    el('div', { class: 'rf-summary' },
      el('h3', { tabindex: '-1' }, `Request ${name}: ${longDate(a.date)}, ${clock(from)} to ${clock(to)}`),
      el('ol', {},
        ahead > 0 && el('li', {}, `Move the calendar on ${ahead} month${ahead === 1 ? '' : 's'}, to `, el('strong', {}, month), '.'),
        el('li', {}, 'Press the + on ', el('strong', {}, day), '.'),
        el('li', {}, 'Fill in the form with your times, ', el('strong', {}, `${clock(from)} to ${clock(to)}`), ', and send it.')),
      el('p', { class: 'rf-note' }, `${checked ? '' : 'We couldn\'t check this date, so please make sure it\'s free. '}It's only booked once our team confirms it.`)),
    el('div', { class: 'wz-avail-embed' }, frame));
  finder.go(4);
}

/* Someone chose a room in the bar: check it again, then show its calendar */
const link = new URLSearchParams(location.search);
if (Object.hasOwn(CALENDAR, link.get('room') || '')) {
  finder.repeat(link).then(found => {
    if (!found) return;
    const { a, d } = found, id = link.get('room');
    const time = k => (/^\d{2}:\d{2}$/.test(link.get(k) || '') ? minutes(link.get(k)) : minutes(a[k === 'start' ? 'from' : 'to']));
    const from = time('start'), to = time('finish');
    const offered = d ? [...(d.rooms || []).map(r => ({ from: minutes(a.from), to: minutes(a.to), ...r })), ...(d.other || []).flatMap(o => (o.rooms ? o.rooms.map(r => ({ ...r, from: o.from, to: o.to })) : [o]))] : [];
    const same = offered.some(r => r.id === id && r.from === from && r.to === to);
    /* Taken since, or a changed link: show what is free instead */
    if (d && d.result !== 'unchecked' && !same) return finder.go(3);
    choose(a, { id, from, to }, !!d && d.result !== 'unchecked');
  });
}
