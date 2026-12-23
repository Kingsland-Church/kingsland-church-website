/* Kingsland Church — sermons.js
   Recent sermons on /church/sermons/ and the latest one on /church/services/.
   The list comes from the church's YouTube channel (worker/sermons.js). */
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const CHANNEL = 'https://www.youtube.com/@KingslandColchester/videos';

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === false || v == null) return;
    if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
  });
  n.append(...kids.filter(Boolean));
  return n;
}

/* A picture that turns into the player when pressed */
function sermon(s, tag) {
  const picture = el('div', { class: 'sermon-video' });
  const btn = el('button', { type: 'button', class: 'sermon-play', 'aria-label': 'Play ' + s.title + (s.part ? ', part ' + s.part : '') },
    el('img', { src: 'https://i.ytimg.com/vi/' + s.id + '/hqdefault.jpg', alt: '', loading: 'lazy', width: 480, height: 360 }),
    el('span', { text: '▶ Play' }));
  btn.addEventListener('click', () => {
    const frame = el('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + s.id + '?autoplay=1&playsinline=1&rel=0', title: s.title, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' });
    picture.replaceChildren(frame);
    frame.focus();
  });
  picture.append(btn);
  return el('article', { class: 'sermon' }, picture,
    el('div', { class: 'sermon-body' },
      el(tag, { text: s.title }),
      el('p', { text: [s.part && 'Part ' + s.part, s.speaker].filter(Boolean).join(' · ') }),
      el('p', { class: 'sermon-date', text: DAY.format(new Date(s.date + 'T12:00:00Z')) })));
}

const list = document.getElementById('sermon-list'), latest = document.getElementById('sermon-latest');
const slot = list || latest;
fetch('/api/sermons.json').then(r => { if (!r.ok) throw new Error('Sermon list answered ' + r.status); return r.json(); })
  .then(({ sermons }) => {
    if (latest) latest.replaceChildren(sermon(sermons[0], 'h3'));
    if (!list) return;
    list.replaceChildren(...sermons.map(s => sermon(s, 'h3')));
    document.head.append(el('script', { type: 'application/ld+json', text: JSON.stringify({
      '@context': 'https://schema.org', '@type': 'ItemList',
      itemListElement: sermons.map((s, i) => ({ '@type': 'ListItem', position: i + 1, item: {
        '@type': 'VideoObject', name: s.title + (s.part ? ', part ' + s.part : ''),
        description: 'A sermon from Kingsland Church, Colchester' + (s.speaker ? ', by ' + s.speaker : '') + '.',
        thumbnailUrl: 'https://i.ytimg.com/vi/' + s.id + '/hqdefault.jpg', uploadDate: s.published,
        embedUrl: 'https://www.youtube.com/embed/' + s.id, url: 'https://www.youtube.com/watch?v=' + s.id
      } }))
    }) }));
  })
  .catch(err => {
    console.error(err);
    slot.replaceChildren(el('p', {}, 'We can\'t load our sermons right now. ', el('a', { class: 'text-link', href: CHANNEL, rel: 'noopener', text: 'Watch them on YouTube' }), '.'));
  });
