// Run with: node --test worker/room-finder.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, londonMinutes } from './rooms.js';
import { find, price, readRequest, handleRoomFinder } from './room-finder.js';
import { BUILT_IN as SITE, readSheet, clockTime, csv, getRules } from './room-rules.js';

// Hours and gap are fixed here, so changing the site's own doesn't break these tests
const BUILT_IN = { ...SITE, gap: 0, times: [null, ...Array(5).fill([510, 1200]), [540, 1020]].map(open => ({ open, peak: null })) };
const ev = (s, e, rooms = 'Daniel') => `BEGIN:VEVENT\r\nDESCRIPTION:Jane Hirer\\nhttps://x/1\\n${rooms}\r\nDTEND;TZID=Europe/London:${e}\r\nDTSTART;TZID=Europe/London:${s}\r\nSUMMARY:Jane Hirer\r\nEND:VEVENT\r\n`;
const cal = (...e) => parseFeed('BEGIN:VCALENDAR\r\n' + e.join('') + ev('20270601T090000', '20270601T100000') + 'END:VCALENDAR');
const now = londonMinutes(new Date('2027-01-04T09:00:00Z'));
const THU = { date: '2027-01-14', from: '10:00', to: '13:00', people: '25', for: 'meeting' };
const go = (q = {}, bookings = cal(), rules = BUILT_IN) => find(readRequest(new URLSearchParams({ ...THU, ...q })), rules, bookings, now);
const ids = r => r.rooms.map(x => x.id);
const ALL = 'Daniel\\, Joshua & Genesis\\, John\\, Samuel\\, Esther\\, Joel\\, Peter\\, Ruth\\, Mary\\, Amos\\, Hosea\\, Lydia\\, Tabitha\\, Martha';
const with_ = (id, extra, more = {}) => ({ ...BUILT_IN, ...more, rooms: BUILT_IN.rooms.map(r => r.id === id ? { ...r, ...extra } : r) });
const peakDays = peak => BUILT_IN.times.map(t => ({ ...t, peak }));

