// The room finder on /room-hire/: which rooms fit, look free, and what they cost.
// Visitors only learn whether a room looks free. Nothing they enter is stored or logged.
// Everything it says is provisional: a booking only exists once our team accepts it in Hallmaster.
import { getBookings, londonMinutes } from './rooms.js';
import { getRules } from './room-rules.js';
import { tooMany } from './limit.js';

const DAY = 1440;
const STEP = 30;       // other start times are offered on the hour and half hour
const MAX_OTHER = 3;
const QUIET_DAY = 3;   // fewer bookings than this in the whole building: it may be closed

const answer = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export function readRequest(params) {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.get('date') || '');
  const [from, to] = ['from', 'to'].map(k => {
    const m = /^(\d{2}):(\d{2})$/.exec(params.get(k) || '');
    return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
  });
  const people = /^\d{1,4}$/.test(params.get('people') || '') ? +params.get('people') : 0;
  if (!date || from === null || to === null || to <= from || !people) return null;
  const day = Date.UTC(+date[1], date[2] - 1, +date[3]);
  if (new Date(day).toISOString().slice(0, 10) !== date[0]) return null; // e.g. 31 February
  return { day: day / 60000, from, to, people, occasion: params.get('for') || '', needs: (params.get('needs') || '').split(',').filter(Boolean) };
}

const shared = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
const pence = n => Math.round((n + Number.EPSILON) * 100) / 100;

// null when we can't be sure of the figure
export function price(room, times, from, to, vat) {
  const { peak } = times;
  if (room.rate === null || peak === 'unreadable') return null;
  const peakMinutes = peak ? shared(from, to, ...peak) : 0;
  if (peakMinutes && room.peakRate === 'unreadable') return null;
  const net = pence(((to - from - peakMinutes) * room.rate + peakMinutes * (room.peakRate ?? room.rate)) / 60);
  return { net, total: pence(net * (1 + vat / 100)) };
}

// Hours this room must be hired for at that time, or 0
function minimum(room, { peak }, from, to) {
  if (!room.peakMinHours || !peak) return 0;
  if (peak !== 'unreadable' && !shared(from, to, ...peak)) return 0;
  if (peak === 'unreadable' || room.peakMinHours === 'unreadable') return Infinity;
  return to - from < room.peakMinHours * 60 ? room.peakMinHours : 0;
}

export function find(ask, rules, bookings, now) {
  const { day, from, to, people, occasion, needs } = ask;
  const times = rules.times[new Date(day * 60000).getUTCDay()];
  const person = (why, note) => ({ result: 'person', why, ...(note && { note }) });

  if (day + from < now) return { result: 'past' };
  if (Object.hasOwn(rules.person, occasion)) return person('occasion', rules.person[occasion]);
  const fits = rules.rooms.filter(r => r.seats >= people);
  if (!fits.length) return person('size');
  if (!times.open) return person('closed');
  if (from < times.open[0] || to > times.open[1]) return { ...person('hours'), open: times.open };

  // The room with fewest things missing, then one meant for this, then the smallest
  const missing = r => needs.filter(n => !r.needs.includes(n));
  const best = [...fits].sort((a, b) => missing(a).length - missing(b).length
    || b.suits.includes(occasion) - a.suits.includes(occasion) || a.seats - b.seats || a.rate - b.rate);

  const card = (r, a, b) => ({ id: r.id, seats: r.seats, missing: missing(r), price: price(r, times, a, b, rules.vat) });
  const allowed = (r, a, b) => !minimum(r, times, a, b);

  if (!bookings) return { result: 'unchecked', why: 'feed', rooms: best.filter(r => allowed(r, from, to)).map(r => card(r, from, to)) };
  // Hallmaster only lists bookings so far ahead. After the last one, "nothing booked" proves nothing.
  if (!bookings.length || day > bookings.at(-1)[0]) return { result: 'unchecked', why: 'far', rooms: best.filter(r => allowed(r, from, to)).map(r => card(r, from, to)) };

  const near = bookings.filter(b => b[0] < day + DAY + rules.gap && b[1] > day - rules.gap);
  const clash = (id, a, b) => near.some(([s, e, ids]) => (!ids.length || ids.includes(id)) // a booking with no room we know could be in any of them
    && s < day + b + rules.gap && e > day + a - rules.gap);
  const free = (r, a, b) => allowed(r, a, b) && !clash(r.id, a, b);

  const rooms = best.filter(r => free(r, from, to));
  const short = best.filter(r => !clash(r.id, from, to) && !allowed(r, from, to))
    .map(r => ({ id: r.id, hours: minimum(r, times, from, to) })).filter(r => r.hours !== Infinity);

  // Other start times that day: to find a room at all, or to pay less for the one suggested
  const length = to - from, starts = [];
  for (let t = Math.ceil(times.open[0] / STEP) * STEP; t + length <= times.open[1]; t += STEP) if (t !== from && day + t >= now) starts.push(t);
  starts.sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || a - b);
  let other = [];
  if (!rooms.length) {
    for (const t of starts) {
      if (other.some(o => Math.abs(o.from - t) < 60)) continue;
      const open = best.filter(r => free(r, t, t + length));
      if (open.length) other.push({ from: t, to: t + length, rooms: open.map(r => card(r, t, t + length)) });
      if (other.length === MAX_OTHER) break;
    }
    other.sort((a, b) => a.from - b.from);
  } else {
    const top = rooms[0], cost = card(top, from, to).price;
    const cheaper = !cost ? null : starts.filter(t => free(top, t, t + length))
      .map(t => ({ from: t, to: t + length, ...card(top, t, t + length) }))
      .reduce((low, o) => (o.price && o.price.net < (low || { price: cost }).price.net ? o : low), null);
    if (cheaper) other = [{ ...cheaper, cheaper: true }];
  }

  const quiet = bookings.filter(b => b[0] >= day && b[0] < day + DAY).length < QUIET_DAY;
  return { result: rooms.length ? 'rooms' : 'full', rooms: rooms.map(r => card(r, from, to)), other, short, ...(quiet && { quiet }) };
}

export async function handleRoomFinder(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  const { searchParams } = new URL(request.url);
  if (![...searchParams].length) { // the page's price list, and each day's hire hours (Sunday first, null = closed)
    const { rooms, vat, times } = await getRules(env);
    return answer({ vat, hours: times.map(t => t.open), rates: Object.fromEntries(rooms.map(r => [r.id, r.rate])) });
  }
  const ask = readRequest(searchParams);
  if (!ask) return answer({ error: 'request' }, 400);
  if (await tooMany(env.ROOMS_LIMIT, request)) return answer({ error: 'busy' }, 429);
  const [rules, bookings] = await Promise.all([
    getRules(env),
    getBookings().catch(err => { console.error('Room finder could not read bookings:', err.message); return null; })
  ]);
  return answer({ vat: rules.vat, ...find(ask, rules, bookings, londonMinutes(new Date())) });
}
