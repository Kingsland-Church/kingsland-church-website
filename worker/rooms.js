// Turns the Hallmaster booking calendar into free/busy figures for the website.
// Visitors only ever receive the summary built here, never the calendar itself.
// From each booking we read its times and which of the rooms below it uses.

// Provisional bookings are deliberately included, so a room that is on hold
// is not shown as free (adding "onlyconfirmed=true" would hide them).
const FEED = 'https://v2.hallmaster.co.uk/api/ical/GetICalStream?HallId=14999&splitseries=true&listrooms=true';

// Room name in Hallmaster -> data-room on /room-hire/. Anything else is ignored.
export const ROOMS = {
  'Daniel': 'daniel', 'Joshua & Genesis': 'joshua-genesis', 'John': 'john', 'Samuel': 'samuel',
  'Esther': 'esther', 'Joel': 'joel', 'Peter': 'peter', 'Ruth': 'ruth', 'Mary': 'mary', 'Amos': 'amos',
  'Hosea': 'hosea', 'Lydia': 'lydia', 'Tabitha': 'tabitha', 'Martha': 'martha',
};
const ROOM_IDS = Object.values(ROOMS);
const TOTAL_ROOMS = ROOM_IDS.length;
const CACHE_SECONDS = 300;

// When rooms can be hired, in minutes after midnight (index 0 = Sunday). The building
// itself closes half an hour later: 10pm on weekdays, 4pm on Saturdays.
// Sundays are left out because the building is used for services.
const WEEKDAY = [510, 1290];
const HOURS = [null, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, WEEKDAY, [540, 930]];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// The heart of each part of the day, so set-up and pack-down time does not skew it.
const PARTS = { morning: [540, 720], afternoon: [780, 1020], evening: [1080, 1260] };
const DAY = 1440;
const QUIET_WEEKS = 6;
const MIN_BOOKINGS = 3; // a day with fewer than this is treated as closed (Christmas, bank holidays)
const MIN_SLOT = 60; // shortest gap worth offering, in minutes

// All times are UK wall-clock times held as whole minutes, so there is no
// daylight-saving arithmetic to get wrong.
export function parseFeed(text) {
  return readEvents(text, (event, s, e) => [s, e, roomIds(event)]).sort((a, b) => a[0] - b[0]);
}

// Calls keep(event text, start, end) for every booking that isn't cancelled.
export function readEvents(text, keep) {
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('Not a calendar');
  const kept = [];
  let pos = text.indexOf('BEGIN:VEVENT');
  while (pos !== -1) {
    const next = text.indexOf('BEGIN:VEVENT', pos + 1);
    const event = text.slice(pos, next === -1 ? undefined : next);
    pos = next;
    // An all-day booking has dates without times
    const start = /\nDTSTART[^:\r\n]*:(\d{8}(?:T\d{4})?)/.exec(event);
    const end = /\nDTEND[^:\r\n]*:(\d{8}(?:T\d{4})?)/.exec(event);
    if (!start || !end || event.includes('\nSTATUS:CANCELLED')) continue;
    const s = toMinutes(start[1]);
    const e = toMinutes(end[1]);
    if (e > s) kept.push(keep(event, s, e));
  }
  return kept;
}

// Hallmaster puts the rooms on the last line of the description: "Daniel\\, Ruth".
export function roomIds(event) {
  const line = /\nDESCRIPTION[^:\r\n]*:(.*)/.exec(event.replace(/\r?\n[ \t]/g, ''));
  if (!line) return [];
  return line[1].split('\\n').pop().split('\\,').map((name) => ROOMS[name.trim()]).filter(Boolean);
}

function toMinutes(t) {
  return Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(9, 11), +t.slice(11, 13)) / 60000;
}

export function londonMinutes(date) {
  const p = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(date).forEach((x) => { p[x.type] = +x.value; });
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 60000;
}

const dayStart = (t) => Math.floor(t / DAY) * DAY;
const weekday = (t) => new Date(t * 60000).getUTCDay();
const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));