test('suggests the smallest suitable room, with its price', () => {
  const r = go();
  assert.equal(r.result, 'rooms');
  assert.deepEqual(r.rooms[0], { id: 'ruth', seats: 27, missing: [], price: { net: 45, total: 54 } });
  assert.ok(!ids(r).includes('mary'), 'Mary only seats 23');
});
test('needs come before size, and what is missing is said', () => {
  const r = go({ needs: 'av,aircon' });
  assert.equal(ids(r)[0], 'peter');
  assert.deepEqual(r.rooms.find(x => x.id === 'ruth').missing, ['aircon']);
});
test('a room with a clashing booking is left out, touching times are fine', () => {
  assert.ok(!ids(go({}, cal(ev('20270114T123000', '20270114T140000', 'Ruth')))).includes('ruth'));
  assert.ok(ids(go({}, cal(ev('20270114T130000', '20270114T140000', 'Ruth'), ev('20270114T090000', '20270114T100000', 'Ruth')))).includes('ruth'));
});
test('a booking of several rooms takes all of them, and one with no known room could be any', () => {
  assert.deepEqual(ids(go({}, cal(ev('20270114T100000', '20270114T110000', 'Ruth\\, Joel')))).filter(i => /ruth|joel/.test(i)), []);
  assert.equal(go({}, cal(ev('20270114T100000', '20270114T110000', 'Shekinah Hall'))).result, 'full');
});
test('an all-day booking and one from the night before both count', () => {
  assert.ok(!ids(go({}, cal(ev('20270114', '20270115', 'Ruth')))).includes('ruth'));
  assert.ok(!ids(go({}, cal(ev('20270113T200000', '20270114T110000', 'Ruth')))).includes('ruth'));
});
test('the gap between bookings is kept clear', () => {
  const b = cal(ev('20270114T131500', '20270114T140000', 'Ruth'));
  assert.ok(ids(go({}, b)).includes('ruth'));
  assert.ok(!ids(go({}, b, { ...BUILT_IN, gap: 30 })).includes('ruth'));
});
test('when full, offers the nearest other times that day', () => {
  const r = go({}, cal(ev('20270114T100000', '20270114T120000', ALL)));
  assert.equal(r.result, 'full');
  assert.deepEqual(r.other.map(o => [o.from, o.rooms[0].id]), [[720, 'ruth'], [780, 'ruth'], [840, 'ruth']]);
});
test('each other time lists every room that is free then, not only the best match', () => {
  const r = go({ people: '50', for: 'performance' }, cal(ev('20270114T100000', '20270114T120000', ALL)));
  assert.deepEqual(r.other.map(o => o.rooms.map(x => x.id)), Array(3).fill(['daniel', 'joshua-genesis']));
});
test('dates beyond the feed, or no feed, are never called free', () => {
  assert.deepEqual([go({ date: '2027-06-02' }).result, go({ date: '2027-06-02' }).why], ['unchecked', 'far']);
  assert.equal(go({ date: '2027-06-01' }).result, 'rooms');
  assert.equal(go({}, null).why, 'feed');
  assert.equal(go({}, parseFeed('BEGIN:VCALENDAR END:VCALENDAR')).result, 'unchecked');
});
test('sends the right requests to a person', () => {
  assert.equal(go({ people: '109' }).why, 'size');
  assert.equal(go({ date: '2027-01-17' }).why, 'closed');
  assert.equal(go({ from: '19:00', to: '21:00' }).why, 'hours');
  assert.deepEqual(go({ for: 'performance' }, cal(), { ...BUILT_IN, person: { performance: 'Call us' } }), { result: 'person', why: 'occasion', note: 'Call us' });
});
test('the past, and nonsense, are refused', () => {
  assert.equal(go({ date: '2027-01-04', from: '08:30', to: '10:00' }).result, 'past');
  for (const bad of [{ date: '2027-02-31' }, { from: '13:00' }, { from: '25:00' }, { people: '0' }, { people: '-3' }, { date: '' }]) assert.equal(readRequest(new URLSearchParams({ ...THU, ...bad })), null);
});
test('a near-empty day is flagged, in case the building is closed', () => {
  assert.equal(go().quiet, true);
  assert.equal(go({}, cal(...[1, 2, 3].map(() => ev('20270114T150000', '20270114T160000', 'Hosea')))).quiet, undefined);
});
test('peak minutes are charged at the peak rate, and VAT added once', () => {
  const daniel = { ...BUILT_IN.rooms[0], peakRate: 40 };
  assert.deepEqual(price(daniel, { peak: [1020, 1200] }, 960, 1080, 20), { net: 65, total: 78 });
  assert.deepEqual(price(BUILT_IN.rooms[6], { peak: null }, 600, 660, 20), { net: 20.83, total: 25 });
});
test('a short peak booking of Daniel is refused with the reason', () => {
  const rules = with_('daniel', { peakMinHours: 4 }, { times: peakDays([1020, 1200]) });
  const r = go({ people: '100', from: '17:00', to: '18:00' }, cal(), rules);
  assert.deepEqual([r.result, r.short], ['full', [{ id: 'daniel', hours: 4 }]]);
  assert.ok(r.other.every(o => o.to <= 1020));
  assert.deepEqual(ids(go({ people: '100', from: '15:00', to: '19:00' }, cal(), rules)), ['daniel']);
});
test('a cheaper quiet time is offered only when there is one', () => {
  const rules = with_('daniel', { peakRate: 40 }, { times: peakDays([1020, 1200]) });
  const r = go({ people: '100', from: '17:00', to: '19:00' }, cal(), rules);
  assert.deepEqual([r.other[0].from, r.other[0].price.net, r.other[0].cheaper], [900, 50, true]);
  assert.deepEqual(go().other, []);
});
test('no booking details reach the visitor', () => {
  assert.doesNotMatch(JSON.stringify(go({}, cal(ev('20270114T100000', '20270114T110000', 'Ruth')))), /Jane|https/);
});

