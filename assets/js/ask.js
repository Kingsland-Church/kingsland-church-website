/* Kingsland Church — ask.js
   The "Got a question?" bar on every page. It opens upwards as someone types,
   then answers from the written answers in ask-answers.js. Community groups
   and church events are looked up live, so those lists only live in one place.
   What people type in the bar stays in their browser: it isn't sent or saved.
   Two tools open inside it: the room finder (room-finder.js) and the AI assistant,
   which is Pastors.ai's own page in a frame. It isn't loaded until someone opens it,
   and what they type there goes to Pastors.ai. */
import { ANSWERS, STARTERS, PHONE, EMAIL } from './ask-answers.js';
import { answer, rank, urgent, smallTalk, entryFrom, clean } from './ask-match.js';
import { FEED, readEvents, weeklyBetween, onToday, endOf, londonDay, clock, noticeFor } from './church-calendar.js';

const GROUPS = '/community-centre/groups/';
const HOLIDAYS = /christmas|carol|nativity|new year|advent|crib|epiphany/i;
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' });

/* Build an element; text always goes in as text, never as HTML */
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === false || v == null) return;
    if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
  });
  n.append(...kids.filter(Boolean));
  return n;
}
const link = ([text, href]) => el('a', { href, text, ...(/^https?:/.test(href) ? { target: '_blank', rel: 'noopener' } : {}) });

/* ---------- The bar ---------- */
const log = el('div', { class: 'ask-log', role: 'log', 'aria-label': 'Questions and answers' });
const more = el('div', { class: 'ask-more' });
const scroll = el('div', { class: 'ask-scroll' }, log, more);
const close = el('button', { type: 'button', class: 'ask-close', 'aria-label': 'Close', text: '×' });
const back = el('button', { type: 'button', class: 'ask-back', 'aria-label': 'Back to questions', text: '←', hidden: true });
const title = el('strong', { text: 'How can we help?', tabindex: '-1' });
const panel = el('div', { class: 'ask-panel', id: 'ask-panel' },
  el('div', { class: 'ask-inner' }, el('div', { class: 'ask-head' }, back, title, close), scroll));
const box = el('textarea', { rows: '1', placeholder: 'Got a question?', 'aria-label': 'Got a question? Type it here', enterkeyhint: 'send', maxlength: '300', autocomplete: 'off' });
const send = el('button', { type: 'submit', class: 'ask-send', 'aria-label': 'Ask' });
send.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const form = el('form', { class: 'ask-form' }, box, send);
const bar = el('section', { class: 'ask', 'aria-label': 'Ask a question' }, panel, form);

function open() {
  if (bar.classList.contains('open')) return;
  bar.classList.add('open');
  bar.classList.remove('tucked');
  load();
  suggest();
}
function shut() {
  bar.classList.remove('open');
  if (tool) leave();                                              // so the bar is ready for a question again
}

/* ---------- Tools: each takes over the panel, and keeps its place when left ---------- */
const ASSISTANT = 'https://pastors.ai';
const TOOLS = {
  rooms: { title: 'Find a room', resume: 'Carry on finding a room', make: makeRooms },
  assistant: { title: 'AI assistant', resume: 'Go back to the AI assistant', make: makeAssistant }
};
let tool = null;

function use(name, asked) {
  const t = TOOLS[name];
  if (!t.box) {
    t.box = el('div', { class: 'ask-tool ask-' + name });
    scroll.after(t.box);
    t.make(t);
  }
  open();
  if (tool) TOOLS[tool].box.hidden = true;
  tool = name;
  bar.classList.add('using');
  scroll.hidden = true;
  t.box.hidden = back.hidden = false;
  title.textContent = t.title;
  if (t.asked) t.asked(asked || '');
  title.focus({ preventScroll: true });
}
function leave() {
  TOOLS[tool].box.hidden = back.hidden = true;
  tool = null;
  bar.classList.remove('using');
  scroll.hidden = false;
  title.textContent = 'How can we help?';
  suggest();
}
back.addEventListener('click', () => { leave(); box.focus({ preventScroll: true }); });

