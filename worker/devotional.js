// The weekly devotional, summary, study guide and clips that Pastors.ai makes from
// each Sunday's sermon, for /church/devotionals/ and the pages that show a taste of it.
// Reads the church's public pages there, so there is no key and nothing to update by hand.
//   /api/devotional.json               this week
//   /api/devotional.json?sermon=name   an earlier week (only sermons on the church's own list)
const SITE = 'https://pastors.ai', LIST = SITE + '/church/@kingslandcolchester';
const FRESH = 60 * 60, KEEP = 30 * 24 * 60 * 60; // seconds
const EARLIER = 12; // how many earlier weeks the page can offer
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ndash: '–', mdash: '—', hellip: '…', pound: '£' };
const decode = s => s.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, dec, hex, name) =>
  dec || hex ? String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16)) : ENTITIES[name.toLowerCase()] ?? all);

// Plain text only: the website never shows markup that came from another site
const plain = html => decode(html.replace(/<a\b[^>]*>\s*\[[\d:]+\]\s*<\/a>/g, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const unquote = s => s.replace(/^["“]\s*/, '').replace(/\s*["”]$/, '');
const between = (s, from, to) => {
  const a = s.indexOf(from);
  if (a === -1) return '';
  const b = s.indexOf(to, a + from.length);
  return s.slice(a + from.length, b === -1 ? undefined : b);
};
const all = (s, re) => [...s.matchAll(re)];
const videoTime = html => Number(/[?&](?:amp;)?t=(\d+)s/.exec(html)?.[1]) || null;

// "(John 3:16, ESV)" at the end of a verse
const REFERENCE = /\(([^()]*\d[^()]*?),?\s*([A-Z]{2,5})\)["”]?\s*$/;

function readDay([, heading, html]) {
  const parts = html.split(/(?:<br\s*\/?>\s*)+/).map(plain).filter(Boolean);
  const asks = parts.findIndex(p => /^reflection\b/i.test(p));
  const reflection = asks === -1 ? '' : parts.splice(asks).join(' ').replace(/^reflection\s*:?\s*/i, '');
  const at = parts.findLastIndex(p => REFERENCE.test(p));
  let verse = null;
  if (at > 0) {
    const [, ref, version] = REFERENCE.exec(parts[at]);
    const own = parts[at].replace(REFERENCE, '').trim(), start = own ? at : at - 1;
    // Never take the only paragraph of the devotional as the verse
    if (start > 0) {
      verse = { text: unquote(own || parts[start]), ref, version };
      parts.splice(start);
    }
  }
  const title = plain(heading).replace(/^day\s*\d+\s*:\s*/i, '');
  return title && parts.length ? { title, text: parts, verse, reflection } : null;
}

function readGuide(html) {
  const [reading, ...rest] = html.split(/(Observation|Interpretation|Application) questions/i);
  const readings = all(reading, /<strong>(.*?)<\/strong>([\s\S]*?)(?=<strong>|$)/g)
    .map(([, ref, text]) => ({ ref: plain(ref), text: unquote(plain(text)) })).filter(r => r.ref && r.text);
  const questions = {};
  for (let i = 0; i < rest.length; i += 2) {
    questions[rest[i].toLowerCase()] = all(rest[i + 1], /<li>([\s\S]*?)<\/li>/g).map(m => plain(m[1])).filter(Boolean);
  }
  return { readings, questions };
}

export function readSermon(html, slug) {
  const day = /<p class="sermon-date">\s*([a-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})/i.exec(html);
  const month = day ? MONTHS.indexOf(day[1].toLowerCase()) : -1;
  const summary = between(html, 'id="summary"', '</section>'), chapters = summary.split(/Youtube Chapters/i)[1] || '';
  const video = /youtube\.com\/watch\?v=([\w-]{11})/.exec(summary)?.[1] || null;
  return {
    slug,
    title: plain(between(html, '<h1>', '</h1>')),
    date: month > -1 ? `${day[3]}-${String(month + 1).padStart(2, '0')}-${day[2].padStart(2, '0')}` : null,
    video,
    // The recording is the whole service, so start where the talk does: the first chapter after "Welcome"
    start: all(chapters, /<li>([\s\S]*?)<\/li>/g).map(m => videoTime(m[1])).find(Boolean) || null,
    days: all(between(html, 'id="devotional"', '</section>'), /<h5 class="day-heading">([\s\S]*?)<\/h5>\s*<p>([\s\S]*?)<\/p>/g).map(readDay).filter(Boolean),
    summary: all(summary.split('summary-heading')[0], /<p>([\s\S]*?)<\/p>/g).map(m => plain(m[1])).filter(Boolean),
    points: all(between(summary, 'class="takeaways"', '</ul>'), /<li>\s*<strong>([\s\S]*?)<\/strong>([\s\S]*?)<\/li>/g)
      .map(([, title, text]) => ({ title: plain(title).replace(/^\d+\.\s*/, '').replace(/\.$/, ''), text: plain(text), time: videoTime(text) })),
    guide: readGuide(between(html, 'id="studyguide"', '</section>')),
    clips: html.split(/<div class="md-clip-card/).slice(1).map(card => {
      const pick = name => decode(new RegExp(`${name}="([^"]*)"`).exec(card)?.[1] || '');
      return {
        title: pick('data-clip-hashtag').replace(/^#/, '').replace(/([a-z\d])([A-Z])/g, '$1 $2')
          .replace(/ (A|An|And|For|In|Is|Of|On|The|To|With)(?= )/g, word => word.toLowerCase()),
        video: pick('data-media-url'), picture: pick('data-thumb-url')
      };
    }).filter(c => c.title && [c.video, c.picture].every(u => u.startsWith('https://s3.us-west-2.amazonaws.com/pastors.')))
  };
}

// The church's sermons there, newest first: [{ slug, title }]
export function readList(html) {
  const seen = new Set();
  return all(html, /href="\/sermon\/([a-z\d-]+)\/" title="([^"]*)"/g)
    .map(([, slug, title]) => ({ slug, title: decode(title).split('|')[0].trim() }))
    .filter(s => !seen.has(s.slug) && seen.add(s.slug));
}

async function page(url) {
  for (let tries = 2; ; tries--) { // Pastors.ai now and then answers "502", then works
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`Pastors.ai answered ${res.status}`);
      return await res.text();
    } catch (err) { if (tries === 1) throw err; }
  }
}