/* ---------- The staff sheet ---------- */
const SHEET = {
  rooms: 'Room,Seats up to,Rate per hour before VAT,Peak rate per hour before VAT,Minimum hours at peak times,Projector or TV,Sound system,Air conditioning,Private setting,Café catering,Suits\r\n' +
    'Daniel,108,£25.00,£40,4,Yes,Yes,,,Yes,"Training, Conference, Social, Performance"\r\nRuth,27,15,,,yes,,,,,Meeting\r\n',
  times: 'Day,Open from,Open until,Peak from,Peak until\nMonday,8:30am,10pm,5pm,10pm\nTuesday,8:30am,10pm,,\nWednesday,8:30am,10pm,,\nThursday,08:30,22:00,,\nFriday,8:30am,10pm,,\nSaturday,9am,5pm,,\nSunday,,,,\n',
  occasions: 'Occasion,Send to a person,What to tell them\nPerformance,Yes,"Please call us, we need to talk about sound."\nMeeting,,\n',
  settings: 'Setting,Value\nGap between bookings in minutes,15\nVAT percent,20\n'
};
test('reads a well-kept sheet', () => {
  const r = readSheet(SHEET);
  assert.deepEqual(r.rooms[0], { id: 'daniel', seats: 108, rate: 25, peakRate: 40, peakMinHours: 4, needs: ['av', 'sound', 'catering'], suits: ['training', 'conference', 'social', 'performance'] });
  assert.deepEqual(r.times[1], { open: [510, 1320], peak: [1020, 1320] });
  assert.equal(r.times[0].open, null);
  assert.deepEqual([r.gap, r.vat, r.person], [15, 20, { performance: 'Please call us, we need to talk about sound.' }]);
});
test('a mistake in the sheet hides a price rather than guessing it', () => {
  const r = readSheet({ ...SHEET, rooms: SHEET.rooms.replace('£25.00', 'ask').replace('Ruth,27', 'Rooth,27'), times: SHEET.times.replace('5pm,10pm', 'evening,10pm') });
  assert.equal(r.rooms.length, 1);
  assert.equal(price(r.rooms[0], r.times[2], 600, 660, 20), null);
  assert.equal(r.times[1].peak, 'unreadable');
  assert.ok(r.problems.some(p => /Rooth/.test(p)) && r.problems.some(p => /Daniel: the rate/.test(p)));
  assert.throws(() => readSheet({ ...SHEET, rooms: '<html>' }), /rooms tab/);
});
test('times as people write them', () => {
  assert.deepEqual(['8.30am', '10pm', '22:00', '12am', '12pm', '9:00:00'].map(clockTime), [510, 1320, 1320, 0, 720, 540]);
  for (const t of ['8', '25:00', 'late', '13pm']) assert.equal(typeof clockTime(t), 'symbol', t);
});
test('csv with quotes, commas and line breaks', () => {
  assert.deepEqual(csv('a,"b, ""c""\nd"\r\n,\r\ne,f'), [['a', 'b, "c"\nd'], ['e', 'f']]);
});
test('an unreadable sheet still suggests rooms, without prices', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Sign in</html>', { headers: { 'Content-Type': 'text/html' } }));
  t.mock.method(console, 'error', () => {});
  const rules = await getRules({ RULES_SHEET: 'x' });
  assert.equal(rules.rooms.length, 14);
  assert.ok(rules.rooms.every(r => r.rate === null));
  assert.equal(go({}, cal(), rules).rooms[0].price, null);
});
test('the web address answers, and copes when Hallmaster is down', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('down'); });
  t.mock.method(console, 'error', () => {});
  const get = q => handleRoomFinder(new Request('https://x.test/api/room-finder' + q), {});
  const list = await (await get('')).json();
  assert.deepEqual([list.rates.daniel, list.vat, list.hours], [25, 20, SITE.times.map(t => t.open)]);
  assert.equal((await get('?date=bad')).status, 400);
  const r = await (await get('?' + new URLSearchParams({ ...THU, date: '2099-01-15' }))).json();
  assert.deepEqual([r.result, r.why], ['unchecked', 'feed']);
});