/* The room finder: the same steps as /room-hire/, copied from that page */
async function makeRooms(t) {
  let people = '';
  t.asked = text => { people = (/\b(\d{1,4}) ?(people|persons?|guests|adults|children|kids|of us|seats)\b/i.exec(text) || [])[1] || people; };
  t.box.replaceChildren(el('p', { text: 'Loading the room finder…' }));
  try {
    const [{ startFinder, asQuery }, html] = await Promise.all([import('./room-finder.js'), get('/room-hire/', r => r.text()), styles('/assets/css/rooms.css')]);
    const page = new DOMParser().parseFromString(html, 'text/html');
    const holder = el('div', {});
    const copy = ['.rf-skip', '#rf-steps', '#rf-nav', '#room-finder', '#rf-results', '#rf-book'].map(s => document.importNode(page.querySelector(s), true));
    holder.append(...copy);
    /* Its own ids, as /room-hire/ has the finder on the page too */
    holder.querySelectorAll('[id]').forEach(n => { n.id = 'ask-' + n.id; });
    holder.querySelectorAll('[for]').forEach(n => n.setAttribute('for', 'ask-' + n.getAttribute('for')));
    holder.querySelectorAll('[aria-describedby]').forEach(n => n.setAttribute('aria-describedby', n.getAttribute('aria-describedby').replace(/\S+/g, 'ask-$&')));
    holder.querySelector('.rf-skip a').href = '/room-hire/#calendar';
    const finder = startFinder(holder, {
      prefix: 'ask-', source: page,
      onStep: n => { copy[0].hidden = n > 0; t.box.scrollTop = 0; },
      /* The calendar needs a full page, so the last step is on /room-hire/ */
      onChoose: (a, room) => {
        const q = asQuery(a), time = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
        q.set('room', room.id); q.set('start', time(room.from)); q.set('finish', time(room.to));
        const to = '/room-hire/?' + q + '#find-your-room';
        if (location.pathname + location.search + location.hash === to) location.reload(); else location.assign(to);
      }
    });
    t.asked = text => {
      const n = (/\b(\d{1,4}) ?(people|persons?|guests|adults|children|kids|of us|seats)\b/i.exec(text) || [])[1];
      if (n) finder.form.elements.people.value = n;
    };
    t.asked(people + ' people');
    t.box.replaceChildren(holder);
  } catch (err) {
    t.box.replaceChildren(el('p', { text: 'We can\'t load the room finder just now. You can use it on our room hire page, or call us.' }), el('div', { class: 'ask-links' }, link(['Room hire page', '/room-hire/#find-your-room']), link(PHONE)));
    t.box = null;                                                 // try again next time
  }
}
function styles(href) {
  if (document.querySelector(`link[rel=stylesheet][href^="${href}"]`)) return null;
  return new Promise(done => {
    const css = el('link', { rel: 'stylesheet', href });
    css.onload = css.onerror = done;
    document.head.append(css);
  });
}

