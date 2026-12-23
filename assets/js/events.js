/* Kingsland Church — events.js
   Countdown · live stream · What's on today · event cards · calendar buttons.
   Service times and holiday changes live in church-calendar.js. */
import { FEED, VENUE, YOUTUBE, WEEKLY, readEvents, groupEvents, weeklyBetween, nextSunday, onToday, endOf, londonDay, clock, noticeFor, streamState } from './church-calendar.js';

const $ = id => document.getElementById(id);
const fmt = o => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o });
const DAY = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const SHORT_DAY = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const LONG_DAY = fmt({ day: 'numeric', month: 'long' });
const NUM = fmt({ day: 'numeric' });
const MONTH = fmt({ month: 'short' });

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
const outside = url => (/^https?:/.test(url) ? { href: url, target: '_blank', rel: 'noopener' } : { href: url });
const timeText = e => (e.allDay ? 'All day' : clock(e.start) + (e.end && londonDay(e.end) === londonDay(e.start) ? ' to ' + clock(e.end) : ''));

/* ============ Calendar buttons ============ */
let openMenu = null;
function closeMenu(focus) {
  if (!openMenu) return;
  const { btn, menu, host } = openMenu;
  openMenu = null;
  menu.hidden = true;
  btn.setAttribute('aria-expanded', 'false');
  if (host) host.classList.remove('cal-open');
  if (focus) btn.focus();
}
document.addEventListener('click', e => { if (openMenu && !openMenu.menu.parentNode.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(true); });

function calendarButton(label, describe, links, cls) {
  const menu = el('div', { class: 'cal-menu', hidden: true }, ...links);
  const btn = el('button', { type: 'button', class: cls || 'cal-btn', 'aria-expanded': 'false', 'aria-label': describe ? label + ': ' + describe : null, text: label });
  btn.addEventListener('click', () => {
    const wasOpen = openMenu && openMenu.btn === btn;
    closeMenu();
    if (wasOpen) return;
    const host = btn.closest('.ecard, .card, .now-panel');
    if (host) host.classList.add('cal-open');
    menu.hidden = false;
    menu.classList.remove('from-right');
    if (menu.getBoundingClientRect().right > document.documentElement.clientWidth - 8) menu.classList.add('from-right');
    btn.setAttribute('aria-expanded', 'true');
    openMenu = { btn, menu, host };
  });
  menu.addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
  return el('div', { class: 'cal' }, btn, menu);
}

function googleLink(e) {
  const stamp = d => d.toISOString().replace(/[-:]|\.\d+/g, '');
  const day = d => londonDay(d).replace(/-/g, '');
  const dates = e.allDay
    ? day(e.start) + '/' + day(new Date((e.end || e.start).getTime() + (e.end ? 0 : 864e5) + 1000))
    : stamp(e.start) + '/' + stamp(e.end || e.start);
  const page = new URL(e.url, location.origin).href;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.name, dates, ctz: 'Europe/London', location: e.location || VENUE, details: page });
  if (e.kind === 'weekly') q.set('recur', 'RRULE:FREQ=WEEKLY');
  return 'https://calendar.google.com/calendar/render?' + q;
}

function addButton(e, label) {
  const file = '/calendar/' + e.kind + '/' + encodeURIComponent(e.id) + '.ics';
  return calendarButton(label || 'Add to calendar', e.name + ', ' + SHORT_DAY.format(e.start), [
    el('a', { ...outside(googleLink(e)), text: 'Google Calendar' }),
    el('a', { href: file, text: 'Apple, Outlook or other' })
  ]);
}

