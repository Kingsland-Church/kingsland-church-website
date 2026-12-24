/* Kingsland Church — room-finder.js
   The room finder, used on /room-hire/ (room-hire.js) and inside the "Got a
   question?" bar (ask.js). Its questions are written once, in /room-hire/.
   The server (worker/room-finder.js) works out which rooms fit, look free and
   what they cost; this only shows its answer. A room is never called booked or
   confirmed here: our team does that in Hallmaster. */
const SHOWN = 3;
const PHONE = '01206 508948';
const NEEDS = { av: 'projector or TV', sound: 'sound system', aircon: 'air conditioning', private: 'private setting', catering: 'café catering' };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const money = n => '£' + n.toFixed(2);

export function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (v !== false && v != null) n.setAttribute(k, v); });
  n.append(...kids.flat().filter(k => k || k === 0));
  return n;
}
const press = (label, cls, act) => { const b = el('button', { type: 'button', class: cls }, label); b.addEventListener('click', act); return b; };
export const clock = m => `${Math.floor(m / 60) % 12 || 12}${m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''}${m < 720 || m === 1440 ? 'am' : 'pm'}`;
export const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3);
const hours = m => { const h = m / 60; return `${+h.toFixed(2)} hour${h === 1 ? '' : 's'}`; };
export const longDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
/* The answers as a web address: for the server, and to carry on in /room-hire/ */
export const asQuery = a => new URLSearchParams({ date: a.date, from: a.from, to: a.to, people: a.people, for: a.for, needs: a.needs.join(',') });

const PERSON = {
  size: a => `${a.people} people is more than our largest room holds, but please talk to us and we'll see how we can help.`,
  closed: a => `We don't usually hire rooms out on a ${longDate(a.date).split(' ')[0].replace(',', '')}, so please ask our team.`,
  hours: (a, d) => `Rooms can be booked from ${clock(d.open[0])} until ${clock(d.open[1])} that day. Please ask our team about other times.`,
  occasion: (a, d) => d.note || 'Our team would like to talk this one through with you.'
};

/* root holds the finder's steps, whose ids start with prefix. source is the page
   with the room cards. onChoose decides what happens once a room is picked. */