async function load(wanted) {
  const list = readList(await page(LIST));
  if (!list.length) throw new Error('No sermons on the list');
  const pack = (sermon) => ({ sermon, earlier: list.slice(0, EARLIER + 1) });
  if (wanted) {
    if (!list.some(s => s.slug === wanted)) return null;
    const sermon = readSermon(await page(`${SITE}/sermon/${wanted}`), wanted);
    if (!sermon.days.length) throw new Error('No devotional for ' + wanted);
    return pack(sermon);
  }
  // If the newest sermon has nothing written yet, stay on the one before
  let problem;
  for (const { slug } of list.slice(0, 3)) {
    try {
      const sermon = readSermon(await page(`${SITE}/sermon/${slug}`), slug);
      if (sermon.days.length) return pack(sermon);
      problem = new Error('No devotional for ' + slug);
    } catch (err) { problem = err; }
    console.error('Devotional skipped:', problem.message);
  }
  throw problem;
}

export async function handleDevotional(request, env, ctx) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const wanted = new URL(request.url).searchParams.get('sermon') || '';
  const none = () => Response.json({ error: 'not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (!/^[a-z\d-]{0,120}$/.test(wanted)) return none();
  const cache = caches.default;
  const fresh = new Request(new URL('/api/devotional.json?sermon=' + wanted, request.url).href), last = new Request(fresh.url + '&last-good');
  const hit = await cache.match(fresh);
  if (hit) return hit;
  const reply = (body, seconds) => Response.json(body, {
    headers: { 'Cache-Control': `public, max-age=${seconds}`, 'X-Content-Type-Options': 'nosniff' }
  });
  try {
    const body = await load(wanted);
    if (!body) return none();
    ctx.waitUntil(Promise.all([cache.put(fresh, reply(body, FRESH)), cache.put(last, reply(body, KEEP))]));
    return reply(body, FRESH);
  } catch (err) {
    console.error('Devotional failed:', err.message);
    const old = await cache.match(last);
    return old ? reply(await old.json(), 60) : Response.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
