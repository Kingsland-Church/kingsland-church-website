// Tells the website whether the church is live on YouTube right now.
// Reads the public "Live" tab of the channel, so there is no key to look after.
import { YOUTUBE } from '../assets/js/church-calendar.js';

const CACHE_SECONDS = 60;
const LIVE_BADGE = 'THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE'; // only on a video that is streaming now
const ENTRY = '"lockupViewModel"'; // starts each video on the page

export function readLive(html) {
  // A consent or "are you a robot" page must not be read as "not live"
  if (!html.includes('ytInitialData') || !html.includes(YOUTUBE.id)) throw new Error('Not the channel page');
  const badge = html.indexOf(LIVE_BADGE);
  if (badge === -1) return { live: false };
  const next = html.indexOf(ENTRY, badge);
  const entry = html.slice(html.lastIndexOf(ENTRY, badge), next === -1 ? undefined : next);
  const id = /"contentId":"([\w-]{11})"/.exec(entry);
  if (!id) throw new Error('Live video has no id');
  return { live: true, id: id[1] };
}

export async function handleLive(request, env, ctx) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const cache = caches.default;
  const key = new Request(new URL('/api/live.json', request.url).href);
  const hit = await cache.match(key);
  if (hit) return hit;

  let body;
  try {
    const res = await fetch(`https://www.youtube.com/channel/${YOUTUBE.id}/streams`, {
      signal: AbortSignal.timeout(10000),
      headers: { 'Accept-Language': 'en-GB', Cookie: 'SOCS=CAI' }, // skips the cookie question
    });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    body = readLive(await res.text());
  } catch (err) {
    // The page then goes by the service times instead (see events.js)
    console.error('Live stream check failed:', err.message);
    body = { live: null };
  }
  const res = Response.json(body, {
    headers: { 'Cache-Control': `public, max-age=${CACHE_SECONDS}`, 'X-Content-Type-Options': 'nosniff' },
  });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