function clock(t) {
  const m = t - dayStart(t);
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${h % 12 || 12}${min ? ':' + String(min).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`;
}

function dayName(t, now) {
  const diff = (dayStart(t) - dayStart(now)) / DAY;
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return diff < 7 ? DAYS[weekday(t)] : `${DAYS[weekday(t)]} ${new Date(t * 60000).getUTCDate()}`;
}

// Hallmaster does not tell us about closures, but a day with next to no bookings
// anywhere in the building usually is one, so it is never advertised.
function openDays(venue) {
  const count = new Map();
  for (const [s] of venue) count.set(dayStart(s), (count.get(dayStart(s)) || 0) + 1);
  return new Set([...count.keys()].filter((d) => count.get(d) >= MIN_BOOKINGS));
}

// Opening windows from now on.
function openWindows(venue, now, days) {
  const open = openDays(venue);
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = dayStart(now) + i * DAY;
    const hours = HOURS[weekday(d)];
    if (!hours || !open.has(d)) continue;
    const from = Math.max(d + hours[0], now);
    if (from < d + hours[1]) out.push([from, d + hours[1]]);
  }
  return out;
}

function freeRooms(venue, windows, now) {
  const next = windows[0];
  if (!next || next[0] - now > 3 * DAY) return null;
  const isNow = next[0] === now;
  const at = isNow ? now : dayStart(next[0]) + 600; // otherwise 10am on the next open day
  const busy = new Set();
  let unnamed = 0; // a booking with no room we know still takes one up
  for (const [s, e, ids] of venue) {
    if (s > at || e <= at) continue;
    if (!ids.length) unnamed++;
    ids.forEach((id) => busy.add(id));
  }
  const inUse = busy.size + unnamed;
  if (inUse >= TOTAL_ROOMS) return null;
  return { free: TOTAL_ROOMS - inUse, total: TOTAL_ROOMS, when: isNow ? 'right now' : `${dayName(at, now)} at ${clock(at)}` };
}

// How full each part of the week usually is, from the next few weeks of bookings.
function quietTimes(venue, now) {
  const first = dayStart(now) + DAY;
  const last = first + QUIET_WEEKS * 7 * DAY;
  const soon = venue.filter(([s]) => s >= first && s < last);
  const open = [...openDays(soon)];
  const slots = [];
  for (let wd = 1; wd <= 6; wd++) {
    const days = open.filter((d) => weekday(d) === wd);
    if (days.length < 3) continue;
    for (const part of Object.keys(PARTS)) {
      if (wd === 6 && part === 'evening') continue; // closed
      const from = PARTS[part][0], to = Math.min(PARTS[part][1], HOURS[wd][1]);
      let used = 0;
      for (const d of days) for (const [s, e, ids] of soon) used += overlap(s, e, d + from, d + to) * (ids.length || 1);
      slots.push({ day: DAYS[wd], part, load: used / (days.length * (to - from)) });
    }
  }
  const max = Math.max(0, ...slots.map((s) => s.load));
  if (!max || slots.length < 10) return null;
  const level = (l) => (l < max * 0.4 ? 'quiet' : l < max * 0.7 ? 'steady' : 'busy');
  // A slot with next to nothing in it may simply be a time we do not open,
  // so it is shown in the grid but not promoted.
  const best = slots.filter((s) => s.load >= 0.2).sort((a, b) => a.load - b.load).slice(0, 2);
  return {
    quietest: best.map((s) => `${s.day} ${s.part}s`),
    grid: slots.map((s) => ({ day: s.day, part: s.part, level: level(s.load) })),
  };
}

function roomSummary(bookings, windows, now) {
  let open = 0;
  let used = 0;
  for (const [from, to] of windows.filter((w) => w[0] < now + 7 * DAY)) {
    open += to - from;
    let reached = from;
    for (const [s, e] of bookings) {
      used += overlap(Math.max(s, reached), e, from, to);
      if (e > reached && s < to) reached = Math.max(reached, e);
    }
  }
  return {
    freePercent: open ? Math.round(((open - used) / open) * 100) : null,
    nextFree: nextGap(bookings, windows, now),
  };
}

function nextGap(bookings, windows, now) {
  for (const [from, to] of windows) {
    let t = from;
    for (const [s, e] of bookings) {
      if (e <= t) continue;
      if (s - t >= MIN_SLOT || s >= to) break;
      t = e;
    }
    if (t !== now) t = Math.ceil(t / 15) * 15;
    const following = bookings.find(([s, e]) => e > t);
    const end = Math.min(to, following ? following[0] : to);
    if (end - t < MIN_SLOT) continue;
    return t === now ? 'now' : `${dayName(t, now)} ${clock(t)}`;
  }
  return null;
}

export function summarise(venue, now) {
  const windows = openWindows(venue, now, 14);
  // If Hallmaster ever stops naming rooms, say nothing rather than call them all free.
  const listed = venue.length > 0 && venue.every((b) => b[2].length);
  return {
    freeRooms: freeRooms(venue, windows, now),
    bookingsNext7Days: venue.filter(([s]) => s >= now && s < now + 7 * DAY).length,
    quietTimes: quietTimes(venue, now),
    rooms: listed ? Object.fromEntries(ROOM_IDS.map((id) => [id, roomSummary(venue.filter((b) => b[2].includes(id)), windows, now)])) : {},
  };
}

// Bookings as [start, end, room ids], kept for a few minutes for the room finder
let kept = null;
export async function getBookings() {
  if (!kept || Date.now() - kept.at > CACHE_SECONDS * 1000) kept = { at: Date.now(), bookings: await load(FEED) };
  return kept.bookings;
}

export const loadFeed = (parse) => load(FEED, parse);

async function load(url, parse = parseFeed) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': CACHE_SECONDS, '300-599': 0 } },
  });
  if (!res.ok) throw new Error(`Hallmaster answered ${res.status}`);
  return parse(await res.text());
}

export async function handleRooms(request, env, ctx) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const cache = caches.default;
  const key = new Request(new URL('/api/rooms.json', request.url).href);
  const hit = await cache.match(key);
  if (hit) return hit;

  try {
    const venue = await load(FEED);
    const res = Response.json(summarise(venue, londonMinutes(new Date())), {
      headers: { 'Cache-Control': `public, max-age=${CACHE_SECONDS}`, 'X-Content-Type-Options': 'nosniff' },
    });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (err) {
    console.error('Room availability unavailable:', err.message);
    return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
