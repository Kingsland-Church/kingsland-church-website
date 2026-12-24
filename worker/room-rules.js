// The room hire rules the finder works from: rooms, rates, hours and occasions.
// Staff edit them in a Google Sheet (RULES_SHEET in wrangler.jsonc). The copy
// below is used until that sheet is connected. If the sheet is connected but
// can't be read, the copy still suggests rooms but no price is quoted, because
// its rates may be out of date.
// A blank cell means "no rule". /api/room-rules-check lists anything we can't read.
import { ROOMS as NAMES } from './rooms.js';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const NEEDS = { av: 'Projector or TV', sound: 'Sound system', aircon: 'Air conditioning', private: 'Private setting', catering: 'Café catering' };
const OCCASIONS = ['meeting', 'training', 'conference', 'social', 'private', 'performance'];
const TABS = { rooms: 1, times: 2, occasions: 3, settings: 4 }; // each tab's number (gid) in the sheet
const KEEP_MS = 5 * 60000;

const room = (id, seats, rate, needs, suits) => ({ id, seats, rate, peakRate: null, peakMinHours: null, needs, suits });
export const BUILT_IN = {
  rooms: [
    room('daniel', 108, 25, ['av', 'sound', 'catering'], ['training', 'conference', 'social', 'performance']),
    room('joshua-genesis', 70, 25, ['av', 'sound'], ['training', 'conference', 'social']),
    room('john', 37, 25, ['av', 'aircon'], ['meeting', 'training']),
    room('samuel', 34, 15, ['av'], ['meeting', 'training', 'social']),
    room('esther', 33, 15, ['av'], ['meeting', 'training', 'social']),
    room('joel', 33, 15, ['av'], ['meeting', 'training', 'social']),
    room('peter', 28, 20.83, ['av', 'aircon'], ['meeting', 'training', 'private']),
    room('ruth', 27, 15, ['av'], ['meeting', 'training', 'social']),
    room('mary', 23, 18.33, ['av', 'aircon'], ['meeting', 'training', 'private']),
    room('amos', 9, 10, ['private'], ['meeting', 'private']),
    room('hosea', 8, 10, ['private'], ['meeting', 'private']),
    room('lydia', 7, 12.15, ['private', 'aircon'], ['meeting', 'private']),
    room('tabitha', 7, 12.15, ['private', 'aircon'], ['meeting', 'private']),
    room('martha', 7, 12.15, ['private', 'aircon'], ['meeting', 'private'])
  ],
  // Bookings must end by the second time; the building closes half an hour later.
  // Minutes after midnight, Sunday first. null = not hired out through the website.
  times: [null, [510, 1290], [510, 1290], [510, 1290], [510, 1290], [510, 1290], [540, 930]].map(open => ({ open, peak: null })),
  person: {}, // occasion -> what to tell the customer when a person should handle it
  gap: 15,    // minutes kept clear either side of other bookings
  vat: 20,
  problems: []
};

/* ---------- Reading what people type into a sheet ---------- */
export function csv(text) {
  const rows = [[]];
  for (const [, quoted, plain, end] of text.replace(/^\uFEFF/, '').matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    rows.at(-1).push((quoted === undefined ? plain : quoted.replaceAll('""', '"')).trim());
    if (end === '') break;
    if (end !== ',') rows.push([]);
  }
  return rows.filter(r => r.some(Boolean));
}

const BAD = Symbol('unreadable');
// "£20.83" -> 20.83, blank -> null
function number(text) {
  if (!text) return null;
  const n = /^£?\s*(\d+(?:\.\d+)?)\s*%?$/.exec(text);
  return n ? +n[1] : BAD;
}
// "8.30am", "20:00", "10pm" -> minutes after midnight, blank -> null
export function clockTime(text) {
  if (!text) return null;
  const m = /^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*([ap])?\.?(?:m\.?)?$/i.exec(text.trim());
  if (!m) return BAD;
  let h = +m[1];
  const min = +(m[2] || 0), half = m[3]?.toLowerCase();
  if (half ? h < 1 || h > 12 : !m[2]) return BAD; // a bare "8" could be morning or evening
  if (half) h = h % 12 + (half === 'p' ? 12 : 0);
  return h > 24 || min > 59 || h * 60 + min > 1440 ? BAD : h * 60 + min;
}
export const yes = text => /^(y|yes|true|x|✓)$/i.test(text);

// Rows as objects, keyed by the words at the start of each heading
export function table(text, columns) {
  const [head = [], ...rows] = csv(text);
  const at = Object.entries(columns).map(([key, start]) => {
    const i = head.findIndex(h => h.toLowerCase().startsWith(start));
    if (i === -1) throw new Error(`the heading "${start}" is missing`);
    return [key, i];
  });
  return rows.map(r => Object.fromEntries(at.map(([key, i]) => [key, r[i] || ''])));
}

