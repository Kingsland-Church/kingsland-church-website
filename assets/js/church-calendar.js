/* Kingsland Church — church-calendar.js
   The one place for weekly service times, holiday changes and the ChurchSuite
   events feed. Used by the website (events.js) and by the calendar links
   (worker/church-calendar-ics.js), so a change here updates both. */

export const FEED = 'https://kingsland.churchsuite.com/-/calendar/648c4023-d07d-429d-abae-b704b657a686/json';
export const VENUE = 'Kingsland Church, 86 London Road, Colchester CO3 9DW';
/* The church's YouTube channel, where Sunday mornings are streamed */
export const YOUTUBE = { id: 'UC0KN5RmUCJWtLmNNorY87Xw', url: 'https://www.youtube.com/@KingslandColchester' };
const TZ = 'Europe/London';

/* Every-week activities. day: 0 = Sunday … 6 = Saturday. Times are UK time.
   Leave `end` out when the finish time isn't known.
   streamed: true = shown live on YouTube. */
export const WEEKLY = [
  { id: 'sunday-0915', name: 'Sunday service, 9:15am', day: 0, start: '09:15', end: '10:30', sunday: true, streamed: true, url: '/im-new/#service-times' },
  { id: 'sunday-1100', name: 'Sunday service, 11am', day: 0, start: '11:00', end: '12:30', sunday: true, streamed: true, url: '/im-new/#service-times' },
  { id: 'sunday-1830', name: 'Sunday service, 6:30pm', day: 0, start: '18:30', end: '20:00', sunday: true, url: '/im-new/#service-times' },
  { id: 'wednesday-at-1', name: 'Wednesday@1 midweek service', day: 3, start: '13:00', url: '/im-new/#service-times' },
  { id: 'remix', name: 'Remix youth night (school years 7 to 13)', day: 2, start: '18:30', url: '/church/children-and-youth/#remix' }
];

/* Weeks when something is NOT running, e.g.
   '2026-12-27': ['sunday-0915', 'sunday-1830']                             */
export const NOT_RUNNING = {};

/* Christmas Day and the Sunday between Christmas and New Year (26 to 31
   December) have one service instead of that day's usual activities. This
   works itself out every year. No finish time is known; it is usually shorter. */
export const SINGLE_SERVICE = { name: 'service, 10:30am', start: '10:30', url: '/im-new/#service-times' };

export function singleServiceName(day) {
  const date = day.slice(5);
  if (date === '12-25') return 'Christmas Day ' + SINGLE_SERVICE.name;
  const sunday = new Date(day + 'T12:00:00Z').getUTCDay() === 0;
  return sunday && date >= '12-26' && date <= '12-31' ? 'Sunday ' + SINGLE_SERVICE.name : '';
}

/* Is this weekly activity off on this day? */
export function isOff(id, day) {
  return !!singleServiceName(day) || (NOT_RUNNING[day] || []).includes(id);
}

/* A short note shown beside the times between two dates (both included). */
export const NOTICES = [
  { from: '2026-12-21', to: '2027-01-03', text: 'Times can change over Christmas and New Year. Please call 01206 508948 to check before you travel.' }
];

/* ---- UK time helpers (correct whatever time zone the visitor is in) ---- */
const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit'
});

function londonParts(date) {
  const p = {};
  partsFmt.formatToParts(date).forEach(x => { p[x.type] = x.value; });
  return p;
}

/* '2026-12-27' */
export function londonDay(date) {
  const p = londonParts(date);
  return p.year + '-' + p.month + '-' + p.day;
}

/* UK wall-clock time to a real moment, allowing for summer time */
export function fromLondon(day, time) {
  const guess = Date.parse(day + 'T' + time + ':00Z');
  const p = londonParts(new Date(guess));
  const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return new Date(guess - (shown - guess));
}

export function addDays(day, n) {
  return new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
}

/* '6:30pm' */
export function clock(date) {
  const p = londonParts(date);
  const h = Number(p.hour);
  return (h % 12 || 12) + (p.minute === '00' ? '' : ':' + p.minute) + (h < 12 ? 'am' : 'pm');
}

export function noticeFor(date) {
  const day = londonDay(date);
  return NOTICES.find(n => day >= n.from && day <= n.to) || null;
}