function subscribeButton(slot) {
  const feed = location.host + '/calendar/events.ics';
  const web = 'webcal://' + feed;
  const copy = el('button', { type: 'button', text: 'Copy the link' });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText('https://' + feed); copy.textContent = 'Link copied'; }
    catch (err) { window.prompt('Copy this link into your calendar app:', 'https://' + feed); }
  });
  slot.replaceChildren(calendarButton('Subscribe to church events', '', [
    el('a', { href: web, text: 'Apple Calendar' }),
    el('a', { ...outside('https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(web)), text: 'Google Calendar' }),
    el('a', { ...outside('https://outlook.live.com/calendar/0/addfromweb?url=' + encodeURIComponent('https://' + feed) + '&name=' + encodeURIComponent('Kingsland Church events')), text: 'Outlook.com' }),
    copy
  ], 'btn btn-primary'));
}

/* <div data-weekly="remix"> or several ids separated by spaces */
function weeklyButtons() {
  document.querySelectorAll('[data-weekly]').forEach(slot => {
    const ids = slot.dataset.weekly.split(' ');
    const now = new Date();
    ids.forEach(id => {
      const w = WEEKLY.find(x => x.id === id);
      const next = weeklyBetween(now, 60).find(x => x.id === id && x.start > now);
      if (w && next) slot.append(addButton(next, ids.length > 1 ? '+ ' + clock(next.start) : ''));
    });
  });
}

/* ============ Cards ============ */
function card(e, opts = {}) {
  const cat = opts.category;
  return el('article', { class: 'ecard' },
    el('span', { class: 'date' }, el('span', { class: 'd', text: NUM.format(e.start) }), el('span', { class: 'mo', text: MONTH.format(e.start) })),
    cat && (() => {
      const dot = el('span', { class: 'dot', 'aria-hidden': 'true' });
      dot.style.background = cat.color;
      return el('p', { class: 'ecard-cat' }, dot, cat.name);
    })(),
    el('h3', {}, el('a', { ...outside(e.url), text: e.name })),
    el('p', { class: 'ecard-when', text: fmt({ weekday: 'long' }).format(e.start) + ', ' + timeText(e) }),
    opts.more > 0 && el('p', { text: 'And ' + opts.more + ' more date' + (opts.more === 1 ? '' : 's') }),
    opts.dates && opts.dates.length > 0 && el('details', { class: 'ecard-dates' },
      el('summary', { text: opts.dates.length + ' more date' + (opts.dates.length === 1 ? '' : 's') + ', until ' + LONG_DAY.format(opts.dates.at(-1).start) }),
      el('ul', {}, ...opts.dates.map(d => el('li', {}, el('a', { ...outside(d.url), text: SHORT_DAY.format(d.start) + ', ' + timeText(d) }), d.cancelled ? ' (cancelled)' : '')))),
    e.place && el('p', { class: 'ecard-location', text: '📍 ' + e.place }),
    el('div', { class: 'ecard-actions' },
      e.cancelled ? el('strong', { text: 'Cancelled' }) : addButton(e),
      !e.cancelled && e.signup && el('a', { class: 'ecard-signup', ...outside(e.url), 'aria-label': 'Sign up for ' + e.name, text: 'Sign up →' })));
}

/* ============ Home page ============ */
let check = null; // latest answer from /api/live.json

function countdown() {
  const now = new Date();
  const next = nextSunday(now);
  if (!next) return;
  const stream = streamState(now, check);
  const live = stream.state === 'live';
  const on = live || next.start <= now;
  showStream(stream);
  $('now-label').textContent = live ? 'Live now' : on ? 'On now' : 'Next Sunday service';
  $('now-label').classList.toggle('is-live', live);
  $('now-when').textContent = live ? (stream.service ? 'Our ' + clock(stream.service.start) + ' service is live' : 'We\'re live on YouTube')
    : on ? 'Our ' + clock(next.start) + ' service is on now' : DAY.format(next.start) + ', ' + clock(next.start);
  $('now-clock').hidden = on;
  $('now-live').hidden = !(next.start <= now);
  if (!on) {
    const mins = Math.ceil((next.start - now) / 6e4);
    const parts = { days: Math.floor(mins / 1440), hours: Math.floor(mins / 60) % 24, minutes: mins % 60 };
    Object.entries(parts).forEach(([k, v]) => {
      $('now-' + k).textContent = v;
      $('now-' + k).nextElementSibling.textContent = v === 1 ? k.slice(0, -1) : k;
    });
  }
  heroTimes(now, next);
  const slot = $('now-add');
  if (slot.dataset.id !== next.id) {
    slot.dataset.id = next.id;
    const add = weeklyBetween(now, 60).find(w => w.id === next.id && w.start > now);
    slot.replaceChildren(...(add ? [addButton(add)] : []));
  }
  const notice = noticeFor(now) || noticeFor(next.start);
  $('now-notice').hidden = !notice;
  $('now-notice').textContent = notice ? notice.text : '';
}

/* The card at the top: every service still to come on the next Sunday with one */
function heroTimes(now, next) {
  const day = londonDay(next.start);
  const list = weeklyBetween(now, 60).filter(w => w.sunday && londonDay(w.start) === day && endOf(w) > now);
  const today = day === londonDay(now);
  $('hero-when').textContent = (today ? 'Today, ' : next.start - now < 7 * 864e5 ? 'This Sunday, ' : 'Sunday ') + fmt({ day: 'numeric', month: 'long' }).format(next.start);
  const times = list.map(w => (w.start <= now ? 'On now' : clock(w.start)));
  if ($('hero-times').textContent !== times.join('')) $('hero-times').replaceChildren(...times.map(text => el('li', { text })));
  const notice = noticeFor(next.start);
  $('hero-notice').hidden = !notice;
  $('hero-notice').textContent = notice ? notice.text : '';
}

/* Live: a picture that turns into the YouTube player when pressed, so nothing
   loads from the player until someone wants it. Otherwise just a link. */
function showStream({ state, id }) {
  const player = $('now-player'), link = $('now-watch');
  const playing = player.querySelector('iframe');
  if (state === 'live' && player.dataset.id !== id) {
    player.dataset.id = id;
    const btn = el('button', { type: 'button', class: 'now-play', 'aria-label': 'Watch the live stream here' },
      el('img', { src: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg', alt: '' }),
      el('span', { text: '▶ Watch live' }));
    btn.addEventListener('click', () => {
      const f = el('iframe', {
        src: 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1', title: 'Kingsland Church live stream',
        allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin'
      });
      player.replaceChildren(f);
      f.focus();
    });
    player.replaceChildren(btn);
  }
  // Never take the player away from someone who is watching
  player.hidden = state !== 'live' && !playing;
  link.href = state === 'live' ? 'https://www.youtube.com/watch?v=' + id
    : YOUTUBE.url + (state === 'maybe' ? '/live' : '/streams');
  link.textContent = state === 'live' ? 'Open in YouTube' : state === 'maybe' ? 'Watch live on YouTube' : 'Watch online';
  link.className = state === 'maybe' ? 'btn btn-primary' : '';
  $('now-online-text').hidden = state !== 'off';
}

/* Asks once when the page opens, then every minute around a streamed service */
async function checkLive(first) {
  const now = new Date();
  const watching = (check && check.live) || streamState(now, null).service;
  if (!first && (document.hidden || !watching)) return;
  try {
    const r = await fetch('/api/live.json');
    if (!r.ok) throw new Error('Live check answered ' + r.status);
    check = await r.json();
  } catch (err) { check = null; }
  countdown();
}

function today(events, failed) {
  const now = new Date();
  const list = $('today-list');
  const items = onToday(events, now);
  $('today-date').textContent = DAY.format(now);
  list.replaceChildren(...items.map(e => el('li', {},
    el('span', { class: 't', text: !e.allDay && e.start <= now ? 'On now' : e.allDay ? 'All day' : clock(e.start) }),
    el('a', { ...outside(e.url), text: e.name }))));
  $('today-none').hidden = items.length > 0;
  const next = events.filter(e => !e.cancelled).concat(weeklyBetween(now, 8))
    .filter(e => e.start > now && londonDay(e.start) !== londonDay(now)).sort((a, b) => a.start - b.start)[0];
  $('today-next').replaceChildren(...(next ? ['Next up: ', el('a', { ...outside(next.url), text: next.name }), ', ' + SHORT_DAY.format(next.start) + (next.allDay ? '' : ' at ' + clock(next.start)) + '.'] : []));
  $('today-error').hidden = !failed;
}

/* Three soonest different things; weekly activities fill any gaps */
function comingUp(events) {
  const now = new Date();
  const seen = new Map();
  events.filter(e => !e.cancelled && e.start > now).forEach(e => {
    if (seen.has(e.name)) seen.get(e.name).more++; else seen.set(e.name, { e, more: 0 });
  });
  const picks = [...seen.values()].slice(0, 3);
  ['sunday-1100', 'wednesday-at-1', 'remix'].forEach(id => {
    const e = picks.length < 3 && weeklyBetween(now, 60).find(w => w.id === id && w.start > now);
    if (e) picks.push({ e, more: 0 });
  });
  picks.sort((a, b) => a.e.start - b.e.start);
  $('home-events').replaceChildren(...picks.map(p => card(p.e, { more: p.more })));
}

/* ============ Events page ============ */
function eventsPage(events, categories) {
  const grid = $('ev-grid'), filters = $('ev-filters');
  const list = groupEvents(events.filter(e => endOf(e) > new Date()));
  let active = 'all';
  const draw = () => {
    const show = list.filter(g => active === 'all' || g.first.categoryId === active);
    grid.replaceChildren(...show.map(g => card(g.first, { category: categories.get(g.first.categoryId), dates: g.rest })));
    $('ev-empty').style.display = show.length ? 'none' : 'block';
  };
  const used = [...categories.values()].filter(c => list.some(g => g.first.categoryId === c.id));
  if (used.length > 1) [{ id: 'all', name: 'All events' }, ...used].forEach(c => {
    const pill = el('button', { type: 'button', class: 'ev-cat-pill' + (c.id === 'all' ? ' active' : ''), 'aria-pressed': String(c.id === 'all'), text: c.name });
    if (c.color) pill.style.borderColor = c.color;
    pill.addEventListener('click', () => {
      active = c.id;
      filters.querySelectorAll('button').forEach(b => { b.classList.toggle('active', b === pill); b.setAttribute('aria-pressed', String(b === pill)); });
      draw();
    });
    filters.append(pill);
  });
  draw();
  describeForGoogle(list.map(g => g.first));
}

/* Next dates and any holiday note beside the weekly services */
function nextDates() {
  const now = new Date();
  document.querySelectorAll('[data-next]').forEach(slot => {
    const next = weeklyBetween(now, 60).find(w => slot.dataset.next.split(' ').includes(w.id) && endOf(w) > now);
    if (next) slot.textContent = (londonDay(next.start) === londonDay(now) ? 'Today, ' : 'Next: ') + DAY.format(next.start);
  });
  const notice = noticeFor(now);
  document.querySelectorAll('[data-notice]').forEach(slot => { slot.hidden = !notice; slot.textContent = notice ? notice.text : ''; });
}

/* Labels the next services and events so Google can list them */
function describeForGoogle(events) {
  const now = new Date();
  const weekly = weeklyBetween(now, 14).filter(w => w.start > now);
  const items = [...weekly, ...events].map(e => ({
    '@type': 'Event', name: e.name, url: new URL(e.url, 'https://www.kingsland.org.uk').href,
    startDate: e.allDay ? londonDay(e.start) : e.start.toISOString(), ...(e.end && !e.allDay && { endDate: e.end.toISOString() }),
    eventStatus: 'https://schema.org/' + (e.cancelled ? 'EventCancelled' : 'EventScheduled'),
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    ...(e.description && { description: e.description.slice(0, 500) }),
    image: 'https://www.kingsland.org.uk/assets/img/og-image.jpg',
    location: { '@type': 'Place', name: 'Kingsland Church', address: { '@type': 'PostalAddress', streetAddress: '86 London Road', addressLocality: 'Colchester', postalCode: 'CO3 9DW', addressCountry: 'GB' } },
    organizer: { '@id': 'https://www.kingsland.org.uk/#church' }
  }));
  document.head.append(el('script', { type: 'application/ld+json', text: JSON.stringify({ '@context': 'https://schema.org', '@graph': items }) }));
}

/* ============ Start ============ */
document.querySelectorAll('[data-subscribe]').forEach(subscribeButton);
weeklyButtons();
nextDates();
const home = $('now'), page = $('ev-grid');
if (home) {
  countdown();
  setInterval(countdown, 15000);
  checkLive(true);
  setInterval(checkLive, 60000);
  document.addEventListener('visibilitychange', () => checkLive());
}
if (home || page) {
  fetch(FEED).then(r => { if (!r.ok) throw new Error('ChurchSuite answered ' + r.status); return r.json(); })
    .then(data => ({ events: readEvents(data), categories: new Map((data.categories || []).map(c => [c.id, c])) }))
    .catch(err => { console.error('Church events feed failed:', err); return { events: [], categories: new Map(), failed: true }; })
    .then(({ events, categories, failed }) => {
      if (home) {
        today(events, failed);
        comingUp(events);
        setInterval(() => today(events, failed), 60000);
      }
      if (page && !failed) eventsPage(events, categories);
      if (page && failed) page.replaceChildren(el('p', { class: 'ev-failed' }, 'We can’t load events right now. ', el('a', { ...outside('https://kingsland.churchsuite.com/events/'), text: 'See them on ChurchSuite →' })));
    });
}