function readRooms(text, problems) {
  const cols = { name: 'room', seats: 'seats', rate: 'rate', peakRate: 'peak rate', peakMinHours: 'minimum hours', av: 'projector', sound: 'sound', aircon: 'air', private: 'private', catering: 'café', suits: 'suits' };
  const rooms = [];
  for (const r of table(text, cols)) {
    const say = what => problems.push(`Rooms, ${r.name || 'a row with no name'}: ${what}`);
    const id = NAMES[r.name];
    if (!id) { say('this isn\'t one of the room names used in Hallmaster, so it is left out.'); continue; }
    if (rooms.some(x => x.id === id)) { say('listed twice. Only the first row is used.'); continue; }
    const seats = number(r.seats), rate = number(r.rate), peakRate = number(r.peakRate), peakMinHours = number(r.peakMinHours);
    if (!Number.isInteger(seats) || !seats) { say('the number of seats can\'t be read, so it is left out.'); continue; }
    if (typeof rate !== 'number' || !rate) say('the rate can\'t be read, so no price is shown.');
    if (peakRate === BAD) say('the peak rate can\'t be read, so no price is shown at peak times.');
    if (peakMinHours === BAD) say('the minimum hours can\'t be read, so peak times are sent to a person.');
    const suits = r.suits.toLowerCase().split(/[,;]/).map(s => s.trim()).filter(Boolean);
    suits.filter(s => !OCCASIONS.includes(s)).forEach(s => say(`"${s}" isn't one of the occasions (${OCCASIONS.join(', ')}).`));
    rooms.push({
      id, seats, rate: typeof rate === 'number' && rate ? rate : null,
      peakRate: peakRate === BAD ? 'unreadable' : peakRate, peakMinHours: peakMinHours === BAD ? 'unreadable' : peakMinHours,
      needs: Object.keys(NEEDS).filter(n => yes(r[n])), suits
    });
  }
  if (!rooms.length) throw new Error('no rooms could be read');
  Object.entries(NAMES).filter(([, id]) => !rooms.some(r => r.id === id)).forEach(([name]) => problems.push(`Rooms, ${name}: not in the sheet, so the finder won't suggest it.`));
  return rooms;
}

function readTimes(text, problems) {
  const rows = table(text, { day: 'day', from: 'open from', until: 'open until', peakFrom: 'peak from', peakUntil: 'peak until' });
  return DAYS.map(day => {
    const r = rows.find(x => x.day.toLowerCase() === day.toLowerCase());
    if (!r) { problems.push(`Times, ${day}: missing, so it counts as closed.`); return { open: null, peak: null }; }
    const span = (a, b, what) => {
      const from = clockTime(a), until = clockTime(b);
      if (from === null && until === null) return null;
      if (typeof from === 'number' && typeof until === 'number' && until > from) return [from, until];
      problems.push(`Times, ${day}: ${what}`);
      return BAD;
    };
    const open = span(r.from, r.until, 'the opening times can\'t be read, so it counts as closed. Write them like 8:30am.');
    const peak = span(r.peakFrom, r.peakUntil, 'the peak times can\'t be read, so no price is shown. Write them like 5pm.');
    return { open: open === BAD ? null : open, peak: peak === BAD ? 'unreadable' : peak };
  });
}

function readOccasions(text, problems) {
  const person = {};
  for (const r of table(text, { name: 'occasion', person: 'send', words: 'what' })) {
    const id = r.name.toLowerCase();
    if (!OCCASIONS.includes(id)) problems.push(`Occasions, ${r.name}: not one of ${OCCASIONS.join(', ')}.`);
    else if (yes(r.person)) person[id] = r.words;
  }
  return person;
}

function readSettings(text, problems) {
  const rows = table(text, { name: 'setting', value: 'value' });
  const get = (start, fallback, blank) => {
    const row = rows.find(r => r.name.toLowerCase().startsWith(start));
    const n = row ? number(row.value) : BAD;
    if (n !== BAD) return n ?? blank;
    problems.push(`Settings, ${start}: missing or can't be read, so ${fallback} is used.`);
    return fallback;
  };
  return { gap: get('gap', BUILT_IN.gap, 0), vat: get('vat', BUILT_IN.vat, BUILT_IN.vat) };
}

export function readSheet(tabs) {
  const problems = [];
  const read = (tab, fn) => {
    try { return fn(tabs[tab], problems); } catch (err) { throw new Error(`${tab} tab: ${err.message}`); }
  };
  return { rooms: read('rooms', readRooms), times: read('times', readTimes), person: read('occasions', readOccasions), ...read('settings', readSettings), problems };
}

/* ---------- Loading ---------- */
export async function tab(id, gid) {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`, { signal: AbortSignal.timeout(8000) });
  // A sheet that isn't shared answers with a sign-in page instead
  if (!res.ok || !/text\/csv/.test(res.headers.get('Content-Type') || '')) throw new Error(`can't be opened (${res.status}). Is the sheet shared so anyone with the link can view it?`);
  return res.text();
}

let kept = null;
export async function getRules(env, fresh = false) {
  const id = env.RULES_SHEET;
  if (!id) return BUILT_IN;
  if (!fresh && kept?.id === id && Date.now() - kept.at < KEEP_MS) return kept.rules;
  try {
    const text = await Promise.all(Object.values(TABS).map(gid => tab(id, gid)));
    const rules = readSheet(Object.fromEntries(Object.keys(TABS).map((k, i) => [k, text[i]])));
    kept = { id, at: Date.now(), rules };
    return rules;
  } catch (err) {
    console.error('Room rules sheet:', err.message);
    if (kept?.id === id) return { ...kept.rules, problems: [`The sheet can't be read just now: ${err.message}`] };
    return { ...BUILT_IN, rooms: BUILT_IN.rooms.map(r => ({ ...r, rate: null })), problems: [`The sheet can't be used, so no prices are shown: ${err.message}`] };
  }
}

// For staff: opens in a browser and says in words whether the sheet can be used
export async function handleRulesCheck(request, env) {
  const { rooms, problems } = await getRules(env, true);
  const text = !env.RULES_SHEET ? 'The Google Sheet is not connected yet. The finder is using its built-in rules.'
    : problems.length ? `Please check these in the sheet:\n\n${problems.map(p => '- ' + p).join('\n')}`
    : `The sheet can be read and nothing looks wrong. ${rooms.length} rooms are listed.\nThe website can take five minutes to show a change.`;
  return new Response(text + '\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