/* The AI assistant. Its frame can't be handed a question, so offer it to copy. */
function makeAssistant(t) {
  const words = el('span', {});
  const copy = el('button', { type: 'button', class: 'ask-copy', text: 'Copy' });
  const yours = el('p', { class: 'ask-yours', hidden: true }, el('b', { text: 'Your question: ' }), words, copy);
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(words.textContent); copy.textContent = 'Copied. Now paste it below'; }
    catch (err) { getSelection().selectAllChildren(words); }
  });
  t.asked = text => { if (text) { words.textContent = text; copy.textContent = 'Copy'; yours.hidden = false; } };
  t.box.append(
    el('p', { class: 'ask-small' }, 'Answers are written by AI from our sermons and website, so they can be wrong. What you type goes to Pastors.ai, so please leave out private details. In a crisis, call ', link(['999', 'tel:999']), ' or Samaritans on ', link(['116 123', 'tel:116123']), '.'),
    yours,
    el('iframe', { src: ASSISTANT + '/widget/@kingslandcolchester/1', title: 'Kingsland AI assistant, by Pastors.ai', sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox' }));
}
/* The arrow at the top of the assistant's own page closes it */
window.addEventListener('message', e => {
  if (e.origin === ASSISTANT && tool === 'assistant' && e.data && e.data.type === 'pastorsai:close') { leave(); box.focus({ preventScroll: true }); }
});

/* ---------- Live lookups, fetched once when the bar is first used ---------- */
let groups = [], events = null, loading = null;

async function get(url, read) {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return read(r);
}
function load() {
  return loading || (loading = Promise.allSettled([
    get(GROUPS, r => r.text()).then(html => {
      const page = new DOMParser().parseFromString(html, 'text/html');
      groups = [...page.querySelectorAll('.gd-card')].map(card => {
        const part = s => { const n = card.querySelector(s); return n ? n.textContent.trim() : ''; };
        const facts = {};
        card.querySelectorAll('.gd-facts > div').forEach(d => { facts[d.querySelector('dt').textContent] = d.querySelector('dd').textContent; });
        const item = { group: true, name: part('h3'), when: facts.When || '', who: facts["Who it's for"] || '' };
        return entryFrom(item, item.name, [part('.gd-aka'), part('.gd-about'), part('.gd-tag'), item.who].join(' '));
      });
    }),
    get(FEED, r => r.json()).then(data => { events = readEvents(data).filter(e => !e.cancelled); })
  ]).then(() => { if (events === null) loading = null; }));      // try events again next time
}


function groupAnswer(found) {
  return {
    q: found.length === 1 ? 'Tell me about ' + found[0].name : 'Which community groups might suit me?',
    a: found.length === 1 ? 'This group meets at Kingsland. It\'s run independently, so please contact them directly.' : 'These groups meet at Kingsland. They\'re run independently, so please contact them directly.',
    list: found.map(g => ({ name: g.name, note: g.when, href: GROUPS + '?q=' + encodeURIComponent(g.name) })),
    links: [['All community groups', GROUPS]]
  };
}
function eventAnswer(found) {
  return { q: 'When is ' + found[0].name + '?', a: 'Here\'s what\'s in the church diary:', list: found.slice(0, 3).map(eventRow), links: [['See all events', '/events/']], notice: true };
}
const eventRow = e => ({ name: e.name, href: e.url, note: DAY.format(e.start) + (e.allDay ? '' : ', ' + clock(e.start) + (e.end && londonDay(e.end) === londonDay(e.start) ? ' to ' + clock(e.end) : '')) });

/* An event asked for by its name, e.g. "when is Free To Be Me" */
function namedEvents(text) {
  const asked = ' ' + clean(text) + ' ', now = new Date();
  return (events || []).filter(e => endOf(e) > now && clean(e.name).length > 3 && asked.includes(' ' + clean(e.name) + ' '));
}

/* Written answers plus any community groups that fit at least as well */
function lookup(text) {
  const plain = answer(text);
  if (plain.kind === 'urgent' || plain.kind === 'talk') return plain;
  const named = namedEvents(text);
  if (named.length) return { kind: 'answer', item: eventAnswer(named), also: [] };
  const fits = rank(text, groups).filter(r => r.item.group);
  const best = fits[0] ? fits[0].score : 0;
  if (best < .5) return plain;
  const item = groupAnswer(fits.filter(r => r.score >= best * .75).slice(0, 4).map(r => r.item));
  const top = rank(text)[0];
  if (plain.kind === 'answer' && top.score >= best) return { ...plain, also: [item, ...plain.also].slice(0, 2) };
  return { kind: 'answer', item, also: plain.kind === 'answer' ? [plain.item] : [] };
}

/* ---------- Answers ---------- */
function liveList(kind) {
  const now = new Date();
  if (kind === 'today') return onToday(events || [], now);
  if (kind === 'christmas') return (events || []).filter(e => endOf(e) > now && HOLIDAYS.test(e.name)).slice(0, 6);
  const seen = new Set();                                         // one row for each repeating event
  return weeklyBetween(now, 7).concat(events || []).filter(e => endOf(e) > now).sort((a, b) => a.start - b.start)
    .filter(e => !seen.has(e.name) && seen.add(e.name)).slice(0, 6);
}

const toolButton = ([text, name], asked) => {
  const b = el('button', { type: 'button', text });
  b.addEventListener('click', () => use(name, asked));
  return b;
};

function reply(item, cls, asked) {
  let lines = [].concat(item.a), list = item.list || [];
  if (item.live) {
    list = liveList(item.live).map(eventRow);
    if (item.live === 'today' && !list.length) lines = ['There\'s nothing more in the church diary today.'];
    if (item.live === 'christmas' && list.length) lines = [lines[0], 'Here\'s what else is in the church diary:'];
    if (events === null) lines.push('I can\'t load special events right now, so please check the events page too.');
  }
  const note = item.notice && noticeFor(new Date());
  return el('div', { class: 'ask-reply' + (cls ? ' ' + cls : '') },
    ...lines.map(text => el('p', { text })),
    list.length ? el('ul', {}, ...list.map(x => el('li', {}, link([x.name, x.href]), x.note && el('span', { text: x.note })))) : null,
    note && el('p', { class: 'ask-note', text: note.text }),
    item.links && el('div', { class: 'ask-links' }, ...(item.open || []).map(o => toolButton(o, asked)), ...item.links.map(link)));
}

function questions(title, items) {
  more.replaceChildren(...(items.length ? [el('h2', { text: title }), ...items.map(item => {
    const b = el('button', { type: 'button', text: item.q });
    b.addEventListener('click', () => ask(item.q, item));
    return b;
  })] : []));
}
const starters = () => STARTERS.map(id => ANSWERS.find(a => a.id === id));

/* While typing: show questions we can answer, or urgent help straight away */
function suggest() {
  const text = box.value.trim();
  const help = text && urgent(text);
  if (help) { more.replaceChildren(reply(help, 'urgent')); return; }
  if (!text) {
    questions('People often ask', log.childElementCount ? [] : starters());
    more.prepend(...Object.entries(TOOLS).filter(([, t]) => t.box).map(([name, t]) => toolButton([t.resume, name])));
    return;
  }
  if (smallTalk(text)) { more.replaceChildren(); return; }
  const seen = new Set(), items = [];
  const found = lookup(text);
  if (found.item) items.push(found.item);
  rank(text, [], true).filter(r => r.score > .3).forEach(r => items.push(r.item));
  questions('Is this your question?', items.concat(found.also).filter(i => i.q && !seen.has(i.q) && seen.add(i.q)).slice(0, 3));
  if (!more.childElementCount) more.append(el('h2', { text: 'Press the arrow when you\'re ready.' }));
}

let turn = 0;
async function ask(text, chosen) {
  text = text.trim();
  if (!text) { box.focus(); return; }
  const mine = ++turn;
  open();
  box.value = '';
  grow();
  more.replaceChildren();
  const you = el('p', { class: 'ask-you', text });
  log.append(you);
  const quick = !chosen && urgent(text);
  if (!quick) await Promise.race([load(), new Promise(done => setTimeout(done, 2500))]);
  const found = chosen ? { kind: 'answer', item: chosen, also: [] } : lookup(text);

  let out;
  if (found.item) out = reply(found.item, found.kind === 'urgent' && 'urgent', chosen ? '' : text);
  else {
    const mail = EMAIL[1] + '?subject=' + encodeURIComponent('Question from the website') + '&body=' + encodeURIComponent(text);
    out = reply({
      a: found.kind === 'maybe' ? 'I\'m not certain what you need. One of the questions below might help, or the office will be happy to.' : 'I don\'t have an answer to that one. Our AI assistant might, from our sermons and website, or the office will be happy to help. They\'re in Monday to Friday, 9am to 5pm.',
      open: found.kind === 'maybe' ? [] : [['Ask our AI assistant', 'assistant']],
      links: [PHONE, [EMAIL[0], mail]]
    }, '', text);
  }
  you.after(out);
  if (mine === turn) {
    const talk = found.kind === 'talk' && found.item.starters;
    questions(talk ? 'People often ask' : found.kind === 'maybe' ? 'Did you mean' : 'You might also want to know', talk ? starters() : found.also.filter(i => i.q));
    if (found.item && found.item.go) use(found.item.go, text);
    scroll.scrollTop += you.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 4;
  }
}

/* ---------- Typing, opening and closing ---------- */
function grow() {
  box.style.height = '';
  if (box.scrollHeight > 46) box.style.height = Math.min(box.scrollHeight, 120) + 'px';
}
let wait;
box.addEventListener('input', () => { open(); grow(); clearTimeout(wait); wait = setTimeout(suggest, 120); });
box.addEventListener('focus', () => { load(); if (log.childElementCount) open(); });
box.addEventListener('click', open);
box.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); clearTimeout(wait); ask(box.value); }
});
form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(wait); if (box.value.trim()) ask(box.value); else { open(); box.focus(); } });
close.addEventListener('click', () => { shut(); send.focus({ preventScroll: true }); });
bar.addEventListener('keydown', e => { if (e.key === 'Escape') { shut(); if (document.activeElement !== box) send.focus({ preventScroll: true }); } });
document.addEventListener('pointerdown', e => { if (!bar.contains(e.target)) shut(); });
log.addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.origin === location.origin) shut(); });

/* On phones, slip out of the way while scrolling down and return on the way up */
let lastY = window.scrollY;
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  if (Math.abs(y - lastY) < 12) return;
  const end = y + window.innerHeight > document.documentElement.scrollHeight - 160;
  bar.classList.toggle('tucked', window.innerWidth <= 640 && y > lastY && y > 200 && !end && !bar.contains(document.activeElement));
  lastY = y;
}, { passive: true });

/* Stay above the on-screen keyboard */
if (window.visualViewport) {
  const fit = () => {
    const v = window.visualViewport;
    if (v.scale > 1.05) return;                                   // zoomed in: leave it alone
    bar.style.setProperty('--ask-lift', Math.max(0, window.innerHeight - v.height - v.offsetTop) + 'px');
    bar.style.setProperty('--ask-room', v.height + 'px');
  };
  window.visualViewport.addEventListener('resize', fit);
  window.visualViewport.addEventListener('scroll', fit);
  fit();
}

document.documentElement.classList.add('has-ask');
document.body.append(bar);