export function startFinder(root, { prefix = '', source = document, onStep = () => {}, onRates = () => {}, onChoose }) {
  const $ = id => root.querySelector('#' + prefix + id);
  const form = $('room-finder');
  const results = $('rf-results');
  const book = $('rf-book');
  const button = $('rf-submit');
  const card = id => source.querySelector(`.rc-card[data-room="${id}"]`);
  const roomName = id => card(id)?.querySelector('h3').textContent.trim() || id;
  const facts = id => card(id)?.querySelector('.rc-facts').textContent.trim() || '';
  /* The room chosen, with the times it was offered for */
  const pick = (a, room, checked) => onChoose(a, { id: room.id, from: room.from ?? minutes(a.from), to: room.to ?? minutes(a.to) }, checked);

  const today = londonToday();
  form.elements.date.min = today;

  /* One step at a time: occasion, date, needs, rooms, then the chosen room's calendar */
  const steps = root.querySelectorAll('[data-step]');
  const back = $('rf-back');
  const restart = $('rf-restart');
  let step = 0;
  const label = () => { button.textContent = step === 2 ? 'Show me the rooms' : 'Next'; };
  function go(n) {
    step = n;
    steps.forEach((s, i) => { s.hidden = i !== n; });
    form.hidden = n > 2;
    $('rf-steps').querySelectorAll('li').forEach((li, i) => {
      li.classList.toggle('done', i < n);
      if (i === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    $('rf-nav').hidden = n === 0;
    restart.hidden = n < 3;
    if (n < 4) book.replaceChildren();
    label();
    steps[n].querySelector('legend, h3').focus({ preventScroll: true });
    onStep(n);
  }
  back.addEventListener('click', () => go(step - 1));
  restart.addEventListener('click', () => { form.reset(); offerTimes(); go(0); });
  /* A tap on an occasion moves on. With a keyboard, the arrows only choose and Next moves on. */
  form.addEventListener('click', e => { if (step === 0 && e.target.name === 'for' && e.detail > 0) go(1); });

  function read() {
    const f = new FormData(form);
    const chosen = form.querySelector('[name=for]:checked')?.closest('label');
    return {
      for: f.get('for') || '', occasion: chosen ? chosen.lastChild.textContent.trim() : '',
      date: f.get('date'), from: f.get('from') || '', to: f.get('to') || '', people: String(f.get('people')).trim(), needs: f.getAll('needs')
    };
  }

  /* Say what's missing in words, next to the question */
  let tried = false;
  function check(a, move = true) {
    const bad = step === 0 ? (!a.for && ['for', 'Please choose the closest match.'])
      : step > 1 ? null
      : !a.date ? ['date', 'Please choose a date.']
      : a.date < today ? ['date', 'That date has passed. Please choose another.']
      : closedOn(a.date) ? ['date', `We don't hire out rooms on ${DAYS[weekday(a.date)]}s. Please choose another day, or call us on ${PHONE}.`]
      : !a.from ? ['from', 'Please choose a start time.']
      : !a.to ? ['to', 'Please choose a finish time.']
      : a.to <= a.from ? ['to', 'The finish time needs to be after the start time.']
      : !(/^\d{1,4}$/.test(a.people) && +a.people) ? ['people', 'Please tell us how many people are coming.'] : null;
    const say = (id, text) => { const n = $(id); n.textContent = text || ''; n.hidden = !text; };
    say('rf-for-problem', step === 0 && bad && bad[1]);
    say('rf-when-problem', step === 1 && bad && bad[1]);
    ['date', 'from', 'to', 'people'].forEach(k => form.elements[k].setAttribute('aria-invalid', String(!!bad && bad[0] === k)));
    if (bad && move) form.querySelector(`[name=${bad[0]}]`).focus();
    return !bad;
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

  function roomCard(a, room, checked) {
    const from = room.from ?? minutes(a.from), to = room.to ?? minutes(a.to);
    return el('article', { class: 'wz-room-card' },
      el(room.from != null ? 'h5' : 'h4', { class: 'wz-room-name' }, roomName(room.id)),
      el('p', { class: 'rf-facts' }, facts(room.id)),
      room.missing.length > 0 && el('p', { class: 'rf-missing' }, 'Not listed for this room: ' + room.missing.map(n => NEEDS[n]).join(', ')),
      el('p', { class: 'rf-price' }, room.price ? [el('strong', {}, `${money(room.price.net)} + VAT`), el('span', {}, `${money(room.price.total)} in total for ${hours(to - from)}`)] : [el('strong', {}, 'Price on request'), el('span', {}, 'Our team will confirm it')]),
      press(`Choose ${roomName(room.id)}${room.from != null ? ' at ' + clock(from) : ''}`, 'btn btn-primary btn-sm', () => pick(a, room, checked)));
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

  function show(a, d) {
    const when = `${longDate(a.date)}, ${clock(minutes(a.from))} to ${clock(minutes(a.to))}`;
    const head = (title, text) => [el('h3', { tabindex: '-1' }, title), text && el('p', { class: 'rf-lead' }, text)];
    const short = (d.short || []).slice(0, 1).map(s => el('p', { class: 'rf-note' }, `${roomName(s.id)}${d.result === 'rooms' ? ' also looks free' : ' isn\'t booked then'}, but needs to be hired for at least ${hours(s.hours * 60)} at that time.`));
    const foot = [
      d.quiet && el('p', { class: 'rf-note' }, 'We have very little booked that day, so the building may be closed. Our team will let you know.'),
      el('p', { class: 'rf-note' }, 'Charity or community group? ', el('a', { href: '/contact/?about=room' }, 'Ask us about a discount'), '.')
    ];
    const asked = `${clock(minutes(a.from))} to ${clock(minutes(a.to))}`;
    const none = `No room for ${+a.people === 1 ? '1 person' : a.people + ' people'} is free`;
    let out;
    if (d.result === 'rooms') {
      const n = d.rooms.length;
      out = [head(n === 1 ? '1 room looks free' : `${n} rooms look free`, `${when}. Best match first. This is provisional until our team confirms it.`), grid(a, d.rooms, true),
        d.other.map(o => el('p', { class: 'rf-cheaper' }, `Flexible on time? ${roomName(o.id)} is ${money(o.price.net)} + VAT from ${clock(o.from)} to ${clock(o.to)}. `, press('Choose this time', 'rf-link', () => pick(a, o, true)))), short, foot];
    } else if (d.result === 'full') {
      out = d.other.length
        ? [head(`${none} from ${asked}`, `You could move to a different time on ${longDate(a.date)}. The times below look free, but are provisional until our team confirms.`), d.other.map(o => [
          el('h4', { class: 'rf-time' }, el('span', {}, 'Different time'), `${clock(o.from)} to ${clock(o.to)}`),
          grid(a, o.rooms.map(r => ({ ...r, from: o.from, to: o.to })), true)]), short, foot]
        : [head(`${none} for that long on ${longDate(a.date)}`, 'Go back to try another date, or ask our team to help.'), short, askUs(a)];
    } else if (d.result === 'unchecked') {
      const why = d.why === 'far' ? 'Our calendar doesn\'t reach that far ahead yet, so we can\'t tell what\'s free.' : 'We can\'t check what\'s free just now, so please choose a room and look in its calendar.';
      out = d.rooms.length ? [head('These rooms would suit you', why), grid(a, d.rooms, false), foot, askUs(a)] : [head('Please ask our team', why), askUs(a)];
    } else if (d.result === 'person') {
      out = [head('Let\'s talk about this one', PERSON[d.why](a, d)), askUs(a)];
    } else {
      out = [head('That time has passed', 'Please choose a later time.')];
    }
    results.replaceChildren(...out.flat(3).filter(Boolean));
  }

  async function search(a) {
    button.disabled = true;
    button.textContent = 'Checking…';
    let d = null;
    try {
      const r = await fetch('/api/room-finder?' + asQuery(a), { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(r.status);
      d = await r.json();
      show(a, d);
    } catch (err) {
      results.replaceChildren(el('h3', { tabindex: '-1' }, 'We couldn\'t check that'), el('p', { class: 'rf-lead' }, err.message === '429' ? 'That\'s a lot of searches in a short time. Please wait a minute and try again.' : 'Please try again in a moment, use the calendar on this website, or ask our team.'), askUs(a));
    }
    button.disabled = false;
    return d;
  }
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const a = read();
    tried = true;
    if (!check(a)) return;
    tried = false;
    if (step < 2) return go(step + 1);
    await search(a);
    go(3);
  });
  /* This happens while typing, so nothing moves just as someone presses the button */
  form.addEventListener('input', e => {
    if (/^(date|from)$/.test(e.target.name)) offerTimes();
    if (tried || closedOn(form.elements.date.value)) check(read(), false);
    else if (e.target.name === 'date') $('rf-when-problem').hidden = true;
  });

  /* Offer only the times rooms can be hired on the chosen day. Until a date is
     chosen, or if the hours can't be loaded, more are offered and the server checks. */
  let openHours = null;
  const SLOTS = [...form.elements.from.options].filter(o => o.value).map(o => [o.value, o.text]);
  const weekday = date => new Date(date + 'T12:00:00Z').getUTCDay();
  const closedOn = date => !!(openHours && date && !openHours[weekday(date)]);
  function offerTimes() {
    if (!openHours) return;
    const { date, from, to } = form.elements;
    const days = date.value ? [openHours[weekday(date.value)]].filter(Boolean) : openHours.filter(Boolean);
    const open = Math.min(...days.map(d => d[0])), close = Math.max(...days.map(d => d[1]));
    const fill = (select, ok) => {
      const was = select.value;
      select.replaceChildren(el('option', { value: '' }, 'Choose'), ...SLOTS.filter(([t]) => ok(minutes(t))).map(([t, text]) => el('option', { value: t }, text)));
      select.value = was;
      if (select.selectedIndex < 0) select.value = '';
      select.disabled = !days.length;
    };
    fill(from, t => t >= open && t < close);
    fill(to, t => t > (from.value ? minutes(from.value) : open) && t <= close);
    $('rf-times-note').textContent = (date.value && days.length ? `Rooms can be booked from ${clock(open)} until ${clock(close)} that day. ` : '') + 'Please include the time you need for setting up and clearing away.';
  }

  const ready = fetch('/api/room-finder').then(r => (r.ok ? r.json() : null)).then(d => {
    if (!d) return;
    onRates(d.rates);
    openHours = d.hours;
    offerTimes();
  }).catch(() => { /* leave the page as it is */ });

  return {
    form, book, go, roomName,
    /* Fill in the answers someone gave in the bar and check them again */
    async repeat(q) {
      await ready;
      for (const k of ['for', 'date', 'from', 'people']) form.elements[k].value = q.get(k) || '';
      offerTimes();
      form.elements.to.value = q.get('to') || '';
      const needs = (q.get('needs') || '').split(',');
      form.querySelectorAll('[name=needs]').forEach(n => { n.checked = needs.includes(n.value); });
      const a = read();
      if (!a.for || !a.date || a.date < today || closedOn(a.date) || !a.from || a.to <= a.from || !+a.people) return null;
      const d = await search(a);
      return { a, d };
    }
  };
}
