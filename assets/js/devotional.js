/* Kingsland Church — devotional.js
   Shows what Pastors.ai makes from each Sunday's sermon (worker/devotional.js):
   the whole week on /church/devotionals/, today's reading on the home page,
   clips on /church/sermons/ and questions on /church/discipleship-groups/. */
const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const PAGE = '/church/devotionals/';

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === false || v == null) return;
    if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
  });
  n.append(...kids.flat().filter(Boolean));
  return n;
}
const $ = id => document.getElementById(id);
const nice = date => DATE.format(new Date(date + 'T12:00:00Z'));
const watch = (s, seconds) => 'https://www.youtube.com/watch?v=' + s.video + (seconds ? '&t=' + seconds + 's' : '');

/* Monday is day 1 and Friday day 5. Saturday stays on Friday's, and so does
   Sunday until the new sermon arrives, which then starts at day 1. */
export function dayFor(sermonDate, days, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
  const weekday = new Date(today + 'T12:00:00Z').getUTCDay();
  const day = weekday === 0 ? (sermonDate === today ? 0 : 4) : Math.min(weekday, 5) - 1;
  return { day: Math.min(day, days - 1), today: weekday > 0 && weekday < 6 && day < days };
}

function verse(v) {
  return el('figure', { class: 'dv-verse' }, el('blockquote', {}, el('p', { text: '“' + v.text + '”' })),
    el('figcaption', {}, el('a', {
      href: 'https://www.biblegateway.com/passage/?search=' + encodeURIComponent(v.ref) + '&version=' + encodeURIComponent(v.version || 'ESV'),
      rel: 'noopener', target: '_blank', text: v.ref + (v.version ? ' (' + v.version + ')' : '')
    })));
}

/* ---- The devotionals page ---- */
function showWeek({ sermon: s, earlier }, chosen) {
  const now = dayFor(s.date, s.days.length);
  $('dv-title').textContent = s.title;
  $('dv-from').replaceChildren(...[
    s.date && 'From the sermon on ' + nice(s.date) + '. ',
    s.video && el('a', { class: 'text-link', href: watch(s, s.start), rel: 'noopener', target: '_blank', text: 'Watch the sermon' })
  ].filter(Boolean));

  const reading = $('dv-reading');
  const buttons = s.days.map((d, i) => {
    const isToday = !chosen && now.today && i === now.day;
    const b = el('button', { type: 'button', 'aria-controls': 'dv-reading' },
      el('span', { class: 'dv-day', text: isToday ? 'Today' : WEEKDAYS[i] || 'Day ' + (i + 1) }), el('span', { class: 'dv-name', text: d.title }));
    b.addEventListener('click', () => open(i));
    return b;
  });
  function open(i) {
    const d = s.days[i];
    buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
    reading.replaceChildren(
      el('p', { class: 'dv-count', text: 'Day ' + (i + 1) + ' of ' + s.days.length }),
      el('h3', { text: d.title }), ...d.text.map(text => el('p', { text })),
      ...[d.verse && verse(d.verse), d.reflection && el('div', { class: 'dv-reflect' }, el('h4', { text: 'To think about' }), el('p', { text: d.reflection }))].filter(Boolean));
  }
  $('dv-days').replaceChildren(...buttons);
  open(chosen ? 0 : now.day);
  $('dv-week').hidden = false;
  $('dv-wait').hidden = true;

  if (s.summary.length) {
    $('dv-summary').replaceChildren(...s.summary.map(text => el('p', { text })));
    $('dv-points').replaceChildren(...s.points.map(p => el('li', {}, el('h3', { text: p.title }), el('p', { text: p.text }),
      s.video && p.time && el('a', { class: 'text-link', href: watch(s, p.time), rel: 'noopener', target: '_blank', 'aria-label': 'Watch this part: ' + p.title, text: 'Watch this part' }))));
    $('sermon-summary').hidden = false;
  }
  const { readings, questions } = s.guide;
  const sets = [['observation', 'What does it say?'], ['interpretation', 'What does it mean?'], ['application', 'What will we do about it?']].filter(([k]) => questions[k]?.length);
  if (sets.length) {
    $('dv-guide').replaceChildren(
      ...[readings.length && el('div', { class: 'dv-readings' }, el('h3', { text: 'Read together' }), readings.map(verse))].filter(Boolean),
      el('div', {}, sets.map(([k, title]) => [el('h3', { text: title }), el('ol', {}, questions[k].map(text => el('li', { text })))]).flat()));
    $('study-guide').hidden = false;
  }
  const others = earlier.filter(e => e.slug !== s.slug);
  $('dv-earlier').replaceChildren(...others.map(e => el('li', {}, el('a', { href: e.slug === earlier[0].slug ? PAGE : PAGE + '?sermon=' + e.slug, text: e.title }))));
  $('earlier-weeks').hidden = !others.length;
  // The page grew after loading, so go to the part a link asked for
  if (location.hash.length > 1) $(location.hash.slice(1))?.scrollIntoView();
}

/* ---- A taste of it on other pages ---- */
function showToday({ sermon: s }) {
  const { day, today } = dayFor(s.date, s.days.length), d = s.days[day];
  $('today-label').textContent = today ? 'Today\'s devotional' : 'This week\'s devotional';
  $('today-title').textContent = d.title;
  $('today-text').textContent = d.text[0];
  if (d.verse) $('today-verse').replaceChildren(verse(d.verse));
  $('todays-devotional').hidden = false;
}

function showClips({ sermon: s }) {
  if (!s.clips.length) return;
  $('clips-from').textContent = 'Short moments from “' + s.title + '”' + (s.date ? ', ' + nice(s.date) : '') + '.';
  $('clip-list').replaceChildren(...s.clips.slice(0, 4).map(c => {
    const video = el('video', { controls: true, playsinline: true, preload: 'none', poster: c.picture, src: c.video, 'aria-label': c.title });
    // One at a time
    video.addEventListener('play', () => $('clip-list').querySelectorAll('video').forEach(v => v !== video && v.pause()));
    return el('li', {}, video, el('h3', { text: c.title }));
  }));
  $('sermon-clips').hidden = false;
}

function showQuestions({ sermon: s }) {
  const { application = [], interpretation = [] } = s.guide.questions;
  const pick = [...interpretation.slice(0, 1), ...application.slice(0, 2)];
  if (!pick.length) return;
  $('group-sermon').textContent = 'From “' + s.title + '”' + (s.date ? ', ' + nice(s.date) : '') + '.';
  $('group-questions').replaceChildren(...pick.map(text => el('li', { text })));
  $('group-guide').hidden = false;
}

if (typeof document !== 'undefined') {
  const wanted = $('dv-week') ? new URLSearchParams(location.search).get('sermon') : null;
  fetch('/api/devotional.json' + (wanted ? '?sermon=' + encodeURIComponent(wanted) : ''))
    .then(r => { if (!r.ok) throw new Error('Devotional answered ' + r.status); return r.json(); })
    .then(data => {
      if ($('dv-week')) showWeek(data, wanted);
      if ($('todays-devotional')) showToday(data);
      if ($('sermon-clips')) showClips(data);
      if ($('group-guide')) showQuestions(data);
    })
    .catch(err => {
      console.error(err);
      // Other pages simply leave the section out
      if ($('dv-wait')) $('dv-wait').replaceChildren(el('p', {}, 'We can\'t load this devotional right now. Please try again in a few minutes, or ', el('a', { class: 'text-link', href: '/church/sermons/', text: 'watch a recent sermon' }), '.'));
    });
}