/* When an activity is treated as over; two hours if no finish time is known */
export function endOf(item) {
  return item.end || new Date(item.start.getTime() + 2 * 36e5);
}

/* ---- Weekly activities as dated entries, soonest first ----
   once: true marks a one-off service that must not repeat in calendars.
   sunday: true marks a main church service, for the countdown. */
export function weeklyBetween(from, days) {
  const out = [];
  const first = londonDay(from);
  for (let i = 0; i < days; i++) {
    const day = addDays(first, i);
    const weekday = new Date(day + 'T12:00:00Z').getUTCDay();
    const single = singleServiceName(day);
    if (single) {
      out.push({
        kind: 'weekly', once: true, id: 'service-' + day, name: single, url: SINGLE_SERVICE.url, location: VENUE,
        sunday: true, streamed: weekday === 0, // Christmas Day itself wasn't streamed in 2026
        start: fromLondon(day, SINGLE_SERVICE.start), end: null
      });
    }
    WEEKLY.forEach(w => {
      if (w.day !== weekday || isOff(w.id, day)) return;
      out.push({
        kind: 'weekly', id: w.id, name: w.name, url: w.url, location: VENUE, sunday: !!w.sunday, streamed: !!w.streamed,
        start: fromLondon(day, w.start), end: w.end ? fromLondon(day, w.end) : null
      });
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

export function nextSunday(now) {
  return weeklyBetween(now, 60).find(w => w.sunday && endOf(w) > now) || null;
}

/* ---- What the live stream part of the home page should show ----
   check is what /api/live.json said: live true, false, or null when we
   couldn't find out. YouTube decides; service times are only the fallback. */
export function streamState(now, check) {
  const near = weeklyBetween(now, 1).find(w => w.streamed && w.start - now <= 15 * 6e4 && endOf(w) > now) || null;
  if (check && check.live) return { state: 'live', service: near, id: check.id };
  if (check && check.live === false) return { state: 'off', service: near };
  return { state: near && near.start <= now ? 'maybe' : 'off', service: near };
}

/* ---- ChurchSuite events in the same shape ---- */
export function plainText(html) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(html || '')
    .replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (m, n) => (n <= 0x10ffff ? String.fromCodePoint(n) : ''))
    .replace(/&([a-z]+);/gi, (m, n) => named[n.toLowerCase()] || m)
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function readEvents(data) {
  return (data.events || []).map(e => {
    const loc = e.location || {};
    const start = new Date(e.starts_at);
    const end = e.ends_at ? new Date(e.ends_at) : null;
    return {
      kind: 'event', id: String(e.identifier), name: String(e.name || ''),
      url: /^https:\/\//.test(e.url || '') ? e.url : 'https://kingsland.churchsuite.com/events/',
      start, end: end && end > start ? end : null, allDay: !!e.all_day,
      cancelled: e.status === 'cancelled', categoryId: e.category_id, signup: !!e.signup_enabled,
      place: loc.name || loc.address || '',
      location: [loc.name, loc.address].filter(Boolean).join(', ') || VENUE,
      description: plainText(e.description)
    };
  }).filter(e => !isNaN(e.start)).sort((a, b) => a.start - b.start);
}

/* Repeats of the same event become one entry: its next date, then the rest */
export function groupEvents(events) {
  const groups = new Map();
  events.forEach(e => {
    const g = groups.get(e.name);
    if (g) g.rest.push(e); else groups.set(e.name, { first: e, rest: [] });
  });
  groups.forEach(g => {
    // If the next date is cancelled, lead with the first one that is still on
    const on = g.first.cancelled ? g.rest.findIndex(e => !e.cancelled) : -1;
    if (on > -1) { const [e] = g.rest.splice(on, 1); g.rest.unshift(g.first); g.first = e; g.rest.sort((a, b) => a.start - b.start); }
  });
  return [...groups.values()].sort((a, b) => a.first.start - b.first.start);
}

/* Everything on today that hasn't finished */
export function onToday(events, now) {
  const today = londonDay(now);
  return events.filter(e => {
    if (e.cancelled) return false;
    const last = londonDay(new Date(endOf(e).getTime() - 1000));
    return londonDay(e.start) <= today && last >= today && (e.allDay || endOf(e) > now);
  }).concat(weeklyBetween(now, 1).filter(w => endOf(w) > now)).sort((a, b) => a.start - b.start);
}
