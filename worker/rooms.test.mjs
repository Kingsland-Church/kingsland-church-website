// Run with: node --test worker/rooms.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, londonMinutes, summarise } from './rooms.js';

const ev = (s, e, rooms = 'Daniel', extra = '') => `BEGIN:VEVENT\r\nDESCRIPTION:Jane Hirer\\nhttps://v2.hallmaster.co.uk/Scheduler/ViewBookin\r\n g/1\\n${rooms}\r\nDTEND;TZID=Europe/London:${e}00\r\nDTSTART;TZID=Europe/London:${s}00\r\nSUMMARY:Jane Hirer\r\n${extra}END:VEVENT\r\n`;
const cal = (...e) => parseFeed('BEGIN:VCALENDAR\r\nBEGIN:STANDARD\r\nDTSTART:20241027T020000\r\nEND:STANDARD\r\n' + e.join('') + 'END:VCALENDAR');
// Late-evening bookings that only mark a day as open.
const open = (d) => [ev(d + 'T2100', d + 'T2130', 'Hosea'), ev(d + 'T2100', d + 'T2130', 'Hosea'), ev(d + 'T2100', d + 'T2130', 'Hosea')];
const at = (iso) => londonMinutes(new Date(iso));

test('skips cancelled bookings and the timezone block', () => {
  assert.equal(cal(ev('20270105T0900', '20270105T1000'), ev('20270105T0900', '20270105T1000', 'Daniel', 'STATUS:CANCELLED\r\n')).length, 1);
});
test('rejects a page that is not a calendar', () => {
  assert.throws(() => parseFeed('<html>Just a moment...</html>'));
});
test('uses UK time in summer', () => {
  assert.equal(at('2027-07-01T09:00:00Z') % 1440, 600);
});
test('free rooms right now', () => {
  const v = cal(ev('20270105T0900', '20270105T1100'), ev('20270105T1000', '20270105T1200', 'Ruth\\, Lydia '), ev('20270105T1300', '20270105T1400'));
  assert.deepEqual(summarise(v, at('2027-01-05T10:30:00Z')).freeRooms, { free: 11, total: 14, when: 'right now' });
});
test('after closing it looks at the next open day, and skips Sunday', () => {
  const v = cal(ev('20270109T0900', '20270109T1100'), ev('20270110T0900', '20270110T1200'), ev('20270111T0900', '20270111T1100'), ...open('20270109'), ...open('20270110'), ...open('20270111'));
  assert.deepEqual(summarise(v, at('2027-01-09T18:00:00Z')).freeRooms, { free: 13, total: 14, when: 'Monday at 10am' });
});
test('a day with almost no bookings counts as closed', () => {
  const v = cal(ev('20261223T0900', '20261223T1000'), ev('20261228T0900', '20261228T1000'));
  assert.equal(summarise(v, at('2026-12-25T11:00:00Z')).freeRooms, null);
});
test('room percentage does not double count overlaps', () => {
  const b = cal(ev('20270109T0900', '20270109T1300'), ev('20270109T1000', '20270109T1100'), ev('20270109T1200', '20270109T1300'));
  const r = summarise(b, at('2027-01-09T08:00:00Z')).rooms.daniel;
  assert.deepEqual(r, { freePercent: 38, nextFree: 'today 1pm' }); // 4 of the 6.5 hours are booked
});
test('next free ignores gaps under an hour and says now when free', () => {
  const b = cal(ev('20270105T0900', '20270105T1000'), ev('20270105T1030', '20270105T1200'), ...open('20270105'));
  assert.equal(summarise(b, at('2027-01-05T09:30:00Z')).rooms.daniel.nextFree, 'today 12pm');
  assert.equal(summarise(b, at('2027-01-05T12:05:00Z')).rooms.daniel.nextFree, 'now');
});
test('fully booked room has no next slot', () => {
  const b = cal(ev('20270105T0800', '20270105T2200'), ...open('20270105'));
  assert.deepEqual(summarise(b, at('2027-01-05T09:30:00Z')).rooms.daniel, { freePercent: 0, nextFree: null });
});
test('summary carries no booking details', () => {
  const v = cal(ev('20270105T0900', '20270105T1100'));
  assert.doesNotMatch(JSON.stringify(summarise(v, at('2027-01-05T10:30:00Z'))), /Jane/);
});
test('a booking across rooms makes each of them busy, and no others', () => {
  const v = cal(ev('20270105T0900', '20270105T1200', 'Ruth\\, Joshua & Genesis'), ...open('20270105'));
  const { rooms } = summarise(v, at('2027-01-05T10:30:00Z'));
  assert.equal(Object.keys(rooms).length, 14);
  assert.deepEqual([rooms.ruth.nextFree, rooms['joshua-genesis'].nextFree, rooms.daniel.nextFree], ['today 12pm', 'today 12pm', 'now']);
});
test('no per-room figures if a booking does not say which room', () => {
  const v = cal(ev('20270105T0900', '20270105T1200', ''), ...open('20270105'));
  const r = summarise(v, at('2027-01-05T10:30:00Z'));
  assert.deepEqual(r.rooms, {});
  assert.equal(r.freeRooms.free, 13);
});
