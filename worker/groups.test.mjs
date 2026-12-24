// Run with: node --test worker/groups.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROUPS, groupFor, nextMeetings, parsePublic, readGroups, report } from './groups.js';
import { londonMinutes } from './rooms.js';

const ev = (day, from, to, name, rooms = 'Daniel', status = 'CONFIRMED') => `BEGIN:VEVENT\r\nDESCRIPTION:${name}\\nhttps://v2.hallmaster.co.uk/Scheduler/ViewBookin\r\n g/1\\n${rooms}\r\nDTEND;TZID=Europe/London:${day}T${to}00\r\nDTSTART;TZID=Europe/London:${day}T${from}00\r\nSTATUS:${status}\r\nSUMMARY:${name}\r\nEND:VEVENT\r\n`;
const cal = (...e) => parsePublic('BEGIN:VCALENDAR\r\n' + e.join('') + 'END:VCALENDAR');
const now = londonMinutes(new Date('2027-01-04T12:00:00Z')); // a Monday
const next = (...e) => nextMeetings(cal(...e), GROUPS, now);

test('every card on the page is a group here, with the same name', () => {
  const html = readFileSync(new URL('../community-centre/groups/index.html', import.meta.url), 'utf8');
  const cards = [...html.matchAll(/<article class="gd-card" data-group="([^"]*)"[\s\S]*?<h3>(.*?)<\/h3>/g)].map((m) => [m[1], m[2].replaceAll('&amp;', '&').replaceAll('&#x27;', "'")]);
  assert.equal(cards.length, html.split('<article class="gd-card"').length - 1);
  assert.deepEqual(cards, Object.entries(GROUPS).map(([id, names]) => [id, names[0]]));
});
test('each name leads to its own group', () => {
  for (const [id, names] of Object.entries(GROUPS)) for (const n of names) assert.equal(groupFor(n, GROUPS), id, n);
});
test('matches the way people type names', () => {
  assert.equal(groupFor('BIG SING - weekly rehearsal', GROUPS), 'the-big-sing');
  assert.equal(groupFor('Taylor’s dance (juniors)', GROUPS), 'taylors-dance-company');
  assert.equal(groupFor('Colchester Craft and Natter', GROUPS), 'colchester-craft-natter');
  assert.equal(groupFor('Perform Fridays', GROUPS), 'perform');
});
test('does not match other events', () => {
  for (const n of ['Choir to perform carols', 'Performance night', 'Pilates', 'Sunday service', 'The Friends', '']) assert.equal(groupFor(n, GROUPS), null, n);
});
test('private, provisional and unconfirmed bookings never show', () => {
  assert.deepEqual(cal(ev('20270105', '0900', '1000', 'Private Event'), ev('20270105', '0900', '1000', 'Provisional Booking'), ev('20270105', '0900', '1000', 'The BIG Sing', 'Daniel', 'TENTATIVE'), ev('20270105', '0900', '1000', 'The BIG Sing', 'Daniel', 'CANCELLED')), []);
});
test('gives the next date and room, soonest first', () => {
  assert.deepEqual(next(ev('20270118', '1930', '2100', 'The BIG Sing', 'Ruth'), ev('20270111', '1930', '2100', 'The BIG Sing', 'Daniel')), { 'the-big-sing': { date: 'Monday 11 January', room: 'Daniel Room' } });
});
test('skips a meeting that has finished, keeps one that is on', () => {
  assert.equal(next(ev('20270104', '1000', '1200', 'Kumon'), ev('20270107', '1530', '1830', 'Kumon'))['kumon-colchester-stanway'].date, 'Thursday 7 January');
  assert.equal(next(ev('20270104', '1000', '1300', 'Kumon'))['kumon-colchester-stanway'].date, 'Today');
  assert.equal(next(ev('20270105', '1000', '1300', 'Kumon'))['kumon-colchester-stanway'].date, 'Tomorrow');
});
test('names several rooms, and none it does not know', () => {
  assert.equal(next(ev('20270105', '1000', '1200', 'Kumon', 'Daniel\\, Ruth'), ev('20270105', '1000', '1200', 'Kumon', 'Mary'))['kumon-colchester-stanway'].room, 'Daniel, Ruth and Mary Rooms');
  assert.equal(next(ev('20270105', '1000', '1200', 'Kumon', 'Joshua & Genesis'))['kumon-colchester-stanway'].room, 'Joshua & Genesis Room');
  assert.equal(next(ev('20270105', '1000', '1200', 'Kumon', 'Shekinah Hall'))['kumon-colchester-stanway'].room, '');
});
test('says the year when it is not this one', () => {
  const b = cal(ev('20270104', '1930', '2100', 'The BIG Sing'));
  assert.equal(nextMeetings(b, GROUPS, londonMinutes(new Date('2026-12-24T12:00:00Z')))['the-big-sing'].date, 'Monday 4 January 2027');
});
test('the sheet can replace names and hide a group', () => {
  const { names, problems } = readGroups('Group,Names to look for,Hide?\nThe BIG Sing,"Monday Choir, From the Heart",\nPerform,,Yes\nKumon Colchester Stanway,,\nNobody,,\nThe Happy Foot,,maybe\n');
  assert.equal(groupFor('From the Heart', names), 'the-big-sing');
  assert.equal(groupFor('The BIG Sing', names), null);
  assert.equal(groupFor('Perform', names), null);
  assert.equal(groupFor('The Happy Foot', names), null);
  assert.equal(groupFor('Kumon', names), 'kumon-colchester-stanway');
  assert.equal(problems.length, 2);
});
test('the staff page lists what was not matched', () => {
  const text = report(cal(ev('20270105', '1000', '1200', 'Kumon'), ev('20270105', '1000', '1200', 'Tea dance')), { names: GROUPS, problems: [] }, now);
  assert.match(text, /"Kumon" is Kumon Colchester Stanway/);
  assert.match(text, /not matched[^"]*- "Tea dance"/);
});
