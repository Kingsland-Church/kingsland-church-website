// The latest sermons from the church's YouTube channel, for /church/sermons/
// and /church/services/. Reads the channel's public feed, so there is no key.
import { YOUTUBE } from '../assets/js/church-calendar.js';

// "UULF" + the channel's id is YouTube's list of its full videos, without live streams or Shorts
const FEED = 'https://www.youtube.com/feeds/videos.xml?playlist_id=UULF' + YOUTUBE.id.slice(2);
const FRESH = 15 * 60, KEEP = 7 * 24 * 60 * 60; // seconds
const NOT_SERMONS = /discussion|\blive\b|vlog/i;
const DATE = /^(\d{1,2})\s*(?:st|nd|rd|th)?\s+([a-z]+)\s*(\d{4})?\.?$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const text = xml => xml.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&');

// "Esther | Ep.4 | Mercy Jacobs | 22nd November 2026" -> { title, part, speaker, date }
export function readTitle(raw, published) {
  const out = { title: '', part: null, speaker: '', date: published.slice(0, 10) };
  for (const bit of raw.split('|').map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
    const day = DATE.exec(bit), ep = /^ep\.?\s*(\d+)$/i.exec(bit);
    const month = day ? MONTHS.indexOf(day[2].slice(0, 3).toLowerCase()) : -1;
    if (month > -1) out.date = `${day[3] || published.slice(0, 4)}-${String(month + 1).padStart(2, '0')}-${day[1].padStart(2, '0')}`;
    else if (ep) out.part = Number(ep[1]);
    else if (!out.title) out.title = bit;
    else out.speaker = bit;
  }
  return out;
}

export function readSermons(xml) {
  const seen = new Set();
  return xml.split('<entry>').slice(1).map(entry => {
    const pick = tag => (new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(entry) || [])[1] || '';
    const id = pick('yt:videoId'), name = text(pick('title')), published = pick('published');
    if (!/^[\w-]{11}$/.test(id) || !name || !published || NOT_SERMONS.test(name)) return null;
    return { id, published, ...readTitle(name, published) };
  }).filter(s => {
    if (!s) return false;
    const key = [s.title.toLowerCase(), s.part, s.date].join('|'); // the same talk is sometimes uploaded twice
    return !seen.has(key) && seen.add(key);
  });
}

export async function handleSermons(request, env, ctx) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const cache = caches.default;
  const fresh = new Request(new URL('/api/sermons.json', request.url).href), last = new Request(fresh.url + '?last-good');
  const hit = await cache.match(fresh);
  if (hit) return hit;
  const reply = (sermons, seconds) => Response.json({ sermons }, {
    headers: { 'Cache-Control': `public, max-age=${seconds}`, 'X-Content-Type-Options': 'nosniff' }
  });
  try {
    const res = await fetch(FEED, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    const sermons = readSermons(await res.text());
    if (!sermons.length) throw new Error('No sermons in the feed');
    ctx.waitUntil(Promise.all([cache.put(fresh, reply(sermons, FRESH)), cache.put(last, reply(sermons, KEEP))]));
    return reply(sermons, FRESH);
  } catch (err) {
    console.error('Sermon list failed:', err.message);
    const old = await cache.match(last);
    return old ? reply((await old.json()).sermons, 60) : Response.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
