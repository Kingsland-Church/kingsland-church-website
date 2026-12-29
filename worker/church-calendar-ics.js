// Calendar files for Apple, Google and Outlook:
//   /calendar/events.ics        all public ChurchSuite events (to subscribe to)
//   /calendar/event/<id>.ics    one ChurchSuite event
//   /calendar/weekly/<id>.ics   one every-week activity, e.g. remix, or a one-off
//                               Christmas service, e.g. service-2027-12-25
import { FEED, WEEKLY, VENUE, isOff, readEvents, weeklyBetween, londonDay, addDays } from '../assets/js/church-calendar.js';

const SITE = 'https://www.kingsland.org.uk';

const UK_TIMEZONE = [
  'BEGIN:VTIMEZONE', 'TZID:Europe/London',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0000', 'TZOFFSETTO:+0100', 'TZNAME:BST',
  'DTSTART:19810329T010000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0000', 'TZNAME:GMT',
  'DTSTART:19961027T020000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE'
];

const escapeText = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
const stamp = d => d.toISOString().replace(/[-:]|\.\d+/g, '');
const local = (day, time) => day.replace(/-/g, '') + 'T' + time.replace(':', '') + '00';

// Calendar lines may be at most 75 bytes; longer ones continue after a space
function fold(line) {
  const bytes = new TextEncoder();
  let out = '', size = 0;
  for (const ch of line) {
    const n = bytes.encode(ch).length;
    if (size + n > 74) { out += '\r\n '; size = 1; }
    out += ch; size += n;
  }
  return out;
}

function eventLines(e, now) {
  const lines = ['BEGIN:VEVENT', 'UID:churchsuite-' + e.id + '@kingsland.org.uk', 'DTSTAMP:' + stamp(now)];
  if (e.allDay) {
    const last = londonDay(e.end ? new Date(e.end.getTime() - 1000) : e.start);
    lines.push('DTSTART;VALUE=DATE:' + londonDay(e.start).replace(/-/g, ''), 'DTEND;VALUE=DATE:' + addDays(last, 1).replace(/-/g, ''));
  } else {
    lines.push('DTSTART:' + stamp(e.start));
    if (e.end) lines.push('DTEND:' + stamp(e.end));
  }
  lines.push('SUMMARY:' + escapeText(e.name), 'LOCATION:' + escapeText(e.location),
    'DESCRIPTION:' + escapeText((e.description ? e.description + '\n\n' : '') + e.url), 'URL:' + e.url,
    'STATUS:' + (e.cancelled ? 'CANCELLED' : 'CONFIRMED'), 'END:VEVENT');
  return lines;
}

function weeklyLines(w, now) {
  const next = weeklyBetween(now, 60).find(x => x.id === w.id && x.start > now);
  if (!next) return null;
  const day = londonDay(next.start);
  const lines = ['BEGIN:VEVENT', 'UID:weekly-' + w.id + '@kingsland.org.uk', 'DTSTAMP:' + stamp(now),
    'DTSTART;TZID=Europe/London:' + local(day, w.start)];
  if (w.end) lines.push('DTEND;TZID=Europe/London:' + local(day, w.end));
  lines.push('RRULE:FREQ=WEEKLY');
  // Leave out holiday weeks for the next five years
  for (let d = addDays(day, 7), last = addDays(day, 5 * 366); d < last; d = addDays(d, 7)) {
    if (isOff(w.id, d)) lines.push('EXDATE;TZID=Europe/London:' + local(d, w.start));
  }
  lines.push('SUMMARY:' + escapeText(w.name + ' at Kingsland Church'), 'LOCATION:' + escapeText(VENUE),
    'DESCRIPTION:' + escapeText('Times can change in holiday weeks. Please check ' + SITE + w.url), 'URL:' + SITE + w.url, 'END:VEVENT');
  return lines;
}

function calendar(blocks, extra = []) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kingsland Church//Website//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    ...extra, ...blocks.flat(), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

const reply = (body, status, type, maxAge, name) => new Response(body, {
  status,
  headers: {
    'Content-Type': type + '; charset=utf-8',
    'Cache-Control': maxAge ? 'public, max-age=' + maxAge : 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    ...(name ? { 'Content-Disposition': 'inline; filename="' + name + '"' } : {})
  }
});

export async function calendarFile(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return reply('Method not allowed', 405, 'text/plain');
  const { pathname } = new URL(request.url);
  const now = new Date();

  const weekly = pathname.match(/^\/calendar\/weekly\/([\w-]+)\.ics$/);
  if (weekly) {
    const once = weeklyBetween(now, 60).find(x => x.once && x.id === weekly[1]);
    if (once) {
      const e = { ...once, name: once.name + ' at Kingsland Church', url: SITE + once.url };
      return reply(calendar([eventLines(e, now)]), 200, 'text/calendar', 3600, 'kingsland-' + e.id + '.ics');
    }
    const w = WEEKLY.find(x => x.id === weekly[1]);
    const lines = w && weeklyLines(w, now);
    return lines ? reply(calendar([UK_TIMEZONE, lines]), 200, 'text/calendar', 3600, 'kingsland-' + w.id + '.ics') : null;
  }

  const one = pathname.match(/^\/calendar\/event\/(\w+)\.ics$/);
  if (!one && pathname !== '/calendar/events.ics') return null;

  let events;
  try {
    const res = await fetch(FEED, { signal: AbortSignal.timeout(8000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 900, '300-599': -1 } } });
    if (!res.ok) throw new Error('ChurchSuite answered ' + res.status);
    events = readEvents(await res.json());
  } catch (err) {
    console.error('Church events feed failed:', err);
    // An error, not an empty calendar, so subscribers keep the events they have
    return reply('Church events are unavailable for the moment. Please try again shortly.', 503, 'text/plain');
  }

  if (one) {
    const e = events.find(x => x.id === one[1]);
    return e ? reply(calendar([eventLines(e, now)]), 200, 'text/calendar', 900, 'kingsland-event.ics') : null;
  }
  return reply(calendar(events.map(e => eventLines(e, now)), [
    'X-WR-CALNAME:Kingsland Church events', 'X-WR-TIMEZONE:Europe/London',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H'
  ]), 200, 'text/calendar', 900, 'kingsland-church-events.ics');
}
