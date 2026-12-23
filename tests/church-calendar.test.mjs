// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSunday, onToday, fromLondon, londonDay, clock, readEvents, plainText, noticeFor } from '../assets/js/church-calendar.js';
import worker from '../worker/index.js';

const at = s => new Date(s);
const raw = (o = {}) => ({ identifier: 'abc1', name: 'Quiz, food; fun', starts_at: '2027-07-05T18:00:00Z', ends_at: '2027-07-05T20:00:00Z', all_day: false, status: 'confirmed', description: '<p>One &amp; two</p><p>' + 'é'.repeat(90) + '</p>', location: { name: 'Hall', address: '86 London Road' }, url: 'https://kingsland.churchsuite.com/events/abc1', ...o });
const env = { ASSETS: { fetch: () => new Response('asset', { status: 404 }) } };
async function get(path, feed = { events: [raw()] }, status = 200) {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(feed), { status });
  try { const r = await worker.fetch(new Request('https://x.test' + path), env, {}); return { r, body: await r.text() }; }
  finally { globalThis.fetch = real; }
}

test('countdown moves through the Sunday services', () => {
  assert.equal(nextSunday(at('2026-12-22T15:00:00Z')).start.toISOString(), '2026-12-27T09:15:00.000Z');
  assert.equal(nextSunday(at('2026-12-27T10:00:00Z')).id, 'sunday-0915');
  assert.equal(nextSunday(at('2026-12-27T10:30:00Z')).id, 'sunday-1100');
  assert.equal(nextSunday(at('2026-12-27T20:00:00Z')).start.toISOString(), '2027-01-03T09:15:00.000Z');
});
test('summer time is handled, including the Sunday the clocks change', () => {
  assert.equal(fromLondon('2027-07-04', '09:15').toISOString(), '2027-07-04T08:15:00.000Z');
  assert.equal(nextSunday(at('2027-03-27T12:00:00Z')).start.toISOString(), '2027-03-28T08:15:00.000Z');
  assert.equal(londonDay(at('2027-07-04T23:30:00Z')), '2027-07-05');
  assert.equal(clock(at('2027-07-04T17:30:00Z')), '6:30pm');
});
test('today shows unfinished events and weekly activities, not cancelled ones', () => {
  const ev = readEvents({ events: [raw({ starts_at: '2026-12-22T10:00:00Z', ends_at: '2026-12-22T11:00:00Z' }), raw({ name: 'Now', starts_at: '2026-12-22T14:00:00Z', ends_at: '2026-12-22T16:00:00Z' }), raw({ status: 'cancelled', starts_at: '2026-12-22T17:00:00Z', ends_at: '2026-12-22T18:00:00Z' })] });
  assert.deepEqual(onToday(ev, at('2026-12-22T15:00:00Z')).map(x => x.id + x.name.slice(0, 3)), ['abc1Now', 'remixRem']);
  assert.deepEqual(onToday([], at('2026-12-24T15:00:00Z')), []);
});
test('holiday note only within its dates', () => {
  assert.ok(noticeFor(at('2027-01-03T20:00:00Z')));
  assert.equal(noticeFor(at('2027-01-04T01:00:00Z')), null);
});
test('html becomes plain text', () => assert.equal(plainText('<p>A &amp; B</p><p>C&nbsp;D</p>'), 'A & B\nC D'));

test('subscribe feed is valid calendar text', async () => {
  const { r, body } = await get('/calendar/events.ics');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/calendar/);
  assert.match(body, /DTSTART:20270705T180000Z\r\nDTEND:20270705T200000Z/);
  assert.match(body, /SUMMARY:Quiz\\, food\\; fun/);
  body.split('\r\n').forEach(l => assert.ok(Buffer.byteLength(l) <= 75, l));
});
test('all-day events use dates', async () => {
  const { body } = await get('/calendar/event/abc1.ics', { events: [raw({ all_day: true, starts_at: '2027-07-04T23:00:00Z', ends_at: '2027-07-05T22:59:59Z' })] });
  assert.match(body, /DTSTART;VALUE=DATE:20270705\r\nDTEND;VALUE=DATE:20270706/);
});
test('weekly file repeats in UK time', async () => {
  const { body } = await get('/calendar/weekly/sunday-0915.ics');
  assert.match(body, /DTSTART;TZID=Europe\/London:\d{8}T091500/);
  assert.match(body, /RRULE:FREQ=WEEKLY/);
});
test('ChurchSuite outage gives an error, unknown ids fall through to the 404 page', async () => {
  assert.equal((await get('/calendar/events.ics', {}, 500)).r.status, 503);
  for (const p of ['/calendar/event/nope.ics', '/calendar/weekly/nope.ics', '/calendar/x']) assert.equal((await get(p)).body, 'asset');
});
test('repeats of an event become one entry, led by the next date that is on', async () => {
  const { groupEvents } = await import('../assets/js/church-calendar.js');
  const e = (name, day, cancelled = false) => ({ name, cancelled, start: new Date(`2027-01-${day}T19:00:00Z`) });
  const [a, b] = groupEvents([e('Course', '11', true), e('Quiz', '12'), e('Course', '18'), e('Course', '25')]);
  assert.equal(a.first.name, 'Quiz');
  assert.equal(b.first.start.getUTCDate(), 18);
  assert.deepEqual(b.rest.map(x => x.start.getUTCDate()), [11, 25]);
});
