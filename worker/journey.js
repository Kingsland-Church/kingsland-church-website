// Written bus and train directions for the "Plan your journey" box on /im-new/.
// Asks Google's Routes API, so the key stays here and never reaches the page.
// The key is the Worker secret GOOGLE_ROUTES_KEY. Without it this answers
// "off" and the page simply leaves the written directions out.
// Google doesn't allow these answers to be stored, so nothing is cached or logged.
import { VENUE } from '../assets/js/church-calendar.js';
import { tooMany } from './limit.js';

const API = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const FIELDS = ['travelMode', 'distanceMeters', 'staticDuration', 'transitDetails'].map(f => 'routes.legs.steps.' + f).join(',');
const TRAINS = /RAIL|TRAIN|SUBWAY|TRAM/;
const MAX_EARLY = 90 * 6e4; // with no early bus, Google can offer one from the night before
const MAX_OPTIONS = 3;

const seconds = text => parseFloat(text) || 0;

// One Google route -> { leave, arrive, steps } or null if it can't be described
export function readRoute(route) {
  const steps = [];
  for (const s of (route.legs || []).flatMap(l => l.steps || [])) {
    const t = s.transitDetails;
    if (t) {
      const stop = t.stopDetails || {}, line = t.transitLine || {};
      if (!stop.departureTime || !stop.arrivalTime) return null;
      steps.push({
        type: TRAINS.test(line.vehicle?.type || '') ? 'train' : line.vehicle?.type === 'BUS' ? 'bus' : 'other',
        line: line.nameShort || line.name || '', towards: t.headsign || '',
        operator: line.agencies?.[0]?.name || '', stops: t.stopCount || 0,
        from: stop.departureStop?.name || '', to: stop.arrivalStop?.name || '',
        departs: stop.departureTime, arrives: stop.arrivalTime
      });
    } else {
      // Google lists every turn of a walk; the page wants one line for each walk
      let walk = steps.at(-1);
      if (walk?.type !== 'walk') steps.push(walk = { type: 'walk', metres: 0, seconds: 0 });
      walk.metres += s.distanceMeters || 0;
      walk.seconds += seconds(s.staticDuration);
    }
  }
  const first = steps.findIndex(s => s.type !== 'walk'), last = steps.findLastIndex(s => s.type !== 'walk');
  if (first === -1) return null; // walking all the way: the Walk button covers that
  const walked = list => list.reduce((n, s) => n + s.seconds * 1000, 0);
  return {
    leave: new Date(Date.parse(steps[first].departs) - walked(steps.slice(0, first))).toISOString(),
    arrive: new Date(Date.parse(steps[last].arrives) + walked(steps.slice(last + 1))).toISOString(),
    steps: steps.filter(s => s.type !== 'walk' || s.seconds >= 30)
  };
}

export function readJourneys(data, arriveBy) {
  return (data.routes || []).map(readRoute).filter(Boolean)
    .filter(j => !arriveBy || arriveBy - Date.parse(j.arrive) <= MAX_EARLY)
    .slice(0, MAX_OPTIONS);
}

const reply = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
});

export async function handleJourney(request, env) {
  if (request.method !== 'POST') return reply({ error: 'method' }, 405, { Allow: 'POST' });
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({ error: 'origin' }, 403);
  if (!env.GOOGLE_ROUTES_KEY) return reply({ error: 'off' }, 503);
  // Each lookup uses some of Google's free daily allowance
  if (await tooMany(env.JOURNEY_LIMIT, request)) return reply({ error: 'busy' }, 429, { 'Retry-After': '60' });

  const ask = await request.json().catch(() => null);
  const from = typeof ask?.from === 'string' ? ask.from.trim() : '';
  const arriveBy = ask?.arriveBy ? Date.parse(ask.arriveBy) : null;
  if (!from || from.length > 110 || (arriveBy !== null && !(arriveBy > Date.now() && arriveBy < Date.now() + 60 * 864e5))) {
    return reply({ error: 'request' }, 400);
  }

  try {
    const res = await fetch(API, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_ROUTES_KEY, 'X-Goog-FieldMask': FIELDS },
      body: JSON.stringify({
        origin: { address: from }, destination: { address: VENUE }, travelMode: 'TRANSIT',
        computeAlternativeRoutes: true, languageCode: 'en-GB', regionCode: 'GB',
        ...(arriveBy && { arrivalTime: new Date(arriveBy).toISOString() })
      })
    });
    if (!res.ok) throw new Error(`Google answered ${res.status}`); // 429 = today's free allowance is used up
    return reply({ journeys: readJourneys(await res.json(), arriveBy) });
  } catch (err) {
    console.error('Journey lookup failed:', err.message);
    return reply({ error: 'unavailable' }, 502);
  }
}
